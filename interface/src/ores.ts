// Liste des minerais de minage en vaisseau (src/data/mining.json), partagée par Prospecting, Market et Cargo.
import data from '@/data/mining.json'
import type { Mineral, Rarity } from './mining'
import type { OreForm } from './settings'

export const ORES = data.ship as Mineral[]
export const ORE_BY_NAME = new Map(ORES.map((m) => [m.name, m]))
export const RARITY_LABEL: Record<Rarity, string> = { legendary: 'Legendary', epic: 'Epic', rare: 'Rare', uncommon: 'Uncommon', common: 'Common' }

/** Identifiant UEX Corp d'un minerai sous une forme (raffiné / brut) ; null si UEX ne le connaît pas ainsi. */
export const uexId = (name: string, form: OreForm): number | null => ORE_BY_NAME.get(name)?.uex?.[form] ?? null

export const FORM_LABEL: Record<OreForm, string> = { refined: 'Refined', raw: 'Raw ore' }

// ---- Tout ce qui se revend (Market) : minerais de vaisseau, gemmes au sol / ROC, salvage, autres marchandises ----
// Craft et Prospecting n'utilisent que ORES ; ce catalogue sert seulement à Market et à la route.
export type GoodGroup = 'ship' | 'ground' | 'salvage' | 'other'
export interface Good {
  name: string
  group: GoodGroup
  rarity: Rarity | 'other' // couleur (les marchandises hors minage n'ont pas de rareté)
  rs?: number // signature radar d'un rocher (minerais de vaisseau)
  /** ids UEX ; une marchandise sans forme brute n'a que « refined » (vendue telle quelle) */
  uex: { refined: number | null; raw: number | null }
}
export const GROUP_LABEL: Record<GoodGroup, string> = { ship: 'Ship mining', ground: 'Hand & ROC mining', salvage: 'Salvage', other: 'Other commodities' }
/** Le sous-onglet Mine a des lieux pour ce groupe. */
export const minable = (g: Good | undefined): boolean => g?.group === 'ship' || g?.group === 'ground'

// ids UEX Corp (https://api.uexcorp.uk/2.0/commodities), vérifiés le 2026-12-03
const GROUND: [string, number][] = [['Aphorite', 8], ['Beradom', 167], ['Dolivine', 28], ['Feynmaline', 169], ['Glacosite', 168], ['Hadanite', 36], ['Janalite', 46], ['Sadaryx', 200]]
const SALVAGE: [string, number][] = [['Recycled Material Composite', 63], ['Construction Materials', 19], ['Construction Material Salvage', 183], ['Construction Material Rubble', 181], ['Scrap', 67]]

/**
 * Catalogue de Market. « Other commodities » : toutes les autres marchandises rachetées quelque part dans
 * l'instantané UEX (cargaisons de mission, butin, gaz…), d'où `commodities` et `sold` (ids ayant une offre).
 */
export function goodsCatalog(commodities: Record<number, { name: string }> = {}, sold: ReadonlySet<number> = new Set()): Good[] {
  const out: Good[] = ORES.map((o) => ({ name: o.name, group: 'ship', rarity: o.rarity, rs: o.rs, uex: o.uex ?? { refined: null, raw: null } }))
  const single = (group: GoodGroup) => ([name, id]: [string, number]): Good => ({ name, group, rarity: 'other', uex: { refined: id, raw: null } })
  out.push(...GROUND.map(single('ground')), ...SALVAGE.map(single('salvage')))
  const used = new Set(out.flatMap((g) => [g.uex.refined, g.uex.raw]))
  for (const [id, c] of Object.entries(commodities)) {
    const n = Number(id)
    if (!used.has(n) && sold.has(n)) out.push({ name: c.name, group: 'other', rarity: 'other', uex: { refined: n, raw: null } })
  }
  return out
}
