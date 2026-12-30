// Panneau Command : catalogue des boutons, envoi des commandes et réponse du jeu.
// Trajet : bouton → WebSocket → service (service/src/actions.ts, qui vérifie) → TriggerGameAction du jeu.
// Chargé seulement à la première ouverture de Command (avec CommandView).
import { computed, reactive, ref, shallowRef, watch } from 'vue'
import { emoteIcon, type IconName } from './cmdIcons'
import { guardOf, isDead, nameOf } from './actionName'
import { fromLegacy, type Layout, parseLayout, type Rubric } from './layout'
import { settings } from './settings'
import { dataUrl, shipKey, shipsStamp } from './ships'
import { ACT, annunciator, bool, demo, has, num, onReply, operatorMode, sendRaw, str, tm, VEH, WPN, type OperatorMode } from './telemetry'

export type Job = 'mining' | 'salvage' | 'refuel'
export interface Cmd {
  a: string // nom de l'action du jeu
  label: string
  hold?: number // durée d'appui envoyée au jeu (actions « maintenables »)
  // appui long = une seule commande, maintenue plus longtemps par le jeu (grand pas). Seulement pour les actions
  // « maintenables » : pas de répétition pour les autres, CIG demande de ne rien envoyer en boucle ni sur minuterie
  longHold?: number
  guard?: 'caution' | 'danger' // appui maintenu exigé : gênant en vol / irréversible
  guardOn?: boolean // appui maintenu seulement pour éteindre
  icon?: IconName
  on?: () => State // état lu dans la télémétrie
  info?: () => string // valeur du moment, sous le nom ; '' = rien à dire
  mode?: OperatorMode // touche de la barre : ouvre la rubrique de ce mode
  job?: Job // seulement dans un vaisseau de ce métier
  only?: 'scm' | 'nav' // mode du poste possible seulement en SCM ou en NAV : masqué dans l'autre
  light?: boolean // simple voyant : le jeu n'a pas d'action pour ce mode, `a` n'est qu'un identifiant
  tracked?: boolean // état non envoyé par le jeu : dernier état commandé, retenu par le service (cmd.<action>)
}
/** undefined = pas d'état connu pour ce bouton. */
export type State = 'on' | 'off' | 'busy' | undefined
export interface Section {
  title: string
  cmds: Cmd[]
}

// ---- Métier du vaisseau -------------------------------------------------------------
// Rôle de la fiche (« Light Mining », « Heavy Salvage », « Heavy Refueling »…) ; relu après une mise à jour des données.
const roles = shallowRef<Record<string, { role?: string }>>({})
watch(
  shipsStamp,
  async (n) => {
    if (!n) return // ships.json pas encore chargé
    try {
      roles.value = ((await (await fetch(dataUrl('ships-info.json'), { cache: 'no-cache' })).json()) as { ships: Record<string, { role?: string }> }).ships
    } catch {
      /* rôles inconnus : tout reste affiché */
    }
  },
  { immediate: true },
)
/** Vrai si le vaisseau fait ce métier : d'après son rôle, ou s'il est déjà dans ce mode. Rôle inconnu : vrai. */
function fits(job?: Job): boolean {
  if (!job || !seated() || operatorMode() === job) return true
  const role = roles.value[shipKey(str(`${VEH}class_name`)) ?? '']?.role
  return !role || role.toLowerCase().includes(job)
}

// ---- États lus dans le jeu (un champ absent = false, comme dans le protocole) ----
const is = (v: boolean): State => (v ? 'on' : 'off')
const flag = (k: string) => (): State => is(bool(VEH + k))
const ifcs = (k: string) => flag(`flight.settings.${k}.active`) // active = en marche ; enabled = seulement disponible
const mode = (m: OperatorMode) => (): State => is(operatorMode() === m)
const wpn = (k: string) => (): State => is(bool(`${WPN}settings.${k}`))
function deploy(k: string) {
  return (): State => {
    const v = str(`${VEH}flight.state.${k}`)
    return v.endsWith('ING') ? 'busy' : is(v.endsWith('_DEPLOYED'))
  }
}
// SCM / NAV : master_mode, sinon le voyant du drive quantique (allumé en NAV), même règle que l'écran Ship
const master = (nav: boolean) => (): State => {
  const m = str(`${VEH}master_mode.mode`)
  if (m) return is(m.endsWith(nav ? '_NAVIGATION' : '_SCM'))
  return bool(`${VEH}power.powerplants`) ? is((annunciator('qdrv') !== 'off') === nav) : 'off'
}

