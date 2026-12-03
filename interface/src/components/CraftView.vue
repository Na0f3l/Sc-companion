<script setup lang="ts">
// Craft (premier onglet du Mining computer) : choisir ce qu'on veut fabriquer → total des matériaux → les minerais
// de vaisseau partent dans les cibles de Prospecting (signatures), et Market › dit où revendre l'excédent.
// Données : blueprints du Star Citizen Wiki (craftData.ts), chargées à la première ouverture de l'onglet.
// Calculs : src/craft.ts (testés).
import { computed, onMounted, reactive, ref } from 'vue'
import { addItem, amount, duration, methodLabel, search, totals, type Blueprint } from '@/craft'
import { craftData, craftError, craftState, craftStatus, craftUpdating, loadBlueprints, updateBlueprints } from '@/craftData'
import { ORE_BY_NAME } from '@/ores'
import { settings } from '@/settings'
import HotspotList from './HotspotList.vue'

const c = settings.craft
const m = settings.mining
const SHOWN = 150 // résultats affichés au plus (le catalogue en compte ~1600)

const ORES = new Set(ORE_BY_NAME.keys())
const data = computed(() => craftData.value)
const byId = computed(() => new Map((data.value?.blueprints ?? []).map((b) => [b.id, b])))
const types = computed(() => [...new Set((data.value?.blueprints ?? []).map((b) => b.type))].sort())
const found = computed(() => (data.value ? search(data.value.blueprints, c.query, c.type) : []))

const total =computed(() => (data.value ? totals(c.list, data.value, ORES) : null))
const ship = computed(() => total.value?.lines.filter((l) => l.ore) ?? [])
const other = computed(() => total.value?.lines.filter((l) => !l.ore) ?? [])

// « Where to mine » : matériau affiché (le premier qui a des lieux, tant qu'on n'en a pas choisi un)
const hasSpots = (name: string) => !!data.value?.spots?.[name]?.length || !!data.value?.materials[name]?.where
const where = ref('')
const whereLine = computed(() => {
  const lines = (total.value?.lines ?? []).filter((l) => hasSpots(l.name))
  return lines.find((l) => l.name === where.value) ?? lines[0] ?? null
})

// ---- survol d'un objet (liste ou résultats de recherche) : ce qu'il demande, pour sa quantité ----
// Petit panneau à droite de la colonne (la liste défile : il est posé sur .catalog, pas dans la liste).
const catalogEl = ref<HTMLElement>()
const peek = ref<{ id: string; top: number } | null>(null)
function showPeek(e: Event, id: string): void {
  const box = catalogEl.value
  if (!box || !byId.value.get(id)) return
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const b = box.getBoundingClientRect()
  const scale = b.width / box.offsetWidth || 1 // zoom CSS de la page / de la fenêtre
  peek.value = { id, top: (r.top - b.top) / scale }
}
const peekItem = computed(() => {
  const p = peek.value
  if (!p || !data.value) return null
  const b = byId.value.get(p.id)
  // dans la liste : sa quantité ; sinon celle saisie avant « Add »
  const it = c.list.find((x) => x.id === p.id) ?? { id: p.id, qty: qtyOf(p.id) }
  if (!b) return null
  return { b, qty: it.qty, top: p.top, ...totals([it], data.value, ORES) }
})

