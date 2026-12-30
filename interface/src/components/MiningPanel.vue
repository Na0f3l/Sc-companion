<script setup lang="ts">
// Mining Signature Finder (bouton cristal de l'en-tête, ou ?mining dans l'adresse) : signatures radar (RS) des
// minerais visés et de leurs amas, recherche inverse d'une signature lue en jeu (champ toujours visible), presets.
// Deux formes : la fenêtre complète (modale), ou « compact » : un petit encart en bas à droite, non modal,
// qui laisse voir et utiliser l'écran du vaisseau derrière.
// Indépendant de la télémétrie et de l'état du jeu. Chargé seulement à la première ouverture (App.vue).
// Données : src/data/mining.json (à mettre à jour après un patch) ; calculs : src/mining.ts (testés).
import { backdropClick } from '@/backdrop'
import { computed, defineAsyncComponent, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import data from '@/data/mining.json'
import { MAX_ROCKS_LIMIT, byName, likelyMax, shownFor, type Signature, byRarity, clampMax, clipboardText, identify, multiples, parseSignature, type Mineral, type Rarity } from '@/mining'
import { materialOf } from '@/craft'
import { settings } from '@/settings'
import { marketOutdated, marketStatus, updateMarket, updating } from '@/uex'
import { pageZoom } from '@/viewport'
import NumberStepper from './NumberStepper.vue'
import RouteList from './RouteList.vue'

const emit = defineEmits<{ close: [] }>()

const SHIP = data.ship as Mineral[]
// salvage : panneaux et débris d'épave (pas de rareté, pas de prix UEX ni de lieux) ciblables comme les minerais
const SALVAGE = data.salvage as (Signature & { note: string })[]
// gisements au sol (gemmes à pied / au ROC) : amas de 10 à 25, d'où des valeurs comme 39000 = 13 × 3000
const GROUND = data.ground as (Signature & { note: string })[]
type Sig = Signature & { rarity?: Rarity; note?: string }
const ALL: Sig[] = [...SHIP, ...GROUND, ...SALVAGE]
const isGround = (x: Sig) => GROUND.some((g) => g.name === x.name)
const BY_NAME = new Map(ALL.map((m) => [m.name, m]))
const isMineral = (x: Sig): x is Mineral => !!x.rarity
const RARITY_LABEL: Record<Rarity, string> = { legendary: 'Legendary', epic: 'Epic', rare: 'Rare', uncommon: 'Uncommon', common: 'Common' }
const cls = (x: Sig) => `r-${x.rarity ?? (isGround(x) ? 'ground' : 'salvage')}`
const label = (x: Sig) => (x.rarity ? RARITY_LABEL[x.rarity] : isGround(x) ? 'Hand / ROC' : 'Salvage')

// Market et Cargo (prix UEX Corp) : chargés seulement quand on ouvre leur onglet ; Prospecting reste hors ligne
const MarketView = defineAsyncComponent(() => import('./MarketView.vue'))
// Craft (blueprints du Star Citizen Wiki) : chargé seulement à l'ouverture de son onglet
const CraftView = defineAsyncComponent(() => import('./CraftView.vue'))
const CraftMini = defineAsyncComponent(() => import('./CraftMini.vue'))
// où miner (lieux du jeu, même instantané que les blueprints) : chargé au premier « Where › »
const HotspotList = defineAsyncComponent(() => import('./HotspotList.vue'))
const whereOpen = ref<string[]>([])
const toggleWhere = (n: string) => (whereOpen.value = whereOpen.value.includes(n) ? whereOpen.value.filter((x) => x !== n) : [...whereOpen.value, n])
// la route de revente se gère dans l'encart compact (RouteList), ouvert depuis Market
const SECTIONS = [
  { key: 'craft', label: 'Craft' },
  { key: 'prospect', label: 'Prospecting' },
  { key: 'market', label: 'Market' },
] as const

const m = settings.mining
function shrink(): void {
  m.compactView = m.section === 'market' ? 'route' : m.section === 'craft' ? 'craft' : 'rs'
  m.compact = true
}
// anciens onglets Cargo / Route (retirés le 2026-12-01) : on retombe sur Market
if (!SECTIONS.some((s) => s.key === m.section)) m.section = 'market'
// « Market › » sur une carte : prix de revente de ce minerai
function showMarket(name: string): void {
  settings.market.mineral = name
  m.section = 'market'
}
// minerai retiré par une mise à jour des données : on l'oublie
m.targets = m.targets.filter((n) => BY_NAME.has(n))
m.max = clampMax(m.max)
const max = computed({ get: () => m.max, set: (v: number) => (m.max = clampMax(v)) })

// colonnes des multiples (n = nombre de rochers de ce minerai) : 10 par ligne si la place le permet, sinon 5 ou 4 (voir les @container du style)
const cols = (n: number) => ({ '--c10': Math.min(n, 10), '--c5': Math.min(n, 5), '--c4': Math.min(n, 4) })
// encart compact : 5 colonnes au plus, lignes équilibrées (8 → 4×2, 6 → 3×2, 10 → 5×2, 12 → 4×3)
const miniCols = (n: number) => ({ '--mc': Math.ceil(n / Math.ceil(n / 5)) })

// Sur petit écran, la page entière est réduite (zoom sur <html>, viewport.ts) : le panneau annule ce zoom
// pour garder des chiffres à leur vraie taille
const unzoom = ref(1 / pageZoom())

// Encart compact : posé sur la bande RAM, contre le bord droit. Mesuré plutôt que calculé : la bande est réduite
// par le zoom de la page, pas l'encart.
const miniBottom = ref<number | null>(null)
function placeMini(): void {
  const r = document.querySelector('.membar .band')?.getBoundingClientRect()
  miniBottom.value = r && r.height ? Math.round(document.documentElement.clientHeight - r.top) : null
}
const onResize = () => {
  unzoom.value = 1 / pageZoom()
  placeMini()
}
watch(
  () => m.compact,
  async (c) => {
    if (!c) return
    await nextTick()
    placeMini()
  },
  { immediate: true },
)
window.addEventListener('resize', onResize)
onBeforeUnmount(() => window.removeEventListener('resize', onResize))

// ---- Fenêtre complète (modale) ↔ encart compact ----
const dlg = ref<HTMLDialogElement>()
// hauteur de l'en-tête collant, exposée en --bar-h : ce qui colle dessous (catalogue de Craft) se place juste après
const bar = ref<HTMLElement>()
const barH = ref(64)
const barObs = new ResizeObserver(([e]) => (barH.value = Math.round(e!.borderBoxSize[0]?.blockSize ?? e!.contentRect.height)))
watch(bar, (el, old) => {
  if (old) barObs.unobserve(old)
  if (el) barObs.observe(el)
})
onBeforeUnmount(() => barObs.disconnect())
watch(
  () => m.compact,
  async (compact) => {
    if (compact) return
    await nextTick()
    if (dlg.value && !dlg.value.open) dlg.value.showModal()
  },
  { immediate: true },
)
const close = () => emit('close')
// la boîte se ferme aussi par Échap ; en passant en compact elle disparaît : ce n'est pas une fermeture
const onDialogClose = () => {
  if (!m.compact) close()
}
function onClick(e: MouseEvent): void {
  if (backdropClick(e, dlg.value)) close()
}

// ---- Sélection des minerais ----
const query = ref('')
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  return q ? ALL.filter((x) => x.name.toLowerCase().includes(q)) : ALL
})
const groups = computed(() =>
  m.sort === 'rarity'
    ? [
        ...byRarity(filtered.value.filter(isMineral)).map((g) => ({ key: g.rarity as string, label: RARITY_LABEL[g.rarity], items: g.items as Sig[] })),
        { key: 'ground', label: 'Ground (hand / ROC)', items: filtered.value.filter(isGround) },
        { key: 'salvage', label: 'Salvage', items: byName(filtered.value.filter((x) => !isMineral(x) && !isGround(x))) },
      ].filter((g) => g.items.length)
    : [{ key: 'all', label: '', items: byName(filtered.value) }],
)
const isTarget = (name: string) => m.targets.includes(name)
function toggle(name: string): void {
  const i = m.targets.indexOf(name)
  if (i >= 0) m.targets.splice(i, 1)
  else m.targets.push(name)
}
// cibles affichées du plus rare au plus commun
const targets = computed<Sig[]>(() => {
  const list = m.targets.map((n) => BY_NAME.get(n)).filter((x): x is Sig => !!x)
  return [...byRarity(list.filter(isMineral)).flatMap((g) => g.items), ...list.filter(isGround), ...byName(list.filter((x) => !isMineral(x) && !isGround(x)))]
})

