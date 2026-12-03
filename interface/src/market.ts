// Calculs du marché (prix de revente UEX Corp) : filtres, tri, revenu estimé, optimisation d'une cargaison.
// Sans Vue ni réseau (testés par src/__tests__/market.test.ts). Données : instantané local (service/src/uex.ts).
// L'ancienneté des prix se juge par rapport à la date de l'instantané (`now` = market.generated) : un instantané
// de deux mois reste utilisable, ses prix ne « vieillissent » pas tous d'un coup.
//
// Prudence sur les données (communautaires, pas l'état du serveur du joueur) :
//  - tout est une ESTIMATION : chiffre d'affaires, pas bénéfice (ni achat, ni raffinage, ni transport déduits) ;
//  - une demande inconnue reste inconnue (null), jamais « illimitée » ;
//  - rien n'est inventé : une offre sans valeur n'est pas complétée.
// Syntaxe TypeScript « effaçable » uniquement : Node exécute les tests sans compilation.

/** [id marchandise, id terminal, prix/SCU, stock signalé, demande prévue, niveau de stock, date (s), source 0 = commerce, 1 = raffinerie] */
export type SellRow = [number, number, number, number | null, number | null, number | null, number | null, 0 | 1]

export interface MarketTerminal {
  name: string | null
  full: string | null
  type: string | null
  system: string | null
  planet: string | null
  moon: string | null
  station: string | null
  city: string | null
  outpost: string | null
  poi: string | null
  live: boolean // disponible dans le jeu selon UEX
  available: boolean
  version: string | null
}

export interface Market {
  source: { name: string; url: string }
  gameVersion: string | null // version du jeu suivie par UEX lors de l'instantané
  generated: number // date de l'instantané (ms)
  status: Record<number, { name: string; short: string }>
  commodities: Record<number, { name: string; code: string | null }>
  terminals: Record<number, MarketTerminal>
  sell: SellRow[]
  places?: Place[] // toutes les destinations du jeu (absent des instantanés d'avant la 0.3.2)
}

/** Destination du jeu : [nom, système, localisation lisible, genre]. */
export type Place = [string, string, string, string]

/**
 * Destinations dont le nom ou la localisation contient tous les mots tapés (casse et accents ignorés), filtrées
 * par système. Les noms qui commencent par la recherche d'abord, puis par ordre alphabétique.
 */
export function searchPlaces(places: Place[], query: string, system = '', limit = 8): Place[] {
  const norm = (x: string) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  const q = norm(query.trim())
  if (!q) return []
  const words = q.split(/\s+/)
  const hits = places.filter((p) => (!system || p[1] === system) && words.every((w) => norm(`${p[0]} ${p[2]} ${p[3]}`).includes(w)))
  const starts = (p: Place) => (norm(p[0]).startsWith(q) ? 0 : 1)
  return hits.sort((a, b) => starts(a) - starts(b) || a[0].localeCompare(b[0])).slice(0, limit)
}

export interface Filters {
  system: string // '' = tous les systèmes
  minPrice: number // aUEC / SCU, 0 = pas de minimum
  maxAgeDays: number // ancienneté maximale du prix, 0 = toutes
  liveOnly: boolean // seulement les terminaux disponibles en jeu (selon UEX)
}
export const DEFAULT_FILTERS: Filters = { system: '', minPrice: 0, maxAgeDays: 0, liveOnly: true }

export interface Offer {
  commodity: number
  terminalId: number
  terminal: MarketTerminal
  price: number
  stock: number | null // dernier stock signalé au terminal (SCU)
  demand: number | null // demande prévue (SCU), null = inconnue
  status: number | null // niveau de stock 1 (vide) … 7 (plein)
  updated: number | null // date du prix (s)
  refinery: boolean // prix de minerai brut d'une raffinerie (ni stock ni demande)
}

/** Niveau de stock « plein » : le terminal risque de ne plus racheter. */
export const STATUS_FULL = 7

const DAY = 86_400

/** Systèmes présents dans les données, triés. */
export function systems(m: Market): string[] {
  return [...new Set(Object.values(m.terminals).map((t) => t.system).filter((s): s is string => !!s))].sort()
}

/** Ligne de localisation lisible : système › planète › lune › station / ville / avant-poste. */
export function where(t: MarketTerminal): string {
  return [t.system, t.planet, t.moon, t.station ?? t.city ?? t.outpost ?? t.poi].filter((x, i, a) => x && a.indexOf(x) === i).join(' › ')
}