const sub = (b: Blueprint) => [b.type, b.size !== null ? `S${b.size}` : '', duration(b.time)].filter(Boolean).join(' · ')
const inList = (id: string) => c.list.some((x) => x.id === id)
// quantité saisie dans le catalogue, par blueprint (1 par défaut), avant « Add »
const pending = reactive<Record<string, number>>({})
const qtyOf = (id: string) => pending[id] ?? 1
function setPending(id: string, raw: string): void {
  const n = Math.floor(Number(raw))
  pending[id] = Number.isFinite(n) && n >= 1 ? Math.min(n, 999) : 1
}
const bumpPending = (id: string, d: number) => (pending[id] = Math.min(999, Math.max(1, qtyOf(id) + d)))
// « Add » : dans la liste, et ses minerais de vaisseau rejoignent les cibles de Prospecting et les minerais de Market
function add(id: string): void {
  c.list = addItem(c.list, id, qtyOf(id))
  delete pending[id]
  if (!data.value) return
  for (const l of totals([{ id, qty: 1 }], data.value, ORES).lines) {
    if (!l.ore) continue
    if (!m.targets.includes(l.ore)) m.targets.push(l.ore)
    if (!settings.market.ores.includes(l.ore)) settings.market.ores.push(l.ore)
  }
}
const remove = (id: string) => (c.list = c.list.filter((x) => x.id !== id))
function setQty(id: string, raw: string): void {
  const n = Math.floor(Number(raw))
  const it = c.list.find((x) => x.id === id)
  if (it && Number.isFinite(n) && n >= 1) it.qty = Math.min(n, 999)
}
const bump = (id: string, d: 1 | -1) => {
  const it = c.list.find((x) => x.id === id)
  if (it) it.qty = Math.min(999, Math.max(1, it.qty + d))
}

// « Mine these » : les minerais de vaisseau rejoignent les cibles de Prospecting, qui s'ouvre sur leurs signatures
const allTargeted = computed(() => ship.value.every((l) => m.targets.includes(l.ore!)))
function mine(): void {
  for (const l of ship.value) if (!m.targets.includes(l.ore!)) m.targets.push(l.ore!)
  m.section = 'prospect'
}
// « Market › » : où revendre ce minerai (ce qu'on mine en trop : on ne s'arrête pas à 0,36 SCU)
function sell(ore: string): void {
  settings.market.mineral = ore
  if (!settings.market.ores.includes(ore)) settings.market.ores.push(ore)
  m.section = 'market'
}

