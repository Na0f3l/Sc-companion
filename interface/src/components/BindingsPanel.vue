<script setup lang="ts">
// Fenêtre Bindings (menu de l'en-tête) : les touches des deux VKB, ou du clavier et de la souris, sur un plan, page par page. On ouvre un fichier
// exporté par le jeu, on change les actions, on l'exporte.
// Chargée à la première ouverture ; rien ne tourne quand elle est fermée.
import { computed, nextTick, onMounted, ref, shallowRef } from 'vue'
import { backdropClick } from '@/backdrop'
import { bySlot, isMouseAxis, profileName, slotKey, type Device, type Side } from '@/bindings'
import { canUndo, catalog, conflicts, device, lost, mfdBackup, dirty, exportName, exportPdf, exportPng, exportXml, fileFor, fileName, files, importFile, layout, message, openGameFile, printing, revert, sides, start, swapped, undo, unsaved } from '@/bindingsStore'
import { BOARD_H, BOARD_W, readKeyboard } from '@/keyboard'
import { BASE_PAGE, HEIGHT, PAGES, PANEL, STICKS, type Control, type Slot } from '@/vkb'
import BindingsBoard from './BindingsBoard.vue'
import BindingsCheck from './BindingsCheck.vue'
import BindingsKeyboard from './BindingsKeyboard.vue'
import BindingsPrint from './BindingsPrint.vue'
import BindingsPicker from './BindingsPicker.vue'
import BindingsStick from './BindingsStick.vue'

const emit = defineEmits<{ close: [] }>()
const dlg = ref<HTMLDialogElement>()

const pageKey = ref(BASE_PAGE.key)
const page = computed(() => PAGES.find((p) => p.key === pageKey.value)!)
const own = computed(() => bySlot(catalog.value!, layout.value!, page.value.maps, device.value))
const base = computed(() => (page.value.base ? bySlot(catalog.value!, layout.value!, BASE_PAGE.maps, device.value) : null))

const picked = shallowRef<{ side: Side | null; control: Control; slot: Slot; dock: 'left' | 'right' } | null>(null)
const jsOf = (side: Side | null): number => (side ? sides.value[side] : 0) // 0 : clavier et souris
const checking = ref(false) // volet Check
const focused = ref<string | null>(null) // touche montrée depuis ce volet
// volets posés sur la planche (BindingsBoard)
const pickerRef = ref<{ $el: HTMLElement }>()
const checkRef = ref<{ $el: HTMLElement }>()
const over = computed(() => [pickerRef.value?.$el, checkRef.value?.$el])
const pickedKey = computed(() => (picked.value ? slotKey(jsOf(picked.value.side), picked.value.slot.input) : checking.value ? focused.value : null))
const problems = computed(() => conflicts.value.length + lost.value.length + (mfdBackup.value ? 1 : 0))
const warn = computed(() => new Set([
  ...conflicts.value.filter((i) => i.page === pageKey.value).map((i) => i.key),
  ...lost.value.filter((b) => page.value.maps.includes(b.map)).map((b) => slotKey(b.js, b.input)),
]))
function show(toPage: string, key: string): void {
  pageKey.value = toPage
  picked.value = null
  focused.value = key
}

onMounted(() => {
  dlg.value?.showModal()
  dlg.value?.focus() // pas le premier bouton
  void start()
  void readKeyboard()
})

/** Touche choisie ; le volet s'ouvre de l'autre côté de la fenêtre, pour ne pas la cacher. */
function pick(side: Side | null, control: Control, slot: Slot, e: MouseEvent): void {
  const el = (e.currentTarget as Element).getBoundingClientRect()
  // volet du côté opposé à la case ; déjà ouvert, il ne change plus de côté (la planche se glisse à côté)
  const dock = picked.value?.dock ?? (el.left + el.width / 2 > window.innerWidth / 2 ? 'left' : 'right')
  picked.value = { side, control, slot, dock }
}

// clavier, souris : chaque touche est sa propre commande
const KEYS_CONTROL: Control = { id: 'KB', name: 'Keyboard and mouse', plain: true, slots: [] }
const keySlot = (input: string): Slot => ({ input, tag: input, hint: '', ...(isMouseAxis(input) ? { axis: true as const } : {}) })

const DEVICES: { key: Device; label: string }[] = [{ key: 'js', label: 'Joysticks' }, { key: 'km', label: 'Keyboard & mouse' }]
function setDevice(to: Device): void {
  if (device.value === to) return
  picked.value = null
  focused.value = null
  device.value = to
}

