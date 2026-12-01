// Blueprints de fabrication (onglet Craft du Mining computer), sur le modèle des prix UEX (uex.ts) : un INSTANTANÉ
// local, réduit, mis à jour à la demande.
//
// Source : API du Star Citizen Wiki (https://api.star-citizen.wiki), données tirées des fichiers du jeu,
// sous licence Creative Commons BY-NC-SA 4.0 (crédit affiché dans l'onglet Craft et le README).
//  - /api/blueprints (liste, 200 par page, ~9 pages, ~4 Mo bruts) : nom, type, temps, disponible d'office,
//    ingrédients (déjà regroupés par matériau : deux pièces en fer comptent pour une ligne) ;
//  - /api/commodities (~2 pages) : comment chaque matériau s'obtient (« methods » : Ship, Ground Vehicle, FPS) ;
//  - /api/commodities/{uuid} pour chaque matériau minable (~32) : ses lieux de minage (spawn, part, qualités, amas).
//    Un matériau raffiné (Agricium) hérite des méthodes de son minerai brut (Agricium (Ore), refined_version).
// Réduit à ~400 Ko (dont ~80 Ko de lieux : les 8 meilleurs par système et par matériau) : l'interface ne charge
// que ça, et seulement à l'ouverture de l'onglet Craft ou d'un « Where › ».
//
//  - interface/public/data/blueprints.json : copie livrée avec l'appli (`npm run blueprints` ici) ;
//  - %LOCALAPPDATA%\SC Companion\blueprints.json : copie mise à jour depuis l'interface, prioritaire si plus récente ;
//  - au démarrage, UN appel (/api/game-versions/default, ~200 octets) : version du jeu suivie par le wiki.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type http from 'node:http'
import { DATA_DIR } from './paths.ts'

const API = 'https://api.star-citizen.wiki/api/'
export const WIKI_SITE = 'https://star-citizen.wiki'
const UA = 'SC-Companion (open-source Star Citizen companion)'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_FILE = path.resolve(HERE, '../../interface/public/data/blueprints.json')
const BUILT_FILE = path.resolve(HERE, '../../interface/dist/data/blueprints.json')
const USER_FILE = path.join(DATA_DIR, 'blueprints.json')

type Row = Record<string, unknown>
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Matériau : unité (SCU pour une ressource, unités pour un objet : gemmes…) et moyens de l'obtenir. */
export interface Material {
  unit: 'scu' | 'unit'
  methods: string[] // 'Ship', 'Ground Vehicle', 'FPS', 'Creature' ; vide = inconnu
  where?: string // où le trouver, quand le jeu ne donne pas de lieux (voir OBTAIN)
  from?: string // d'où vient cette indication
}

/**
 * Matériaux sans lieux de minage dans les données du jeu (fiche vide sur le wiki) : ce qu'en disent les missions du
 * jeu, lues sur le même wiki (/api/missions?filter[query]=…). Le type de minage vient du nom interne de la mission
 * (Shubin_RG_Discovery_FPSMine → à pied, …_GroundMine → ROC). Vérifié pour 4.10.3 : à relire après un patch
 * (`npm run blueprints` signale tout matériau sans méthode ni indication).
 */
