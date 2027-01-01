// Les deux manches gérés par la fenêtre Bindings : VKB Gladiator NXT EVO, le gauche avec l'adaptateur omni-throttle.
// Commandes physiques (numéros vus par le jeu), dessin filaire fait main, et pages (groupes d'actions du jeu).
import type { Side } from './bindings'

// ---- Pages de la fenêtre ----
export interface Page {
  key: string
  label: string
  maps: string[]
  base?: true // mode du vaisseau : les touches de vol restent actives dessous, montrées en retrait
}
const FLIGHT = [
  'spaceship_movement', 'seat_general', 'spaceship_general', 'spaceship_weapons', 'spaceship_missiles', 'spaceship_defensive',
  'spaceship_targeting', 'spaceship_targeting_advanced', 'spaceship_power', 'spaceship_view', 'vehicle_mfd', 'spaceship_hud', 'lights_controller',
  'spaceship_quantum', 'spaceship_docking', 'spaceship_radar', 'spaceship_target_hailing',
]
export const PAGES: Page[] = [
  { key: 'flight', label: 'Flight', maps: FLIGHT },
  { key: 'scan', label: 'Scanning', maps: ['spaceship_scanning'], base: true },
  { key: 'mining', label: 'Mining', maps: ['spaceship_mining'], base: true },
  { key: 'salvage', label: 'Salvage', maps: ['spaceship_salvage'], base: true },
  { key: 'turret', label: 'Turret', maps: ['turret_movement', 'turret_advanced'], base: true },
  { key: 'ground', label: 'Ground vehicle', maps: ['vehicle_driver', 'vehicle_general'] },
  { key: 'eva', label: 'EVA', maps: ['zero_gravity_eva', 'zero_gravity_traversal'] },
  { key: 'foot', label: 'On foot', maps: ['player', 'prone', 'tractor_beam', 'player_choice', 'incapacitated'] },
  { key: 'other', label: 'Other', maps: ['default', 'ui_notification', 'player_input_optical_tracking', 'player_emotes', 'spectator', 'view_director_mode', 'stopwatch', 'mapui', 'hacking'] },
]
export const BASE_PAGE = PAGES[0]!

// ---- Commandes ----
export interface Slot {
  input: string // nom dans le fichier, après js1_ / js2_
  tag: string // numéro ou axe, affiché devant l'action
  hint: string // sens ou position
  axis?: true
}
export interface Control {
  id: string // repère gravé sur le manche
  name: string
  plain?: true // pas de repère gravé sur le manche : seul le nom est affiché
  slots: Slot[]
  cross?: true // chapeau : cases en croix, dans l'ordre haut, droite, bas, gauche, centre
}
const b = (n: number, hint = ''): Slot => ({ input: `button${n}`, tag: String(n), hint })
const axis = (input: string, tag: string, hint: string): Slot => ({ input, tag, hint, axis: true })
/** Chapeau 4 directions + appui : haut, droite, bas, gauche, centre (numéros VKB qui se suivent). */
const hat = (n: number): Slot[] => [b(n, '↑'), b(n + 1, '→'), b(n + 2, '↓'), b(n + 3, '←'), b(n + 4, '●')]

