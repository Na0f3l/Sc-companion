<script setup lang="ts">
import { settings } from '@/settings'
// Page principale : choisit les écrans selon le contexte du personnage (à pied / aux commandes).
import { computed, defineAsyncComponent, onMounted, ref, watch, watchEffect } from 'vue'
import { ACT, VEH, annunciator, bool, connect, demo, demoView, exitDemo, has, link, showDemo, source, str } from './telemetry'
import { alertLevel } from './alerts'
import { soundOn, soundUnlocked, toggleSound } from './sound'
import './hit' // flash rouge 0,2 s quand on prend des dégâts
import './wakelock' // garder l'écran allumé (réglage du menu)
import './viewport' // petits écrans : mise en page PC réduite (zoom) au lieu d'être réorganisée
import AppMenu from './components/AppMenu.vue'
import { openSessions } from './sessionsPanel'
import FlightView from './views/FlightView.vue'
import FootView from './views/FootView.vue'
import AlertOverlay from './components/AlertOverlay.vue'
import IdleScreen, { type IdleKind } from './components/IdleScreen.vue'
import MemoryBar from './components/MemoryBar.vue'
import Marquee from './components/Marquee.vue'
import ShipInfo from './components/ShipInfo.vue'
import SessionsPanel from './components/SessionsPanel.vue'
import DataUpdate from './components/DataUpdate.vue'
import MobileConnect from './components/MobileConnect.vue'
import { shipName } from './ships'
// Mining Signature Finder : chargé seulement à la première ouverture (composant + données)
// Command (boutons qui commandent le jeu) : chargé seulement à la première ouverture
const CommandView = defineAsyncComponent(() => import('./views/CommandView.vue'))
const MiningPanel = defineAsyncComponent(() => import('./components/MiningPanel.vue'))
// Comparateur de distances : même principe
const DistancePanel = defineAsyncComponent(() => import('./components/DistancePanel.vue'))

// Toujours connecté au service (sans service, simples tentatives de reconnexion). ?demo dans l'adresse ouvre la
// démo d'emblée (lien à partager, page hébergée sans service) ; elle se ferme seule si le jeu est en partie.
// ?sessions / ?mobile : ouvre ce panneau d'emblée (menu de l'icône de la zone de notification) ; le paramètre est
// ensuite retiré de l'adresse, pour qu'un rafraîchissement ne rouvre pas le panneau.
onMounted(() => {
  connect()
  const q = new URLSearchParams(location.search)
  // ?command : téléphone dédié aux commandes (favori)
  if (q.has('command')) settings.screen = 'command'
  else if (q.has('demo')) settings.screen = 'monitor'
  if (q.has('demo')) showDemo('ship')
  if (q.has('sessions')) openSessions()
  if (q.has('mobile')) void mobile.value?.open()
  // ?mining : gardé dans l'adresse (tablette / téléphone dédié au minage : un favori qui rouvre l'outil)
  if (q.has('mining')) mining.value = true
  if (q.has('sessions') || q.has('mobile')) history.replaceState(null, '', location.pathname)
})

// Teinte globale : un attribut sur <html>, les variables CSS font le reste
watchEffect(() => {
  document.documentElement.dataset.alert = alertLevel.value ?? ''
})

// Mode de jeu (lu dans le Game.log par le service) : pu, ac ou menu. Même interface partout, seul le badge change.
const gameMode = computed(() => str('game.mode'))
const MODE_LABEL: Record<string, string> = { pu: 'PU', ac: 'Arena Commander', menu: 'Menu' }

// Verrouillé au radar (voyant RADR orange ou rouge) : contour des modules en jaune tant que le verrou dure
watchEffect(() => {
  const r = annunciator('radr')
  document.documentElement.toggleAttribute('data-lock', r === 'minor' || r === 'major')
})

