<script setup lang="ts">
// Écrans affichés quand le personnage est à pied. Pictos et jauges inspirés de l'écran Santé / Environnement du jeu.
import { computed, ref, watchEffect } from 'vue'
import { ACT, bool, has, num, str } from '@/telemetry'
import MfdPanel from '@/components/MfdPanel.vue'
import Sparkline from '@/components/Sparkline.vue'
import VitalRings from '@/components/VitalRings.vue'
import HudTile from '@/components/HudTile.vue'
import HudIcon from '@/components/HudIcon.vue'
import ArcMeter from '@/components/ArcMeter.vue'
import SpectrumDial from '@/components/SpectrumDial.vue'
import BodyInjuries from '@/components/BodyInjuries.vue'
import ContractPanel from '@/components/ContractPanel.vue'

const fr = new Intl.NumberFormat('en-US')
const V = `${ACT}vitals.`
const E = `${ACT}environment.`
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))

// ---- Santé ----
const bodyTemp = computed(() => num(V + 'body_temperature.current'))
const heart = computed(() => num(V + 'heart_rate'))
const o2 = computed(() => num(V + 'oxygen.current') / (num(V + 'oxygen.max', 1) || 1))
// intoxication_level : absent quand il vaut 0 (le jeu n'envoie pas les zéros). Échelle supposée 0 → 100.
const intox = computed(() => clamp01(num(V + 'intoxication_level') / 100))
// Prévu par le schéma (int32) mais jamais envoyé en LIVE 4.10, même drogué en jeu (capture brute du 2026-11-23) ;
// toujours dans le schéma 5.0, pas encore vu (rien consommé pendant les captures du 2026-12-19).
// Tuile grisée « coming soon » tant que le champ n'a jamais été reçu ; dès qu'il arrive, elle s'active seule, et
// le reste (mémorisé dans le navigateur) : retombé à 0, le jeu ne l'envoie plus, mais la tuile affiche 0 %.
const intoxPct = computed(() => Math.round(intox.value * 100))
const SEEN_KEY = 'scc.intoxSeen'
const intoxSeen = ref(localStorage.getItem(SEEN_KEY) === '1')
watchEffect(() => {
  if (!intoxSeen.value && has(V + 'intoxication_level')) {
    intoxSeen.value = true
    localStorage.setItem(SEEN_KEY, '1')
    console.info('[SC Companion] intoxication_level received:', num(V + 'intoxication_level')) // échelle à confirmer
  }
})

// ---- Environnement ----
const gravity = computed(() => num(V + 'gravity'))
const breathable = computed(() => bool(E + 'breathable_atmosphere'))
const hPa = computed(() => num(V + 'pressure') * 1013.25) // le jeu envoie des atmosphères, son HUD affiche des hPa
const extTemp = computed(() => num(E + 'external_temperature'))
const radiation = computed(() => num(E + 'ambient_radiation_rate'))

type Tone = 'ok' | 'good' | 'warn' | 'crit' | 'cold' | 'freeze'
// Température extérieure : orange au-delà de 100 °C, rouge au-delà de 150 °C ;
// bleu clair sous -75 °C, bleu soutenu sous -120 °C (chaud = rouge, froid = bleu, comme le corps)
const extTone = computed<Tone>(() => {
  const t = extTemp.value
  if (t > 150) return 'crit'
  if (t > 100) return 'warn'
  if (t < -120) return 'freeze'
  if (t < -75) return 'cold'
  return 'ok'
})
// Température du corps : mêmes seuils que les alertes (alerts.ts). Chaud = orange/rouge, froid = bleu clair/bleu soutenu.
const bodyTone = computed<Tone>(() => {
  const t = bodyTemp.value
  if (t > 40) return 'crit'
  if (t > 39) return 'warn'
  if (t < 34) return 'freeze'
  if (t < 35) return 'cold'
  return 'ok'
})

const LOCO: Record<string, string> = { ON_FOOT: 'On foot', SEATED: 'Seated' }
const loco = computed(() => LOCO[str(`${ACT}state.locomotion`).replace('ACTOR_LOCOMOTION_STATE_', '')] ?? '—')
</script>

