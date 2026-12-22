// Connexion au service et état de la télémétrie, partagés par toute l'interface.
//
// L'état est « à plat » : tm['vehicle.state.flight.instruments.speed'] = 312.4
// Vue observe chaque clé séparément : quand la vitesse change, seuls les éléments
// qui affichent la vitesse sont redessinés.
import { reactive, ref } from 'vue'
import { demoData, type DemoView } from './demo'

export type Value = string | number | boolean
type Msg =
  | { type: 'snapshot'; source: string; data: Record<string, Value> }
  | { type: 'patch'; set: Record<string, Value>; del: string[] }
  | Reply
/** Réponses au panneau Command (commands.ts), envoyées seulement à l'écran qui a demandé. */
export type Reply =
  | { type: 'actions'; actions: Record<string, boolean> }
  | { type: 'action'; id: number; status: string; message?: string }

export const tm = reactive<Record<string, Value>>({})
export const link = ref<'connecting' | 'online' | 'offline'>('connecting')
export const source = ref('')

// ---- Lecture typée (un champ absent = false / 0, comme dans le protocole du jeu) ----
export const num = (k: string, d = 0): number => (typeof tm[k] === 'number' ? (tm[k] as number) : d)
export const str = (k: string, d = ''): string => (typeof tm[k] === 'string' ? (tm[k] as string) : d)
export const bool = (k: string): boolean => tm[k] === true
export const has = (k: string): boolean => k in tm

// Préfixes des sections
export const ACT = 'actor.'
export const VEH = 'vehicle.state.'
export const FLI = 'vehicle.state.flight.instruments.'
export const WPN = 'weapons.'

// ---- Mode du poste occupé (actor.state.operator_mode, 5.0+) ----
// Le service envoie le nom de l'enum du schéma (ACTOR_OPERATOR_MODE_…), mais le jeu ne respecte pas ses propres
// noms : constaté le 2026-12-19 sur un Vulture, le mode salvage arrive en valeur 4 (« TURRET » dans l'enum), pas 11
// (« SALVAGE »). On se fie aux valeurs vues en jeu ; à compléter au fil des captures (minage à vérifier).
// Absent = à pied / pas de poste (valeur 0, non envoyée).
export type OperatorMode = 'inactive' | 'flight' | 'combat' | 'salvage' | 'missile' | 'scanning' | 'mining' | 'quantum' | 'refuel' | 'other'
const OPERATOR: Record<string, OperatorMode> = {
  INACTIVE: 'inactive',
  FLIGHT: 'flight',
  COMBAT: 'combat', // valeur 3 : aux commandes, mode armes (vu au décollage)
  TURRET: 'salvage', // valeur 4 : mode salvage du Vulture (vu en jeu ; sur un vaisseau à tourelle, à vérifier)
  MISSILE: 'missile',
  SCANNING: 'scanning',
  MINING: 'mining', // valeur 7 d'après l'enum : pas encore vu en jeu
  QUANTUM_NAVIGATION: 'quantum', // valeur 8 : vu en jeu
  REFUEL: 'refuel',
  SALVAGE: 'salvage',
}
export function operatorMode(): OperatorMode | null {
  const v = str(`${ACT}state.operator_mode`)
  if (!v) return null
  return OPERATOR[v.replace('ACTOR_OPERATOR_MODE_', '')] ?? 'other'
}

// ---- Voyants du vaisseau (annunciators) ----
// Le jeu a 7 états : non spécifié, normal, éteint, mineur (fixe / clignotant), majeur (fixe / clignotant).
// Ramenés à 4 niveaux + un indicateur de clignotement.
export type AnnLevel = 'off' | 'nominal' | 'minor' | 'major'
const ANN_LEVEL: Record<string, AnnLevel> = {
  ANNUNCIATOR_STATE_NOMINAL: 'nominal',
  ANNUNCIATOR_STATE_MINOR_ON: 'minor',
  ANNUNCIATOR_STATE_MINOR_FLASHING: 'minor',
  ANNUNCIATOR_STATE_MAJOR_ON: 'major',
  ANNUNCIATOR_STATE_MAJOR_FLASHING: 'major',
}
export const annunciator = (k: string): AnnLevel => ANN_LEVEL[str(`${VEH}annunciators.${k}`)] ?? 'off'
export const annunciatorFlashing = (k: string): boolean => str(`${VEH}annunciators.${k}`).endsWith('_FLASHING')

// « pas de mesure » envoyé par le jeu (plus grand float 32 bits)
export const NO_VALUE = 1e30

// ---- WebSocket avec reconnexion automatique ----------------------------------------
let delay = 500
let ws: WebSocket | null = null
let retry: ReturnType<typeof setTimeout> | undefined

function clear(): void {
  for (const k of Object.keys(tm)) delete tm[k]
}

// Dernier état reçu du service, tenu à jour même pendant la démo (non observé : simple copie) : il permet de
// fermer la démo dès que le jeu est lancé, et de repartir de l'état réel en la quittant.
const live: Record<string, Value> = {}
let liveSource = ''
const inGame = () => live['game.mode'] === 'pu' || live['game.mode'] === 'ac' // en partie (pas au menu)

