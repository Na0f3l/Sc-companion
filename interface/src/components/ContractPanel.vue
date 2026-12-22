<script setup lang="ts">
// Contrat suivi dans le mobiGlas (actor.state.tracked_contract, Star Citizen 5.0+) : titre, donneur, objectif en
// cours, progression et temps restant. Le jeu n'envoie les détails qu'une fois par révision : le service les garde
// (service/src/frame.ts). Constaté en capture le 2026-12-19 : ends_at_unix_ms absent pour une mission sans limite.
import { computed } from 'vue'
import { ACT, has, num, str } from '@/telemetry'
import { tick } from '@/clock'
import SegBar from './SegBar.vue'

const D = `${ACT}state.tracked_contract.details.`
const title = computed(() => str(D + 'title'))
const giver = computed(() => str(D + 'giver_name'))
const objective = computed(() => str(D + 'current_objective.text'))
const done = computed(() => num(D + 'objectives_completed'))
const total = computed(() => num(D + 'objectives_total'))
// longs envoyés en texte par le service (int64) ; 0 / absent = pas de limite de temps
const endsAt = computed(() => Number(str(D + 'ends_at_unix_ms', '0')) || 0)
const left = computed(() => (endsAt.value ? Math.max(0, endsAt.value - tick.value) / 1000 : null))
function fmtLeft(s: number): string {
  const t = Math.floor(s)
  const h = Math.floor(t / 3600)
  const m = Math.floor((t % 3600) / 60)
  const sec = String(t % 60).padStart(2, '0')
  return h ? `${h}h ${String(m).padStart(2, '0')}m` : `${m}:${sec}`
}
</script>

<template>
  <div v-if="has(D + 'title')" class="contract">
    <p class="title">{{ title }}</p>
    <p v-if="giver" class="giver">{{ giver }}</p>
    <div v-if="objective" class="obj">
      <span class="lbl">Objective</span>
      <span>{{ objective }}</span>
    </div>
    <div v-if="total" class="prog">
      <SegBar :value="done / total" :segments="Math.min(20, Math.max(total, 1) * 4)" alert="none" />
      <span class="num">{{ done }} / {{ total }}</span>
    </div>
    <div v-if="left !== null" class="row">
      <span class="lbl">Time left</span>
      <span class="num" :class="{ hot: left < 300 }">{{ fmtLeft(left) }}</span>
    </div>
  </div>
  <p v-else-if="has(`${ACT}state.tracked_contract.revision`)" class="none">Contract tracked · details arrive with its next update</p>
  <p v-else class="none">No contract tracked. Track one in your mobiGlas to see it here.</p>
</template>

<style scoped lang="scss">
.contract {
  display: grid;
  gap: 8px;
}

p {
  margin: 0;
}

.title {
  color: var(--cyan);
  font-size: 15px;
  font-weight: 600;
  line-height: 1.3;
}

.giver {
  color: var(--muted);
  font-size: 12px;
}

.obj {
  display: grid;
  gap: 3px;
  font-size: 13px;
  line-height: 1.4;
}

.prog {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 10px;

  .num {
    font-size: 13px;
  }
}

.hot {
  color: var(--amber);
}

.none {
  color: var(--muted);
  font-size: 13px;
  line-height: 1.4;
}
</style>
