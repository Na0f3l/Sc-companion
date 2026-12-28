import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'

test('alert sounds: put, get, replace, delete, and what is refused', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scc-sounds-'))
  process.env.SCC_DATA_DIR = dir // avant l'import : le dossier est lu au chargement
  const { serveSounds, soundsFlat } = await import('./sounds.ts')
  const server = http.createServer((req, res) => void (serveSounds(req, res) || res.writeHead(418).end()))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => {
    server.close()
    fs.rmSync(dir, { recursive: true, force: true })
  })
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/alert-sounds/`
  const wav = (n: number): Buffer => Buffer.concat([Buffer.from('RIFF0000WAVE'), Buffer.alloc(100, n)])
  const put = (key: string, body: Buffer, headers = {}) => fetch(url + key, { method: 'PUT', body: new Uint8Array(body), headers: { 'x-file-name': encodeURIComponent('Alarme été.mp3'), ...headers } }).then((r) => r.status)

  assert.equal(soundsFlat(), '{}')
  assert.equal(await put('crash', wav(1)), 200)
  const first = JSON.parse(soundsFlat()) as Record<string, { name: string; v: number }>
  assert.equal(first.crash!.name, 'Alarme été.mp3')
  assert.deepEqual(Buffer.from(await (await fetch(`${url}crash?v=1`)).arrayBuffer()), wav(1))
  assert.equal(await put('crash', wav(2)), 200)
  assert.ok((JSON.parse(soundsFlat()) as typeof first).crash!.v > first.crash!.v)

  assert.equal(await put('crash', Buffer.from('not a sound, but long enough to pass the size check....')), 415)
  assert.equal(await put('crash', Buffer.alloc(1024 * 1024 + 1)), 413)
  assert.equal(await put('..%2Fconfig', wav(1)), 404)
  assert.equal(await put('crash', wav(3), { origin: 'https://example.com' }), 403)
  assert.deepEqual(Buffer.from(await (await fetch(`${url}crash`)).arrayBuffer()), wav(2)) // rien de tout ça n'a touché au son
  assert.equal((await fetch(`${url}health`)).status, 404)

  // à l'envers : gardé quand le fichier change, possible aussi sur un son d'origine, oublié au retour à l'origine
  const invert = (key: string, method: string) => fetch(`${url}${key}/invert`, { method }).then((r) => r.status)
  const now = () => JSON.parse(soundsFlat()) as Record<string, { name?: string; v?: number; invert?: true; start?: number; end?: number; vol?: number; from?: string }>
  assert.equal(await invert('crash', 'PUT'), 200)
  assert.equal(await put('crash', wav(4)), 200)
  assert.deepEqual([now().crash!.invert, now().crash!.name], [true, 'Alarme été.mp3'])
  assert.equal(await invert('health', 'PUT'), 200)
  assert.deepEqual(now().health, { invert: true })
  assert.equal((await fetch(`${url}health`)).status, 404)
  assert.equal(await invert('health', 'DELETE'), 200)
  assert.equal(now().health, undefined)

  // original : gardé pour redécouper, remplacé seulement quand son extrait arrive, retiré avec le son
  const original = (key: string, body: Buffer) => fetch(`${url}${key}/original`, { method: 'PUT', body: new Uint8Array(body) }).then((r) => r.status)
  const read = async (key: string) => { const r = await fetch(`${url}${key}/original`); return r.ok ? Buffer.from(await r.arrayBuffer()).toString() : r.status }
  assert.equal(await put('sink', wav(1), { 'x-source': 'new', 'x-edit': '0,1,1' }), 409) // pas d'original envoyé
  const big = Buffer.alloc(3 * 1024 * 1024, 'x')
  assert.equal(await original('sink', big), 200)
  assert.equal(await put('sink', wav(1), { 'x-source': 'new', 'x-edit': '1.5,3,9' }), 200)
  assert.equal(await read('sink'), big.toString())
  assert.deepEqual([now().sink!.start, now().sink!.end, now().sink!.vol, now().sink!.from], [1.5, 3, 1.5, 'file'])
  assert.equal(await original('sink', Buffer.from('second')), 200)
  assert.equal(await read('sink'), big.toString())
  assert.equal(await put('sink', wav(2), { 'x-source': 'keep', 'x-edit': '0,2,0.5' }), 200)
  assert.deepEqual([await read('sink'), now().sink!.end], [big.toString(), 2])
  assert.equal(await original('sink', Buffer.alloc(10 * 1024 * 1024 + 1)), 413)
  assert.equal(await put('sink', wav(2), { 'x-source': 'default', 'x-edit': 'x,,' }), 200)
  assert.deepEqual([await read('sink'), now().sink!.start], [404, undefined])
  assert.equal((await fetch(`${url}sink`, { method: 'DELETE' })).status, 200)

  assert.equal((await fetch(`${url}crash`, { method: 'DELETE' })).status, 200)
  assert.equal(soundsFlat(), '{}')
  assert.deepEqual(fs.readdirSync(path.join(dir, 'alert-sounds')), ['index.json'])
})
