// Alerte de descente rapide vers le sol : hauteur au-dessus du sol comparée à une hauteur d'alerte qui
// dépend de la vitesse de descente.
//
// L'altitude radar du jeu N'EST PAS FIABLE près du sol (2026-12-04, minage rase-mottes) : elle passe sous 0
// et approche 0 alors que le vaisseau est encore à ~200 m du sol. Elle déclenchait des « Crash imminent » en
// continu. Décision de l'utilisateur : plus aucune alerte près du sol (sous MIN_HEIGHT, au pilote de faire
// attention) ; le danger proche est signalé par le voyant PROX du jeu (alerts.ts). On ne garde que l'alerte
// pour une descente rapide de loin (ex. 1000 m/s à moins de 10-20 km du sol).
//
// Hauteur au-dessus du sol :
//  - radar, quand il renvoie une vraie hauteur (0 à ~500 m ; au-delà, le jeu renvoie l'altitude à la place) ;
//  - sinon estimée : altitude − (sol vu au dernier passage à portée du radar + 50 m de relief) ;
//    sol jamais vu sur cette planète : sol supposé à 1000 m d'altitude.
//
// HAUTEUR D'ALERTE selon la vitesse de descente (warnHeight, fixée par l'utilisateur le 2026-12-03) :
// 20 m/s → 40 m, 200 m/s → 1 km, 1000 m/s → ~20 km. Forme d'une distance de freinage : 1,67 × v + v² / 60
// (60 = 2 × 30 m/s², vaisseau de référence), le second terme modulé par le freinage vertical du vaisseau
// (lourd : prévenu plus tôt ; agile : plus tard). « Descent too fast » (orange) sous cette hauteur,
// « Crash imminent » (rouge) sous la moitié. Avec le plancher de 400 m, seules les descentes de plus de
// ~80 m/s peuvent sonner.
// Train sorti ou vaisseau posé : aucune alerte (atterrissage voulu).
import { computed } from 'vue'
import { FLI, NO_VALUE, VEH, bool, has, num, str } from './telemetry'
import { shipInfo } from './ships'

const G = 9.81
const PLANET_G = 1 // gravité supposée (prudent : les lunes sont plus faibles)
const DEFAULT_UP_G = 3 // vaisseau inconnu de ships.json
const RADAR_MAX = 600 // m : au-dessus, une altitude radar égale à l'altitude est la valeur de repli du jeu
const MIN_HEIGHT = 400 // m : en dessous, aucune alerte (hauteur trop imprécise, voir en tête)
const TERRAIN_MAX = 1000 // m : altitude du sol supposée tant qu'on ne l'a pas vu
const TERRAIN_MARGIN = 50 // m : relief possible au-dessus du sol vu en dernier
const BOOST = true // freinage calculé avec le boost (G « Up » boostés)

// Freinage vertical du vaisseau de référence (m/s²) : celui de la règle 200 m/s → 1 km
const REF_BRAKE = 30

/**
 * Hauteur (m) sous laquelle prévenir, pour une vitesse verticale de descente v (m/s) :
 * 1,67 × v + v² / (2 × freinage), freinage = celui du vaisseau, compté entre 1/3 et 3 fois la référence.
 */
export function warnHeight(v: number): number {
  const brake = Math.min(REF_BRAKE * 3, Math.max(REF_BRAKE / 3, brakeAccel()))
  return (5 / 3) * v + (v * v) / (2 * brake)
}
// L'orange doit tenir SUSTAIN_MS avant de s'afficher ; le rouge n'attend pas.
const SUSTAIN_MS = 700

// Train sorti ou en cours de sortie. Attention : tous les états contiennent « DEPLOYMENT »
// (VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED…) : on teste la fin du nom.
export const gearDown = () => /_(DEPLOYED|DEPLOYING)$/.test(str(`${VEH}flight.state.gear`))

