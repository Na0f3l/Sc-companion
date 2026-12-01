// Craft : calculs sur les blueprints (données : public/data/blueprints.json, service/src/blueprints.ts).
// Fonctions pures, testées par src/__tests__/craft.test.ts. Syntaxe TypeScript « effaçable » uniquement
// (tests exécutés par Node sans compilation).

export interface Material {
  unit: 'scu' | 'unit' // SCU pour une ressource (minerai raffiné), unités pour un objet (gemme…)
  methods: string[] // 'Ship', 'Ground Vehicle', 'FPS', 'Creature' ; vide = inconnu
  where?: string // où le trouver quand le jeu ne donne pas de lieux (missions du jeu)
  from?: string // d'où vient cette indication
}
export interface Blueprint {
  id: string
  name: string
  variant?: string
  type: string
  size: number | null
  time: number // secondes
  free: boolean // disponible d'office
  inputs: [string, number][]
}
/** Lieu de minage (service/src/blueprints.ts, buildSpots) : valeurs du jeu telles que le wiki les donne. */
export interface Spot {
  place: string
  n?: number // lieux identiques regroupés (bases minières)
  parent: string | null
  system: string
  kind: string
  rock: string // type de roche
  main: boolean // le matériau est le principal de la roche
  cluster: [number, number] | null
  spawn: number // % : chance que ce groupe de roches apparaisse ici
  occ: number // % : part de ce type de roche dans le groupe
  bands: [number, number, number, number][] // [qualité min, qualité max, % min, % max] du matériau dans la roche
}
export interface BlueprintData {
  source: { name: string; url: string; license: string; licenseUrl: string }
  gameVersion: string | null
  generated: number
  materials: Record<string, Material>
  blueprints: Blueprint[]
  spots?: Record<string, Spot[]> // absent d'un instantané antérieur aux lieux
}
export interface CraftItem {
  id: string
  qty: number
}

/** Une ligne du total : un matériau, sa quantité pour toute la liste. */
export interface MaterialLine {
  name: string
  qty: number
  unit: 'scu' | 'unit'
  methods: string[]
  ore: string | null // minerai de minage en vaisseau correspondant (src/data/mining.json), s'il y en a un
}

// Matériau du blueprint → minerai du Mining computer, quand les noms diffèrent.
// Vérifié sur le wiki : « Raw Ice » (minage vaisseau, signature 4000) se raffine en « Pressurized Ice ».
const ORE_ALIAS: Record<string, string> = { 'Pressurized Ice': 'Ice' }

/** Nom du matériau (recettes, lieux) pour un minerai du Mining computer : « Ice » → « Pressurized Ice ». */
export const materialOf = (ore: string): string => Object.keys(ORE_ALIAS).find((k) => ORE_ALIAS[k] === ore) ?? ore

/** Minerai de vaisseau correspondant à un matériau (null : pas miné en vaisseau, ou inconnu du Mining computer). */
export function shipOre(name: string, mat: Material | undefined, ores: ReadonlySet<string>): string | null {
  if (!mat?.methods.includes('Ship')) return null
  const n = ORE_ALIAS[name] ?? name
  return ores.has(n) ? n : null
}

const round = (x: number) => Math.round(x * 1e6) / 1e6 // 0.1 + 0.2 = 0.3, pas 0.30000000000000004

/**
 * Total des matériaux et du temps pour une liste (quantité de chaque blueprint), matériaux identiques regroupés.
 * Un blueprint absent des données (retiré par une mise à jour du jeu) est signalé dans `unknown`.
 * Ordre : minerais de vaisseau d'abord, puis le reste ; par nom dans chaque groupe.
 */
export function totals(
  list: readonly CraftItem[],
  data: Pick<BlueprintData, 'blueprints' | 'materials'>,
  ores: ReadonlySet<string> = new Set(),
): { lines: MaterialLine[]; time: number; count: number; unknown: string[] } {
  const byId = new Map(data.blueprints.map((b) => [b.id, b]))
  const sum = new Map<string, number>()
  const unknown: string[] = []
  let time = 0
  let count = 0
  for (const it of list) {
    const q = Number.isFinite(it.qty) ? Math.max(0, Math.floor(it.qty)) : 0
    const b = byId.get(it.id)
    if (!b) {
      unknown.push(it.id)
      continue
    }
    if (!q) continue
    count += q
    time += b.time * q
    for (const [name, n] of b.inputs) sum.set(name, (sum.get(name) ?? 0) + n * q)
  }
  const lines: MaterialLine[] = [...sum].map(([name, qty]) => {
    const mat = data.materials[name]
    return { name, qty: round(qty), unit: mat?.unit ?? 'scu', methods: mat?.methods ?? [], ore: shipOre(name, mat, ores) }
  })
  lines.sort((a, b) => Number(!a.ore) - Number(!b.ore) || a.name.localeCompare(b.name))
  return { lines, time, count, unknown }
}

