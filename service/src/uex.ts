// Prix de revente UEX Corp (https://uexcorp.space/api/documentation/), sur le modèle des données vaisseaux :
// un INSTANTANÉ local, mis à jour à la demande, plutôt que des appels à chaque ouverture.
//
//  - interface/public/data/market.json : copie livrée avec l'appli (`npm run market` ici), aussi servie en
//    statique (mode démo, hébergement sans service) ;
//  - %LOCALAPPDATA%\SC Companion\market.json : copie mise à jour depuis l'interface, prioritaire si plus récente ;
//  - au démarrage, UN appel (game_versions, 84 octets) : si UEX suit une autre version du jeu que l'instantané,
//    l'interface propose « Update market data ». Rien d'autre ne part tout seul.
// Mise à jour (bouton) : 13 requêtes publiques (prix + toutes les destinations du jeu), sans clé, espacées d'au moins 1 s, 20 s maximum chacune
// (limite UEX : 120 / minute). Échec : l'instantané en place reste servi.
// Réutilisable plus tard (salvage, commerce, raffineries) : buildMarket garde toutes les marchandises.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type http from 'node:http'
import { DATA_DIR } from './paths.ts'

const BASE = 'https://api.uexcorp.uk/2.0/'
export const UEX_SITE = 'https://uexcorp.space'
// identifiant générique de l'appli, sans rien sur l'utilisateur
const UA = 'SC-Companion (open-source Star Citizen companion)'

const HERE = path.dirname(fileURLToPath(import.meta.url))
export const DEFAULT_FILE = path.resolve(HERE, '../../interface/public/data/market.json')
const BUILT_FILE = path.resolve(HERE, '../../interface/dist/data/market.json') // copie faite par le build
const USER_FILE = path.join(DATA_DIR, 'market.json')

type Row = Record<string, unknown>
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)

// ---- Requêtes : une à la fois, au moins 1 s d'écart ----
let queue: Promise<unknown> = Promise.resolve()
let lastRequest = 0
function request(endpoint: string): Promise<unknown> {
  const run = async () => {
    const wait = lastRequest + 1000 - Date.now()
    if (wait > 0) await new Promise((r) => setTimeout(r, wait))
    lastRequest = Date.now()
    const res = await fetch(BASE + endpoint, { headers: { Accept: 'application/json', 'User-Agent': UA }, signal: AbortSignal.timeout(20_000) })
    const body = (await res.json().catch(() => null)) as { status?: string; data?: unknown; message?: string } | null
    if (body?.status === 'requests_limit_reached') throw new Error('UEX request limit reached, try again in a few minutes')
    if (!res.ok || body?.status !== 'ok' || body.data === undefined) throw new Error(body?.message || `UEX answered HTTP ${res.status}`)
    return body.data
  }
  const p = queue.then(run, run)
  queue = p.catch(() => {})
  return p
}

// ---- Réduction des réponses aux champs utiles (le JSON brut fait ~1 Mo par liste) ----
const pickTerminals = (d: unknown) =>
  (d as Row[]).map((t) => ({
    id: num(t.id),
    name: str(t.displayname) ?? str(t.nickname) ?? str(t.name),
    full: str(t.name),
    type: str(t.type),
    system: str(t.star_system_name),
    planet: str(t.planet_name),
    moon: str(t.moon_name),
    station: str(t.space_station_name),
    city: str(t.city_name),
    outpost: str(t.outpost_name),
    poi: str(t.poi_name),
    live: t.is_available_live === 1,
    available: t.is_available === 1,
    version: str(t.game_version),
  }))
type Terminal = ReturnType<typeof pickTerminals>[number]

/** Destination du jeu : [nom, système, localisation lisible, genre] (planète, lune, station, avant-poste, POI…). */
export type Place = [string, string, string, string]
const liveRows = (d: unknown) => (Array.isArray(d) ? (d as Row[]) : []).filter((x) => x.is_available_live === 1 && str(x.name))
const chain = (...parts: unknown[]) => parts.map(str).filter((x, i, a): x is string => !!x && a.indexOf(x) === i).join(' › ')
/**
 * Toutes les destinations disponibles en jeu, points de quantum compris (le drapeau has_quantum_marker d'UEX est
 * incomplet : pas de filtre dessus). Portes de saut prises côté stations (noms courts), pas côté orbites.
 */
