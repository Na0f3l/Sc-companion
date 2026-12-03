// Alerte crash au sol : distance d'arrêt du vaisseau comparée à la hauteur au-dessus du sol.
//
// Relevé sur capture (Constellation Mk V, 2026-11-24) :
//  - l'altitude radar n'est réelle que sous ~500 m (premières valeurs vues : 435 et 489 m) ;
//  - au-delà, le jeu renvoie à la place l'altitude (au-dessus du niveau zéro de la planète), à 1-3 m près :
//    ce n'est PAS la hauteur au-dessus du sol (sol réel à 980 et 1450 m d'altitude sur la capture) ;
//  - l'ancien calcul (altitude radar ÷ vitesse de descente) prenait donc l'altitude pour la hauteur et
//    prévenait 2 à 3 s avant l'impact.
//
// DEPUIS LE 2026-12-03 : HAUTEUR D'ALERTE selon la vitesse verticale (warnHeight), fixée par l'utilisateur :
// 20 m/s → 40 m, 200 m/s → 1 km, 1000 m/s → ~20 km. Forme d'une distance de freinage : 1,67 × v + v² / 60
// (60 = 2 × 30 m/s², vaisseau de référence), le second terme modulé par le freinage vertical du vaisseau
// (lourd : prévenu plus tôt ; agile : plus tard). Orange sous cette hauteur, rouge sous la moitié.
// Descendre lentement ne sonne qu'au ras du sol ; foncer vers le sol prévient tôt.
//
// Ancien calcul (distance d'arrêt seule, gardé pour le rouge) :
//  - distance d'arrêt = vitesse de descente × temps de réaction + v² / (2 × décélération) ;
//  - décélération = poussée verticale du vaisseau (G « Up » de SPViewer, voir ships.ts) moins la gravité,
//    comptée à 1 g (la plupart des planètes) : un Gladius freine à ~8,9 g, une Mk V à ~1 g seulement ;
//  - radar valide : « Descent too fast » (orange) quand la distance d'arrêt dépasse 1 / 1,6 de la hauteur,
//    puis « Crash imminent » (rouge) quand elle dépasse la hauteur ;
//  - radar hors de portée : « Descent too fast » (orange) quand la distance d'arrêt dépasse la hauteur estimée :
//    altitude − sol le plus haut possible, soit le sol vu au dernier passage sous 500 m + 50 m de relief ;
//    sol jamais vu : pas d'alerte (blindSink). Jamais moins que la portée du radar (450 m).
//    Rejoué sur les captures Mk V : orange 15 et 22 s avant l'impact, rouge à l'apparition du sol.
// Train sorti ou vaisseau posé : aucune alerte (atterrissage voulu).
//
// Rase-mottes (2026-12-03, alertes en continu en minage « low fly ») : la vitesse verticale du jeu est mesurée
// par rapport au niveau zéro de la planète (vérifié sur captures : elle suit la variation d'altitude). Suivre
// une pente qui descend donne donc −30 m/s sans jamais se rapprocher du sol. Radar valide : la vitesse
// d'approche retenue est la PLUS FAIBLE de la descente et du rapprochement réel du sol (hauteur radar qui
// baisse) : il faut descendre ET se rapprocher du sol. Pente qui descend : rapprochement ~0 ; bosse survolée :
// descente ~0 ; vraie chute : les deux.
import { computed } from 'vue'
import { FLI, NO_VALUE, VEH, bool, has, num, str } from './telemetry'
import { shipInfo } from './ships'

const G = 9.81
const PLANET_G = 1 // gravité supposée (prudent : les lunes sont plus faibles)
const DEFAULT_UP_G = 3 // vaisseau inconnu de ships.json
const RADAR_MAX = 600 // m : au-dessus, une altitude radar égale à l'altitude est la valeur de repli du jeu
const RADAR_RANGE = 450 // m : hauteur à laquelle le sol apparaît au radar (prudent)
const MIN_SINK = 10 // m/s : en dessous, approche ou manœuvre près du sol, pas une chute
// Vol « calme » (rase-mottes, minage) : vitesse sous CALM_SPEED ET pas de plongée (rapprochement du sol sous
// DIVE_SINK) → pas de « Pull up » ni d'alerte de collision dans l'atmosphère (le voyant COLL du jeu s'allume sans
// cesse près du relief). Crash / descente : temps avant impact adapté à la vitesse (leadTime). Le but est de prévenir
// le pilote distrait qui arrive vite sur une planète, pas de harceler celui qui vole bas (demandé le 2026-12-03,
// deux fois). La vitesse seule ne suffit pas : sur les captures, les vrais piqués (Mk V écrasée) se faisaient
// entre 160 et 280 m/s, mais en descendant de 130 à 260 m/s.
export const CALM_SPEED = 300
const DIVE_SINK = 50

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
// L'orange doit tenir SUSTAIN_MS avant de s'afficher : une bosse, un rocher ou un creux survolé ne suffit pas.
// Le rouge n'attend pas (vraie chute : chaque dixième de seconde compte).
const SUSTAIN_MS = 700
const SKIM_SPEED = CALM_SPEED // rase-mottes rapide, alerte quand le sol est à moins de skimLead s

