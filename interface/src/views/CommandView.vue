<script setup lang="ts">
// Panneau Command : boutons tactiles qui commandent le jeu (commands.ts), pensé d'abord pour le téléphone.
// Seules les pages utiles sont proposées : à pied (personnage, emotes) ou aux commandes (vaisseau, assistances, métier).
// Téléphone : ni en-tête ni onglets Monitor / Command (App.vue), juste un retour et les pages en pictos ; pas de cadres.
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { arranging, cancelDrag, lifted } from '@/arrange'
import { askActions, available, barOf, baseOf, canEdit, type Cmd, draft, EMOTES, enabled, homePage, keysOf, last, layout, pageOfMode, pages, saveEdit, seated, setCommands, startEdit, tell } from '@/commands'
import { ICONS, type IconName } from '@/cmdIcons'
import { BASE_MAX, BASE_ZONE, isFull, PAGE_MAX, PAGES_MAX, place, remove, type Zone, zoneKeys } from '@/layout'
import { settings } from '@/settings'
import { demo, has, link, operatorMode, str, tm } from '@/telemetry'
import { GAP, gridFor, KEY_MAX } from '@/grid'
import { commit, leak, running, scGb, tone } from '@/ram'
import { canFullscreen, fullscreen, toggleFullscreen } from '@/wakelock'
import CmdIcon from '@/components/CmdIcon.vue'
import CommandKey from '@/components/CommandKey.vue'

const CommandEdit = defineAsyncComponent(() => import('@/components/CommandEdit.vue')) // seulement en édition

const onPc = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

// Ce qui empêche d'envoyer des commandes, du plus bloquant au moins bloquant (null = prêt)
type Gate = 'demo' | 'link' | 'outdated' | 'off' | 'game' | 'option' | null
const gate = computed<Gate>(() => {
  if (demo.value) return 'demo'
  if (link.value !== 'online' || !has('svc.telemetry')) return 'link'
  if (!has('cfg.commands')) return 'outdated'
  if (!enabled()) return 'off'
  if (str('svc.telemetry') !== 'live') return 'game'
  if (tm['svc.game_actions'] === false) return 'option'
  return null
})
const GATE_TEXT: Record<Exclude<Gate, null | 'off'>, string> = {
  demo: 'Commands are not available in the preview.',
  link: 'Connecting to SC Companion on your PC…',
  outdated: 'Restart SC Companion to update its service (icon next to the clock › Quit).',
  game: 'Waiting for the game. Buttons come alive once you are in the Verse.',
  option: 'Turn on Game Telemetry Actions in Star Citizen: Options › Comms, FOIP, VR & Head Tracking.',
}

// liste des actions du jeu : demandée quand tout est prêt (et à nouveau après une reconnexion)
watch(gate, (g) => (g === null ? askActions() : (available.value = null)), { immediate: true })
const off = (a: string): boolean => gate.value !== null || !available.value || !(a in available.value)

const page = ref(homePage())
const shared = (): boolean => layout.value.pages.some((p) => p.id === page.value && p.seated === undefined) // rubrique commune : on y reste
watch(seated, () => !editing.value && !shared() && (page.value = homePage()))
// Changement de mode (écran, clavier ou joystick) : la rubrique de ce mode s'ouvre, les autres restent à un glissement.
// Pas en s'asseyant (allumage, train…) ni depuis une rubrique commune (Favorites), sauf si le mode est choisi ici.
watch(operatorMode, (m, old) => {
  if (m && old && old !== 'inactive' && seated() && !editing.value && !shared()) page.value = pageOfMode(m) ?? page.value
})
function pick(c: Cmd): void {
  if (c.mode && !editing.value) page.value = pageOfMode(c.mode) ?? page.value
}

