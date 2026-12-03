// Route : une liste ordonnée d'arrêts. Arrêts de vente (un terminal, ce qu'on y vend), arrêts de minage (un lieu,
// les minerais à y chercher, ajoutés depuis « Where to mine ») et simples destinations (« Add destination », sans rien). Fonctions pures (testées par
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
  kind?: 'mine' | 'sell' | 'visit' // absent = vente (routes enregistrées avant les arrêts de minage)
  terminalId: number // 0 pour un arrêt de minage
  name: string
  where: string
  items: RouteItem[]
  done: boolean // vente faite / minage fait
}

export const isMine = (s: RouteStop): boolean => s.kind === 'mine'
export const isVisit = (s: RouteStop): boolean => s.kind === 'visit'
// un arrêt vidé de ses marchandises disparaît ; une simple destination n'en a jamais
const kept = (s: RouteStop): boolean => s.items.length > 0 || isVisit(s)

let seq = 0
const newId = () => `${Date.now().toString(36)}${(seq++).toString(36)}`

/**
 * Ajoute des marchandises à vendre à un terminal. Terminal déjà sur la route : ses marchandises sont complétées
 * (une même marchandise sous la même forme est remplacée : prix et quantité à jour), et il redevient « à faire ».
 * Sinon, un nouvel arrêt en fin de route. Renvoie la nouvelle route (l'ancienne n'est pas modifiée).
 */
export function addToRoute(route: RouteStop[], stop: Omit<RouteStop, 'id' | 'done'>): RouteStop[] {
  const i = route.findIndex((s) => !isMine(s) && !isVisit(s) && s.terminalId === stop.terminalId)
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
  route.some((s) => !isMine(s) && !isVisit(s) && s.terminalId === terminalId && s.items.some((i) => i.mineral === mineral && i.form === form))

/** Retire une marchandise d'un arrêt ; un arrêt vidé disparaît. */
export function removeItem(route: RouteStop[], stopId: string, index: number): RouteStop[] {
  return route
    .map((s) => (s.id === stopId ? { ...s, items: s.items.filter((_, k) => k !== index) } : s))
    .filter(kept)
}

/** Retire une marchandise d'un terminal (bouton « ✓ Route » recliqué) ; un arrêt vidé disparaît. */
export function removeGood(route: RouteStop[], terminalId: number, mineral: string, form: Form): RouteStop[] {
  return route
    .map((s) => (!isMine(s) && !isVisit(s) && s.terminalId === terminalId ? { ...s, items: s.items.filter((i) => !(i.mineral === mineral && i.form === form)) } : s))
    .filter(kept)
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

// ---- Arrêts de minage (un lieu, identifié par son nom et sa position) ----
const sameSpot = (s: RouteStop, name: string, where: string) => isMine(s) && s.name === name && s.where === where

/** Ce minerai est-il déjà prévu à ce lieu de minage ? */
export const inMineRoute = (route: RouteStop[], name: string, where: string, mineral: string): boolean =>
  route.some((s) => sameSpot(s, name, where) && s.items.some((i) => i.mineral === mineral))

/**
 * Ajoute un minerai à chercher à un lieu. Lieu déjà sur la route : le minerai le rejoint (et l'arrêt redevient
 * « à faire »). Sinon, nouvel arrêt après le dernier arrêt de minage, donc avant les ventes : on mine, puis on vend.
 */
export function addMineStop(route: RouteStop[], spot: { name: string; where: string; mineral: string }): RouteStop[] {
  const item: RouteItem = { mineral: spot.mineral, form: 'raw', price: 0, scu: 0 }
  const i = route.findIndex((s) => sameSpot(s, spot.name, spot.where))
  if (i >= 0) {
    const cur = route[i]!
    const out = [...route]
    out[i] = { ...cur, items: cur.items.some((x) => x.mineral === spot.mineral) ? cur.items : [...cur.items, item], done: false }
    return out
  }
  let at = 0
  route.forEach((s, k) => {
    if (isMine(s)) at = k + 1
  })
  const out = [...route]
  out.splice(at, 0, { id: newId(), kind: 'mine', terminalId: 0, name: spot.name, where: spot.where, items: [item], done: false })
  return out
}

/** Retire un minerai d'un lieu de minage ; un arrêt vidé disparaît. */
export function removeMine(route: RouteStop[], name: string, where: string, mineral: string): RouteStop[] {
  return route
    .map((s) => (sameSpot(s, name, where) ? { ...s, items: s.items.filter((i) => i.mineral !== mineral) } : s))
    .filter(kept)
}

// ---- Simples destinations (un lieu du jeu, rien à y faire de prévu) ----
const sameVisit = (s: RouteStop, name: string, where: string) => isVisit(s) && s.name === name && s.where === where

/** Cette destination est-elle déjà sur la route ? */
export const inVisits = (route: RouteStop[], name: string, where: string): boolean => route.some((s) => sameVisit(s, name, where))

/** Ajoute une destination en fin de route (déjà présente : elle redevient « à faire »). */
export function addVisit(route: RouteStop[], place: { name: string; where: string }): RouteStop[] {
  if (inVisits(route, place.name, place.where)) return route.map((s) => (sameVisit(s, place.name, place.where) ? { ...s, done: false } : s))
  return [...route, { id: newId(), kind: 'visit', terminalId: 0, name: place.name, where: place.where, items: [], done: false }]
}
