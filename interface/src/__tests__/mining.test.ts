// Tests du Mining Signature Finder : `npm test` dans interface/ (Node exécute le TypeScript directement).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLUSTER_MAX, RARITIES, byRarity, clampMax, likelyMax, rocksFor, shownFor, clipboardLine, clipboardText, identify, multiples, parseSignature, type Mineral, type Signature } from '../mining.ts'
import data from '../data/mining.json' with { type: 'json' }

const ship = data.ship as Mineral[]
const ground = data.ground as Signature[]
const iron = ship.find((m) => m.name === 'Iron')!

// ---- Données ----
test('dataset: valid, unique entries', () => {
  const names = new Set<string>()
  const values = new Set<number>()
  for (const m of ship) {
    assert.ok(Number.isInteger(m.rs) && m.rs > 0, `${m.name}: rs`)
    assert.ok((RARITIES as readonly string[]).includes(m.rarity), `${m.name}: rarity`)
    assert.ok(!names.has(m.name), `${m.name}: duplicate name`)
    assert.ok(!values.has(m.rs), `${m.name}: duplicate base RS`)
    names.add(m.name)
    values.add(m.rs)
  }
  // identifiants UEX : entiers positifs ou null, au moins une forme, jamais deux minerais sur le même id
  const uexIds = new Set<number>()
  for (const m of ship) {
    const ids = [m.uex?.refined, m.uex?.raw]
    assert.ok(ids.every((v) => v === null || (Number.isInteger(v) && v! > 0)), `${m.name}: uex ids`)
    assert.ok(ids.some((v) => v !== null), `${m.name}: no uex id`)
    for (const v of ids) if (v !== null) {
      assert.ok(!uexIds.has(v!), `${m.name}: uex id ${v} reused`)
      uexIds.add(v!)
    }
  }
  assert.equal(ship.length, 26)
  assert.deepEqual(data.rarities, [...RARITIES])
  assert.deepEqual(ground.map((g) => g.rs), [3000, 4000])
})

// ---- Multiples ----
test('multiples: Iron 1 to 10 rocks', () => {
  assert.deepEqual(multiples(iron.rs, 10), [4270, 8540, 12810, 17080, 21350, 25620, 29890, 34160, 38430, 42700])
})

test('multiples: configurable maximum, clamped', () => {
  assert.deepEqual(multiples(4270, 3), [4270, 8540, 12810])
  assert.equal(multiples(4270, 0).length, 1)
  assert.equal(multiples(4270, 1000).length, 30)
  assert.equal(multiples(4270, Number.NaN).length, 6)
  assert.equal(clampMax(4.6), 5)
})

test('multiples: invalid base gives nothing', () => {
  assert.deepEqual(multiples(0), [])
  assert.deepEqual(multiples(-4270), [])
  assert.deepEqual(multiples(42.5), [])
})

// ---- Recherche inverse ----
test('identify: exact match', () => {
  const r = identify(12810, ship)
  assert.equal(r.length, 1)
  assert.equal(r[0]!.item.name, 'Iron')
  assert.equal(r[0]!.rocks, 3)
})

test('identify: single rock is its base signature', () => {
  assert.deepEqual(identify(3170, ship).map((m) => [m.item.name, m.rocks]), [['Quantainium', 1]])
})

test('identify: ambiguous signatures return every match', () => {
  // l'ancienne ambiguïté 19200 = 6 × 3200 (Savrilium) = 5 × 3840 (Aslarite) ne vaut plus qu'Aslarite (Savrilium : 2 roches max)
  assert.deepEqual(identify(19200, ship).map((m) => [m.item.name, m.rocks]), [['Aslarite', 5]])
  assert.deepEqual(identify(38700, ship, 10), []) // 10 × Tungsten, 9 × Ice : amas impossibles
  // ground deposits: 12000 = 4 × 3000 = 3 × 4000
  assert.deepEqual(identify(12000, ground).map((m) => m.rocks), [3, 4])
})