const A4: Control = { id: 'A4', name: 'Top hat', cross: true, slots: hat(11) }
const A3: Control = { id: 'A3', name: 'Middle hat', cross: true, slots: hat(6) }
const C1: Control = { id: 'C1', name: 'Thumb hat', cross: true, slots: hat(16) }
const A1: Control = {
  id: 'A1', name: 'Ministick', cross: true,
  slots: [
    { input: 'hat1_up', tag: 'POV', hint: '↑' }, { input: 'hat1_right', tag: 'POV', hint: '→' },
    { input: 'hat1_down', tag: 'POV', hint: '↓' }, { input: 'hat1_left', tag: 'POV', hint: '←' },
  ],
}
const MINI: Control = { id: 'A1~', name: 'Ministick, analog', plain: true, slots: [axis('rotx', 'RX', '↔'), axis('roty', 'RY', '↕')] }
const A2: Control = { id: 'A2', name: 'Red button', slots: [b(3)] }
const D1: Control = { id: 'D1', name: 'Pinky button', slots: [b(5)] }
const B1: Control = { id: 'B1', name: 'Side button', slots: [b(4)] }
const SF: Control = { id: 'SF', name: 'Rapid-fire trigger', plain: true, slots: [b(21, '↑'), b(22, '↓')] }
const TR: Control = { id: 'TR', name: 'Main trigger', plain: true, slots: [b(1, '1st'), b(2, '2nd')] }
const STICK: Control = { id: 'XY', name: 'Stick axes', plain: true, slots: [axis('x', 'X', '↔'), axis('y', 'Y', '↕'), axis('rotz', 'Z', '⟳')] }
const F1: Control = { id: 'F1', name: 'Base button', slots: [b(27)] }
const F2: Control = { id: 'F2', name: 'Base button', slots: [b(28)] }
const F3: Control = { id: 'F3', name: 'Base button', slots: [b(29)] }
const EN1: Control = { id: 'En1', name: 'Base encoder', slots: [b(25, '+'), b(26, '−')] }
const EN2: Control = { id: 'En2', name: 'Base encoder', slots: [b(23, '+'), b(24, '−')] }
const WHEEL: Control = { id: 'THR', name: 'Base throttle wheel', slots: [axis('z', 'THR', '↕')] }

// ---- Dessin (repère de 850 × 1075) ----
type Point = readonly [number, number]
/** Forme cliquable d'une commande, et point d'où part le trait vers ses étiquettes. */
export interface Spot { at: Point; r?: number; d?: string; ribs?: string }
/** Étiquettes d'une commande sur la planche : coin haut gauche souhaité (décalé vers le bas si la précédente déborde). */
export interface Place { control: Control; x: number; y: number }
export interface Stick {
  side: Side
  name: string
  origin: Point // place du dessin sur la planche
  columns: Place[][] // de haut en bas
  spots: Record<string, Spot>
  solid: string[] // contours (remplis de la couleur du fond, du plus lointain au plus proche)
  fine: string[] // détails, trait fin
}

// ---- Planche : un panneau par manche, côte à côte ----
export const PANEL = 1160 // largeur d'un panneau
export const HEIGHT = 1010
export const DRAW = 0.72 // échelle du dessin
export const CELL = 158 // largeur d'une case
export const GAP = 4
export const CROSS = 3 * CELL + 2 * GAP
export const SINGLE = 200 // case isolée
const RIGHT_X = PANEL - SINGLE
const at = (control: Control, x: number, y: number): Place => ({ control, x, y })

const wheel = (x: number, y: number, w = 20, h = 46, tilt = 14): Spot => ({
  at: [x, y],
  d: `M${x - w} ${y + tilt - h * 0.5}Q${x - 4} ${y - h - 10} ${x + w} ${y - tilt - h * 0.3}L${x + w * 0.7} ${y + h * 0.6}Q${x - 2} ${y + h + 6} ${x - w * 0.9} ${y + h * 0.8}Z`,
  ribs: [-0.4, -0.12, 0.16, 0.44].map((k) => `M${x - w * 0.9} ${y + h * k + 10}L${x + w * 0.85} ${y + h * k - 4}`).join(''),
})
const key = (x: number, y: number, flip = 1): Spot => ({
  at: [x, y],
  d: `M${x - 22} ${y - 2}L${x + 6 * flip} ${y - 12}L${x + 22} ${y + 1}L${x - 6 * flip} ${y + 12}Z`,
})

// Gâchettes et bouton B1 : invisibles de face, dessinés à part (vue de l'autre côté de la tête). m = 1, ou -1 en miroir.
const inset = (x: number, y: number, m: 1 | -1): { solid: string[]; fine: string[]; spots: Record<string, Spot> } => {
  const p = (dx: number, dy: number): string => `${x + m * dx} ${y + dy}`
  return {
    solid: [
      `M${p(190, -20)}L${p(150, -62)}Q${p(118, -100)} ${p(92, -84)}L${p(24, -20)}Q${p(-14, 18)} ${p(4, 44)}L${p(60, 66)}Q${p(92, 84)} ${p(104, 130)}L${p(190, 150)}`,
    ],
    fine: [`M${p(92, -84)}Q${p(126, -30)} ${p(190, 4)}`, `M${p(60, 66)}Q${p(110, 50)} ${p(190, 70)}`],
    spots: {
      B1: { at: [x + m * 26, y + 16], r: 17 },
      SF: { at: [x + m * 24, y + 76], d: `M${p(14, 54)}Q${p(40, 62)} ${p(44, 82)}L${p(28, 112)}L${p(30, 84)}L${p(4, 66)}Z` },
      TR: { at: [x + m * 76, y + 118], d: `M${p(60, 74)}Q${p(84, 88)} ${p(92, 128)}L${p(108, 168)}L${p(84, 172)}Q${p(66, 140)} ${p(60, 74)}Z` },
    },
  }
}
const insetL = inset(622, 470, 1)
const insetR = inset(196, 540, -1)

