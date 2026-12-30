<script setup lang="ts">
// Mode Edit du panneau Command : réglages de la rubrique ouverte, puis toutes les touches, à ajouter ou retirer d'un appui.
// Modifie le brouillon (draft) ; Save et Cancel sont dans la ligne d'état de CommandView. Chargé à la première édition.
import { computed, ref, watch } from 'vue'
import { ICONS, type IconName } from '@/cmdIcons'
import { available, BAR, catalog, defaultLayout, draft, EMOTES, jobOnly, otherActions, tell } from '@/commands'
import { BASE_ZONE, BASE_MAX, LABEL_MAX, PAGE_MAX, place, remove, shiftPage, toggleMode, zoneKeys } from '@/layout'
import CmdIcon from './CmdIcon.vue'

const page = defineModel<string>('page', { required: true })
const l = computed(() => draft.value!)
const rubric = computed(() => l.value.pages.find((p) => p.id === page.value))
const index = computed(() => l.value.pages.findIndex((p) => p.id === page.value))

const PICTOS = (Object.keys(ICONS) as IconName[]).filter((n) => !n.startsWith('e_') && !['back', 'forward', 'plus', 'close', 'expand', 'shrink', 'eye', 'eyeOff'].includes(n))
const picking = ref(false)
const WHERE = [
  { seated: true, label: 'In a ship' },
  { seated: false, label: 'On foot' },
  { seated: undefined, label: 'Both' },
]
const MODES = BAR[1]!.cmds.flatMap((c) => (c.mode ? [{ mode: c.mode, label: c.label }] : []))

function setWhere(seated: boolean | undefined): void {
  const p = rubric.value!
  if (seated === undefined) delete p.seated
  else p.seated = seated
  if (seated === false) p.modes = [] // à pied : pas de mode de vaisseau
}
function drop(): void {
  const i = index.value
  l.value.pages.splice(i, 1)
  page.value = (l.value.pages[i] ?? l.value.pages[i - 1])?.id ?? EMOTES
}

// ---- Toutes les touches : un appui l'ajoute à la fin de la rubrique ouverte (ou des essentiels), un autre la retire
const toBase = ref(false)
watch(page, () => {
  toBase.value = false
  picking.value = false
})
const zone = computed(() => (toBase.value || !rubric.value ? BASE_ZONE : page.value))
const here = computed(() => new Set(zoneKeys(l.value, zone.value)))
const used = computed(() => new Set([...l.value.base, ...l.value.pages.flatMap((p) => p.keys)]))
function toggle(a: string): void {
  if (here.value.has(a)) remove(l.value, a, zone.value)
  else if (!place(l.value, a, zone.value)) tell(false, zone.value === BASE_ZONE ? `Essentials are full (${BASE_MAX})` : `This screen is full (${PAGE_MAX})`)
}
function reset(): void {
  draft.value = defaultLayout()
  if (!rubric.value) page.value = 'ship'
}
</script>