test('identify: respects the maximum rock count and the cluster size of each rarity', () => {
  assert.equal(identify(25620, ship).length, 1) // 6 × Iron (common : 6 max)
  assert.equal(identify(25620, ship, 5).length, 0) // réglage plus bas
  assert.equal(identify(9600, ship).length, 0) // 3 × Savrilium : legendary, 2 max
  assert.deepEqual(identify(12000, ground, 4).map((m) => m.rocks), [3, 4]) // dépôts au sol : pas de plafond de rareté
})

test('rocksFor: setting capped by rarity', () => {
  assert.deepEqual(CLUSTER_MAX, { legendary: 2, epic: 3, rare: 4, uncommon: 5, common: 6 })
  assert.equal(rocksFor(iron, 8), 6)
  assert.equal(rocksFor(iron, 3), 3)
  assert.equal(rocksFor({ name: 'Deposit', rs: 3000 }, 8), 8)
})

test('shownFor: the setting decides what is shown, beyond the rarity cap', () => {
  assert.equal(shownFor(iron, 10), 10)
  assert.equal(shownFor(iron, 3), 3)
  assert.equal(shownFor({ name: 'Deposit', rs: 3000, maxRocks: 25 }, 8), 25)
  assert.equal(likelyMax(iron), CLUSTER_MAX[iron.rarity])
  assert.equal(likelyMax({ name: 'Deposit', rs: 3000 }), Infinity)
  assert.equal(clipboardLine(iron, 8).split(', ').length, 8)
})

test('identify: no exact match', () => {
  assert.deepEqual(identify(12811, ship), [])
  assert.deepEqual(identify(1000, ship), []) // below any single rock
})

test('identify: invalid inputs', () => {
  for (const v of [0, -4270, 4270.5, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(identify(v, ship), [], String(v))
})

// ---- Saisie ----
test('parseSignature: accepted formats', () => {
  assert.equal(parseSignature('12810'), 12810)
  assert.equal(parseSignature(' 12 810 '), 12810)
  assert.equal(parseSignature('12,810'), 12810)
  assert.equal(parseSignature('12.810'), 12810)
  assert.equal(parseSignature('RS 12810'), 12810)
  assert.equal(parseSignature('rs: 4270'), 4270)
  assert.equal(parseSignature('4270 RS'), 4270)
  assert.equal(parseSignature('1,234,567'), 1234567)
})

test('parseSignature: rejected inputs', () => {
  for (const v of ['', '   ', 'abc', '-4270', '0', '12.5', '4270.5', '12,81', '1e4', '12 81 0', 'Infinity']) assert.equal(parseSignature(v), null, JSON.stringify(v))
})

// ---- Presse-papiers ----
test('clipboard: compact format', () => {
  assert.equal(clipboardLine(iron, 4), 'Iron RS: 4270, 8540, 12810, 17080')
  assert.equal(clipboardText([iron, { name: 'Gold', rs: 3585 }], 2), 'Iron RS: 4270, 8540\nGold RS: 3585, 7170')
  assert.equal(clipboardText([]), '')
})

// ---- Tri ----
test('byRarity: rarest first, alphabetical inside', () => {
  const g = byRarity(ship)
  assert.deepEqual(g.map((x) => x.rarity), [...RARITIES])
  assert.deepEqual(g[0]!.items.map((m) => m.name), ['Quantainium', 'Savrilium', 'Stileron'])
})

// ---- Salvage ----
test('salvage: panels at 2000, debris by hull size, multiples without rarity cap', () => {
  const salvage = data.salvage as Signature[]
  assert.deepEqual(salvage.map((s) => s.rs), [2000, 1700, 1850, 2400, 3000])
  assert.deepEqual(identify(8000, salvage).map((m) => [m.item.name, m.rocks]), [['Salvage panel', 4]])
  assert.equal(rocksFor(salvage[0]!, 8), 8)
})

test('ground deposits: clusters of up to 25 gems, whatever the setting (39000 = 13 × 3000)', () => {
  assert.deepEqual(identify(39000, ground, 8).map((m) => [m.item.name, m.rocks]), [['Small ground deposit', 13]])
  assert.deepEqual(identify(54000, ground, 8).map((m) => [m.item.name, m.rocks]), [['Small ground deposit', 18]])
  assert.equal(identify(78000, ground).length, 0) // 26 × 3000 : hors amas ; 19.5 × 4000 : non entier
})