export const OBTAIN: Record<string, { methods: string[]; where: string; from: string }> = {
  Sadaryx: {
    methods: ['FPS'],
    where: "Cave sections of the QV Breaker Stations, inside the Keeger Belt asteroids (Nyx). Outlaws reported. Some crystals may sit in the stations' storage.",
    from: 'Mission "Small Mining Order: Sadaryx"',
  },
  Carinite: {
    methods: ['Ground Vehicle'],
    where: "Below the surface at Hathor's defunct sites on Daymar and Aberdeen: reactivate the Orbital Laser Platform from its Platform Alignment Facility (PAF).",
    from: 'Mission "XL Purchase Order: Vehicle Mined Ore"',
  },
  'Saldynium (Ore)': {
    methods: [],
    where: "Believed to lie under Hathor's Orbital Laser Platforms (Daymar, Aberdeen), not confirmed by the game.",
    from: 'Mission "Vital Resources Needed For Research"',
  },
  'Yormandi Eye': {
    methods: ['Creature'],
    where: 'Taken from the yormandi creature.',
    from: 'Item description',
  },
}
/** Blueprint réduit. */
export interface Blueprint {
  id: string // clé du jeu (BP_CRAFT_…), stable d'une version à l'autre
  name: string
  variant?: string // quand plusieurs blueprints donnent un objet du même nom (Serac du 890J / du Polaris)
  type: string // « Weapon Gun », « Helmet (Armor) »…
  size: number | null // taille (S1, S2…) lue dans la clé, si elle y figure
  time: number // secondes
  free: boolean // disponible d'office, sans mission
  inputs: [string, number][] // [matériau, quantité (SCU ou unités, voir materials)]
}
/**
 * Lieu de minage d'un matériau : un type de roche (ou de gisement) à un endroit. Valeurs du jeu, telles que le wiki
 * les donne : spawn = chance que ce groupe de roches apparaisse à cet endroit (%), occ = part de ce type de roche
 * dans le groupe (%), bands = [qualité min, qualité max, % min, % max] du matériau dans la roche.
 */
export interface Spot {
  place: string
  n?: number // lieux identiques regroupés (bases minières d'astéroïdes)
  parent: string | null
  system: string
  kind: string // Asteroid, Moon, Planet…
  rock: string // type de roche (son minerai principal)
  main: boolean // le matériau est le principal de la roche
  cluster: [number, number] | null // roches (ou gemmes) par amas
  spawn: number
  occ: number
  bands: [number, number, number, number][]
}
export interface Blueprints {
  source: { name: string; url: string; license: string; licenseUrl: string }
  gameVersion: string | null
  generated: number
  materials: Record<string, Material>
  blueprints: Blueprint[]
  spots: Record<string, Spot[]> // par matériau (nom du blueprint : Agricium, Pressurized Ice, Hadanite…)
}

// ---- Requêtes : une à la fois, 300 ms d'écart (service bénévole) ----
let queue: Promise<unknown> = Promise.resolve()
let last = 0
function request(endpoint: string): Promise<Row> {
  const run = async () => {
    const wait = last + 300 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    last = Date.now()
    const res = await fetch(API + endpoint, { headers: { Accept: 'application/json', 'User-Agent': UA }, signal: AbortSignal.timeout(30_000) })
    if (!res.ok) throw new Error(`Star Citizen Wiki answered HTTP ${res.status}`)
    return (await res.json()) as Row
  }
  const p = queue.then(run, run)
  queue = p.catch(() => {})
  return p
}
async function all(endpoint: string, log: (m: string) => void): Promise<Row[]> {
  const out: Row[] = []
  for (let page = 1; ; page++) {
    log(`${endpoint} page ${page}`)
    const r = await request(`${endpoint}?page[size]=200&page[number]=${page}`)
    out.push(...((r.data as Row[]) ?? []))
    const meta = r.meta as Row | undefined
    if (!meta || page >= (num(meta.last_page) ?? 1)) return out
  }
}

/** Taille lue dans la clé (…_S04_…) ; null si absente. */
export const sizeOf = (key: string): number | null => {
  const m = /_S(\d{1,2})(?:_|$)/i.exec(key)
  return m ? Number(m[1]) : null
}
/** Variante lisible tirée de la clé, pour départager deux objets du même nom (…_S04_890J_SCItem → 890J). */
export const variantOf = (key: string): string => {
  const parts = key.split('_').filter((p) => p && !/^scitem$/i.test(p))
  return parts[parts.length - 1] ?? key
}

