<script setup lang="ts">
// Coque et boucliers (Star Citizen 5.0+) : vehicle.state.health (0 → 1, optionnel), vehicle.state.shields.level
// (0 → 1) et shields.faces[] (0 → 1 par face : avant, arrière, gauche, droite d'après sc-telemetry-deck ;
// une face absente n'existe pas sur ce vaisseau, ce n'est pas un 0). Constaté en capture le 2026-12-19
// (Vulture : une seule face). Dessin du vaisseau et des faces : ShipShields.vue. Un champ à 0 n'est pas envoyé : bouclier présent sans level = bouclier à 0.
import { computed } from 'vue'
import { FLI, VEH, has, num } from '@/telemetry'
import SegBar from './SegBar.vue'
import ShipShields from './ShipShields.vue'

const hull = computed(() => (has(VEH + 'health') ? num(VEH + 'health') : null))
const shieldsOn = computed(() => has(VEH + 'shields.level') || has(VEH + 'shields.faces.0'))
const level = computed(() => num(VEH + 'shields.level'))
const pct = (v: number) => `${Math.round(v * 100)} %`
// carburants : arrondi vers le bas (99,6 % n'est pas plein) ; Q-Fuel prévu dans le schéma mais pas toujours envoyé
const fuel = (k: string) => (has(FLI + k) ? Math.floor(Math.min(1, Math.max(0, num(FLI + k))) * 100 + 1e-6) : null)
const fuels = computed(() => [
  { lbl: 'H-Fuel', v: fuel('hydrogen_fuel') },
  { lbl: 'Q-Fuel', v: fuel('quantum_fuel') },
])
</script>

<template>
  <div class="hull">
    <!-- vaisseau vu de dessus et ses faces de bouclier (ShipShields.vue) -->
    <ShipShields v-if="shieldsOn" />
    <div class="line">
      <span class="lbl">Hull</span>
      <SegBar :value="hull ?? 0" :segments="20" />
      <span class="num">{{ hull === null ? '—' : pct(hull) }}</span>
    </div>
    <div class="line">
      <span class="lbl">Shields</span>
      <SegBar :value="shieldsOn ? level : 0" :segments="20" />
      <span class="num">{{ shieldsOn ? pct(level) : '—' }}</span>
    </div>
    <!-- carburants en texte seul ; rouge sous 15 % -->
    <div class="fuels">
      <span v-for="f in fuels" :key="f.lbl" :class="{ low: f.v !== null && f.v < 15, off: f.v === null }">
        <span class="lbl">{{ f.lbl }}</span> <b>{{ f.v === null ? '—' : `${f.v} %` }}</b>
      </span>
    </div>
  </div>
</template>

<style scoped lang="scss">
.hull {
  display: grid;
  gap: 10px;
}

.fuels {
  display: flex;
  gap: 24px;

  b {
    @include numeric;
    margin-left: 6px;
    color: var(--text);
    font-size: 13px;
    font-weight: 500;
  }

  .low b {
    color: var(--red);
  }

  .off {
    opacity: 0.5;
  }
}

.line {
  display: grid;
  grid-template-columns: 64px 1fr 44px;
  align-items: center;
  gap: 10px;

  .num {
    text-align: right;
    font-size: 13px;
  }
}

</style>
