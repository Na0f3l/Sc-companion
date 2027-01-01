// Bindings : lecture, modification et écriture d'un fichier de touches exporté par Star Citizen (layout_*_exported.xml).
// Sans dépendance à l'interface ni au navigateur (testé par `npm test`).
//
// Le fichier ne contient que les écarts avec les touches par défaut du jeu :
//  - action absente du fichier : touche par défaut (catalogue, public/data/bindings.json) ;
//  - input="js2_ " (rien après le _) : touche retirée ;
//  - input="js2_button4" : joystick n° 2, bouton 4. multiTap="2" ou activationMode="double_tap" : double appui.
// Tout ce qu'on ne modifie pas (appareils, courbes, inversions, clavier…) est réécrit tel quel.

// ---- Catalogue des actions (scripts/bindings-catalog.mjs) ----
export type Press = 'press' | 'double' | 'long'
export interface CatalogAction {
  n: string // nom dans le fichier
  l?: string // libellé du jeu
  k?: 'double' | 'long' // mode d'appui prévu par le jeu
  j?: string // touche joystick par défaut
  x?: 1 // axe analogique
  b?: string // touche clavier par défaut (« lalt+g » ; plusieurs : « enter|np_enter »)
  m?: string // touche souris par défaut
  d?: 1 // double appui, au clavier seulement
  o?: 1 // variante réservée à la souris
}
export interface CatalogMap { n: string; l: string; a: CatalogAction[] }
export interface Catalog { gameVersion: string; maps: CatalogMap[] }

// ---- Fichier ----
type Rebinds = string[] // attributs de chaque <rebind>, tels quels
export interface Layout {
  head: string // tout ce qui précède le premier <actionmap>
  maps: Map<string, Map<string, Rebinds>>
  tail: string
  eol: string
}

const attr = (s: string, name: string): string => s.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? ''
const inputOf = (rebind: string): string => attr(rebind, 'input')
const squash = (s: string): string => s.replace(/>\s+</g, '><').trim()

/** Lit un fichier exporté. Lève une erreur (message affichable) s'il n'est pas exactement compris : jamais de perte à l'écriture. */
export function parseLayout(xml: string): Layout {
  const src = xml.replace(/^\uFEFF/, '')
  if (/<ActionProfiles[\s>]/.test(src)) throw new Error("This is the game's own actionmaps.xml. Export your bindings from the game's keybinding menu and use that file.")
  if (!/^\s*(<\?xml[^>]*>\s*)?<ActionMaps[\s>]/.test(src)) throw new Error('This is not a Star Citizen bindings file.')
  const first = src.search(/[ \t]*<actionmap[\s>]/)
  const end = src.lastIndexOf('</actionmap>')
  const close = src.lastIndexOf('</ActionMaps>')
  if (close < 0) throw new Error('This bindings file is incomplete.')
  const maps: Layout['maps'] = new Map()
  const from = first < 0 ? src.slice(0, close).trimEnd().length : first
  const to = first < 0 ? from : end + '</actionmap>'.length
  for (const [, name, body] of src.slice(from, to).matchAll(/<actionmap name="([^"]+)">([\s\S]*?)<\/actionmap>/g)) {
    const actions = maps.get(name!) ?? new Map<string, Rebinds>()
    for (const [, action, inner] of body!.matchAll(/<action name="([^"]+)">([\s\S]*?)<\/action>/g)) {
      actions.set(action!, [...inner!.matchAll(/<rebind ([^>]*?)\s*\/>/g)].map((m) => m[1]!))
    }
    maps.set(name!, actions)
  }
  const layout: Layout = { head: src.slice(0, from), maps, tail: src.slice(to), eol: src.includes('\r\n') ? '\r\n' : '\n' }
  if (squash(writeLayout(layout)) !== squash(src)) throw new Error('This bindings file has parts SC Companion does not understand, so it was not opened.')
  return layout
}

