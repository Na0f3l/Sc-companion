<script setup lang="ts">
// Planche des touches (manches côte à côte, ou clavier et souris) : vue d'ensemble à l'ouverture, puis
//  - molette : zoom sous le curseur ; deux doigts sur un écran tactile ;
//  - glisser : déplacement ;
//  - clic molette ou bouton Fit : retour à la vue d'ensemble.
// Un volet posé par-dessus (prop `over`) élargit le déplacement de sa largeur : tout ce qu'il cache peut être amené à côté.
// Seule la transformation CSS change : ni Vue ni la mise en page ne sont recalculées pendant le mouvement.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{
  w: number // taille du contenu
  h: number
  over: (HTMLElement | undefined)[] // volets qui peuvent recouvrir la planche
}>()

const MARGIN = 14
const MAX = 2.5

const box = ref<HTMLElement>()
const view = ref({ x: 0, y: 0, k: 1 })
const fitK = ref(1)
const fitted = computed(() => view.value.k <= fitK.value * 1.01)
let size = { w: 0, h: 0 }
const cover = ref({ left: 0, right: 0 }) // largeur cachée de chaque côté
const covered = computed(() => cover.value.left + cover.value.right > 0)
const moved = ref(false) // décalée à côté d'un volet, même sans zoom

function measure(): void {
  const r = box.value!.getBoundingClientRect()
  const next = { left: 0, right: 0 }
  for (const el of props.over) {
    const o = el?.getBoundingClientRect()
    if (!o?.width) continue
    const hidden = Math.min(r.right, o.right) - Math.max(r.left, o.left)
    // recouvre tout (téléphone) : rien à montrer à côté
    if (hidden <= 1 || hidden > r.width * 0.85) continue
    const side = o.left + o.width / 2 > r.left + r.width / 2 ? 'right' : 'left'
    next[side] = Math.max(next[side], (hidden / r.width) * size.w)
  }
  cover.value = next
}

function place(x: number, y: number, k: number): void {
  k = Math.min(MAX, Math.max(fitK.value, k))
  // plus petite que la fenêtre : centrée ; plus grande : ses bords ne rentrent pas dans la fenêtre
  const axis = (p: number, board: number, room: number, before = 0, after = 0): number => {
    const home = (room - board) / 2
    const fits = board + 2 * MARGIN <= room + 0.5
    const min = Math.min(fits ? home : room - board - MARGIN, after ? room - after - board - MARGIN : Infinity)
    const max = Math.max(fits ? home : MARGIN, before ? before + MARGIN : -Infinity)
    return Math.min(max, Math.max(min, p))
  }
  view.value = { x: axis(x, props.w * k, size.w, cover.value.left, cover.value.right), y: axis(y, props.h * k, size.h), k }
  moved.value = Math.abs(view.value.x - (size.w - props.w * k) / 2) > 1
}
const fit = (): void => place((size.w - props.w * fitK.value) / 2, 0, 0)

function zoomAt(px: number, py: number, factor: number): void {
  const { x, y, k } = view.value
  const next = Math.min(MAX, Math.max(fitK.value, k * factor))
  place(px - ((px - x) * next) / k, py - ((py - y) * next) / k, next)
}
const zoomBy = (factor: number): void => zoomAt(size.w / 2, size.h / 2, factor)

/** Position dans la planche, quelle que soit la réduction de la page (viewport.ts). */
function point(e: MouseEvent): { x: number; y: number } {
  const r = box.value!.getBoundingClientRect()
  return { x: ((e.clientX - r.left) / r.width) * size.w, y: ((e.clientY - r.top) / r.height) * size.h }
}

function onWheel(e: WheelEvent): void {
  e.preventDefault()
  const p = point(e)
  const step = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY // Firefox compte en lignes
  zoomAt(p.x, p.y, Math.exp(-Math.max(-200, Math.min(200, step)) * 0.0018))
}

