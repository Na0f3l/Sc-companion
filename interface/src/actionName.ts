// Panneau Command : actions que le jeu accepte mais que l'appli ne connaît pas (nouveautés d'un patch, variantes on / off).

/** Mêmes règles que DANGER dans service/src/actions.ts, qui exige la confirmation. */
const DANGER = /eject|self_destruct|emergency_exit|jettison/
const CAUTION = /^v_(power_set\w*_off|ifcs_core_off)$/ // coupe le vaisseau en vol
// répondent OK sans rien faire en 5.0
const DEAD = /_all_door(s|locks)$/

export const isDead = (a: string): boolean => DEAD.test(a)
export const guardOf = (a: string): 'danger' | 'caution' | undefined => (DANGER.test(a) ? 'danger' : CAUTION.test(a) ? 'caution' : undefined)
/** v_ifcs_gravity_compensation_off → « Gravity compensation off » */
export function nameOf(a: string): string {
  const s = a.replace(/^v_/, '').replace(/^(ifcs|weapon)_/, '').replace(/_/g, ' ').trim() || a
  return s.charAt(0).toUpperCase() + s.slice(1)
}
