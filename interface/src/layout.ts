// Panneau Command : rangement des touches choisi par l'utilisateur (mode Edit). Fonctions pures, sans Vue.
// Gardé par le service (cfg.layout), donc commun au PC et au téléphone. Une touche peut être dans plusieurs rubriques.
export const PAGE_MAX = 14 // touches par rubrique : 2 lignes de 7 sur un téléphone en paysage
export const BASE_MAX = 7 // essentiels : au-delà, illisible en portrait
export const PAGES_MAX = 16
export const LABEL_MAX = 14

export interface Rubric {
  id: string
  label: string
  icon: string
  seated?: boolean // true : aux commandes ; false : à pied ; absent : les deux
  modes: string[] // modes du vaisseau qui ouvrent cette rubrique ; un mode n'en ouvre qu'une
  keys: string[] // actions du jeu, dans l'ordre
}
export interface Layout {
  base: string[] // essentiels : petite rangée du bas
  off: string[] // modes de la barre et emotes masqués
  pages: Rubric[]
}
/** Où est une touche : les essentiels, ou une rubrique (id). */
export type Zone = string
export const BASE_ZONE: Zone = '#base'

const names = (v: unknown, max: number): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string'))].slice(0, max) : [])

/** Rangement reçu du service ; null s'il est absent ou illisible. Les champs douteux sont corrigés. */
export function parseLayout(raw: string): Layout | null {
  try {
    const l = JSON.parse(raw) as Partial<Layout> | null
    if (!l || !Array.isArray(l.pages)) return null
    const seen = new Set<string>()
    const pages: Rubric[] = []
    for (const p of l.pages.slice(0, PAGES_MAX) as Partial<Rubric>[]) {
      if (typeof p?.id !== 'string' || seen.has(p.id)) continue
      seen.add(p.id)
      pages.push({
        id: p.id,
        label: String(p.label ?? '').slice(0, LABEL_MAX),
        icon: String(p.icon ?? ''),
        ...(typeof p.seated === 'boolean' ? { seated: p.seated } : {}),
        modes: names(p.modes, 10),
        keys: names(p.keys, PAGE_MAX),
      })
    }
    return { base: names(l.base, BASE_MAX), off: names(l.off, 200), pages }
  } catch {
    return null
  }
}

/** Reprise des anciens réglages de l'appareil : favoris dans la rubrique « fav » (et suivantes), touches masquées retirées. */
export function fromLegacy(def: Layout, fav: string[], hidden: string[]): Layout {
  const keep = (l: string[]): string[] => l.filter((a) => !hidden.includes(a))
  const pages = def.pages.flatMap((p): Rubric[] => {
    if (p.id !== 'fav') return [{ ...p, keys: keep(p.keys) }]
    const n = Math.max(1, Math.ceil(fav.length / PAGE_MAX))
    return Array.from({ length: n }, (_, i) => ({ ...p, id: i ? `fav${i + 1}` : p.id, label: i ? `${p.label} ${i + 1}` : p.label, keys: fav.slice(i * PAGE_MAX, (i + 1) * PAGE_MAX) }))
  })
  return { base: keep(def.base), off: [...hidden], pages }
}

export const zoneKeys = (l: Layout, zone: Zone): string[] => (zone === BASE_ZONE ? l.base : (l.pages.find((p) => p.id === zone)?.keys ?? []))
export const isFull = (l: Layout, zone: Zone): boolean => zoneKeys(l, zone).length >= (zone === BASE_ZONE ? BASE_MAX : PAGE_MAX)

/** Pose une touche à la place `at` (absent : à la fin), et la retire de `from`. false : plus de place, rien ne change. */
export function place(l: Layout, a: string, zone: Zone, at?: number, from?: Zone): boolean {
  const to = zoneKeys(l, zone)
  if (!to.includes(a) && isFull(l, zone)) return false
  if (from !== undefined && from !== zone) remove(l, a, from)
  remove(l, a, zone) // déjà là : elle change seulement de place
  to.splice(at ?? to.length, 0, a)
  return true
}
export function remove(l: Layout, a: string, zone: Zone): void {
  const keys = zoneKeys(l, zone)
  const i = keys.indexOf(a)
  if (i >= 0) keys.splice(i, 1)
}

/** Place que prend la touche `i` pendant qu'on glisse celle de la place `from` vers la place `to`. */
export function slotOf(i: number, from: number, to: number): number {
  if (i === from) return to
  if (i > from && i <= to) return i - 1
  if (i < from && i >= to) return i + 1
  return i
}

/** Le mode ouvre cette rubrique (et plus une autre), ou plus aucune s'il l'ouvrait déjà. */
export function toggleMode(l: Layout, id: string, mode: string): void {
  for (const p of l.pages) {
    const had = p.modes.includes(mode)
    if (had) p.modes = p.modes.filter((m) => m !== mode)
    else if (p.id === id) p.modes.push(mode)
  }
}
/** Décale une rubrique d'un cran (-1 / +1). */
export function shiftPage(l: Layout, id: string, by: -1 | 1): void {
  const i = l.pages.findIndex((p) => p.id === id)
  if (i < 0 || !l.pages[i + by]) return
  const [p] = l.pages.splice(i, 1)
  l.pages.splice(i + by, 0, p!)
}
