<script setup lang="ts">
// Panneau Command : boutons tactiles qui commandent le jeu (commands.ts), pensé d'abord pour le téléphone.
// Seules les pages utiles sont proposées : à pied (personnage, emotes) ou aux commandes (vaisseau, assistances, métier).
// Téléphone : ni en-tête ni onglets Monitor / Command (App.vue), juste un retour et les pages en pictos ; pas de cadres.
import { computed, ref, watch } from 'vue'
import { type Cmd, MODE_PAGE, type PageKey, pages, askActions, available, barOf, enabled, last, seated, sectionsOf, setCommands } from '@/commands'
import { settings } from '@/settings'
import { demo, has, link, operatorMode, str, tm } from '@/telemetry'
import MfdPanel from '@/components/MfdPanel.vue'
import CmdIcon from '@/components/CmdIcon.vue'
import CommandKey from '@/components/CommandKey.vue'

const onPc = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

// Ce qui empêche d'envoyer des commandes, du plus bloquant au moins bloquant (null = prêt)
type Gate = 'demo' | 'link' | 'outdated' | 'off' | 'game' | 'option' | null
const gate = computed<Gate>(() => {
  if (demo.value) return 'demo'
  if (link.value !== 'online' || !has('svc.telemetry')) return 'link'
  if (!has('cfg.commands')) return 'outdated'
  if (!enabled()) return 'off'
  if (str('svc.telemetry') !== 'live') return 'game'
  if (tm['svc.game_actions'] === false) return 'option'
  return null
})
const GATE_TEXT: Record<Exclude<Gate, null | 'off'>, string> = {
  demo: 'Commands are not available in the preview.',
  link: 'Connecting to SC Companion on your PC…',
  outdated: 'Restart SC Companion to update its service (icon next to the clock › Quit).',
  game: 'Waiting for the game. Buttons come alive once you are in the Verse.',
  option: 'Turn on Game Telemetry Actions in Star Citizen: Options › Comms, FOIP, VR & Head Tracking.',
}

// liste des actions du jeu : demandée quand tout est prêt (et à nouveau après une reconnexion)
watch(gate, (g) => (g === null ? askActions() : (available.value = null)), { immediate: true })
const off = (a: string): boolean => gate.value !== null || !available.value || !(a in available.value)

const page = ref<PageKey>(seated() ? 'ship' : 'foot')
watch(seated, (s) => page.value !== 'fav' && (page.value = s ? 'ship' : 'foot')) // Favorites : on y reste
// Changement de mode (écran, clavier ou joystick) : la page de ce mode s'ouvre, les autres restent à un glissement.
// Pas en s'asseyant (Ship : allumage, train…) ni depuis Favorites, sauf si le mode est choisi ici, dans la barre.
watch(operatorMode, (m, old) => {
  if (m && old && old !== 'inactive' && seated() && !editing.value && page.value !== 'fav') page.value = MODE_PAGE[m] ?? page.value
})
function pick(c: Cmd): void {
  if (c.mode && !editing.value) page.value = MODE_PAGE[c.mode] ?? page.value
}
// Page d'un métier que le nouveau vaisseau ne fait pas : retour à Ship
watch(() => pages().some((p) => p.key === page.value), (ok) => !ok && (page.value = seated() ? 'ship' : 'foot'))
// Édition : toutes les touches réaffichées, les masquées en transparence. Chaque changement est gardé aussitôt
// (settings) ; Save referme l'édition, et les touches masquées disparaissent.
const editing = ref(false)
watch(gate, (g) => g === 'off' && (editing.value = false))
const sections = computed(() => sectionsOf(page.value, editing.value))
const bar = computed(() => (seated() ? barOf(editing.value) : []))


// ---- Glisser à gauche / à droite : page suivante / précédente (écran tactile) ----
const dir = ref<'next' | 'prev'>('next') // sens de l'animation, aussi quand on touche un onglet
const ORDER: PageKey[] = ['fav', 'foot', 'emotes', 'ship', 'flight', 'guns', 'mining', 'salvage']
const index = (k: PageKey): number => ORDER.indexOf(k)
watch(page, (now, old) => {
  dir.value = index(now) > index(old) ? 'next' : 'prev'
  window.scrollTo(0, 0)
}, { flush: 'pre' })

