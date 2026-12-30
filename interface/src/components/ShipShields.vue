<script setup lang="ts">
// Moniteur de boucliers façon MFD du jeu : le vaisseau piloté vu de dessus (nez en haut), entouré de ses faces.
//
// Vaisseau : vehicle.state.class_name (ex. ANVL_Arrow) → GET /ships/top/<class_name> (service/src/shiptop.ts :
// vue de dessus FleetYards, téléchargée au 1er usage puis en cache). Rendu gris nez à gauche, recoloré en holo
// par un filtre SVG à la couleur du thème (luminance → opacité) et tourné de 90°. Sans image (vaisseau inconnu,
// hors ligne, mode démo hébergé) : silhouette générique.
// Couleur du vaisseau selon la coque (vehicle.state.health) : thème intact, ambre à mi-coque, rouge près de 0.
// Le vaisseau est dans sa propre couche (will-change) : peint une fois, les faces animées au-dessus ne le
// repeignent pas.
//
// Boucliers : vehicle.state.shields.faces[] (0 → 1), toujours dessinés en 4 zones comme le MFD du jeu.
// 1 face (bulle) : les 4 zones à la même valeur ; 2 (avant, arrière) ou 4 (avant, arrière,
// gauche, droite : ordre du commentaire du proto du SDK CIG, relevé par sc-telemetry-deck ; à confirmer en vol).
// Une face absente n'existe pas sur ce vaisseau. Le jeu ne dit pas si le bouclier recharge : déduit de la variation
// (baisse = impact, flash ; hausse = régénération, pulsation). Générateurs coupés (power.shield_generators faux,
// vaisseau allumé) : faces grisées « OFF ». Arrow : une seule face (bulle) dans la télémétrie, bien que le MFD du
// jeu dessine 4 panneaux (capture combat du 2026-12-19 : -3,3 % par coup, remontée par pas de ~0,8 %).
//
// Voyage quantique (vehicle.state.quantum_travel), comme le HUD du jeu : calibration en arc à gauche, préparation
// (spool) en arc à droite, remplis de bas en haut ; seulement en NAV et en mode quantum (pas Flight ni Scan), drive prêt ou en alignement, fondu sinon.
import { computed, ref, watch } from 'vue'
import { shieldHitPossible } from '@/hit'
import { VEH, annunciator, bool, has, num, operatorMode, str } from '@/telemetry'

type Face = { name: string; d: string; lx: number; ly: number }
// viewBox 240 × 240, vaisseau au centre (140 de long, 100 de large au plus)
const LAYOUTS: Record<number, Face[]> = {
  2: [
    { name: 'Front', d: 'M50 46 Q120 14 190 46', lx: 120, ly: 16 },
    { name: 'Back', d: 'M50 194 Q120 226 190 194', lx: 120, ly: 236 },
  ],
  4: [
    { name: 'Front', d: 'M66 38 Q120 22 174 38', lx: 120, ly: 18 },
    { name: 'Back', d: 'M66 202 Q120 218 174 202', lx: 120, ly: 234 },
    { name: 'Left', d: 'M46 62 Q32 120 46 178', lx: 18, ly: 124 },
    { name: 'Right', d: 'M194 62 Q208 120 194 178', lx: 222, ly: 124 },
  ],
}

// Mode NAV. Même règle que l'écran Flight : master_mode s'il est envoyé, sinon le voyant du drive quantique (allumé en NAV).
const nav = computed(() => {
  const m = str(VEH + 'master_mode.mode')
  return m ? m.endsWith('NAVIGATION') : annunciator('qdrv') !== 'off'
})

const Q = VEH + 'quantum_travel.'
const qState = computed(() => str(Q + 'state').replace('QUANTUM_TRAVEL_STATE_', ''))
// seulement en NAV, poste en mode quantum : en Flight ou en Scan, ces arcs ne servent à rien
const qOn = computed(() => nav.value && operatorMode() === 'quantum' && (qState.value === 'IDLE' || qState.value === 'ALIGNING'))
// zéro non envoyé : absent = 0
const qArcs = computed(() =>
  [
    { name: 'Cal', v: num(Q + 'calibration_ratio'), d: 'M-8 196 Q-28 120 -8 44', lx: -18, cls: 'cal' },
    { name: 'Spool', v: num(Q + 'spool_ratio'), d: 'M248 196 Q268 120 248 44', lx: 258, cls: 'spool' },
  ].map((a) => ({ ...a, dash: `${(Math.min(1, a.v) * 100).toFixed(1)} 100`, full: a.v >= 0.999 })),
)

const cls = computed(() => str(VEH + 'class_name'))
const imgFailed = ref(false)
watch(cls, () => (imgFailed.value = false))
const src = computed(() => (cls.value ? `${import.meta.env.BASE_URL}ships/top/${encodeURIComponent(cls.value)}` : ''))

