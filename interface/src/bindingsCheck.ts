// Vérification d'un fichier de touches : actions qui se déclenchent ensemble, touches que l'export du jeu a perdues.
// Le jeu ne dit pas quelles actions sont actives en même temps : règles prudentes, d'où « probable » à l'écran et la
// possibilité de marquer un doublon comme voulu. Sans dépendance à l'interface (testé par `npm test`).
import { assign, boundsOf, bySlot, slotKey, unassign, type Bound, type Catalog, type Device, type Layout, type Press } from './bindings.ts'

export interface CheckPage { key: string; maps: readonly string[] }
export interface Issue {
  id: string // stable : sert à retenir les doublons voulus
  level: 'conflict' | 'shared'
  page: string
  key: string // touche (slotKey)
  press: Press
  actions: Bound[]
}

// Quand l'action a-t-elle un effet ? special : seulement avec un équipement ou une visée à part (bombes, EMP, rayon tracteur).
type Context = 'always' | 'guns' | 'missile' | 'nav' | 'special'
function contextOf(b: Bound): Context {
  if (/_bombing_|_preset_(emp|qid)|^tractor_beam_/.test(b.action)) return 'special'
  if (b.map === 'spaceship_missiles') return 'missile'
  if (b.map === 'spaceship_weapons' || /^v_ads_/.test(b.action)) return 'guns'
  if (/qdrive|jump_request/.test(b.action)) return 'nav'
  return 'always'
}

/** Ces deux actions, sur la même touche, se gênent-elles ? */
export function clash(a: Bound, b: Bound): boolean {
  if (a.press !== b.press) return false
  if (a.map === 'spaceship_power' && b.map === 'spaceship_power') return false // réglages groupés : couper boucliers et armes d'un coup
  const [x, y] = [contextOf(a), contextOf(b)]
  if (x === 'special' || y === 'special') return false
  return x === y || x === 'always' || y === 'always'
}

const ref = (b: Bound): string => `${b.map}/${b.action}`
const issueId = (key: string, press: Press, list: Bound[]): string => `${key}|${press}|${list.map(ref).sort().join(',')}`

export function findIssues(catalog: Catalog, layout: Layout, pages: readonly CheckPage[], device: Device = 'js'): Issue[] {
  const out: Issue[] = []
  for (const page of pages) {
    for (const [key, all] of bySlot(catalog, layout, page.maps, device)) {
      for (const press of ['press', 'long', 'double'] as const) {
        const same = all.filter((b) => b.press === press)
        if (same.length < 2) continue
        // clavier : le jeu partage lui-même beaucoup de touches, seuls les changements du joueur comptent
        const stock = (a: Bound, b: Bound): boolean => device === 'km' && a.isDefault && b.isDefault
        if (same.every((a) => stock(a, a))) continue
        const clashing = same.filter((a) => same.some((b) => b !== a && !stock(a, b) && clash(a, b)))
        const actions = clashing.length ? clashing : same
        out.push({ id: issueId(key, press, actions), level: clashing.length ? 'conflict' : 'shared', page: page.key, key, press, actions })
      }
    }
  }
  return out.sort((a, b) => Number(a.level === 'shared') - Number(b.level === 'shared'))
}

// ---- Touches perdues par l'export ----
/** Actions sans touche dans la configuration active du jeu (actionmaps.xml) : « groupe/action », « groupe/action#kb » pour le clavier, #mo pour la souris. */
export function clearedIn(actionmaps: string): Set<string> {
  const out = new Set<string>()
  for (const [, map, body] of actionmaps.matchAll(/<actionmap name="([^"]+)">([\s\S]*?)<\/actionmap>/g)) {
    for (const [, action, inner] of body!.matchAll(/<action name="([^"]+)">([\s\S]*?)<\/action>/g)) {
      for (const dev of ['js', 'kb', 'mo']) {
        const inputs = [...inner!.matchAll(new RegExp(`input="${dev}\\d+_([^"]*)"`, 'g'))].map((m) => m[1]!.trim())
        if (inputs.length && inputs.every((i) => !i)) out.add(`${map}/${action}${dev === 'js' ? '' : `#${dev}`}`)
      }
    }
  }
  return out
}

/** Touches par défaut encore actives dans le fichier, alors qu'elles ont été retirées dans le jeu. */
export function lostRemovals(catalog: Catalog, layout: Layout, cleared: ReadonlySet<string>, device: Device = 'js'): Bound[] {
  return [...bySlot(catalog, layout, catalog.maps.map((m) => m.n), device).values()].flat().filter((b) => b.isDefault && cleared.has(ref(b) + (b.dev === 'js' ? '' : `#${b.dev}`)))
}

const MFD = 'vehicle_mfd'
/** Touches MFD d'un fichier (le jeu les efface parfois en chargeant un profil). */
export const mfdOf = (catalog: Catalog, layout: Layout): Bound[] => [...bySlot(catalog, layout, [MFD]).values()].flat()

// ---- Corrections ----
export const removeAll = (layout: Layout, list: readonly Bound[]): Layout => list.reduce((l, b) => unassign(l, b.map, b.action, b.dev), layout)

/** Met l'action sur cette touche (bindings.ts, assign), en libérant ses touches actuelles du même appareil. */
export function give(catalog: Catalog, layout: Layout, map: string, action: string, js: number, input: string): Layout {
  const a = catalog.maps.find((m) => m.n === map)?.a.find((x) => x.n === action) ?? { n: action }
  return assign(layout, map, action, js, input, js ? [] : boundsOf(layout, map, a, 'km'))
}

/** Reprend les touches MFD d'un autre fichier, attributs compris. */
export function restoreMfd(layout: Layout, from: Layout): Layout {
  const old = from.maps.get(MFD)
  if (!old) return layout
  return { ...layout, maps: new Map(layout.maps).set(MFD, new Map([...(layout.maps.get(MFD) ?? []), ...old])) }
}

/** Actions que gênerait celle-ci, une fois posée sur cette touche. */
export function clashesAt(catalog: Catalog, layout: Layout, maps: readonly string[], map: string, action: string, js: number, input: string): { self: Bound; others: Bound[] } | null {
  const list = bySlot(catalog, give(catalog, layout, map, action, js, input), maps, js ? 'js' : 'km').get(slotKey(js, input)) ?? []
  const self = list.find((b) => b.map === map && b.action === action)
  const others = self ? list.filter((b) => b !== self && clash(self, b)) : []
  return self && others.length ? { self, others } : null
}
