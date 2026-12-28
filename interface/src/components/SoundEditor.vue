<script setup lang="ts">
// Découpe d'un son d'alerte (SoundsPanel) : graphique du son, portion à garder entre deux poignées, volume, écoute.
// Le graphique n'est redessiné que si la vue change (zoom, déplacement) : la portion est posée par-dessus en CSS.
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { playSamples } from '@/sound'
import { MAX_SOURCE_SECONDS, type Source } from '@/soundEdit'
import { cutSound, dragEdge, MAX_SECONDS, moveRange, peaks, type Range } from '@/wav'

const props = defineProps<{ source: Source; invert: boolean; busy: boolean }>()
const emit = defineEmits<{ save: [range: Range, vol: number]; cancel: [] }>()

const total = props.source.samples.length / props.source.rate
const range = ref<Range>({ ...props.source.range })
const vol = ref(props.source.vol)

// ---- Vue : partie du son affichée
const MIN_VIEW = Math.min(total, 0.25)
const middle = (): number => (range.value.start + range.value.end) / 2
function around(center: number, len: number): Range {
  const l = Math.min(total, Math.max(MIN_VIEW, len))
  const start = Math.max(0, Math.min(total - l, center - l / 2))
  return { start, end: start + l }
}
const view = ref<Range>(around(middle(), 3 * MAX_SECONDS)) // fichier long : ouvert sur la portion
const span = computed(() => view.value.end - view.value.start)
const pct = (t: number): number => ((t - view.value.start) / span.value) * 100
const cut = (v: number): number => Math.max(0, Math.min(100, v))
const seen = (t: number): boolean => pct(t) >= -0.01 && pct(t) <= 100.01
function zoom(factor: number, center = middle()): void {
  view.value = around(center, span.value * factor)
}
function wheel(e: WheelEvent): void {
  const t = timeAt(e, wave.value!, view.value)
  const f = e.deltaY > 0 ? 1.25 : 0.8
  const len = Math.min(total, Math.max(MIN_VIEW, span.value * f))
  const start = Math.max(0, Math.min(total - len, t - ((t - view.value.start) / span.value) * len)) // l'instant sous la souris ne bouge pas
  view.value = { start, end: start + len }
}

// ---- Dessin
const wave = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const map = ref<HTMLCanvasElement>()
function draw(el: HTMLCanvasElement | undefined, v: Range): void {
  if (!el?.clientWidth) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = (el.width = Math.round(el.clientWidth * dpr))
  const h = (el.height = Math.round(el.clientHeight * dpr))
  const g = el.getContext('2d')!
  g.fillStyle = getComputedStyle(el).color
  peaks(props.source.samples, props.source.rate, v, w).forEach((p, x) => {
    const y = Math.max(1, p * h * 0.94)
    g.fillRect(x, (h - y) / 2, 1, y)
  })
}
const whole = { start: 0, end: total }
const observer = new ResizeObserver(() => {
  draw(canvas.value, view.value)
  draw(map.value, whole)
})
onMounted(() => observer.observe(wave.value!))
onBeforeUnmount(() => observer.disconnect())
watch(view, (v) => draw(canvas.value, v))