// Glisser : commence après 5 px, pour ne pas gêner le clic sur une case
const fingers = new Map<number, { x: number; y: number }>()
const dragging = ref(false)
let travel = 0
function onDown(e: PointerEvent): void {
  if (e.button === 1) {
    e.preventDefault() // pas de défilement automatique
    fit()
    return
  }
  if (e.button !== 0) return
  if (!fingers.size) travel = 0
  fingers.set(e.pointerId, point(e))
}
function onMove(e: PointerEvent): void {
  const old = fingers.get(e.pointerId)
  if (!old) return
  const p = point(e)
  const other = [...fingers].find(([id]) => id !== e.pointerId)?.[1]
  travel += Math.hypot(p.x - old.x, p.y - old.y)
  if (!dragging.value && travel < 5) return void fingers.set(e.pointerId, p)
  if (!dragging.value) {
    dragging.value = true
    box.value!.setPointerCapture(e.pointerId)
  }
  const { x, y, k } = view.value
  if (other) {
    const before = Math.hypot(old.x - other.x, old.y - other.y) || 1
    zoomAt((p.x + other.x) / 2, (p.y + other.y) / 2, Math.hypot(p.x - other.x, p.y - other.y) / before)
  } else place(x + p.x - old.x, y + p.y - old.y, k)
  fingers.set(e.pointerId, p)
}
function onUp(e: PointerEvent): void {
  fingers.delete(e.pointerId)
  if (!fingers.size) dragging.value = false
}
// fin de glisser sur une case : ce n'est pas un clic
function onClick(e: MouseEvent): void {
  if (travel >= 5 && e.detail > 0) {
    e.stopPropagation()
    e.preventDefault()
  }
}

const watcher = new ResizeObserver(([e]) => {
  const was = fitted.value
  size = { w: e!.contentRect.width, h: e!.contentRect.height }
  fitK.value = Math.min((size.w - 2 * MARGIN) / props.w, (size.h - 2 * MARGIN) / props.h, 1.3)
  measure()
  if ((was && !moved.value) || !view.value.x) fit()
  else place(view.value.x, view.value.y, view.value.k)
})
// volet ouvert, fermé ou changé de côté
watch(
  () => [...props.over],
  () => {
    measure()
    place(view.value.x, view.value.y, view.value.k)
  },
  { flush: 'post' },
)
onMounted(() => {
  watcher.observe(box.value!)
  box.value!.addEventListener('wheel', onWheel, { passive: false })
})
onBeforeUnmount(() => watcher.disconnect())
</script>

<template>
  <div
    ref="box"
    class="board"
    :class="{ dragging, zoomed: !fitted || covered }"
    @pointerdown="onDown"
    @pointermove="onMove"
    @pointerup="onUp"
    @pointercancel="onUp"
    @click.capture="onClick"
  >
    <div class="sheet" :style="{ width: `${w}px`, height: `${h}px`, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }">
      <slot />
    </div>
    <div class="zoom" @pointerdown.stop>
      <button type="button" aria-label="Zoom out" :disabled="fitted" @click="zoomBy(1 / 1.3)">−</button>
      <button type="button" class="fit" title="Whole board (middle click)" :disabled="fitted && !moved" @click="fit">Fit</button>
      <button type="button" aria-label="Zoom in" :disabled="view.k >= MAX" @click="zoomBy(1.3)">+</button>
    </div>
  </div>
</template>

<style scoped lang="scss">
.board {
  position: relative;
  height: 100%;
  overflow: hidden;
  touch-action: none;
  user-select: none;

  &.zoomed {
    cursor: grab;
  }

  &.dragging,
  &.dragging :deep(*) {
    cursor: grabbing;
  }
}

.sheet {
  display: flex;
  justify-content: space-between;
  transform-origin: 0 0;
}

.zoom {
  position: absolute;
  bottom: 12px;
  left: 50%;
  display: flex;
  transform: translateX(-50%);

  button {
    min-width: 36px;
    height: 32px;
    margin-left: -1px;
    border: 1px solid var(--bp-dim);
    background: var(--bp-bg);
    color: var(--bp-hi);
    font: 600 16px var(--font-ui);
    cursor: pointer;

    &.fit {
      padding: 0 14px;
      font-size: 12px;
    }

    &:hover:not(:disabled) {
      background: var(--bp-fill);
    }

    &:disabled {
      color: var(--bp-dim);
      cursor: default;
    }
  }
}
</style>