// Contexte affiché, du plus « bloquant » au plus précis :
//  service injoignable → jeu non lancé → menu → chargement (ou en jeu sans télémétrie) → à pied / en vol
const gameCtx = computed<'vol' | 'pied' | IdleKind>(() => {
  if (demo.value) return demoView.value === 'ship' ? 'vol' : 'pied'
  if (link.value !== 'online') return 'link'
  if (!has('sc.private_mb')) return 'offline' // StarCitizen.exe absent (mesuré par le service)
  if (str('game.mode') === 'menu') return 'menu'
  if (!has(`${ACT}state.locomotion`)) {
    // chargement terminé d'après le Game.log mais pas de flux du jeu : télémétrie coupée (5.0), pas un chargement
    return bool('game.loaded') && str('svc.telemetry') !== 'live' ? 'notelemetry' : 'loading'
  }
  const seated = str(`${ACT}state.locomotion`).endsWith('SEATED')
  return seated && has(`${VEH}class_name`) ? 'vol' : 'pied'
})
// Aux commandes, l'onglet Player permet d'aller voir l'état du personnage ; on revient à Ship d'un clic,
// et tout changement de contexte dans le jeu (quitter le siège…) annule ce choix.
const peek = ref(false)
watch(gameCtx, (c) => c !== 'vol' && (peek.value = false))
const ctx = computed(() => (!demo.value && peek.value && gameCtx.value === 'vol' ? 'pied' : gameCtx.value))
// en démo : les deux onglets ; en direct : seulement aux commandes (à pied, pas de données vaisseau à montrer)
const tabsLive = computed(() => demo.value || gameCtx.value === 'vol')
function pickTab(view: 'foot' | 'ship'): void {
  if (demo.value) showDemo(view)
  else peek.value = view === 'foot'
}
// son pas encore autorisé par le navigateur : texte jaune dans l'en-tête (à la place de « online · live game »),
// n'importe quel clic ou touche l'autorise (sound.ts). Plus de voile plein écran (jugé trop envahissant).
const soundHint = computed(() => soundOn.value && !soundUnlocked.value)
// le clic qui déverrouille l'audio ne doit pas aussi couper le son : état relevé au pointerdown du bouton,
// avant que l'écouteur de window (sound.ts) ne déverrouille
let soundArmed = false
const armSound = (): void => void (soundArmed = soundUnlocked.value)
const soundClick = (): void => void (soundArmed && toggleSound())
const mining = ref(false)
const distance = ref(false)
// bouton cristal de l'en-tête : toujours la grande fenêtre (encart compact ouvert : il se ré-agrandit)
function openMining(): void {
  settings.mining.compact = false
  mining.value = true
}
const soundLabel = computed(() => (!soundOn.value ? 'Sound off' : soundUnlocked.value ? 'Sound on' : 'Click to enable sound'))
const IDLE_LABEL: Record<string, string> = { link: 'No link', offline: 'Game not running', menu: 'Main menu', loading: 'Loading', notelemetry: 'No telemetry' }
// ?rocks : garde l'écran d'attente (et son mini-jeu) même en partie, pour y jouer sur un autre appareil.
// L'en-tête continue d'afficher l'état réel du jeu.
const rocks = new URLSearchParams(location.search).has('rocks')
const idle = computed(() => (ctx.value === 'vol' || ctx.value === 'pied' ? (rocks && !demo.value ? 'menu' : null) : ctx.value))
const shipClass = computed(() => str(`${VEH}class_name`))
const ship = computed(() => shipName(shipClass.value))
// cadre du contexte dans l'en-tête : cliqué aux commandes, il ouvre la fiche du vaisseau (ShipInfo)
const ctxEl = ref<HTMLElement>()
// à pied (en direct), l'onglet Ship n'a pas d'écran à montrer : il ouvre la recherche de fiche vaisseau
const shipInfo = ref<InstanceType<typeof ShipInfo>>()
const shipSearch = (view: string) => view === 'ship' && !tabsLive.value
// raccourci Mobile connect dans l'en-tête (aussi dans le menu) ; seulement sur le PC (localhost)
const mobile = ref<InstanceType<typeof MobileConnect>>()

const command = computed(() => settings.screen === 'command')
// touches seules (bouton aux deux flèches de CommandView) : tout le reste de l'interface est caché
const bare = computed(() => command.value && settings.command.bare)
const PANELS = [
  { key: 'monitor', label: 'Monitor' },
  { key: 'command', label: 'Command' },
] as const

const TABS = [
  { view: 'foot', ctx: 'pied', label: 'Player' },
  { view: 'ship', ctx: 'vol', label: 'Ship' },
] as const
</script>