const snapshot = computed(() => (data.value ? new Date(data.value.generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''))
const newer = computed(() => {
  const s = craftStatus.value
  return !!s?.latest && s.latest !== (data.value?.gameVersion ?? s.version)
})

onMounted(() => void loadBlueprints())
</script>

<template>
  <div class="cr">
    <p v-if="!data && craftState !== 'error'" class="state">Loading blueprints…</p>
    <p v-else-if="!data" class="state warn">No blueprint data{{ craftError ? `: ${craftError}` : '' }}.</p>

    <div v-else class="cols">
      <!-- catalogue : recherche par nom, type ou matériau -->
      <aside ref="catalogEl" class="catalog" aria-label="Blueprints">
        <!-- liste de fabrication (quantités, retrait), au-dessus de la recherche -->
        <header v-if="c.list.length" class="h">
          <h3>Build list</h3>
          <span class="meta">{{ total!.count }} item{{ total!.count === 1 ? '' : 's' }} · {{ duration(total!.time) }}</span>
          <button type="button" class="link" @click="c.list = []">Clear</button>
        </header>
        <ul v-if="c.list.length" class="build">
          <li v-for="it in c.list" :key="it.id" :class="{ gone: !byId.get(it.id) }" @mouseenter="showPeek($event, it.id)" @mouseleave="peek = null">
            <span class="qty">
              <button type="button" aria-label="Fewer" @click="bump(it.id, -1)">−</button>
              <input :value="it.qty" type="text" inputmode="numeric" aria-label="Quantity" @change="setQty(it.id, ($event.target as HTMLInputElement).value)" />
              <button type="button" aria-label="More" @click="bump(it.id, 1)">+</button>
            </span>
            <template v-if="byId.get(it.id)">
              <span class="name">{{ byId.get(it.id)!.name }}<em v-if="byId.get(it.id)!.variant"> {{ byId.get(it.id)!.variant }}</em></span>
              <small>{{ sub(byId.get(it.id)!) }}<template v-if="!byId.get(it.id)!.free"> · blueprint needed</template></small>
            </template>
            <template v-else>
              <span class="name">{{ it.id }}</span>
              <small>No longer in the game data</small>
            </template>
            <button type="button" class="rm" :aria-label="`Remove ${byId.get(it.id)?.name ?? it.id}`" title="Remove" @click="remove(it.id)">✕</button>
          </li>
        </ul>

        <!-- survol : matériaux de cet objet -->
        <div v-if="peekItem" class="peek" :style="{ top: `${peekItem.top}px` }" role="tooltip">
          <b>{{ peekItem.qty }} × {{ peekItem.b.name }}</b>
          <ul>
            <li v-for="l in peekItem.lines" :key="l.name" :class="l.ore ? `r-${ORE_BY_NAME.get(l.ore)?.rarity}` : 'r-other'">
              <span class="n">{{ amount(l.qty, l.unit) }}</span>{{ l.name }}
            </li>
          </ul>
          <small>{{ duration(peekItem.time) }}</small>
        </div>

        <input v-model="c.query" class="search" type="search" placeholder="Name, type or material…" aria-label="Search blueprints" autocomplete="off" spellcheck="false" />
        <select v-model="c.type" aria-label="Type">
          <option value="">All types</option>
          <option v-for="t in types" :key="t" :value="t">{{ t }}</option>
        </select>
        <div class="count">{{ found.length }} blueprint{{ found.length === 1 ? '' : 's' }}</div>
        <ul class="results">
          <li v-for="b in found.slice(0, SHOWN)" :key="b.id" class="bp" :class="{ on: inList(b.id) }" @mouseenter="showPeek($event, b.id)" @mouseleave="peek = null">
            <span class="name">{{ b.name }}<em v-if="b.variant"> {{ b.variant }}</em></span>
            <small>{{ sub(b) }}</small>
            <span v-if="inList(b.id)" class="qty">
              <button type="button" aria-label="Fewer" @click="bump(b.id, -1)">−</button>
              <input :value="c.list.find((x) => x.id === b.id)!.qty" type="text" inputmode="numeric" :aria-label="`Quantity of ${b.name}`" @change="setQty(b.id, ($event.target as HTMLInputElement).value)" />
              <button type="button" aria-label="More" @click="bump(b.id, 1)">+</button>
            </span>
            <span v-else class="qty">
              <button type="button" aria-label="Fewer" @click="bumpPending(b.id, -1)">−</button>
              <input
                :value="qtyOf(b.id)"
                type="text"
                inputmode="numeric"
                :aria-label="`Quantity of ${b.name}`"
                @change="setPending(b.id, ($event.target as HTMLInputElement).value)"
                @keydown.enter="setPending(b.id, ($event.target as HTMLInputElement).value); add(b.id)"
              />
              <button type="button" aria-label="More" @click="bumpPending(b.id, 1)">+</button>
            </span>
            <button v-if="inList(b.id)" type="button" class="rm" :aria-label="`Remove ${b.name}`" title="Remove from your build list" @click="remove(b.id)">✕</button>
            <button v-else type="button" class="add" :title="`Add ${b.name} to your build list`" @click="add(b.id)">Add</button>
          </li>
          <li v-if="found.length > SHOWN" class="more">{{ found.length - SHOWN }} more: refine your search.</li>
          <li v-if="!found.length" class="more">No blueprint matches.</li>
        </ul>
      </aside>

      <section class="plan" aria-label="Build list">
        <p v-if="!c.list.length" class="empty">Search what you want to craft on the left, set the quantity, then Add. The materials add up here with where to mine them, and the ship ores join your Prospecting targets and your Market ores.</p>
        <template v-else>
          <!-- matériaux : minerais de vaisseau (signatures), puis le reste -->
          <header class="h">
            <h3>Materials</h3>
            <button v-if="ship.length" type="button" class="go" :class="{ done: allTargeted }" :title="allTargeted ? 'Already in your targets · show their signatures' : 'Add these ores to your Prospecting targets'" @click="mine">
              {{ allTargeted ? 'Show signatures ›' : 'Mine these ›' }}
            </button>
          </header>
          <ul class="mats">
            <li v-for="l in ship" :key="l.name" :class="[`r-${ORE_BY_NAME.get(l.ore!)?.rarity}`, { cur: where === l.name }]">
              <b>{{ l.name }}</b>
              <span class="n">{{ amount(l.qty, l.unit) }}</span>
              <small>Ship mining · RS {{ ORE_BY_NAME.get(l.ore!)?.rs }}</small>
              <span class="acts">
                <button v-if="hasSpots(l.name)" type="button" class="sell" :title="`Where to mine ${l.name}`" @click="where = l.name">Where ›</button>
                <button type="button" class="sell" :title="`Where to sell extra ${l.ore}`" @click="sell(l.ore!)">Market ›</button>
              </span>
            </li>
            <li v-for="l in other" :key="l.name" class="r-other" :class="{ cur: where === l.name }">
              <b>{{ l.name }}</b>
              <span class="n">{{ amount(l.qty, l.unit) }}</span>
              <small>{{ methodLabel(l.methods) }}</small>
              <span class="acts">
                <button v-if="hasSpots(l.name)" type="button" class="sell" :title="`Where to mine ${l.name}`" @click="where = l.name">Where ›</button>
              </span>
            </li>
          </ul>
          <p class="hint">Amounts are refined material, as the recipe asks. Refining loses part of the raw ore, so mine more than this. Market › shows where to sell what's left.</p>

          <!-- où miner : un matériau à la fois (Where › sur une carte, ou les onglets ci-dessous) -->
          <template v-if="whereLine">
            <header class="h">
              <h3>Where to mine</h3>
              <span class="tabs">
                <button v-for="l in total!.lines.filter((x) => hasSpots(x.name))" :key="l.name" type="button" :class="{ on: whereLine.name === l.name }" @click="where = l.name">{{ l.name }}</button>
              </span>
            </header>
            <HotspotList :material="whereLine.name" />
          </template>
        </template>
      </section>
    </div>

    <footer class="src">
      <p>
        Blueprints from the <a :href="data?.source.url ?? 'https://star-citizen.wiki'" target="_blank" rel="noopener">Star Citizen Wiki</a>, read from the game files,
        under <a :href="data?.source.licenseUrl ?? 'https://creativecommons.org/licenses/by-nc-sa/4.0/'" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a>.
      </p>
      <p v-if="data" class="meta">
        Data as of {{ snapshot }}<template v-if="data.gameVersion"> · game {{ data.gameVersion }}</template>
        <span v-if="newer" class="warn"> · the wiki now tracks game {{ craftStatus!.latest }}</span>
        <span v-if="craftStatus?.error" class="warn"> · Update failed: {{ craftStatus.error }}</span>
      </p>
      <button v-if="craftStatus" type="button" class="refresh" :class="{ call: newer }" :disabled="craftUpdating" title="Download the blueprints again from the Star Citizen Wiki" @click="updateBlueprints">
        <svg viewBox="0 0 16 16" aria-hidden="true" :class="{ spin: craftUpdating }"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.8h-2.8" /></svg>
        {{ craftUpdating ? 'Updating…' : newer ? `Update blueprints (${craftStatus.latest})` : 'Update blueprints' }}
      </button>
    </footer>
  </div>
</template>

<style scoped lang="scss">
@use './market-shared' as *;

.r-other {
  --r: var(--muted);
}

.cr {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 100%;
  container-type: inline-size;
}

.state {
  margin: 0;
  color: var(--muted);
  font: 500 12px var(--font-ui);

  &.warn {
    color: var(--amber);
  }
}

.cols {
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  align-items: start;
  gap: 16px;
  flex: 1 0 auto; // grandit avec la liste et les lieux : le pied de page reste dessous (sinon ils le recouvrent)
}

// ---- Catalogue ----
.catalog {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 0;
  // reste visible quand on fait défiler la liste et les lieux à droite : collé sous l'en-tête du Mining computer
  // (--bar-h, mesuré dans MiningPanel ; le cadre défile avec 12 px de marge haute, d'où le -12)
  position: sticky;
  top: calc(var(--bar-h, 64px) - 12px + 8px);
  max-height: calc(100vh - 96px - var(--bar-h, 64px) - 40px);

  .search {
    height: 28px;
    padding: 0 8px;
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--cyan);
    font: 600 12px var(--font-ui);
    outline: none;

    &:focus {
      border-color: var(--cyan);
    }
  }
}

