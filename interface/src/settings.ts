// Réglages de l'utilisateur, mémorisés dans le navigateur (par appareil : PC et téléphone ont chacun les leurs).
// Pour ajouter un réglage : un champ dans DEFAULTS, puis une ligne dans le menu (components/AppMenu.vue).
import { reactive, watch } from 'vue'
import type { CraftItem, SpotFilter } from './craft'
import type { RouteStop } from './route'

/** Groupes d'alertes activables / désactivables dans le menu. */
export const ALERT_GROUPS = [
  { key: 'hit', label: 'Hit flash', silent: true }, // flash seul, sans son
  { key: 'crash', label: 'Crash / ground proximity' },
  { key: 'collision', label: 'Collision / proximity' },
  { key: 'components', label: 'Component damaged' },
  { key: 'radarLock', label: 'Radar lock' },
  { key: 'missile', label: 'Missile lock / launch' },
  { key: 'health', label: 'Critical health' },
  { key: 'hunger', label: 'Hunger' },
  { key: 'thirst', label: 'Thirst' },
  { key: 'bodyTemp', label: 'Body temperature' },
  { key: 'ramLeak', label: 'RAM leak' },
  { key: 'memory', label: 'Memory high / critical' },
] as const
export type AlertGroup = (typeof ALERT_GROUPS)[number]['key']

/** Composants surveillés par l'alerte « Component damaged », activables un par un (clé = voyant du jeu). */
export const COMPONENT_ALERTS = [
  { key: 'pwr', label: 'Power plant' },
  { key: 'thr', label: 'Thrusters' },
  { key: 'wpn', label: 'Weapons' },
  { key: 'cool', label: 'Coolers' },
  { key: 'shld', label: 'Shields' },
] as const
export type ComponentKey = (typeof COMPONENT_ALERTS)[number]['key']

interface Settings {
  alerts: Record<AlertGroup, boolean>
  sound: Record<AlertGroup, boolean> // son de chaque alerte, indépendant de son affichage
  components: Record<ComponentKey, boolean>
  screen: 'monitor' | 'command' // panneau ouvert : affichage, ou commandes envoyées au jeu (CommandView.vue)
  command: CommandSettings // touches du panneau Command
  keepAwake: boolean // garder l'écran allumé (wakelock.ts)
  ram: RamSettings // seuils des alertes mémoire (panneau de la bande RAM, MemoryBar.vue)
  mining: MiningSettings // Mining Signature Finder (MiningPanel.vue)
  market: MarketSettings // prix de revente UEX et route de revente (MarketView.vue, RouteList.vue)
  craft: CraftSettings // liste de fabrication (CraftView.vue)
  migrations: string[] // changements de valeur par défaut déjà appliqués à ces réglages (voir load)
}

/** Panneau Command, par appareil. fav et hidden : anciens réglages, lus seulement tant qu'aucun rangement n'est enregistré (layout.ts). */
export interface CommandSettings {
  fav: string[]
  hidden: string[]
  bare: boolean // touches seules : ni en-tête, ni onglets, ni ligne d'état, ni bande mémoire
}

/** Seuils des alertes mémoire. Engagement système en % de la limite ; jeu en Go (0 = pas d'alerte). */
export interface RamSettings {
  warnPct: number
  critPct: number
  gameGb: number
}
export const RAM_DEFAULTS: RamSettings = { warnPct: 65, critPct: 75, gameGb: 0 }

/** Mining Signature Finder : minerais visés (par nom), presets nommés, affichage. */
export interface MiningPreset {
  id: string
  name: string
  minerals: string[]
}
export interface MiningSettings {
  targets: string[]
  presets: MiningPreset[]
  max: number // nombre de rochers affichés / cherchés (1 à 30)
  compact: boolean // petit encart en bas à droite : seulement les cibles et leurs signatures
  sort: 'rarity' | 'name'
  section: 'craft' | 'prospect' | 'market' // onglet ouvert
  compactView: 'craft' | 'rs' | 'route' // contenu de l'encart compact : liste de craft, signatures ou route de revente
}
const MINING_DEFAULTS: MiningSettings = { targets: [], presets: [], max: 6, compact: false, sort: 'rarity', section: 'prospect', compactView: 'rs' }

