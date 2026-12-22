// Réglages de télémétrie du profil du jeu (Star Citizen 5.0 et après), d'après la doc CIG
// (developers.robertsspaceindustries.com/sc/sdk/…/telemetry) :
//
// - Options › Comms, FOIP, VR & Head Tracking › Game Telemetry : allume le serveur (désactivé par défaut). Remplace la
//   variable GRPC_CLIENT_SERVER_ENABLED des versions 4.x. Gardé dans le profil : GameTelemetryEnabled.
// - Passphrase : le jeu refuse le flux sans « authorization: Bearer <passphrase> » (UNAUTHENTICATED ; une rafale
//   d'essais faux bloque 1 s en RESOURCE_EXHAUSTED ; UNAVAILABLE tant que le jeu n'en a pas). Si le joueur n'en a
//   pas choisi, le jeu en génère une et la garde dans le profil : GameTelemetryPassphrase. On la lit à chaque
//   (re)connexion : régénérée dans les options, elle est suivie seule. Celle collée dans le menu de l'appli
//   (config.json, config.ts) passe avant. Jamais envoyée aux écrans : seulement sa provenance.
// - Game Telemetry Debug Info (GameTelemetryDebugInfo) : ajoute game.debug (FPS, ping, serveur…), 1 fois/s.
//
// Profil : <jeu>\user\client\0\Profiles\default\attributes.xml (~9 Ko), relu seulement si sa date a changé.
import fs from 'node:fs'
import path from 'node:path'
import { config, PASSPHRASE_RE } from './config.ts'

export type PassSrc = 'manual' | 'profile' | 'none'

const XML: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
let cache = { file: '', mtime: 0, at: 0, attrs: new Map<string, string>() }

/** Attributs GameTelemetry* et LocalServicesAccess du profil du jeu (vide si pas de profil). */
// maxAge : vérifié au plus toutes les maxAge ms (état des écrans, 5 fois/s) ; 0 = toujours (connexion au jeu)
function profile(gameDir: string, maxAge = 0): Map<string, string> {
  const file = path.join(gameDir, 'user', 'client', '0', 'Profiles', 'default', 'attributes.xml')
  const now = Date.now()
  if (file === cache.file && now - cache.at < maxAge) return cache.attrs
  try {
    const mtime = fs.statSync(file).mtimeMs
    if (file !== cache.file || mtime !== cache.mtime) {
      const attrs = new Map<string, string>()
      const xml = fs.readFileSync(file, 'utf8')
      for (const m of xml.matchAll(/<Attr\s+name="(GameTelemetry\w*|LocalServicesAccess)"\s+value="([^"]*)"/g))
        attrs.set(m[1]!, m[2]!.replace(/&(amp|lt|gt|quot|apos);/g, (_, e: string) => XML[e]!))
      cache = { file, mtime, at: now, attrs }
    }
    cache.at = now
    return cache.attrs
  } catch {
    cache = { file, mtime: 0, at: now, attrs: new Map() } // pas de profil (jeu jamais lancé, autre dossier)
    return cache.attrs
  }
}

/** Passphrase enregistrée par le jeu dans le profil, '' si absente. */
export function profilePassphrase(gameDir: string): string {
  const v = profile(gameDir).get('GameTelemetryPassphrase') ?? ''
  return PASSPHRASE_RE.test(v) ? v : ''
}

/**
 * Options de télémétrie du jeu lues dans le profil. null = profil sans ces options (jeu 4.x, jamais lancé) :
 * c'est alors la variable GRPC_CLIENT_SERVER_ENABLED qui compte (grpcenv.ts).
 */
export interface GameTelemetryOptions {
  enabled: boolean // Game Telemetry
  actions: boolean // Game Telemetry Actions
  debug: boolean // Game Telemetry Debug Info
  local: boolean // Local Services Access = Local Only (absent du profil tant qu'il n'a pas été changé : Local Only)
}
export function gameTelemetryOptions(gameDir: string): GameTelemetryOptions | null {
  const a = profile(gameDir, 3000)
  if (!a.has('GameTelemetryEnabled')) return null
  return {
    enabled: a.get('GameTelemetryEnabled') === '1',
    actions: a.get('GameTelemetryTriggerActions') === '1',
    debug: a.get('GameTelemetryDebugInfo') === '1',
    local: (a.get('LocalServicesAccess') ?? '0') === '0',
  }
}

let lastSrc: PassSrc = 'none'
/** Passphrase à envoyer au jeu : celle du menu, sinon celle du profil. */
export function telemetryPassphrase(gameDir: string): string {
  const manual = config.passphrase
  const value = manual || profilePassphrase(gameDir)
  lastSrc = manual ? 'manual' : value ? 'profile' : 'none'
  return value
}
/** Provenance de la dernière passphrase envoyée (état des écrans : svc.passphrase). */
export const passphraseSrc = (): PassSrc => lastSrc
