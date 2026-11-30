<script setup lang="ts">
// Pied commun à Market et Cargo : source (UEX Corp, lien), date et version du jeu de l'instantané, avertissement,
// et mise à jour. Le bouton est mis en avant (orange) quand UEX suit une autre version du jeu que l'instantané ;
// sinon il reste discret, disponible pour rafraîchir les prix à la main.
import { computed } from 'vue'
import { marketStatus, market, updateMarket, updating } from '@/uex'

const snapshot = computed(() => (market.value ? new Date(market.value.generated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''))
const newer = computed(() => {
  const s = marketStatus.value
  return !!s?.latest && s.latest !== (market.value?.gameVersion ?? s.version)
})
const canUpdate = computed(() => !!marketStatus.value) // pas de service (démo hébergée) : pas de mise à jour
</script>

<template>
  <footer class="src">
    <p>
      Prices and demand from <a href="https://uexcorp.space" target="_blank" rel="noopener">UEX Corp</a>, community reported: estimates that may not match your server. Gross revenue, not profit: buying, refining and transport costs aren't deducted.
    </p>
    <p v-if="market" class="meta">
      Prices as of {{ snapshot }}<template v-if="market.gameVersion"> · game {{ market.gameVersion }}</template>
      <span v-if="newer" class="warn"> · UEX now tracks game {{ marketStatus!.latest }}</span>
      <span v-if="marketStatus?.error" class="warn"> · Update failed: {{ marketStatus.error }}</span>
    </p>
    <button
      v-if="canUpdate"
      type="button"
      class="refresh"
      :class="{ call: newer }"
      :disabled="updating"
      :title="newer ? 'Download the prices for the new game version from UEX Corp' : 'Download fresh prices from UEX Corp'"
      @click="updateMarket"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true" :class="{ spin: updating }"><path d="M13 8a5 5 0 1 1-1.5-3.6M13 2.5v2.8h-2.8" /></svg>
      {{ updating ? 'Updating…' : newer ? `Update market data (${marketStatus!.latest})` : 'Update prices' }}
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

  // nouvelle version du jeu chez UEX : mis en avant, comme « Update ship data »
  &.call {
    border-color: var(--amber);
    color: var(--amber);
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
