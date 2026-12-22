<script setup lang="ts">
// Saisie de la passphrase de télémétrie du jeu (5.0 LIVE et après), pour le panneau de la home et le menu.
// Par défaut le service lit celle que le jeu garde dans son profil : champ vide + Connect = réessayer avec celle-là.
// La valeur part au service et n'en revient jamais (seulement cfg.passphrase_manual) : le champ se vide après envoi.
// Le service se reconnecte au jeu dès réception (pas d'attente de 5 s) ; le résultat revient dans svc.telemetry.
import { computed, ref } from 'vue'
import { bool, sendPassphrase, sendReconnect, validPassphrase } from '@/telemetry'

const value = ref('')
const sent = ref(false)
const shown = ref(false) // œil : passphrase visible en clair
const manual = computed(() => bool('cfg.passphrase_manual'))
// vide = réessayer (avec la passphrase gardée) ; sinon il faut une passphrase que le jeu accepterait
const ok = computed(() => value.value === '' || validPassphrase(value.value))

function connect(): void {
  if (!ok.value) return
  if (value.value === '' ? sendReconnect() : sendPassphrase(value.value)) {
    sent.value = value.value !== ''
    value.value = ''
  }
}
function auto(): void {
  if (sendPassphrase('')) sent.value = false
}
</script>

<template>
  <form class="pass" @submit.prevent="connect">
    <div class="field">
      <input
        v-model="value"
        :type="shown ? 'text' : 'password'"
        autocomplete="off"
        spellcheck="false"
        maxlength="128"
        :placeholder="manual ? 'Saved · paste a new one to replace it' : 'Paste your Game Telemetry Passphrase'"
        aria-label="Game telemetry passphrase"
        @input="sent = false"
      />
      <button
        type="button"
        class="eye"
        :aria-pressed="shown"
        :aria-label="shown ? 'Hide passphrase' : 'Show passphrase'"
        :title="shown ? 'Hide' : 'Show'"
        @click="shown = !shown"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
          <circle cx="12" cy="12" r="3" />
          <line v-if="shown" x1="4" y1="20" x2="20" y2="4" />
        </svg>
      </button>
    </div>
    <div class="actions">
      <button type="submit" class="go" :disabled="!ok">Connect</button>
      <button v-if="manual" type="button" @click="auto">Use the game's</button>
      <span v-if="sent" class="done">Saved</span>
      <span v-else-if="!ok" class="bad">Up to 128 characters, no space at either end</span>
    </div>
  </form>
</template>

<style scoped lang="scss">
.pass {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field {
  position: relative;
}

// œil au bout du champ (le texte s'arrête avant lui)
.eye {
  position: absolute;
  top: 50%;
  right: 4px;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  transform: translateY(-50%);
  color: var(--muted);

  svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.8;
    stroke-linecap: round;
  }

  &:hover,
  &[aria-pressed='true'] {
    color: var(--cyan);
  }
}

input {
  width: 100%;
  box-sizing: border-box;
  padding: 6px 32px 6px 8px;
  border: 1px solid var(--line);
  background: color-mix(in srgb, var(--text) 4%, transparent);
  color: var(--text);
  font: 500 12px var(--font-ui);

  &:focus-visible {
    outline: 1px solid var(--cyan);
    border-color: var(--cyan);
  }
}

.actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 14px;
}

button {
  padding: 0;
  border: 0;
  background: none;
  color: var(--cyan-dim);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.1em;
  text-transform: uppercase;
  cursor: pointer;

  &:hover:not(:disabled) {
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.45;
    cursor: default;
  }

  &.go {
    padding: 5px 12px;
    border: 1px solid var(--cyan-dim);
    color: var(--cyan);

    &:hover:not(:disabled) {
      background: color-mix(in srgb, var(--cyan) 12%, transparent);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--cyan);
    outline-offset: 1px;
  }
}

.done,
.bad {
  font: 500 10px var(--font-ui);
  letter-spacing: 0.06em;
}

.done {
  color: var(--green);
  text-transform: uppercase;
}

.bad {
  color: var(--amber);
}
</style>