<template>
  <div class="edit-panel">
    <section v-if="rubric" aria-label="Screen settings">
      <div class="line">
        <button type="button" class="sq" :class="{ on: picking }" aria-label="Change icon" :aria-expanded="picking" @click="picking = !picking"><CmdIcon :name="rubric.icon in ICONS ? (rubric.icon as IconName) : 'star'" /></button>
        <input v-model="rubric.label" type="text" :maxlength="LABEL_MAX" aria-label="Screen name" autocomplete="off" spellcheck="false" />
        <button type="button" class="sq" aria-label="Move screen left" :disabled="index === 0" @click="shiftPage(l, page, -1)"><CmdIcon name="back" /></button>
        <button type="button" class="sq" aria-label="Move screen right" :disabled="index === l.pages.length - 1" @click="shiftPage(l, page, 1)"><CmdIcon name="forward" /></button>
        <button type="button" class="chip del" @click="drop">Delete</button>
      </div>
      <div v-if="picking" class="pictos">
        <button v-for="n in PICTOS" :key="n" type="button" class="sq" :class="{ on: rubric.icon === n }" :aria-label="n" @click="((rubric.icon = n), (picking = false))"><CmdIcon :name="n" /></button>
      </div>
      <div class="line">
        <span class="lab">Show</span>
        <button v-for="w in WHERE" :key="w.label" type="button" class="chip" :class="{ on: rubric.seated === w.seated }" :aria-pressed="rubric.seated === w.seated" @click="setWhere(w.seated)">{{ w.label }}</button>
      </div>
      <div v-if="rubric.seated !== false" class="line">
        <span class="lab">Opens with</span>
        <button v-for="m in MODES" :key="m.mode" type="button" class="chip" :class="{ on: rubric.modes.includes(m.mode) }" :aria-pressed="rubric.modes.includes(m.mode)" @click="toggleMode(l, page, m.mode)">{{ m.label }}</button>
        <small v-if="jobOnly(rubric)">Only shown in ships made for it</small>
      </div>
    </section>

    <section id="all-buttons" aria-label="All buttons">
      <div class="line">
        <span class="lab">Add to</span>
        <button v-if="rubric" type="button" class="chip" :class="{ on: zone !== BASE_ZONE }" @click="toBase = false">{{ rubric.label || 'This screen' }}</button>
        <button type="button" class="chip" :class="{ on: zone === BASE_ZONE }" @click="toBase = true">Essentials</button>
        <small class="legend">Dashed: not used anywhere</small>
      </div>
      <div v-for="s in catalog()" :key="s.title" class="set">
        <h3>{{ s.title }}</h3>
        <div class="tiles">
          <button v-for="c in s.cmds" :key="c.a" type="button" class="tile" :class="{ on: here.has(c.a), unused: !used.has(c.a) }" :aria-pressed="here.has(c.a)" @click="toggle(c.a)">
            <CmdIcon v-if="c.icon" :name="c.icon" />{{ c.label }}
          </button>
        </div>
      </div>
      <details v-if="available && otherActions().length" class="set">
        <summary>Other game actions ({{ otherActions().length }})</summary>
        <div class="tiles">
          <button v-for="c in otherActions()" :key="c.a" type="button" class="tile" :class="{ on: here.has(c.a) }" :aria-pressed="here.has(c.a)" :title="c.a" @click="toggle(c.a)">{{ c.label }}</button>
        </div>
      </details>
      <small v-else>Emotes and other actions appear here once you are in the Verse.</small>
      <button type="button" class="chip" @click="reset">Back to the default layout</button>
    </section>
  </div>
</template>

<style scoped lang="scss">
.edit-panel {
  display: grid;
  gap: 14px;
  color: var(--text);
  font: 500 12px var(--font-ui);
}

section {
  display: grid;
  gap: 10px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  scroll-margin-top: 60px; // sous la barre des modes, collée en haut
}

.line {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.lab {
  min-width: 68px;
  color: var(--muted);
}

small {
  color: var(--muted);
  font-size: 11px;
}

input {
  flex: 1 1 110px;
  min-width: 0;
  max-width: 260px;
  height: 38px;
  padding: 0 12px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  color: var(--text);
  font: 600 16px var(--font-ui); // 16 px : en dessous, iOS zoome sur le champ
}

button {
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel);
  color: var(--text);
  font: 600 12px var(--font-ui);
  cursor: pointer;
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;

  &.on {
    border-color: var(--cyan);
    background: color-mix(in srgb, var(--cyan) 18%, var(--panel));
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.35;
    cursor: default;
  }
}

button,
input {
  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 1px;
  }
}

.sq {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  padding: 0;

  svg {
    width: 20px;
  }
}

.chip {
  justify-self: start;
  min-height: 34px;
  padding: 0 12px;
}

.del {
  border-color: var(--red);
  color: var(--red);
}

.pictos {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.set {
  display: grid;
  gap: 6px;
}

h3 {
  margin: 0;
  color: var(--muted);
  font: 600 11px var(--font-ui);
  letter-spacing: 0.06em;
}

summary {
  padding: 10px 0;
  color: var(--cyan);
  font-weight: 600;
  cursor: pointer;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(112px, 1fr));
  gap: 6px;
}

.tile {
  display: flex;
  align-items: center;
  gap: 7px;
  min-height: 40px;
  padding: 4px 8px;
  font-size: 11px;
  text-align: left;

  svg {
    flex: none;
    width: 18px;
  }

  &.unused {
    border-style: dashed;
    border-color: var(--amber);
  }
}
</style>