/** Recherche dans le catalogue : nom, type ou matériau (tous les mots doivent figurer) ; filtre de type exact. */
export function search(list: readonly Blueprint[], query: string, type = ''): Blueprint[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  return list.filter((b) => {
    if (type && b.type !== type) return false
    if (!words.length) return true
    const hay = `${b.name} ${b.variant ?? ''} ${b.type} ${b.size !== null ? `s${b.size}` : ''} ${b.inputs.map((i) => i[0]).join(' ')}`.toLowerCase()
    return words.every((w) => hay.includes(w))
  })
}

/** Ajoute (ou augmente) un blueprint dans la liste. Renvoie une nouvelle liste. */
export function addItem(list: readonly CraftItem[], id: string, qty = 1): CraftItem[] {
  const i = list.findIndex((x) => x.id === id)
  if (i < 0) return [...list, { id, qty }]
  return list.map((x, k) => (k === i ? { id, qty: x.qty + qty } : x))
}

/** Durée lisible : « 45 s », « 9 min », « 1 h 05 min ». */
export function duration(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  if (s < 60) return `${s} s`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min`
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`
}

/** Quantité lisible : « 0.36 SCU », « 7 ». */
export const amount = (qty: number, unit: 'scu' | 'unit'): string =>
  unit === 'scu' ? `${qty.toLocaleString('en-US', { maximumFractionDigits: 2 })} SCU` : qty.toLocaleString('en-US')

/** Moyen d'obtention, en clair. */
export function methodLabel(methods: readonly string[]): string {
  if (!methods.length) return 'Other source'
  const L: Record<string, string> = { Ship: 'Ship mining', 'Ground Vehicle': 'ROC mining', FPS: 'Hand mining', Creature: 'From creatures' }
  return methods.map((m) => L[m] ?? m).join(' · ')
}

// ---- Lieux de minage ----
export type SpotSort = 'odds' | 'concentration' | 'quality'
export interface SpotFilter {
  system: string // '' = tous
  minQuality: number // 0 = toute qualité
  sort: SpotSort
}
/** Chance de tomber sur ce type de roche à cet endroit : spawn × part (les deux probabilités du jeu), en %. */
export const odds = (s: Spot): number => (s.spawn * s.occ) / 100
const mid = (b: Spot['bands'][number]) => (b[2] + b[3]) / 2

/**
 * Lieux filtrés et classés. Avec une qualité minimale, seules restent les tranches de qualité qui peuvent
 * l'atteindre (qualité max ≥ minimum), et les lieux qui en ont une : la chance d'atteindre ce minimum À L'INTÉRIEUR
 * d'une tranche n'est pas calculée (la règle de tirage du jeu n'est pas publiée).
 * Classements : odds = spawn × part × concentration ; concentration = % du matériau dans la roche ; quality = qualité max.
 */
export function spotsFor(list: readonly Spot[] | undefined, f: SpotFilter): Spot[] {
  const out: Spot[] = []
  for (const s of list ?? []) {
    if (f.system && s.system !== f.system) continue
    const bands = f.minQuality ? s.bands.filter((b) => b[1] >= f.minQuality) : s.bands
    if (bands.length) out.push(bands.length === s.bands.length ? s : { ...s, bands })
  }
  const conc = (s: Spot) => Math.max(...s.bands.map(mid))
  const key: Record<SpotSort, (s: Spot) => number> = {
    odds: (s) => odds(s) * conc(s),
    concentration: conc,
    quality: (s) => Math.max(...s.bands.map((b) => b[1])) * 1000 + conc(s),
  }
  return out.sort((a, b) => key[f.sort](b) - key[f.sort](a) || Number(b.main) - Number(a.main) || a.place.localeCompare(b.place))
}

/** Pourcentage lisible : « 10 % », « 28.5 % », « 0.4 % ». */
export const pct = (v: number): string => `${v.toLocaleString('en-US', { maximumFractionDigits: v < 1 ? 2 : 1 })}%`
