// Mining Signature Finder : calculs seuls, sans Vue ni données (testés par src/__tests__/mining.test.ts).
//
// Un rocher a une signature radar (RS) de base selon son minerai ; un amas de N rochers du même minerai
// affiche N × base. Les multiples sont des repères MATHÉMATIQUES : rien ne garantit qu'un amas de cette
// taille existe dans le jeu, et une correspondance n'est jamais une identification certaine (amas mixtes,
// autres objets…). Taille d'amas plafonnée par rareté (CLUSTER_MAX, données du jeu).
// Syntaxe TypeScript « effaçable » uniquement (pas d'enum) : Node exécute les tests sans compilation.

export const RARITIES = ['legendary', 'epic', 'rare', 'uncommon', 'common'] as const
export type Rarity = (typeof RARITIES)[number]

export interface Signature {
  name: string
  rs: number // signature d'un seul rocher / gisement
  maxRocks?: number // taille d'amas maximale connue (gisements au sol : 25), indépendante du réglage
}
export interface Mineral extends Signature {
  rarity: Rarity
  /** identifiants UEX Corp (prix de revente) : forme raffinée et minerai brut ; null = pas vendu sous cette forme */
  uex?: { refined: number | null; raw: number | null }
}

/** Bornes du nombre de rochers affichés / cherchés (réglage « max »). */
export const MAX_ROCKS_MIN = 1
export const MAX_ROCKS_LIMIT = 30
export const MAX_ROCKS_DEFAULT = 6 // = CLUSTER_MAX.common : plus grand amas possible en minage vaisseau

export const clampMax = (n: number): number =>
  Number.isFinite(n) ? Math.min(MAX_ROCKS_LIMIT, Math.max(MAX_ROCKS_MIN, Math.round(n))) : MAX_ROCKS_DEFAULT

/**
 * Plus grand amas possible en minage vaisseau, par rareté. Données du jeu 4.10.3 (Star Citizen Wiki, « clustering »
 * des roches MineableRock_Asteroid… / Surface…) : legendary 2, epic 2-3, rare 2-4, uncommon 3-5, common 4-6.
 * Les multiples plus petits restent affichés : un amas entamé, ou dont une roche est hors de portée, en montre moins.
 */
export const CLUSTER_MAX: Record<Rarity, number> = { legendary: 2, epic: 3, rare: 4, uncommon: 5, common: 6 }

/**
 * Nombre de rochers à afficher / chercher pour une signature : sa taille d'amas propre si elle est connue (gisements au
 * sol : 10 à 25 gemmes, données du jeu), sinon le réglage, plafonné par la rareté si connue.
 */
export const rocksFor = (s: Signature & { rarity?: Rarity }, max: number = MAX_ROCKS_DEFAULT): number =>
  s.maxRocks ?? Math.min(clampMax(max), s.rarity ? CLUSTER_MAX[s.rarity] : MAX_ROCKS_LIMIT)

/**
 * Nombre de valeurs AFFICHÉES (cases, encart, copie) : le réglage « max » décide, sauf taille d'amas propre connue.
 * Les cases au-delà de CLUSTER_MAX restent visibles mais atténuées (likelyMax) ; la recherche inverse, elle,
 * garde le plafond de rareté (rocksFor) pour éviter les fausses correspondances.
 */
export const shownFor = (s: Signature, max: number = MAX_ROCKS_DEFAULT): number => s.maxRocks ?? clampMax(max)

/** Plus grand amas réaliste (rareté connue), sinon pas de limite : au-delà, la case est atténuée. */
export const likelyMax = (s: Signature & { rarity?: Rarity }): number => (s.rarity ? CLUSTER_MAX[s.rarity] : Infinity)

/** Signatures de 1 à max rochers : clusterRS = baseRS × rockCount. */
export function multiples(base: number, max: number = MAX_ROCKS_DEFAULT): number[] {
  if (!Number.isInteger(base) || base <= 0) return []
  const n = clampMax(max)
  return Array.from({ length: n }, (_, i) => base * (i + 1))
}

export interface Match<T extends Signature> {
  item: T
  rocks: number
}

/**
 * Recherche inverse : chaque signature dont `rs` est un multiple entier exact, entre 1 et max rochers.
 * Plusieurs résultats possibles (ex. 19200 = 6 × 3200 = 5 × 3840) : tous sont rendus, du plus petit amas
 * au plus grand. Entrée invalide (non entière, ≤ 0) : aucun résultat.
 */
export function identify<T extends Signature & { rarity?: Rarity }>(rs: number, list: readonly T[], max: number = MAX_ROCKS_DEFAULT): Match<T>[] {
  if (!Number.isInteger(rs) || rs <= 0) return []
  const out: Match<T>[] = []
  for (const item of list) {
    if (!Number.isInteger(item.rs) || item.rs <= 0 || rs % item.rs !== 0) continue
    const rocks = rs / item.rs
    if (rocks >= 1 && rocks <= rocksFor(item, max)) out.push({ item, rocks })
  }
  return out.sort((a, b) => a.rocks - b.rocks || a.item.name.localeCompare(b.item.name))
}

/**
 * Lit une signature tapée par le joueur : « 12810 », « 12 810 », « 12,810 », « 12.810 », « RS 12810 ».
 * Les séparateurs ne sont acceptés qu'entre groupes de 3 chiffres (« 12.5 » est refusé, pas lu 125).
 * Renvoie null si ce n'est pas un entier positif.
 */
export function parseSignature(input: string): number | null {
  const s = input.trim().replace(/^rs\s*:?\s*/i, '').replace(/\s*rs$/i, '').trim()
  if (!/^\d+$/.test(s) && !/^\d{1,3}(?:[   ,.'’]\d{3})+$/.test(s)) return null
  const n = Number(s.replace(/\D/g, ''))
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

/** Une ligne à coller dans Discord ou le chat du jeu : « Iron RS: 4270, 8540, 12810, 17080 ». */
export const clipboardLine = (s: Signature & { rarity?: Rarity }, max: number = MAX_ROCKS_DEFAULT): string => `${s.name} RS: ${multiples(s.rs, shownFor(s, max)).join(', ')}`

export const clipboardText = (list: readonly (Signature & { rarity?: Rarity })[], max: number = MAX_ROCKS_DEFAULT): string =>
  list.map((s) => clipboardLine(s, max)).join('\n')

/** Tri alphabétique (copie). */
export const byName = <T extends Signature>(list: readonly T[]): T[] => [...list].sort((a, b) => a.name.localeCompare(b.name))

/** Groupes par rareté, du plus rare au plus commun, alphabétiques dans chaque groupe ; groupes vides omis. */
export function byRarity<T extends Mineral>(list: readonly T[]): { rarity: Rarity; items: T[] }[] {
  return RARITIES.map((rarity) => ({ rarity, items: byName(list.filter((m) => m.rarity === rarity)) })).filter((g) => g.items.length)
}