// ---- Presets ----
const presetId = ref('')
const preset = computed(() => m.presets.find((p) => p.id === presetId.value))
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))
const presetChanged = computed(() => !!preset.value && !sameSet(preset.value.minerals, m.targets))
function loadPreset(id: string): void {
  presetId.value = id
  const p = preset.value
  if (p) m.targets = p.minerals.filter((n) => BY_NAME.has(n))
  editing.value = null
  menuOpen.value = false
}

// menu des presets (picto disquette, en bas) : s'ouvre vers le haut, se ferme au clic à côté ou par Échap
const menuOpen = ref(false)
const menuEl = ref<HTMLElement>()
function toggleMenu(): void {
  menuOpen.value = !menuOpen.value
  editing.value = null
  confirmDelete.value = null
}
function onOutside(e: PointerEvent): void {
  if (menuOpen.value && menuEl.value && !menuEl.value.contains(e.target as Node)) menuOpen.value = false
}
document.addEventListener('pointerdown', onOutside)
onBeforeUnmount(() => document.removeEventListener('pointerdown', onOutside))
// Échap ferme le menu (ou annule la saisie d'un nom) sans fermer la fenêtre
function onMenuKey(e: KeyboardEvent): void {
  if (e.key !== 'Escape') return
  e.preventDefault()
  if (editing.value) editing.value = null
  else menuOpen.value = false
}

// saisie d'un nom : 'new' (enregistrer la sélection) ou l'id du preset renommé
const editing = ref<string | null>(null)
const presetName = ref('')
const nameEl = ref<HTMLInputElement[]>()
async function startEdit(target: string): Promise<void> {
  editing.value = target
  presetName.value = target === 'new' ? '' : (m.presets.find((p) => p.id === target)?.name ?? '')
  await nextTick()
  nameEl.value?.[0]?.focus()
  nameEl.value?.[0]?.select()
}
function commitName(): void {
  const name = presetName.value.trim().slice(0, 40)
  if (name && editing.value === 'new') {
    const p = { id: Date.now().toString(36), name, minerals: [...m.targets] }
    m.presets.push(p)
    presetId.value = p.id
  } else if (name) {
    const p = m.presets.find((x) => x.id === editing.value)
    if (p) p.name = name
  }
  editing.value = null
}
function updatePreset(): void {
  if (preset.value) preset.value.minerals = [...m.targets]
}
// suppression en deux clics : le premier arme la croix (rouge), le second supprime
const confirmDelete = ref<string | null>(null)
let confirmTimer = 0
function deletePreset(id: string): void {
  if (confirmDelete.value !== id) {
    confirmDelete.value = id
    clearTimeout(confirmTimer)
    confirmTimer = window.setTimeout(() => (confirmDelete.value = null), 3000)
    return
  }
  clearTimeout(confirmTimer)
  confirmDelete.value = null
  m.presets = m.presets.filter((p) => p.id !== id)
  if (presetId.value === id) presetId.value = ''
}

