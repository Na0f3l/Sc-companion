<script setup lang="ts">
// Panneau « Game telemetry » de la home (écrans d'attente) : réglages à mettre dans Star Citizen 5.0+ et passphrase.
// Sur la home, une seule ligne compacte (titre + état) pour laisser voir le jeu derrière ; un clic ouvre les
// réglages et le champ passphrase dans une fenêtre <dialog> modale par-dessus (croix, Échap ou clic dehors : fermer).
//
// Réglages lus par le service dans le profil du jeu (service/src/passphrase.ts), relus toutes les 3 s :
//   svc.game_local    Local Services Access = Local Only    svc.game_option   Game Telemetry = Yes
//   svc.game_actions  Game Telemetry Actions = Yes          svc.game_debug    Game Telemetry Debug Info = Yes
// Absents = profil sans ces options (jeu jamais lancé, version 4.x) : affichés « à vérifier ».
// Connexion : svc.telemetry (live, wrong passphrase, passphrase needed, game not found…), svc.passphrase (provenance).
import { backdropClick } from '@/backdrop'
import { computed, ref } from 'vue'
import { has, str, tm } from '@/telemetry'
import PassphraseField from './PassphraseField.vue'

const props = defineProps<{ running: boolean }>() // Star Citizen lancé

type Check = 'ok' | 'bad' | 'unknown'
const check = (key: string, want: boolean): Check => (!has(key) ? 'unknown' : tm[key] === want ? 'ok' : 'bad')
const rows = computed(() => [
  { label: 'Local Services Access', want: 'Local Only', state: check('svc.game_local', true) },
  { label: 'Game Telemetry', want: 'Yes', state: check('svc.game_option', true) },
  { label: 'Game Telemetry Actions', want: 'Yes', state: check('svc.game_actions', true) },
  { label: 'Game Telemetry Debug Info', want: 'Yes', state: check('svc.game_debug', true) },
])
const settingsOk = computed(() => rows.value.every((r) => r.state === 'ok'))

const tele = computed(() => str('svc.telemetry'))
const live = computed(() => tele.value === 'live')
// service lancé avant la mise à jour (il ne connaît pas la passphrase) : l'interface, lue sur le disque, est
// pourtant la nouvelle. Le dire, sinon « Connect » ne fait rien en silence.
const outdated = computed(() => has('svc.grpc_env') && !has('svc.passphrase'))
const status = computed<{ text: string; tone: 'ok' | 'warn' | 'bad' | 'idle' }>(() => {
  if (outdated.value) return { text: 'Restart SC Companion', tone: 'bad' }
  if (live.value) return { text: 'Connected', tone: 'ok' }
  if (!props.running) return { text: 'Game not running', tone: 'idle' }
  if (tele.value === 'wrong passphrase') return { text: 'Passphrase refused', tone: 'bad' }
  if (tele.value === 'passphrase needed') return { text: 'Passphrase needed', tone: 'bad' }
  if (tele.value === 'passphrase not ready' || tele.value === 'passphrase changed') return { text: 'Waiting for the passphrase', tone: 'warn' }
  if (tm['svc.game_option'] === false) return { text: 'Telemetry off in game', tone: 'bad' }
  if (tele.value === 'game not found') return { text: 'Waiting for the game', tone: 'warn' }
  return { text: 'Connecting…', tone: 'warn' }
})
const passNote = computed(() => {
  if (tele.value === 'wrong passphrase') return 'The game refused it: copy the current one (it may have been regenerated) and paste it here.'
  if (str('svc.passphrase') === 'profile') return 'Found automatically in your game profile. Paste it here only if the connection fails.'
  if (str('svc.passphrase') === 'manual') return 'Using the passphrase you pasted.'
  return 'Copy it from the game (Game Telemetry Passphrase) and paste it here.'
})
const mark: Record<Check, string> = { ok: '✓', bad: '✕', unknown: '?' }

const dlg = ref<HTMLDialogElement | null>(null)
// clic sur le fond (en dehors de la boîte) : fermer
function onClick(e: MouseEvent): void {
  if (backdropClick(e, dlg.value)) dlg.value?.close()
}
</script>

