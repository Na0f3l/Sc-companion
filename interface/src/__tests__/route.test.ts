// Tests de la route de revente : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addToRoute, inRoute, move, removeGood, removeItem, addVisit, inVisits, routeRevenue, stopRevenue, type RouteStop } from '../route.ts'

const orison = { terminalId: 1, name: 'Orison', where: 'Stanton › Crusader › Orison' }
const lorville = { terminalId: 2, name: 'Lorville', where: 'Stanton › Hurston › Lorville' }
const gold = { mineral: 'Gold', form: 'refined' as const, price: 28000, scu: 8 }
const iron = { mineral: 'Iron', form: 'refined' as const, price: 3400, scu: 12 }

test('addToRoute: new terminal goes to the end', () => {
  let r: RouteStop[] = []
  r = addToRoute(r, { ...orison, items: [gold] })
  r = addToRoute(r, { ...lorville, items: [iron] })
  assert.deepEqual(r.map((s) => s.name), ['Orison', 'Lorville'])
  assert.ok(r.every((s) => s.id && !s.done))
  assert.notEqual(r[0]!.id, r[1]!.id)
})

test('addToRoute: same terminal merges goods, same good is updated, stop is pending again', () => {
  let r = addToRoute([], { ...orison, items: [gold] })
  r = [{ ...r[0]!, done: true }]
  r = addToRoute(r, { ...orison, items: [iron, { ...gold, price: 29000 }] })
  assert.equal(r.length, 1)
  assert.deepEqual(r[0]!.items.map((i) => [i.mineral, i.price]), [['Gold', 29000], ['Iron', 3400]])
  assert.equal(r[0]!.done, false)
})

test('addToRoute: raw and refined of the same ore are separate goods', () => {
  const r = addToRoute(addToRoute([], { ...orison, items: [gold] }), { ...orison, items: [{ ...gold, form: 'raw', price: 9000 }] })
  assert.equal(r[0]!.items.length, 2)
  assert.ok(inRoute(r, 1, 'Gold', 'raw') && inRoute(r, 1, 'Gold', 'refined'))
  assert.ok(!inRoute(r, 2, 'Gold', 'refined'))
})

test('addToRoute does not mutate the previous route', () => {
  const a = addToRoute([], { ...orison, items: [gold] })
  const before = JSON.stringify(a)
  addToRoute(a, { ...orison, items: [iron] })
  assert.equal(JSON.stringify(a), before)
})

test('removeItem: an emptied stop disappears', () => {
  let r = addToRoute(addToRoute([], { ...orison, items: [gold, iron] }), { ...lorville, items: [iron] })
  r = removeItem(r, r[0]!.id, 0)
  assert.deepEqual(r[0]!.items.map((i) => i.mineral), ['Iron'])
  r = removeItem(r, r[1]!.id, 0)
  assert.deepEqual(r.map((s) => s.name), ['Orison'])
})

test('removeGood: toggles a good off a terminal, the stop goes when empty', () => {
  let r = addToRoute(addToRoute([], { ...orison, items: [gold, iron] }), { ...lorville, items: [gold] })
  r = removeGood(r, 1, 'Gold', 'refined')
  assert.deepEqual(r.map((s) => [s.name, s.items.map((i) => i.mineral).join('+')]), [['Orison', 'Iron'], ['Lorville', 'Gold']])
  r = removeGood(r, 1, 'Iron', 'refined')
  assert.deepEqual(r.map((s) => s.name), ['Lorville'])
  assert.equal(removeGood(r, 2, 'Gold', 'raw').length, 1) // autre forme : rien à retirer
})

test('move: reorders stops, ignores invalid indices', () => {
  let r: RouteStop[] = []
  for (const [i, n] of ['A', 'B', 'C'].entries()) r = addToRoute(r, { terminalId: i, name: n, where: '', items: [iron] })
  assert.deepEqual(move(r, 0, 2).map((s) => s.name), ['B', 'C', 'A'])
  assert.deepEqual(move(r, 2, 0).map((s) => s.name), ['C', 'A', 'B'])
  assert.equal(move(r, 1, 1), r)
  assert.equal(move(r, -1, 2), r)
  assert.equal(move(r, 0, 3), r)
})

test('revenue: only goods with a quantity, optionally pending stops only', () => {
  let r = addToRoute([], { ...orison, items: [gold, { ...iron, scu: 0 }] })
  r = addToRoute(r, { ...lorville, items: [iron] })
  assert.equal(stopRevenue(r[0]!), 8 * 28000)
  assert.equal(routeRevenue(r), 8 * 28000 + 12 * 3400)
  r = [{ ...r[0]!, done: true }, r[1]!]
  assert.equal(routeRevenue(r, true), 12 * 3400)
})

// ---- Arrêts de minage ----
import { addMineStop, inMineRoute, isMine, removeMine } from '../route.ts'

test('addMineStop: mining stops go before the sell stops, same place grouped', () => {
  let r = addToRoute([], { ...orison, items: [gold] })
  r = addMineStop(r, { name: 'ARC L3', where: 'Asteroid · Stanton', mineral: 'Agricium' })
  r = addMineStop(r, { name: 'CRU L5', where: 'Asteroid · Stanton', mineral: 'Agricium' })
  r = addMineStop(r, { name: 'ARC L3', where: 'Asteroid · Stanton', mineral: 'Iron' })
  assert.deepEqual(r.map((s) => [s.name, isMine(s)]), [['ARC L3', true], ['CRU L5', true], ['Orison', false]])
  assert.deepEqual(r[0]!.items.map((i) => i.mineral), ['Agricium', 'Iron'])
  assert.ok(inMineRoute(r, 'ARC L3', 'Asteroid · Stanton', 'Iron'))
  assert.ok(!inRoute(r, 0, 'Agricium', 'raw')) // un lieu de minage n'est pas un terminal de vente
  r = removeMine(r, 'CRU L5', 'Asteroid · Stanton', 'Agricium')
  assert.deepEqual(r.map((s) => s.name), ['ARC L3', 'Orison'])
})

test('addVisit: destination at the end, no items, survives item removals, no duplicate', () => {
  let r = addToRoute([], { terminalId: 1, name: 'T', where: 'Stanton', items: [{ mineral: 'Gold', form: 'refined', price: 10, scu: 0 }] })
  r = addVisit(r, { name: 'Daymar', where: 'Stanton › Crusader' })
  assert.equal(r.length, 2)
  assert.equal(r[1]!.kind, 'visit')
  assert.deepEqual(r[1]!.items, [])
  assert.ok(inVisits(r, 'Daymar', 'Stanton › Crusader'))
  r[1]!.done = true
  r = addVisit(r, { name: 'Daymar', where: 'Stanton › Crusader' }) // déjà là : redevient à faire
  assert.equal(r.length, 2)
  assert.equal(r[1]!.done, false)
  r = removeGood(r, 1, 'Gold', 'refined') // le terminal vidé disparaît, la destination reste
  assert.deepEqual(r.map((s) => s.name), ['Daymar'])
  assert.equal(addToRoute(r, { terminalId: 0, name: 'X', where: '', items: [] }).length, 2) // jamais fusionné avec une vente
})