// ---- Copier (Discord, chat du jeu) ----
// Hors HTTPS (téléphone sur le Wi-Fi), l'API presse-papiers n'existe pas : repli sur execCommand
const copyState = ref<'' | 'ok' | 'fail'>('')
let copyTimer = 0
async function copy(): Promise<void> {
  const text = clipboardText(targets.value, m.max)
  let ok = false
  try {
    await navigator.clipboard.writeText(text)
    ok = true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.setAttribute('readonly', '')
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0'
    dlg.value?.append(ta) // dans la boîte : une page modale ne laisse rien sélectionner en dehors
    ta.select()
    try {
      ok = document.execCommand('copy')
    } catch {
      ok = false
    }
    ta.remove()
  }
  copyState.value = ok ? 'ok' : 'fail'
  clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => (copyState.value = ''), 1800)
}

// ---- Recherche inverse : champ toujours visible, résultats au fil de la frappe ----
const sig = ref('')
const rs = computed(() => parseSignature(sig.value))
const matches = computed(() => (rs.value ? identify(rs.value, ALL, m.max) : []))
</script>

<template>
  <!-- ===== Compact : petit encart en bas à droite, l'écran du vaisseau reste visible et utilisable ===== -->
  <aside v-if="m.compact" class="mini" :class="{ rs: m.compactView === 'rs' }" :style="{ zoom: unzoom, bottom: miniBottom !== null ? `${miniBottom}px` : undefined }" aria-label="Mining signatures">
    <header>
      <!-- contenu de l'encart : liste de craft, signatures des cibles, ou route de revente -->
      <div class="views" role="group" aria-label="Show">
        <button type="button" :class="{ on: m.compactView === 'craft' }" :aria-pressed="m.compactView === 'craft'" @click="m.compactView = 'craft'">
          Craft<template v-if="settings.craft.list.length"> · {{ settings.craft.list.length }}</template>
        </button>
        <button type="button" :class="{ on: m.compactView === 'rs' }" :aria-pressed="m.compactView === 'rs'" @click="m.compactView = 'rs'">RS targets</button>
        <button type="button" :class="{ on: m.compactView === 'route' }" :aria-pressed="m.compactView === 'route'" @click="m.compactView = 'route'">
          Route<template v-if="settings.market.route.length"> · {{ settings.market.route.filter((s) => !s.done).length }}</template>
        </button>
      </div>
      <!-- pictos en SVG (pas en caractères : ⤢ et ✕ n'ont pas la même ligne de base selon la police) -->
      <button type="button" title="Open the full finder" aria-label="Open the full finder" @click="m.compact = false">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7 1.5h3.5V5M10.5 1.5 6.5 5.5M5 10.5H1.5V7M1.5 10.5l4-4" /></svg>
      </button>
      <button type="button" title="Close" aria-label="Close" @click="close">
        <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" /></svg>
      </button>
    </header>
    <RouteList v-if="m.compactView === 'route'" compact />
    <CraftMini v-else-if="m.compactView === 'craft'" />
    <template v-else>
      <p v-if="!targets.length" class="none">No target. Open the full finder to pick minerals.</p>
      <div v-for="t in targets" :key="t.name" class="mrow" :class="cls(t)">
        <b>{{ t.name }}</b>
        <ol :style="miniCols(shownFor(t, m.max))">
          <li v-for="(v, i) in multiples(t.rs, shownFor(t, m.max))" :key="i" :class="{ unlikely: i >= likelyMax(t) }"><i>{{ i + 1 }}×</i>{{ v }}</li>
        </ol>
      </div>
    </template>
  </aside>

  <!-- ===== Fenêtre complète ===== -->
  <dialog v-else ref="dlg" class="box" :style="{ zoom: unzoom }" aria-labelledby="mn-title" @click="onClick" @close="onDialogClose">
    <button type="button" class="x" aria-label="Close" title="Close" @click="close">✕</button>
    <div class="frame" :style="{ '--bar-h': `${barH}px` }">
      <header ref="bar" class="bar">
        <div class="id">
          <h2 id="mn-title">Mining computer</h2>
          <span class="db">{{ m.section === 'prospect' ? `RS DATABASE · ${data.gameVersion}` : m.section === 'craft' ? 'BLUEPRINTS · STAR CITIZEN WIKI' : 'MARKET DATA · UEX CORP' }}</span>
        </div>
        <!-- sections : signatures (hors ligne), prix de revente, cargaison (UEX Corp) -->
        <nav class="sections" aria-label="Section">
          <button v-for="s in SECTIONS" :key="s.key" type="button" :class="{ on: m.section === s.key }" :aria-pressed="m.section === s.key" @click="m.section = s.key">{{ s.label }}</button>
        </nav>
        <template v-if="m.section === 'prospect'">
          <!-- recherche inverse : on tape la valeur du scanner, les correspondances s'affichent dessous -->
          <label class="lookup" :class="{ bad: sig.trim() && !rs }">
            <b>RS</b>
            <input v-model="sig" type="text" inputmode="numeric" placeholder="Identify a signal…" autocomplete="off" spellcheck="false" aria-label="Identify a scanned signature (RS)" />
            <button v-if="sig" type="button" aria-label="Clear" title="Clear" @click="sig = ''">✕</button>
          </label>
          <div class="tools">
            <label class="rocks" title="Largest cluster shown and searched">
              <span>Max rocks</span>
              <NumberStepper v-model="max" label="Max rocks" :min="1" :max="MAX_ROCKS_LIMIT" />
            </label>
          </div>
        </template>
        <!-- prix d'une ancienne version du jeu : mise à jour proposée ici, visible sans défiler (sinon : pied de Market) -->
        <button v-if="m.section === 'market' && marketOutdated" type="button" class="update" :disabled="updating" :title="marketStatus?.error ? `Update failed: ${marketStatus.error}` : 'Download the prices for the new game version from UEX Corp'" @click="updateMarket">
          {{ updating ? 'Updating…' : marketStatus?.error ? 'Update failed · retry' : `Update market data (${marketStatus!.latest})` }}
        </button>
        <!-- réduire en encart (l'inverse du ⤢ de l'encart) : liste depuis Craft, signatures depuis Prospecting, route depuis Market -->
        <button type="button" class="shrink" :title="m.section === 'market' ? 'Shrink to a corner box with your sell route' : m.section === 'craft' ? 'Shrink to a corner box with your build list' : 'Shrink to a corner box with your target signatures'" aria-label="Shrink to corner box" @click="shrink">
          <svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" /><path d="M5.5 5.5l4 4M9.5 6v3.5H6" /></svg>
        </button>
      </header>

      <MarketView v-if="m.section === 'market'" />
      <CraftView v-else-if="m.section === 'craft'" />
      <template v-else>
      <!-- résultats de la recherche inverse -->
      <section v-if="sig.trim()" class="found" aria-live="polite">
        <p v-if="!rs" class="note warn">Enter a whole number, as shown on your scanner (for example 12810).</p>
        <template v-else>
          <ul v-if="matches.length" class="matches">
            <li v-for="r in matches" :key="r.item.name" :class="[cls(r.item), { tgt: isTarget(r.item.name) }]">
              <b>{{ r.item.name }}</b>
              <span class="calc">{{ r.rocks }} rock{{ r.rocks > 1 ? 's' : '' }} × {{ r.item.rs }}</span>
              <span class="tag">{{ isTarget(r.item.name) ? 'Target' : label(r.item) }}</span>
            </li>
          </ul>
          <p class="note" :class="{ warn: !matches.length }">
            <template v-if="!matches.length">No exact match for {{ rs }} within each ore's cluster size: maybe a mixed cluster, or something else.</template>
            <template v-else>Exact multiples, not a confirmed identification: a mixed cluster can show the same number.</template>
          </p>
        </template>
      </section>

      <div class="targets">
        <aside class="picker" aria-label="Minerals">
          <!-- recherche, tri -->
          <div class="row">
            <input v-model="query" class="search" type="search" placeholder="Search…" aria-label="Search a mineral" autocomplete="off" spellcheck="false" />
            <button type="button" class="btn sm ghost" :title="m.sort === 'rarity' ? 'Sorted by rarity' : 'Sorted A to Z'" @click="m.sort = m.sort === 'rarity' ? 'name' : 'rarity'">
              {{ m.sort === 'rarity' ? 'Rarity' : 'A–Z' }}
            </button>
          </div>
          <div class="count">
            <span>{{ m.targets.length }} selected</span>
            <button v-if="m.targets.length" type="button" class="link" @click="m.targets = []">Clear</button>
          </div>

          <!-- (pas de classe .list : base.scss en fait une grille qui étire les lignes) -->
          <div class="minerals">
            <template v-for="g in groups" :key="g.key">
              <h3 v-if="g.label" :class="`r-${g.key}`">{{ g.label }}</h3>
              <button
                v-for="x in g.items"
                :key="x.name"
                type="button"
                class="item"
                :class="[cls(x), { on: isTarget(x.name) }]"
                :aria-pressed="isTarget(x.name)"
                @click="toggle(x.name)"
              >
                <span class="name">{{ x.name }}</span>
                <span class="rs">{{ x.rs }}</span>
              </button>
            </template>
            <p v-if="!filtered.length" class="empty">No mineral matches “{{ query }}”.</p>
          </div>
        </aside>

        <!-- lecture : signatures des cibles -->
        <section class="readout" aria-label="Target signatures">
          <p v-if="!targets.length" class="empty big">Pick the minerals you're after. Their signatures show up here, ready to glance at while you scan.</p>
          <article v-for="t in targets" :key="t.name" class="card" :class="cls(t)">
            <header>
              <b>{{ t.name }}</b>
              <span class="tag">{{ label(t) }}</span>
              <span class="base"><small>BASE</small>{{ t.rs }}</span>
              <button v-if="t.rarity" type="button" class="sell" :title="`Where to sell ${t.name}`" @click="showMarket(t.name)">Market ›</button>
              <button type="button" class="rm" :aria-label="`Remove ${t.name}`" title="Remove" @click="toggle(t.name)">✕</button>
            </header>
            <ol class="cells" :style="cols(shownFor(t, m.max))">
              <li v-for="(v, i) in multiples(t.rs, shownFor(t, m.max))" :key="i" :class="{ unlikely: i >= likelyMax(t) }" :title="i >= likelyMax(t) ? 'Larger than the known cluster size for this ore' : undefined">
                <small>×{{ i + 1 }}</small><span>{{ v }}</span>
              </li>
            </ol>
            <p v-if="t.note" class="snote">{{ t.note }}</p>
            <!-- lieux de minage : sous les valeurs radar, dépliables -->
            <button v-if="t.rarity" type="button" class="wtm" :class="{ on: whereOpen.includes(t.name) }" :aria-expanded="whereOpen.includes(t.name)" @click="toggleWhere(t.name)">
              <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" /></svg>
              Where to mine {{ t.name }}
            </button>
            <HotspotList v-if="whereOpen.includes(t.name)" class="where" :material="materialOf(t.name)" />
          </article>
        </section>
      </div>

      <footer class="foot">
        <div class="legal">
          <p>Multiples are math references, not a promise that such clusters spawn. Signature values from game {{ data.introducedIn }}, checked for {{ data.gameVersion }}.</p>
          <p class="src">
            Sources:
            <template v-for="(s, i) in data.sources" :key="s.url"><a :href="s.url" target="_blank" rel="noopener">{{ s.name }}</a><template v-if="i < data.sources.length - 1"> · </template></template>
          </p>
        </div>

        <!-- presets : picto disquette, menu qui s'ouvre vers le haut -->
        <div ref="menuEl" class="presets" @keydown="onMenuKey">
          <button type="button" class="ico" :class="{ on: menuOpen }" :aria-expanded="menuOpen" aria-haspopup="true" :title="preset ? `Presets · ${preset.name}` : 'Presets'" aria-label="Presets" @click="toggleMenu">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 2.5h9l2 2v9h-11z" /><path d="M5 2.5v3.5h5.5V2.5M5 13.5V9.5h6v4" /></svg>
            <span v-if="preset" class="cur">{{ preset.name }}<template v-if="presetChanged">*</template></span>
          </button>
          <div v-if="menuOpen" class="menu" role="menu">
            <form v-if="editing === 'new'" class="edit" @submit.prevent="commitName">
              <input ref="nameEl" v-model="presetName" type="text" maxlength="40" placeholder="Preset name" aria-label="Preset name" autocomplete="off" spellcheck="false" />
              <button type="submit" :disabled="!presetName.trim()">Save</button>
            </form>
            <button v-else type="button" class="act" role="menuitem" :disabled="!m.targets.length" @click="startEdit('new')">
              {{ m.targets.length ? 'Save selection as…' : 'Select minerals to save a preset' }}
            </button>
            <button v-if="presetChanged" type="button" class="act" role="menuitem" @click="updatePreset">Update “{{ preset!.name }}”</button>
            <ul v-if="m.presets.length">
              <li v-for="p in m.presets" :key="p.id" :class="{ cur: p.id === presetId }">
                <form v-if="editing === p.id" class="edit" @submit.prevent="commitName">
                  <input ref="nameEl" v-model="presetName" type="text" maxlength="40" aria-label="New name" autocomplete="off" spellcheck="false" />
                  <button type="submit" :disabled="!presetName.trim()">OK</button>
                </form>
                <template v-else>
                  <button type="button" class="load" role="menuitem" @click="loadPreset(p.id)">
                    <span>{{ p.name }}</span><small>{{ p.minerals.length }}</small>
                  </button>
                  <button type="button" class="mini-ico" title="Rename" :aria-label="`Rename ${p.name}`" @click="startEdit(p.id)">
                    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 10l.6-2.4L8.2 2l1.8 1.8-5.6 5.6z" /></svg>
                  </button>
                  <button type="button" class="mini-ico del" :class="{ armed: confirmDelete === p.id }" :title="confirmDelete === p.id ? 'Click again to delete' : 'Delete'" :aria-label="`Delete ${p.name}`" @click="deletePreset(p.id)">
                    <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 2.5l7 7M9.5 2.5l-7 7" /></svg>
                  </button>
                </template>
              </li>
            </ul>
            <p v-else class="none">No preset yet.</p>
          </div>
        </div>

        <!-- copier les signatures (Discord, chat du jeu) : deux carrés, coche une fois copié -->
        <button type="button" class="ico" :class="copyState" :disabled="!targets.length" :title="copyState === 'ok' ? 'Copied' : copyState === 'fail' ? 'Copy failed' : 'Copy signatures for Discord or in-game chat'" aria-label="Copy signatures" @click="copy">
          <svg v-if="copyState === 'ok'" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3 3 7-7" /></svg>
          <svg v-else viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" /><path d="M10.5 3.5v-1h-8v8h1" /></svg>
          <span v-if="copyState" class="cur">{{ copyState === 'ok' ? 'Copied' : 'Copy failed' }}</span>
        </button>
      </footer>
      </template>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
// couleurs de rareté (fixes : restent lisibles quand l'interface change de teinte)
.r-legendary {
  --r: #f2c23b;
}
.r-epic {
  --r: #c58bff;
}
.r-rare {
  --r: #4fa9ff;
}
.r-uncommon {
  --r: #5ee87a;
}
.r-common {
  --r: #a9cfcd;
}
.r-salvage {
  --r: #d9a066;
}
.r-ground {
  --r: #8fd18a;
}

button:focus-visible,
select:focus-visible,
a:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: 1px;
}

