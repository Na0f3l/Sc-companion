// Prix UEX Corp côté interface : un instantané LOCAL (aucun appel réseau à l'ouverture de Market / Cargo).
//  - GET /uex/market : l'instantané le plus récent du service (mis à jour, ou livré avec l'appli) ;
//    sans service (mode démo hébergé), repli sur la copie statique /data/market.json ;
//  - GET /uex/status : version du jeu de l'instantané et celle suivie aujourd'hui par UEX (vérifiée au démarrage
//    du service) → bouton « Update » mis en avant quand elles diffèrent ;
//  - POST /uex/update : le service télécharge un nouvel instantané (prix + destinations, 13 requêtes UEX), puis on le recharge.
import { computed, shallowRef } from 'vue'
import type { Market } from './market'

export interface MarketStatus {
  version: string | null
  generated: number | null
  latest: string | null
  updating: boolean
  error: string | null
}

export const market = shallowRef<Market | null>(null)
export const marketState = shallowRef<'idle' | 'loading' | 'ok' | 'error'>('idle')
export const marketError = shallowRef('')
export const marketStatus = shallowRef<MarketStatus | null>(null)
export const updating = shallowRef(false)
/** UEX suit une autre version du jeu que l'instantané : prix à mettre à jour. */
export const marketOutdated = computed(() => {
  const s = marketStatus.value
  return !!s?.latest && s.latest !== (market.value?.gameVersion ?? s.version)
})
let running: Promise<void> | null = null

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${r.status}`)
  return (await r.json()) as T
}

/** Charge l'instantané (une fois ; `again` pour relire après une mise à jour). */
export function loadMarket(again = false): Promise<void> {
  if (running) return running
  if (market.value && !again) return Promise.resolve()
  marketState.value = 'loading'
  running = (async () => {
    try {
      const m = await getJson<Market>('/uex/market').catch(() => getJson<Market>('/data/market.json'))
      // instantané mis à jour avant la 0.3.2 (sans destinations) : celles de la copie livrée
      if (!m.places?.length) m.places = (await getJson<Market>('/data/market.json').catch(() => null))?.places ?? []
      market.value = m
      marketState.value = 'ok'
      marketError.value = ''
    } catch (e) {
      marketError.value = (e as Error).message
      marketState.value = 'error'
    }
    marketStatus.value = await getJson<MarketStatus>('/uex/status').catch(() => null) // service absent : pas de mise à jour
  })().finally(() => (running = null))
  return running
}

/** Nouvel instantané depuis UEX Corp (~15-20 s), puis rechargement. */
export async function updateMarket(): Promise<void> {
  updating.value = true
  try {
    const r = await fetch('/uex/update', { method: 'POST', signal: AbortSignal.timeout(90_000) })
    marketStatus.value = (await r.json()) as MarketStatus
    if (!marketStatus.value.error) await loadMarket(true)
  } catch {
    marketStatus.value = { ...(marketStatus.value ?? { version: null, generated: null, latest: null, updating: false }), error: 'SC Companion service unreachable' }
  } finally {
    updating.value = false
  }
}
