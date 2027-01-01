<script setup lang="ts">
// Volet de la fenêtre Bindings : une touche du manche, du clavier ou de la souris, ce qu'elle fait dans la page ouverte, et la liste des actions à lui donner.
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue'
import { actionsOf, boundsOf, bySlot, isMouse, labelOf, MODIFIERS, setDouble, slotKey, splitCombo, type Bound, type Side } from '@/bindings'
import { clashesAt, findIssues, give as giveTo, removeAll } from '@/bindingsCheck'
import { catalog, change, hide, layout, sides, slotName } from '@/bindingsStore'
import { gameName, MOD_NAME } from '@/keyboard'
import { BASE_PAGE, LEFT, PAGES, RIGHT, SIDE_NAME, type Control, type Page, type Slot } from '@/vkb'

const props = defineProps<{ js: number; control: Control; slot: Slot; page: Page; side: Side | null; dock: 'left' | 'right' }>()
const emit = defineEmits<{ close: []; page: [key: string]; combo: [input: string] }>()

const device = computed(() => (props.js ? 'js' : 'km')) // js = 0 : clavier et souris
const place = computed(() => (props.side ? SIDE_NAME[props.side] : isMouse(props.slot.input) ? 'Mouse' : 'Keyboard'))
// modificateur (Alt, Shift…) : la même touche, une autre liste d'actions
const combo = computed(() => splitCombo(props.slot.input))
const mods = computed(() => {
  const { key, mods: now } = combo.value
  const alone = [[], ...MODIFIERS.filter((m) => m !== key).map((m) => [m])]
  const all: string[][] = now.length > 1 ? [...alone, now] : alone // deux modificateurs : seulement s'ils sont dans le fichier
  return all.map((m) => {
    const input = [...m, key].join('+')
    return { input, label: m.map((x) => MOD_NAME[x]).join(' + ') || 'Key alone', on: input === props.slot.input, count: slots.value.get(slotKey(0, input))?.length ?? 0 }
  })
})

const search = ref('')
const field = ref<HTMLInputElement>()
const key = computed(() => slotKey(props.js, props.slot.input))
// au doigt, pas de clavier qui surgit à chaque touche ouverte
const focus = (): void => void (window.matchMedia('(hover: hover)').matches && nextTick(() => field.value?.focus()))
onMounted(focus)
watch(key, () => {
  search.value = ''
  focus()
})

const slots = computed(() => bySlot(catalog.value!, layout.value!, props.page.maps, device.value))
const here = computed(() => slots.value.get(key.value) ?? [])
const elsewhere = computed(() =>
  PAGES.filter((p) => p.key !== props.page.key)
    .map((page) => ({ page, list: bySlot(catalog.value!, layout.value!, page.maps, device.value).get(key.value) ?? [] }))
    .filter((p) => p.list.length),
)

/** Où est l'action aujourd'hui : « L 13 », « R POV ↑ »… */
function where(b: Bound): string {
  if (!b.js) return slotName(slotKey(0, b.input))
  const side = b.js === sides.value.L ? 'L' : b.js === sides.value.R ? 'R' : `js${b.js}`
  const stick = side === 'L' ? LEFT : RIGHT
  const s = stick.columns.flat().flatMap((p) => p.control.slots).find((x) => x.input === b.input)
  return `${side} ${s ? (/^\d+$/.test(s.tag) ? s.tag : `${s.tag} ${s.hint}`) : b.input}`
}

const groups = computed(() => {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean)
  return actionsOf(catalog.value!, layout.value!, props.page.maps, device.value)
    .map((m) => ({
      name: m.n,
      label: m.l,
      actions: m.a.flatMap((a) => {
        // un axe ne commande que des actions analogiques, et inversement ; à la souris, celles que le jeu prévoit pour elle
        const analog = props.js ? !!a.x : !!a.o || /maxis_/.test(`${a.b}${a.m}`)
        if (analog !== !!props.slot.axis || (!props.js && a.x && !analog)) return []
        const label = labelOf(a)
        const text = `${label} ${a.n} ${m.l}`.toLowerCase()
        if (!words.every((w) => text.includes(w))) return []
        const now = boundsOf(layout.value!, m.n, a, device.value)
        return [{ name: a.n, label, press: a.k, at: now.map(where).join(', '), here: now.some((b) => slotKey(b.js, b.input) === key.value) }]
      }),
    }))
    .filter((m) => m.actions.length)
})

