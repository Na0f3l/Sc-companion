// Route de revente : une liste ordonnée de terminaux, avec ce qu'on y vend. Fonctions pures (testées par
// src/__tests__/route.test.ts) ; la route elle-même est gardée dans settings.market.route.
// Chaque arrêt garde le nom et le lieu du terminal : la route s'affiche (encart compact compris) sans recharger
// les prix. Syntaxe TypeScript « effaçable » uniquement (tests exécutés par Node sans compilation).

export type Form = 'refined' | 'raw'

export interface RouteItem {
  mineral: string
  form: Form
  price: number // aUEC / SCU au moment de l'ajout
  scu: number // 0 = quantité non précisée
}

export interface RouteStop {
  id: string
  terminalId: number
  name: string
  where: string
  items: RouteItem[]
  done: boolean // vente faite
}

let seq = 0
const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}`

/**
 * Ajoute des marchandises à vendre à un terminal. Terminal déjà sur la route : ses marchandises sont complétées
 * (une même marchandise sous la même forme est remplacée : prix et quantité à jour), et il redevient « à faire ».
 * Sinon, un nouvel arrêt en fin de route. Renvoie la nouvelle route (l'ancienne n'est pas modifiée).
 */
export function addToRoute(route: RouteStop[], stop: Omit<RouteStop, 'id' | 'done'>): RouteStop[] {
  const i = route.findIndex((s) => s.terminalId === stop.terminalId)
  if (i < 0) return [...route, { ...stop, items: [...stop.items], id: newId(), done: false }]
  const cur = route[i]!
  const items = [...cur.items]
  for (const it of stop.items) {
    const j = items.findIndex((x) => x.mineral === it.mineral && x.form === it.form)
    if (j < 0) items.push(it)
    else items[j] = it
  }
  const out = [...route]
  out[i] = { ...cur, name: stop.name, where: stop.where, items, done: false }
  return out
}

/** Cette marchandise est-elle déjà prévue à ce terminal ? */
export const inRoute = (route: RouteStop[], terminalId: number, mineral: string, form: Form): boolean =>
  route.some((s) => s.terminalId === terminalId && s.items.some((i) => i.mineral === mineral && i.form === form))

/** Retire une marchandise d'un arrêt ; un arrêt vidé disparaît. */
export function removeItem(route: RouteStop[], stopId: string, index: number): RouteStop[] {
  return route
    .map((s) => (s.id === stopId ? { ...s, items: s.items.filter((_, k) => k !== index) } : s))
    .filter((s) => s.items.length)
}

/** Retire une marchandise d'un terminal (bouton « ✓ Route » recliqué) ; un arrêt vidé disparaît. */
export function removeGood(route: RouteStop[], terminalId: number, mineral: string, form: Form): RouteStop[] {
  return route
    .map((s) => (s.terminalId === terminalId ? { ...s, items: s.items.filter((i) => !(i.mineral === mineral && i.form === form)) } : s))
    .filter((s) => s.items.length)
}

/** Déplace un arrêt (glisser-déposer). Indices hors limites : route inchangée. */
export function move(route: RouteStop[], from: number, to: number): RouteStop[] {
  if (from === to || from < 0 || to < 0 || from >= route.length || to >= route.length) return route
  const out = [...route]
  const [s] = out.splice(from, 1)
  out.splice(to, 0, s!)
  return out
}

/** Revenu estimé d'un arrêt ou de la route (quantités précisées seulement). */
export const stopRevenue = (s: RouteStop): number => s.items.reduce((t, i) => t + (i.scu > 0 ? Math.round(i.scu * i.price) : 0), 0)
export const routeRevenue = (route: RouteStop[], pendingOnly = false): number => route.filter((s) => !pendingOnly || !s.done).reduce((t, s) => t + stopRevenue(s), 0)