<template>
  <button type="button" class="head" :class="`tone-${status.tone}`" aria-haspopup="dialog" @click="dlg?.showModal()">
    <span class="title">Game telemetry</span>
    <span class="chip">{{ status.text }}</span>
    <span class="caret" aria-hidden="true">›</span>
  </button>

  <dialog ref="dlg" class="box" :class="`tone-${status.tone}`" aria-labelledby="tm-title" @click="onClick">
    <div class="frame">
      <header>
        <h2 id="tm-title">Game telemetry</h2>
        <span class="chip">{{ status.text }}</span>
        <button type="button" class="x" aria-label="Close" @click="dlg?.close()">✕</button>
      </header>
      <div class="body">
        <p class="where">In Star Citizen: <b>Options › Comms, FOIP, VR &amp; Head Tracking</b></p>
        <ul class="rows">
          <li v-for="r in rows" :key="r.label" :class="r.state">
            <span class="mark" :aria-label="r.state">{{ mark[r.state] }}</span>
            <span class="label">{{ r.label }}</span>
            <span class="want">{{ r.want }}</span>
          </li>
        </ul>
        <p v-if="!has('svc.game_option')" class="note">Settings not found in your game profile yet: check them in game.</p>
        <p v-else-if="!settingsOk" class="note warn">Change the settings marked ✕ in game; this list updates on its own.</p>

        <p v-if="outdated" class="note warn">
          The SC Companion service running on this PC is an older version and cannot send the passphrase. Quit SC Companion
          (its icon next to the clock › Quit) and start it again.
        </p>
        <div v-else class="pass">
          <p class="label">Game Telemetry Passphrase</p>
          <p class="note" :class="{ warn: tele === 'wrong passphrase' }">{{ passNote }}</p>
          <PassphraseField />
        </div>
      </div>
    </div>
  </dialog>
</template>

<style scoped lang="scss">
.head,
.box {
  --tone: var(--amber);

  &.tone-ok {
    --tone: var(--green);
  }
  &.tone-bad {
    --tone: var(--red);
  }
  &.tone-idle {
    --tone: var(--muted);
  }
}

// ligne compacte sur la home
.head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: min(320px, 100%);
  padding: 6px 12px;
  border: 1px solid color-mix(in srgb, var(--tone) 55%, var(--line));
  background: color-mix(in srgb, var(--tone) 6%, var(--panel, transparent));
  color: var(--text);
  font: 600 11px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  text-align: left;
  cursor: pointer;

  &:hover .caret {
    color: var(--tone);
  }

  &:focus-visible {
    outline: 2px solid var(--cyan);
    outline-offset: -2px;
  }
}

.title {
  flex: 1;
}

.chip {
  padding: 2px 8px;
  border: 1px solid var(--tone);
  color: var(--tone);
  font: 600 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.caret {
  color: var(--muted);
  font-size: 14px;
  line-height: 1;
}

// fenêtre modale (même cadre que About)
.box {
  width: min(440px, calc(100vw - 32px));
  max-width: none;
  max-height: calc(100vh - 32px);
  padding: 0;
  border: 0;
  background: none;
  color: var(--text);
  font: 500 12px/1.45 var(--font-ui);
  text-align: left;
  overflow: visible;

  &::backdrop {
    background: rgb(0 0 0 / 65%);
  }
}

.frame {
  max-height: calc(100vh - 32px);
  padding: 0 18px 18px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--cyan-dim);
  @include bevel-edges-bg(10px, var(--cyan-dim), var(--panel));
  @include bevel(10px);
}

// titre, état et croix collés en haut pendant le défilement
header {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 -18px 8px;
  padding: 14px 18px 8px;
  background: var(--panel);
}

h2 {
  flex: 1;
  margin: 0;
  @include label;
  color: var(--cyan);
  font-size: 12px;
}

.x {
  padding: 2px 6px;
  border: 0;
  background: none;
  color: var(--muted);
  cursor: pointer;

  &:hover {
    color: var(--cyan);
  }

  &:focus-visible {
    outline: 2px solid var(--cyan);
    outline-offset: 1px;
  }
}

.body {
  display: grid;
  gap: 8px;
}

p {
  margin: 0;
}

.where b {
  color: var(--cyan);
  font-weight: 600;
}

.rows {
  display: grid;
  gap: 3px;
  margin: 0;
  padding: 0;
  list-style: none;

  li {
    display: grid;
    grid-template-columns: 16px 1fr auto;
    gap: 8px;
    align-items: baseline;
    padding: 3px 0;
    border-bottom: 1px solid color-mix(in srgb, var(--line) 60%, transparent);
  }

  .mark {
    font-weight: 700;
    text-align: center;
  }

  .want {
    color: var(--muted);
    font-family: var(--font-num);
  }

  .ok .mark {
    color: var(--green);
  }

  .bad {
    .mark,
    .want {
      color: var(--red);
    }
  }

  .unknown .mark {
    color: var(--muted);
  }
}

.note {
  color: var(--muted);
  font-size: 11px;

  &.warn {
    color: var(--amber);
  }
}

.pass {
  display: grid;
  gap: 4px;
  margin-top: 4px;

  .label {
    font-weight: 600;
  }
}
</style>