export function writeLayout({ head, maps, tail, eol }: Layout): string {
  const lines: string[] = []
  for (const [map, actions] of maps) {
    lines.push(` <actionmap name="${map}">`)
    for (const [action, rebinds] of actions) {
      lines.push(`  <action name="${action}">`, ...rebinds.map((r) => `   <rebind ${r}/>`), '  </action>')
    }
    lines.push(' </actionmap>')
  }
  const body = lines.join(eol)
  return head + (body && !/\n[ \t]*$/.test(head) ? eol : '') + body + tail
}

/** Nom du profil, celui que le jeu affiche dans sa liste. */
export const profileName = (l: Layout): string => attr(l.head.match(/<ActionMaps\s[^>]*>/)?.[0] ?? '', 'profileName')

/** Caractères acceptés dans un nom de profil : sûrs dans le XML comme dans un nom de fichier. */
export const cleanName = (s: string): string => s.replace(/[^\p{L}\p{N}_ .()-]/gu, '_').trim()
/** Même fichier sous un autre nom de profil ; le jeu l'écrit à deux endroits. */
export function renameProfile(l: Layout, name: string): Layout {
  const clean = cleanName(name)
  if (!clean || clean === cleanName(profileName(l))) return l
  const set = (tag: string, attribute: string): string => {
    const re = new RegExp(`(\\s${attribute}=")[^"]*"`)
    return re.test(tag) ? tag.replace(re, (_, start: string) => `${start}${clean}"`) : tag.replace(/>$/, ` ${attribute}="${clean}">`)
  }
  const head = l.head.replace(/<ActionMaps\s[^>]*>/, (t) => set(t, 'profileName')).replace(/<CustomisationUIHeader\s[^>]*[^/]>/, (t) => set(t, 'label'))
  return { ...l, head }
}

// ---- Manches ----
export type Side = 'L' | 'R'
export type Sides = Record<Side, number> // numéro de joystick (js1, js2) de chaque manche

