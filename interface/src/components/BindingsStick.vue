<script setup lang="ts">
// Un manche sur la planche Bindings : le dessin filaire et, autour, les cases de ses touches, reliées par des traits.
// Un chapeau directionnel est montré en croix, comme il est sous le doigt. Les hauteurs sont calculées (une ligne = une
// action), jamais mesurées.
import { computed, ref } from 'vue'
import { shortName } from '@/bindingNames'
import { slotKey, type Bound } from '@/bindings'
import { CELL, CROSS, DRAW, GAP, HEIGHT, PANEL, SIDE_NAME, SINGLE, type Control, type Slot, type Stick } from '@/vkb'

const props = defineProps<{
  stick: Stick
  js: number // joystick du jeu (js1, js2)
  own: Map<string, Bound[]> // touches de la page
  base: Map<string, Bound[]> | null // touches de vol, actives aussi dans cette page
  picked: string | null // touche ouverte (slotKey)
  warn: Set<string> // touches à problème dans cette page
  print?: boolean // feuille à imprimer : écrit plus gros, toutes les actions
}>()
const emit = defineEmits<{ pick: [control: Control, slot: Slot, e: MouseEvent] }>()

const LINE = props.print ? 22 : 19
const PAD = 9
const GROUP_GAP = 22
const MAX_LINES = props.print ? Infinity : 4

interface Cell { slot: Slot; key: string; x: number; y: number; w: number; h: number; lines: Bound[]; more: number; dim: boolean }
interface Group { control: Control; x: number; y: number; w: number; h: number; cells: Cell[]; anchors: [number, number][] }

function cellOf(slot: Slot, x: number, y: number, w: number): Cell {
  const key = slotKey(props.js, slot.input)
  const own = props.own.get(key)
  const all = own ?? props.base?.get(key) ?? []
  const lines = all.length > MAX_LINES ? all.slice(0, MAX_LINES - 1) : all
  const more = all.length - lines.length
  return { slot, key, x, y, w, h: Math.max(1, lines.length + (more ? 1 : 0)) * LINE + PAD, lines, more, dim: !own && all.length > 0 }
}

function groupOf(control: Control, x: number, y: number): Group {
  if (!control.cross) {
    const cells: Cell[] = []
    let top = y
    for (const slot of control.slots) {
      const c = cellOf(slot, x, top, SINGLE)
      cells.push(c)
      top += c.h + GAP
    }
    const h = top - GAP - y
    return { control, x, y, w: SINGLE, h, cells, anchors: [[x, y + h / 2], [x + SINGLE, y + h / 2]] }
  }
  const mid = x + CELL + GAP
  const [up, right, down, left, center] = control.slots as [Slot, Slot, Slot, Slot, Slot?]
  const u = cellOf(up, mid, y, CELL)
  const row = y + u.h + GAP
  const cells = [cellOf(left, x, row, CELL), ...(center ? [cellOf(center, mid, row, CELL)] : []), cellOf(right, mid + CELL + GAP, row, CELL)]
  const rowH = Math.max(...cells.map((c) => c.h))
  for (const c of cells) c.h = rowH
  const d = cellOf(down, mid, row + rowH + GAP, CELL)
  const my = row + rowH / 2
  return { control, x, y, w: CROSS, h: d.y + d.h - y, cells: [u, ...cells, d], anchors: [[x, my], [x + CROSS, my], [mid + CELL / 2, d.y + d.h]] }
}

const groups = computed(() =>
  props.stick.columns.flatMap((column) => {
    let free = 0
    return column.map((p) => {
      const g = groupOf(p.control, p.x, Math.max(p.y, free))
      free = g.y + g.h + GROUP_GAP
      return g
    })
  }),
)

const height = computed(() => Math.max(HEIGHT, ...groups.value.map((g) => g.y + g.h + 40)))

const origin = props.stick.origin
/** Trait : du bord de la croix le plus proche jusqu'à la commande. */
function leader(g: Group): string {
  const [sx, sy] = props.stick.spots[g.control.id]!.at
  const x = origin[0] + sx * DRAW
  const y = origin[1] + sy * DRAW
  const from = g.anchors.reduce((a, b) => (Math.hypot(b[0] - x, b[1] - y) < Math.hypot(a[0] - x, a[1] - y) ? b : a))
  return `M${from[0]} ${from[1]}L${x} ${y}`
}

// Sur le dessin : le repère de chaque commande, et les flèches des chapeaux
const ARROW: Record<string, number> = { '↑': 0, '→': 90, '↓': 180, '←': 270 }
const spots = computed(() => groups.value.map((g) => ({ g, spot: props.stick.spots[g.control.id]! })))