// menu Export : fermé par un choix, un clic ailleurs ou Échap
const menu = ref(false)
// XML : le nom du profil est demandé avant (gardé tel quel, le jeu listerait deux profils du même nom)
const naming = ref(false)
const newName = ref('')
const nameInput = ref<HTMLInputElement>()
const taken = computed(() => files.value.some((f) => f.name.toLowerCase() === fileFor(newName.value).toLowerCase()))
function toggleMenu(): void {
  menu.value = !menu.value
  naming.value = false
}
async function askName(): Promise<void> {
  newName.value = exportName.value
  naming.value = true
  await nextTick()
  nameInput.value?.select()
}
const exportEl = ref<HTMLElement>()
const deviceName = computed(() => DEVICES.find((d) => d.key === device.value)!.label)
function choose(job: () => Promise<void>): void {
  menu.value = false
  void job()
}

function onClick(e: MouseEvent): void {
  if (!exportEl.value || !e.composedPath().includes(exportEl.value)) menu.value = false // composedPath : le bouton XML a déjà laissé sa place au champ
  if (backdropClick(e, dlg.value)) dlg.value?.close()
}
// Échap ferme d'abord le volet
function onCancel(e: Event): void {
  if (!picked.value && !menu.value) return
  e.preventDefault()
  if (menu.value) return void (menu.value = false)
  picked.value = null
}
function onKey(e: KeyboardEvent): void {
  if (e.ctrlKey && e.key.toLowerCase() === 'z' && !(e.target instanceof HTMLInputElement && e.target.value)) {
    e.preventDefault()
    undo()
  }
}

// ouvrir un autre fichier abandonne les modifications : demandé dans la fenêtre, pas avec confirm()
const pending = shallowRef<(() => void) | null>(null)
function guard(job: () => void): void {
  const run = (): void => {
    picked.value = null
    job()
  }
  if (unsaved.value) pending.value = run
  else run()
}
function onFile(e: Event): void {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = '' // le même fichier peut être repris
  if (file) guard(() => void importFile(file))
}
function onSelect(e: Event): void {
  const select = e.target as HTMLSelectElement
  const name = select.value
  select.value = fileName.value // ne change qu'une fois le fichier ouvert
  guard(() => void openGameFile(name))
}
const day = (ms: number): string => new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const listed = computed(() => files.value.some((f) => f.name === fileName.value))
</script>

