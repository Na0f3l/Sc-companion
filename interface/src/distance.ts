// Comparateur de distances : calculs et repères seuls, sans Vue (testés par src/__tests__/distance.test.ts).
// Tout est en kilomètres. Villes : à vol d'oiseau depuis Paris (grand cercle, calculé) ; planètes : au plus près
// de la Terre, sauf mention contraire (la distance change sans cesse avec leurs orbites).

export interface Landmark {
  name: string
  km: number
}

export const LIGHT_YEAR = 9.4607e12
const AU = 149_597_871

/** Repères réels, du plus petit au plus grand. */
export const LANDMARKS: readonly Landmark[] = [
  { name: 'Football pitch', km: 0.105 },
  { name: 'Eiffel Tower, height', km: 0.33 },
  { name: 'Champs-Élysées, end to end', km: 1.91 },
  { name: 'Mont Blanc, height', km: 4.806 },
  { name: 'Airliner cruising altitude', km: 11 },
  { name: 'Marathon', km: 42.195 },
  { name: 'Paris → Chartres', km: 78 },
  { name: 'Edge of space (Kármán line)', km: 100 },
  { name: 'Paris → Lille', km: 204 },
  { name: 'Paris → London', km: 344 },
  { name: 'Paris → Bordeaux', km: 499 },
  { name: 'Paris → Marseille', km: 660 },
  { name: 'Paris → Rome', km: 1105 },
  { name: 'Paris → Athens', km: 2096 },
  { name: 'Moon, diameter', km: 3475 },
  { name: 'Paris → New York', km: 5837 },
  { name: 'Mars, diameter', km: 6779 },
  { name: 'Paris → Tokyo', km: 9712 },
  { name: 'Earth, diameter', km: 12_742 },
  { name: 'Paris → Sydney', km: 16_960 },
  { name: 'Once around the Earth', km: 40_075 },
  { name: 'Jupiter, diameter', km: 139_820 },
  { name: 'Earth → Moon', km: 384_400 },
  { name: 'Sun, diameter', km: 1_391_400 },
  { name: 'Earth → Venus, at closest', km: 38_000_000 },
  { name: 'Earth → Mars, at closest', km: 55_000_000 },
  { name: 'Earth → Sun', km: AU },
  { name: 'Earth → Mars, on average', km: 225_000_000 },
  { name: 'Earth → Jupiter, at closest', km: 588_000_000 },
  { name: 'Earth → Saturn, at closest', km: 1_200_000_000 },
  { name: 'Earth → Uranus, at closest', km: 2_600_000_000 },
  { name: 'Earth → Neptune, at closest', km: 4_300_000_000 },
  { name: 'One light-day', km: LIGHT_YEAR / 365.25 },
  { name: 'One light-year', km: LIGHT_YEAR },
  { name: 'Sun → Proxima Centauri, nearest star', km: 4.246 * LIGHT_YEAR },
]

/** Unités proposées : celles qu'affiche le jeu. */
export const UNITS = { m: 0.001, km: 1, Mm: 1e3, Gm: 1e6 } as const
export type Unit = keyof typeof UNITS

const SCALES: Record<string, number> = { k: 1e3, thousand: 1e3, mille: 1e3, million: 1e6, millions: 1e6, billion: 1e9, billions: 1e9, bn: 1e9, milliard: 1e9, milliards: 1e9 }
const WORD_UNITS: Record<string, number> = { m: 0.001, km: 1, mm: 1e3, gm: 1e6, au: AU, ua: AU, ly: LIGHT_YEAR, al: LIGHT_YEAR }

/**
 * Nombre tel qu'on l'écrit en anglais ou en français : « 1,500,000 », « 1 500 000 », « 3.5 », « 3,5 ».
 * Une virgule suivie de trois chiffres sépare les milliers (« 1,500 » = 1500), sauf après un zéro (« 0,500 »).
 */
function parseNumber(s: string): number | null {
  const t = s.replace(/[\s'’]/g, '')
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d+)?$/.test(t)) return Number(t.replaceAll(',', ''))
  if (/^[1-9]\d{0,2}(\.\d{3}){2,}(,\d+)?$/.test(t)) return Number(t.replaceAll('.', '').replace(',', '.'))
  if (/^(\d+([.,]\d*)?|[.,]\d+)$/.test(t)) return Number(t.replace(',', '.'))
  return null
}

/** Saisie → kilomètres. L'unité écrite (« 3.5 Gm », « 50 million km », « 2 AU ») passe avant celle choisie. null : illisible. */
export function parseDistance(input: string, unit: Unit): { km: number; typedUnit: boolean } | null {
  const hit = /^([\d.,\s'’]*\d[.,]?)\s*(?:([a-z]+)(?:\s+([a-z]+))?)?$/i.exec(input.trim())
  if (!hit) return null
  const n = parseNumber(hit[1]!)
  if (n === null) return null
  let words = [hit[2], hit[3]].filter((w): w is string => !!w)
  let scale = 1
  // « M » seul = million, « m » seul = mètre
  const s = words[0] === 'M' ? 1e6 : SCALES[words[0]?.toLowerCase() ?? '']
  if (s) {
    scale = s
    words = words.slice(1)
  }
  if (words.length > 1) return null
  const typed = words[0] ? WORD_UNITS[words[0].toLowerCase()] : undefined
  if (words[0] && !typed) return null
  const km = n * scale * (typed ?? UNITS[unit])
  return km > 0 && Number.isFinite(km) ? { km, typedUnit: !!typed } : null
}

const num = (n: number, digits = 3): string => n.toLocaleString('en-US', n >= 1000 ? { maximumFractionDigits: 0 } : { maximumSignificantDigits: digits })

/** « 330 m », « 5,837 km », « 1.39 million km », « 4.25 light-years ». */
export function formatKm(km: number): string {
  if (km < 1) return `${num(km * 1000)} m`
  if (km < 999_500) return `${num(km)} km`
  if (km < 999_500_000) return `${num(km / 1e6)} million km`
  if (km < LIGHT_YEAR / 10) return `${num(km / 1e9)} billion km`
  const ly = num(km / LIGHT_YEAR)
  return `${ly} light-year${ly === '1' ? '' : 's'}`
}

/** Même distance dans l'unité du jeu (Mm, Gm) ; vide en dessous, où le jeu affiche aussi des km. */
export function formatGame(km: number): string {
  if (km < 1000 || km >= LIGHT_YEAR / 10) return ''
  return km < 999_500 ? `${num(km / 1e3)} Mm` : `${num(km / 1e6)} Gm`
}

/** Repère le plus proche, en proportion (échelle logarithmique) et non en kilomètres d'écart. */
export function nearest(km: number): Landmark {
  const gap = (l: Landmark) => Math.abs(Math.log(km / l.km))
  return LANDMARKS.reduce((best, l) => (gap(l) < gap(best) ? l : best))
}

/** « About the same as », « 1.6 × », « 62% of » : se lit devant le nom du repère. */
export function ratioLabel(km: number, ref: number): string {
  const r = km / ref
  if (r >= 0.95 && r <= 1.05) return 'About the same as'
  return r > 1 ? `${num(r, r < 10 ? 2 : 3)} ×` : `${num(r * 100, 2)}% of`
}