/** Market : minerai consulté, forme, filtres, quantité, route de revente. */
export type OreForm = 'refined' | 'raw'
export interface MarketSettings {
  mineral: string // nom du minerai consulté (base locale, src/data/mining.json)
  ores: string[] // minerais à revendre, en raccourci (indépendants des cibles de Prospecting)
  form: OreForm
  system: string // '' = tous
  minPrice: number
  maxAgeDays: number // 0 = toutes (défaut) : les prix bruts des raffineries ont souvent des semaines (médiane ~47 j)
  liveOnly: boolean
  scu: number // quantité pour le revenu estimé
  route: RouteStop[] // route de revente, dans l'ordre choisi (route.ts)
  mode: 'mine' | 'sell' // sous-onglet : où miner ce minerai, ou où le vendre
}
const MARKET_DEFAULTS: MarketSettings = { mineral: '', ores: [], form: 'refined', system: '', minPrice: 0, maxAgeDays: 0, liveOnly: true, scu: 1, route: [], mode: 'sell' }

/** Craft : blueprints à fabriquer (clé du jeu, quantité), recherche et filtre du catalogue. */
export interface CraftSettings {
  list: CraftItem[]
  query: string
  type: string // '' = tous les types
  spots: SpotFilter // lieux de minage : système, qualité minimale, classement
}
const CRAFT_DEFAULTS: CraftSettings = { list: [], query: '', type: '', spots: { system: '', minQuality: 0, sort: 'odds' } }

const DEFAULTS: Settings = {
  alerts: Object.fromEntries(ALERT_GROUPS.map((g) => [g.key, true])) as Record<AlertGroup, boolean>,
  sound: Object.fromEntries(ALERT_GROUPS.map((g) => [g.key, true])) as Record<AlertGroup, boolean>,
  // propulseurs décochés : le jeu les signale « endommagés » à chaque saut quantique (bug du jeu, 2026-11-25)
  components: Object.fromEntries(COMPONENT_ALERTS.map((c) => [c.key, c.key !== 'thr'])) as Record<ComponentKey, boolean>,
  // activé d'office sur écran tactile (téléphone, tablette) ; sur PC l'écran sert déjà au jeu
  keepAwake: window.matchMedia('(pointer: coarse)').matches,
  screen: 'monitor',
  command: { fav: [], hidden: [], bare: false },
  ram: { ...RAM_DEFAULTS },
  mining: structuredClone(MINING_DEFAULTS),
  market: structuredClone(MARKET_DEFAULTS),
  craft: structuredClone(CRAFT_DEFAULTS),
  migrations: [],
}

// Nouvelles valeurs par défaut à appliquer UNE fois aux réglages déjà enregistrés (l'utilisateur peut ensuite
// les changer à nouveau) : sans ça, un réglage déjà mémorisé garde son ancienne valeur.
const MIGRATIONS: Record<string, (s: Settings) => void> = {
  'thr-off': (s) => (s.components.thr = false), // propulseurs : faux « endommagés » en saut quantique
  'market-any-age': (s) => (s.market.maxAgeDays = 0), // le filtre 30 j par défaut cachait presque tous les prix bruts
}

const KEY = 'sc-companion.settings'

// Fusion avec les valeurs par défaut : un réglage ajouté plus tard prend sa valeur par défaut
function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY)
    const saved = JSON.parse(raw ?? '{}') as Partial<Settings>
    const s: Settings = {
      ...DEFAULTS,
      ...saved,
      alerts: { ...DEFAULTS.alerts, ...saved.alerts },
      sound: { ...DEFAULTS.sound, ...saved.sound },
      components: { ...DEFAULTS.components, ...saved.components },
      command: { fav: [...(saved.command?.fav ?? [])], hidden: [...(saved.command?.hidden ?? [])], bare: saved.command?.bare ?? false },
      ram: { ...DEFAULTS.ram, ...saved.ram },
      mining: { ...structuredClone(MINING_DEFAULTS), ...saved.mining },
      market: { ...structuredClone(MARKET_DEFAULTS), ...saved.market },
      craft: { ...structuredClone(CRAFT_DEFAULTS), ...saved.craft },
      migrations: [...(saved.migrations ?? [])],
    }
    delete (s as { acePilot?: boolean }).acePilot // réglage retiré (2026-11-27) : on ne le garde pas en mémoire
    for (const [name, apply] of Object.entries(MIGRATIONS)) {
      if (s.migrations.includes(name)) continue
      if (raw) apply(s) // réglages neufs : les valeurs par défaut sont déjà les bonnes
      s.migrations.push(name)
    }
    return s
  } catch {
    return structuredClone(DEFAULTS)
  }
}

export const settings = reactive(load())

watch(
  settings,
  (s) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s))
    } catch {
      /* stockage indisponible : réglages gardés le temps de la session */
    }
  },
  { deep: true },
)

export const alertEnabled = (g: AlertGroup): boolean => settings.alerts[g]
export const alertSoundEnabled = (g: AlertGroup): boolean => settings.sound[g]
export const componentAlertEnabled = (c: ComponentKey): boolean => settings.alerts.components && settings.components[c]
