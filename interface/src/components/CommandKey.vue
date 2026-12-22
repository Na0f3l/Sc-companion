<script setup lang="ts">
// Une touche du panneau Command et ses réglages : étoile (favori) en haut à droite ; en mode édition, œil en bas à
// gauche pour la masquer, posé par-dessus : passer en édition ne déplace rien. En édition, toute la touche sert à masquer / réafficher : rien ne part vers le jeu.
import { computed } from 'vue'
import type { Cmd } from '@/commands'
import { settings } from '@/settings'
import CmdIcon from './CmdIcon.vue'
import CommandButton from './CommandButton.vue'

const props = defineProps<{ cmd: Cmd; off: boolean; editing: boolean; favPage?: boolean; seg?: boolean; fill?: boolean; mini?: boolean }>() // fill : la touche remplit sa case ; mini : rangée de base, étoile seulement en édition (trop petite) ; seg : segment de la barre des modes, toujours visible donc sans étoile
const fav = computed(() => settings.command.fav.includes(props.cmd.a))
const hidden = computed(() => !props.favPage && settings.command.hidden.includes(props.cmd.a))

function toggle(list: 'fav' | 'hidden'): void {
  const l = settings.command[list]
  const i = l.indexOf(props.cmd.a)
  if (i < 0) l.push(props.cmd.a)
  else l.splice(i, 1)
}
</script>

<template>
  <div class="key" :class="{ hidden, 'in-seg': seg }">
    <CommandButton :cmd="cmd" :off="off && !editing" :shape="seg ? 'seg' : mini ? 'mini' : fill ? 'fill' : undefined" :inert="editing" />
    <button v-if="editing && !favPage" type="button" class="eye" :aria-pressed="!hidden" :aria-label="`Show ${cmd.label}`" @click="toggle('hidden')">
      <span class="badge"><CmdIcon :name="hidden ? 'eyeOff' : 'eye'" /></span>
    </button>
    <!-- page Favorites : étoile seulement en édition, pour ne pas en retirer un par mégarde -->
    <button v-if="!seg && (editing || !(favPage || mini))" type="button" class="star" :class="{ fav }" :aria-pressed="fav" :aria-label="`Favorite ${cmd.label}`" @click="toggle('fav')">
      <CmdIcon name="star" />
    </button>
  </div>
</template>

<style scoped lang="scss">
.key {
  position: relative;
  min-width: 0;

  > .cmd {
    width: 100%;
  }

  &.hidden > .cmd {
    opacity: 0.3;
  }
}

.star,
.eye {
  position: absolute;
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  cursor: pointer;
  touch-action: pan-y;
  -webkit-tap-highlight-color: transparent;

  svg {
    width: 14px;
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: -3px;
    border-radius: 12px;
  }
}

// zone de toucher de 30 px autour d'une petite étoile
.star {
  top: 0;
  right: 0;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  opacity: 0.4;

  &.fav {
    color: var(--amber);
    opacity: 1;

    svg {
      fill: currentColor;
    }
  }

  // touche allumée (jaune) ou rouge : étoile contrastée
  .key:has(> .cmd.on) > & {
    color: #1d1503;
  }
}

.eye {
  inset: 0;
  z-index: 1;
}

// pastille à cheval sur le coin : lisible sur toutes les couleurs, sans toucher au libellé
.badge {
  position: absolute;
  bottom: -4px;
  left: -4px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border: 1px solid var(--cyan);
  border-radius: 50%;
  background: #04141a;
  color: var(--cyan);

  .hidden & {
    border-color: var(--muted);
    color: var(--muted);
  }
}

// barre de modes : segments étroits, réglages plus petits et plus au bord
.in-seg {
  .badge {
    bottom: -15px;
    left: 50%;
    width: 20px;
    height: 20px;
    margin-left: -10px;

    svg {
      width: 12px;
    }
  }
}

.eye + .star {
  z-index: 2;
}
</style>
