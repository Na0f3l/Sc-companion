// Tests des calculs de marché (UEX Corp) : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_FILTERS, age, offers, revenue, singleStops, searchPlaces, systems, where, type Place, type CargoItem, type Market, type MarketTerminal, type SellRow } from '../market.ts'

const NOW = 2_000_000_000 // s
const DAY = 86_400
const term = (name: string, system: string, extra: Partial<MarketTerminal> = {}): MarketTerminal => ({
  name, full: name, type: 'commodity', system, planet: 'Planet', moon: null, station: null, city: null, outpost: null, poi: null, live: true, available: true, version: '4.10.3', ...extra,
})
// marchandises : 1 = Iron, 2 = Gold, 3 = Tungsten
const market: Market = {
  source: { name: 'UEX Corp', url: 'https://uexcorp.space' },
  gameVersion: '4.10.3',
  generated: NOW * 1000,
  status: { 1: { name: 'Out of Stock (Empty)', short: 'Out Stock' }, 7: { name: 'Maximum Inventory (Full)', short: 'Maximum' } },
  commodities: { 1: { name: 'Iron', code: 'IRON' }, 2: { name: 'Gold', code: 'GOLD' }, 3: { name: 'Tungsten', code: 'TUNG' } },
  terminals: {
    10: term('Alpha', 'Stanton'),
    20: term('Beta', 'Stanton'),
    30: term('Gamma', 'Pyro'),
    40: term('Closed', 'Stanton', { live: false }),
  },
  sell: [
    // Iron
    [1, 10, 3400, 20, null, 1, NOW - 2 * 3600, 0],
    [1, 20, 3300, 5, 8, 2, NOW - 3 * DAY, 0],
    [1, 30, 3600, 0, null, 7, NOW - 40 * DAY, 0], // le plus cher, mais vieux et plein
    [1, 40, 9999, null, null, null, NOW, 0], // terminal indisponible en jeu
    // Gold
    [2, 20, 28000, null, null, null, NOW - DAY, 0],
    [2, 30, 29000, null, 100, 3, NOW - DAY, 0],
    // Tungsten : seulement Alpha, deux fois (commerce et raffinerie)
    [3, 10, 10000, null, null, null, NOW - DAY, 0],
    [3, 10, 4000, null, null, null, NOW - DAY, 1],
  ] satisfies SellRow[],
}

// ---- Offres ----
test('offers: sorted by price, unavailable terminals hidden by default', () => {
  const o = offers(market, 1, DEFAULT_FILTERS, NOW)
  assert.deepEqual(o.map((x) => x.terminal.name), ['Gamma', 'Alpha', 'Beta'])
  assert.equal(offers(market, 1, { ...DEFAULT_FILTERS, liveOnly: false }, NOW)[0]!.terminal.name, 'Closed')
})

test('offers: filters by system, minimum price and data age', () => {
  assert.deepEqual(offers(market, 1, { ...DEFAULT_FILTERS, system: 'Stanton' }, NOW).map((x) => x.terminal.name), ['Alpha', 'Beta'])
  assert.deepEqual(offers(market, 1, { ...DEFAULT_FILTERS, minPrice: 3350 }, NOW).map((x) => x.price), [3600, 3400])
  assert.deepEqual(offers(market, 1, { ...DEFAULT_FILTERS, maxAgeDays: 7 }, NOW).map((x) => x.terminal.name), ['Alpha', 'Beta'])
  assert.deepEqual(offers(market, 1, { ...DEFAULT_FILTERS, maxAgeDays: 1 }, NOW).map((x) => x.terminal.name), ['Alpha'])
})

test('offers: unknown commodity or none traded', () => {
  assert.deepEqual(offers(market, null), [])
  assert.deepEqual(offers(market, 999, DEFAULT_FILTERS, NOW), [])
})

test('offers: refinery prices are flagged', () => {
  const o = offers(market, 3, DEFAULT_FILTERS, NOW)
  assert.deepEqual(o.map((x) => [x.price, x.refinery]), [[10000, false], [4000, true]])
})