const MINING = ['Ship', 'Ground Vehicle', 'FPS']
const methodsOf = (c: Row): string[] => (Array.isArray(c.methods) ? (c.methods as unknown[]).map(str).filter((x): x is string => !!x) : [])
/** Matériaux minables (vaisseau, ROC, à pied) : ceux dont on télécharge la fiche détaillée (lieux). */
export const mineable = (commodities: Row[]): Row[] => commodities.filter((c) => c.is_mineable === true && methodsOf(c).some((m) => MINING.includes(m)))

/** Lieux de minage d'un matériau, d'après sa fiche détaillée (/api/commodities/{uuid}) ; fonction pure, testée. */
export function buildSpots(detail: Row): Spot[] {
  const key = str(detail.key)
  const out: Spot[] = []
  for (const L of (detail.locations as Row[]) ?? []) {
    const place = str(L.display_name) ?? str(L.name)
    const system = str(L.system)?.replace(/ System$/, '')
    if (!place || !system) continue
    for (const r of (L.resources as Row[]) ?? []) {
      const mats = (r.materials as Row[]) ?? [] // (is_current : « c'est le matériau de cette fiche », pas un filtre)
      const mine = mats.filter((m) => str(m.key) === key)
      if (!mine.length) continue
      // principal : le matériau le plus présent de la roche
      const top = mats.reduce((a, b) => ((num(b.max_percentage) ?? 0) > (num(a.max_percentage) ?? 0) ? b : a))
      const cl = r.clustering as Row | null
      const min = num(cl?.min_size)
      const max = num(cl?.max_size)
      out.push({
        place,
        parent: str(L.parent_name),
        system,
        kind: str(L.type) ?? '',
        rock: str(r.label) ?? '',
        main: str(top.key) === key,
        cluster: min !== null && max !== null ? [min, max] : null,
        spawn: num(mine[0]!.group_probability_percent) ?? 0,
        occ: num(mine[0]!.relative_probability_percent) ?? 0,
        bands: mine
          .map((m) => [num(m.quality_min) ?? 0, num(m.quality_max) ?? 0, num(m.min_percentage) ?? 0, num(m.max_percentage) ?? 0] as [number, number, number, number])
          .sort((a, b) => a[0] - b[0]),
      })
    }
  }
  // bases minières d'astéroïdes (« Mining Base #01K-I43 »…) : des dizaines de lieux identiques, regroupés
  const merged: Spot[] = []
  const seen = new Map<string, Spot>()
  for (const s of out) {
    const base = /^Mining Base #/i.test(s.place)
    // même lieu listé deux fois à l'identique (zones différentes d'un même avant-poste) : une seule ligne
    const k = JSON.stringify([base ? '' : s.place, s.system, s.rock, s.main, s.cluster, s.spawn, s.occ, s.bands])
    const same = seen.get(k)
    if (!base) {
      if (!same) {
        seen.set(k, s)
        merged.push(s)
      }
      continue
    }
    if (same) same.n = (same.n ?? 1) + 1
    else {
      const g = { ...s, place: 'Mining bases', parent: null, n: 1 }
      seen.set(k, g)
      merged.push(g)
    }
  }
  return merged
}

const SPOTS_PER_SYSTEM = 8
/** Classement des lieux : chance de tomber sur ce type de roche (spawn × part) × concentration moyenne du matériau. */
export const spotScore = (s: Spot): number => {
  const pct = s.bands.reduce((a, b) => Math.max(a, (b[2] + b[3]) / 2), 0)
  return (s.spawn / 100) * (s.occ / 100) * (pct / 100) // un seul lieu à la fois : le nombre de bases n'y change rien
}

