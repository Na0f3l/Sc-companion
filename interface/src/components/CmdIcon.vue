<script setup lang="ts">
// Picto d'une commande (cmdIcons.ts). Couleur = currentColor : la touche choisit la teinte.
import { ICONS, type IconName } from '@/cmdIcons'

defineProps<{ name: IconName }>()
</script>

<template>
  <svg viewBox="0 0 24 24" class="cmd-icon" aria-hidden="true"><path :d="ICONS[name]" /></svg>
</template>

<style scoped lang="scss">
.cmd-icon {
  display: block;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.6;
  stroke-linecap: round;
  stroke-linejoin: round;
}
</style>