<template>
  <main class="page" :class="{ 'in-command': command, bare }">
    <header v-show="!bare" class="top">
      <div class="brand">SC COMPANION</div>
      <div ref="ctxEl" class="ctx" :class="{ info: gameCtx === 'vol' }" aria-live="polite">
        <span class="dot" :class="{ off: link !== 'online' }" />
        <!-- contexte réel dans le jeu (pas l'onglet affiché) : le vaisseau, ou « On foot » -->
        <Marquee v-if="gameCtx === 'vol'" :text="ship" />
        <!-- petit carré fléché : la fiche du vaisseau s'ouvre d'un clic (ShipInfo) -->
        <svg v-if="gameCtx === 'vol'" class="more" viewBox="0 0 12 12" aria-hidden="true">
          <rect x="0.5" y="0.5" width="11" height="11" />
          <path d="M3.5 3.5 L8.5 8.5 M8.5 4.5 V8.5 H4.5" />
        </svg>
        <b v-else-if="gameCtx === 'pied'">On foot</b>
        <template v-else>{{ IDLE_LABEL[gameCtx] }}</template>
      </div>
      <span v-if="gameMode" class="gmode" :class="gameMode">{{ MODE_LABEL[gameMode] }}</span>
      <!-- groupe de droite : reste collé à droite, même quand l'en-tête passe sur deux lignes -->
      <div class="right">
        <div v-if="soundHint" class="feed hint" role="status">Click to enable sound</div>
        <div v-else-if="!demo" class="feed">{{ link }}<template v-if="source"> · {{ source === 'replay' ? 'capture replay' : 'live game' }}</template></div>
        <button v-if="demo" type="button" class="test call" @click="exitDemo">Exit<span class="long"> preview</span></button>
        <!-- nouvelle version du jeu sur le wiki : mise à jour des données vaisseaux (affiché seulement dans ce cas) -->
        <DataUpdate />
        <!-- le premier clic sur la page déverrouille l'audio ; ce bouton sert aussi à couper / remettre le son.
             Haut-parleur barré = son coupé ; en orange tant que le navigateur n'a pas encore autorisé le son -->
        <button
          type="button"
          class="test icon"
          :class="{ call: soundOn && !soundUnlocked }"
          :title="soundLabel"
          :aria-label="soundLabel"
          :aria-pressed="soundOn"
          @pointerdown="armSound"
          @keydown.enter.space="armSound"
          @click="soundClick"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path class="spk" d="M4 9h4l5-4v14l-5-4H4z" />
            <template v-if="soundOn">
              <path d="M16 9.5a3.5 3.5 0 0 1 0 5" />
              <path d="M18.5 7a7 7 0 0 1 0 10" />
            </template>
            <path v-else d="M16 9l6 6M22 9l-6 6" />
          </svg>
        </button>
        <!-- Mobile connect : QR code pour ouvrir l'appli sur le téléphone (sur le PC seulement) -->
        <button v-if="mobile?.onPc" type="button" class="test icon" title="Mobile connect" aria-label="Mobile connect" @click="mobile?.open()">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="7" y="3" width="10" height="18" rx="1.5" />
            <path d="M11 18h2" />
          </svg>
        </button>
        <!-- Mining Signature Finder : signatures radar des minerais, utilisable sans le jeu -->
        <button type="button" class="test icon" :class="{ on: mining }" title="Mining signatures" aria-label="Mining signatures" @click="openMining">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 18 9 12 21 6 9Z" />
            <path d="M6 9h12M9.5 9 12 21l2.5-12" />
          </svg>
        </button>
        <!-- Comparateur de distances : une distance du jeu à côté de repères réels -->
        <button type="button" class="test icon" :class="{ on: distance }" title="Distance scale" aria-label="Distance scale" @click="distance = true">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2.5 13.5h19V20h-19zM7 13.5v3M12 13.5v4M17 13.5v3" />
            <path d="M3 7h18M6 4 3 7l3 3M18 4l3 3-3 3" />
          </svg>
        </button>
        <!-- Sessions enregistrées : analyse (panneau Sessions) -->
        <button type="button" class="test icon" title="Sessions" aria-label="Sessions" @click="openSessions">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 6.5V19h18V8.5h-9.2L9.8 6.5Z" />
          </svg>
        </button>
        <AppMenu />
        <MobileConnect ref="mobile" />
      </div>
    </header>

    <ShipInfo ref="shipInfo" :anchor="gameCtx === 'vol' ? ctxEl : undefined" :ship="gameCtx === 'vol' ? shipClass : ''" />
    <SessionsPanel />
    <MiningPanel v-if="mining" @close="mining = false" />
    <DistancePanel v-if="distance" @close="distance = false" />
    <AlertOverlay />
    <MemoryBar v-if="!bare" />

    <!-- Ligne d'onglets : à gauche les deux panneaux (Monitor affiche le jeu, Command lui envoie des commandes), à droite
         les écrans du panneau ouvert. Monitor : en direct ils suivent le jeu ; aux commandes, Player montre l'état du
         personnage ; en démo, on choisit. Command : ses pages, posées ici par CommandView (Teleport). -->
    <div v-show="!bare" class="tabs" :class="{ command }">
      <nav class="group" aria-label="Panels">
        <button
          v-for="p in PANELS"
          :key="p.key"
          type="button"
          class="nav-tab"
          :class="{ on: settings.screen === p.key }"
          :aria-current="settings.screen === p.key ? 'page' : undefined"
          @click="settings.screen = p.key"
        >
          {{ p.label }}
        </button>
      </nav>
      <nav id="sub-tabs" class="group sub" aria-label="Screens">
        <template v-if="!command && !idle">
          <span v-if="!tabsLive" class="tabs-hint">Follows the game</span>
          <button
            v-for="t in TABS"
            :key="t.view"
            type="button"
            class="nav-tab"
            :aria-current="ctx === t.ctx ? 'page' : undefined"
            :class="{ on: ctx === t.ctx }"
            :title="shipSearch(t.view) ? 'Look up any ship' : undefined"
            :disabled="!tabsLive && !shipSearch(t.view)"
            @click="shipSearch(t.view) ? shipInfo?.searchFrom($event.currentTarget as HTMLElement) : pickTab(t.view)"
          >
            {{ t.label }}
            <svg v-if="shipSearch(t.view)" class="lens" viewBox="0 0 16 16" aria-hidden="true"><circle cx="6.5" cy="6.5" r="4.5" /><path d="M10 10l4.5 4.5" /></svg>
          </button>
        </template>
      </nav>
    </div>

    <!-- Monitor est démonté quand Command est ouvert (rien à redessiner) -->
    <CommandView v-if="command" />
    <!-- Transition : l'ancien écran s'efface, le nouveau apparaît (opacity uniquement) -->
    <Transition v-else name="swap" mode="out-in">
      <IdleScreen v-if="idle" :key="idle" :kind="idle" @demo="showDemo('ship')" />
      <FlightView v-else-if="ctx === 'vol'" />
      <FootView v-else-if="ctx === 'pied'" />
    </Transition>
  </main>
</template>

<style scoped lang="scss">
.page {
  // contexte d'empilement propre : le fond animé de l'écran d'attente (canvas en z-index -1) passe
  // derrière le contenu de la page mais devant le fond du <body>, qui sinon le recouvrirait
  isolation: isolate;
  display: grid;
  gap: 18px;
  max-width: 1180px;
  margin: 0 auto;
  // en bas : la place de la bande mémoire fixe (50 px) + marge
  padding: 20px max(16px, env(safe-area-inset-right)) 100px max(16px, env(safe-area-inset-left));
}

// Command : la page remplit l'écran jusqu'à la bande mémoire (51 px), son bandeau d'état est collé dessus.
// 100dvh est réduit par le zoom de <html> (viewport.ts), d'où la division.
.page.in-command {
  display: flex;
  flex-direction: column;
  min-height: calc(100dvh / var(--zoom, 1));
  padding-bottom: calc(51px + env(safe-area-inset-bottom, 0px));

  > .command:not(.tabs) {
    flex: 1;
  }

  // touches seules : plus de bande mémoire en bas
  &.bare {
    padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px));
  }
}

