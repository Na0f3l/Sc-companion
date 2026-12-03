<script setup lang="ts">
// Filtres communs à Market et Cargo : système, prix minimum, ancienneté des prix, terminaux disponibles en jeu.
// Ils modifient directement settings.market (gardés d'une ouverture à l'autre).
// À droite : recherche d'une destination du jeu (n'importe laquelle, même sans rien à y vendre) → fin de route.
import { computed, ref } from 'vue'
import { settings } from '@/settings'
import { searchPlaces, systems, type Place } from '@/market'
import { addVisit, inVisits } from '@/route'
import { market } from '@/uex'

defineProps<{ price?: boolean }>() // afficher le prix minimum (Market seulement)

const f = settings.market
const list = computed(() => (market.value ? systems(market.value) : []))
const AGES = [
  { v: 0, label: 'Any age' },
  { v: 1, label: '< 24 h' },
  { v: 7, label: '< 7 days' },
  { v: 30, label: '< 30 days' },
]
// ---- destination libre ----
const query = ref('')
const open = ref(false)
const active = ref(0) // suggestion surlignée (clavier)
const added = ref('') // dernier lieu ajouté (retour visuel bref)
const hits = computed(() => searchPlaces(market.value?.places ?? [], query.value, f.system))
const onRoute = (p: Place) => inVisits(f.route, p[0], p[2])
let addedTimer = 0

function type(v: string): void {
  query.value = v
  active.value = 0
  open.value = true
}
function addPlace(p: Place | undefined = hits.value[active.value]): void {
  if (!p) return
  f.route = addVisit(f.route, { name: p[0], where: p[2] })
  query.value = ''
  open.value = false
  added.value = p[0]
  window.clearTimeout(addedTimer)
  addedTimer = window.setTimeout(() => (added.value = ''), 2000)
}
function key(e: KeyboardEvent): void {
  const n = hits.value.length
  if (e.key === 'ArrowDown' && n) active.value = (active.value + 1) % n
  else if (e.key === 'ArrowUp' && n) active.value = (active.value - 1 + n) % n
  else if (e.key === 'Enter') addPlace()
  else if (e.key === 'Escape') open.value = false
  else return
  e.preventDefault()
  open.value = e.key !== 'Escape' && e.key !== 'Enter'
}

function setMin(raw: string): void {
  const n = Number(raw)
  f.minPrice = Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}
</script>

<template>
  <div class="filters">
    <label>
      <span>System</span>
      <select v-model="f.system" aria-label="Star system">
        <option value="">All systems</option>
        <option v-for="s in list" :key="s" :value="s">{{ s }}</option>
        <option v-if="f.system && !list.includes(f.system)" :value="f.system">{{ f.system }}</option>
      </select>
    </label>
    <label v-if="price">
      <span>Min price</span>
      <input :value="f.minPrice || ''" type="text" inputmode="numeric" placeholder="0" aria-label="Minimum sell price per SCU" @change="setMin(($event.target as HTMLInputElement).value)" />
    </label>
    <label>
      <span>Data age</span>
      <select v-model.number="f.maxAgeDays" aria-label="Maximum age of the price data">
        <option v-for="a in AGES" :key="a.v" :value="a.v">{{ a.label }}</option>
      </select>
    </label>
    <label class="check" title="Hide terminals that UEX marks as not available in the game">
      <input v-model="f.liveOnly" type="checkbox" />
      <span>In-game terminals only</span>
    </label>

    <div v-if="market?.places?.length" class="dest" @focusout="open = false">
      <label>
        <span>Any destination</span>
        <input
          :value="query"
          type="search"
          placeholder="Planet, station, outpost…"
          aria-label="Search a destination"
          autocomplete="off"
          role="combobox"
          :aria-expanded="open && !!hits.length"
          @input="type(($event.target as HTMLInputElement).value)"
          @focus="open = true"
          @keydown="key"
        />
      </label>
      <button type="button" class="go" :class="{ ok: !!added }" :disabled="!hits.length && !added" :title="added ? `${added} added to the route` : 'Add to the end of your route'" @click="addPlace()">
        {{ added ? '✓ Added' : 'Add destination' }}
      </button>
      <ul v-if="open && hits.length" class="hits" role="listbox">
        <li v-for="(p, i) in hits" :key="p[0] + p[2]" role="option" :aria-selected="i === active" :class="{ on: i === active }" @mousedown.prevent="addPlace(p)" @mouseenter="active = i">
          <b>{{ p[0] }}<i v-if="onRoute(p)">on route</i></b>
          <small>{{ p[3] }} · {{ p[2] }}</small>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped lang="scss">
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: 8px 14px;
}

label {
  display: grid;
  gap: 3px;

  > span {
    @include label;
    font-size: 9px;
  }
}

select,
input[type='text'],
input[type='search'] {
  height: 26px;
  min-width: 0;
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

input[type='text'] {
  @include numeric;
  width: 90px;
}

.check {
  display: flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  cursor: pointer;

  > span {
    font-size: 10px;
  }

  input {
    accent-color: var(--cyan);
  }
}

// ---- destination libre, poussée à droite ----
.dest {
  display: flex;
  position: relative;
  align-items: flex-end;
  gap: 6px;
  margin-left: auto;

  input[type='search'] {
    width: 200px;

    &::placeholder {
      color: var(--muted);
      font-weight: 500;
    }
  }
}

.go {
  min-width: 136px; // même largeur une fois « ✓ Added » (la ligne ne saute pas)
  height: 26px;
  padding: 0 10px;
  border: 1px solid var(--cyan-dim);
  background: none;
  color: var(--cyan);
  font: 600 10px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--cyan);
    background: color-mix(in srgb, var(--cyan) 12%, transparent);
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  &.ok {
    border-color: var(--green);
    color: var(--green);
    opacity: 1;
  }
}

.hits {
  position: absolute;
  top: 100%;
  right: 0;
  left: 0;
  z-index: 5;
  min-width: 260px;
  max-height: 280px;
  margin: 2px 0 0;
  padding: 0;
  overflow-y: auto;
  border: 1px solid var(--cyan);
  background: var(--panel);
  box-shadow: 0 8px 20px rgb(0 0 0 / 50%);
  list-style: none;

  li {
    display: grid;
    padding: 5px 8px;
    cursor: pointer;

    &.on {
      background: color-mix(in srgb, var(--cyan) 14%, transparent);
    }
  }

  b {
    overflow: hidden;
    color: var(--text);
    font: 600 12px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;

    i {
      margin-left: 6px;
      color: var(--green);
      font: 600 8px var(--font-ui);
      font-style: normal;
      letter-spacing: 0.1em;
      text-transform: uppercase;
    }
  }

  small {
    overflow: hidden;
    color: var(--muted);
    font: 500 10px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
</style>
