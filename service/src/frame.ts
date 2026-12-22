// Ajustements d'une trame à plat avant diffusion aux écrans (index.ts).
//
// - header.* (numéro de trame, heure du jeu) : change à chaque trame et ne sert à aucun écran. Le garder
//   enverrait un message aux écrans à chaque tick, même quand rien d'autre ne bouge : retiré.
// - Contrat suivi (actor.state.tracked_contract) : le jeu envoie `revision` dans chaque trame, mais les détails
//   (titre, donneur, objectif, progression…) une seule fois par révision (doc CIG, confirmé en capture : 4 envois
//   en 4 min). Sans cache, la tuile se viderait à la trame suivante. On garde les derniers détails reçus et on les
//   remet tant que la révision ne change pas.
//   Révision absente alors que le personnage existe (actor présent) = plus de contrat suivi : cache vidé. Sans
//   section actor (chargement, menu), on ne conclut rien.
import type { Flat } from './flat.ts'

const C = 'actor.state.tracked_contract.'
const DETAILS = C + 'details.'
let contract: { rev: string | number | boolean; details: Flat } | null = null

/** Modifie la trame à plat sur place et la renvoie. */
export function prepareFrame(fl: Flat): Flat {
  let actor = false
  const details: Flat = {}
  let hasDetails = false
  for (const k in fl) {
    if (k.startsWith('header.')) delete fl[k]
    else if (k.startsWith('actor.')) {
      actor = true
      if (k.startsWith(DETAILS)) {
        details[k] = fl[k]!
        hasDetails = true
      }
    }
  }
  const rev = fl[C + 'revision']
  if (rev === undefined) {
    if (actor) contract = null
    return fl
  }
  if (hasDetails) contract = { rev, details }
  else if (contract && contract.rev === rev) Object.assign(fl, contract.details)
  return fl
}

/** Pour les tests : oublier le contrat gardé. */
export function resetFrameCache(): void {
  contract = null
}