// Assigner : demande d'abord si l'action en gêne une autre sur cette touche (bindingsCheck.ts)
const ask = shallowRef<{ map: string; action: string; self: Bound; others: Bound[] } | null>(null)
watch([key, () => props.page, layout], () => (ask.value = null))
function give(map: string, action: string): void {
  const c = clashesAt(catalog.value!, layout.value!, props.page.maps, map, action, props.js, props.slot.input)
  if (c) ask.value = { map, action, ...c }
  else change(giveTo(catalog.value!, layout.value!, map, action, props.js, props.slot.input))
}
// double appui proposé s'il sépare vraiment les deux : aucun autre double appui sur la touche
const canDouble = computed(() => ask.value?.self.press === 'press' && !ask.value.self.axis && !here.value.some((b) => b.press === 'double'))
function answer(how: 'replace' | 'both' | 'double'): void {
  const { map, action, self, others } = ask.value!
  const next = giveTo(catalog.value!, layout.value!, map, action, props.js, props.slot.input)
  if (how === 'replace') change(removeAll(next, others))
  else if (how === 'double') change(setDouble(next, self, true))
  else {
    // gardés ensemble : voulu, le volet Check n'en parle plus
    const was = new Set(findIssues(catalog.value!, layout.value!, [props.page], device.value).map((i) => i.id))
    for (const i of findIssues(catalog.value!, next, [props.page], device.value)) if (i.key === key.value && !was.has(i.id)) hide(i.id)
    change(next)
  }
}
const take = (map: string, action: string): void => change(removeAll(layout.value!, here.value.filter((b) => b.map === map && b.action === action)))
</script>

<template>
  <aside class="picker" :class="dock" :aria-label="`${place}, ${control.name}`">
    <header>
      <div>
        <h3>{{ !js ? slotName(key) : /^\d+$/.test(slot.tag) ? `Button ${slot.tag}` : slot.axis ? `Axis ${slot.tag}` : slot.tag }}{{ slot.hint && ` ${slot.hint}` }}</h3>
        <small v-if="side">{{ place }} · {{ control.plain ? '' : `${control.id} · ` }}{{ control.name }}</small>
        <small v-else>{{ place }}{{ gameName(combo.key) ? ` · ${gameName(combo.key)} on a US keyboard` : '' }}</small>
      </div>
      <button type="button" class="x" aria-label="Close" @click="emit('close')">✕</button>
    </header>

    <div v-if="!js" class="mods" role="group" aria-label="Modifier">
      <button v-for="m in mods" :key="m.input" type="button" :class="{ used: m.count }" :aria-pressed="m.on" @click="emit('combo', m.input)">{{ m.label }}<b v-if="m.count">{{ m.count }}</b></button>
    </div>

    <ul v-if="here.length" class="here">
      <li v-for="b in here" :key="b.map + b.action">
        <span class="name" :class="b.press">{{ b.label }}<small v-if="b.isDefault">Game default</small></span>
        <!-- l'appui long n'est pas proposé : le jeu en fait des actions à part, il ne se règle pas -->
        <label v-if="!b.axis"><input type="checkbox" :checked="b.press === 'double'" @change="change(setDouble(layout!, b, ($event.target as HTMLInputElement).checked))" />Double tap</label>
        <button type="button" class="x" :aria-label="`Remove ${b.label}`" title="Remove" @click="take(b.map, b.action)">✕</button>
      </li>
    </ul>
    <p v-else class="nothing">Nothing in {{ page.label }}.</p>

    <div v-if="elsewhere.length" class="elsewhere">
      <button v-for="e in elsewhere" :key="e.page.key" type="button" @click="emit('page', e.page.key)">
        <b>{{ e.page.label }}</b> {{ e.list.map((b) => b.label).join(', ') }}<em v-if="page.base && e.page === BASE_PAGE"> (still active here)</em>
      </button>
    </div>

    <div v-if="ask" class="ask" role="alert">
      <p><b>{{ ask.self.label }}</b> would fire together with <b>{{ ask.others.map((b) => b.label).join(', ') }}</b>.</p>
      <button type="button" @click="answer('replace')">Replace</button>
      <button v-if="canDouble" type="button" @click="answer('double')">Use double tap</button>
      <button type="button" @click="answer('both')">Keep both</button>
      <button type="button" class="no" @click="ask = null">Cancel</button>
    </div>

    <input ref="field" v-model="search" type="search" :placeholder="`Search ${page.label.toLowerCase()} actions`" :aria-label="`Search ${page.label} actions`" />
    <div class="list">
      <section v-for="m in groups" :key="m.name">
        <h4>{{ m.label }}</h4>
        <button v-for="a in m.actions" :key="a.name" type="button" :class="{ on: a.here }" :aria-pressed="a.here" :title="a.name" @click="a.here ? take(m.name, a.name) : give(m.name, a.name)">
          <span :class="a.press">{{ a.label }}</span>
          <i v-if="a.at">{{ a.here ? '✓' : a.at }}</i>
        </button>
      </section>
      <p v-if="!groups.length" class="nothing">{{ search ? 'No action matches.' : slot.axis ? `No analog action in ${page.label}.` : 'No action here.' }}</p>
    </div>
  </aside>