// ---- Encart compact (bas droite, au-dessus de la bande mémoire et sous son détail déplié) ----
// collé au bord droit et posé sur la bande RAM, comme un onglet : sans bordure à droite ni en bas,
// seul le coin haut gauche coupé (bottom exact posé en JS, placeMini ; valeur CSS = repli)
.mini {
  position: fixed;
  right: env(safe-area-inset-right, 0px);
  bottom: calc(51px + env(safe-area-inset-bottom, 0px));
  z-index: 45;
  width: 340px;
  max-height: calc(100vh - 140px);

  // signatures : s'élargit si « 10×42700 » ne tient pas dans 5 colonnes
  &.rs {
    width: max-content;
    min-width: 340px;
    max-width: calc(100vw - 20px);
  }
  overflow: auto;
  padding: 6px 10px 8px 12px;
  border: 1px solid var(--cyan-dim);
  border-right: 0;
  border-bottom: 0;
  clip-path: polygon(8px 0, 100% 0, 100% 100%, 0 100%, 0 8px);
  background:
    linear-gradient(135deg, var(--cyan-dim) 0 calc(8px * 0.7071 + 1px), transparent 0),
    color-mix(in srgb, var(--panel) 94%, transparent);
  color: var(--text);

  header {
    display: flex;
    align-items: center;
    gap: 2px;
    margin-bottom: 4px;

    // RS targets | Route
    .views {
      display: flex;
      flex: 1;
      gap: 10px;

      button {
        padding: 2px 0;
        border: 0;
        border-bottom: 1px solid transparent;
        background: none;
        @include label;
        font-size: 10px;
        font-weight: 600;
        cursor: pointer;

        &:hover {
          color: var(--text);
        }

        &.on {
          border-bottom-color: var(--cyan);
          color: var(--cyan);
        }
      }
    }

    > button {
      display: grid;
      place-items: center;
      width: 22px;
      height: 22px;
      padding: 0;
      border: 0;
      background: none;
      color: var(--muted);
      cursor: pointer;

      svg {
        width: 11px;
        height: 11px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.4;
        stroke-linecap: round;
        stroke-linejoin: round;
      }

      &:hover {
        color: var(--cyan);
        background: var(--off);
      }
    }
  }

  .none {
    color: var(--muted);
    font-size: 11px;
  }
}

