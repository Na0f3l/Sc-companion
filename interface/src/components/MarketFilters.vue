<script setup lang="ts">
// Filtres communs à Market et Cargo : système, prix minimum, ancienneté des prix, terminaux disponibles en jeu.
// Ils modifient directement settings.market (gardés d'une ouverture à l'autre).
import { computed } from 'vue'
import { settings } from '@/settings'
import { systems } from '@/market'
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
input[type='text'] {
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
</style>