</template>

<style scoped lang="scss">
.picker {
  position: absolute;
  z-index: 2;
  top: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  width: min(390px, 100%);
  border: 0 solid var(--bp);
  background: var(--panel);

  // du côté opposé à la case choisie, qui reste visible
  &.right {
    right: 0;
    border-left-width: 1px;
  }

  &.left {
    left: 0;
    border-right-width: 1px;
  }
}

header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  padding: 12px 8px 10px 14px;
}

h3 {
  @include numeric;
  margin: 0;
  color: var(--bp-hi);
  font-size: 18px;
  font-weight: 600;
}

small {
  color: var(--muted);
  font: 500 12px var(--font-ui);
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.here li {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 2px 8px 2px 14px;
  border-top: 1px solid var(--off);
  background: var(--panel-2);
  font: 500 13px/1.3 var(--font-ui);
}

.name {
  flex: 1;

  small {
    display: block;
    font-size: 11px;
  }
}

label {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--muted);
  font-size: 12px;
  white-space: nowrap;
  cursor: pointer;

  input {
    accent-color: var(--amber);
  }
}

.long {
  color: var(--green);
}

.double {
  color: var(--amber);
}

.x {
  flex: none;
  width: 30px;
  height: 30px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--amber);
  }
}

.nothing {
  margin: 0;
  padding: 8px 14px;
  color: var(--muted);
  font: 500 12px var(--font-ui);
}

.elsewhere {
  max-height: 120px;
  overflow-y: auto;
  padding: 6px 0;
  border-top: 1px solid var(--off);

  button {
    display: block;
    width: 100%;
    padding: 3px 14px;
    border: 0;
    background: none;
    color: var(--muted);
    font: 500 12px/1.35 var(--font-ui);
    text-align: left;
    cursor: pointer;

    &:hover {
      color: var(--text);
    }
  }

  b {
    color: var(--bp);
    font-weight: 600;
  }

  em {
    font-style: normal;
  }
}

input[type='search'] {
  margin: 8px 14px;
  padding: 8px 10px;
  border: 1px solid var(--bp-dim);
  background: var(--bg);
  color: var(--text);
  font: 500 13px var(--font-ui);

  &:focus {
    border-color: var(--bp);
    outline: none;
  }
}

.list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;

  button {
    display: flex;
    align-items: baseline;
    gap: 10px;
    width: 100%;
    padding: 6px 14px;
    border: 0;
    background: none;
    color: var(--text);
    font: 500 13px/1.3 var(--font-ui);
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--panel-2);
    }

    &.on {
      background: var(--bp-fill);
    }
  }

  i {
    @include numeric;
    flex: none;
    margin-left: auto;
    color: var(--bp);
    font-size: 11px;
    font-style: normal;
  }
}

.mods {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 0 14px 10px;

  button {
    padding: 4px 8px;
    border: 1px solid var(--bp-dim);
    background: none;
    color: var(--muted);
    font: 500 12px var(--font-ui);
    cursor: pointer;

    &.used {
      color: var(--bp-hi);
    }

    &[aria-pressed='true'] {
      border-color: var(--bp);
      background: var(--bp-fill);
      color: var(--bp-hi);
    }

    &:hover {
      border-color: var(--amber);
    }
  }

  b {
    @include numeric;
    margin-left: 5px;
    color: var(--bp);
  }
}

.ask {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 10px 14px;
  border-top: 1px solid var(--amber);
  border-bottom: 1px solid var(--amber);
  background: var(--panel-2);

  p {
    flex: 1 0 100%;
    margin: 0 0 2px;
    font: 500 13px/1.4 var(--font-ui);
  }

  b {
    color: var(--amber);
    font-weight: 600;
  }

  button {
    padding: 6px 10px;
    border: 1px solid var(--bp);
    background: var(--bp-fill);
    color: var(--bp-hi);
    font: 500 12px var(--font-ui);
    cursor: pointer;

    &.no {
      border-color: transparent;
      background: none;
      color: var(--muted);
    }
  }
}

h4 {
  position: sticky;
  top: 0;
  margin: 0;
  padding: 6px 14px;
  background: var(--panel);
  color: var(--bp-mid);
  font: 600 12px var(--font-ui);
}

button:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: -2px;
}
</style>
