// Tests des touches clavier et souris de la fenêtre Bindings : `npm test` dans interface/.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { actionsOf, bySlot, parseLayout, setDouble, splitCombo, writeLayout, type Catalog } from '../bindings.ts'
import { clashesAt, clearedIn, findIssues, give, lostRemovals, removeAll } from '../bindingsCheck.ts'

const file = (actions: Record<string, string[]>): string =>
  `<ActionMaps version="1" profileName="t">\n <actionmap name="move">\n${Object.entries(actions).map(([n, l]) => `  <action name="${n}">\n${l.map((i) => `   <rebind input="${i}"/>\n`).join('')}  </action>`).join('\n')}\n </actionmap>\n</ActionMaps>\n`
const catalog: Catalog = {
  gameVersion: 't',
  maps: [{
    n: 'move', l: 'Move',
    a: [{ n: 'esp' }, { n: 'boost', b: 'lshift', j: 'button1' }, { n: 'gear', b: 'n' }, { n: 'dock', b: 'n' }, { n: 'power', b: 'f5+lalt' }, { n: 'fire', m: 'mouse1' }, { n: 'pitch_mouse', m: 'maxis_y', o: 1 }, { n: 'ok', b: 'enter|np_enter' }, { n: 'roll', b: 'q', d: 1 }],
  }],
}
const pages = [{ key: 'flight', maps: ['move'] }]
const keys = (xml: string): Record<string, string> =>
  Object.fromEntries([...bySlot(catalog, parseLayout(xml), ['move'], 'km')].map(([k, l]) => [k.slice(2), l.map((b) => b.action).join('+')]))

test('key and modifiers, in any order', () => {
  assert.deepEqual(splitCombo('f5+lalt'), { key: 'f5', mods: ['lalt'] })
  assert.deepEqual(splitCombo('lalt+maxis_z'), { key: 'maxis_z', mods: ['lalt'] })
  assert.deepEqual(splitCombo('lshift'), { key: 'lshift', mods: [] })
})
test('game defaults, then what the player changed', () => {
  assert.deepEqual(keys(file({})), { lshift: 'boost', n: 'gear+dock', 'lalt+f5': 'power', mouse1: 'fire', maxis_y: 'pitch_mouse', enter: 'ok', np_enter: 'ok', q: 'roll' })
  const k = keys(file({ gear: ['kb1_lalt+g', 'js2_button3'], boost: ['kb1_ '], fire: ['js1_button1'], ok: ['kb1_space'] }))
  assert.deepEqual([k['lalt+g'], k.n, k.lshift, k.mouse1, k.enter, k.space], ['gear', 'dock', undefined, 'fire', undefined, 'ok'])
})
test('mouse-only actions are not offered to the sticks', () => {
  const names = (d: 'js' | 'km') => actionsOf(catalog, parseLayout(file({})), ['move'], d)[0]!.a.map((a) => a.n)
  assert.ok(names('km').includes('pitch_mouse') && !names('js').includes('pitch_mouse'))
})
test('changing a key leaves the stick alone, and the other way round', () => {
  const l = parseLayout(file({ gear: ['js2_button3'] }))
  const next = give(catalog, l, 'move', 'gear', 0, 'lalt+g')
  assert.match(writeLayout(next), /input="kb1_lalt\+g"\/>\s*<rebind input="js2_button3"/)
  const back = removeAll(next, bySlot(catalog, next, ['move'], 'km').get('0:lalt+g')!)
  assert.match(writeLayout(back), /input="kb1_ "\/>\s*<rebind input="js2_button3"/)
  assert.match(writeLayout(give(catalog, next, 'move', 'gear', 1, 'button9')), /kb1_lalt\+g"\/>\s*<rebind input="js1_button9"/)
})
test('from the keyboard to the mouse: the old key is cleared first', () => {
  const l = give(catalog, parseLayout(file({})), 'move', 'gear', 0, 'mouse4')
  assert.match(writeLayout(l), /input="kb1_ "\/>\s*<rebind input="mo1_mouse4"/)
  assert.deepEqual(bySlot(catalog, l, ['move'], 'km').get('0:mouse4')!.map((b) => b.action), ['gear'])
  assert.deepEqual(bySlot(catalog, l, ['move'], 'km').get('0:n')!.map((b) => b.action), ['dock'])
})
test('double tap on a key', () => {
  const l = parseLayout(file({}))
  const b = bySlot(catalog, l, ['move'], 'km').get('0:lshift')![0]!
  assert.match(writeLayout(setDouble(l, b, true)), /input="kb1_lshift" multiTap="2"/)
  assert.equal(bySlot(catalog, l, ['move'], 'km').get('0:q')![0]!.press, 'double')
})
test('conflicts: what the game shares by default is fine, a change by the player is not', () => {
  const find = (xml: string) => findIssues(catalog, parseLayout(xml), pages, 'km').map((i) => `${i.key} ${i.actions.map((a) => a.action).join('+')}`)
  assert.deepEqual(find(file({})), [])
  assert.deepEqual(find(file({ esp: ['kb1_lshift'] })), ['0:lshift esp+boost'])
  assert.deepEqual(find(file({ esp: ['kb1_lalt+n'] })), [])
  assert.deepEqual(clashesAt(catalog, parseLayout(file({})), ['move'], 'move', 'esp', 0, 'lshift')!.others.map((b) => b.action), ['boost'])
})
test('keys removed in the game but lost by the export', () => {
  const cleared = clearedIn(file({ gear: ['kb1_ '], boost: ['js1_ '] }))
  assert.deepEqual(lostRemovals(catalog, parseLayout(file({})), cleared, 'km').map((b) => b.action), ['gear'])
  assert.deepEqual(lostRemovals(catalog, parseLayout(file({})), cleared).map((b) => b.action), ['boost'])
})