.mrow {
  padding: 4px 0 4px 8px;
  border-left: 2px solid var(--r);

  & + & {
    margin-top: 4px;
  }

  b {
    display: block;
    color: var(--r);
    font: 700 11px var(--font-num);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  ol {
    display: grid;
    grid-template-columns: repeat(var(--mc, 5), 1fr);
    gap: 0 8px;
    margin: 1px 0 0;
    padding: 0;
    list-style: none;
  }

  li {
    @include numeric;
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    white-space: nowrap;

    &.unlikely {
      opacity: 0.4;
    }
  }

  i {
    margin-right: 1px;
    color: var(--amber);
    font-style: normal;
  }
}

// ---- Boîte complète (même gabarit que Sessions) ----
.box {
  width: min(1180px, calc(100vw - 120px));
  height: calc(100vh - 96px);
  max-width: none;
  max-height: none;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  overflow: visible;

  &::backdrop {
    background: rgb(0 0 0 / 70%);
  }
}

.frame {
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: 100%;
  padding: 12px 16px 14px;
  overflow: auto;
  border: 1px solid var(--cyan-dim);
  @include bevel-edges-bg(10px, var(--cyan-dim), var(--panel));
  @include bevel(10px);
}

.x {
  position: absolute;
  top: 0;
  left: calc(100% + 10px);
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--cyan-dim);
  background: var(--panel);
  color: var(--cyan);
  font-size: 15px;
  cursor: pointer;

  &:hover {
    border-color: var(--cyan);
    background: var(--off);
  }
}

