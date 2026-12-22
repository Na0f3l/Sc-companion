import assert from 'node:assert/strict'
import fs from 'node:fs'
import type http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

process.env.SCC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'scc-data-'))
const { allowed, allowedWs, isLocal, TOKEN } = await import('./access.ts')

const req = (from: string, headers: Record<string, string>) =>
  ({ headers, socket: { remoteAddress: from, localAddress: '192.168.1.8' } }) as unknown as http.IncomingMessage

test('page du PC, serveur de dev et outils sans Origin : acceptés', () => {
  assert.ok(allowedWs(req('127.0.0.1', { host: 'localhost:2950', origin: 'http://localhost:2950' })))
  assert.ok(allowedWs(req('::1', { host: '[::1]:2950', origin: 'http://[::1]:2950' })))
  assert.ok(allowedWs(req('127.0.0.1', { host: 'localhost:5173', origin: 'http://localhost:5173' })))
  assert.ok(allowedWs(req('127.0.0.1', { host: 'localhost:2950' })))
})

test('autre site ouvert dans le navigateur du PC : refusé', () => {
  assert.ok(!allowedWs(req('127.0.0.1', { host: 'localhost:2950', origin: 'https://example.com' })))
  assert.ok(!allowedWs(req('127.0.0.1', { host: 'localhost:2950', origin: 'null' })))
  // domaine étranger qui pointe vers 127.0.0.1 (DNS rebinding)
  assert.ok(!allowedWs(req('127.0.0.1', { host: 'example.com:2950', origin: 'http://example.com:2950' })))
})

test('téléphone : avec le cookie seulement, et pas considéré comme le PC', () => {
  const h = { host: '192.168.1.8:2950', origin: 'http://192.168.1.8:2950' }
  const phone = req('192.168.1.20', { ...h, cookie: `scc=${TOKEN}` })
  assert.ok(!allowed(req('192.168.1.20', h)))
  assert.ok(allowedWs(phone))
  assert.ok(!isLocal(phone))
})
