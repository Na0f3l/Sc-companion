// Blueprints côté interface, sur le modèle des prix UEX (uex.ts) : un instantané LOCAL, chargé à la première
// ouverture de l'onglet Craft (~300 Ko, rien en mémoire avant).
//  - GET /craft/blueprints : l'instantané le plus récent du service ; sans service (démo hébergée), /data/blueprints.json ;
//  - GET /craft/status : version du jeu de l'instantané et celle suivie aujourd'hui par le wiki ;
//  - POST /craft/update : le service télécharge un nouvel instantané (~12 requêtes), puis on le recharge.
import { shallowRef } from 'vue'
import type { BlueprintData } from './craft'

export interface CraftStatus {
  version: string | null
  generated: number | null
  latest: string | null
  updating: boolean
  error: string | null
}

export const craftData = shallowRef<BlueprintData | null>(null)
export const craftState = shallowRef<'idle' | 'loading' | 'ok' | 'error'>('idle')
export const craftError = shallowRef('')
export const craftStatus = shallowRef<CraftStatus | null>(null)
export const craftUpdating = shallowRef(false)
let running: Promise<void> | null = null

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(15_000) })
  if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? `HTTP ${r.status}`)
  return (await r.json()) as T
}

export function loadBlueprints(again = false): Promise<void> {
  if (running) return running
  if (craftData.value && !again) return Promise.resolve()
  craftState.value = 'loading'
  running = (async () => {
    try {
      craftData.value = await getJson<BlueprintData>('/craft/blueprints').catch(() => getJson<BlueprintData>('/data/blueprints.json'))
      craftState.value = 'ok'
      craftError.value = ''
    } catch (e) {
      craftError.value = (e as Error).message
      craftState.value = 'error'
    }
    craftStatus.value = await getJson<CraftStatus>('/craft/status').catch(() => null)
  })().finally(() => (running = null))
  return running
}

export async function updateBlueprints(): Promise<void> {
  craftUpdating.value = true
  try {
    const r = await fetch('/craft/update', { method: 'POST', signal: AbortSignal.timeout(180_000) })
    craftStatus.value = (await r.json()) as CraftStatus
    if (!craftStatus.value.error) await loadBlueprints(true)
  } catch {
    craftStatus.value = { ...(craftStatus.value ?? { version: null, generated: null, latest: null, updating: false }), error: 'SC Companion service unreachable' }
  } finally {
    craftUpdating.value = false
  }
}
