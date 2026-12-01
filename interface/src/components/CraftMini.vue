<script setup lang="ts">
// Encart compact, vue Craft : ce qu'on fabrique (quantité × nom), le total des matériaux, et pour chacun le meilleur
// lieu de minage selon les filtres de « Where to mine » (système, qualité, classement).
// Liste et calcul : les mêmes que l'onglet Craft (settings.craft, src/craft.ts).
import { computed, onMounted } from 'vue'
import { amount, methodLabel, spotsFor, totals } from '@/craft'
import { craftData, loadBlueprints } from '@/craftData'
import { ORE_BY_NAME } from '@/ores'
import { settings } from '@/settings'

const c = settings.craft
const byId = computed(() => new Map((craftData.value?.blueprints ?? []).map((b) => [b.id, b])))
const total = computed(() => (craftData.value ? totals(c.list, craftData.value, new Set(ORE_BY_NAME.keys())) : null))

const best = (name: string) => {
  const s = spotsFor(craftData.value?.spots?.[name], c.spots)[0]
  if (s) return `${s.place}${s.n ? ` ×${s.n}` : ''} · ${s.system}${s.main ? '' : ` (in ${s.rock})`}`
  const m = craftData.value?.materials[name] // pas de lieux : au moins la façon de l'obtenir
  return m?.methods.length ? methodLabel(m.methods) : ''
}

onMounted(() => void loadBlueprints())
</script>

<template>
  <div class="cm">
    <p v-if="!c.list.length" class="none">Nothing to craft. Open the full finder to pick blueprints.</p>
    <p v-else-if="!total" class="none">Loading blueprints…</p>
    <template v-else>
      <ul class="items">
        <li v-for="it in c.list" :key="it.id">
          <i>{{ it.qty }}×</i>{{ byId.get(it.id)?.name ?? it.id }}<em v-if="byId.get(it.id)?.variant"> {{ byId.get(it.id)!.variant }}</em>
        </li>
      </ul>
      <ul class="mats">
        <li v-for="l in total.lines" :key="l.name" :class="l.ore ? `r-${ORE_BY_NAME.get(l.ore)?.rarity}` : 'r-other'">
          <b>{{ l.name }}</b><span>{{ amount(l.qty, l.unit) }}</span>
          <small v-if="best(l.name)">{{ best(l.name) }}</small>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/mixins' as *;

.r-legendary {
  --r: #f2c23b;
}
.r-epic {
  --r: #c58bff;
}
.r-rare {
  --r: #4fa9ff;
}
.r-uncommon {
  --r: #5ee87a;
}
.r-common {
  --r: #a9cfcd;
}
.r-other {
  --r: var(--muted);
}

.none {
  color: var(--muted);
  font-size: 11px;
}

ul {
  margin: 0;
  padding: 0;
  list-style: none;
}

.items {
  display: grid;
  gap: 1px;
  margin-bottom: 6px;

  li {
    overflow: hidden;
    color: var(--text);
    font: 600 12px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  i {
    @include numeric;
    margin-right: 5px;
    color: var(--amber);
    font-style: normal;
  }

  em {
    color: var(--muted);
    font-style: normal;
  }
}

// matériaux : nom (couleur de rareté) et quantité, meilleur lieu dessous
.mats {
  display: grid;
  gap: 3px;
  padding-top: 6px;
  border-top: 1px solid var(--line);

  li {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0 8px;
    padding-left: 6px;
    border-left: 2px solid var(--r);
  }

  small {
    grid-column: 1 / -1;
    overflow: hidden;
    color: var(--muted);
    font: 500 10px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  b {
    overflow: hidden;
    color: var(--r);
    font: 700 10px var(--font-num);
    letter-spacing: 0.08em;
    text-overflow: ellipsis;
    text-transform: uppercase;
    white-space: nowrap;
  }

  span {
    @include numeric;
    color: var(--text);
    font-size: 12px;
    font-weight: 600;
    white-space: nowrap;
  }
}
</style>
