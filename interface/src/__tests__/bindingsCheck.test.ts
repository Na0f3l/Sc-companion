// Tests de la vérification des touches : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { boundOf, parseLayout, type Catalog } from '../bindings.ts'
import { clashesAt, clearedIn, findIssues, lostRemovals, mfdOf, removeAll, restoreMfd } from '../bindingsCheck.ts'

const file = (maps: Record<string, Record<string, string>>): string =>
  `<ActionMaps version="1" profileName="t">\n${Object.entries(maps)
    .map(([m, a]) => ` <actionmap name="${m}">\n${Object.entries(a).map(([n, i]) => `  <action name="${n}">\n   <rebind input="${i}"/>\n  </action>`).join('\n')}\n </actionmap>`)
    .join('\n')}\n</ActionMaps>\n`

const catalog: Catalog = {
  gameVersion: 't',
  maps: [
    { n: 'move', l: 'Move', a: [{ n: 'esp' }, { n: 'limit' }, { n: 'strafe', j: 'button9' }, { n: 'look', k: 'long' }] },
    { n: 'spaceship_weapons', l: 'Guns', a: [{ n: 'guns_next' }, { n: 'v_weapon_preset_emp' }] },
    { n: 'spaceship_missiles', l: 'Missiles', a: [{ n: 'missiles_more' }] },
    { n: 'spaceship_power', l: 'Power', a: [{ n: 'shields' }, { n: 'engines' }] },
    { n: 'vehicle_mfd', l: 'MFD', a: [{ n: 'mfd_next' }] },
  ],
}
const pages = [{ key: 'flight', maps: catalog.maps.map((m) => m.n) }]
const issues = (maps: Parameters<typeof file>[0]) => findIssues(catalog, parseLayout(file(maps)), pages).map((i) => `${i.level} ${i.actions.map((a) => a.action).join('+')}`)

test('same button, same press: conflict', () => {
  assert.deepEqual(issues({ move: { esp: 'js2_button13', limit: 'js2_button13' } }), ['conflict esp+limit'])
})
test('another press, another button or another stick: nothing', () => {
  assert.deepEqual(issues({ move: { esp: 'js2_button13', look: 'js2_button13', limit: 'js1_button13' } }), [])
})
test('a game default counts too', () => {
  assert.deepEqual(issues({ move: { esp: 'js1_button9' } }), ['conflict esp+strafe'])
})
test('guns with missiles, grouped power, special equipment: shared, not a conflict', () => {
  assert.deepEqual(issues({ spaceship_weapons: { guns_next: 'js2_button6' }, spaceship_missiles: { missiles_more: 'js2_button6' } }), ['shared guns_next+missiles_more'])
  assert.deepEqual(issues({ spaceship_power: { shields: 'js2_button29', engines: 'js2_button29' } }), ['shared shields+engines'])
  assert.deepEqual(issues({ move: { esp: 'js1_hat1_left' }, spaceship_weapons: { v_weapon_preset_emp: 'js1_hat1_left' } }), ['shared esp+v_weapon_preset_emp'])
})
test('conflicts first, limited to the actions that clash, with an id that does not depend on the order', () => {
  assert.deepEqual(issues({ spaceship_power: { shields: 'js1_button2', engines: 'js1_button2' }, move: { esp: 'js1_button3', limit: 'js1_button3' }, spaceship_weapons: { v_weapon_preset_emp: 'js1_button3' } }), ['conflict esp+limit', 'shared shields+engines'])
  const id = (m: Record<string, string>) => findIssues(catalog, parseLayout(file({ move: m })), pages)[0]!.id
  assert.equal(id({ esp: 'js1_button3', limit: 'js1_button3' }), id({ limit: 'js1_button3', esp: 'js1_button3' }))
})

test('defaults removed in the game but lost by the export', () => {
  const active = file({ move: { strafe: 'js3_ ', esp: 'js1_button2' } })
  assert.deepEqual([...clearedIn(active)], ['move/strafe'])
  const l = parseLayout(file({ move: { esp: 'js1_button2' } }))
  const lost = lostRemovals(catalog, l, clearedIn(active))
  assert.deepEqual(lost.map((b) => b.action), ['strafe'])
  const fixed = removeAll(l, lost)
  assert.equal(boundOf(fixed, 'move', catalog.maps[0]!.a[2]!), null)
  assert.deepEqual(lostRemovals(catalog, fixed, clearedIn(active)), [])
})

test('MFD bindings restored from another file', () => {
  const l = parseLayout(file({ move: { esp: 'js1_button2' } }))
  const old = parseLayout(file({ vehicle_mfd: { mfd_next: 'js1_button7' } }))
  assert.equal(mfdOf(catalog, l).length, 0)
  assert.equal(mfdOf(catalog, restoreMfd(l, old))[0]!.input, 'button7')
})

test('warning before an assignment', () => {
  const l = parseLayout(file({ move: { esp: 'js1_button2' } }))
  const maps = pages[0]!.maps
  assert.deepEqual(clashesAt(catalog, l, maps, 'move', 'limit', 1, 'button2')!.others.map((b) => b.action), ['esp'])
  assert.equal(clashesAt(catalog, l, maps, 'move', 'limit', 1, 'button3'), null)
  assert.equal(clashesAt(catalog, l, maps, 'move', 'look', 1, 'button2'), null) // appui long
})
