// Mémoire : niveau d'alerte commun à la bande RAM (MemoryBar) et au rappel de Command en touches seules.
import { computed } from 'vue'
import { settings } from './settings'
import { has, num, str } from './telemetry'

export const running = computed(() => has('sc.private_mb'))
export const scGb = computed(() => num('sc.private_mb') / 1024)
export const commit = computed(() => num('sys.commit_pct'))
export const leak = computed(() => str('sc.leak'))
// mêmes seuils que les alertes (réglables dans la bande)
export const gameHigh = computed(() => running.value && settings.ram.gameGb > 0 && scGb.value > settings.ram.gameGb)
export const tone = computed<'ok' | 'warn' | 'crit'>(() =>
  leak.value === 'leak' || commit.value >= settings.ram.critPct
    ? 'crit'
    : commit.value >= settings.ram.warnPct || leak.value === 'rising' || gameHigh.value
      ? 'warn'
      : 'ok',
)
