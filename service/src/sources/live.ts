// Source « en direct » : flux gRPC TelemetryStream du jeu (127.0.0.1:2942 par défaut).
// Commandes (panneau Command) : ListTriggerableActions et TriggerGameAction, seulement sur demande de actions.ts.
//
// - Le jeu envoie ~17 trames/s mais le diffuseur n'en lit que 5 : on garde la dernière trame
//   en OCTETS BRUTS et on ne la décode qu'au moment où elle est lue (≈ 70 % de décodage en moins).
// - Si le jeu n'est pas lancé ou que le flux coupe : nouvelle tentative toutes les 5 s,
//   uniquement tant qu'un écran est connecté.
// - Depuis la 5.0 LIVE, le jeu exige une passphrase (en-tête « authorization: Bearer … ») : relue à chaque
//   connexion (passphrase.ts), donc une passphrase changée en jeu ou dans le menu est prise à l'essai suivant.
import grpc from '@grpc/grpc-js'
import { telemetryPassphrase } from '../passphrase.ts'
import { loadTelemetryDefinition } from './schema.ts'
import type { Source } from './source.ts'

const SERVICE = 'sc.game.telemetry.v1.GameTelemetryService'
const RETRY_MS = 5000

export function createLiveSource(gameDir: string, addr = '127.0.0.1:2942'): Source & { status(): string; close(): void; reconnect(): void } {
  const def = loadTelemetryDefinition(gameDir) // schéma lu dans StarCitizen.exe (voir schema.ts)
  // Décodeur fourni par le schéma (octets → objet), utilisé seulement à la lecture
  const service = def[SERVICE] as grpc.ServiceDefinition
  const stream = service.TelemetryStream
  const decode = stream.responseDeserialize as (b: Buffer) => unknown
  // Client gRPC qui ne décode rien : il remet les octets tels quels
  const Client = grpc.makeGenericClientConstructor(
    { ...service, TelemetryStream: { ...stream, responseDeserialize: (b: Buffer) => b } },
    'GameTelemetryService',
  )
  const client = new Client(addr, grpc.credentials.createInsecure())

  let call: grpc.ClientReadableStream<Buffer> | null = null
  let retry: NodeJS.Timeout | null = null
  let lastRaw: Buffer | null = null // dernière trame reçue, non décodée
  let last: unknown = null // dernière trame décodée (cache)
  let decodedFrom: Buffer | null = null // trame brute correspondant au cache
  let running = false
  let status = 'stopped'
  let known: Map<string, boolean> | null = null // actions du jeu, demandées une fois par connexion

  function metadata(): grpc.Metadata {
    const pass = telemetryPassphrase(gameDir)
    const meta = new grpc.Metadata()
    if (pass) meta.set('authorization', `Bearer ${pass}`)
    return meta
  }

  // Appel simple (commandes) ; un jeu 4.x n'a pas ces méthodes dans son schéma
  function unary<T>(method: string, req: object): Promise<T> {
    return new Promise((resolve, reject) => {
      if (!service[method]) return reject(new Error('not supported by this game version'))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(client as any)[method](req, metadata(), { deadline: Date.now() + 4000 }, (err: grpc.ServiceError | null, res: T) =>
        err ? reject(new Error(err.details || grpc.status[err.code])) : resolve(res),
      )
    })
  }

  function open(): void {
    if (!running) return
    status = 'connecting to game…'
    const meta = metadata()
    const sent = meta.get('authorization').length > 0
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const c = (client as any).TelemetryStream({}, meta) as grpc.ClientReadableStream<Buffer>
    call = c
    // c !== call : flux remplacé (reconnect) ; ses derniers événements ne touchent pas au nouveau
    c.on('data', (raw: Buffer) => {
      if (c !== call) return
      lastRaw = raw
      status = 'live'
    })
    c.on('error', (err: grpc.ServiceError) => {
      if (c !== call || err.code === grpc.status.CANCELLED) return
      status = errorStatus(err, sent)
      schedule()
    })
    c.on('end', () => {
      if (c !== call) return
      // grpc-js émet aussi « end » après une erreur : ne pas écraser « wrong passphrase » & co
      if (status === 'live' || status.startsWith('connecting')) status = 'stream ended'
      schedule()
    })
  }

  // Statut lisible (svc.telemetry). Messages du jeu (StarCitizen.exe) : « Missing or wrong telemetry passphrase »,
  // « Too many wrong telemetry passphrases », « Game telemetry has no passphrase yet. Retry later. »,
  // « Client disconnected: the passphrase changed ». Reconnu sur le texte : le code gRPC n'est pas documenté.
  function errorStatus(err: grpc.ServiceError, sent: boolean): string {
    const d = (err.details ?? '').toLowerCase()
    if (d.includes('no passphrase yet')) return 'passphrase not ready'
    if (err.code === grpc.status.RESOURCE_EXHAUSTED) return 'wrong passphrase' // rafale d'essais faux : bloqué 1 s
    if (d.includes('passphrase changed')) return 'passphrase changed'
    if (d.includes('passphrase') || err.code === grpc.status.UNAUTHENTICATED || err.code === grpc.status.PERMISSION_DENIED)
      return sent ? 'wrong passphrase' : 'passphrase needed'
    return err.code === grpc.status.UNAVAILABLE ? 'game not found' : `error ${grpc.status[err.code]}`
  }

  function schedule(): void {
    call = null
    lastRaw = null
    last = null
    known = null
    if (running && !retry) retry = setTimeout(() => ((retry = null), open()), RETRY_MS)
  }

  const self = {
    name: 'live',
    status: () => status,
    /** Arrêt définitif (autre dossier du jeu : une nouvelle source le remplace). */
    close() {
      self.stop()
      client.close()
    },
    start() {
      if (running) return
      running = true
      open()
      console.log(`Live: listening to the game on ${addr}`)
    },
    /** Nouvel essai tout de suite, avec la passphrase relue (saisie dans l'appli ou régénérée dans le jeu). */
    reconnect() {
      if (!running) return
      if (retry) clearTimeout(retry)
      retry = null
      const old = call
      call = null
      old?.cancel()
      lastRaw = null
      last = null
      open()
    },
    stop() {
      running = false
      if (retry) clearTimeout(retry)
      retry = null
      call?.cancel()
      call = null
      lastRaw = null
      last = null
      status = 'stopped'
    },
    async actions() {
      if (known) return known
      if (status !== 'live') return null
      try {
        const res = await unary<{ actions?: { action_name: string; holdable?: boolean }[] }>('ListTriggerableActions', {})
        known = new Map((res.actions ?? []).map((a) => [a.action_name, a.holdable === true]))
      } catch (e) {
        console.warn('Live: could not list the game actions:', (e as Error).message)
      }
      return known
    },
    async trigger(name: string, holdMs: number) {
      try {
        const res = await unary<{ status?: string; message?: string }>('TriggerGameAction', { action_name: name, hold_ms: holdMs })
        return { status: (res.status ?? 'UNSPECIFIED').replace('TRIGGER_GAME_ACTION_STATUS_', ''), message: res.message }
      } catch (e) {
        return { status: 'ERROR', message: (e as Error).message }
      }
    },
    // décodage à la demande, et seulement si une nouvelle trame est arrivée depuis la dernière lecture
    latest() {
      if (!lastRaw) return null
      if (lastRaw !== decodedFrom) {
        last = decode(lastRaw)
        decodedFrom = lastRaw
      }
      return last
    },
  }
  return self
}