const quantum = (): State => {
  const q = str(`${VEH}quantum_travel.state`)
  return q.endsWith('_ALIGNING') ? 'busy' : is(q.endsWith('_TRAVELING'))
}

const pct = (v: number): string => `${Math.floor(v * 100)}%`
/** Sous Engage QT : préparation du drive, calibration, temps restant ; prêt : carburant quantique. */
function quantumInfo(): string {
  const q = `${VEH}quantum_travel.`
  const spool = num(q + 'spool_ratio')
  switch (str(q + 'state').replace('QUANTUM_TRAVEL_STATE_', '')) {
    case 'IDLE':
      return spool < 1 ? `Spool ${pct(spool)}` : `Fuel ${pct(num(`${VEH}flight.instruments.quantum_fuel`))}`
    case 'ALIGNING':
      return `Align ${pct(num(q + 'calibration_ratio'))}`
    case 'TRAVELING': {
      const s = Math.max(0, Math.ceil(num(q + 'eta_seconds')))
      return s ? (s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`) : 'In jump'
    }
    case 'COOLDOWN':
      return 'Cooldown'
    default:
      return ''
  }
}
/** Sous Landing gear : hauteur au radar, à l'approche du sol. */
function groundInfo(): string {
  const m = num(`${VEH}flight.instruments.radar_altitude`)
  return m > 0 && m < 200 ? `${Math.round(m)} m` : ''
}

// guard « danger » : même liste que DANGER dans service/src/actions.ts (qui exige la confirmation)
/** Rubrique par défaut. seated : aux commandes / à pied / les deux (absent). */
export interface Page {
  key: string
  label: string
  icon: IconName // remplace le libellé sur téléphone
  seated?: boolean
  modes?: OperatorMode[] // modes qui l'ouvrent ; seulement Mining / Salvage : proposée dans les vaisseaux de ce métier
  cmds: Cmd[]
  extra?: Cmd[] // du même thème, mais posées nulle part au départ : à ajouter dans Edit
}
// Barre toujours visible aux commandes, sur toutes les pages : SCM / NAV et modes du poste
export const BAR: Section[] = [
  {
    title: 'Master mode',
    cmds: [
      { a: 'v_master_mode_set_scm', label: 'SCM', icon: 'scm', on: master(false) },
      { a: 'v_master_mode_set_nav', label: 'NAV', icon: 'nav', on: master(true) },
    ],
  },
  {
    title: 'Operator mode',
    cmds: [
      { a: 'v_set_flight_mode', label: 'Flight', icon: 'wings', on: mode('flight'), mode: 'flight', only: 'nav' },
      { a: 'v_set_guns_mode', label: 'Guns', icon: 'guns', on: mode('combat'), mode: 'combat', only: 'scm' },
      { a: 'light_missile_mode', label: 'Missiles', icon: 'missile', on: mode('missile'), only: 'scm', light: true },
      { a: 'v_set_scan_mode', label: 'Scan', icon: 'scan', on: mode('scanning'), mode: 'scanning' },
      { a: 'v_set_quantum_mode', label: 'QT', icon: 'quantum', on: mode('quantum'), mode: 'quantum', only: 'nav' },
      { a: 'v_set_mining_mode', label: 'Mining', icon: 'mine', on: mode('mining'), mode: 'mining', job: 'mining' },
      { a: 'v_set_salvage_mode', label: 'Salvage', icon: 'salvage', on: mode('salvage'), mode: 'salvage', job: 'salvage' },
      { a: 'v_set_refuel_mode', label: 'Refuel', icon: 'fuel', on: mode('refuel'), mode: 'refuel', job: 'refuel' },
    ],
  },
]
// Touches utiles à tout moment du vol, quel que soit le mode : petite rangée fixe sous chaque page, aux commandes.
// Le reste est propre à un moment : dans la page de son mode, la plus utile d'abord.
export const BASE: Cmd[] = [
  { a: 'v_ifcs_vector_decoupling_toggle', icon: 'decouple', label: 'Decoupled', on: () => is(seated() && !bool(`${VEH}flight.settings.ifcs_coupled.active`)) },
  { a: 'v_ifcs_toggle_gforce_safety', icon: 'gsafe', label: 'G-safe', on: ifcs('ifcs_g_safe') },
  { a: 'v_toggle_landing_system', label: 'Landing gear', icon: 'gear', on: deploy('gear'), info: groundInfo },
  { a: 'v_vtol_toggle', label: 'VTOL', icon: 'vtol', on: deploy('vtol') },
  { a: 'v_lights', label: 'Lights', icon: 'lights', on: flag('lights_enabled') },
  { a: 'v_atc_request', label: 'Call ATC', icon: 'atc' },
]
// Rangement par défaut, et catalogue des touches ; l'utilisateur le modifie dans Edit (layout.ts).
// Un écran par thème, 14 touches au plus : 2 lignes de 7 sur un téléphone en paysage (grid.ts). Emotes à part : elle défile.
export const PAGES: Page[] = [
  { key: 'fav', label: 'Favorites', icon: 'star', cmds: [] }, // vide au départ, à pied comme aux commandes
  {
    key: 'foot',
    label: 'On foot',
    icon: 'person',
    seated: false,
    cmds: [
      { a: 'toggle_flashlight', label: 'Flashlight', icon: 'torch', tracked: true },
      { a: 'toggleEquipHelmet', label: 'Helmet', icon: 'helmet', tracked: true },
      { a: 'visor_wipe', label: 'Wipe visor', icon: 'visor' },
      { a: 'mobiglas', label: 'mobiGlas', icon: 'mobi' },
      { a: 'v_starmap', label: 'Starmap', icon: 'map' },
      { a: 'pc_pit_inventory', label: 'Inventory', icon: 'bag' },
    ],
    extra: [
      { a: 'foip_viewownplayer', label: 'Self view', icon: 'person', hold: 2500 },
      { a: 'foip_cyclechannel', label: 'FOIP channel', icon: 'atc' },
      { a: 'headtrack_enabled', label: 'Head tracking', icon: 'esp' },
      { a: 'headtrack_recenter_device', label: 'Recenter head', icon: 'reset' },
      { a: 'hmd_toggle', label: 'VR headset', icon: 'visor' },
      { a: 'hmd_recenter', label: 'Recenter VR', icon: 'reset' },
      { a: 'hmd_theater_mode_toggle', label: 'VR theater', icon: 'hud' },
    ],
  },
  {
    key: 'ship',
    label: 'Ship',
    icon: 'ship',
    seated: true,
    cmds: [
      // pas de touches Doors / Door locks : en 5.0 le jeu répond OK à v_*_all_doors et v_*_all_doorlocks sans rien faire
      { a: 'v_flightready', label: 'Flight ready', icon: 'ready', guardOn: true, on: () => is(bool(`${VEH}power.powerplants`) && bool(`${VEH}power.engines`)) },
      { a: 'v_power_toggle', label: 'Main power', icon: 'power', guard: 'caution', on: flag('power.powerplants') },
      { a: 'v_power_toggle_thrusters', label: 'Thrusters', icon: 'engine', guard: 'caution', on: flag('power.engines') },
      { a: 'v_power_toggle_shields', label: 'Shields', icon: 'shield', on: flag('power.shield_generators') },
      { a: 'v_power_toggle_weapons', label: 'Weapons', icon: 'weapon', on: flag('power.weapons') },
      { a: 'v_toggle_all_portlocks', label: 'Port locks', icon: 'port' },
      { a: 'v_light_amplification_toggle', label: 'Night vision', icon: 'night', on: flag('flight.settings.flight_light_amplification') },
    ],
    extra: [
      { a: 'v_master_mode_cycle', label: 'SCM / NAV', icon: 'cycle' },
      { a: 'v_operator_mode_cycle_back', label: 'Previous mode', icon: 'back' },
      { a: 'v_operator_mode_cycle_forward', label: 'Next mode', icon: 'forward' },
      { a: 'v_emergency_exit', label: 'Emergency exit', icon: 'exit', guard: 'danger' },
      { a: 'v_eject', label: 'Eject', icon: 'eject', guard: 'danger' },
      { a: 'v_self_destruct', label: 'Self-destruct', icon: 'boom', guard: 'danger' },
    ],
  },
  {
    key: 'travel',
    label: 'Travel',
    icon: 'map',
    seated: true,
    modes: ['quantum'],
    cmds: [
      { a: 'v_toggle_qdrive_engagement', label: 'Engage QT', icon: 'quantum', on: quantum, info: quantumInfo },
      { a: 'v_starmap', label: 'Starmap', icon: 'map' },
      { a: 'v_atc_loading_area_request', label: 'Loading area', icon: 'cargo' },
      { a: 'v_toggle_docking_request', label: 'Docking', icon: 'dock' },
      { a: 'v_transform_cycle', label: 'Transform', icon: 'wings', on: deploy('transformation') },
    ],
    extra: [
      { a: 'v_target_hail', label: 'Hail target', icon: 'e_greet' },
      { a: 'tractor_beam_vehicle_decrease_distance', label: 'Tractor −', icon: 'narrow' },
      { a: 'tractor_beam_vehicle_increase_distance', label: 'Tractor +', icon: 'widen' },
    ],
  },
  {
    key: 'flight',
    label: 'Flight',
    icon: 'wings',
    seated: true,
    modes: ['flight'],
    cmds: [
      { a: 'v_ifcs_proximity_assist_toggle', icon: 'prox', label: 'Proximity', on: ifcs('ifcs_proximity_assist') },
      { a: 'v_ifcs_gravity_compensation_toggle', icon: 'gravity', label: 'Gravity comp.', on: ifcs('ifcs_gravity_compensation') },
      { a: 'v_ifcs_wind_compensation_toggle', icon: 'wind', label: 'Wind comp.', on: ifcs('ifcs_wind_compensation') },
      { a: 'v_ifcs_stability_toggle', icon: 'stability', label: 'Stability', on: ifcs('ifcs_stability') },
      { a: 'v_flight_advanced_hud_toggle', icon: 'hud', label: 'Advanced HUD', on: () => is(bool(`${VEH}flight.settings.advanced_hud_enabled_${master(true)() === 'on' ? 'nav' : 'scm'}`)) },
      { a: 'v_ifcs_speed_limiter_toggle', icon: 'limiter', label: 'Limiter', on: ifcs('ifcs_speed_limiter') },
      { a: 'v_ifcs_speed_limiter_down', icon: 'limitDown', label: 'Limit −', hold: 250, longHold: 1500 },
      { a: 'v_ifcs_speed_limiter_up', icon: 'limitUp', label: 'Limit +', hold: 250, longHold: 1500 },
    ],
    extra: [
      { a: 'v_ifcs_command_toggle', label: 'Command assist', icon: 'sliders', on: ifcs('ifcs_command_behaviour') },
      { a: 'v_ifcs_core_toggle', label: 'IFCS core', icon: 'chip', guardOn: true, on: ifcs('ifcs_core') },
      { a: 'v_ifcs_throttle_swap_mode', label: 'Throttle mode', icon: 'sliders' },
      { a: 'v_ifcs_reset_gmeter_max', label: 'Reset max G', icon: 'reset' },
    ],
  },
  {
    key: 'weapons',
    label: 'Weapons',
    icon: 'guns',
    seated: true,
    modes: ['combat'],
    cmds: [
      { a: 'v_ifcs_toggle_esp', icon: 'esp', label: 'ESP', on: ifcs('ifcs_esp') },
      { a: 'v_weapon_gimbals_state_toggle', icon: 'gimbal', label: 'Gimbal lock', on: wpn('gimbals_locked') },
      { a: 'v_weapon_staggered_fire_toggle', icon: 'stagger', label: 'Staggered fire', on: wpn('staggered_fire') },
      { a: 'v_weapon_pip_toggle_lead_lag', icon: 'lag', label: 'Lag pips', on: wpn('use_lag_pips') },
    ],
    extra: [
      { a: 'v_weapon_pip_combination_type_toggle', label: 'Combined pips', icon: 'guns' },
      { a: 'v_weapon_pip_prec_line_toggle', label: 'Precision lines', icon: 'axis', on: wpn('precision_lines') },
      { a: 'v_weapon_pip_fade_toggle', label: 'Pip fading', icon: 'eye' },
      { a: 'v_weapon_ui_scale_toggle', label: 'Gunsight scale', icon: 'scan' },
    ],
  },
  {
    key: 'turrets',
    label: 'Turrets',
    icon: 'turret',
    seated: true,
    cmds: [
      { a: 'v_enter_remote_turret_1', icon: 'turret', label: 'Turret 1' },
      { a: 'v_enter_remote_turret_2', icon: 'turret', label: 'Turret 2' },
      { a: 'v_enter_remote_turret_3', icon: 'turret', label: 'Turret 3' },
    ],
  },
  {
    key: 'scan',
    label: 'Scan',
    icon: 'scan',
    seated: true,
    modes: ['scanning'],
    cmds: [
      { a: 'v_invoke_ping', icon: 'ping', label: 'Ping', hold: 100 },
      { a: 'v_scanning_trigger_scan', icon: 'scan', label: 'Scan', hold: 2000 },
      { a: 'v_dec_scan_focus_level', icon: 'focusDown', label: 'Focus −' },
      { a: 'v_inc_scan_focus_level', icon: 'focusUp', label: 'Focus +' },
    ],
  },
  {
    key: 'mining',
    label: 'Mining',
    icon: 'mine',
    seated: true,
    modes: ['mining'],
    cmds: [
      { a: 'v_toggle_mining_laser_type', icon: 'laser', label: 'Laser type' },
      { a: 'v_mining_use_consumable1', icon: 'canister', label: 'Consumable 1' },
      { a: 'v_mining_use_consumable2', icon: 'canister', label: 'Consumable 2' },
      { a: 'v_mining_use_consumable3', icon: 'canister', label: 'Consumable 3' },
      { a: 'v_mining_use_permanent_modifier', icon: 'chip', label: 'Modifier' },
      { a: 'v_jettison_volatile_cargo', label: 'Jettison', icon: 'drop', guard: 'danger' },
    ],
  },
  {
    key: 'salvage',
    label: 'Salvage',
    icon: 'salvage',
    seated: true,
    modes: ['salvage'],
    cmds: [
      { a: 'v_salvage_focus_all_heads', icon: 'headAll', label: 'All heads' },
      { a: 'v_salvage_focus_left', icon: 'headLeft', label: 'Left head' },
      { a: 'v_salvage_focus_right', icon: 'headRight', label: 'Right head' },
      { a: 'v_salvage_focus_fracture', icon: 'fracture', label: 'Fracture' },
      { a: 'v_salvage_focus_disintegrate', icon: 'disintegrate', label: 'Disintegrate' },
      { a: 'v_salvage_cycle_modifiers_focused', icon: 'cycle', label: 'Next modifier' },
      { a: 'v_salvage_decrease_beam_spacing', icon: 'narrow', label: 'Spacing −' },
      { a: 'v_salvage_increase_beam_spacing', icon: 'widen', label: 'Spacing +' },
      { a: 'v_salvage_toggle_beam_spacing_axis', icon: 'axis', label: 'Spacing axis' },
      { a: 'v_salvage_toggle_gimbal_mode', icon: 'gimbal', label: 'Gimbal mode' },
      { a: 'v_salvage_reset_gimbal', icon: 'reset', label: 'Reset gimbal' },
    ],
    extra: [
      { a: 'v_salvage_cycle_modifiers_left', label: 'Left modifier', icon: 'cycle' },
      { a: 'v_salvage_cycle_modifiers_right', label: 'Right modifier', icon: 'cycle' },
      { a: 'v_salvage_cycle_modifiers_structural', label: 'Struct. modifier', icon: 'cycle' },
    ],
  },
]

// ---- Actions acceptées par le jeu --------------------------------------------------
/** null = pas encore reçues ; vide = jeu injoignable. */
export const available = ref<Record<string, boolean> | null>(null)
export const askActions = (): boolean => sendRaw({ type: 'actions' })
export const setCommands = (on: boolean): boolean => sendRaw({ type: 'commands', on })

/** Emotes du jeu (emote_wave → Wave) : prises dans sa liste, donc à jour si CIG en ajoute. */
const emote = (a: string): Cmd => ({ a, icon: emoteIcon(a), label: a === 'emote_atease' ? 'At ease' : a.charAt(6).toUpperCase() + a.slice(7).replace(/_/g, ' ') })
const emotes = (): Cmd[] =>
  Object.keys(available.value ?? {})
    .filter((a) => a.startsWith('emote_'))
    .map(emote)

// ---- Rangement ---------------------------------------------------------------------
const CATALOG = new Map([...BASE, ...PAGES.flatMap((p) => [...p.cmds, ...(p.extra ?? [])])].map((c) => [c.a, c]))
/** Toutes les touches connues, par thème d'origine (choix des touches dans Edit). */
export const catalog = (): Section[] =>
  [{ title: 'Essentials', cmds: BASE }, ...PAGES.map((p) => ({ title: p.label, cmds: [...p.cmds, ...(p.extra ?? [])] })), { title: 'Emotes', cmds: emotes() }].filter((s) => s.cmds.length)
// action inconnue de l'appli : touche déduite de son nom (grisée si le jeu ne l'accepte plus)
const other = (a: string): Cmd => ({ a, label: nameOf(a), icon: 'sliders', guard: guardOf(a) })
const IN_BAR = new Set(BAR.flatMap((s) => s.cmds.map((c) => c.a)))
/** Le reste de la liste du jeu : variantes on / off, et nouveautés d'un patch sans attendre une mise à jour de l'appli. */
export const otherActions = (): Cmd[] =>
  Object.keys(available.value ?? {})
    .filter((a) => !CATALOG.has(a) && !IN_BAR.has(a) && !a.startsWith('emote_') && !isDead(a))
    .map(other)
const cmdsOf = (keys: string[]): Cmd[] => keys.map((a) => CATALOG.get(a) ?? (a.startsWith('emote_') ? emote(a) : other(a)))

export const defaultLayout = (): Layout => ({
  base: BASE.map((c) => c.a),
  off: [],
  pages: PAGES.map((p) => ({ id: p.key, label: p.label, icon: p.icon, ...(p.seated === undefined ? {} : { seated: p.seated }), modes: [...(p.modes ?? [])], keys: p.cmds.map((c) => c.a) })),
})
const saved = computed<Layout>(() => {
  const raw = str('cfg.layout')
  return raw === 'default' ? defaultLayout() : (parseLayout(raw) ?? fromLegacy(defaultLayout(), settings.command.fav, settings.command.hidden))
})
/** Rangement en cours de modification (Edit) ; rien n'est enregistré avant Save. null = pas en édition. */
export const draft = ref<Layout | null>(null)
export const layout = computed<Layout>(() => draft.value ?? saved.value)
/** Service d'avant cette fonction (exe pas relancé) : le rangement ne pourrait pas être gardé. */
export const canEdit = (): boolean => demo.value || has('cfg.layout')
export const startEdit = (): void => void (draft.value = JSON.parse(JSON.stringify(saved.value)) as Layout)
/** Enregistre sur le PC, pour tous les écrans. En démo, seul l'affichage change. */
export function saveEdit(): void {
  const json = JSON.stringify(draft.value)
  const raw = json === JSON.stringify(defaultLayout()) ? 'default' : json
  if (!demo.value && !sendRaw({ type: 'config', layout: raw })) return tell(false, 'Not saved: PC not reachable')
  tm['cfg.layout'] = raw
  draft.value = null
  tell(true, demo.value ? 'Layout applied to this preview' : 'Layout saved for all your screens')
}

export const EMOTES = 'emotes' // rubrique à part : la liste vient du jeu
const EMOTES_PAGE: Rubric = { id: EMOTES, label: 'Emotes', icon: 'e_smile', seated: false, modes: [], keys: [] }
const on = (a: string, all: boolean): boolean => all || !layout.value.off.includes(a)
/** Barre des modes : ceux du vaisseau, possibles dans le mode SCM / NAV du moment ; tous en édition (all). */
export function barOf(all = false): Section[] {
  const now = master(true)() === 'on' ? 'nav' : master(false)() === 'on' ? 'scm' : undefined // vaisseau éteint : tout reste affiché
  return BAR.map((s) => ({ ...s, cmds: s.cmds.filter((c) => all || (fits(c.job) && !(c.only && now && c.only !== now) && on(c.a, all))) })).filter((s) => s.cmds.length)
}
export const baseOf = (): Cmd[] => cmdsOf(layout.value.base)
/** Touches d'une rubrique. En édition (all) : aussi les emotes masquées. */
export const keysOf = (id: string, all = false): Cmd[] =>
  id === EMOTES ? emotes().filter((c) => on(c.a, all)) : cmdsOf(layout.value.pages.find((p) => p.id === id)?.keys ?? [])
/** Rubrique ouverte par un mode ; les missiles sont un sous-mode du tir. */
export const pageOfMode = (m: OperatorMode): string | undefined => layout.value.pages.find((p) => p.modes.includes(m === 'missile' ? 'combat' : m))?.id

// ---- Envoi et réponse --------------------------------------------------------------
export type Fx = 'wait' | 'ok' | 'fail'
export const fx = reactive<Record<string, Fx>>({}) // retour visuel de chaque bouton
export const last = ref<{ text: string; ok: boolean } | null>(null) // ligne d'état

const TEXT: Record<string, string> = {
  OK: 'sent',
  MAP_INACTIVE: 'not available right now',
  RATE_LIMITED: 'too fast, try again',
  UNKNOWN_ACTION: 'not supported by this game version',
  FAILED: 'the game could not do it',
  HOLD_NOT_ALLOWED: 'refused by the game',
  FILTERED: 'blocked by the game',
  DISABLED: 'commands are off',
  CONFIRM: 'hold the button to confirm',
  OFFLINE: 'game not reachable',
  TIMEOUT: 'no answer',
}
const pending = new Map<number, { cmd: Cmd; timer: ReturnType<typeof setTimeout> }>()
let seq = 0

// ligne d'état, effacée au bout de 4 s
let lastTimer: ReturnType<typeof setTimeout> | undefined
export function tell(ok: boolean, text: string): void {
  last.value = { ok, text }
  clearTimeout(lastTimer)
  lastTimer = setTimeout(() => (last.value = null), 4000)
}
function show(cmd: Cmd, status: string, message?: string): void {
  const ok = status === 'OK'
  fx[cmd.a] = ok ? 'ok' : 'fail'
  tell(ok, `${cmd.label}: ${TEXT[status] ?? (message || status.toLowerCase())}`)
  setTimeout(() => fx[cmd.a] !== 'wait' && delete fx[cmd.a], 600)
}

export function run(cmd: Cmd, confirm = false, hold = cmd.hold): void {
  if (fx[cmd.a] === 'wait') return
  const id = ++seq
  if (!sendRaw({ type: 'action', id, name: cmd.a, hold, confirm })) return show(cmd, 'OFFLINE')
  fx[cmd.a] = 'wait'
  const timer = setTimeout(() => {
    pending.delete(id)
    show(cmd, 'TIMEOUT')
  }, 6000)
  pending.set(id, { cmd, timer })
}

onReply((msg) => {
  if (msg.type === 'actions') available.value = msg.actions
  else {
    const p = pending.get(msg.id)
    if (!p) return
    pending.delete(msg.id)
    clearTimeout(p.timer)
    show(p.cmd, msg.status, msg.message)
  }
})

// ---- Contexte ----------------------------------------------------------------------
export const seated = (): boolean => str(`${ACT}state.locomotion`).endsWith('SEATED') && str(`${VEH}class_name`) !== ''
const JOBS = ['mining', 'salvage']
/** Rubrique d'un métier : ouverte seulement par le minage ou le salvage. */
export const jobOnly = (p: Rubric): boolean => p.modes.length > 0 && p.modes.every((m) => JOBS.includes(m))
/** Rubriques utiles dans la situation du moment, sans les vides ; toutes en édition. */
export const pages = (all = false): Rubric[] =>
  [...layout.value.pages, EMOTES_PAGE].filter(
    (p) => all || ((p.seated === undefined || p.seated === seated()) && (p.id === EMOTES || p.keys.length > 0) && (!jobOnly(p) || p.modes.some((m) => fits(m as Job)))),
  )
/** Rubrique d'accueil : la première propre à la situation (pas celles communes à pied / aux commandes). */
export const homePage = (): string => (pages().find((p) => p.seated === seated()) ?? pages()[0])?.id ?? ''
export const stateOf = (cmd: Cmd): State => (cmd.tracked ? is(has(`cmd.${cmd.a}`)) : cmd.on?.())
/** Voyant décalé (bascule faite au clavier) : le corriger, sans rien envoyer au jeu. */
export function correct(cmd: Cmd): void {
  if (sendRaw({ type: 'actionState', name: cmd.a })) tell(true, `${cmd.label}: light corrected`)
}
export const enabled = (): boolean => bool('cfg.commands')