/** Quel joystick est à gauche ? D'après le nom VKB (« Gladiator EVO L / R »), sinon droite = 1, gauche = 2. */
export function detectSides(l: Layout): Sides {
  const found: Partial<Sides> = {}
  for (const [tag] of l.head.matchAll(/<options\s[^>]*type="joystick"[^>]*>/g)) {
    const side = attr(tag, 'Product').match(/\b([LR])\s*(?:\{|$)/)?.[1] as Side | undefined
    if (side) found[side] ??= Number(attr(tag, 'instance'))
  }
  if (found.L && found.R && found.L !== found.R) return found as Sides
  if (found.L) return { L: found.L, R: found.L === 1 ? 2 : 1 }
  if (found.R) return { R: found.R, L: found.R === 1 ? 2 : 1 }
  return { L: 2, R: 1 }
}

// ---- Touches en vigueur ----
/** Ce que montre la fenêtre : les manches, ou le clavier et la souris (une seule colonne dans le jeu). */
export type Device = 'js' | 'km'
type Dev = 'js' | 'kb' | 'mo' // préfixe dans le fichier : js1_, kb1_, mo1_
export interface Bound {
  dev: Dev
  map: string
  action: string
  label: string
  js: number // joystick ; 0 pour le clavier et la souris
  input: string // button4, hat1_up, x…
  press: Press
  isDefault: boolean // vient du jeu, pas du fichier
  axis: boolean
}

/** v_target_cycle_all_fwd → « Target cycle all fwd », pour une action sans libellé */
export function actionName(n: string): string {
  const s = n.replace(/^(v|pc|pl)_/, '').replace(/_+/g, ' ').trim() || n
  return s.charAt(0).toUpperCase() + s.slice(1)
}
export const labelOf = (a: CatalogAction): string => a.l ?? actionName(a.n)

const RE: Record<Dev, RegExp> = { js: /^js(\d+)_(.*)$/, kb: /^kb(\d+)_(.*)$/, mo: /^mo(\d+)_(.*)$/ }
const DEVS: Record<Device, readonly Dev[]> = { js: ['js'], km: ['kb', 'mo'] }

// ---- Clavier et souris : « lalt+g » = touche et modificateurs ----
export const MODIFIERS = ['lctrl', 'rctrl', 'lshift', 'rshift', 'lalt', 'ralt'] as const
const isMod = (k: string): boolean => (MODIFIERS as readonly string[]).includes(k)
/** La touche principale et ses modificateurs, quel que soit l'ordre (le jeu écrit aussi « f5+lalt »). */
export function splitCombo(input: string): { key: string; mods: string[] } {
  const parts = input.toLowerCase().split('+').filter(Boolean)
  const key = parts.filter((k) => !isMod(k)).at(-1) ?? parts.at(-1) ?? ''
  return { key, mods: MODIFIERS.filter((m) => m !== key && parts.includes(m)) }
}
const normal = (input: string): string => {
  const { key, mods } = splitCombo(input)
  return [...mods, key].join('+')
}
export const isMouse = (input: string): boolean => /^(mouse\d|mwheel_|maxis_)/.test(splitCombo(input).key)
export const isMouseAxis = (input: string): boolean => splitCombo(input).key.startsWith('maxis_')

/** Groupes du catalogue, complétés par les actions du fichier que le catalogue ne connaît pas. */
export function actionsOf(catalog: Catalog, layout: Layout, maps: readonly string[], device: Device = 'js'): CatalogMap[] {
  return maps.flatMap((name) => {
    const known = catalog.maps.find((m) => m.n === name)
    const names = new Set(known?.a.map((a) => a.n))
    const extra = [...(layout.maps.get(name)?.keys() ?? [])].filter((n) => !names.has(n)).map((n): CatalogAction => ({ n }))
    const a = [...(known?.a ?? []).filter((x) => device === 'km' || !x.o), ...extra]
    return a.length ? [{ n: name, l: known?.l ?? actionName(name), a }] : []
  })
}

function bound(rebind: string | undefined, dev: Dev, map: string, a: CatalogAction, byDefault: string): Bound | null {
  const m = rebind === undefined ? null : inputOf(rebind).match(RE[dev])!
  const raw = (m ? m[2]! : byDefault).trim()
  if (!raw) return null
  const input = dev === 'js' ? raw : normal(raw)
  const mode = rebind ? attr(rebind, 'activationMode') : ''
  const double = rebind !== undefined && (Number(attr(rebind, 'multiTap')) > 1 || mode.startsWith('double_tap'))
  const press: Press = double ? 'double' : mode ? (mode.startsWith('delayed_') ? 'long' : 'press') : (a.k ?? (dev === 'kb' && a.d ? 'double' : 'press'))
  return { dev, map, action: a.n, label: labelOf(a), js: dev !== 'js' ? 0 : m ? Number(m[1]) : 1, input, press, isDefault: !m, axis: dev === 'js' ? !!a.x : isMouseAxis(input) }
}

/** Touches d'une action sur cet appareil : celles du fichier, sinon celles du jeu (pour un manche : joystick 1). */
export function boundsOf(layout: Layout, map: string, a: CatalogAction, device: Device = 'js'): Bound[] {
  const rebinds = layout.maps.get(map)?.get(a.n)
  return DEVS[device].flatMap((dev) => {
    const own = rebinds?.filter((r) => RE[dev].test(inputOf(r))) ?? []
    const defaults = (dev === 'js' ? a.j : dev === 'kb' ? a.b : a.m)?.split('|') ?? []
    const list = own.length ? (dev === 'js' ? own.slice(0, 1) : own).map((r) => bound(r, dev, map, a, '')) : defaults.map((d) => bound(undefined, dev, map, a, d))
    return list.filter((b) => b !== null)
  })
}
/** Touche joystick d'une action ; null si aucune. */
export const boundOf = (layout: Layout, map: string, a: CatalogAction): Bound | null => boundsOf(layout, map, a)[0] ?? null

export const slotKey = (js: number, input: string): string => `${js}:${input}`

/** Actions de ces groupes, rangées par touche. */
export function bySlot(catalog: Catalog, layout: Layout, maps: readonly string[], device: Device = 'js'): Map<string, Bound[]> {
  const out = new Map<string, Bound[]>()
  for (const m of actionsOf(catalog, layout, maps, device)) {
    for (const b of m.a.flatMap((a) => boundsOf(layout, m.n, a, device))) {
      const key = slotKey(b.js, b.input)
      const list = out.get(key)
      if (list) list.push(b)
      else out.set(key, [b])
    }
  }
  return out
}

// ---- Modifications : rendent un nouveau Layout (annulation = garder l'ancien) ----
function withAction(l: Layout, map: string, action: string, change: (r: Rebinds) => Rebinds): Layout {
  const actions = new Map(l.maps.get(map))
  actions.set(action, change([...(actions.get(action) ?? [])]))
  return { ...l, maps: new Map(l.maps).set(map, actions) }
}
function setDev(l: Layout, map: string, action: string, dev: Dev, next: (old: string | undefined) => string): Layout {
  return withAction(l, map, action, (rebinds) => {
    const mine = (r: string): boolean => RE[dev].test(inputOf(r))
    const i = rebinds.findIndex(mine)
    const value = next(rebinds[i])
    if (i < 0) return [...rebinds, value]
    // une seule touche par action et par appareil, comme dans le jeu
    return rebinds.flatMap((r, k) => (k === i ? [value] : mine(r) ? [] : [r]))
  })
}
const withInput = (old: string | undefined, input: string): string => (old ?? 'input=""').replace(/(^|\s)input="[^"]*"/, `$1input="${input}"`)

/**
 * Met l'action sur cette touche (elle quitte l'ancienne) ; le double appui éventuel est conservé.
 * js = 0 : clavier ou souris. `old` : touches actuelles de l'action, pour libérer l'autre des deux appareils.
 */
export function assign(l: Layout, map: string, action: string, js: number, input: string, old: readonly Bound[] = []): Layout {
  if (js) return setDev(l, map, action, 'js', (r) => withInput(r, `js${js}_${input}`))
  const dev = isMouse(input) ? 'mo' : 'kb'
  const other = dev === 'mo' ? 'kb' : 'mo'
  return withAction(l, map, action, (rebinds) => {
    const km = rebinds.filter((r) => RE.kb.test(inputOf(r)) || RE.mo.test(inputOf(r)))
    const from = km.find((r) => inputOf(r).match(/_(.*)$/)![1]!.trim())
    return [
      // l'effacement d'abord : si le jeu n'en retient qu'une des deux, c'est la dernière
      ...(old.some((b) => b.dev === other) || km.some((r) => RE[other].test(inputOf(r))) ? [`input="${other}1_ "`] : []),
      withInput(from, `${dev}1_${input}`),
      ...rebinds.filter((r) => !km.includes(r)),
    ]
  })
}

/** Retire la touche de l'action sur cet appareil (y compris celle par défaut du jeu). Les autres appareils restent inchangés. */
export const unassign = (l: Layout, map: string, action: string, dev: Dev = 'js'): Layout =>
  setDev(l, map, action, dev, (old) => `input="${dev}${old ? inputOf(old).match(RE[dev])![1] : 1}_ "`)

/** Double appui, ou l'appui prévu par le jeu. */
export function setDouble(l: Layout, b: Bound, on: boolean): Layout {
  return setDev(l, b.map, b.action, b.dev, () => `input="${b.dev}${b.js || 1}_${b.input}"${on ? ' multiTap="2"' : ''}`)
}
