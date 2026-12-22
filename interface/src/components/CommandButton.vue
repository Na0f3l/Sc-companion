<script setup lang="ts">
// Bouton du panneau Command. Simple appui, ou appui maintenu avec jauge (guard) : relâcher, sortir du
// bouton ou glisser le doigt (swipe entre les pages, défilement) annule.
// Jaune = allumé (stateOf : état du jeu, ou dernier état commandé pour ce que le jeu n'envoie pas ; dans ce cas, un
// appui long corrige le voyant sans rien envoyer au jeu).
import { computed, onBeforeUnmount, ref } from 'vue'
import { type Cmd, correct, fx, run, stateOf } from '@/commands'
import CmdIcon from './CmdIcon.vue'

const props = defineProps<{ cmd: Cmd; off: boolean; shape?: 'fill' | 'mini' | 'seg' }>()
const HOLD_MS = { caution: 700, danger: 1500 }
const state = computed(() => stateOf(props.cmd))
const guard = computed(() => props.cmd.guard ?? (props.cmd.guardOn && state.value === 'on' ? 'caution' : undefined))
const holdMs = computed(() => (guard.value ? HOLD_MS[guard.value] : 0))

const info = computed(() => props.cmd.info?.() ?? '')

const holding = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined
let skipClick = false // le clic qui suit un appui long ne doit rien envoyer

const SLIDE_PX = 12 // au-delà, le doigt glisse : ce n'est plus un appui
let from: { x: number; y: number } | null = null

function down(e: Event): void {
  if (holding.value) return
  from = e instanceof PointerEvent ? { x: e.clientX, y: e.clientY } : null
  clearTimeout(timer)
  skipClick = false
  if (holdMs.value) {
    holding.value = true
    skipClick = true // même si le bouton cesse d'être protégé avant le relâchement
    timer = setTimeout(() => {
      cancel()
      navigator.vibrate?.(60)
      run(props.cmd, true)
    }, holdMs.value)
  } else if (props.cmd.longHold) {
    timer = setTimeout(() => {
      skipClick = true
      navigator.vibrate?.(30)
      run(props.cmd, false, props.cmd.longHold)
    }, 400)
  } else if (props.cmd.tracked) {
    timer = setTimeout(() => {
      skipClick = true
      navigator.vibrate?.(60)
      correct(props.cmd)
    }, 700)
  }
}
function move(e: PointerEvent): void {
  if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) < SLIDE_PX) return
  from = null
  skipClick = true
  cancel()
}
function cancel(): void {
  clearTimeout(timer)
  holding.value = false
}
function click(): void {
  if (skipClick || holdMs.value) return void (skipClick = false)
  navigator.vibrate?.(12)
  run(props.cmd)
}
onBeforeUnmount(cancel)
</script>

<template>
  <button
    type="button"
    class="cmd"
    :class="[shape, guard, fx[cmd.a], state, { holding, told: info }]"
    :style="holdMs ? { '--hold': `${holdMs}ms` } : undefined"
    :disabled="off"
    :aria-pressed="state === undefined ? undefined : state === 'on'"
    :title="cmd.tracked ? 'Out of step with the game? Hold to correct the light' : cmd.longHold ? 'Hold for a bigger step' : undefined"
    @click="click"
    @pointerdown="down"
    @pointermove="move"
    @pointerup="cancel"
    @pointerleave="cancel"
    @pointercancel="cancel"
    @keydown.enter.space="down"
    @keyup="cancel"
    @blur="cancel"
    @contextmenu.prevent
  >
    <span class="face">
      <span v-if="holdMs" class="gauge" aria-hidden="true" />
      <CmdIcon v-if="cmd.icon" :name="cmd.icon" class="icon" />
      <span class="name">{{ cmd.label }}</span>
      <span v-if="info" class="info">{{ info }}</span>
      <span v-if="holdMs" class="hint">Hold</span>
    </span>
  </button>
</template>

