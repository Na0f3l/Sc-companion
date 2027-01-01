<script setup lang="ts">
// Clavier et souris de la fenêtre Bindings : chaque touche liste ses actions, celles avec Alt, Shift… précédées de leur
// modificateur. Un modificateur choisi sous le clavier ne montre que ses actions.
import { computed, ref } from 'vue'
import { shortName } from '@/bindingNames'
import { MODIFIERS, splitCombo, type Bound } from '@/bindings'
import { BOARD_H, BOARD_W, extraKeys, KEYS, keyName, MOD_NAME, MOD_SHORT, MOUSE_AT, type Key } from '@/keyboard'

const props = defineProps<{
  own: Map<string, Bound[]> // touches de la page (« 0:lalt+g »)
  base: Map<string, Bound[]> | null // touches de vol, actives aussi dans cette page
  picked: string | null
  warn: Set<string>
  print?: boolean // feuille à imprimer : toutes les actions, écrites plus petit s'il le faut
}>()
const emit = defineEmits<{ pick: [input: string, e: MouseEvent] }>()

const LINE = 18
const only = ref<string | null>(null) // null : tout ; '' : sans modificateur ; sinon ce modificateur

interface Line { b: Bound; mods: string[]; dim: boolean }
const byKey = computed(() => {
  const out = new Map<string, Line[]>()
  const add = (from: Map<string, Bound[]>, dim: boolean): void => {
    for (const [slot, list] of from) {
      if (dim && props.own.has(slot)) continue // la page remplace la touche de vol
      const { key, mods } = splitCombo(slot.slice(2))
      const lines = out.get(key) ?? []
      lines.push(...list.map((b) => ({ b, mods, dim })))
      out.set(key, lines)
    }
  }
  add(props.own, false)
  if (props.base) add(props.base, true)
  for (const l of out.values()) l.sort((a, b) => Number(a.dim) - Number(b.dim) || a.mods.length - b.mods.length)
  return out
})
const used = computed(() => MODIFIERS.filter((m) => [...byKey.value.values()].some((l) => l.some((x) => x.mods.includes(m)))))

interface Cell extends Key { lines: Line[]; more: number; own: boolean; on: boolean; warn: boolean; squeeze: number; twoCols: boolean }
const pickedKey = computed(() => (props.picked ? splitCombo(props.picked.slice(2)).key : null))
const warned = computed(() => new Set([...props.warn].map((k) => splitCombo(k.slice(2)).key)))
const cells = computed(() =>
  [...KEYS, ...extraKeys(byKey.value.keys())].map((k): Cell => {
    const all = (byKey.value.get(k.input) ?? []).filter((l) => only.value === null || (only.value ? l.mods.includes(only.value) : !l.mods.length))
    const room = Math.floor((k.h - 29) / LINE)
    const twoCols = !!props.print && all.length > room && k.w > 180 // case large : deux colonnes plutôt que tout petit
    const lines = all.length > room && !props.print ? all.slice(0, room - 1) : all
    return { ...k, lines, more: all.length - lines.length, own: !!props.base && all.some((l) => !l.dim), on: k.input === pickedKey.value, warn: warned.value.has(k.input), squeeze: Math.min(1, room / (twoCols ? Math.ceil(all.length / 2) : all.length)), twoCols }
  }),
)

const PRESS = { press: '', double: ' · double tap', long: ' · long press' }
const title = (c: Cell): string =>
  (byKey.value.get(c.input) ?? []).map(({ b, mods }) => `${mods.map((m) => `${MOD_NAME[m]} + `).join('')}${b.label}${PRESS[b.press]}${b.isDefault ? ' · game default' : ''}`).join('\n')
/** Ouvre la touche avec le modificateur choisi. */
const pick = (c: Cell, e: MouseEvent): void => emit('pick', only.value && only.value !== c.input ? `${only.value}+${c.input}` : c.input, e)

// partie de la souris allumée au survol d'une case
const hover = ref<string | null>(null)
const lit = (...inputs: string[]): boolean => inputs.some((i) => i === (hover.value ?? pickedKey.value))
</script>

