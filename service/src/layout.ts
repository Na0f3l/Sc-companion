// Rangement du panneau Command (rubriques, essentiels), commun à tous les écrans : fait par l'interface
// (interface/src/layout.ts), gardé ici tel quel dans config.json. On vérifie seulement que c'en est bien un.
const MAX = 20_000 // caractères : 16 rubriques pleines en font moins de 10 000

/** '' = jamais rangé ; 'default' = classement d'origine ; sinon le rangement en JSON. */
export function validLayout(v: unknown): v is string {
  if (typeof v !== 'string' || v.length > MAX) return false
  if (v === '' || v === 'default') return true
  try {
    const l = JSON.parse(v) as { base?: unknown; pages?: unknown } | null
    return Array.isArray(l?.base) && Array.isArray(l.pages)
  } catch {
    return false
  }
}