// ---- Édition : on modifie un brouillon (draft), où toutes les rubriques sont proposées ; Save l'envoie au PC ----
const editing = computed(() => draft.value !== null)
const tabs = computed(() => pages(editing.value))
// Rubrique disparue : métier que le nouveau vaisseau ne fait pas, vidée ou supprimée
watch(() => tabs.value.some((p) => p.id === page.value), (ok) => !ok && (page.value = homePage()))
watch(gate, (g) => g === 'off' && (draft.value = null))
function edit(): void {
  if (canEdit()) startEdit()
  else tell(false, 'Restart SC Companion on your PC to edit the layout')
}
function addPage(): void {
  const l = draft.value!
  if (l.pages.length >= PAGES_MAX) return tell(false, `${PAGES_MAX} screens at most`)
  const id = 'u' + Date.now().toString(36)
  l.pages.push({ id, label: 'New screen', icon: 'star', seated: true, modes: [], keys: [] })
  page.value = id
}
// Déplacer : toucher une touche, puis sa nouvelle place (une autre touche ou une case +), même dans une autre rubrique
const held = ref<{ a: string; zone: Zone } | null>(null)
// Ou rester appuyé dessus et la glisser (arrange.ts) ; Save et Cancel figent les touches
watch(lifted, (l) => {
  if (!l) return
  held.value = null
  start = null // ce geste ne change pas de page
}, { flush: 'sync' })
function settle(): void {
  cancelDrag()
  arranging.value = false
  held.value = null
}
watch(editing, settle)
onBeforeUnmount(settle)
const isHeld = (a: string, zone: Zone): boolean => held.value?.a === a && held.value.zone === zone
function tap(a: string, zone: Zone): void {
  const at = zoneKeys(draft.value!, zone).indexOf(a)
  if (at < 0) return // ancienne rubrique, encore visible le temps du glissement
  if (!held.value) held.value = { a, zone }
  else if (isHeld(a, zone)) held.value = null
  else drop(zone, at)
}
function drop(zone: Zone, at?: number): void {
  const h = held.value
  if (!h) return document.getElementById('all-buttons')?.scrollIntoView({ behavior: 'smooth' }) // case + sans touche choisie : la liste
  held.value = null
  if (!place(draft.value!, h.a, zone, at, h.zone)) tell(false, zone === BASE_ZONE ? `Essentials are full (${BASE_MAX})` : `This screen is full (${PAGE_MAX})`)
}
function take(a: string, zone: Zone): void {
  remove(draft.value!, a, zone)
  held.value = null
}
function toggleOff(a: string): void {
  const off = draft.value!.off
  const i = off.indexOf(a)
  if (i < 0) off.push(a)
  else off.splice(i, 1)
}
const slot = (zone: Zone): boolean => editing.value && zone !== EMOTES && !isFull(draft.value!, zone) // case + à la fin

// Touches seules : App.vue cache l'en-tête, les onglets et la bande mémoire ; ici, la ligne d'état. Mémorisé par appareil.
const bare = computed(() => settings.command.bare)
// Écran tactile : le même bouton passe aussi le navigateur en plein écran (impossible sur iPhone : barres cachées seulement).
const touch = canFullscreen && window.matchMedia('(pointer: coarse)').matches
// Il ne quitte le plein écran que s'il l'a ouvert : déjà en plein écran (bouton de la bande mémoire), on y reste.
let opened = false
function enterFullscreen(): void {
  opened = true
  toggleFullscreen()
}
function toggleBare(): void {
  settings.command.bare = !bare.value
  if (bare.value) {
    if (touch && !fullscreen.value) enterFullscreen()
  } else {
    if (opened && fullscreen.value) toggleFullscreen()
    opened = false
  }
}
// plein écran quitté par le geste du téléphone : tout réafficher, un seul appui suffit pour y revenir
watch(fullscreen, (f) => {
  if (f) return
  opened = false
  if (touch) settings.command.bare = false
})
// page rechargée en touches seules : le navigateur exige un geste, le premier appui remet le plein écran
function resume(e: Event): void {
  if (bare.value && !fullscreen.value && !(e.target as Element).closest('.bare-btn')) enterFullscreen()
}
onMounted(() => touch && bare.value && document.addEventListener('click', resume, { once: true, capture: true }))
onBeforeUnmount(() => document.removeEventListener('click', resume, { capture: true }))
// commandes coupées : l'écran d'activation n'a pas ce bouton, on rend le reste de l'interface
watch(gate, (g) => g === 'off' && (settings.command.bare = false), { immediate: true })
const keys = computed(() => keysOf(page.value, editing.value))
const cells = computed(() => keys.value.length + (slot(page.value) ? 1 : 0))
// Les touches se partagent toute la place (grid.ts) ; les emotes, trop nombreuses, gardent une taille fixe et défilent
const fill = computed(() => page.value !== EMOTES && cells.value > 0)
const stage = ref<HTMLElement>()
const size = ref({ w: 0, h: 0 })
const observer = new ResizeObserver(([e]) => (size.value = { w: e!.contentRect.width, h: e!.contentRect.height }))
watch(stage, (el) => {
  observer.disconnect()
  if (el) observer.observe(el)
})
onBeforeUnmount(() => observer.disconnect())
const gridStyle = computed(() => {
  if (!fill.value) return undefined
  const { cols, rows } = gridFor(cells.value, size.value.w, size.value.h, editing.value ? window.innerWidth > window.innerHeight : undefined) // édition : zone basse, même en portrait
  return { gap: `${GAP}px`, gridTemplate: `repeat(${rows}, minmax(0, ${KEY_MAX.h}px)) / repeat(${cols}, minmax(0, ${KEY_MAX.w}px))` }
})
const base = computed(() => (seated() || editing.value ? baseOf() : []))
const bar = computed(() => (seated() || editing.value ? barOf(editing.value) : []))