<template>
  <dialog ref="dlg" class="box" tabindex="-1" aria-labelledby="bind-title" @click="onClick" @cancel="onCancel" @close="emit('close')" @keydown="onKey">
    <div class="frame">
      <header>
        <h2 id="bind-title">Bindings</h2>
        <select v-if="files.length || layout" :value="fileName" aria-label="Bindings file" @change="onSelect">
          <option v-if="layout && !listed" :value="fileName">{{ profileName(layout) || fileName }} (imported)</option>
          <option v-for="f in files" :key="f.name" :value="f.name">{{ f.name.replace(/^layout_|_exported|\.xml$/g, '') }} · {{ day(f.mtime) }}</option>
        </select>
        <label class="btn">Import<input type="file" accept=".xml" aria-label="Import a bindings file" @change="onFile" /></label>
        <div v-if="layout" class="devices" role="group" aria-label="Device">
          <button v-for="d in DEVICES" :key="d.key" type="button" class="btn" :class="{ main: device === d.key }" :aria-pressed="device === d.key" @click="setDevice(d.key)">{{ d.label }}</button>
        </div>
        <span class="space" />
        <template v-if="layout">
          <button type="button" class="btn" :class="{ main: checking }" :aria-expanded="checking" @click="((checking = !checking), (focused = null))">Check<b v-if="problems" class="count">{{ problems }}</b></button>
          <span v-if="unsaved" class="dirty">Unsaved changes</span>
          <button type="button" class="btn" :disabled="!canUndo" title="Ctrl+Z" @click="undo">Undo</button>
          <button type="button" class="btn" :disabled="!dirty" @click="revert">Revert</button>
          <div ref="exportEl" class="export">
            <button type="button" class="btn main" :aria-expanded="menu" :disabled="!!printing" @click="toggleMenu">{{ printing ? 'Exporting…' : 'Export' }}<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" /></svg></button>
            <form v-if="menu && naming" class="choices naming" @submit.prevent="choose(() => exportXml(newName))">
              <label>Profile name<input ref="nameInput" v-model="newName" type="text" maxlength="40" required pattern=".*\S.*" spellcheck="false" autocomplete="off" /></label>
              <p v-if="taken">Already in your game folder. Replace that file, or change the name to keep both.</p>
              <button type="submit" class="btn main">Export XML</button>
            </form>
            <div v-else-if="menu" class="choices">
              <button type="button" @click="askName"><b>XML</b>Bindings file for the game</button>
              <button type="button" @click="choose(exportPdf)"><b>PDF</b>{{ deviceName }}, to print: one page per tab</button>
              <button type="button" @click="choose(exportPng)"><b>PNG</b>{{ deviceName }}, to print: one image per tab</button>
            </div>
          </div>
        </template>
        <button type="button" class="x" aria-label="Close" @click="dlg?.close()">✕</button>
      </header>

      <p v-if="pending" class="msg ask" role="alert">
        You have unsaved changes.
        <button type="button" class="btn" @click="(pending(), (pending = null))">Discard them</button>
        <button type="button" class="btn" @click="pending = null">Keep editing</button>
      </p>
      <p v-else-if="message" class="msg" :class="{ bad: message.bad }" role="status">{{ message.text }}</p>

      <nav v-if="layout && catalog" aria-label="Game modes">
        <button v-for="p in PAGES" :key="p.key" type="button" class="nav-tab" :class="{ on: p.key === pageKey }" :aria-current="p.key === pageKey ? 'page' : undefined" @click="pageKey = p.key">{{ p.label }}</button>
      </nav>

      <div class="stage">
        <div class="body">
          <BindingsBoard v-if="layout && catalog" :key="device" :w="device === 'js' ? PANEL * 2 + 70 : BOARD_W" :h="device === 'js' ? HEIGHT : BOARD_H" :over="over">
            <BindingsKeyboard v-if="device === 'km'" :own="own" :base="base" :picked="pickedKey" :warn="warn" @pick="(input, e) => pick(null, KEYS_CONTROL, keySlot(input), e)" />
            <template v-else>
              <BindingsStick
                v-for="s in STICKS"
                :key="s.side"
                :stick="s"
                :js="sides[s.side]"
                :own="own"
                :base="base"
                :picked="pickedKey"
                :warn="warn"
                @pick="(control, slot, e) => pick(s.side, control, slot, e)"
              />
            </template>
          </BindingsBoard>
          <div v-else-if="catalog" class="start">
            <h3>Open your Star Citizen bindings</h3>
            <p>In the game, export them from Options › Keybindings › Control Profiles. They then show up here, or you can import the XML file yourself.</p>
            <label class="btn main">Import a file<input type="file" accept=".xml" @change="onFile" /></label>
          </div>
        </div>
        <BindingsCheck ref="checkRef" v-if="checking && layout && catalog" :focused="focused" @close="checking = false" @show="show" />
        <BindingsPicker
          ref="pickerRef"
          v-if="picked && layout && catalog"
          :js="jsOf(picked.side)"
          :control="picked.control"
          :slot="picked.slot"
          :side="picked.side"
          :dock="picked.dock"
          :page="page"
          @close="picked = null"
          @page="pageKey = $event"
          @combo="picked = { ...picked!, slot: keySlot($event) }"
        />
      </div>

      <footer v-if="layout && catalog">
        <span>Press</span><span class="long">Long press</span><span class="double">Double tap</span><span v-if="device === 'js'" class="def">Game default, not in your file</span><span v-else class="def key">Game default</span>
        <span v-if="page.base" class="faded">Faded: flight binding, still active in this mode</span>
        <span class="faded hint">Wheel to zoom, drag to move, middle click for the whole board</span>
        <button v-if="device === 'js'" type="button" class="link" @click="swapped = !swapped">Swap left and right</button>
      </footer>
    </div>
    <BindingsPrint v-if="printing && layout && catalog" />
  </dialog>
</template>

<style scoped lang="scss">
.box {
  // plan : bleu, distinct du cyan de l'interface
  --bp: #58a6ff;
  --bp-hi: #b5d8ff;
  --bp-mid: #5f8fc4;
  --bp-dim: #28517f;
  --bp-bg: #061527;
  --bp-fill: #0f2f55;
  width: calc(100vw / var(--zoom, 1) - 24px);
  max-width: 1960px;
  height: calc(100dvh / var(--zoom, 1) - 24px);
  max-height: none;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);

  &::backdrop {
    background: rgb(0 0 0 / 65%);
  }
}

.frame {
  display: flex;
  flex-direction: column;
  height: 100%;
  border: 1px solid var(--bp-dim);
  @include bevel-edges-bg(10px, var(--bp-dim), var(--panel));
  @include bevel(10px);
}

header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 10px 10px 18px;
}

h2 {
  @include label;
  margin: 0 8px 0 0;
  color: var(--bp);
  font-size: 13px;
}

select {
  max-width: 260px;
  height: 30px;
  padding: 0 8px;
  border: 1px solid var(--bp-dim);
  background: var(--bp-bg);
  color: var(--text);
  font: 500 12px var(--font-ui);
}

.devices {
  display: flex;
  margin-left: 8px;

  .btn + .btn {
    margin-left: -1px;
  }

  .main {
    z-index: 1;
  }
}