export function pickPlaces(r: { planets: unknown; moons: unknown; orbits: unknown; stations: unknown; cities: unknown; outposts: unknown; poi: unknown }): Place[] {
  const out: Place[] = []
  const add = (x: Row, kind: string, ...path: unknown[]) => out.push([str(x.name)!, str(x.star_system_name) ?? '', chain(x.star_system_name, ...path), kind])
  for (const x of liveRows(r.planets)) add(x, 'Planet')
  for (const x of liveRows(r.moons)) add(x, 'Moon', x.planet_name)
  for (const x of liveRows(r.orbits)) if (x.is_lagrange === 1 || x.is_star === 1) add(x, x.is_star === 1 ? 'Star' : 'Lagrange point')
  for (const x of liveRows(r.stations)) add(x, 'Station', x.planet_name, x.moon_name)
  for (const x of liveRows(r.cities)) add(x, 'City', x.planet_name, x.moon_name)
  for (const x of liveRows(r.outposts)) add(x, 'Outpost', x.planet_name, x.moon_name)
  const KIND: Record<string, string> = { 'Underground Facility (UGF)': 'UGF', 'Distribution Centre': 'Distribution Center', Multiple: 'Point of interest' }
  const kind = (x: Row) => {
    const k = str(x.subtype) ?? str(x.type) ?? 'Point of interest'
    return KIND[k] ?? k
  }
  for (const x of liveRows(r.poi)) add(x, kind(x),x.planet_name, x.moon_name, x.space_station_name, x.city_name, x.outpost_name)
  // doublons (même nom au même endroit) écartés, tri par nom
  const seen = new Set<string>()
  return out.filter((p) => !seen.has(p[0] + '|' + p[2]) && !!seen.add(p[0] + '|' + p[2])).sort((a, b) => a[0].localeCompare(b[0]))
}
// [marchandise, terminal, prix, stock, demande, niveau, date] — terminaux de commerce
const pickPrices = (d: unknown) =>
  (d as Row[]).filter((p) => (num(p.price_sell) ?? 0) > 0).map((p) => [num(p.id_commodity), num(p.id_terminal), num(p.price_sell), num(p.scu_sell_stock), num(p.scu_sell), num(p.status_sell), num(p.date_modified)])
// [marchandise, terminal, prix, date] — minerai brut aux raffineries
const pickRaw = (d: unknown) => (d as Row[]).filter((p) => (num(p.price_sell) ?? 0) > 0).map((p) => [num(p.id_commodity), num(p.id_terminal), num(p.price_sell), num(p.date_modified)])

/** Offre de rachat : [id marchandise, id terminal, prix/SCU, stock signalé, demande prévue, niveau de stock, date (s), source 0 = commerce, 1 = raffinerie] */
export type SellRow = [number, number, number, number | null, number | null, number | null, number | null, 0 | 1]

export interface Market {
  source: { name: string; url: string }
  gameVersion: string | null // version LIVE suivie par UEX au moment de l'instantané
  generated: number // date de l'instantané (ms)
  status: Record<number, { name: string; short: string }> // niveaux de stock à la revente (1 = vide … 7 = plein)
  commodities: Record<number, { name: string; code: string | null }>
  terminals: Record<number, Omit<Terminal, 'id'>>
  sell: SellRow[]
  places: Place[] // toutes les destinations du jeu (route : « Add destination »)
}

/** Assemble l'instantané à partir des réponses réduites (fonction pure, testée). */
export function buildMarket(r: { prices: unknown; raw: unknown; terminals: unknown; commodities: unknown; status: unknown; versions: unknown; places?: Place[] }, generated = Date.now()): Market {
  const sell: SellRow[] = []
  const seen = new Set<string>()
  for (const p of r.prices as (number | null)[][]) {
    const [c, t, price, stock, demand, status, date] = p
    if (c == null || t == null || price == null) continue
    seen.add(`${c}:${t}`)
    sell.push([c, t, price, stock ?? null, demand && demand > 0 ? demand : null, status ?? null, date ?? null, 0])
  }
  // prix bruts des raffineries : seulement si le même terminal ne l'a pas déjà (le premier a stock et demande)
  for (const p of r.raw as (number | null)[][]) {
    const [c, t, price, date] = p
    if (c == null || t == null || price == null || seen.has(`${c}:${t}`)) continue
    sell.push([c, t, price, null, null, null, date ?? null, 1])
  }
  const used = new Set(sell.map((s) => s[1]))
  const terminals: Market['terminals'] = {}
  for (const t of r.terminals as Terminal[]) if (t.id != null && used.has(t.id)) {
    const { id, ...rest } = t
    terminals[id] = rest
  }
  const commodities: Market['commodities'] = {}
  for (const c of r.commodities as Row[]) {
    const id = num(c.id)
    const name = str(c.name)
    if (id != null && name) commodities[id] = { name, code: str(c.code) }
  }
  const status: Market['status'] = {}
  for (const s of ((r.status as { sell?: Row[] })?.sell ?? []) as Row[]) {
    const code = num(s.code)
    if (code != null) status[code] = { name: str(s.name) ?? '', short: str(s.name_short) ?? '' }
  }
  return {
    source: { name: 'UEX Corp', url: UEX_SITE },
    gameVersion: str((r.versions as Row)?.live),
    generated,
    status,
    commodities,
    terminals,
    // une offre sans terminal connu ne peut pas être localisée : écartée
    sell: sell.filter((s) => terminals[s[1]]),
    places: r.places ?? [],
  }
}