/** Assemble l'instantané (fonction pure, testée). */
export function buildBlueprints(raw: { blueprints: Row[]; commodities: Row[]; details?: Row[]; version: string | null }, generated = Date.now()): Blueprints {
  // méthodes d'obtention par nom ; un raffiné prend celles de son brut
  const methods = new Map<string, string[]>()
  for (const c of raw.commodities) {
    const name = str(c.name)
    const m = Array.isArray(c.methods) ? (c.methods as unknown[]).map(str).filter((x): x is string => !!x) : []
    if (name && !methods.has(name)) methods.set(name, m)
  }
  for (const c of raw.commodities) {
    const refined = str((c.refined_version as Row | null)?.name)
    const m = Array.isArray(c.methods) ? (c.methods as unknown[]).map(str).filter((x): x is string => !!x) : []
    if (refined && m.length) methods.set(refined, [...new Set([...(methods.get(refined) ?? []), ...m])])
  }

  const materials: Record<string, Material> = {}
  const list: Blueprint[] = []
  for (const b of raw.blueprints) {
    const id = str(b.key)
    const name = str(b.output_name)
    if (!id || !name) continue
    const inputs: [string, number][] = []
    for (const i of (b.ingredients as Row[]) ?? []) {
      const n = str(i.name)
      const scu = num(i.quantity_scu)
      const qty = scu ?? num(i.quantity)
      if (!n || qty === null || qty <= 0) continue
      if (!materials[n]) {
        const o = OBTAIN[n]
        const m = methods.get(n) ?? []
        materials[n] = { unit: scu !== null ? 'scu' : 'unit', methods: m.length ? m : (o?.methods ?? []), ...(o ? { where: o.where, from: o.from } : {}) }
      }
      inputs.push([n, qty])
    }
    if (!inputs.length) continue
    list.push({
      id,
      name,
      type: str((b.output as Row | null)?.type_label) ?? 'Other',
      size: sizeOf(id),
      time: num(b.craft_time_seconds) ?? 0,
      free: b.is_available_by_default === true,
      inputs,
    })
  }
  // même nom, même type, même taille (l'interface affiche type et taille) : variante tirée de la clé
  const same = (b: Blueprint) => `${b.name}|${b.type}|${b.size}`
  const count = new Map<string, number>()
  for (const b of list) count.set(same(b), (count.get(same(b)) ?? 0) + 1)
  for (const b of list) if (count.get(same(b))! > 1) b.variant = variantOf(b.id)
  list.sort((a, b) => a.name.localeCompare(b.name) || (a.variant ?? '').localeCompare(b.variant ?? ''))

  // lieux, sous le nom du matériau tel que les recettes l'emploient (le brut « Agricium (Ore) » → « Agricium »)
  const spots: Record<string, Spot[]> = {}
  for (const d of raw.details ?? []) {
    const name = str((d.refined_version as Row | null)?.name) ?? str(d.name)
    const s = buildSpots(d)
    if (name && s.length) spots[name] = [...(spots[name] ?? []), ...s]
  }
  // les SPOTS_PER_SYSTEM meilleurs par système (Pyro aligne plus de 100 lieux pour certains minerais)
  for (const [name, list] of Object.entries(spots)) {
    const kept: Spot[] = []
    for (const sys of new Set(list.map((s) => s.system))) kept.push(...list.filter((s) => s.system === sys).sort((a, b) => spotScore(b) - spotScore(a)).slice(0, SPOTS_PER_SYSTEM))
    spots[name] = kept.sort((a, b) => spotScore(b) - spotScore(a))
  }

  return {
    source: { name: 'Star Citizen Wiki', url: WIKI_SITE, license: 'CC BY-NC-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/' },
    gameVersion: raw.version,
    generated,
    materials,
    blueprints: list,
    spots,
  }
}

const versionOf = (r: Row): string | null => str((r.data as Row | undefined)?.code)

