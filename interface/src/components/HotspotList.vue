<script setup lang="ts">
// Où miner un matériau : lieux tirés des données du jeu (Star Citizen Wiki, même instantané que les blueprints).
// Filtres partagés (settings.craft.spots) : système, qualité minimale, classement. Utilisé par Craft et Prospecting.
import { computed, onMounted, ref } from 'vue'
import { methodLabel, odds, pct, spotsFor, type Spot } from '@/craft'
import { craftData, loadBlueprints } from '@/craftData'
import { settings } from '@/settings'
import { addMineStop, inMineRoute, removeMine } from '@/route'

const props = withDefaults(defineProps<{ material: string; controls?: boolean; limit?: number }>(), { controls: true, limit: 5 })
const f = settings.craft.spots
const all = computed(() => craftData.value?.spots?.[props.material])
// pas de lieux dans les données du jeu : ce qu'en disent les missions (service/src/blueprints.ts, OBTAIN)
const note = computed(() => craftData.value?.materials[props.material])
const systems = computed(() => [...new Set((craftData.value?.spots ? Object.values(craftData.value.spots).flat() : []).map((s) => s.system))].sort())
const list = computed(() => spotsFor(all.value, f))
const more = ref(false)
const shown = computed(() => (more.value ? list.value : list.value.slice(0, props.limit)))

const QUALITIES = [0, 500, 700, 800, 900, 950]
// « Asteroid · Hurston · Stanton » ; le parent est omis s'il répète le lieu ou le système (ceinture autour de l'étoile)
const where = (s: Spot) => [s.kind, s.parent && s.parent !== s.place && s.parent !== s.system ? s.parent : '', s.system].filter(Boolean).join(' · ')

// « + Route » : ce lieu devient un arrêt de minage (avant les ventes) ; recliqué, le minerai en est retiré
const r = settings.market
const routed = (s: Spot) => inMineRoute(r.route, s.place, where(s), props.material)
function toggleRoute(s: Spot): void {
  r.route = routed(s) ? removeMine(r.route, s.place, where(s), props.material) : addMineStop(r.route, { name: s.place, where: where(s), mineral: props.material })
}

onMounted(() => void loadBlueprints())
</script>

<template>
  <div class="hs">
    <div v-if="note?.where && !all?.length" class="obtain">
      <b>{{ methodLabel(note.methods) }}</b>
      <p>{{ note.where }}</p>
      <small>From the game: {{ note.from }}. No spawn data for it in the game files.</small>
    </div>
    <div v-else-if="controls" class="ctl">
      <select v-model="f.system" aria-label="Star system">
        <option value="">All systems</option>
        <option v-for="s in systems" :key="s" :value="s">{{ s }}</option>
      </select>
      <select v-model.number="f.minQuality" aria-label="Minimum quality">
        <option v-for="q in QUALITIES" :key="q" :value="q">{{ q ? `Quality ${q}+` : 'Any quality' }}</option>
      </select>
      <select v-model="f.sort" aria-label="Sort">
        <option value="odds">Best odds</option>
        <option value="concentration">Richest rocks</option>
        <option value="quality">Best quality</option>
      </select>
    </div>

    <p v-if="!craftData" class="none">Loading mining data…</p>
    <template v-else-if="note?.where && !all?.length" />
    <p v-else-if="!all?.length" class="none">No mining location known for {{ material }}.</p>
    <p v-else-if="!list.length" class="none">No location matches these filters.</p>
    <ol v-else class="spots">
      <li v-for="s in shown" :key="`${s.system}|${s.place}|${s.rock}`" :class="{ side: !s.main, routed: routed(s) }">
        <div class="loc">
          <b>{{ s.place }}<em v-if="s.n"> ×{{ s.n }}</em></b>
          <small>{{ where(s) }}</small>
        </div>
        <div class="rock">
          <span>{{ s.main ? `${s.rock} rocks` : `Inside ${s.rock} rocks` }}<template v-if="s.cluster"> · {{ s.cluster[0] === s.cluster[1] ? s.cluster[0] : `${s.cluster[0]}–${s.cluster[1]}` }} per cluster</template></span>
          <small :title="`Spawn ${pct(s.spawn)}: chance this group of rocks spawns here · Share ${pct(s.occ)}: this rock type within the group`">Spawn {{ pct(s.spawn) }} · share {{ pct(s.occ) }} → {{ pct(odds(s)) }}</small>
        </div>
        <ul class="bands">
          <li v-for="b in s.bands" :key="b[0]">
            <span class="q">Q {{ b[0] }}–{{ b[1] }}</span>
            <span class="p">{{ b[2] === b[3] ? pct(b[2]) : `${pct(b[2])}–${pct(b[3])}` }}</span>
          </li>
        </ul>
        <button type="button" class="add" :class="{ on: routed(s) }" :title="routed(s) ? 'On your route · click to remove it' : `Add ${s.place} to your route as a mining stop`" @click="toggleRoute(s)">
          {{ routed(s) ? '✓ Route' : '+ Route' }}
        </button>
      </li>
    </ol>
    <button v-if="list.length > limit" type="button" class="more" @click="more = !more">{{ more ? 'Fewer' : `All ${list.length} locations` }}</button>
    <p v-if="f.minQuality && list.length" class="note">Quality bands that can reach {{ f.minQuality }}. The odds of reaching it inside a band aren't published, so they aren't estimated.</p>
  </div>
