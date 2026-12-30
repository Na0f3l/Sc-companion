// Flash « touché » : l'interface passe au rouge d'un coup puis revient à la normale en 0,2 s.
//
// Sources surveillées (une seule suffit) :
//  - personnage : la santé baisse d'au moins 0,5 point ;
//  - vaisseau   : la coque (vehicle.state.health, 0 → 1) baisse ;
//  - vaisseau   : le bouclier (shields.level, 0 → 1) baisse en SCM, générateurs allumés. En NAV les boucliers
//                 se vident d'eux-mêmes, ce n'est pas un impact (même règle que ShipShields.vue).
// Plus de flash sur le voyant HIT : il arrive en retard et se rallume sans coup reçu (relevé en jeu le 2026-12-21).
// Il sert encore, avec les baisses ci-dessus, à confirmer les alertes de composants endommagés (hitRecently).
//
// Le flash pose un attribut data-hit sur <html> ; les couleurs sont dans styles/base.scss.
// Sous un feu nourri, au plus un flash toutes les 0,3 s pour qu'il reste visible.
import { watch } from 'vue'
import { ACT, VEH, annunciator, bool, has, num, str } from './telemetry'
import { alertEnabled } from './settings'

const FLASH_MS = 200
const MIN_GAP_MS = 300
let last = 0
let timer: ReturnType<typeof setTimeout> | undefined

// Voile rouge plein écran, par-dessus l'interface recolorée : quasi opaque d'un coup, puis s'efface vite.
// Créé une seule fois ; seule son opacité est animée (carte graphique, aucun recalcul de la page).
const VEIL_OPACITY = 0.7
const VEIL_MS = 250
let veil: HTMLDivElement | null = null
function veilFlash(): void {
  if (!veil) {
    veil = document.createElement('div')
    Object.assign(veil.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '200',
      pointerEvents: 'none', // ne bloque jamais l'écran
      background: '#ff2a1f',
      opacity: '0',
    })
    document.body.appendChild(veil)
  }
  veil.getAnimations().forEach((a) => a.cancel())
  veil.animate([{ opacity: VEIL_OPACITY }, { opacity: 0 }], { duration: VEIL_MS, easing: 'cubic-bezier(0.2, 0, 0.6, 1)' })
}

export function flash(): void {
  const now = performance.now()
  if (now - last < MIN_GAP_MS) return
  last = now
  veilFlash()
  const root = document.documentElement
  clearTimeout(timer)
  // 1. rouge instantané (sans transition)
  delete root.dataset.hitFade
  root.dataset.hit = '1'
  // 2. l'image suivante : on retire le rouge AVEC transition → retour aux couleurs normales en 0,2 s
  //    (deux requestAnimationFrame : garantit que le rouge a bien été affiché une fois)
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      root.dataset.hitFade = '1'
      delete root.dataset.hit
      timer = setTimeout(() => delete root.dataset.hitFade, FLASH_MS + 50)
    }),
  )
}

// Dernier coup reçu (instant), noté même si le flash est coupé dans le menu : sert à valider les alertes
// de composants qui ne viennent que de dégâts (voir alerts.ts)
let lastHit = -Infinity
/** Vrai si on a pris un coup il y a moins de `ms` (ou si le voyant HIT est allumé en ce moment). */
export const hitRecently = (ms: number): boolean => rank(str(`${VEH}annunciators.hit`)) > 0 || performance.now() - lastHit < ms

// Dégâts détectés : flash seulement si l'alerte est activée dans le menu (le test, lui, passe toujours)
function onHit(): void {
  lastHit = performance.now()
  if (alertEnabled('hit')) flash()
}

// Valeur numérique qui baisse d'au moins `min` → flash, si `when()` le permet. Absente = rien (le jeu ne
// l'envoie pas, ou on change de contexte : pas de faux flash en sortant d'un vaisseau ou au chargement).
function onDrop(key: string, min: number, when: () => boolean = () => true): void {
  watch(
    () => (has(key) ? num(key) : null),
    (now, before) => {
      if (now !== null && before !== null && before !== undefined && before - now >= min && when()) onHit()
    },
  )
}

// SCM depuis au moins 1 s, générateurs de bouclier allumés depuis au moins 3 s : un passage en NAV, une coupure
// ou un rallumage des boucliers font varier le niveau sans aucun coup reçu. master_mode s'il est envoyé, sinon
// le voyant du drive quantique (éteint en SCM), comme l'écran Flight.
const SCM_SETTLE_MS = 1000
const SHIELD_SETTLE_MS = 3000
let scmSince = 0
let shieldsSince = 0
const inScm = (): boolean => {
  const m = str(`${VEH}master_mode.mode`)
  return m ? m.endsWith('SCM') : has(`${VEH}annunciators.qdrv`) && annunciator('qdrv') === 'off'
}
const shieldsOn = (): boolean => bool(`${VEH}power.shield_generators`)
watch(
  inScm,
  (scm) => (scmSince = scm ? performance.now() : 0),
  { immediate: true },
)
watch(
  shieldsOn,
  (on) => (shieldsSince = on ? performance.now() : 0),
  { immediate: true },
)
/** Une baisse de bouclier est-elle un coup reçu ? Aussi pour l'éclair des faces (ShipShields.vue).
 *  Mode et générateurs relus ici : le passage en NAV et la première baisse arrivent souvent dans le même envoi, et le
 *  bouclier peut être traité avant que scmSince / shieldsSince soient remis à zéro (faux flash, relevé le 2026-12-30). */
export const shieldHitPossible = (): boolean => {
  if (!inScm() || !shieldsOn()) return false
  const now = performance.now()
  return !!scmSince && now - scmSince >= SCM_SETTLE_MS && !!shieldsSince && now - shieldsSince >= SHIELD_SETTLE_MS
}

onDrop(`${ACT}vitals.health.current`, 0.5) // santé du personnage : 0 → 100
// vaisseau : 0 → 1. Un coup d'Arrow ≈ -3,3 % de bouclier (capture du 2026-12-19) ; la coque bouge moins par
// coup : tout recul au-delà du bruit de calcul compte
onDrop(`${VEH}shields.level`, 0.005, shieldHitPossible)
onDrop(`${VEH}health`, 0.001)

// Voyant HIT : plus de flash (en retard, faux allumages), mais encore une preuve de coup pour hitRecently
const rank = (s = '') => (s.includes('MAJOR') ? 2 : s.includes('MINOR') ? 1 : 0)
watch(
  () => rank(str(`${VEH}annunciators.hit`)),
  (r, before) => {
    if (r === 0 && before > 0) lastHit = performance.now() // il s'éteint après le dernier coup : la fenêtre part d'ici
  },
)
