// Fichiers de touches exportés par le jeu (fenêtre Bindings de l'interface), dans
// <jeu>\user\client\0\controls\mappings : le dossier que le jeu lit dans sa liste de profils.
//
//   GET /bindings             { files: [{ name, mtime }] }, le plus récent d'abord
//   GET /bindings/active      la configuration en cours du jeu (Profiles\default\actionmaps.xml), en lecture seule
//   GET /bindings/<fichier>   le XML
//
// Lecture seule : le service n'écrit jamais dans le dossier du jeu, c'est l'utilisateur qui y pose ses exports.
import fs from 'node:fs'
import path from 'node:path'
import type http from 'node:http'
import { gameDir } from './paths.ts'

const NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_ .()-]{0,90}\.xml$/u // aucun séparateur : toujours dans le dossier

const userDir = (): string => path.join(gameDir(), 'user', 'client', '0')
const mappings = (): string => path.join(userDir(), 'controls', 'mappings')
const mtimeOf = (file: string): number => Math.round(fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0)

export function list(): { name: string; mtime: number }[] {
  try {
    return fs.readdirSync(mappings())
      .filter((name) => NAME.test(name))
      .map((name) => ({ name, mtime: mtimeOf(path.join(mappings(), name)) }))
      .sort((a, b) => b.mtime - a.mtime)
  } catch {
    return [] // jeu introuvable, ou aucun export
  }
}

export function serveBindings(req: http.IncomingMessage, res: http.ServerResponse): boolean {
  const m = req.url?.match(/^\/bindings(?:\/([^/?]+))?$/)
  if (!m) return false
  const json = (code: number, data: object = {}): void => {
    res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  let name = ''
  try {
    name = decodeURIComponent(m[1] ?? '')
  } catch {
    /* nom illisible : refusé plus bas */
  }
  if (!m[1]) {
    if (req.method === 'GET') json(200, { files: list() })
    else json(405)
  } else if (name === 'active' && req.method === 'GET') {
    try {
      const xml = fs.readFileSync(path.join(userDir(), 'Profiles', 'default', 'actionmaps.xml'))
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      res.end(xml)
    } catch {
      json(404)
    }
  } else if (!NAME.test(name)) json(400)
  else if (req.method === 'GET') {
    const file = path.join(mappings(), name)
    try {
      const xml = fs.readFileSync(file)
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' })
      res.end(xml)
    } catch {
      json(404)
    }
  } else json(405)
  return true
}
