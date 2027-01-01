import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scc-bindings-'))
process.env.SCC_DATA_DIR = path.join(tmp, 'data')
const { setForcedGameDir } = await import('./paths.ts')
const { list, serveBindings } = await import('./bindings.ts')
const game = path.join(tmp, 'LIVE')
const dir = path.join(game, 'user', 'client', '0', 'controls', 'mappings')
setForcedGameDir(game)
const XML = '<ActionMaps version="1">\r\n</ActionMaps>\r\n'

test('wrong game folder: empty list', () => assert.deepEqual(list(), []))

test('lists and reads the exports, never writes', async () => {
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'old.xml'), XML)
  fs.utimesSync(path.join(dir, 'old.xml'), 1, 1)
  fs.writeFileSync(path.join(dir, 'layout_a_exported.xml'), XML)
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'x')
  fs.writeFileSync(path.join(dir, '..', 'secret.xml'), 'x')
  assert.deepEqual(list().map((f) => f.name), ['layout_a_exported.xml', 'old.xml'])

  const server = http.createServer((req, res) => void (serveBindings(req, res) || res.end()))
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/bindings/`
  try {
    assert.equal(await (await fetch(url + 'layout_a_exported.xml')).text(), XML)
    assert.equal((await fetch(url + 'missing.xml')).status, 404)
    for (const name of ['..%2Fsecret.xml', '..%5Csecret.xml', 'notes.txt']) assert.equal((await fetch(url + name)).status, 400, name)
    assert.equal((await fetch(url + 'layout_a_exported.xml', { method: 'PUT', body: '<x/>' })).status, 405)
    assert.equal(fs.readFileSync(path.join(dir, 'layout_a_exported.xml'), 'utf8'), XML)
  } finally {
    server.close()
  }
})