/** Hauteur radar au-dessus du sol (imprécise près du sol, voir en tête), ou null hors de portée / invalide. */
export function radarHeight(): number | null {
  const k = `${FLI}radar_altitude`
  if (!has(k)) return null
  const r = num(k)
  if (r > NO_VALUE || r < 0) return null
  if (r > RADAR_MAX && has(`${FLI}altitude`) && Math.abs(r - num(`${FLI}altitude`)) < 10) return null
  return r
}

/** Décélération verticale disponible (m/s²) : poussée « Up » du vaisseau moins la gravité. */
function brakeAccel(): number {
  const ship = shipInfo(str(`${VEH}class_name`))
  const up = (BOOST ? ship?.gBoost?.[2] : undefined) ?? ship?.g?.[2] ?? DEFAULT_UP_G
  return Math.max(0.3, up - PLANET_G) * G
}

const sinkRate = () => -num(`${FLI}vertical_speed_indicator`) // positive en descente

/** Temps avant impact (s) au rythme actuel, radar valide et en descente seulement (affichage). */
export function timeToImpact(): number | null {
  const h = radarHeight()
  const sink = sinkRate()
  return h === null || sink <= 0 ? null : h / sink
}

// Dans l'atmosphère : la densité n'est pas nulle dans l'espace (0,01 relevé le 2026-11-25), d'où un vrai seuil
const inAtmosphere = () => num(`${FLI}atmospheric_density`) >= 0.05

// Altitude du sol vue au dernier passage à portée du radar (oubliée hors atmosphère : autre planète)
let groundAlt: number | null = null

/** Hauteur au-dessus du sol : radar, sinon estimée (voir en tête) ; null hors atmosphère. */
function height(): number | null {
  if (!inAtmosphere()) {
    groundAlt = null
    return null
  }
  const h = radarHeight()
  if (h !== null) {
    if (has(`${FLI}altitude`)) groundAlt = num(`${FLI}altitude`) - h
    return h
  }
  if (!has(`${FLI}altitude`)) return null
  return num(`${FLI}altitude`) - (groundAlt !== null ? groundAlt + TERRAIN_MARGIN : TERRAIN_MAX)
}

export type CrashLevel = 'crash' | 'sink' | null

/**
 * Niveau d'alerte, avec hystérésis (retombe quand la marge dépasse 25 %).
 * Une seule instance (crash) : l'état est partagé par les règles d'alertes et l'affichage.
 */
function crashLevel(): () => CrashLevel {
  let level: CrashLevel = null
  let pending: { level: CrashLevel; since: number } | null = null // alerte en attente de confirmation
  return () => {
    const raw = rawLevel()
    // passage à l'orange : seulement s'il tient SUSTAIN_MS ; rouge et retombée immédiats
    const rank = (l: CrashLevel) => (l === 'crash' ? 2 : l === 'sink' ? 1 : 0)
    if (rank(raw) <= rank(level) || raw === 'crash') {
      pending = null
      return (level = raw)
    }
    const t = performance.now()
    if (!pending || pending.level !== raw) pending = { level: raw, since: t }
    if (t - pending.since >= SUSTAIN_MS) {
      pending = null
      level = raw
    }
    return level
  }

  // niveau brut, avant confirmation (hystérésis comprise, d'après le niveau affiché)
  function rawLevel(): CrashLevel {
    const h = height()
    if (h === null || h < MIN_HEIGHT) return null
    if (gearDown() || bool(`${VEH}flight.state.is_landed`) || !has(`${FLI}vertical_speed_indicator`)) return null
    const sink = sinkRate()
    if (sink <= 0) return null
    const warn = warnHeight(sink)
    const next: CrashLevel =
      h < (warn / 2) * (level === 'crash' ? 1.25 : 1) ? 'crash' : h < warn * (level ? 1.25 : 1) ? 'sink' : null
    // une fois rouge, on ne redescend pas en orange pendant la même chute
    return level === 'crash' && next === 'sink' ? 'crash' : next
  }
}
// computed : évalué une seule fois par changement de télémétrie (l'hystérésis dépend de l'appel précédent)
export const crash = computed(crashLevel())
