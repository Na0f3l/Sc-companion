// Clavier et souris de la fenêtre Bindings : place de chaque touche sur la planche, et ce qui est gravé dessus.
// Le jeu nomme les touches d'après leur place sur un clavier américain : « q » est la touche à droite de Tab, gravée A
// sur un clavier français. L'écran montre la gravure de l'utilisateur, le fichier garde le nom du jeu.
import { shallowRef } from 'vue'
import { splitCombo } from './bindings'

export const KEY = 118 // côté d'une touche
export const KEY_H = 130
const STEP = KEY + 6
const ROW = KEY_H + 6
export interface Key { input: string; x: number; y: number; w: number; h: number }

const KEYS: Key[] = []
const put = (input: string, x: number, y: number, w = 1, h = 1): void =>
  void KEYS.push({ input, x: x * STEP, y: y * ROW, w: w * STEP - 6, h: h * ROW - 6 })
/** Touches qui se suivent ; « nom:largeur » pour une touche plus large */
function row(y: number, x: number, names: string): void {
  for (const n of names.split(' ')) {
    const [name, w] = n.split(':') as [string, string?]
    put(name, x, y, Number(w ?? 1))
    x += Number(w ?? 1)
  }
}
row(0, 0, 'escape')
row(0, 2, 'f1 f2 f3 f4')
row(0, 6.5, 'f5 f6 f7 f8')
row(0, 11, 'f9 f10 f11 f12')
row(1, 0, 'tilde 1 2 3 4 5 6 7 8 9 0 minus equals backspace:2')
row(2, 0, 'tab:1.5 q w e r t y u i o p lbracket rbracket backslash:1.5')
row(3, 0, 'capslock:1.75 a s d f g h j k l semicolon apostrophe enter:2.25')
row(4, 0, 'lshift:2.25 z x c v b n m comma period slash rshift:2.75')
row(5, 0, 'lctrl:1.5')
row(5, 2.75, 'lalt:1.25 space:6.25 ralt:1.25')
row(5, 13.5, 'rctrl:1.5')
const NAV = 15.2
row(0, NAV, 'print scrolllock pause')
row(1, NAV, 'insert home pgup')
row(2, NAV, 'delete end pgdn')
put('up', NAV + 1, 4)
row(5, NAV, 'left down right')
const PAD = 18.4
row(1, PAD, 'numlock np_divide np_multiply np_subtract')
row(2, PAD, 'np_7 np_8 np_9')
put('np_add', PAD + 3, 2, 1, 2)
row(3, PAD, 'np_4 np_5 np_6')
row(4, PAD, 'np_1 np_2 np_3')
put('np_enter', PAD + 3, 4, 1, 2)
row(5, PAD, 'np_0:2 np_period')

export const BOARD_W = Math.round((PAD + 4) * STEP - 6)
const MOUSE_Y = 6 * ROW + 18
export const BOARD_H = MOUSE_Y + 2 * ROW + 84 // dessous : la place des boutons de zoom

// ---- Souris : sous le clavier, de part et d'autre de son dessin ----
const M_W = 2 * STEP - 6
const mouse = (input: string, col: number, line: number): Key => ({ input, x: col, y: MOUSE_Y + line * ROW, w: M_W, h: KEY_H })
const MID = 7.5 * STEP // milieu du dessin
export const MOUSE_AT = { x: MID - 82, y: MOUSE_Y }
const L1 = MID - 110 - M_W
const R1 = MID + 110
KEYS.push(
  mouse('mouse1', L1, 0), mouse('mouse5', L1 - 2 * STEP, 0), mouse('mouse3', L1, 1), mouse('mouse4', L1 - 2 * STEP, 1),
  mouse('mouse2', R1, 0), mouse('mwheel_up', R1 + 2 * STEP, 0), mouse('mwheel_down', R1 + 2 * STEP, 1), mouse('maxis_z', R1, 1),
  mouse('maxis_x', R1 + 4 * STEP, 0), mouse('maxis_y', R1 + 4 * STEP, 1),
)
export { KEYS }
const PLACED = new Set(KEYS.map((k) => k.input))
/** Touches utilisées mais absentes du dessin : ajoutées au bout, à droite de la souris. */
export const extraKeys = (used: Iterable<string>): Key[] =>
  [...used].filter((k) => !PLACED.has(k)).slice(0, 8).map((input, i) => mouse(input, R1 + (6 + 2 * (i >> 1)) * STEP, i % 2))

