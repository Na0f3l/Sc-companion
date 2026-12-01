// Tests de l'assemblage des blueprints (sans réseau) : `npm test` dans service/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildBlueprints, buildSpots, sizeOf, variantOf } from './blueprints.ts'

const ing = (name: string, scu: number | null, qty: number | null = null) => ({ name, quantity_scu: scu, quantity: qty })
const bp = (key: string, name: string, ingredients: unknown[], type = 'Shield') => ({
  key,
  output_name: name,
  craft_time_seconds: 600,
  is_available_by_default: false,
  output: { type_label: type },
  ingredients,
})

test('buildBlueprints: units, methods inherited from the raw ore, empty recipes dropped', () => {
  const b = buildBlueprints({
    version: '4.10.3-LIVE',
    blueprints: [
      bp('BP_CRAFT_SHLD_S02_Foo', 'Foo', [ing('Agricium', 0.4), ing('Hadanite', null, 7)]),
      bp('BP_CRAFT_Empty', 'Empty', []),
    ],
    commodities: [
      { name: 'Agricium', methods: [] },
      { name: 'Agricium (Ore)', methods: ['Ship'], refined_version: { name: 'Agricium' } },
      { name: 'Hadanite', methods: ['FPS'] },
    ],
  })
  assert.equal(b.blueprints.length, 1)
  assert.deepEqual(b.blueprints[0], { id: 'BP_CRAFT_SHLD_S02_Foo', name: 'Foo', type: 'Shield', size: 2, time: 600, free: false, inputs: [['Agricium', 0.4], ['Hadanite', 7]] })
  assert.deepEqual(b.materials.Agricium, { unit: 'scu', methods: ['Ship'] })
  assert.deepEqual(b.materials.Hadanite, { unit: 'unit', methods: ['FPS'] })
  assert.equal(b.gameVersion, '4.10.3-LIVE')
})

test('buildBlueprints: same name, type and size get a variant from the key', () => {
  const b = buildBlueprints({
    version: null,
    commodities: [],
    blueprints: [
      bp('BP_CRAFT_COOL_ORIG_S04_890J_SCItem', 'Serac', [ing('Iron', 1)]),
      bp('BP_CRAFT_COOL_RSI_S04_Polaris_SCItem', 'Serac', [ing('Iron', 1)]),
      bp('BP_CRAFT_RADR_S03_BroadSpec', 'BroadSpec', [ing('Iron', 1)]),
      bp('BP_CRAFT_RADR_S02_BroadSpec_Lite', 'BroadSpec', [ing('Iron', 1)]),
    ],
  })
  assert.deepEqual(b.blueprints.map((x) => [x.name, x.variant]), [
    ['BroadSpec', undefined], // tailles différentes : rien à ajouter
    ['BroadSpec', undefined],
    ['Serac', '890J'],
    ['Serac', 'Polaris'],
  ])
})

test('sizeOf / variantOf', () => {
  assert.equal(sizeOf('BP_CRAFT_AMRS_LaserCannon_S1'), 1)
  assert.equal(sizeOf('BP_CRAFT_qrt_specialist_heavy_core_01_01_12'), null)
  assert.equal(variantOf('BP_CRAFT_POWR_AEGS_S04_Idris_SCItem'), 'Idris')
})

test('buildSpots: main or secondary rock, quality bands, mining bases and duplicates merged', () => {
  const mat = (key: string, qmin: number, qmax: number, pmin: number, pmax: number) => ({ key, quality_min: qmin, quality_max: qmax, min_percentage: pmin, max_percentage: pmax, group_probability_percent: 10, relative_probability_percent: 28.5 })
  const rock = (label: string, mats: unknown[]) => ({ label, clustering: { min_size: 3, max_size: 5 }, materials: mats })
  const loc = (name: string, resources: unknown[]) => ({ display_name: name, system: 'Stanton System', type: 'Asteroid', parent_name: 'Stanton', resources })
  const agri = rock('Agricium', [mat('Ore_Agricium', 245, 490, 24.3, 74.3), mat('Ore_Agricium', 501, 1000, 9.7, 15.7)])
  const asla = rock('Aslarite', [mat('Raw_Aslarite', 245, 490, 39, 83), mat('Ore_Agricium', 395, 789, 2, 5)])
  const s = buildSpots({
    key: 'Ore_Agricium',
    locations: [loc('ARC L3', [agri, agri]), loc('Mining Base #01K', [asla]), loc('Mining Base #0YX', [asla])],
  })
  assert.equal(s.length, 2)
  assert.deepEqual(s[0], { place: 'ARC L3', parent: 'Stanton', system: 'Stanton', kind: 'Asteroid', rock: 'Agricium', main: true, cluster: [3, 5], spawn: 10, occ: 28.5, bands: [[245, 490, 24.3, 74.3], [501, 1000, 9.7, 15.7]] })
  assert.equal(s[1]!.place, 'Mining bases')
  assert.equal(s[1]!.n, 2)
  assert.equal(s[1]!.main, false) // l'Agricium n'est qu'un appoint dans une roche d'Aslarite
})

test('buildBlueprints: materials without game locations get the notes from the missions', () => {
  const b = buildBlueprints({ version: null, commodities: [], blueprints: [bp('BP_X', 'X', [ing('Sadaryx', null, 4)])] })
  assert.equal(b.materials.Sadaryx!.methods[0], 'FPS')
  assert.match(b.materials.Sadaryx!.where!, /Keeger Belt/)
})