<style scoped lang="scss">
// Touche carrée en relief : le bouton est le socle (sa tranche dépasse en bas), .face le dessus, qui descend dans le
// socle sous le doigt. Ombres et dégradés fixes : seul transform est animé.
.cmd {
  --tone: var(--cyan);
  --hi: #24535f; // dessus, en haut
  --lo: #113039; // dessus, en bas
  --side: #071a20; // tranche
  --rim: rgb(255 255 255 / 16%); // reflet du bord
  --depth: 6px;
  display: block;
  min-width: 0;
  padding: 0 0 var(--depth);
  border: 0;
  border-radius: 20px;
  background: var(--side);
  box-shadow:
    0 0 0 2px #02090c,
    0 5px 10px rgb(0 0 0 / 50%);
  color: var(--text);
  font: 600 11px/1.1 var(--font-ui);
  letter-spacing: 0.02em;
  text-align: center;
  cursor: pointer;
  touch-action: pan-y; // le glissement horizontal change de page (CommandView)
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;

  @media (hover: hover) {
    &:hover:not(:disabled) {
      --rim: var(--tone);
    }
  }

  &:active:not(:disabled) .face,
  &.holding .face {
    transform: translateY(calc(var(--depth) - 1px));
    transition-duration: 0.03s; // descend net, remonte plus doucement
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 3px;
  }

  &:disabled {
    opacity: 0.4;
    cursor: default;
  }

  &.caution {
    --tone: var(--amber);
  }

  &.danger {
    --tone: var(--red);
    --hi: #a5322a;
    --lo: #6d1b16;
    --side: #360b08;
    color: #ffe3df;
  }

  // allumé dans le jeu : touche rétroéclairée ; busy : en mouvement (train, VTOL…)
  &.on {
    --hi: #ffe07a;
    --lo: #eeb023;
    --side: #8a5f08;
    --rim: rgb(255 255 255 / 65%);
    color: #1d1503;
  }

  &.busy {
    --rim: var(--amber);
    color: var(--amber);

    .icon {
      animation: busy 0.8s ease-in-out infinite;
    }
  }

  // réponse du jeu
  &.ok {
    --rim: var(--green);
  }

  &.fail {
    --hi: #a5322a;
    --lo: #6d1b16;
    --side: #360b08;
    color: #ffe3df;
  }

  // remplit sa case (CommandView, grid.ts) : picto et texte à l'échelle de la touche
  &.fill {
    height: 100%;

    .face {
      container-type: size;
      aspect-ratio: auto;
      height: 100%;
      gap: clamp(3px, 5cqmin, 12px);
      padding: 6px 4px;
    }

    // « Hold » en haut à gauche : ne touche pas le nom, même sur une touche basse
    .hint {
      top: 9px;
      bottom: auto;
      left: 12px;
    }

    .icon {
      width: clamp(20px, 36cqmin, 72px);
      max-width: none;
    }

    .name {
      font-size: clamp(11px, 9.5cqmin, 17px);
    }

    .info {
      font-size: clamp(11px, 9cqmin, 17px);
    }
  }

  // rangée de base : petite touche, hauteur fixe
  &.mini {
    --depth: 4px;
    border-radius: 14px;
    font-size: 10px;
    letter-spacing: 0;

    .face {
      aspect-ratio: auto;
      height: 50px;
      gap: 3px;
      padding: 2px;
    }

    .icon {
      width: 20px;
    }

    // 7 essentiels en portrait : « Decoupled » tient encore
    @media (max-width: 480px) {
      font-size: 9px;
    }
  }

  // segment d'un sélecteur : à plat dans la barre, seul l'actif ressort
  &.seg {
    --depth: 0px;
    border-radius: 11px;
    background: none;
    box-shadow: none;
    font-size: 9px;
    letter-spacing: 0;

    .face {
      aspect-ratio: auto;
      min-height: 40px;
      gap: 2px;
      padding: 3px 0;
    }

    .icon {
      width: 18px;
    }

    &:not(.on, .ok, .fail) .face {
      background: none;
      box-shadow: none;
    }

    &:active:not(:disabled) .face {
      transform: scale(0.94);
    }
  }
}

.face {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 7px;
  overflow: hidden; // la jauge suit les coins arrondis
  aspect-ratio: 1;
  padding: 6px 4px;
  border-radius: inherit;
  background:
    radial-gradient(120% 70% at 50% -10%, rgb(255 255 255 / 20%), transparent 70%),
    linear-gradient(180deg, var(--hi), var(--lo));
  box-shadow:
    inset 0 0 0 1px var(--rim),
    inset 0 2px 1px rgb(255 255 255 / 14%),
    inset 0 -8px 12px rgb(0 0 0 / 14%);
  transition: transform 0.12s ease-out;
}

@keyframes busy {
  50% {
    opacity: 0.35;
  }
}

.icon {
  flex: none;
  width: 38%;
  max-width: 46px;
}

.icon,
.name {
  position: relative;
}

// valeur du moment (saut quantique, hauteur au sol) ; petite touche : à la place du nom, l'icône suffit
.info {
  position: relative;
  color: var(--amber);
  font: 600 12px/1 var(--font-num);
  white-space: nowrap;

  .on & {
    color: inherit;
  }

  .mini & {
    font-size: 11px;
  }
}

.mini.told .name {
  position: absolute;
  opacity: 0; // reste lu par les lecteurs d'écran
}

// protégée : « Hold » en bas de la touche, sans décaler le reste
.hint {
  position: absolute;
  bottom: 7px;
  font-size: 9px;
  letter-spacing: 0.06em;
  opacity: 0.7;
}

.caution .face,
.danger .face {
  padding-bottom: 16px;
}

// jauge de l'appui maintenu (transform seulement) ; relâchée, elle revient d'un coup
.gauge {
  position: absolute;
  inset: 0;
  background: rgb(255 255 255 / 30%);
  transform: scaleY(0);
  transform-origin: 50% 100%;

  // sur une touche allumée (claire), la jauge est sombre
  .on & {
    background: rgb(0 0 0 / 30%);
  }

  .holding & {
    transform: scaleY(1);
    transition: transform var(--hold) linear;
  }
}
</style>