// ---- Revenu ----
test('revenue: quantity × price, invalid quantities give 0', () => {
  assert.equal(revenue(12, 3400), 40800)
  assert.equal(revenue(0.5, 3401), 1701)
  for (const q of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(revenue(q, 3400), 0, String(q))
})

// ---- Cargaison ----
const cargo: CargoItem[] = [
  { key: 'iron', label: 'Iron', commodity: 1, scu: 12 },
  { key: 'gold', label: 'Gold', commodity: 2, scu: 8 },
  { key: 'tung', label: 'Tungsten', commodity: 3, scu: 16 },
]

test('single stop: most goods accepted first, never sums prices from different terminals', () => {
  const s = singleStops(market, cargo, DEFAULT_FILTERS, NOW)
  // Alpha : Iron + Tungsten ; Beta : Iron + Gold ; Gamma : Iron + Gold
  assert.equal(s[0]!.lines.length, 2)
  for (const stop of s) {
    const expected = stop.lines.reduce((sum, l) => sum + l.item.scu * l.offer.price, 0)
    assert.equal(stop.revenue, expected)
    assert.equal(stop.lines.length + stop.missing.length, 3)
  }
  const alpha = s.find((x) => x.terminal.name === 'Alpha')!
  assert.equal(alpha.revenue, 12 * 3400 + 16 * 10000) // garde le meilleur des deux prix du Tungsten
  assert.deepEqual(alpha.missing.map((i) => i.key), ['gold'])
})

test('single stop: demand and full terminals put cargo at risk, unknown demand does not', () => {
  const s = singleStops(market, cargo, DEFAULT_FILTERS, NOW)
  const beta = s.find((x) => x.terminal.name === 'Beta')!
  assert.equal(beta.lines.find((l) => l.item.key === 'iron')!.atRisk, 4) // 12 SCU pour une demande de 8
  assert.equal(beta.lines.find((l) => l.item.key === 'gold')!.atRisk, 0) // demande inconnue : pas de risque inventé
  const gamma = s.find((x) => x.terminal.name === 'Gamma')!
  assert.equal(gamma.lines.find((l) => l.item.key === 'iron')!.atRisk, 12) // terminal plein
  assert.equal(gamma.lines.find((l) => l.item.key === 'gold')!.atRisk, 0) // demande 100 > 8
})

test('empty cargo gives no stop', () => {
  assert.deepEqual(singleStops(market, [], DEFAULT_FILTERS, NOW), [])
})

// ---- Mise en forme ----
test('helpers: systems, location, age', () => {
  assert.deepEqual(systems(market), ['Pyro', 'Stanton'])
  assert.equal(where(term('X', 'Stanton', { planet: 'MicroTech', city: 'New Babbage' })), 'Stanton › MicroTech › New Babbage')
  assert.equal(age(NOW - 120, NOW), '2 min')
  assert.equal(age(NOW - 5 * 3600, NOW), '5 h')
  assert.equal(age(NOW - 3 * DAY, NOW), '3 d')
  assert.equal(age(null, NOW), 'unknown')
})

test('searchPlaces: every word, accents ignored, system filter, prefix first', () => {
  const places: Place[] = [
    ['Arial', 'Stanton', 'Stanton › Hurston', 'Moon'],
    ['HDMS-Bezdek', 'Stanton', 'Stanton › Hurston › Arial', 'Outpost'],
    ['Ruin Station', 'Pyro', 'Pyro › Pyro VI', 'Station'],
  ]
  assert.deepEqual(searchPlaces(places, 'arial').map((p) => p[0]), ['Arial', 'HDMS-Bezdek'])
  assert.deepEqual(searchPlaces(places, 'hurston outpost').map((p) => p[0]), ['HDMS-Bezdek'])
  assert.deepEqual(searchPlaces(places, 'STATIÖN', 'Pyro').map((p) => p[0]), ['Ruin Station'])
  assert.deepEqual(searchPlaces(places, 'station', 'Stanton'), [])
  assert.deepEqual(searchPlaces(places, '  '), [])
})
