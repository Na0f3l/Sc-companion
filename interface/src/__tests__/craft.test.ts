// Tests des calculs Craft : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addItem, amount, duration, materialOf, methodLabel, odds, search, shipOre, spotsFor, totals, type Blueprint, type Material, type Spot } from '../craft.ts'

const materials: Record<string, Material> = {
  Agricium: { unit: 'scu', methods: ['Ship'] },
  Iron: { unit: 'scu', methods: ['Ship'] },
  'Pressurized Ice': { unit: 'scu', methods: ['Ship'] },
  Hadanite: { unit: 'unit', methods: ['FPS'] },
  Carinite: { unit: 'unit', methods: [] },
}
const bp = (id: string, name: string, time: number, inputs: [string, number][], type = 'Weapon Gun', size: number | null = 1): Blueprint => ({ id, name, type, size, time, free: false, inputs })
const blueprints = [
  bp('A', 'Omnisky III Cannon', 540, [['Agricium', 0.36], ['Hadanite', 7]]),
  bp('B', 'QuikCool', 300, [['Iron', 0.1], ['Pressurized Ice', 0.16]], 'Cooler'),
  bp('C', 'Helmet', 270, [['Iron', 0.2], ['Carinite', 2]], 'Helmet (Armor)', null),
]
const data = { blueprints, materials }
const ORES = new Set(['Agricium', 'Iron', 'Ice'])

test('totals: multiplies by quantity and groups identical materials', () => {
  const t = totals([{ id: 'B', qty: 3 }, { id: 'C', qty: 1 }], data, ORES)
  const iron = t.lines.find((l) => l.name === 'Iron')!
  assert.equal(iron.qty, 0.5) // 3 × 0.1 + 0.2, sans erreur d'arrondi
  assert.equal(t.time, 3 * 300 + 270)
  assert.equal(t.count, 4)
})

test('totals: ship ores first, linked to the Mining computer (Pressurized Ice → Ice)', () => {
  const t = totals([{ id: 'A', qty: 2 }, { id: 'B', qty: 1 }, { id: 'C', qty: 1 }], data, ORES)
  assert.deepEqual(t.lines.map((l) => [l.name, l.ore]), [
    ['Agricium', 'Agricium'],
    ['Iron', 'Iron'],
    ['Pressurized Ice', 'Ice'],
    ['Carinite', null],
    ['Hadanite', null],
  ])
  assert.equal(t.lines.find((l) => l.name === 'Hadanite')!.qty, 14)
  assert.equal(t.lines.find((l) => l.name === 'Hadanite')!.unit, 'unit')
})

test('totals: unknown blueprints reported, bad quantities ignored', () => {
  const t = totals([{ id: 'gone', qty: 1 }, { id: 'A', qty: 0 }, { id: 'B', qty: Number.NaN }], data, ORES)
  assert.deepEqual(t.unknown, ['gone'])
  assert.equal(t.lines.length, 0)
  assert.equal(t.count, 0)
})

test('shipOre: only ship-mined materials known to the Mining computer', () => {
  assert.equal(shipOre('Iron', materials.Iron, ORES), 'Iron')
  assert.equal(shipOre('Hadanite', materials.Hadanite, ORES), null)
  assert.equal(shipOre('Gold', { unit: 'scu', methods: ['Ship'] }, ORES), null)
})

test('search: name, type, size or material, every word must match', () => {
  assert.deepEqual(search(blueprints, 'omni').map((b) => b.id), ['A'])
  assert.deepEqual(search(blueprints, 'iron').map((b) => b.id), ['B', 'C'])
  assert.deepEqual(search(blueprints, 'iron cooler').map((b) => b.id), ['B'])
  assert.deepEqual(search(blueprints, 's1 hadanite').map((b) => b.id), ['A'])
  assert.deepEqual(search(blueprints, '', 'Cooler').map((b) => b.id), ['B'])
})

test('addItem: adds, or raises the quantity of what is already listed', () => {
  let l = addItem([], 'A')
  l = addItem(l, 'B', 2)
  l = addItem(l, 'A')
  assert.deepEqual(l, [{ id: 'A', qty: 2 }, { id: 'B', qty: 2 }])
})

test('formatting', () => {
  assert.equal(duration(45), '45 s')
  assert.equal(duration(540), '9 min')
  assert.equal(duration(3900), '1 h 05 min')
  assert.equal(amount(0.36, 'scu'), '0.36 SCU')
  assert.equal(amount(1.005, 'scu'), '1.01 SCU')
  assert.equal(amount(14, 'unit'), '14')
  assert.equal(methodLabel(['FPS']), 'Hand mining')
  assert.equal(methodLabel([]), 'Other source')
})

// ---- Lieux de minage ----
const spot = (place: string, system: string, main: boolean, spawn: number, occ: number, bands: Spot['bands']): Spot => ({ place, parent: null, system, kind: 'Asteroid', rock: main ? 'Agricium' : 'Aslarite', main, cluster: [3, 5], spawn, occ, bands })
const spots = [
  spot('ARC L3', 'Stanton', true, 10, 28.5, [[245, 490, 24.3, 74.3], [501, 1000, 9.7, 15.7]]),
  spot('Mining bases', 'Stanton', false, 30, 14.2, [[395, 789, 2, 5]]),
  spot('PYR1 L1', 'Pyro', true, 10, 28.5, [[245, 490, 24.3, 74.3], [501, 1000, 9.7, 15.7]]),
]

test('spotsFor: best odds first, main rocks before secondary ones', () => {
  assert.deepEqual(spotsFor(spots, { system: '', minQuality: 0, sort: 'odds' }).map((s) => s.place), ['ARC L3', 'PYR1 L1', 'Mining bases'])
  assert.equal(odds(spots[0]!), 2.85) // 10 % × 28,5 %
})

test('spotsFor: system filter, minimum quality keeps only the bands that can reach it', () => {
  assert.deepEqual(spotsFor(spots, { system: 'Pyro', minQuality: 0, sort: 'odds' }).map((s) => s.place), ['PYR1 L1'])
  const hq = spotsFor(spots, { system: '', minQuality: 900, sort: 'odds' })
  assert.deepEqual(hq.map((s) => s.place), ['ARC L3', 'PYR1 L1']) // la roche d'Aslarite plafonne à 789
  assert.deepEqual(hq[0]!.bands, [[501, 1000, 9.7, 15.7]])
  assert.equal(spots[0]!.bands.length, 2) // données d'origine intactes
})

test('materialOf: Mining computer ore → material name in the game data', () => {
  assert.equal(materialOf('Ice'), 'Pressurized Ice')
  assert.equal(materialOf('Iron'), 'Iron')
})
