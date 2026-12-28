import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LANDMARKS, formatGame, formatKm, nearest, parseDistance, ratioLabel, type Unit } from '../distance.ts'

const km = (s: string, u: Unit = 'km') => {
  const r = parseDistance(s, u)
  return r && Number(r.km.toPrecision(10))
}

test('landmarks are sorted, smallest first', () => {
  for (let i = 1; i < LANDMARKS.length; i++) assert.ok(LANDMARKS[i]!.km > LANDMARKS[i - 1]!.km, LANDMARKS[i]!.name)
})

test('parseDistance: selected unit', () => {
  assert.equal(km('500'), 500)
  assert.equal(km('500', 'm'), 0.5)
  assert.equal(km('3.5', 'Gm'), 3_500_000)
  assert.equal(km('3,5', 'Mm'), 3500)
})

test('parseDistance: English and French separators', () => {
  for (const s of ['1,500,000', '1 500 000', '1.500.000', '1500000', '1\u202f500\u202f000']) assert.equal(km(s), 1_500_000, s)
  assert.equal(km('1,500'), 1500)
  assert.equal(km('0,500'), 0.5)
  assert.equal(km('1,234.5'), 1234.5)
})

test('parseDistance: typed unit and scale win over the selected unit', () => {
  assert.equal(km('42.3 Gm', 'm'), 42_300_000)
  assert.equal(km('12mm', 'm'), 12_000)
  assert.equal(km('800m'), 0.8)
  assert.equal(km('50M'), 50_000_000)
  assert.equal(km('50 million km', 'm'), 50_000_000)
  assert.equal(km('3 milliards'), 3_000_000_000)
  assert.equal(km('1 AU'), 149_597_871)
  assert.equal(parseDistance('5 Gm', 'km')?.typedUnit, true)
  assert.equal(parseDistance('5 million', 'km')?.typedUnit, false)
})

test('parseDistance: unreadable input', () => {
  for (const s of ['', '0', 'abc', '-5', '5 parsecs', '1,2,3', '5 km km', '.']) assert.equal(parseDistance(s, 'km'), null, s)
})

test('formatting', () => {
  assert.equal(formatKm(0.33), '330 m')
  assert.equal(formatKm(5837), '5,837 km')
  assert.equal(formatKm(384_400), '384,400 km')
  assert.equal(formatKm(55_000_000), '55 million km')
  assert.equal(formatKm(4_300_000_000), '4.3 billion km')
  assert.equal(formatKm(9.4607e12), '1 light-year')
  assert.equal(formatGame(500), '')
  assert.equal(formatGame(384_400), '384 Mm')
  assert.equal(formatGame(55_000_000), '55 Gm')
})

test('nearest and ratioLabel', () => {
  assert.equal(nearest(500).name, 'Paris → Bordeaux')
  assert.equal(nearest(380_000).name, 'Earth → Moon')
  assert.equal(nearest(0.0001).name, LANDMARKS[0]!.name)
  assert.equal(ratioLabel(500, 499), 'About the same as')
  assert.equal(ratioLabel(800, 499), '1.6 ×')
  assert.equal(ratioLabel(310, 499), '62% of')
})