function passes(o: Offer, f: Filters, now: number): boolean {
  if (f.system && o.terminal.system !== f.system) return false
  if (f.minPrice > 0 && o.price < f.minPrice) return false
  if (f.liveOnly && !o.terminal.live) return false
  if (f.maxAgeDays > 0 && (o.updated === null || now - o.updated > f.maxAgeDays * DAY)) return false
  return true
}

/** Offres de rachat d'une marchandise, filtrées, de la plus chère à la moins chère. `now` en secondes. */
export function offers(m: Market, commodity: number | null, f: Filters = DEFAULT_FILTERS, now = Date.now() / 1000): Offer[] {
  if (commodity === null) return []
  const out: Offer[] = []
  for (const [c, t, price, stock, demand, status, updated, src] of m.sell) {
    if (c !== commodity) continue
    const terminal = m.terminals[t]
    if (!terminal || !(price > 0)) continue
    const o: Offer = { commodity: c, terminalId: t, terminal, price, stock, demand, status, updated, refinery: src === 1 }
    if (passes(o, f, now)) out.push(o)
  }
  return out.sort((a, b) => b.price - a.price || (b.updated ?? 0) - (a.updated ?? 0))
}

/** Revenu estimé (chiffre d'affaires) : quantité × prix. Quantité invalide → 0. */
export const revenue = (scu: number, price: number): number => (Number.isFinite(scu) && scu > 0 && price > 0 ? Math.round(scu * price) : 0)

// ---- Cargaison ----
export interface CargoItem {
  key: string // identifiant de la ligne (nom + forme), pour l'affichage
  label: string
  commodity: number | null
  scu: number
}

export interface StopLine {
  item: CargoItem
  offer: Offer
  revenue: number
  /** SCU qui risquent de ne pas se vendre : au-delà d'une demande connue, ou tout si le terminal est signalé plein */
  atRisk: number
}

export interface Stop {
  terminalId: number
  terminal: MarketTerminal
  lines: StopLine[]
  missing: CargoItem[] // marchandises que ce terminal ne rachète pas (selon les données)
  revenue: number
  atRiskScu: number
  oldest: number | null // date du prix le plus ancien utilisé
}

function line(item: CargoItem, offer: Offer): StopLine {
  let atRisk = 0
  if (offer.status === STATUS_FULL) atRisk = item.scu
  else if (offer.demand !== null && offer.demand < item.scu) atRisk = item.scu - offer.demand
  return { item, offer, revenue: revenue(item.scu, offer.price), atRisk }
}

const valid = (items: CargoItem[]) => items.filter((i) => i.commodity !== null && Number.isFinite(i.scu) && i.scu > 0)

/**
 * Meilleurs arrêts uniques : pour chaque terminal, ce qu'il rachète de la cargaison et pour combien.
 * Classés par nombre de marchandises acceptées, puis revenu estimé (vendre un maximum en une fois).
 */
export function singleStops(m: Market, items: CargoItem[], f: Filters = DEFAULT_FILTERS, now = Date.now() / 1000): Stop[] {
  const cargo = valid(items)
  const byTerminal = new Map<number, StopLine[]>()
  for (const item of cargo)
    for (const o of offers(m, item.commodity, f, now)) {
      const list = byTerminal.get(o.terminalId) ?? []
      // un même terminal peut avoir deux prix (commerce et raffinerie) : on garde le meilleur
      const same = list.findIndex((l) => l.item.key === item.key)
      if (same < 0) list.push(line(item, o))
      else if (o.price > list[same]!.offer.price) list[same] = line(item, o)
      byTerminal.set(o.terminalId, list)
    }
  const stops: Stop[] = []
  for (const [terminalId, lines] of byTerminal) {
    const terminal = m.terminals[terminalId]!
    const dates = lines.map((l) => l.offer.updated).filter((d): d is number => d !== null)
    stops.push({
      terminalId,
      terminal,
      lines,
      missing: cargo.filter((i) => !lines.some((l) => l.item.key === i.key)),
      revenue: lines.reduce((s, l) => s + l.revenue, 0),
      atRiskScu: lines.reduce((s, l) => s + l.atRisk, 0),
      oldest: dates.length ? Math.min(...dates) : null,
    })
  }
  return stops.sort((a, b) => b.lines.length - a.lines.length || b.revenue - a.revenue)
}

// ---- Mise en forme ----
export const aUEC = (n: number): string => Math.round(n).toLocaleString('en-US')

/** Ancienneté lisible d'une date (s) : « 12 min », « 3 h », « 5 d ». */
export function age(updated: number | null, now = Date.now() / 1000): string {
  if (updated === null) return 'unknown'
  const s = Math.max(0, now - updated)
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`
  if (s < DAY) return `${Math.round(s / 3600)} h`
  return `${Math.round(s / DAY)} d`
}