// ---- En-tête ----
// collant (position: sticky) : reste en haut du cadre quand le contenu défile. Il remonte dans la marge haute
// du cadre (12 px) pour que rien ne passe au-dessus de lui ; fond plein pour masquer ce qui défile dessous.
.bar {
  position: sticky;
  top: -12px;
  z-index: 3;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 18px;
  margin-top: -12px;
  padding: 12px 0 10px;
  border-bottom: 1px solid var(--line);
  background: var(--panel);
}

.id {
  display: grid;
  gap: 2px;
}

h2 {
  margin: 0;
  @include label;
  color: var(--cyan);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.18em;
}

.db {
  @include numeric;
  color: var(--muted);
  font-size: 10px;
  letter-spacing: 0.14em;
}

// sections, biseautées comme les onglets Player / Ship
.sections {
  display: flex;
  gap: 4px;

  button {
    @include bevel(7px);
    @include bevel-edges(7px);
    position: relative;
    padding: 6px 14px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--muted);
    font: 600 11px var(--font-num);
    letter-spacing: 0.14em;
    text-transform: uppercase;
    cursor: pointer;

    &:hover {
      border-color: var(--amber);
      color: var(--amber);
    }

    &.on {
      border-color: var(--cyan);
      background: color-mix(in srgb, var(--cyan) 14%, var(--panel));
      color: var(--cyan);
    }
  }
}

// réduire en encart : petit bouton picto, tout à droite de l'en-tête
.shrink {
  display: grid;
  flex: none;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  padding: 0;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  cursor: pointer;

  // 16 px dans un cadre de 26 px intérieurs : 5 px de chaque côté, sur des pixels entiers (net, bien centré)
  svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1;
    stroke-linecap: square;
  }

  &:hover {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }
}

// en Prospecting, les réglages prennent déjà la place libre : le bouton se colle à eux (de même pour « Update market data »)
.tools ~ .shrink,
.update ~ .shrink {
  margin-left: 0;
}

.update {
  height: 28px;
  margin-left: auto;
  padding: 0 10px;
  border: 1px solid var(--amber);
  background: var(--panel);
  color: var(--amber);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
}

// lien vers les prix de revente d'un minerai (carte de Prospecting)
.sell {
  padding: 0 4px;
  border: 0;
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover,
  &.on {
    color: var(--cyan);
  }
}

// salvage : ce que la valeur désigne
.snote {
  margin: 8px 0 0;
  color: var(--muted);
  font: 500 11px var(--font-ui);
}

// « Where to mine » : bandeau sous les multiples d'une carte, déplie les lieux de minage
.wtm {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  margin-top: 8px;
  padding: 6px 0 0;
  border: 0;
  border-top: 1px solid var(--line);
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-align: left;
  text-transform: uppercase;
  cursor: pointer;

  svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    transition: transform 0.15s ease;
  }

  &:hover,
  &.on {
    color: var(--cyan);
  }

  &.on svg {
    transform: rotate(180deg);
  }
}