/**
 * Réglages des alertes, tolérants à la prise de risque (ancien profil « Ace pilot », seul gardé depuis le
 * 2026-11-27 : on part du principe que tout le monde pilote serré).
 *  - reaction : réaction du pilote + montée en poussée (annulée si le pilote freine déjà, voir trackBraking) ;
 *  - boost : décélération calculée avec le boost (G « Up » boostés) ;
 *  - terrainMax : altitude du sol supposée tant qu'on ne l'a pas vu (à ajuster selon les planètes) ;
 *  - terrainMargin : relief possible au-dessus du sol vu en dernier ;
 *  - skimLead : préavis de l'alerte rase-mottes (s) ;
 *  - blindSink : « Descent too fast » même quand le sol n'a jamais été vu (hauteur supposée via terrainMax).
 * Réglé après essais en Mk V et Gladius (2026-11-24).
 */
const P = { reaction: 0.3, boost: true, terrainMax: 1000, terrainMargin: 50, skimLead: 0.8, blindSink: false }

// Train sorti ou en cours de sortie. Attention : tous les états contiennent « DEPLOYMENT »
// (VEHICLE_COMPONENT_DEPLOYMENT_STATE_RETRACTED…) : on teste la fin du nom.
export const gearDown = () => /_(DEPLOYED|DEPLOYING)$/.test(str(`${VEH}flight.state.gear`))

/** Hauteur réelle au-dessus du sol (radar), ou null hors de portée / hors planète. */
export function radarHeight(): number | null {
  const k = `${FLI}radar_altitude`
  if (!has(k)) return null
  const r = num(k)
  if (r > NO_VALUE) return null
  if (r > RADAR_MAX && has(`${FLI}altitude`) && Math.abs(r - num(`${FLI}altitude`)) < 10) return null
  return r
}

/** Décélération verticale disponible (m/s²) : poussée « Up » du vaisseau moins la gravité. */
export function brakeAccel(): number {
  const ship = shipInfo(str(`${VEH}class_name`))
  const up = (P.boost ? ship?.gBoost?.[2] : undefined) ?? ship?.g?.[2] ?? DEFAULT_UP_G
  return Math.max(0.3, up - PLANET_G) * G
}

/** Distance (m) pour annuler une vitesse de descente `sink` (m/s), réaction comprise sauf si on freine déjà. */
export function stopDistance(sink: number): number {
  const reaction = braking ? 0 : P.reaction
  return sink * reaction + (sink * sink) / (2 * brakeAccel())
}

const sinkRate = () => -num(`${FLI}vertical_speed_indicator`) // positive en descente

/** Temps avant impact (s) au rythme actuel, radar valide et en descente seulement. */
export function timeToImpact(): number | null {
  const h = radarHeight()
  const sink = sinkRate()
  return h === null || sink <= 0 ? null : h / sink
}

// Altitude du sol vue au dernier passage à portée du radar (oubliée hors atmosphère : autre planète)
let groundAlt: number | null = null
// Vitesse de rapprochement du sol (m/s, lissée) : la hauteur radar qui baisse, ce qui inclut le relief qui
// monte devant le vaisseau (colline survolée vite), pas seulement la descente
let prevH: { h: number; t: number } | null = null
let closing = 0
// Freinage en cours : la descente ralentit nettement (décélération lissée > 30 % du maximum du vaisseau).
// Le pilote a déjà réagi : pas de temps de réaction dans la distance d'arrêt (évite les alertes pendant
// une descente rapide mais maîtrisée).
let prevSink: { v: number; t: number } | null = null
let decel = 0
let braking = false
function trackBraking(): void {
  const t = performance.now()
  const v = sinkRate()
  const dt = prevSink ? (t - prevSink.t) / 1000 : 0
  if (prevSink && dt > 0.05 && dt < 1) decel = decel * 0.7 + ((prevSink.v - v) / dt) * 0.3
  else if (!prevSink || dt >= 1) decel = 0
  if (!prevSink || dt > 0.05) prevSink = { v, t }
  braking = decel > 0.3 * brakeAccel()
}
// Dans l'atmosphère : la densité n'est pas nulle dans l'espace (0,01 relevé le 2026-11-25), d'où un vrai seuil
const inAtmosphere = () => num(`${FLI}atmospheric_density`) >= 0.05