// ---- Glisser à gauche / à droite : page suivante / précédente (écran tactile) ----
const dir = ref<'next' | 'prev'>('next') // sens de l'animation, aussi quand on touche un onglet
const index = (id: string): number => tabs.value.findIndex((p) => p.id === id)
watch(page, (now, old) => {
  dir.value = index(now) > index(old) ? 'next' : 'prev'
  window.scrollTo(0, 0)
  cancelDrag() // la touche glissée quitte l'écran
}, { flush: 'pre' })

let start: { x: number; y: number; t: number } | null = null
function touchStart(e: TouchEvent): void {
  const t = e.touches[0]!
  start = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null
}
function touchEnd(e: TouchEvent): void {
  if (!start || gate.value === 'off') return
  const t = e.changedTouches[0]!
  const dx = t.clientX - start.x
  const dy = t.clientY - start.y
  const quick = e.timeStamp - start.t < 700
  start = null
  // geste net et horizontal, pour ne pas le confondre avec le défilement
  if (!quick || Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  const next = tabs.value[index(page.value) + (dx < 0 ? 1 : -1)]
  if (next) page.value = next.id
}
</script>

<template>
  <section class="command" @touchstart.passive="touchStart" @touchend.passive="touchEnd" @touchcancel.passive="start = null">
    <!-- dans la ligne d'onglets de l'appli : retour (téléphone seulement) et pages -->
    <Teleport to="#sub-tabs">
      <button type="button" class="nav-tab back" aria-label="Back to Monitor" @click="settings.screen = 'monitor'"><CmdIcon name="back" /></button>
      <template v-if="gate !== 'off'">
        <button v-for="p in tabs" :key="p.id" type="button" class="nav-tab page-tab" :class="{ on: page === p.id, compact: tabs.length > 9 }" :title="p.label" :aria-label="p.label" :aria-current="page === p.id ? 'page' : undefined" @click="page = p.id">
          <CmdIcon :name="p.icon in ICONS ? (p.icon as IconName) : 'star'" /><span>{{ p.label }}</span>
        </button>
        <button v-if="editing" type="button" class="nav-tab page-tab add compact" aria-label="Add a screen" title="Add a screen" @click="addPage"><CmdIcon name="plus" /><span>+ Add</span></button>
      </template>
    </Teleport>

    <!-- première utilisation : à activer une fois, sur le PC -->
    <div v-if="gate === 'off'" class="gate">
      <h2>Commands are off</h2>
      <p>
        Buttons on this screen trigger the matching action in Star Citizen, through the game's official telemetry interface. Each tap
        sends one command, nothing runs on its own.
      </p>
      <button v-if="onPc" type="button" class="enable" @click="setCommands(true)">Turn on commands</button>
      <p v-else class="pc">Turn them on from the Command tab on your PC.</p>
    </div>

    <template v-else>
      <p v-if="gate && !editing" class="gate" role="status">{{ GATE_TEXT[gate] }}</p>

      <!-- toujours visible aux commandes : SCM / NAV | modes, l'actif allumé -->
      <div v-if="bar.length" class="bar">
        <div v-for="s in bar" :key="s.title" class="seg-group" role="group" :aria-label="s.title" :style="{ flexGrow: s.cmds.length }">
          <CommandKey v-for="c in s.cmds" :key="c.a" shape="seg" :cmd="c" :off="off(c.a)" :edit="editing ? 'eye' : undefined" :hidden="editing && layout.off.includes(c.a)" @click="pick(c)" @tap="toggleOff(c.a)" />
        </div>
      </div>

      <div ref="stage" class="stage" :class="{ fill, editing }">
        <Transition :name="dir" mode="out-in">
          <div :key="page" class="keys" :class="{ fill }" :style="gridStyle" :data-zone="editing && page !== EMOTES ? page : undefined">
            <template v-if="page === EMOTES">
              <CommandKey v-for="c in keys" :key="c.a" :cmd="c" :off="off(c.a)" :edit="editing ? 'eye' : undefined" :hidden="editing && layout.off.includes(c.a)" @tap="toggleOff(c.a)" />
            </template>
            <template v-else>
              <CommandKey v-for="c in keys" :key="c.a" shape="fill" :cmd="c" :off="off(c.a)" :edit="editing ? 'move' : undefined" :selected="isHeld(c.a, page)" @tap="tap(c.a, page)" @remove="take(c.a, page)" />
              <button v-if="slot(page)" type="button" class="slot" :class="{ ready: held }" :aria-label="held ? 'Put it here' : 'Add a button'" @click="drop(page)"><CmdIcon name="plus" /></button>
            </template>
            <p v-if="!cells" class="empty">{{ page === EMOTES && !available ? 'Waiting for the game…' : 'No buttons here. Tap Edit to add some.' }}</p>
          </div>
        </Transition>
      </div>

      <div class="dock" :class="{ bare, editing, flow: base.length }">
        <!-- utiles dans tous les modes : toujours les mêmes, au même endroit -->
        <div v-if="base.length || editing" class="base" role="group" aria-label="Always at hand" :data-zone="editing ? BASE_ZONE : undefined">
          <CommandKey v-for="c in base" :key="c.a" shape="mini" :cmd="c" :off="off(c.a)" :edit="editing ? 'move' : undefined" :selected="isHeld(c.a, BASE_ZONE)" @tap="tap(c.a, BASE_ZONE)" @remove="take(c.a, BASE_ZONE)" />
          <button v-if="slot(BASE_ZONE)" type="button" class="slot" :class="{ ready: held }" aria-label="Add to essentials" @click="drop(BASE_ZONE)"><CmdIcon name="plus" /></button>
        </div>
        <!-- bande mémoire cachée : rappel seulement quand elle serait orange ou rouge -->
        <span v-if="bare && tone !== 'ok'" class="ram" :class="tone" role="status">{{ leak === 'leak' ? 'Leak' : 'RAM' }} {{ running ? `${scGb.toFixed(1)} GB` : `${Math.round(commit)}%` }}</span>
        <!-- onglets cachés : un point par page, celui de la page ouverte plus large -->
        <nav v-if="bare" class="dots" aria-label="Screens">
          <button v-for="p in tabs" :key="p.id" type="button" :class="{ on: page === p.id }" :title="p.label" :aria-label="p.label" :aria-current="page === p.id ? 'page' : undefined" @click="page = p.id" />
        </nav>
        <button v-if="!editing" type="button" class="bare-btn" :aria-pressed="bare" :title="bare ? 'Show bars' : 'Buttons only'" :aria-label="bare ? 'Show bars' : 'Buttons only'" @click="toggleBare">
          <CmdIcon :name="bare ? 'shrink' : 'expand'" />
        </button>
      </div>

      <CommandEdit v-if="editing" v-model:page="page" />

      <footer v-if="!bare">
        <span v-if="editing && !last" class="tip">{{ held ? 'Now tap its new place' : arranging ? 'Drag the buttons, then Save' : 'Hold a button to drag it, tap it to move or remove it' }}</span>
        <span v-else role="status" :class="{ bad: last && !last.ok }">{{ last?.text ?? 'Ready' }}</span>
        <template v-if="editing">
          <button type="button" class="edit" @click="draft = null">Cancel</button>
          <button type="button" class="edit on" @click="saveEdit">Save</button>
        </template>
        <template v-else>
          <button v-if="onPc" type="button" class="link" @click="setCommands(false)">Turn off commands</button>
          <button type="button" class="edit" @click="edit">Edit</button>
          <!-- écran bas : ici plutôt qu'au-dessus de la ligne, il faudrait défiler pour l'atteindre -->
          <button type="button" class="bare-btn low" title="Buttons only" aria-label="Buttons only" @click="toggleBare"><CmdIcon name="expand" /></button>
        </template>
      </footer>
    </template>
  </section>
</template>

<style scoped lang="scss">
.command {
  zoom: var(--unzoom, 1); // la page est réduite sur téléphone (viewport.ts) ; ici les boutons gardent leur vraie taille
  display: flex;
  flex-direction: column;
  gap: 14px;
  touch-action: pan-y; // la page remplit l'écran (App.vue) : le swipe marche aussi sous les boutons
}

// changement de page : court glissement dans le sens du geste
.next-enter-active,
.next-leave-active,
.prev-enter-active,
.prev-leave-active {
  transition:
    transform 0.12s ease-out,
    opacity 0.12s;
}

.next-enter-from,
.prev-leave-to {
  opacity: 0;
  transform: translateX(28px);
}

.next-leave-to,
.prev-enter-from {
  opacity: 0;
  transform: translateX(-28px);
}

.gate {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--amber);
  background: color-mix(in srgb, var(--amber) 6%, var(--panel));
  color: var(--text);
  font: 500 13px/1.45 var(--font-ui);

  h2 {
    margin: 0 0 6px;
    color: var(--amber);
    font: 600 14px var(--font-num);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  p {
    max-width: 60ch;
    margin: 0 0 12px;
  }

  .pc {
    margin: 0;
    color: var(--amber);
  }
}

.enable {
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid var(--amber);
  background: none;
  color: var(--amber);
  font: 600 13px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--amber) 16%, transparent);
  }
}