// ---- Ce qui est gravé ----
const NAMES: Record<string, string> = {
  escape: 'Esc', backspace: 'Backspace', tab: 'Tab', capslock: 'Caps', enter: 'Enter', lshift: 'Shift', rshift: 'Right Shift', lctrl: 'Ctrl', rctrl: 'Right Ctrl', lalt: 'Alt', ralt: 'AltGr', space: 'Space',
  print: 'Print', scrolllock: 'Scroll', pause: 'Pause', insert: 'Insert', delete: 'Del', home: 'Home', end: 'End', pgup: 'PgUp', pgdn: 'PgDn', up: '↑', down: '↓', left: '←', right: '→', numlock: 'Num',
  np_divide: 'Num /', np_multiply: 'Num *', np_subtract: 'Num −', np_add: 'Num +', np_enter: 'Num Enter', np_period: 'Num .',
  mouse1: 'Left click', mouse2: 'Right click', mouse3: 'Wheel click', mouse4: 'Back button', mouse5: 'Forward button', mouse1_2: 'Left + right click', mwheel_up: 'Wheel up', mwheel_down: 'Wheel down',
  maxis_x: 'Move ← →', maxis_y: 'Move ↑ ↓', maxis_z: 'Wheel axis',
}
const CODES: Record<string, string> = { tilde: 'Backquote', minus: 'Minus', equals: 'Equal', lbracket: 'BracketLeft', rbracket: 'BracketRight', backslash: 'Backslash', semicolon: 'Semicolon', apostrophe: 'Quote', comma: 'Comma', period: 'Period', slash: 'Slash' }
const US: Record<string, string> = { tilde: '`', minus: '-', equals: '=', lbracket: '[', rbracket: ']', backslash: '\\', semicolon: ';', apostrophe: "'", comma: ',', period: '.', slash: '/' }
const FR: Record<string, string> = { q: 'A', w: 'Z', a: 'Q', z: 'W', semicolon: 'M', m: ',', comma: ';', period: ':', slash: '!', lbracket: '^', rbracket: '$', apostrophe: 'ù', backslash: '*', minus: ')', tilde: '²' }

const engraved = shallowRef<Record<string, string>>(/^fr(-FR|-BE)?$/i.test(navigator.language) ? FR : {})
/** Gravure réelle : donnée par Chrome et Edge sur le PC ; ailleurs, d'après la langue du navigateur. */
export async function readKeyboard(): Promise<void> {
  const api = (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard
  const map = await api?.getLayoutMap?.().catch(() => null)
  if (!map?.size) return
  const found: Record<string, string> = {}
  for (const c of 'abcdefghijklmnopqrstuvwxyz') found[c] = map.get(`Key${c.toUpperCase()}`) ?? c
  for (const [k, code] of Object.entries(CODES)) found[k] = map.get(code) ?? US[k]!
  for (const k in found) found[k] = found[k]!.length === 1 && found[k] !== 'ß' ? found[k]!.toUpperCase() : found[k]!
  if (found.apostrophe === 'Ù') found.apostrophe = 'ù'
  engraved.value = found
}
export const keyName = (input: string): string => engraved.value[input] ?? NAMES[input] ?? US[input] ?? (input.startsWith('np_') ? `Num ${input.slice(3)}` : input.length <= 3 ? input.toUpperCase() : input)
/** Nom du jeu, s'il diffère de la gravure : « Q » pour la touche A d'un clavier français. */
export const gameName = (input: string): string | null => {
  const e = engraved.value[input]
  const us = US[input] ?? input.toUpperCase()
  return e && e !== us ? us : null
}

export const MOD_NAME: Record<string, string> = { lalt: 'Alt', ralt: 'AltGr', lshift: 'Shift', rshift: 'R Shift', lctrl: 'Ctrl', rctrl: 'R Ctrl' }
/** Sur une touche, où chaque lettre compte */
export const MOD_SHORT: Record<string, string> = { lalt: 'Alt', ralt: 'Gr', lshift: '⇧', rshift: 'R⇧', lctrl: 'Ctl', rctrl: 'RCtl' }
export function comboName(input: string): string {
  const { key, mods } = splitCombo(input)
  return [...mods.map((m) => MOD_NAME[m]), keyName(key)].join(' + ')
}