// Une seule ligne : le contexte (nom du vaisseau) rétrécit et défile plutôt que de pousser
// le menu à la ligne. Sous 760 px, l'en-tête passe sur deux lignes (le groupe de droite reste à droite).
.top {
  --chip-h: 24px; // hauteur commune du cadre vaisseau / contexte et du badge de mode (PU, AC…)
  display: flex;
  align-items: center;
  gap: 12px 5px;

  > * {
    flex: none;
  }

  // toujours une ligne : la page est réduite (viewport.ts) plutôt que réorganisée ;
  // seul le nom du vaisseau rétrécit et défile
}

// boutons et menu toujours collés à droite
.right {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
}

.brand {
  @include numeric;
  color: var(--cyan);
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.18em;
  margin-right: 15px; // le titre garde un peu plus d'air que les boutons

}

// Contexte (vaisseau / à pied) : même gabarit que PU, Menu et le bouton son (petit, angles droits)
.ctx {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  box-sizing: border-box;
  height: var(--chip-h); // même hauteur que le badge PU / AC à côté
  padding: 0 10px;
  border: 1px solid var(--cyan-dim);
  background: var(--panel);
  font: 500 11px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  white-space: nowrap;

  // Largeur du nom du vaisseau avant défilement (voir Marquee) : 200 px, puis 110 px sous 960 px
  // pour garder le titre sur la même ligne (le nom défile alors, même un nom court comme le F7A).
  @media (max-width: 960px) {
    --marquee-max: 110px;
  }

  // seul élément de l'en-tête qui rétrécit (le nom du vaisseau défile, voir Marquee)
  .top > & {
    flex: 0 1 auto;
    min-width: 0;
    max-width: 100%;
  }

  > :not(.marquee) {
    flex: none;
  }

  b {
    color: var(--cyan);
    font-weight: 600;
  }

  // aux commandes : clic = fiche du vaisseau
  &.info {
    cursor: pointer;

    &:hover .more {
      color: var(--cyan);
    }
  }

  // carré fléché après le nom du vaisseau
  .more {
    width: 12px;
    height: 12px;
    color: var(--cyan-dim);
    fill: none;
    stroke: currentColor;
    stroke-width: 1.2;
    transition: color 0.15s;
  }
}