.count {
  @include label;
  font-size: 9px;
}

// survol d'un objet de la liste : panneau à droite de la colonne, à hauteur de la ligne
.peek {
  @include bevel(6px);
  position: absolute;
  left: calc(100% + 6px);
  z-index: 6;
  min-width: 190px;
  max-width: 300px;
  padding: 8px 10px;
  border: 1px solid var(--cyan-dim);
  background: var(--panel);
  box-shadow: 0 8px 20px rgb(0 0 0 / 55%);
  pointer-events: none;

  > b {
    display: block;
    margin-bottom: 6px;
    color: var(--text);
    font: 600 12px var(--font-ui);
  }

  ul {
    display: grid;
    gap: 3px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  li {
    padding-left: 6px;
    border-left: 2px solid var(--r);
    color: var(--r);
    font: 700 11px var(--font-num);
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .n {
    @include numeric;
    margin-right: 6px;
    color: var(--text);
    letter-spacing: 0;
    text-transform: none;
  }

  small {
    display: block;
    margin-top: 6px;
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }
}

// liste de fabrication en haut de la colonne : défile seule si elle est longue, la recherche reste visible
.catalog .h {
  margin-top: 0;
}

.catalog .build {
  flex-shrink: 0;
  max-height: 34vh;
  margin-bottom: 6px;
  overflow: auto;

  li {
    gap: 0 8px;
    padding: 4px 6px;
  }

  .name {
    font-size: 12px;
  }

  small {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

// résultat déjà dans la liste : mêmes − n + et ✕ que la liste
.results .qty {
  grid-row: 1 / span 2;
  grid-column: 2;
  height: 24px;

  input {
    width: 32px;
    height: 24px;
  }
}

.results .rm {
  grid-row: 1 / span 2;
  grid-column: 3;
  width: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--red);
  }
}

.results {
  display: grid;
  flex: 1;
  align-content: start;
  gap: 2px;
  min-height: 0;
  margin: 0;
  padding: 0 4px 0 0;
  overflow: auto;
  list-style: none;

  // nom et détails à gauche, quantité + Add à droite
  .bp {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 0 4px;
    padding: 4px 6px 4px 8px;
    border: 1px solid transparent;
    border-left: 2px solid var(--line);
    background: rgb(0 0 0 / 20%);
    color: var(--text);

    &:hover {
      border-color: var(--line);
    }

    &.on {
      border-left-color: var(--cyan);
      background: color-mix(in srgb, var(--cyan) 10%, transparent);
    }
  }

  input {
    @include numeric;
    grid-row: 1 / span 2;
    grid-column: 2;
    width: 34px;
    height: 24px;
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--text);
    font-size: 13px;
    font-weight: 600;
    text-align: center;
    outline: none;

    &:focus {
      border-color: var(--cyan);
    }
  }

  .add {
    grid-row: 1 / span 2;
    grid-column: 3;
    height: 24px;
    padding: 0 8px;
    border: 1px solid var(--cyan-dim);
    background: none;
    color: var(--cyan);
    font: 600 10px var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;

    &:hover {
      background: color-mix(in srgb, var(--cyan) 15%, transparent);
    }
  }

  .name {
    overflow: hidden;
    font: 600 12px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    grid-column: 1;
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }

  .more {
    padding: 6px 8px;
    color: var(--muted);
    font: 500 11px var(--font-ui);
  }
}

em {
  color: var(--muted);
  font-style: normal;
  font-weight: 500;
}

// ---- Liste et matériaux ----
.plan {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;

  > * {
    flex-shrink: 0;
  }
}

.empty {
  margin: 30px 0 0;
  color: var(--muted);
  font: 500 13px/1.5 var(--font-ui);
  text-align: center;
}

.h {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-top: 4px;

  h3 {
    margin: 0;
    @include label;
    color: var(--cyan);
    font-size: 11px;
    font-weight: 600;
  }

  .meta {
    @include numeric;
    color: var(--muted);
    font-size: 11px;
  }

  .link,
  .go {
    margin-left: auto;
  }
}

.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    color: var(--red);
  }
}