<template>
  <section class="screens foot">
    <MfdPanel class="wide" title="Health" source="actor.vitals" tab="HEALTH">
      <VitalRings />
      <div class="tiles">
        <HudTile :value="`${bodyTemp.toFixed(1)} °C`" label="Body temp" :tone="bodyTone">
          <HudIcon name="body-temp" />
          <template #spark><Sparkline :value="bodyTemp" :min="33" :max="42" color="var(--amber)" /></template>
        </HudTile>
        <HudTile :value="`${Math.round(heart)} bpm`" label="Heart rate" :tone="heart > 150 ? 'warn' : 'ok'">
          <HudIcon name="heart" />
          <template #spark><Sparkline :value="heart" :min="40" :max="180" /></template>
        </HudTile>
        <HudTile :value="`${Math.round(o2 * 100)} %`" label="Oxygen" :tone="o2 < 0.3 ? 'crit' : 'ok'">
          <ArcMeter :value="o2" color="#3b82f6"><span class="o2">O<sub>2</sub></span></ArcMeter>
          <template #spark><Sparkline :value="o2" :min="0" :max="1" color="#3b82f6" /></template>
        </HudTile>
        <HudTile
          :value="intoxSeen ? `${intoxPct} %` : '— %'"
          label="Drugs"
          :tone="intox > 0.6 ? 'crit' : intox > 0.3 ? 'warn' : 'ok'"
          :soon="!intoxSeen"
        >
          <ArcMeter :value="intox" color="#f97316"><HudIcon name="pills" /></ArcMeter>
          <template #spark><Sparkline :value="intox" :min="0" :max="1" color="#f97316" /></template>
        </HudTile>
      </div>
    </MfdPanel>

    <!-- blessures : lues dans le Game.log par le service (pas dans la télémétrie) -->
    <MfdPanel title="Injuries" source="Game.log" tab="MEDICAL">
      <BodyInjuries />
    </MfdPanel>

    <MfdPanel class="wide" title="Environment" source="actor.environment" tab="ENVIRONMENT">
      <div class="tiles">
        <HudTile :value="`${gravity.toFixed(2)} G`" label="Gravity">
          <HudIcon name="gravity" />
        </HudTile>
        <HudTile :value="breathable ? 'Safe' : 'Toxic'" label="Atmosphere" :tone="breathable ? 'good' : 'crit'">
          <HudIcon name="lungs" />
        </HudTile>
        <HudTile :value="`${Math.round(hPa)} hPa`" label="Pressure">
          <SpectrumDial :value="hPa / 2026"><HudIcon name="pressure" /></SpectrumDial>
        </HudTile>
        <HudTile :value="`${Math.round(extTemp)} °C`" label="Temperature" :tone="extTone">
          <!-- échelle du cadran : -150 °C (bas, bleu) → +200 °C (haut, rouge) -->
          <SpectrumDial :value="(extTemp + 150) / 350"><HudIcon name="ext-temp" /></SpectrumDial>
        </HudTile>
        <HudTile :value="`${radiation.toFixed(radiation < 10 ? 1 : 0)} R/s`" label="Radiation" :tone="radiation > 0 ? 'warn' : 'ok'">
          <SpectrumDial :value="radiation / 5"><HudIcon name="radiation" /></SpectrumDial>
        </HudTile>
      </div>
    </MfdPanel>

    <MfdPanel title="Wallet" source="actor.state.uec_balance" tab="ACCOUNT">
      <div class="stack">
        <span class="lbl">Balance</span>
        <span><span class="num big">{{ fr.format(Number(str(ACT + 'state.uec_balance', '0'))) }}</span><span class="unit">aUEC</span></span>
      </div>
      <div class="row"><span class="lbl">Movement</span><span class="state">{{ loco }}</span></div>
    </MfdPanel>

    <!-- contrat suivi dans le mobiGlas (5.0+) -->
    <MfdPanel class="wide" title="Contract" source="actor.state.tracked_contract" tab="CONTRACT">
      <ContractPanel />
    </MfdPanel>
  </section>
</template>

<style scoped lang="scss">
// Placement « dense » : sur 2 colonnes, Wallet remonte dans le trou à côté d'Injuries
// (Health et Environment prennent toute la largeur). Sur 3 colonnes, rien ne change.
.foot {
  grid-auto-flow: dense;
}

.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(68px, 1fr));
  gap: 8px;
}

.o2 {
  font: 700 15px var(--font-num);

  sub {
    font-size: 9px;
  }
}

// Téléphone : 5 tuiles Environnement sur une ligne, tuiles plus serrées
@include phone {
  .tiles {
    grid-template-columns: repeat(auto-fit, minmax(56px, 1fr));
    gap: 5px;
  }
}
</style>
