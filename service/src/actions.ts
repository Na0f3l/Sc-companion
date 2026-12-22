// Panneau Command : commandes envoyées au jeu par son interface officielle (TriggerGameAction, 5.0+).
//
// - Rien ne part tout seul : une commande = un appui sur un bouton. Aucune répétition, aucun enchaînement.
// - Désactivé par défaut (config.commands). S'active seulement depuis le PC ; le jeu a aussi sa propre option
//   (Game Telemetry Actions).
// - Seules les actions de la liste du jeu (ListTriggerableActions) sont transmises.
// - Les actions irréversibles exigent confirm: true, envoyé par l'écran après un appui maintenu : un simple appui, ou
//   un bug de l'écran, ne peut pas éjecter le pilote.
import type { Flat } from './flat.ts'
import type { Source } from './sources/source.ts'

// par motif, pour couvrir aussi une variante ajoutée par un patch (mêmes règles : interface/src/actionName.ts)
export const DANGER = /eject|self_destruct|emergency_exit|jettison/
// Bascules dont le jeu n'envoie pas l'état : on retient ici la dernière commande réussie, commune à tous les écrans
// (cmd.<action>). Faite au clavier, une bascule n'est pas vue : l'écran peut corriger l'état (flip).
const TRACKED = ['toggle_flashlight', 'toggleEquipHelmet']
const MIN_GAP_MS = 80 // deux doigts ou un double appui : on n'insiste pas, le jeu limite aussi de son côté
const MAX_HOLD_MS = 3000

/** Statut du jeu sans son préfixe (OK, MAP_INACTIVE, RATE_LIMITED…) ou, côté service : DISABLED, CONFIRM, OFFLINE, ERROR. */
export interface ActionResult {
  status: string
  message?: string
}

export function createCommands(source: Pick<Source, 'actions' | 'trigger'>, enabled: () => boolean, now = Date.now) {
  let last = 0
  const on = new Set<string>()
  const flip = (name: unknown): void => {
    if (typeof name !== 'string' || !TRACKED.includes(name)) return
    if (!on.delete(name)) on.add(name)
  }
  return {
    /** Corrige l'état retenu d'une bascule, sans rien envoyer au jeu. */
    flip,
    /** Jeu fermé : tout est éteint. */
    reset: () => on.clear(),
    flat: (): Flat => Object.fromEntries([...on].map((n) => ['cmd.' + n, true])),
    /** Actions acceptées par le jeu (nom → maintien possible), vide si le jeu n'est pas joignable. */
    async list(): Promise<Record<string, boolean>> {
      if (!enabled()) return {}
      return Object.fromEntries((await source.actions?.()) ?? [])
    },
    async run(name: unknown, holdMs: unknown, confirm: unknown): Promise<ActionResult> {
      if (!enabled()) return { status: 'DISABLED' }
      if (typeof name !== 'string') return { status: 'UNKNOWN_ACTION' }
      if (DANGER.test(name) && confirm !== true) return { status: 'CONFIRM' }
      const t = now()
      if (t - last < MIN_GAP_MS) return { status: 'RATE_LIMITED' }
      last = t
      const known = await source.actions?.()
      if (!known || !source.trigger) return { status: 'OFFLINE' }
      const holdable = known.get(name)
      if (holdable === undefined) return { status: 'UNKNOWN_ACTION' }
      const hold = Number(holdMs)
      const res = await source.trigger(name, holdable && hold > 0 ? Math.min(MAX_HOLD_MS, Math.round(hold)) : 0)
      if (res.status === 'OK') flip(name)
      return res
    },
  }
}
