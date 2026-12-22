import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validLayout } from './layout.ts'

test('rangement accepté : vide, par défaut, ou JSON avec base et pages', () => {
  for (const v of ['', 'default', '{"base":[],"off":[],"pages":[]}']) assert.equal(validLayout(v), true, v)
})
test('rangement refusé : autre type, JSON invalide ou incomplet, trop gros', () => {
  for (const v of [null, 3, {}, 'x', 'null', '[]', '{"base":[]}', JSON.stringify({ base: ['a'.repeat(20_000)], pages: [] })]) assert.equal(validLayout(v), false)
})