/** Télécharge un instantané complet (~12 requêtes). */
export async function generate(log: (msg: string) => void = () => {}): Promise<Blueprints> {
  const version = versionOf(await request('game-versions/default'))
  const blueprints = await all('blueprints', log)
  const commodities = await all('commodities', log)
  // fiche détaillée de chaque matériau minable (~32, de 100 Ko à 1 Mo) : ses lieux ; réduite aussitôt
  const details: Row[] = []
  for (const c of mineable(commodities)) {
    log(`commodities/${str(c.name)}`)
    const d = (await request(`commodities/${str(c.uuid)}`)).data as Row | undefined
    if (d) details.push({ key: d.key, name: d.name, refined_version: d.refined_version, locations: d.locations })
  }
  const b = buildBlueprints({ blueprints, commodities, details, version })
  // nouveau matériau sans lieux ni indication : à documenter dans OBTAIN
  for (const [n, m] of Object.entries(b.materials)) if (!b.spots[n] && !m.where) log(`! ${n}: no location in the game data and no note in OBTAIN`)
  return b
}

function write(file: string, b: Blueprints): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(b) + '\n')
  fs.renameSync(`${file}.tmp`, file)
}

// ---- Instantané servi : le plus récent des trois emplacements ----
function readHead(file: string): { generated: number; version: string | null } | null {
  try {
    const b = JSON.parse(fs.readFileSync(file, 'utf8')) as Blueprints
    return typeof b.generated === 'number' ? { generated: b.generated, version: b.gameVersion } : null
  } catch {
    return null
  }
}
function pick(): { file: string | null; generated: number; version: string | null } {
  let best = { file: null as string | null, generated: 0, version: null as string | null }
  for (const file of [USER_FILE, BUILT_FILE, DEFAULT_FILE]) {
    const h = readHead(file)
    if (h && h.generated > best.generated) best = { file, ...h }
  }
  return best
}
let served: ReturnType<typeof pick> | null = null // lu à la première demande : rien en mémoire tant que Craft n'est pas ouvert
const current = () => (served ??= pick())

const status = { version: null as string | null, generated: null as number | null, latest: null as string | null, updating: false, error: null as string | null }
const refreshStatus = () => Object.assign(status, { version: current().version, generated: current().generated || null })

/** Version du jeu suivie par le wiki aujourd'hui (un appel). Silencieux hors ligne. */
export async function checkLatest(): Promise<void> {
  try {
    status.latest = versionOf(await request('game-versions/default'))
  } catch {
    /* pas de réseau */
  }
}

let running: Promise<void> | null = null
export function update(): Promise<void> {
  running ??= (async () => {
    status.updating = true
    status.error = null
    try {
      const b = await generate((e) => console.log(`Blueprints: ${e}`))
      write(USER_FILE, b)
      served = pick()
      refreshStatus()
      status.latest = b.gameVersion ?? status.latest
    } catch (e) {
      status.error = e instanceof Error ? e.message : String(e)
      console.log(`Blueprints update failed: ${status.error}`)
    } finally {
      status.updating = false
      running = null
    }
  })()
  return running
}

function json(res: http.ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  res.end(JSON.stringify(body))
}

/** Routes /craft/… : GET blueprints, GET status, POST update. Renvoie false si la requête n'en est pas une. */
export function serveCraft(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const url = (req.url ?? '').split('?')[0]
  if (!url.startsWith('/craft/')) return false
  if (url === '/craft/status' && req.method === 'GET') {
    refreshStatus()
    json(res, 200, status)
  } else if (url === '/craft/update' && req.method === 'POST') {
    void update().then(() => json(res, 200, status))
  } else if (url === '/craft/blueprints' && req.method === 'GET') {
    const file = current().file
    if (!file) json(res, 404, { error: 'No blueprint data yet: update it once with an internet connection' })
    else {
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' })
      fs.createReadStream(file).pipe(res)
    }
  } else return false
  return true
}

// `npm run blueprints` (depuis service/) : régénère la copie livrée avec l'interface
if (import.meta.main) {
  const b = await generate(console.log)
  write(DEFAULT_FILE, b)
  console.log(`${b.blueprints.length} blueprints, ${Object.keys(b.materials).length} materials → ${DEFAULT_FILE} (then run npm run build in interface/)`)
}