.go {
  height: 28px;
  padding: 0 12px;
  border: 1px solid var(--amber);
  background: color-mix(in srgb, var(--amber) 12%, transparent);
  color: var(--amber);
  font: 600 10px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--amber) 22%, transparent);
  }

  &.done {
    border-color: var(--cyan-dim);
    background: none;
    color: var(--cyan);
  }
}

.build {
  display: grid;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: center;
    gap: 0 12px;
    padding: 5px 8px;
    border: 1px solid var(--line);
    background: rgb(0 0 0 / 20%);

    &.gone .name {
      color: var(--amber);
    }
  }

  .qty {
    grid-row: 1 / span 2;
  }

  .name {
    overflow: hidden;
    font: 600 13px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  small {
    grid-column: 2;
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }

  .rm {
    grid-row: 1 / span 2;
    grid-column: 3;
    padding: 4px;
    border: 0;
    background: none;
    color: var(--muted);
    cursor: pointer;

    &:hover {
      color: var(--red);
    }
  }
}

// quantité : − [n] +
// − n + collés : ni écart entre champ et boutons, ni marge intérieure (un 100+ tient sans être coupé)
.qty {
  display: inline-flex;
  gap: 0;
  height: 26px;

  button {
    width: 22px;
    border: 1px solid var(--line);
    background: var(--panel);
    color: var(--cyan);
    font: 600 13px var(--font-num);
    cursor: pointer;

    &:hover {
      border-color: var(--cyan-dim);
    }
  }

  input {
    @include numeric;
    width: 38px;
    margin: 0;
    padding: 0;
    border: 1px solid var(--line);
    border-right: 0;
    border-left: 0;
    background: var(--bg);
    color: var(--text);
    font-size: 14px;
    font-weight: 600;
    text-align: center;
    outline: none;

    &:focus {
      border-color: var(--cyan);
    }
  }
}