.dot {
  width: 6px;
  height: 6px;
  background: var(--cyan);

  &.off {
    background: var(--red);
  }
}

.gmode {
  display: inline-flex;
  align-items: center;
  box-sizing: border-box;
  height: var(--chip-h);
  padding: 0 8px;
  border: 1px solid var(--cyan-dim);
  color: var(--cyan);
  font: 600 11px var(--font-num);
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.feed {
  @include numeric;
  color: var(--muted);
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;

  // information secondaire : cédée en premier quand la place manque
  @media (max-width: 900px) {
    display: none;
  }

  // son à autoriser : en jaune, qui pulse doucement, et toujours affiché (même sur petit écran)
  &.hint {
    display: block;
    color: var(--amber);
    animation: hint-pulse 1.6s ease-in-out infinite;
  }
}

@keyframes hint-pulse {
  50% {
    opacity: 0.5;
  }
}

// bouton picto (son) : même hauteur que les boutons texte
.test.icon {
  display: grid;
  place-items: center;
  padding: 3px 7px;

  svg {
    width: 18px;
    height: 18px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .spk {
    fill: currentColor;
  }
}

.test {
  padding: 5px 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  font: 500 11px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.5;
    cursor: default;
  }

  // son pas encore déverrouillé : bouton mis en avant
  &.call {
    border-color: var(--amber);
    color: var(--amber);
  }

  &:focus-visible {
    outline: 2px solid var(--amber);
    outline-offset: 2px;
  }
}

// Ligne d'onglets, à sa vraie taille même quand la page est réduite (viewport.ts) : à portée de pouce
.tabs {
  zoom: var(--unzoom, 1);
  display: flex;
  gap: 8px 16px;
  margin-bottom: -6px;
}

.group {
  display: flex; // onglets soudés : pas d'écart (base.scss, .nav-tab)
  align-items: stretch;
}

.sub {
  justify-content: flex-end;
  min-width: 0; // les noms des rubriques se raccourcissent plutôt que de passer à la ligne
  margin-left: auto;
}

// onglet Ship à pied : ouvre la recherche de fiche vaisseau (loupe)
.lens {
  width: 11px;
  height: 11px;
  margin-left: 6px;
  vertical-align: -1px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

.tabs-hint {
  @include label;
  align-self: center;
  margin-right: 14px;
  font-size: 10px;
}

.swap-enter-active,
.swap-leave-active {
  transition: opacity 0.2s;
}

.swap-enter-from,
.swap-leave-to {
  opacity: 0;
}


// ---- Téléphone : en-tête sur une ligne, marges et onglets réduits ----
@include phone {
  .page {
    gap: 8px;
    // en bas : bande mémoire (50 px) + marge
    padding: 8px max(8px, env(safe-area-inset-right)) 84px max(8px, env(safe-area-inset-left));
  }

  .top {
    flex-wrap: nowrap;
  }

  // le contexte rétrécit (le nom défile) au lieu de passer sous PU
  .ctx {
    overflow: hidden;
    padding: 0 8px;
  }

  .right {
    gap: 4px;
  }

  .test {
    padding: 5px 7px;
  }

  .test.icon {
    padding: 3px 5px;
  }

  // « Exit preview » → « Exit »
  .long {
    display: none;
  }

  // le titre de l'appli cède sa place : le contexte (vaisseau / à pied) est plus utile
  .brand {
    display: none;
  }

  .tabs {
    gap: 6px 14px;
    margin-bottom: 0;
  }

  .group {
    flex: 1;

    &:empty {
      display: none;
    }
  }

  // beaucoup de rubriques (édition) : deux lignes de pictos
  .sub {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  // Command : toute la place aux touches ; le bouton retour (CommandView) ramène à Monitor
  .in-command > .top,
  .command > .group:not(.sub) {
    display: none;
  }

  .tabs-hint {
    display: none;
  }
}
</style>