let start: { x: number; y: number; t: number } | null = null
function touchStart(e: TouchEvent): void {
  const t = e.touches[0]!
  start = e.touches.length === 1 ? { x: t.clientX, y: t.clientY, t: e.timeStamp } : null
}
function touchEnd(e: TouchEvent): void {
  if (!start || gate.value === 'off') return
  const t = e.changedTouches[0]!
  const dx = t.clientX - start.x
  const dy = t.clientY - start.y
  const quick = e.timeStamp - start.t < 700
  start = null
  // geste net et horizontal, pour ne pas le confondre avec le défilement
  if (!quick || Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return
  const list = pages()
  const next = list[list.findIndex((p) => p.key === page.value) + (dx < 0 ? 1 : -1)]
  if (next) page.value = next.key
}
</script>

<template>
  <section class="command" @touchstart.passive="touchStart" @touchend.passive="touchEnd" @touchcancel.passive="start = null">
    <!-- dans la ligne d'onglets de l'appli : retour (téléphone seulement) et pages -->
    <Teleport to="#sub-tabs">
      <button type="button" class="nav-tab back" aria-label="Back to Monitor" @click="settings.screen = 'monitor'"><CmdIcon name="back" /></button>
      <template v-if="gate !== 'off'">
        <button v-for="p in pages()" :key="p.key" type="button" class="nav-tab page-tab" :class="{ on: page === p.key }" :aria-label="p.label" :aria-current="page === p.key ? 'page' : undefined" @click="page = p.key">
          <CmdIcon :name="p.icon" /><span>{{ p.label }}</span>
        </button>
      </template>
    </Teleport>

    <!-- première utilisation : à activer une fois, sur le PC -->
    <div v-if="gate === 'off'" class="gate">
      <h2>Commands are off</h2>
      <p>
        Buttons on this screen trigger the matching action in Star Citizen, through the game's official telemetry interface. Each tap
        sends one command, nothing runs on its own.
      </p>
      <button v-if="onPc" type="button" class="enable" @click="setCommands(true)">Turn on commands</button>
      <p v-else class="pc">Turn them on from the Command tab on your PC.</p>
    </div>

    <template v-else>
      <p v-if="gate" class="gate" role="status">{{ GATE_TEXT[gate] }}</p>

      <!-- toujours visible aux commandes : SCM / NAV | modes, l'actif allumé -->
      <div v-if="bar.length" class="bar">
        <div v-for="s in bar" :key="s.title" class="seg-group" role="group" :aria-label="s.title" :style="{ flexGrow: s.cmds.length }">
          <CommandKey v-for="c in s.cmds" :key="c.a" seg :cmd="c" :off="off(c.a)" :editing="editing" @click="pick(c)" />
        </div>
      </div>

      <Transition :name="dir" mode="out-in">
      <div :key="page" class="modules">
        <template v-for="s in sections" :key="s.title">
          <MfdPanel :title="s.title" :tab="s.title.toUpperCase()" :class="{ wide: s.wide }">
            <div class="grid" :class="{ many: s.wide }" :style="{ '--cols': s.cols ?? 4, '--cols-pc': s.cols ?? 5 }">
              <CommandKey v-for="c in s.cmds" :key="c.a" :cmd="c" :off="off(c.a)" :editing="editing" :fav-page="page === 'fav'" />
            </div>
          </MfdPanel>
        </template>
        <p v-if="!sections.length" class="empty">
          {{ page === 'fav' ? 'No favorites yet. Tap the star on a button to find it here.' : page === 'emotes' && !available ? 'Waiting for the game…' : 'Every button here is hidden. Tap Edit to bring some back.' }}
        </p>
      </div>
      </Transition>

      <footer>
        <span v-if="editing" class="tip">{{ page === 'fav' ? 'Tap a star to remove it' : 'Tap a button to hide or show it' }}</span>
        <span v-else role="status" :class="{ bad: last && !last.ok }">{{ last?.text ?? 'Ready' }}</span>
        <button v-if="onPc && !editing" type="button" class="link" @click="setCommands(false)">Turn off commands</button>
        <button type="button" class="edit" :class="{ on: editing }" :aria-pressed="editing" @click="editing = !editing">{{ editing ? 'Save' : 'Edit' }}</button>
      </footer>
    </template>
  </section>
</template>

<style scoped lang="scss">
.command {
  zoom: var(--unzoom, 1); // la page est réduite sur téléphone (viewport.ts) ; ici les boutons gardent leur vraie taille
  display: flex;
  flex-direction: column;
  gap: 14px;
  touch-action: pan-y; // la page remplit l'écran (App.vue) : le swipe marche aussi sous les boutons
}

// changement de page : court glissement dans le sens du geste
.next-enter-active,
.next-leave-active,
.prev-enter-active,
.prev-leave-active {
  transition:
    transform 0.12s ease-out,
    opacity 0.12s;
}

.next-enter-from,
.prev-leave-to {
  opacity: 0;
  transform: translateX(28px);
}

.next-leave-to,
.prev-enter-from {
  opacity: 0;
  transform: translateX(-28px);
}

.gate {
  margin: 0;
  padding: 12px 14px;
  border: 1px solid var(--amber);
  background: color-mix(in srgb, var(--amber) 6%, var(--panel));
  color: var(--text);
  font: 500 13px/1.45 var(--font-ui);

  h2 {
    margin: 0 0 6px;
    color: var(--amber);
    font: 600 14px var(--font-num);
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  p {
    max-width: 60ch;
    margin: 0 0 12px;
  }

  .pc {
    margin: 0;
    color: var(--amber);
  }
}

.enable {
  min-height: 44px;
  padding: 0 20px;
  border: 1px solid var(--amber);
  background: none;
  color: var(--amber);
  font: 600 13px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover {
    background: color-mix(in srgb, var(--amber) 16%, transparent);
  }
}

.modules {
  display: grid;
  gap: 10px;
  grid-template-columns: minmax(0, 1fr);

  // PC, tablette : modules côte à côte
  @media (min-width: 760px) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 14px;

    > .wide {
      grid-column: 1 / -1;
    }
  }
}

// barre des modes : une ligne fine, qui reste en haut quand la page défile
.bar {
  position: sticky;
  top: 0;
  z-index: 2;
  display: flex;
  gap: 6px;
  background: var(--bg);
}

.seg-group {
  flex: 1 1 0;
  display: grid;
  grid-auto-flow: column;
  grid-auto-columns: minmax(0, 1fr);
  border: 1px solid var(--line);
  border-radius: 12px;
  background: #06141a;
}

.grid {
  display: grid;
  grid-template-columns: repeat(var(--cols), minmax(0, 1fr));
  gap: 11px;
  align-content: center;
  align-items: start; // touches carrées : jamais étirées par leurs voisines
  justify-content: center;

  // PC : plus de touches par ligne, à taille de touche normale
  @media (min-width: 760px) {
    grid-template-columns: repeat(var(--cols-pc), minmax(0, 100px));

    &.many {
      grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    }
  }
}

// Téléphone : pas de cadres ni de titres, toute la place aux touches
@include phone {
  .modules {
    gap: 14px;

    :deep(.mfd),
    :deep(.inner) {
      padding: 0;
      background: none;
      clip-path: none;
    }

    :deep(.inner > footer) {
      display: none;
    }
  }

  .grid {
    gap: 8px;
  }

}

// ligne d'état : réponse du jeu à la dernière commande, toujours visible en bas
.command > footer {
  margin-top: auto;
  position: sticky;
  bottom: calc((51px + env(safe-area-inset-bottom, 0px)) * var(--zoom, 1)); // collé à la bande mémoire
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 16px;
  min-height: 44px;
  border-top: 1px solid var(--line);
  background: var(--bg);
  color: var(--muted);
  font: 500 12px var(--font-ui);

  > span {
    flex: 1;
  }

  .bad,
  .tip {
    color: var(--amber);
  }
}

.edit {
  min-width: 76px;
  min-height: 34px;
  border: 1px solid var(--cyan-dim);
  border-radius: 12px;
  background: var(--panel-2);
  color: var(--cyan);
  font: 600 12px var(--font-ui);
  cursor: pointer;

  &.on {
    border-color: var(--amber);
    background: var(--amber);
    color: #1d1503;
  }
}

.empty {
  grid-column: 1 / -1;
  margin: 24px 0;
  color: var(--muted);
  font: 500 13px/1.5 var(--font-ui);
  text-align: center;
}

.link {
  padding: 8px 0;
  border: 0;
  background: none;
  color: var(--muted);
  font: inherit;
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }
}

button:focus-visible {
  outline: 2px solid var(--amber);
  outline-offset: -2px;
}
</style>