const hover = ref<{ id: string; hint?: string } | null>(null)
const active = (g: Group): boolean => hover.value?.id === g.control.id || g.cells.some((c) => c.key === props.picked)
/** Direction montrée sur le dessin : celle de la case survolée, sinon de la case ouverte. */
function lit(g: Group, hint: string): boolean {
  if (hover.value?.id === g.control.id) return hover.value.hint === hint
  return g.cells.some((c) => c.key === props.picked && c.slot.hint === hint)
}
/** Case isolée écartée du bord : son repère tient à côté (côté donné = propriété CSS), sinon au-dessus. */
const side = (g: Group): 'left' | 'right' | null => (g.x === 0 || g.x + g.w === PANEL ? null : g.x < PANEL / 2 ? 'right' : 'left')
const title = (c: Cell): string =>
  c.lines.map((b) => b.label + (b.press === 'double' ? ' · double tap' : b.press === 'long' ? ' · long press' : '') + (b.isDefault ? ' · game default' : '')).join('\n')
</script>

<template>
  <section class="stick" :style="{ width: `${PANEL}px`, height: `${height}px` }" :aria-label="SIDE_NAME[stick.side]">
    <svg :width="PANEL" :height="height" aria-hidden="true">
      <g :transform="`translate(${origin[0]} ${origin[1]}) scale(${DRAW})`">
        <path v-for="(d, i) in stick.solid" :key="`s${i}`" class="solid" :d="d" />
        <path v-for="(d, i) in stick.fine" :key="`f${i}`" class="fine" :d="d" />
      </g>
      <path v-for="g in groups" :key="g.control.id" class="leader" :class="{ on: active(g) }" :d="leader(g)" />
      <g :transform="`translate(${origin[0]} ${origin[1]}) scale(${DRAW})`">
        <g
          v-for="{ g, spot } in spots"
          :key="g.control.id"
          class="spot"
          :class="{ on: active(g) }"
          @pointerenter="hover = { id: g.control.id }"
          @pointerleave="hover = null"
          @click="emit('pick', g.control, g.control.slots[0]!, $event)"
        >
          <path v-if="spot.d" class="shape" :d="spot.d" />
          <circle v-else class="shape" :cx="spot.at[0]" :cy="spot.at[1]" :r="spot.r" />
          <template v-if="g.control.cross">
            <path
              v-for="(deg, hint) in ARROW"
              :key="hint"
              class="arrow"
              :class="{ lit: lit(g, hint) }"
              :transform="`translate(${spot.at[0]} ${spot.at[1]}) rotate(${deg})`"
              :d="`M-8 ${-spot.r! - 3}L0 ${-spot.r! - 11}L8 ${-spot.r! - 3}Z`"
            />
            <circle v-if="lit(g, '●')" class="arrow lit" :cx="spot.at[0]" :cy="spot.at[1]" :r="spot.r! - 7" />
          </template>
          <text v-if="spot.r && spot.r > 16" :x="spot.at[0]" :y="spot.at[1] + 6" :class="{ over: g.control.cross && lit(g, '●') }">{{ g.control.id }}</text>
        </g>
      </g>
    </svg>

    <template v-for="g in groups" :key="g.control.id">
      <!-- repère : dans le coin vide de la croix, sinon au-dessus de la case -->
      <span v-if="g.control.cross" class="tag big" :class="{ on: active(g) }" :style="{ left: `${g.x}px`, top: `${g.y}px`, width: `${CELL}px` }"><b>{{ g.control.id }}</b> {{ g.control.name }}</span>
      <span v-else class="tag" :class="{ on: active(g) }" :title="g.control.name" :style="side(g) ? { [side(g)!]: `${side(g) === 'left' ? g.x + g.w + 8 : PANEL - g.x + 8}px`, top: `${g.y + g.h / 2 - 8}px` } : { left: `${g.x}px`, top: `${g.y - 17}px` }"><b v-if="!g.control.plain">{{ g.control.id }}</b>{{ side(g) ? '' : ` ${g.control.name}` }}</span>
      <button
        v-for="c in g.cells"
        :key="c.key"
        type="button"
        class="cell"
        :class="{ center: c.slot.hint === '●', dim: c.dim, own: base && !c.dim && c.lines.length, on: picked === c.key }"
        :style="{ left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px` }"
        :title="title(c)"
        :aria-label="`${g.control.id} ${c.slot.hint} ${c.slot.tag}: ${c.lines.map((b) => b.label).join(', ') || 'empty'}`"
        @pointerenter="hover = { id: g.control.id, hint: c.slot.hint }"
        @pointerleave="hover = null"
        @click="emit('pick', g.control, c.slot, $event)"
      >
        <span class="num"><i>{{ c.slot.hint }}</i>{{ c.slot.tag === 'POV' ? '' : c.slot.tag }}</span>
        <span class="acts">
          <span v-for="b in c.lines" :key="b.map + b.action" :class="[b.press, { def: b.isDefault }]">{{ shortName(b.action, b.label) }}</span>
          <span v-if="c.more" class="more">+ {{ c.more }} more</span>
        </span>
        <svg v-if="warn.has(c.key)" class="alert" viewBox="0 0 16 16" role="img" aria-label="Needs a check"><path d="M8 1.5 15 14.5H1Z" /><path class="bang" d="M8 6v4M8 11.6v1.2" /></svg>
      </button>
    </template>

    <h3 :class="stick.side"><b>{{ SIDE_NAME[stick.side] }}</b> js{{ js }}</h3>
  </section>