/** Télécharge un instantané complet (13 requêtes). */
export async function generate(log: (msg: string) => void = () => {}): Promise<Market> {
  const get = async (endpoint: string) => {
    log(endpoint)
    return request(endpoint)
  }
  const prices = pickPrices(await get('commodities_prices_all'))
  const raw = pickRaw(await get('commodities_raw_prices_all'))
  const terminals = pickTerminals(await get('terminals'))
  const commodities = await get('commodities')
  const status = await get('commodities_status')
  const versions = await get('game_versions')
  const places = pickPlaces({
    planets: await get('planets'),
    moons: await get('moons'),
    orbits: await get('orbits'),
    stations: await get('space_stations'),
    cities: await get('cities'),
    outposts: await get('outposts'),
    poi: await get('poi'),
  })
  return buildMarket({ prices, raw, terminals, commodities, status, versions, places })
}

function write(file: string, m: Market): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(m) + '\n')
  fs.renameSync(`${file}.tmp`, file)
}

// ---- Instantané servi : le plus récent des trois emplacements ----
function readHead(file: string): { generated: number; version: string | null } | null {
  try {
    const m = JSON.parse(fs.readFileSync(file, 'utf8')) as Market
    return typeof m.generated === 'number' ? { generated: m.generated, version: m.gameVersion } : null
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
let served = pick()

const status = { version: served.version, generated: served.generated || null, latest: null as string | null, updating: false, error: null as string | null }

/** Version du jeu suivie par UEX aujourd'hui (un appel, 84 octets). Silencieux hors ligne. */
export async function checkLatest(): Promise<void> {
  try {
    status.latest = str(((await request('game_versions')) as Row)?.live)
    if (status.latest && status.latest !== status.version) console.log(`Market data ${status.version ?? 'none'} → update available (${status.latest})`)
  } catch {
    /* pas de réseau : pas de proposition de mise à jour */
  }
}

let running: Promise<void> | null = null
/** Nouvel instantané dans %LOCALAPPDATA% (une seule mise à jour à la fois). */
export function update(): Promise<void> {
  running ??= (async () => {
    status.updating = true
    status.error = null
    try {
      const m = await generate((e) => console.log(`Market data: ${e}`))
      write(USER_FILE, m)
      served = pick()
      Object.assign(status, { version: served.version, generated: served.generated, latest: m.gameVersion ?? status.latest })
    } catch (e) {
      status.error = e instanceof Error ? e.message : String(e)
      console.log(`Market data update failed: ${status.error}`)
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

/**
 * Routes /uex/… : GET market (l'instantané), GET status, POST update (répond une fois fini, ~15-20 s).
 * Renvoie false si la requête n'en est pas une.
 */
export function serveUex(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const url = (req.url ?? '').split('?')[0]
  if (url === '/uex/status' && req.method === 'GET') {
    json(res, 200, status)
    return true
  }
  if (url === '/uex/update' && req.method === 'POST') {
    void update().then(() => json(res, 200, status))
    return true
  }
  if (url === '/uex/market' && req.method === 'GET') {
    if (!served.file) {
      json(res, 404, { error: 'No market data yet: update it once with an internet connection' })
      return true
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-cache' })
    fs.createReadStream(served.file).pipe(res)
    return true
  }
  return false
}

// `npm run market` (depuis service/) : régénère la copie livrée avec l'interface (interface/public/data)
if (import.meta.main) {
  write(DEFAULT_FILE, await generate(console.log))
  console.log(`→ ${DEFAULT_FILE} (then run npm run build in interface/)`)
}