export const LEFT: Stick = {
  side: 'L',
  name: 'Gladiator NXT EVO · Omni-throttle',
  origin: [375, 200],
  columns: [
    [at(A4, 0, 8), at(A3, 0, 150), at(C1, 0, 318), at(F2, 120, 545), at(F1, 120, 590), at(F3, 120, 635), at(EN1, 120, 715), at(WHEEL, 120, 795), at(EN2, 120, 850)],
    [at(A1, PANEL - CROSS, 8), at(MINI, RIGHT_X, 250), at(A2, RIGHT_X, 340), at(D1, RIGHT_X, 405), at(B1, RIGHT_X, 490), at(SF, RIGHT_X, 560), at(TR, RIGHT_X, 660), at(STICK, RIGHT_X, 800)],
  ],
  solid: [
    // socle : pied arrière, corps, façade
    'M585 792L745 850Q778 862 768 882L600 918Z',
    'M130 678L330 624Q480 606 548 650Q572 700 602 918L290 998L190 1024Q148 1026 152 990L28 872L46 768Q84 704 130 678Z',
    'M288 996L316 818Q320 804 336 800L546 750Q564 750 568 768L602 918Z',
    'M28 872L72 744Q96 704 130 690L244 764Q220 850 206 972L152 990Z',
    // axe et bras déporté
    'M347 606L402 606L402 676Q374 690 347 676Z',
    'M206 448Q218 480 236 548L314 598Q318 618 345 622L404 622Q428 616 428 590L428 536Q424 512 392 500L322 486L304 462Z',
    // poignée couchée, puis tête
    'M212 300Q204 268 236 260L262 272L282 276L250 312Z',
    'M172 390Q162 326 214 298L380 212Q450 182 552 184L600 240L560 350L500 332Q440 352 402 392Q404 450 362 466L306 470L214 440Q176 430 172 390Z',
    'M552 104Q560 66 604 68Q640 74 690 148Q738 226 736 300Q730 352 690 366Q620 380 552 354L508 334L504 262L548 190Z',
  ],
  fine: [
    'M552 104Q600 96 628 130Q648 170 640 250Q616 330 552 354',
    'M628 130L690 148M640 250Q690 262 736 290',
    'M630 166L640 164L643 186L633 188Z',
    'M452 222L492 214L494 252L458 256Z',
    'M196 348L204 388M206 342L214 384M216 336L224 380M226 330L234 376M236 324L244 372M246 318L254 368',
    'M172 390Q260 420 360 400',
    'M224 274L268 282M222 284L262 292M224 294L254 300',
    'M310 652L376 636L448 660L372 690Z',
    'M262 690L372 634L470 634L528 668Q440 716 348 720Z',
    'M244 764Q360 742 548 650',
    'M130 690Q190 700 244 764',
    'M380 838L546 794L548 824L382 862Z',
    'M392 886L392 938M410 882L410 934M428 878L428 930M446 874L446 926M464 870L464 922M482 866L482 918M500 862L500 914M518 858L518 910M536 854L536 906',
    'M90 812L74 896M128 826L112 912',
    ...insetL.fine,
  ],
  spots: {
    A4: { at: [574, 128], r: 27 },
    A3: { at: [521, 222], r: 25 },
    A1: { at: [587, 246], r: 21 },
    'A1~': { at: [587, 246], r: 0 },
    A2: { at: [533, 311], r: 22 },
    C1: { at: [385, 368], r: 28 },
    D1: { at: [398, 428], d: 'M390 404Q410 424 392 450L380 458Q392 430 390 404Z' },
    XY: { at: [374, 640], r: 13 },
    F2: key(137, 692),
    F1: key(180, 716),
    F3: key(221, 746),
    En1: wheel(64, 790, 18, 40),
    THR: wheel(106, 826),
    En2: wheel(152, 852),
    ...insetL.spots,
  },
}
LEFT.solid.push(...insetL.solid)

