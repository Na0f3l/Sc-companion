// Tests de l'assemblage des données UEX (sans réseau) : `npm test` dans service/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildMarket, pickPlaces } from './uex.ts'

const terminal = (id: number, name: string) => ({ id, name, full: name, type: 'commodity', system: 'Stanton', planet: null, moon: null, station: null, city: null, outpost: null, poi: null, live: true, available: true, version: '4.10.3' })

test('buildMarket: merges trade and refinery prices, drops what cannot be located', () => {
  const m = buildMarket({
    // [commodity, terminal, price, stock, demand, status, date]
    prices: [
      [44, 1, 3400, 24, 0, 1, 100], // demande 0 = inconnue
      [44, 2, 3300, null, 50, 3, 100],
      [44, 99, 5000, null, null, null, 100], // terminal absent de la liste : écarté
    ],
    // [commodity, terminal, price, date]
    raw: [
      [45, 3, 1000, 90],
      [44, 1, 9999, 90], // même marchandise et terminal qu'une ligne de commerce : la ligne de commerce gagne
    ],
    terminals: [terminal(1, 'A'), terminal(2, 'B'), terminal(3, 'Refinery'), terminal(4, 'Unused')],
    commodities: [{ id: 44, name: 'Iron', code: 'IRON' }],
    status: { sell: [{ code: 1, name: 'Out of Stock (Empty)', name_short: 'Out Stock' }] },
    versions: { live: '4.10.3', ptu: '5.0.0' },
  }, 1234)
  assert.deepEqual(m.sell, [
    [44, 1, 3400, 24, null, 1, 100, 0],
    [44, 2, 3300, null, 50, 3, 100, 0],
    [45, 3, 1000, null, null, null, 90, 1],
  ])
  assert.deepEqual(Object.keys(m.terminals).sort(), ['1', '2', '3']) // seulement les terminaux utilisés
  assert.equal(m.gameVersion, '4.10.3')
  assert.equal(m.generated, 1234)
  assert.equal(m.status[1]!.short, 'Out Stock')
  assert.equal(m.commodities[44]!.name, 'Iron')
})

test('buildMarket: tolerates missing optional resources', () => {
  const m = buildMarket({ prices: [], raw: [], terminals: [], commodities: [], status: {}, versions: {} })
  assert.deepEqual(m.sell, [])
  assert.equal(m.gameVersion, null)
})

test('pickPlaces: live destinations only, readable path, no duplicate, sorted', () => {
  const row = (name: string, extra: Record<string, unknown> = {}) => ({ name, is_available_live: 1, star_system_name: 'Stanton', ...extra })
  const p = pickPlaces({
    planets: [row('Hurston'), row('Old', { is_available_live: 0 })],
    moons: [row('Arial', { planet_name: 'Hurston' })],
    orbits: [row('Hurston Lagrange Point 1', { is_lagrange: 1 }), row('Pyro Gateway (Stanton system)', { is_jump_point: 1 })],
    stations: [row('Everus Harbor', { planet_name: 'Hurston' })],
    cities: [],
    outposts: [row('HDMS-Edmond', { planet_name: 'Hurston', moon_name: 'Arial' }), row('HDMS-Edmond', { planet_name: 'Hurston', moon_name: 'Arial' })],
    poi: [row('Some UGF', { type: 'Outpost', subtype: 'Underground Facility (UGF)', planet_name: 'Hurston' })],
  })
  assert.deepEqual(p, [
    ['Arial', 'Stanton', 'Stanton › Hurston', 'Moon'],
    ['Everus Harbor', 'Stanton', 'Stanton › Hurston', 'Station'],
    ['HDMS-Edmond', 'Stanton', 'Stanton › Hurston › Arial', 'Outpost'],
    ['Hurston', 'Stanton', 'Stanton', 'Planet'],
    ['Hurston Lagrange Point 1', 'Stanton', 'Stanton', 'Lagrange point'],
    ['Some UGF', 'Stanton', 'Stanton › Hurston', 'UGF'],
  ])
})