<template>
  <section class="keyboard" :style="{ width: `${BOARD_W}px`, height: `${BOARD_H}px` }" aria-label="Keyboard and mouse">
    <button
      v-for="c in cells"
      :key="c.input"
      type="button"
      class="key"
      :class="{ empty: !c.lines.length, own: c.own, on: c.on, two: c.twoCols }"
      :style="{ left: `${c.x}px`, top: `${c.y}px`, width: `${c.w}px`, height: `${c.h}px`, ...(print && c.squeeze < 1 ? { fontSize: `${15 * c.squeeze}px`, lineHeight: `${18 * c.squeeze}px` } : {}) }"
      :title="title(c)"
      :aria-label="`${keyName(c.input)}: ${c.lines.map((l) => l.b.label).join(', ') || 'empty'}`"
      @pointerenter="hover = c.input"
      @pointerleave="hover = null"
      @click="pick(c, $event)"
    >
      <span class="cap">
        <svg v-if="c.warn" viewBox="0 0 16 16" role="img" aria-label="Needs a check"><path d="M8 1.5 15 14.5H1Z" /><path class="bang" d="M8 6v4M8 11.6v1.2" /></svg>
        {{ keyName(c.input) }}
      </span>
      <span v-for="l in c.lines" :key="l.b.map + l.b.action + l.b.input" class="line" :class="[l.b.press, { def: l.b.isDefault, dim: l.dim }]"><i v-for="m in l.mods" :key="m">{{ MOD_SHORT[m] }}</i>{{ shortName(l.b.action, l.b.label) }}</span>
      <span v-if="c.more" class="line more">+ {{ c.more }} more</span>
    </button>

    <svg class="mouse" :style="{ left: `${MOUSE_AT.x}px`, top: `${MOUSE_AT.y}px` }" width="164" height="260" viewBox="0 0 164 254" aria-hidden="true">
      <path class="body" d="M82 4Q146 4 150 70L154 170Q150 250 82 250Q14 250 10 170L14 70Q18 4 82 4Z" />
      <path :class="{ lit: lit('mouse1', 'mouse1_2') }" d="M76 5Q18 8 15 70L13 104Q44 96 76 98V72Q66 68 66 58V42Q66 32 76 28Z" />
      <path :class="{ lit: lit('mouse2', 'mouse1_2') }" d="M88 5Q146 8 149 70L151 104Q120 96 88 98V72Q98 68 98 58V42Q98 32 88 28Z" />
      <rect :class="{ lit: lit('mouse3', 'mwheel_up', 'mwheel_down', 'maxis_z') }" x="73" y="32" width="18" height="36" rx="9" />
      <path :class="{ lit: lit('mouse5') }" d="M12 112L22 114L21 142L10 142Z" />
      <path :class="{ lit: lit('mouse4') }" d="M10 148L21 148L22 176L11 176Z" />
      <path class="move" :class="{ lit: lit('maxis_x') }" d="M52 180H112M60 172L52 180L60 188M104 172L112 180L104 188" />
      <path class="move" :class="{ lit: lit('maxis_y') }" d="M82 150V210M74 158L82 150L90 158M74 202L82 210L90 202" />
    </svg>

    <div v-if="used.length && !print" class="mods" role="group" aria-label="Show" :style="{ top: `${MOUSE_AT.y}px` }" @pointerdown.stop>
      <b>Show</b>
      <button type="button" :aria-pressed="only === null" @click="only = null">Everything</button>
      <button type="button" :aria-pressed="only === ''" @click="only = ''">Key alone</button>
      <button v-for="m in used" :key="m" type="button" :aria-pressed="only === m" @click="only = m">{{ MOD_NAME[m] }} +</button>
    </div>
  </section>
</template>

<style scoped lang="scss">
.keyboard {
  position: relative;
  flex: none;
}

.key {
  position: absolute;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: 24px 3px 4px 6px;
  border: 1px solid var(--bp-edge, #4a7fbd);
  border-radius: 5px;
  background: var(--bp-bg);
  color: var(--bp-text, #e4f1ff);
  font: 500 15px/18px var(--font-ui);
  text-align: left;
  cursor: pointer;

  &.two {
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-content: end;
    column-gap: 6px;
  }

  &.empty {
    border-color: var(--bp-empty, #1d3d61);

    .cap {
      color: var(--bp-mid2, #4f7caa);
    }
  }

  &.own {
    border-color: var(--bp-hi);
    background: var(--bp-own, #17508c);
  }

  &:hover,
  &.on {
    border-color: var(--amber);

    .cap {
      color: var(--amber);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 1px;
  }
}

.cap {
  position: absolute;
  top: 4px;
  right: 7px;
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--bp-hi);
  font: 600 16px/20px var(--font-ui);
  white-space: nowrap;

  svg {
    width: 17px;
    height: 17px;
  }

  path {
    fill: var(--amber);
  }

  .bang {
    fill: none;
    stroke: var(--bp-bg);
    stroke-width: 1.8;
  }
}

.line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;

  i {
    margin-right: 3px;
    color: var(--bp);
    font-size: 12px;
    font-style: normal;
    font-weight: 600;
  }
}

.long {
  color: var(--green);
}

.double {
  color: var(--amber);
}

// touche du jeu, pas changée par le joueur : la plupart, donc à peine en retrait
.def {
  opacity: 0.78;
}

.dim {
  opacity: 0.42;
}

.more {
  color: var(--bp-mid);
}

.mouse {
  position: absolute;

  path,
  rect {
    fill: var(--bp-bg);
    stroke: var(--bp-edge, #4a7fbd);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .move {
    fill: none;
    stroke: var(--bp-dim);
    stroke-width: 2;
  }

  .lit {
    fill: var(--amber);
    stroke: var(--amber);
  }

  .move.lit {
    fill: none;
  }
}

.mods {
  position: absolute;
  left: 0;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
  width: 260px;

  b {
    grid-column: 1 / -1;
    color: var(--bp-mid);
    font: 600 15px var(--font-ui);
  }

  button {
    padding: 7px 10px;
    border: 1px solid var(--bp-dim);
    border-radius: 4px;
    background: var(--bp-bg);
    color: var(--bp-hi);
    font: 500 15px var(--font-ui);
    text-align: left;
    cursor: pointer;

    &[aria-pressed='true'] {
      border-color: var(--bp);
      background: var(--bp-fill);
    }

    &:hover {
      border-color: var(--amber);
    }

    &:focus-visible {
      outline: 2px solid var(--amber);
    }
  }
}
</style>