// lieux de minage, dépliés sous « Where to mine »
.where {
  margin-top: 8px;
}

// champ de recherche inverse : look « écran de scanner »
.lookup {
  @include bevel(7px);
  display: flex;
  align-items: center;
  gap: 8px;
  width: 280px;
  height: 34px;
  padding: 0 6px 0 12px;
  border-left: 2px solid var(--cyan);
  background: repeating-linear-gradient(0deg, rgb(99 228 221 / 4%) 0 1px, transparent 1px 3px), var(--bg);

  &:focus-within {
    background-color: var(--off);
  }

  &.bad {
    border-left-color: var(--amber);
  }

  b {
    @include label;
    color: var(--cyan);
    font-size: 11px;
    font-weight: 600;
  }

  input {
    @include numeric;
    flex: 1;
    height: 100%;
    padding: 0;
    border: 0;
    background: none;
    font-size: 18px;
    letter-spacing: 0.05em;

    &::placeholder {
      font: 500 12px var(--font-ui);
      letter-spacing: 0.04em;
    }
  }

  button {
    padding: 0 4px;
    border: 0;
    background: none;
    color: var(--muted);
    font-size: 12px;
    cursor: pointer;

    &:hover {
      color: var(--cyan);
    }
  }
}

.tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin-left: auto;
}

.rocks {
  display: inline-flex;
  align-items: center;
  gap: 6px;

  > span {
    @include label;
    font-size: 10px;
  }
}

.btn {
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  font: 500 11px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }

  &.ok {
    border-color: var(--cyan);
    color: var(--cyan);
  }

  &.fail,
  &.danger {
    border-color: var(--red);
    color: var(--red);
  }

  &.sm {
    height: 24px;
    padding: 0 8px;
    font-size: 10px;
  }

  &.ghost {
    background: none;
  }
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

input,
select {
  height: 26px;
  min-width: 0;
  padding: 0 8px;
  border: 1px solid var(--line);
  background: var(--bg);
  color: var(--cyan);
  font: 600 12px var(--font-ui);
  letter-spacing: 0.04em;
  outline: none;

  &:focus {
    border-color: var(--cyan);
  }

  &::placeholder {
    color: var(--muted);
    font-weight: 500;
  }
}

select {
  flex: 1;
  cursor: pointer;
}

p {
  margin: 0;
  font: 500 12px/1.45 var(--font-ui);
  letter-spacing: 0.02em;
}

.empty {
  color: var(--muted);

  &.big {
    padding: 24px 4px;
    font-size: 13px;
  }
}

// ---- Résultats de la recherche inverse ----
.found {
  display: grid;
  gap: 6px;
  flex: none;
}

.matches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    @include bevel(7px);
    display: flex;
    align-items: baseline;
    gap: 10px;
    padding: 7px 12px;
    border-left: 3px solid var(--r);
    background: color-mix(in srgb, var(--r) 9%, var(--bg));

    &.tgt {
      box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--r) 60%, transparent);
    }
  }

  b {
    color: var(--r);
    font: 700 17px var(--font-num);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .calc {
    @include numeric;
    color: var(--text);
    font-size: 15px;
  }
}

.note {
  color: var(--muted);
  font-size: 11px;

  &.warn {
    color: var(--amber);
  }
}

// ---- Cibles : sélecteur à gauche, lecture à droite ----
.targets {
  display: grid;
  grid-template-columns: 250px 1fr;
  gap: 16px;
  flex: 1;
  min-height: 0;
}

.picker {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 0;
}

.row {
  display: flex;
  gap: 6px;

  input {
    flex: 1;
  }
}


.count {
  display: flex;
  justify-content: space-between;
  @include label;
  font-size: 10px;
}

// liste en colonne : une recherche n'étire pas les lignes restantes
.minerals {
  display: flex;
  flex-direction: column;
  flex: 1;
  min-height: 120px;
  overflow: auto;

  h3 {
    flex: none;
    margin: 10px 0 4px;
    @include label;
    color: var(--r);
    font-size: 10px;
    font-weight: 600;

    &:first-child {
      margin-top: 0;
    }
  }
}

.item {
  display: flex;
  flex: none;
  justify-content: space-between;
  align-items: center;
  width: 100%;
  padding: 5px 8px 5px 10px;
  border: 0;
  border-left: 2px solid color-mix(in srgb, var(--r) 45%, transparent);
  background: none;
  color: var(--text);
  font: 500 13px var(--font-ui);
  text-align: left;
  cursor: pointer;

  .rs {
    @include numeric;
    color: var(--muted);
    font-size: 12px;
  }

  &:hover {
    background: var(--off);
  }

  &.on {
    border-left-color: var(--r);
    background: color-mix(in srgb, var(--r) 13%, transparent);

    .name {
      color: var(--r);
      font-weight: 600;
    }

    .rs {
      color: var(--text);
    }
  }
}

// lecture : fond à lignes de balayage, comme les écrans MFD
.readout {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
  overflow: auto;
  padding: 2px;
  container-type: inline-size;
}

