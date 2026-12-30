<script setup lang="ts">
// Une touche du panneau Command. En édition, un voile la recouvre : rien ne part vers le jeu.
// Voyant (cmd.light) : même place qu'une touche de la barre, mais à plat et sans appui.
// - edit « move » : la toucher la choisit (contour jaune), une croix la retire ; CommandView la déplace ensuite.
//   Appui long : elle se décroche et se glisse (arrange.ts), les touches se balancent.
// - edit « eye » (barre des modes, emotes) : la toucher la masque ou la réaffiche.
import { arranging, grab, isDropClick, lockScroll } from '@/arrange'
import { type Cmd, stateOf } from '@/commands'
import CmdIcon from './CmdIcon.vue'
import CommandButton from './CommandButton.vue'

defineProps<{ cmd: Cmd; off: boolean; shape?: 'fill' | 'mini' | 'seg'; edit?: 'move' | 'eye'; hidden?: boolean; selected?: boolean }>()
const emit = defineEmits<{ tap: []; remove: [] }>()
</script>

<template>
  <div class="key" :class="[shape, { hidden, selected, loose: edit === 'move' && arranging }]">
    <div v-if="cmd.light" class="light" :class="stateOf(cmd)" :title="`${cmd.label}: indicator only, the game has no command for it`"><CmdIcon v-if="cmd.icon" :name="cmd.icon" />{{ cmd.label }}</div>
    <CommandButton v-else :cmd="cmd" :off="off && !edit" :shape="shape" :inert="!!edit" />
    <button
      v-if="edit"
      type="button"
      class="veil"
      :aria-pressed="edit === 'eye' ? !hidden : !!selected"
      :aria-label="edit === 'eye' ? `Show ${cmd.label}` : `Move ${cmd.label}`"
      @click="isDropClick($event) || emit('tap')"
      @pointerdown="edit === 'move' && grab($event)"
      @touchmove="lockScroll"
      @contextmenu.prevent
    >
      <span v-if="edit === 'eye'" class="badge eye"><CmdIcon :name="hidden ? 'eyeOff' : 'eye'" /></span>
    </button>
    <button v-if="edit === 'move' && selected" type="button" class="badge x" :aria-label="`Remove ${cmd.label}`" @click="emit('remove')"><CmdIcon name="close" /></button>
  </div>
</template>

<style scoped lang="scss">
.key {
  position: relative;
  min-width: 0;

  > .cmd {
    width: 100%;
  }

  &.hidden > .cmd,
  &.hidden > .light {
    opacity: 0.3;
  }
}

// allumé : trait et texte jaunes, sans le fond plein d'une touche
.light {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 100%;
  min-height: 40px;
  color: var(--muted);
  font: 600 9px/1.1 var(--font-ui);
  cursor: default;
  user-select: none;
  -webkit-user-select: none;

  svg {
    width: 18px;
  }

  &.on {
    box-shadow: inset 0 -2px 0 var(--amber);
    color: var(--amber);
  }
}

// touches mobiles : elles se balancent (rotate seul, sans remise en page), décalées pour ne pas bouger en chœur
.loose {
  animation: sway 0.32s ease-in-out infinite alternate;

  &:nth-child(2n) {
    animation-delay: -0.17s;
    animation-duration: 0.36s;
  }

  &:nth-child(3n) {
    animation-delay: -0.26s;
    animation-duration: 0.29s;
  }

  > .veil {
    cursor: grab;
    touch-action: none; // elles se glissent dans tous les sens
  }
}

@keyframes sway {
  from {
    rotate: -1.1deg;
  }

  to {
    rotate: 1.1deg;
  }
}

// pendant le geste (attributs posés par arrange.ts) : les autres touches s'écartent en douceur, celle-ci suit le doigt
[data-sorting] > .key {
  transition: translate 0.16s ease-out;
}

.key[data-lifted] {
  z-index: 5;
  opacity: 0.9;
  scale: 1.06;
  animation: none;
  transition: none;

  > .veil {
    cursor: grabbing;
  }
}

.veil {
  position: absolute;
  inset: 0;
  z-index: 1;
  padding: 0;
  border: 0;
  border-radius: 18px;
  background: none;
  cursor: pointer;
  touch-action: pan-y; // le glissement horizontal change de page (CommandView)
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
  -webkit-tap-highlight-color: transparent;

  .selected > &,
  &:focus-visible {
    outline: 3px solid var(--amber);
    outline-offset: 1px;
  }
}

// pastille à cheval sur le coin : lisible sur toutes les couleurs, sans toucher au libellé
.badge {
  position: absolute;
  display: grid;
  place-items: center;
  border: 1px solid var(--cyan);
  border-radius: 50%;
  background: #04141a;
  color: var(--cyan);
}

.eye {
  bottom: -4px;
  left: -4px;
  width: 24px;
  height: 24px;

  svg {
    width: 14px;
  }

  .hidden & {
    border-color: var(--muted);
    color: var(--muted);
  }

  // barre des modes : segments étroits
  .seg & {
    bottom: -13px;
    left: 50%;
    width: 20px;
    height: 20px;
    margin-left: -10px;
  }
}

.x {
  top: -8px;
  right: -6px;
  z-index: 2;
  width: 34px;
  height: 34px;
  padding: 0;
  border-color: var(--red);
  color: var(--red);
  cursor: pointer;

  svg {
    width: 16px;
  }
}
</style>
