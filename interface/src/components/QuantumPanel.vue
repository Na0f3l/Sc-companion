<script setup lang="ts">
// Voyage quantique (vehicle.state.quantum_travel, Star Citizen 5.0+) : état du drive, puis pendant le saut ETA,
// distance restante et progression. Préparation (spool) et calibration : arcs du moniteur de boucliers (ShipShields).
// Constaté en capture (2026-12-19) : états OFF → IDLE (mode quantique) → ALIGNING → TRAVELING → IDLE / COOLDOWN ;
// spool et calibration de 0 à 1 ; eta_seconds et remaining_distance_m seulement pendant le saut.
// destination prévue par le schéma mais jamais envoyée : affichée dès qu'elle arrive.
import { computed, ref, watch } from 'vue'
import { VEH, has, num, str } from '@/telemetry'
import SegBar from './SegBar.vue'

const Q = `${VEH}quantum_travel.`
const STATE: Record<string, string> = {
  OFF: 'Drive off',
  IDLE: 'Ready',
  ALIGNING: 'Aligning',
  TRAVELING: 'In jump',
  COOLDOWN: 'Cooldown',
}
const raw = computed(() => str(Q + 'state').replace('QUANTUM_TRAVEL_STATE_', ''))
const state = computed(() => STATE[raw.value] ?? (raw.value ? raw.value.toLowerCase() : '—'))
const jumping = computed(() => raw.value === 'TRAVELING')
const eta = computed(() => num(Q + 'eta_seconds'))
const dist = computed(() => num(Q + 'remaining_distance_m'))
const dest = computed(() => str(Q + 'destination.display_name'))

// progression du saut : distance du début du saut (la plus grande vue depuis qu'il a commencé) → 0
const start = ref(0)
watch(jumping, (j) => j && (start.value = 0))
watch(dist, (d) => jumping.value && d > start.value && (start.value = d))
const progress = computed(() => (jumping.value && start.value > 0 ? 1 - dist.value / start.value : 0))

const fr = new Intl.NumberFormat('en-US')
function fmtDist(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`
  if (m < 100_000) return `${(m / 1000).toFixed(1)} km`
  return `${fr.format(Math.round(m / 1000))} km`
}
function fmtTime(s: number): string {
  const t = Math.max(0, Math.ceil(s))
  return t < 60 ? `${t} s` : `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`
}
</script>

<template>
  <div v-if="has(Q + 'state')" class="qt" :class="`is-${raw.toLowerCase()}`">
    <div class="head">
      <span class="badge">{{ state }}</span>
      <span v-if="dest" class="dest">→ {{ dest }}</span>
    </div>

    <template v-if="jumping">
      <div class="qbig">
        <div class="stack">
          <span class="lbl">ETA</span>
          <span class="num xl">{{ fmtTime(eta) }}</span>
        </div>
        <div class="stack">
          <span class="lbl">Remaining</span>
          <span class="num xl">{{ fmtDist(dist) }}</span>
        </div>
      </div>
      <div class="qbar">
        <span class="lbl">Jump</span>
        <SegBar :value="progress" :segments="20" alert="none" />
        <span class="num">{{ Math.round(progress * 100) }} %</span>
      </div>
    </template>
  </div>
  <p v-else class="none">No quantum drive data for this vehicle</p>
</template>

<style scoped lang="scss">
.qt {
  display: grid;
  gap: 10px;
}

.head {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 10px;
}

.badge {
  @include numeric;
  padding: 2px 10px;
  border: 1px solid var(--cyan-dim);
  color: var(--cyan);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.is-aligning .badge {
  border-color: var(--amber);
  color: var(--amber);
}

.is-traveling .badge {
  border-color: var(--cyan);
  background: color-mix(in srgb, var(--cyan) 14%, transparent);
  animation: pulse 1.6s ease-in-out infinite;
}

.is-cooldown .badge,
.is-off .badge {
  border-color: var(--line);
  color: var(--muted);
}

@keyframes pulse {
  50% {
    background: color-mix(in srgb, var(--cyan) 4%, transparent);
  }
}

.dest {
  color: var(--text);
  font-weight: 600;
}

.qbig {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 28px;
}

.xl {
  font-size: 26px;
  font-weight: 600;
}

.qbar {
  display: grid;
  grid-template-columns: 82px 1fr 44px;
  align-items: center;
  gap: 10px;

  .num {
    text-align: right;
    font-size: 13px;
  }
}

.none {
  margin: 0;
  color: var(--muted);
  font-size: 13px;
}

@media (prefers-reduced-motion: reduce) {
  .is-traveling .badge {
    animation: none;
  }
}
</style>