const values = computed(() => {
  const v: number[] = []
  for (let i = 0; i < 4 && has(`${VEH}shields.faces.${i}`); i++) v.push(num(`${VEH}shields.faces.${i}`))
  return v
})
// bulle (1 face) : les 4 zones du MFD du jeu, toutes à la même valeur
const single = computed(() => values.value.length === 1)
const layout = computed(() => LAYOUTS[values.value.length === 2 ? 2 : 4]!)
const genOff = computed(() => bool(VEH + 'power.powerplants') && !bool(VEH + 'power.shield_generators'))

// ---- Impacts et régénération, déduits de la variation de chaque face ----
const hit = ref<number[]>([]) // numéro de flash par face (change à chaque impact : relance l'animation)
const regen = ref<boolean[]>([])
const regenTimers: ReturnType<typeof setTimeout>[] = []
watch(values, (now, old) => {
  now.forEach((v, i) => {
    const before = old?.[i]
    if (before === undefined) return
    if (v < before - 0.004) {
      // en NAV et juste après le retour en SCM, le bouclier se vide de lui-même : baisse sans flash
      if (shieldHitPossible()) hit.value[i] = (hit.value[i] ?? 0) + 1
      regen.value[i] = false
    } else if (v > before + 0.001 && v < 1) {
      regen.value[i] = true
      clearTimeout(regenTimers[i])
      regenTimers[i] = setTimeout(() => (regen.value[i] = false), 1500) // plus de hausse depuis 1,5 s
    }
    if (v >= 1) regen.value[i] = false
  })
})

// Coque touchée (vehicle.state.health en baisse, bouclier tombé : les coups passent sur la coque) : le vaisseau
// clignote. Deux classes à tour de rôle pour relancer l'animation ; opacité seule, sur la couche du vaisseau.
const hullHits = ref(0)
watch(
  () => (has(VEH + 'health') ? num(VEH + 'health') : null),
  (now, old) => {
    if (now !== null && old != null && now < old - 0.002) hullHits.value++
  },
)

// Teinte du vaisseau selon la coque (vehicle.state.health, un seul chiffre pour tout le vaisseau : la télémétrie
// ne dit pas quelle partie est touchée, donc tout le vaisseau change de couleur). Couleur du thème à 100 %, ambre
// à 50 %, rouge à 0. Pas de 2 % : la couche du vaisseau n'est repeinte qu'à un vrai changement, pas à chaque trame.
const hullTint = computed(() => {
  const h = has(VEH + 'health') ? Math.min(1, Math.max(0, num(VEH + 'health'))) : 1
  const dmg = Math.round((1 - h) * 50) / 50
  return { '--hull-a': `${Math.min(100, dmg * 200)}%`, '--hull-r': `${Math.max(0, dmg * 200 - 100)}%` }
})

const tone = (v: number) => (genOff.value ? 'off' : v <= 0.001 ? 'down' : v < 0.25 ? 'crit' : v < 0.5 ? 'warn' : 'ok')
const faces = computed(() =>
  layout.value.map((f, i) => {
    const idx = single.value ? 0 : i // face de la télémétrie (impacts et régénération suivis par face)
    const v = values.value[idx] ?? 0
    const pct = v * 100
    // chaque zone se vide vers son centre ; bulle : un seul chiffre (sous la zone arrière)
    return { ...f, idx, v, tone: tone(v), dash: `${pct.toFixed(1)} 100`, off: (-(100 - pct) / 2).toFixed(1), label: !single.value || f.name === 'Back' }
  }),
)
</script>

<template>
  <div class="ship-shields">
    <!-- vaisseau : couche à part, peinte une fois -->
    <svg class="ship" :class="hullHits ? (hullHits % 2 ? 'hull-a' : 'hull-b') : ''" :style="hullTint" viewBox="-36 0 312 240" aria-hidden="true">
      <defs>
        <!-- holo : luminance du rendu gris → opacité, à la couleur du thème -->
        <filter id="ss-holo" color-interpolation-filters="sRGB">
          <feColorMatrix in="SourceGraphic" type="luminanceToAlpha" result="lum" />
          <feComposite in="lum" in2="SourceAlpha" operator="in" result="mask" />
          <feFlood class="flood" />
          <feComposite in2="mask" operator="in" />
        </filter>
      </defs>
      <image
        v-if="src && !imgFailed"
        :href="src"
        x="50"
        y="70"
        width="140"
        height="100"
        preserveAspectRatio="xMidYMid meet"
        transform="rotate(90 120 120)"
        filter="url(#ss-holo)"
        @error="imgFailed = true"
      />
      <!-- silhouette générique -->
      <path v-else class="generic" d="M120 56 L146 140 L176 182 L132 170 L120 186 L108 170 L64 182 L94 140 Z" />
    </svg>

    <!-- faces : piste, niveau rempli depuis le milieu, flash d'impact -->
    <svg class="faces" viewBox="-36 0 312 240" role="img" :aria-label="faces.map((f) => `${f.name} ${Math.round(f.v * 100)}%`).join(', ')">
      <g v-for="f in faces" :key="f.name" :class="['face', f.tone, { regen: regen[f.idx] }]">
        <path class="track" :d="f.d" pathLength="100" />
        <path class="level" :d="f.d" pathLength="100" :stroke-dasharray="f.dash" :stroke-dashoffset="f.off" />
        <path v-if="hit[f.idx]" :key="hit[f.idx]" class="flash" :d="f.d" pathLength="100" />
        <text v-if="f.label" :x="f.lx" :y="f.ly">{{ f.tone === 'off' ? 'OFF' : Math.round(f.v * 100) }}</text>
      </g>
      <!-- quantique : calibration à gauche, spool à droite, remplis de bas en haut -->
      <g class="quantum" :class="{ on: qOn }">
        <g v-for="a in qArcs" :key="a.name" :class="[a.cls, { full: a.full }]">
          <path class="qtrack" :d="a.d" pathLength="100" />
          <path class="qlevel" :d="a.d" pathLength="100" :stroke-dasharray="a.dash" />
          <text :x="a.lx" y="212">{{ a.name }}</text>
          <text class="qnum" :x="a.lx" y="224">{{ Math.round(a.v * 100) }}</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped lang="scss">
