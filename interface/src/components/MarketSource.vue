<script setup lang="ts">
// Pied commun à Market et Cargo : source (UEX Corp, lien), date et version du jeu de l'instantané, avertissement,
// et bouton discret pour rafraîchir les prix à la main. Quand UEX suit une autre version du jeu que l'instantané,
// le bouton de mise à jour passe dans l'en-tête de la fenêtre (MiningPanel), bien visible.
import { computed } from 'vue'
import { marketOutdated, marketStatus, market, updateMarket, updating } from '@/uex'

const snapshot = computed(() => (market.value ? new Date(market.value.generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''))
const canUpdate = computed(() => !!marketStatus.value && !marketOutdated.value) // pas de service (démo hébergée) : pas de mise à jour
</script>

<template>
  <footer class="src">
    <p>
      Prices and demand from <a href="https://uexcorp.space" target="_blank" rel="noopener">UEX Corp</a>, community reported: estimates that may not match your server. Gross revenue, not profit: buying, refining and transport costs aren't deducted.
    </p>
    <p v-if="market" class="meta">
      Prices as of {{ snapshot }}<template v-if="market.gameVersion"> · game {{ market.gameVersion }}</template>
      <span v-if="marketOutdated" class="warn"> · UEX now tracks game {{ marketStatus!.latest }}</span>
      <span v-if="marketStatus?.error" class="warn"> · Update failed: {{ marketStatus.error }}</span>
    </p>
    <button
      v-if="canUpdate"
      type="button"
      class="refresh"
      :disabled="updating"
      title="Download fresh prices from UEX Corp"
      @click="updateMarket"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" :class="{ spin: updating }"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.8h-2.8" /></svg>
      {{ updating ? 'Updating…' : 'Update prices' }}
    </button>
  </footer>
</template>

<style scoped lang="scss">
.src {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2px 10px;
  align-items: center;
  margin-top: auto;
  padding-top: 8px;
  border-top: 1px solid var(--line);

  p {
    grid-column: 1;
    margin: 0;
    color: var(--muted);
    font: 500 10px/1.45 var(--font-ui);
  }

  a {
    color: var(--cyan);
    text-decoration: none;

    &:hover {
      text-decoration: underline;
    }
  }

  .warn {
    color: var(--amber);
  }
}

.refresh {
  display: inline-flex;
  grid-row: 1 / span 2;
  grid-column: 2;
  align-items: center;
  gap: 6px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid var(--line);
  background: var(--panel);
  color: var(--muted);
  font: 500 10px var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  white-space: nowrap;
  cursor: pointer;

  svg {
    width: 13px;
    height: 13px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .spin {
    animation: spin 1s linear infinite;
  }

  &:hover:not(:disabled) {
    border-color: var(--cyan-dim);
    color: var(--cyan);
  }

  &:disabled {
    opacity: 0.6;
    cursor: progress;
  }
}

@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
