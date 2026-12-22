// Vue de dessus d'un vaisseau pour le module boucliers (interface : ShipShields.vue) : GET /ships/top/<class_name>.
//
// Source : FleetYards (https://fleetyards.net), champ media.topView de la fiche du vaisseau (rendu gris sur fond
// transparent, nez à gauche, WebP ~1000 px ≈ 20 à 40 Ko). Les modèles et rendus appartiennent à CIG : rien n'est
// livré avec l'appli, l'image est téléchargée sur le PC du joueur la première fois que le vaisseau est piloté,
// puis servie depuis le cache (DATA_DIR/ships-top). Index identifiant de jeu → fiche : ships-info.json (shipdata.ts).
//
// 404 si le vaisseau est inconnu de FleetYards ou hors ligne : l'interface affiche alors une silhouette générique.
// Un échec n'est pas retenté avant le redémarrage du service (pas de requête à chaque trame).
import fs from 'node:fs'
import path from 'node:path'
import type http from 'node:http'
import { DATA_DIR } from './paths.ts'
import { dataStamp, infoDirs } from './shipdata.ts'

const API = 'https://api.fleetyards.net/v1/models/'
const CACHE = path.join(DATA_DIR, 'ships-top')
const MAX_BYTES = 2 * 1024 * 1024 // garde-fou : une vue « medium » fait quelques dizaines de Ko

// ---- Index identifiant de jeu (minuscules) → slug FleetYards, relu après une mise à jour des données ----
let index: Record<string, string> | null = null
let indexStamp = -1
function slugOf(cls: string): string | undefined {
  if (indexStamp !== dataStamp()) {
    index = null
    indexStamp = dataStamp()
    for (const dir of infoDirs()) {
      try {
        const j = JSON.parse(fs.readFileSync(path.join(dir, 'ships-info.json'), 'utf8')) as { fleetyards?: Record<string, string> }
        if (j.fleetyards) {
          index = j.fleetyards
          break
        }
      } catch {
        /* fichier absent : dossier suivant */
      }
    }
  }
  // variante absente de FleetYards (édition collector, BIS…) : vaisseau de base, suffixe par suffixe
  // (aegs_sabre_firebird_collector_milt → aegs_sabre_firebird), jamais moins que constructeur + modèle
  const parts = cls.toLowerCase().split('_')
  for (let n = parts.length; n >= 2; n--) {
    const slug = index?.[parts.slice(0, n).join('_')]
    if (slug) return slug
  }
  return undefined
}

const failed = new Set<string>()
const pending = new Map<string, Promise<string | null>>()

async function download(cls: string, file: string): Promise<string | null> {
  const slug = slugOf(cls)
  if (!slug) return null
  const opts = { headers: { 'User-Agent': 'SC-Companion' }, signal: AbortSignal.timeout(20000) }
  const res = await fetch(API + encodeURIComponent(slug), { ...opts, headers: { ...opts.headers, Accept: 'application/json' } })
  if (!res.ok) throw new Error(`FleetYards ${slug} → HTTP ${res.status}`)
  const top = ((await res.json()) as { media?: { topView?: { mediumUrl?: string; url?: string } | null } }).media?.topView
  const url = top?.mediumUrl ?? top?.url
  if (!url) return null
  const img = await fetch(url, opts)
  const type = img.headers.get('content-type') ?? ''
  if (!img.ok || !type.startsWith('image/')) throw new Error(`top view ${slug} → HTTP ${img.status} ${type}`)
  const buf = Buffer.from(await img.arrayBuffer())
  if (buf.length > MAX_BYTES) throw new Error(`top view ${slug} too large (${buf.length} B)`)
  fs.mkdirSync(CACHE, { recursive: true })
  fs.writeFileSync(file + '.tmp', buf)
  fs.renameSync(file + '.tmp', file)
  console.log(`Ship top view: ${cls} (${Math.round(buf.length / 1024)} KB, FleetYards ${slug})`)
  return file
}

/** Chemin du fichier en cache, téléchargé au besoin (un seul téléchargement à la fois par vaisseau). */
function topView(cls: string): Promise<string | null> {
  const file = path.join(CACHE, `${cls.toLowerCase()}.webp`)
  if (fs.existsSync(file)) return Promise.resolve(file)
  if (failed.has(cls)) return Promise.resolve(null)
  let p = pending.get(cls)
  if (!p) {
    p = download(cls, file)
      .catch((e: unknown) => {
        console.log(`Ship top view ${cls} failed: ${e instanceof Error ? e.message : e}`)
        return null
      })
      .then((f) => {
        if (!f) failed.add(cls)
        pending.delete(cls)
        return f
      })
    pending.set(cls, p)
  }
  return p
}

/** Route GET /ships/top/<class_name>. Renvoie false si la requête n'en est pas une. */
export function serveShipTop(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const m = /^\/ships\/top\/([A-Za-z0-9_-]{1,80})$/.exec((req.url ?? '').split('?')[0]!)
  if (!m || req.method !== 'GET') return false
  void topView(m[1]!).then((file) => {
    if (!file) {
      res.writeHead(404, { 'cache-control': 'no-store' }).end()
      return
    }
    res.writeHead(200, { 'content-type': 'image/webp', 'cache-control': 'max-age=86400' })
    fs.createReadStream(file).pipe(res)
  })
  return true
}