export function connect(): void {
  const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`)
  link.value = 'connecting'

  ws = sock
  sock.onopen = () => {
    link.value = 'online'
    delay = 500
  }
  sock.onmessage = (e) => {
    if (ws !== sock) return
    const msg = JSON.parse(e.data as string) as Msg
    if (msg.type === 'action' || msg.type === 'actions') return replyTo?.(msg)
    if (msg.type === 'snapshot') {
      for (const k of Object.keys(live)) delete live[k]
      Object.assign(live, msg.data)
      liveSource = msg.source
    } else {
      Object.assign(live, msg.set)
      for (const k of msg.del) delete live[k]
    }
    if (demo.value) {
      if (inGame()) exitDemo() // le jeu est lancé : fin de la démo, place au direct
      return
    }
    if (msg.type === 'snapshot') {
      clear()
      Object.assign(tm, msg.data)
      source.value = msg.source
    } else {
      Object.assign(tm, msg.set)
      for (const k of msg.del) delete tm[k]
    }
  }
  sock.onclose = () => {
    if (ws !== sock) return
    ws = null
    link.value = 'offline'
    for (const k of Object.keys(live)) delete live[k]
    if (!demo.value) clear() // en démo, l'affichage d'exemple reste
    retry = setTimeout(connect, delay)
    delay = Math.min(delay * 2, 5000) // 0,5 s, 1 s, 2 s… plafonné à 5 s
  }
}

// Panneau Command : envoi d'un message au service, et un seul destinataire pour ses réponses
let replyTo: ((msg: Reply) => void) | undefined
export const onReply = (fn: (msg: Reply) => void): void => void (replyTo = fn)
export function sendRaw(msg: object): boolean {
  if (demo.value || ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify(msg))
  return true
}

/**
 * Change un réglage commun du service (service/src/config.ts), ex. { leakRate: 120 }. Appliqué tout de suite ici
 * (clé cfg.* de l'état) pour que le champ réagisse sans attendre ; le service le renvoie ensuite à tous les écrans.
 * En mode démo, seul l'affichage change.
 */
export function sendConfig(key: 'leakRate' | 'leakDuration', value: number): void {
  tm[key === 'leakRate' ? 'cfg.leak_rate' : 'cfg.leak_duration'] = value
  if (!demo.value && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'config', [key]: value }))
}

/**
 * Dossier du jeu : « browse » ouvre la fenêtre de choix sur le PC du service, « auto » revient à la détection
 * automatique. Le résultat revient dans cfg.game_dir, cfg.game_dir_src et cfg.game_dir_ok.
 */
export function sendGameDir(action: 'browse' | 'auto'): boolean {
  if (demo.value || ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify({ type: 'gameDir', action }))
  return true
}

/**
 * Passphrase de télémétrie du jeu (service/src/passphrase.ts) : '' = revenir à celle du profil du jeu.
 * Le service ne renvoie jamais la valeur, seulement cfg.passphrase_manual et svc.passphrase (provenance).
 */
export function sendPassphrase(value: string): boolean {
  if (demo.value || ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify({ type: 'config', passphrase: value }))
  return true
}

/** Nouvel essai de connexion au jeu tout de suite (passphrase relue dans le profil du jeu). */
export function sendReconnect(): boolean {
  if (demo.value || ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify({ type: 'telemetry', action: 'reconnect' }))
  return true
}

/** Même règle que le jeu : jusqu'à 128 caractères ASCII imprimables, sans espace au début ni à la fin. */
export const validPassphrase = (v: string): boolean => /^[\x21-\x7e]([\x20-\x7e]{0,126}[\x21-\x7e])?$/.test(v)

/** Allume la télémétrie du jeu (variable GRPC_CLIENT_SERVER_ENABLED du compte Windows, service/src/grpcenv.ts). */
export function sendEnableTelemetry(): boolean {
  if (demo.value || ws?.readyState !== WebSocket.OPEN) return false
  ws.send(JSON.stringify({ type: 'grpcEnv', action: 'enable' }))
  return true
}

// ---- Mode démo ----------------------------------------------------------------------
// Voir les écrans sans jouer : l'affichage est figé sur des valeurs d'exemple (demo.ts). Pas de simulation, juste
// les panneaux. Seulement hors partie (jeu fermé ou au menu) : la connexion au service reste ouverte en
// arrière-plan, et la démo se ferme d'elle-même dès que le jeu passe en partie (univers persistant, Arena Commander).
export const demo = ref(false)
export const demoView = ref<DemoView>('ship')

export function showDemo(view: DemoView): void {
  if (inGame()) return // en partie : le direct a la priorité
  if (!demo.value) {
    demo.value = true
    source.value = 'demo'
  }
  demoView.value = view
  clear()
  Object.assign(tm, demoData(view))
}

export function exitDemo(): void {
  demo.value = false
  clear()
  Object.assign(tm, live) // reprise immédiate sur l'état réel (la connexion n'a jamais été coupée)
  source.value = liveSource
}