.ship-shields {
  position: relative;
  width: min(100%, 312px);
  aspect-ratio: 312 / 240;
  margin-inline: auto;
}

svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
}

.ship {
  will-change: transform; // couche à part : les faces animées ne repeignent pas le vaisseau
  // couleur selon la coque (hullTint) : thème → ambre → rouge
  --hull-c: color-mix(in srgb, var(--red) var(--hull-r, 0%), color-mix(in srgb, var(--amber) var(--hull-a, 0%), var(--cyan)));

  &.hull-a {
    animation: hull-a 0.5s ease-out;
  }
  &.hull-b {
    animation: hull-b 0.5s ease-out;
  }

  .flood {
    flood-color: var(--hull-c);
    flood-opacity: 0.95;
  }

  .generic {
    fill: color-mix(in srgb, var(--hull-c) 14%, transparent);
    stroke: color-mix(in srgb, var(--hull-c) 60%, transparent);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }
}

.face {
  --c: var(--cyan);

  &.warn {
    --c: var(--amber);
  }
  &.crit,
  &.down {
    --c: var(--red);
  }
  &.off {
    --c: var(--muted);
  }

  path {
    fill: none;
    stroke-linecap: butt;
  }

  .track {
    stroke: color-mix(in srgb, var(--c) 18%, transparent);
    stroke-width: 11;
  }

  &.down .track {
    stroke-dasharray: 3 3;
    stroke: color-mix(in srgb, var(--red) 55%, transparent);
    stroke-width: 4;
  }

  .level {
    stroke: var(--c);
    stroke-width: 11;
    opacity: 0.8;
    transition: stroke-dasharray 0.35s ease-out, stroke-dashoffset 0.35s ease-out;
  }

  &.off .level {
    opacity: 0.35;
  }

  // régénération : pulsation douce tant que la face remonte
  &.regen .level {
    animation: regen 1.1s ease-in-out infinite;
  }

  // impact : éclair rouge qui s'éteint (l'interface reste bleue, le rouge ressort)
  .flash {
    stroke: var(--red);
    stroke-width: 15;
    opacity: 0;
    animation: flash 0.45s ease-out;
  }

  text {
    fill: var(--c);
    font: 600 12px var(--font-num);
    text-anchor: middle;
    dominant-baseline: middle;
  }
}

// arcs quantiques : fins comme dans le HUD du jeu, invisibles hors mode quantique
.quantum {
  opacity: 0;
  transition: opacity 0.3s;

  &.on {
    opacity: 1;
  }

  .cal {
    --q: var(--cyan);
  }
  .spool {
    --q: var(--amber);
  }

  path {
    fill: none;
    stroke-width: 3;
  }

  .qtrack {
    stroke: color-mix(in srgb, var(--q) 22%, transparent);
  }

  .qlevel {
    stroke: var(--q);
    opacity: 0.75;
    transition: stroke-dasharray 0.25s linear;
  }

  .full .qlevel {
    opacity: 1;
    stroke-width: 4;
  }

  text {
    fill: var(--q);
    font: 600 9px var(--font-num);
    letter-spacing: 0.08em;
    text-anchor: middle;
    text-transform: uppercase;
  }

  .qnum {
    font-size: 11px;
  }
}

@keyframes hull-a {
  30% {
    opacity: 0.25;
  }
}
@keyframes hull-b {
  30% {
    opacity: 0.25;
  }
}

@keyframes regen {
  50% {
    opacity: 0.45;
  }
}

@keyframes flash {
  from {
    opacity: 0.9;
  }
  to {
    opacity: 0;
  }
}
</style>