// place des touches : tout ce qui reste entre la barre des modes et le bas de l'écran
.stage {
  flex: 1 0 auto;
  display: grid;

  // taille indépendante de son contenu (contain) : c'est elle qui décide de la taille des touches, pas l'inverse
  &.fill {
    contain: size;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    min-height: 130px;
  }

  // édition : les réglages sont dessous, la page défile
  &.fill.editing {
    flex: none;
    height: max(240px, 38dvh);
  }
}

.keys {
  display: grid;

  &.fill {
    place-content: center;
  }

  // emotes : touches carrées, la page défile
  &:not(.fill) {
    grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
    gap: 10px;
    align-content: start;
  }
}

// touche glissée au-dessus de l'autre zone (arrange.ts)
[data-target] {
  outline: 2px dashed var(--amber);
  outline-offset: 4px;
  border-radius: 16px;
}

// barre des modes : une ligne fine, qui reste en haut quand la page défile
.bar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  gap: 6px;
  background: var(--bg);
}

.seg-group {
  flex: 1 1 0;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #06141a;
}

// Touches de base, points des pages et bouton « touches seules », toujours visibles en bas. La ligne garde sa place sous les touches : une
// fois la page défilée jusqu'en bas, elle n'en recouvre aucune.
.dock {
  position: sticky;
  bottom: calc((51px + env(safe-area-inset-bottom, 0px)) * var(--zoom, 1) + 52px); // au-dessus de la ligne d'état (44 px)
  z-index: 2;
  display: grid;
  grid-template-columns: 1fr auto auto;
  align-items: center;
  margin: -4px 0 -6px;
  pointer-events: none; // les touches restent accessibles entre les points et le bouton

  > * {
    pointer-events: auto;
  }

  // avec les essentiels : à la suite des touches, jamais par-dessus ; pas la place = la page défile
  &.flow,
  &.editing {
    position: static;
  }

  &.editing {
    grid-template-columns: 1fr;
  }

  &.bare {
    grid-template-columns: 1fr auto 1fr; // points centrés
    bottom: calc(8px + env(safe-area-inset-bottom, 0px));
    margin-bottom: 0;
  }
}

