// Sons d'alerte choisis par l'utilisateur (Menu › Change sounds), communs à tous les écrans.
//
//   PUT    /alert-sounds/<alerte>   corps : WAV préparé par l'interface (wav.ts) ; en-tête x-file-name : nom d'origine
//          x-edit : début, fin (s) et volume ; x-source : new (original envoyé juste avant), keep, ou default (son de l'appli)
//   GET    /alert-sounds/<alerte>   l'extrait joué
//   PUT, GET /alert-sounds/<alerte>/original   fichier d'origine, pour le redécouper ; lu et écrit sans être gardé en mémoire
//   DELETE /alert-sounds/<alerte>   retour au son d'origine, à l'endroit
//   PUT, DELETE /alert-sounds/<alerte>/invert   son joué à l'envers ou non (choisi ou d'origine)
//
// Fichiers dans DATA_DIR/alert-sounds, avec index.json : { alerte: { name, v, invert, start, end, vol, from } },
// invert seul pour un son d'origine à l'envers. L'index part aux écrans dans cfg.sounds
// (une chaîne, envoyée seulement quand elle change) ; v change à chaque remplacement, pour ne pas relire l'ancien son.
import fs from 'node:fs'
import path from 'node:path'
import type http from 'node:http'
import { allowedWs } from './access.ts'
import { DATA_DIR } from './paths.ts'

const DIR = path.join(DATA_DIR, 'alert-sounds')
const INDEX = path.join(DIR, 'index.json')
const KEY = /^[a-z][a-z-]{1,30}$/
const MAX_BYTES = 1024 * 1024 // l'interface envoie 4 s en mono : 0,4 Mo au plus
const MAX_ORIGINAL = 10 * 1024 * 1024
const MAX_SOUNDS = 40
// préfixe : une alerte ne peut pas donner un nom réservé par Windows (con, nul…)
const fileOf = (key: string): string => path.join(DIR, `alert-${key}.wav`)

const originalOf = (key: string): string => path.join(DIR, `alert-${key}.original`)
const incomingOf = (key: string): string => originalOf(key) + '.new' // envoyé, pas encore validé par son extrait

type Edit = { start?: number; end?: number; vol?: number; from?: 'file' | 'default' }
type Entry = { name?: string; v?: number; invert?: true } & Edit
type Index = Record<string, Entry>

/** Découpe vérifiée ; sans original sur le disque, l'interface repartira de l'extrait. */
function editOf(key: string, [start, end, vol]: unknown[], from: unknown): Edit {
  const ok = from === 'default' || (from === 'file' && fs.existsSync(originalOf(key)))
  if (!ok || typeof start !== 'number' || typeof end !== 'number' || typeof vol !== 'number' || !(start >= 0 && end > start && end < 3600)) return {}
  return { start, end, vol: Math.min(1.5, Math.max(0.1, vol || 1)), from }
}

function load(): Index {
  const out: Index = {}
  try {
    for (const [key, s] of Object.entries(JSON.parse(fs.readFileSync(INDEX, 'utf8')) as Index)) {
      if (!KEY.test(key)) continue
      const file = typeof s?.name === 'string' && Number.isFinite(s.v) && fs.existsSync(fileOf(key))
      const invert = s?.invert === true
      if (file || invert) out[key] = { ...(file ? { name: s.name, v: s.v, ...editOf(key, [s.start, s.end, s.vol], s.from) } : {}), ...(invert ? { invert } : {}) }
    }
  } catch {
    /* aucun son choisi */
  }
  return out
}
let index = load()
let flat = JSON.stringify(index)
export const soundsFlat = (): string => flat

function write(file: string, data: string | Buffer): void {
  fs.mkdirSync(DIR, { recursive: true })
  fs.writeFileSync(file + '.tmp', data)
  fs.renameSync(file + '.tmp', file)
}
function setIndex(next: Index): void {
  write(INDEX, JSON.stringify(next, null, 2))
  index = next
  flat = JSON.stringify(index)
}

export const isWav = (b: Buffer): boolean => b.length > 44 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE'

function fileName(req: http.IncomingMessage): string {
  try {
    return decodeURIComponent(String(req.headers['x-file-name'] ?? '')).replace(/[\u0000-\u001f]/g, '').slice(0, 80) || 'Custom sound'
  } catch {
    return 'Custom sound'
  }
}