.card {
  @include bevel(8px);
  position: relative;
  flex: none;
  padding: 8px 10px 10px;
  border-left: 3px solid var(--r);
  background:
    repeating-linear-gradient(0deg, rgb(99 228 221 / 3%) 0 1px, transparent 1px 3px),
    color-mix(in srgb, var(--r) 6%, var(--bg));

  > header {
    display: flex;
    align-items: baseline;
    gap: 10px;
    margin-bottom: 8px;

    b {
      color: var(--r);
      font: 700 16px var(--font-num);
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
  }

  .base {
    @include numeric;
    margin-left: auto;
    color: var(--text);
    font-size: 15px;
    font-weight: 600;

    small {
      margin-right: 6px;
      @include label;
      font-size: 9px;
    }
  }
}

.tag {
  @include label;
  color: var(--r, var(--muted));
  font-size: 9px;
  opacity: 0.85;
}

.rm {
  padding: 0 2px;
  border: 0;
  background: none;
  color: var(--muted);
  font-size: 12px;
  cursor: pointer;

  &:hover {
    color: var(--red);
  }
}

// multiples : grandes valeurs, lisibles de loin
.cells {
  display: grid;
  grid-template-columns: repeat(var(--c10), minmax(0, 1fr));
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: flex;
    flex-direction: column;
    padding: 4px 8px 5px;
    border: 1px solid var(--line);
    background: rgb(0 0 0 / 25%);

    &:first-child {
      border-color: color-mix(in srgb, var(--r) 55%, transparent);
    }

    // au-delà de la taille d'amas connue pour la rareté : affiché à la demande, mais peu probable
    &.unlikely {
      border-style: dashed;
      opacity: 0.4;
    }
  }

  small {
    @include numeric;
    color: var(--muted);
    font-size: 10px;
    letter-spacing: 0.08em;
  }

  span {
    @include numeric;
    color: var(--text);
    font-size: 19px;
    font-weight: 600;
    letter-spacing: 0.03em;
  }
}

// la largeur disponible décide du nombre de colonnes (lignes pleines : 10, 2 × 5 ou 4 par ligne)
@container (width < 820px) {
  .cells {
    grid-template-columns: repeat(var(--c5), minmax(0, 1fr));
  }
}

@container (width < 440px) {
  .cells {
    grid-template-columns: repeat(var(--c4), minmax(0, 1fr));
  }
}

// ---- Pied : avertissement et sources à gauche, presets et copie à droite ----
.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--line);

  .legal {
    display: grid;
    flex: 1;
    gap: 2px;
    min-width: 0;
  }

  p {
    color: var(--muted);
    font-size: 10px;
  }

  a {
    color: var(--cyan);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }
}

// boutons pictos du pied (disquette, copie)
.ico {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 28px;
  min-width: 28px;
  padding: 0 7px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  cursor: pointer;

  svg {
    flex: none;
    width: 14px;
    height: 14px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linejoin: round;
    stroke-linecap: round;
  }

  .cur {
    max-width: 140px;
    overflow: hidden;
    font: 500 10px var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  &:hover:not(:disabled),
  &.on {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  &.ok {
    border-color: var(--cyan);
    color: var(--cyan);
  }

  &.fail {
    border-color: var(--red);
    color: var(--red);
  }
}

// menu des presets : au-dessus du bouton, aligné à droite, défile au-delà de ~8 presets
.presets {
  position: relative;
  flex: none;
}

.menu {
  position: absolute;
  right: 0;
  bottom: calc(100% + 6px);
  z-index: 5;
  width: 260px;
  padding: 4px;
  border: 1px solid var(--cyan-dim);
  background: var(--panel);
  box-shadow: 0 6px 20px rgb(0 0 0 / 50%);

  ul {
    max-height: 232px;
    margin: 4px 0 0;
    padding: 4px 0 0;
    overflow: auto;
    border-top: 1px solid var(--line);
    list-style: none;
  }

  li {
    display: flex;
    align-items: center;

    &.cur .load span {
      color: var(--cyan);
      font-weight: 600;
    }
  }

  .none {
    padding: 6px 8px 2px;
    color: var(--muted);
    font-size: 11px;
  }
}

.act,
.load {
  display: flex;
  flex: 1;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 6px 8px;
  border: 0;
  background: none;
  color: var(--text);
  font: 500 12px var(--font-ui);
  text-align: left;
  cursor: pointer;

  &:hover:not(:disabled) {
    background: var(--off);
    color: var(--cyan);
  }

  &:disabled {
    color: var(--muted);
    cursor: default;
  }
}

.act {
  width: 100%;
  color: var(--cyan);
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.load {
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    @include numeric;
    flex: none;
    color: var(--muted);
    font-size: 10px;
  }
}

.mini-ico {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  svg {
    width: 10px;
    height: 10px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.3;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  &:hover {
    background: var(--off);
    color: var(--cyan);
  }

  &.del:hover,
  &.armed {
    color: var(--red);
  }

  &.armed {
    background: color-mix(in srgb, var(--red) 15%, transparent);
  }
}

.edit {
  display: flex;
  flex: 1;
  gap: 4px;
  padding: 2px;

  input {
    flex: 1;
  }

  button {
    padding: 0 8px;
    border: 1px solid var(--cyan-dim);
    background: none;
    color: var(--cyan);
    font: 500 10px var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;

    &:disabled {
      opacity: 0.4;
      cursor: default;
    }
  }
}

// ---- Téléphone / petit écran : boîte plein écran, croix dans le cadre, sélecteur au-dessus ----
@include phone {
  .box {
    width: calc(100vw - 12px);
    height: calc(100dvh - 12px);
  }

  .x {
    top: 6px;
    left: auto;
    right: 6px;
    z-index: 1;
    width: 30px;
    height: 30px;
  }

  .frame {
    padding: 8px 10px 10px;
  }

  // en-tête collant : même calage sur la marge haute réduite (8 px)
  .bar {
    top: -8px;
    margin-top: -8px;
    padding-top: 8px;
  }

  .bar {
    padding-right: 36px;
  }

  .lookup {
    width: 100%;
  }

  .targets {
    grid-template-columns: 1fr;
  }

  .minerals {
    max-height: 38vh;
  }

  .mini {
    left: 0;
    width: auto;
  }
}
</style>