// case + : fin de rubrique ou des essentiels ; en jaune quand une touche attend sa place
.slot {
  display: grid;
  place-items: center;
  min-height: 50px;
  padding: 0;
  border: 2px dashed var(--line);
  border-radius: 16px;
  background: none;
  color: var(--muted);
  cursor: pointer;

  svg {
    width: 24px;
  }

  &.ready {
    border-color: var(--amber);
    color: var(--amber);
  }
}

// rangée de base ; hors « touches seules », le bouton aux deux flèches se met au bout si la largeur le permet
.base {
  grid-column: 1 / -1;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  gap: 8px;
  padding-bottom: 6px;
  background: var(--bg);

  @media (min-width: 600px) {
    .dock:not(.bare, .editing) > & {
      grid-column: 1 / 3;
      margin-right: 10px;
    }
  }
}

.ram {
  grid-row: 2; // sous les essentiels, à gauche des points
  justify-self: start;
  padding: 5px 8px;
  border: 1px solid currentColor;
  border-radius: 10px;
  background: var(--bg);
  color: var(--amber);
  font: 600 11px/1 var(--font-num);
  white-space: nowrap;

  &.crit {
    color: var(--red);
  }

  .dock:not(.flow) > & {
    grid-row: 1; // à pied : pas d'essentiels
  }
}