// Vitesse d'approche du sol retenue au dernier calcul (radar valide : min(descente, rapprochement))
let approach = 0

/** Vol bas et lent dans l'atmosphère, sans plongée (rase-mottes, minage) : pas d'alerte de sol ni de collision. */
export const calmFlight = (): boolean => inAtmosphere() && num(`${FLI}speed`) < CALM_SPEED && approach < DIVE_SINK

function track(): void {
  trackBraking()
  if (!inAtmosphere()) groundAlt = null
  const h = radarHeight()
  if (h !== null && has(`${FLI}altitude`)) groundAlt = num(`${FLI}altitude`) - h
  const t = performance.now()
  if (h === null) {
    prevH = null
    closing = 0
    return
  }
  // sol qui (ré)apparaît au radar : on part de la descente (sol supposé plat), le lissage corrige ensuite
  if (!prevH) closing = sinkRate()
  const dt = prevH ? (t - prevH.t) / 1000 : 0
  if (prevH && dt > 0.05 && dt < 1) closing = closing * 0.7 + ((prevH.h - h) / dt) * 0.3
  if (!prevH || dt > 0.05) prevH = { h, t }
}

export type CrashLevel = 'crash' | 'sink' | null

/**
 * Niveau d'alerte, avec hystérésis (retombe quand la marge dépasse 25 % ou la descente ralentit de moitié).
 * Une seule instance (crash) : l'état est partagé par les deux règles d'alertes et l'affichage.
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
    track()
    // radar valide : il faut descendre ET se rapprocher du sol (voir en tête de fichier)
    const h = radarHeight()
    const sink = h !== null ? Math.min(sinkRate(), closing) : sinkRate()
    approach = sink
    if (gearDown() || bool(`${VEH}flight.state.is_landed`) || !has(`${FLI}vertical_speed_indicator`)) return null
    const minSink = level ? MIN_SINK / 2 : MIN_SINK
    if (sink <= minSink) return null
    // hauteur : radar ; hors de portée, estimée d'après le sol vu au dernier passage (sinon : pas d'alerte)
    let height = h
    if (height === null && inAtmosphere() && (groundAlt !== null || P.blindSink)) {
      const ground = groundAlt !== null ? groundAlt + P.terrainMargin : P.terrainMax
      height = Math.max(num(`${FLI}altitude`) - ground, RADAR_RANGE)
    }
    if (height === null) return null
    const k = level ? 1.25 : 1 // hystérésis : il faut 25 % de marge pour que l'alerte retombe
    const warn = warnHeight(sink)
    const next: CrashLevel = height < (warn / 2) * (level === 'crash' ? 1.25 : 1) ? 'crash' : height < warn * k ? 'sink' : null
    // une fois rouge, on ne redescend pas en orange pendant la même chute (le radar peut décrocher un instant)
    return level === 'crash' && next === 'sink' ? 'crash' : next
  }
}
// computed : évalué une seule fois par changement de télémétrie (l'hystérésis dépend de l'appel précédent)
export const crash = computed(crashLevel())

/**
 * Rase-mottes : vitesse de descente faible (sous le seuil de l'alerte crash) mais vaisseau rapide (> 100 m/s) :
 * « Pull up » (orange) quand le sol sera atteint dans moins de skimLead s au rythme de rapprochement réel
 * (hauteur radar qui baisse : descente, ou relief qui monte). Pas la vitesse verticale seule : suivre une pente
 * qui descend n'est pas un danger. Radar valide uniquement.
 */
export const skim = computed(() => {
  if (crash.value) return false // l'alerte crash est déjà là (et met à jour le rapprochement)
  const h = radarHeight()
  if (h === null || gearDown() || bool(`${VEH}flight.state.is_landed`) || calmFlight() || num(`${FLI}speed`) < SKIM_SPEED) return false
  return closing > 3 && h / closing < P.skimLead
})