/** Corps de la requête ; null s'il est trop gros (le reste est lu sans être gardé, pour pouvoir répondre). */
async function body(req: http.IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req as AsyncIterable<Buffer>) {
    size += c.length
    if (size <= MAX_BYTES) chunks.push(c)
    else chunks.length = 0
  }
  return size > MAX_BYTES ? null : Buffer.concat(chunks)
}

const full = (key: string): boolean => !(key in index) && Object.keys(index).length >= MAX_SOUNDS

async function put(key: string, req: http.IncomingMessage): Promise<number> {
  const name = fileName(req)
  const data = await body(req)
  if (!data) return 413
  if (!isWav(data)) return 415
  if (full(key)) return 409
  const source = req.headers['x-source']
  if (source === 'new' && !fs.existsSync(incomingOf(key))) return 409
  write(fileOf(key), data)
  if (source === 'new') fs.renameSync(incomingOf(key), originalOf(key))
  else if (source !== 'keep') fs.rmSync(originalOf(key), { force: true })
  const edit = editOf(key, String(req.headers['x-edit'] ?? '').split(',').map(Number), source === 'default' ? 'default' : 'file')
  const invert = index[key]?.invert
  setIndex({ ...index, [key]: { ...(invert ? { invert } : {}), ...edit, name, v: Math.max(Date.now(), (index[key]?.v ?? 0) + 1) } })
  return 200
}

/** Fichier d'origine : écrit au fil de l'eau, à côté de celui en place. */
async function putOriginal(key: string, req: http.IncomingMessage): Promise<number> {
  if (full(key)) return 409
  fs.mkdirSync(DIR, { recursive: true })
  const file = await fs.promises.open(incomingOf(key), 'w')
  let size = 0
  try {
    for await (const c of req as AsyncIterable<Buffer>) {
      size += c.length
      if (size <= MAX_ORIGINAL) await file.writeFile(c) // trop gros : la suite est lue sans être gardée
    }
  } catch (e) {
    size = Infinity // envoi interrompu
    throw e
  } finally {
    await file.close()
    if (size > MAX_ORIGINAL) fs.rmSync(incomingOf(key), { force: true })
  }
  return size > MAX_ORIGINAL ? 413 : 200
}

function remove(key: string): number {
  if (!(key in index)) return 404
  const { [key]: _, ...rest } = index
  setIndex(rest)
  for (const f of [fileOf(key), originalOf(key), incomingOf(key)]) fs.rmSync(f, { force: true })
  return 200
}

function setInvert(key: string, on: boolean): number {
  if (on && full(key)) return 409
  const { invert: _, ...entry } = index[key] ?? {}
  const { [key]: _old, ...rest } = index
  setIndex(on ? { ...index, [key]: { ...entry, invert: true } } : entry.v ? { ...index, [key]: entry } : rest)
  return 200
}

/** Routes /alert-sounds/<alerte>. Renvoie false si la requête n'en est pas une. */
export function serveSounds(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const m = /^\/alert-sounds\/([^/?]+)(?:\/(invert|original))?(?:\?|$)/.exec(req.url ?? '')
  if (!m) return false
  const key = m[1]!
  const invert = m[2] === 'invert'
  const original = m[2] === 'original'
  const end = (code: number): void => void res.writeHead(code, { 'cache-control': 'no-store' }).end()
  const fail = (e: unknown): void => {
    console.error('Alert sound:', e instanceof Error ? e.message : e)
    if (!res.headersSent) end(500)
  }
  if (!KEY.test(key)) end(404)
  else if (req.method === 'GET' && !invert) {
    if (!index[key]?.v || (original && index[key].from !== 'file')) end(404)
    else {
      const file = fs.createReadStream(original ? originalOf(key) : fileOf(key))
      file.on('error', fail)
      file.once('open', () => {
        // ?v= dans l'adresse. Original : contenu non vérifié, jamais interprété par le navigateur, ni gardé en double
        res.writeHead(200, original
          ? { 'content-type': 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-store' }
          : { 'content-type': 'audio/wav', 'cache-control': 'private, max-age=31536000, immutable' })
        file.pipe(res)
      })
    }
  } else if (!allowedWs(req)) end(403) // page d'un autre site
  else if (req.method === 'PUT' && !invert) void (original ? putOriginal : put)(key, req).then(end).catch(fail)
  else if (!original && (req.method === 'DELETE' || req.method === 'PUT')) {
    try {
      end(invert ? setInvert(key, req.method === 'PUT') : remove(key))
    } catch (e) {
      fail(e)
    }
  } else end(405)
  return true
}