</template>

<style scoped lang="scss">
.stick {
  position: relative;
  flex: none;
}

h3 {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  margin: 0;
  color: var(--bp-mid);
  font: 500 16px var(--font-ui);
  text-align: center;

  b {
    margin-right: 6px;
    color: var(--bp-hi);
    font-size: 20px;
    font-weight: 600;
  }
}

svg:not(.alert) {
  position: absolute;
  inset: 0;
  overflow: visible;
}

path,
circle {
  fill: none;
  stroke: var(--bp);
  stroke-width: 1.3;
  stroke-linejoin: round;
  vector-effect: non-scaling-stroke;
}

.solid {
  fill: color-mix(in srgb, #fff 4.5%, var(--bp-bg)); // voile blanc : le manche se détache du fond
  stroke: var(--bp-line, #3d7cc4);
  stroke-width: 2;
}

.fine {
  stroke: var(--bp-dim);
  stroke-width: 1.5;
}

.leader {
  stroke: var(--bp-leader, #3a6da6);
  pointer-events: none;

  &.on {
    stroke: var(--amber);
  }
}

.spot {
  cursor: pointer;

  .shape {
    fill: var(--bp-fill);
    stroke: var(--bp-hi);
    stroke-width: 1.8;
  }

  text {
    fill: var(--bp-hi);
    font: 600 18px var(--font-num);
    text-anchor: middle;
    pointer-events: none;
  }

  .over {
    fill: var(--bp-bg);
  }

  .arrow {
    fill: var(--bp-mid);
    stroke: none;

    &.lit {
      fill: var(--amber);
    }
  }

  &.on .shape {
    stroke: var(--amber);
  }
}

.tag {
  position: absolute;
  overflow: hidden;
  color: var(--bp-mid);
  font: 500 13px/20px var(--font-ui);
  text-overflow: ellipsis;
  white-space: nowrap;

  b {
    @include numeric;
    color: var(--bp-hi);
    font-size: 14px;
    font-weight: 600;
  }

  &.big b {
    margin-right: 4px;
    font-size: 20px;
  }

  &.on b {
    color: var(--amber);
  }

  // au-dessus d'une case : sur une ligne serrée
  &:not(.big) {
    line-height: 15px;
  }
}

.cell {
  position: absolute;
  display: flex;
  align-items: center;
  padding: 3px 5px 3px 7px;
  border: 1px solid var(--bp-edge, #35659c);
  border-radius: 4px;
  background: var(--bp-bg);
  color: var(--bp-text, #e4f1ff);
  font: 500 16px/19px var(--font-ui);
  text-align: left;
  cursor: pointer;

  // appui au centre du chapeau : cadre renforcé, pour le repérer d'un coup d'œil dans la croix
  &.center {
    border-width: 2px;
    border-color: var(--bp);
  }

  &.own {
    border-color: var(--bp-hi);
    background: var(--bp-own, #17508c);
  }

  &.dim .acts {
    opacity: 0.45;
  }

  &:hover,
  &.on {
    border-color: var(--amber);
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 1px;
  }
}

.num {
  @include numeric;
  flex: none;
  margin-right: 7px;
  color: var(--bp);
  font-size: 14px;
  font-weight: 600;

  i {
    margin-right: 3px;
    color: var(--bp-hi);
    font-style: normal;
  }
}

.alert {
  flex: none;
  width: 17px;
  height: 17px;
  margin-left: 4px;

  path {
    fill: var(--amber);
    stroke: none;
  }

  .bang {
    stroke: var(--bp-bg);
    stroke-width: 1.8;
  }
}

.acts {
  flex: 1;
  display: grid;
  min-width: 0;

  > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}

.long {
  color: var(--green);
}

.double {
  color: var(--amber);
}

// touche par défaut du jeu, absente du fichier
.def {
  font-style: italic;
  opacity: 0.65;
}

.more {
  color: var(--bp-mid);
}
</style>