.mats {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 0 10px;
    padding: 6px 10px;
    border: 1px solid var(--line);
    border-left: 3px solid var(--r);
    background: color-mix(in srgb, var(--r) 5%, var(--bg));

    // matériau affiché dans « Where to mine »
    &.cur {
      border-color: var(--r);
      background: color-mix(in srgb, var(--r) 14%, var(--bg));
    }
  }

  .acts {
    display: flex;
    gap: 12px;
    justify-self: end;
  }

  b {
    color: var(--r);
    font: 700 12px var(--font-num);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .n {
    @include numeric;
    color: var(--text);
    font-size: 16px;
    font-weight: 600;
    text-align: right;
  }

  small {
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }

  .sell {
    justify-self: end;
    padding: 0;
    border: 0;
    background: none;
    color: var(--cyan);
    font: 500 10px var(--font-ui);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;

    &:hover {
      text-decoration: underline;
    }
  }
}

// onglets des matériaux de « Where to mine »
.tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;

  button {
    height: 22px;
    padding: 0 8px;
    border: 1px solid var(--line);
    background: none;
    color: var(--muted);
    font: 600 10px var(--font-num);
    letter-spacing: 0.08em;
    text-transform: uppercase;
    cursor: pointer;

    &:hover {
      color: var(--text);
    }

    &.on {
      border-color: var(--cyan);
      color: var(--cyan);
    }
  }
}

.hint {
  margin: 0;
  color: var(--muted);
  font: 500 11px var(--font-ui);
}

// ---- Source (même pied que Market) ----
.src {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 10px;
  align-items: center;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--line);

  p {
    grid-column: 1;
    margin: 0;
    color: var(--muted);
    font: 500 10px/1.45 var(--font-ui);
  }

  a {
    color: var(--cyan);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  .warn {
    color: var(--amber);
  }
}

.refresh {
  display: inline-flex;
  grid-row: 1 / span 2;
  grid-column: 2;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  svg {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .spin {
    animation: spin 1s linear infinite;
  }

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &.call {
    border-color: var(--amber);
    color: var(--amber);
  }

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}

// étroit (téléphone) : catalogue au-dessus de la liste
@container (width < 700px) {
  .cols {
    grid-template-columns: 1fr;
  }

  // une seule colonne : le catalogue ne colle plus (il cacherait la liste)
  .catalog {
    position: static;
    max-height: none;
  }

  .results {
    max-height: 40vh;
  }
}
</style>
