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