</template>

<style scoped lang="scss">
@use '@/styles/mixins' as *;

.hs {
  display: grid;
  gap: 6px;
}

.ctl {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;

  select {
    height: 24px;
    padding: 0 6px;
    border: 1px solid var(--line);
    background: var(--bg);
    color: var(--cyan);
    font: 600 11px var(--font-ui);
    cursor: pointer;
    outline: none;

    &:focus-visible {
      outline: 2px solid var(--amber);
    }
  }
}

.obtain {
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-left: 2px solid var(--amber);
  background: rgb(0 0 0 / 20%);

  b {
    color: var(--amber);
    font: 600 10px var(--font-ui);
    letter-spacing: 0.1em;
    text-transform: uppercase;
  }

  p {
    margin: 4px 0;
    color: var(--text);
    font: 500 12px/1.45 var(--font-ui);
  }

  small {
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }
}

.none,
.note {
  margin: 0;
  color: var(--muted);
  font: 500 11px var(--font-ui);
}

.spots {
  display: grid;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: grid;
    grid-template-columns: minmax(120px, 1fr) minmax(150px, 1.3fr) auto auto;
    align-items: center;
    gap: 4px 12px;
    padding: 5px 10px;
    border: 1px solid var(--line);
    border-left: 2px solid var(--cyan-dim);
    background: rgb(0 0 0 / 20%);

    // le matériau n'est qu'un appoint dans une autre roche
    &.side {
      border-left-color: var(--line);
    }

    // sur la route
    &.routed {
      border-color: color-mix(in srgb, var(--cyan) 55%, var(--line));
      border-left: 3px solid var(--cyan);
      background: color-mix(in srgb, var(--cyan) 10%, var(--bg));
    }
  }

  b {
    display: block;
    overflow: hidden;
    color: var(--text);
    font: 600 12px var(--font-ui);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  em {
    color: var(--muted);
    font-style: normal;
  }

  small {
    display: block;
    color: var(--muted);
    font: 500 10px var(--font-ui);
  }

  .rock span {
    color: var(--text);
    font: 500 11px var(--font-ui);
  }

  .side .rock span {
    color: var(--muted);
  }
}

.bands {
  display: grid;
  gap: 1px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    @include numeric;
    display: flex;
    justify-content: space-between;
    gap: 10px;
    font-size: 11px;
  }

  .q {
    color: var(--amber);
  }

  .p {
    color: var(--text);
    font-weight: 600;
  }
}

.add {
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--line);
  background: none;
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  &:hover,
  &.on {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }
}

.more {
  justify-self: start;
  padding: 0;
  border: 0;
  background: none;
  color: var(--cyan);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    text-decoration: underline;
  }
}

@container (width < 600px) {
  .spots > li {
    grid-template-columns: 1fr auto auto;

    .rock {
      grid-column: 1 / -1;
      grid-row: 2;
    }
  }
}
</style>