// ---- Gestes : poignées, portion entière, ou clic ailleurs pour l'y amener
type Drag = 'start' | 'end' | 'move'
let drag: { mode: Drag; offset: number } | null = null
function timeAt(e: MouseEvent, el: HTMLElement, v: Range): number {
  const r = el.getBoundingClientRect()
  return v.start + ((e.clientX - r.left) / r.width) * (v.end - v.start)
}
function down(e: PointerEvent, mode: Drag | 'jump'): void {
  if (e.button !== 0 || !e.isPrimary) return
  stop()
  const t = timeAt(e, wave.value!, view.value)
  const r = range.value
  if (mode === 'jump') range.value = moveRange(r, t - (r.end - r.start) / 2, total)
  const m = mode === 'jump' ? 'move' : mode
  drag = { mode: m, offset: t - (m === 'end' ? range.value.end : range.value.start) }
  wave.value!.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent): void {
  if (!drag) return
  const t = Math.max(view.value.start, Math.min(view.value.end, timeAt(e, wave.value!, view.value) - (drag.mode === 'move' ? 0 : drag.offset)))
  range.value = drag.mode === 'move' ? moveRange(range.value, t - drag.offset, total) : dragEdge(range.value, drag.mode, t, total)
}
function nudge(edge: 'start' | 'end', e: KeyboardEvent): void {
  const dir = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]
  if (!dir) return
  e.preventDefault()
  stop()
  range.value = dragEdge(range.value, edge, range.value[edge] + dir * (e.shiftKey ? 0.1 : 0.01), total)
  if (!seen(range.value[edge])) view.value = around(range.value[edge], span.value)
}
let panning = false
function pan(e: PointerEvent, first = false): void {
  if (first) {
    panning = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  if (panning) view.value = around(timeAt(e, e.currentTarget as HTMLElement, whole), span.value)
}

// ---- Écoute : la portion telle qu'elle sonnera
const head = ref<HTMLElement>()
const playing = ref(false)
const silent = ref(false)
let halt: (() => void) | undefined
let sweep: Animation | undefined
function stop(): void {
  halt?.()
  sweep?.cancel()
  halt = undefined
  playing.value = false
}
function play(): void {
  if (playing.value) return stop()
  const clip = cutSound(props.source.samples, props.source.rate, range.value)
  silent.value = !clip
  if (!clip) return
  halt = playSamples(clip, props.source.rate, vol.value, props.invert, stop)
  if (!halt) return
  playing.value = true
  const w = wave.value!.clientWidth / 100
  const path = [range.value.start, range.value.end].map((t) => ({ transform: `translateX(${pct(t) * w}px)` }))
  sweep = head.value?.animate(props.invert ? path.reverse() : path, { duration: (clip.length / props.source.rate) * 1000 })
}
watch([range, view, vol, () => props.invert], () => {
  silent.value = false
  if (playing.value) stop()
})
onBeforeUnmount(stop)
const sec = (t: number): string => `${t.toFixed(2)} s`
</script>

<template>
  <div class="editor">
    <div ref="wave" class="wave" @pointerdown="down($event, 'jump')" @pointermove="move" @pointerup="drag = null" @pointercancel="drag = null" @wheel.prevent="wheel">
      <canvas ref="canvas" aria-hidden="true" />
      <span class="shade" :style="{ left: 0, width: `${cut(pct(range.start))}%` }" />
      <span class="shade" :style="{ left: `${cut(pct(range.end))}%`, right: 0 }" />
      <span class="sel" :style="{ left: `${cut(pct(range.start))}%`, right: `${100 - cut(pct(range.end))}%` }" @pointerdown.stop="down($event, 'move')" />
      <span ref="head" class="head" :class="{ on: playing }" />
      <template v-for="edge in ['start', 'end'] as const" :key="edge">
        <span
          v-if="seen(range[edge])"
          class="grip"
          :class="edge"
          :style="{ left: `${pct(range[edge])}%` }"
          role="slider"
          tabindex="0"
          :aria-label="edge === 'start' ? 'Start' : 'End'"
          aria-valuemin="0"
          :aria-valuemax="total.toFixed(2)"
          :aria-valuenow="range[edge].toFixed(2)"
          :aria-valuetext="sec(range[edge])"
          @pointerdown.stop="down($event, edge)"
          @keydown="nudge(edge, $event)"
        />
      </template>
    </div>
    <!-- fichier long : le son entier, la partie affichée au-dessus se déplace ici -->
    <div v-show="span < total - 0.001" class="map" title="Whole sound: drag to move the view" @pointerdown="pan($event, true)" @pointermove="pan($event)" @pointerup="panning = false" @pointercancel="panning = false">
      <canvas ref="map" aria-hidden="true" />
      <span class="part" :style="{ left: `${(range.start / total) * 100}%`, width: `${((range.end - range.start) / total) * 100}%` }" />
      <span class="window" :style="{ left: `${(view.start / total) * 100}%`, width: `${(span / total) * 100}%` }" />
    </div>

    <p class="info" :class="{ bad: silent }" role="status">
      <template v-if="silent">Nothing to hear in this selection</template>
      <template v-else>{{ sec(range.start) }} → {{ sec(range.end) }} · <b>{{ sec(range.end - range.start) }}</b> ({{ MAX_SECONDS }} s at most)<template v-if="total >= MAX_SOURCE_SECONDS"> · first {{ MAX_SOURCE_SECONDS / 60 }} minutes only</template></template>
    </p>
    <div class="line">
      <button type="button" class="btn" @click="play">{{ playing ? 'Stop' : 'Play' }}</button>
      <button type="button" class="btn sq" aria-label="Zoom out" title="Zoom out" :disabled="span >= total" @click="zoom(2)">−</button>
      <button type="button" class="btn sq" aria-label="Zoom in" title="Zoom in" :disabled="span <= MIN_VIEW" @click="zoom(0.5)">+</button>
      <label class="vol">Volume <input v-model.number="vol" type="range" min="0.1" max="1.5" step="0.05" /> <span>{{ Math.round(vol * 100) }}%</span></label>
      <span class="end">
        <button type="button" class="btn" @click="emit('cancel')">Cancel</button>
        <button type="button" class="btn main" :disabled="busy" @click="emit('save', range, vol)">{{ busy ? 'Saving…' : 'Save' }}</button>
      </span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.editor {
  flex: 1 0 100%;
  display: grid;
  gap: 8px;
  min-width: 0;
  padding: 4px 0 12px;
}

// marge à gauche et à droite : les poignées dépassent de la portion, vers l'extérieur
.wave {
  position: relative;
  height: 96px;
  margin: 0 22px;
  background: #04141a;
  cursor: pointer;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

canvas {
  display: block;
  width: 100%;
  height: 100%;
  color: var(--cyan);
}

.shade {
  position: absolute;
  top: 0;
  bottom: 0;
  background: rgb(4 20 26 / 72%);
}

.sel {
  position: absolute;
  top: 0;
  bottom: 0;
  border: solid var(--amber);
  border-width: 1px 0;
  background: rgb(255 190 60 / 8%);
  cursor: grab;

  &:active {
    cursor: grabbing;
  }
}

.head {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 0;
  width: 2px;
  background: var(--text);
  opacity: 0;
  pointer-events: none;

  &.on {
    opacity: 1;
  }
}

.grip {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 22px;
  background: var(--amber);
  cursor: ew-resize;
  touch-action: none;

  &::after {
    content: '';
    position: absolute;
    inset: 34% 9px;
    border: solid #1d1503;
    border-width: 0 1px;
  }

  &.start {
    margin-left: -22px;
    border-radius: 8px 0 0 8px;
  }

  &.end {
    border-radius: 0 8px 8px 0;
  }
}

.map {
  position: relative;
  height: 28px;
  margin: 0 22px;
  background: #04141a;
  cursor: pointer;
  touch-action: none;

  canvas {
    color: var(--cyan-dim);
  }
}

.part,
.window {
  position: absolute;
  top: 0;
  bottom: 0;
  min-width: 2px;
  pointer-events: none;
}

.part {
  background: var(--amber);
  opacity: 0.6;
}

.window {
  border: 1px solid var(--text);
}

.info {
  margin: 0;
  color: var(--muted);
  font: 500 11px var(--font-ui);
  text-align: center;

  b {
    color: var(--text);
  }

  &.bad {
    color: var(--red);
  }
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.btn {
  min-height: 32px;
  padding: 0 12px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--cyan);
  font: 500 11px var(--font-ui);
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  &.sq {
    width: 32px;
    padding: 0;
    font-size: 15px;
  }

  &.main {
    border-color: var(--amber);
    background: var(--amber);
    color: #1d1503;
  }
}

.vol {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--muted);
  font: 500 11px var(--font-ui);

  input {
    width: 90px;
    accent-color: var(--cyan);
  }

  span {
    min-width: 34px;
  }
}

.end {
  display: flex;
  gap: 8px;
  margin-left: auto;
}

.btn:focus-visible,
.grip:focus-visible {
  outline: 2px solid var(--text);
  outline-offset: 1px;
}
</style>