export const RIGHT: Stick = {
  side: 'R',
  name: 'Gladiator NXT EVO',
  origin: [235, 200],
  columns: [
    [at(A1, 0, 8), at(MINI, 0, 250), at(A2, 0, 340), at(D1, 0, 405), at(B1, 0, 490), at(SF, 0, 560), at(TR, 0, 660), at(STICK, 0, 800)],
    [at(A4, PANEL - CROSS, 8), at(A3, PANEL - CROSS, 150), at(C1, PANEL - CROSS, 318), at(F3, RIGHT_X - 90, 545), at(F1, RIGHT_X - 90, 590), at(F2, RIGHT_X - 90, 635), at(EN2, RIGHT_X - 90, 715), at(WHEEL, RIGHT_X - 90, 795), at(EN1, RIGHT_X - 90, 850)],
  ],
  solid: [
    'M190 796L52 850Q30 862 44 886L174 918Z',
    'M744 816L808 846Q834 860 814 882L736 898Z',
    'M214 744L238 666L330 634Q470 620 600 654L684 700Q732 760 748 862L548 986L552 1020Q548 1048 498 1046L424 1010L174 918Z',
    'M174 918L192 784Q196 768 214 770L374 830Q398 840 406 862L456 990L424 1010Z',
    'M456 990L446 800Q450 776 474 768L632 700Q690 690 712 730Q738 780 748 862L548 986Z',
    'M378 620L440 620L440 694Q408 708 378 694Z',
    // gâchette principale, qui dépasse sous la tête
    'M228 262L244 272L244 318L232 320Z',
    'M496 530L530 534Q548 546 538 572L508 584Z',
    'M246 276L346 190L408 268Q446 300 460 380L494 532Q522 580 500 612L470 626L350 626L292 582Q288 560 304 540L304 500Q330 470 320 400Q304 320 246 276Z',
    'M108 172Q148 92 214 46Q296 22 366 82L372 130L338 192L330 236L262 272Q196 270 160 248Q104 216 108 172Z',
  ],
  fine: [
    'M190 74Q270 48 366 84M190 74Q166 120 196 214L262 272',
    'M108 172Q140 190 196 214',
    'M252 66L270 64L272 72L254 74Z',
    'M408 268Q436 400 478 596',
    'M304 500L394 524Q408 530 404 546L386 606',
    'M470 486L486 484M472 498L488 496M474 510L490 508M476 522L492 520',
    'M286 690L368 648L510 656L482 708L400 726Z',
    'M238 666L330 690Q400 760 474 768M600 654L510 700',
    'M216 812L350 852L348 880L214 840Z',
    'M206 858L206 906M222 863L222 912M238 868L238 918M254 873L254 924M270 878L270 930M286 883L286 936M302 888L302 942M318 893L318 948M334 898L334 954',
    'M612 800L622 912M668 776L682 884',
    ...insetR.fine,
  ],
  spots: {
    A4: { at: [328, 95], r: 25 },
    A3: { at: [308, 172], r: 25 },
    A1: { at: [243, 126], r: 21 },
    'A1~': { at: [243, 126], r: 0 },
    A2: { at: [245, 213], r: 21 },
    C1: { at: [325, 365], r: 28 },
    D1: { at: [306, 522], d: 'M304 500L318 504L312 544L296 546Q304 524 304 500Z' },
    XY: { at: [409, 646], r: 13 },
    F3: key(630, 718, -1),
    F1: key(574, 740, -1),
    F2: key(517, 776, -1),
    En2: wheel(698, 812),
    THR: wheel(644, 848),
    En1: wheel(582, 882),
    ...insetR.spots,
  },
}
RIGHT.solid.push(...insetR.solid)

export const STICKS: readonly Stick[] = [LEFT, RIGHT]
export const SIDE_NAME: Record<Side, string> = { L: 'Left stick', R: 'Right stick' }
