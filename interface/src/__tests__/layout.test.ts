import assert from 'node:assert/strict'
import { test } from 'node:test'
import { BASE_MAX, BASE_ZONE, fromLegacy, type Layout, PAGE_MAX, parseLayout, place, remove, shiftPage, slotOf, toggleMode } from '../layout.ts'

const make = (): Layout => ({
  base: ['x'],
  off: [],
  pages: [
    { id: 'fav', label: 'Favorites', icon: 'star', modes: [], keys: [] },
    { id: 'p', label: 'P', icon: 'ship', seated: true, modes: ['flight'], keys: ['a', 'b', 'c'] },
    { id: 'q', label: 'Q', icon: 'ship', seated: true, modes: [], keys: ['a'] },
  ],
})
const keys = (l: Layout, id: string) => l.pages.find((p) => p.id === id)!.keys

test('place: takes the spot of the tapped key, both ways', () => {
  const l = make()
  place(l, 'a', 'p', 2, 'p')
  assert.deepEqual(keys(l, 'p'), ['b', 'c', 'a'])
  place(l, 'a', 'p', 0, 'p')
  assert.deepEqual(keys(l, 'p'), ['a', 'b', 'c'])
})
test('place: same key on several screens, never twice on one', () => {
  const l = make()
  place(l, 'b', 'q')
  assert.deepEqual([keys(l, 'p'), keys(l, 'q')], [['a', 'b', 'c'], ['a', 'b']])
  place(l, 'a', 'q', 1, 'p') // déplacée depuis p, déjà dans q
  assert.deepEqual([keys(l, 'p'), keys(l, 'q')], [['b', 'c'], ['b', 'a']])
})
test('place: a full zone refuses and loses nothing', () => {
  const l = make()
  l.base = Array.from({ length: BASE_MAX }, (_, i) => `k${i}`)
  assert.equal(place(l, 'a', BASE_ZONE, 0, 'p'), false)
  assert.deepEqual(keys(l, 'p'), ['a', 'b', 'c'])
  assert.equal(place(l, 'k0', BASE_ZONE, 3, BASE_ZONE), true) // réordonner reste possible
  assert.equal(l.base.length, BASE_MAX)
})
test('slotOf: the preview while dragging matches what place() does', () => {
  const all = ['a', 'b', 'c', 'd', 'e']
  for (let from = 0; from < all.length; from++)
    for (let to = 0; to < all.length; to++) {
      const l = make()
      l.pages[1]!.keys = [...all]
      place(l, all[from]!, 'p', to, 'p')
      const preview: string[] = []
      all.forEach((a, i) => (preview[slotOf(i, from, to)] = a))
      assert.deepEqual(preview, keys(l, 'p'))
    }
})
test('remove, shiftPage, toggleMode', () => {
  const l = make()
  remove(l, 'a', 'p')
  assert.deepEqual([keys(l, 'p'), keys(l, 'q')], [['b', 'c'], ['a']])
  shiftPage(l, 'q', -1)
  shiftPage(l, 'fav', -1) // déjà au bord
  assert.deepEqual(l.pages.map((p) => p.id), ['fav', 'q', 'p'])
  toggleMode(l, 'q', 'flight')
  assert.deepEqual(l.pages.map((p) => p.modes), [[], ['flight'], []])
  toggleMode(l, 'q', 'flight')
  assert.deepEqual(l.pages[1]!.modes, [])
})
test('fromLegacy: favorites and hidden keys are carried over', () => {
  const fav = Array.from({ length: PAGE_MAX + 2 }, (_, i) => `f${i}`)
  const l = fromLegacy(make(), fav, ['b', 'x'])
  assert.deepEqual(l.pages.map((p) => [p.id, p.keys.length]), [['fav', 14], ['fav2', 2], ['p', 2], ['q', 1]])
  assert.deepEqual([l.base, l.off], [[], ['b', 'x']])
})
test('parseLayout: round trip, and rejects or repairs bad data', () => {
  assert.deepEqual(parseLayout(JSON.stringify(make())), make())
  for (const raw of ['', 'default', 'null', '{}', '[1]']) assert.equal(parseLayout(raw), null)
  const l = parseLayout('{"pages":[null,{"id":"a","keys":["k","k",3]},{"id":"a"}]}')
  assert.deepEqual(l, { base: [], off: [], pages: [{ id: 'a', label: '', icon: '', modes: [], keys: ['k'] }] })
})