.dots {
  grid-column: 2;
  display: flex;
  border-radius: 20px;
  background: var(--bg);

  // zone de toucher de 24 × 40 px autour d'un petit point
  button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 40px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;

    &::before {
      content: '';
      width: 7px;
      height: 7px;
      border-radius: 4px;
      background: var(--muted);
      opacity: 0.6;
    }

    &.on {
      width: 36px;

      &::before {
        width: 22px;
        background: var(--cyan);
        opacity: 1;
      }
    }
  }
}

.bare-btn {
  grid-column: 3;
  justify-self: end;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 1px solid var(--cyan-dim);
  border-radius: 12px;
  background: var(--panel-2);
  color: var(--cyan);
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;

  svg {
    width: 20px;
  }
}

// écran bas (téléphone en paysage) avec les barres : le bouton est dans la ligne d'état
.bare-btn.low {
  display: none;
}

@media (max-height: 500px) {
  .bare-btn.low {
    display: grid;
    flex: none;
  }

  .dock:not(.bare) > .bare-btn {
    display: none;
  }

  .dock:not(.bare, .editing) > .base {
    grid-column: 1 / -1;
    margin-right: 0;
  }
}

// ligne d'état : réponse du jeu à la dernière commande, toujours visible en bas
.command > footer {
  position: sticky;
  bottom: calc((51px + env(safe-area-inset-bottom, 0px)) * var(--zoom, 1)); // collé à la bande mémoire
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 44px;
  border-top: 1px solid var(--line);
  background: var(--bg);
  color: var(--muted);
  font: 500 12px var(--font-ui);

  > span {
    flex: 1;
  }

  .bad,
  .tip {
    color: var(--amber);
  }
}

.edit {
  min-width: 76px;
  min-height: 34px;
  border: 1px solid var(--cyan-dim);
  border-radius: 12px;
  background: var(--panel-2);
  color: var(--cyan);
  font: 600 12px var(--font-ui);
  cursor: pointer;

  &.on {
    border-color: var(--amber);
    background: var(--amber);
    color: #1d1503;
  }
}

.empty {
  grid-column: 1 / -1;
  margin: 24px 0;
  color: var(--muted);
  font: 500 13px/1.5 var(--font-ui);
  text-align: center;
}

.link {
  padding: 8px 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

button:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: -2px;
}
</style>