.space {
  flex: 1;
}

.export {
  position: relative;

  svg {
    width: 9px;
    margin-left: 8px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.6;
  }
}

.choices.naming {
  gap: 10px;
  width: 270px;
  padding: 12px 14px;

  label {
    display: grid;
    gap: 5px;
    color: var(--bp-mid);
    font: 500 12px var(--font-ui);
  }

  input {
    height: 32px;
    padding: 0 8px;
    border: 1px solid var(--bp-dim);
    background: var(--bp-fill);
    color: var(--text);
    font: 500 14px var(--font-ui);

    &:focus-visible {
      outline: 2px solid var(--bp);
    }
  }

  p {
    margin: 0;
    color: var(--amber);
    font: 500 12px/1.4 var(--font-ui);
  }

  .btn {
    justify-content: center;
    padding: 0 12px;
    border: 1px solid var(--bp);
  }
}

.choices {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 5;
  display: grid;
  border: 1px solid var(--bp);
  background: var(--bp-bg);

  button {
    padding: 9px 14px;
    border: 0;
    background: none;
    color: var(--bp-hi);
    font: 500 13px var(--font-ui);
    text-align: left;
    white-space: nowrap;
    cursor: pointer;

    &:hover {
      background: var(--bp-fill);
    }

    &:focus-visible {
      outline-offset: -2px;
    }
  }

  b {
    display: inline-block;
    width: 42px;
    color: var(--text);
    font-weight: 600;
  }
}

.dirty {
  color: var(--amber);
  font: 500 12px var(--font-ui);
}

.btn {
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 12px;
  border: 1px solid var(--bp-dim);
  background: var(--bp-bg);
  color: var(--bp-hi);
  font: 500 12px var(--font-ui);
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--bp);
  }

  &.main {
    border-color: var(--bp);
    background: var(--bp-fill);
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }

  input {
    position: absolute;
    width: 1px;
    opacity: 0;
    pointer-events: none;
  }
}

.x {
  width: 32px;
  height: 32px;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--bp-hi);
  }
}

:is(button, select):focus-visible,
.btn:focus-within {
  outline: 2px solid var(--amber);
  outline-offset: 1px;
}

.msg {
  margin: 0;
  padding: 0 18px 10px;
  color: var(--green);
  font: 500 13px/1.4 var(--font-ui);

  &.bad {
    color: var(--red);
  }

  &.ask {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    color: var(--amber);
  }
}

nav {
  display: flex;
  flex: none;
  overflow-x: auto;
  padding: 0 18px;

  .nav-tab {
    flex: none;
    min-width: 0;

    &.on {
      border-color: var(--bp);
      background: var(--bp-fill);
      color: var(--bp-hi);
    }
  }
}

.count {
  margin-left: 7px;
  padding: 4px 6px;
  background: var(--amber);
  color: var(--bp-bg);
  font: 600 12px/1 var(--font-num);
  text-box: trim-both cap alphabetic; // la police laisse plus de vide dessous : centré sur les chiffres
}

.stage {
  position: relative;
  display: flex;
  flex: 1;
  min-height: 0;
  border: 0 solid var(--bp-dim);
  border-width: 1px 0;
}

// papier de plan : quadrillage en dégradés, rien d'animé
.body {
  flex: 1;
  min-width: 0;
  height: 100%;
  background:
    linear-gradient(rgb(88 166 255 / 7%) 1px, transparent 1px) 0 0 / 100% 24px,
    linear-gradient(90deg, rgb(88 166 255 / 7%) 1px, transparent 1px) 0 0 / 24px 100%,
    var(--bp-bg);
}

.start {
  display: grid;
  justify-items: start;
  gap: 12px;
  max-width: 460px;
  margin: 12vh auto 0;
  padding: 0 20px;

  h3 {
    margin: 0;
    color: var(--bp-hi);
    font: 600 18px var(--font-ui);
  }

  p {
    margin: 0;
    font: 500 14px/1.5 var(--font-ui);
  }
}

footer {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 18px;
  padding: 8px 18px;
  font: 500 12px var(--font-ui);
}

.long {
  color: var(--green);
}

.double {
  color: var(--amber);
}

// le dialogue prend le focus à l'ouverture (pas le premier bouton)
.box:focus {
  outline: none;
}

.def {
  font-style: italic;
  opacity: 0.65;

  &.key {
    font-style: normal;
  }
}

.faded {
  color: var(--muted);
}

.link {
  margin-left: auto;
  padding: 0;
  border: 0;
  background: none;
  color: var(--bp-mid);
  font: inherit;
  cursor: pointer;

  &:hover {
    color: var(--bp-hi);
  }
}
</style>
