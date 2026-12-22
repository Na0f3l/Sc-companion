import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gridFor } from '../grid.ts'

test('gridFor: landscape never exceeds 2 rows, and uses both from 5 keys', () => {
  for (let n = 1; n <= 14; n++) {
    const g = gridFor(n, 820, 264)
    assert.ok(g.rows <= 2 && g.cols <= 7 && g.cols * g.rows >= n, `${n} keys`)
  }
  assert.deepEqual(gridFor(6, 820, 264), { cols: 3, rows: 2 })
  assert.deepEqual(gridFor(14, 820, 264), { cols: 7, rows: 2 })
  assert.deepEqual(gridFor(3, 820, 264), { cols: 3, rows: 1 })
})

test('gridFor: portrait fills the height', () => {
  assert.deepEqual(gridFor(3, 380, 650), { cols: 1, rows: 3 })
  assert.deepEqual(gridFor(8, 380, 650), { cols: 2, rows: 4 })
  assert.deepEqual(gridFor(10, 380, 650), { cols: 2, rows: 5 })
})

test('gridFor: no size yet, no key', () => {
  assert.deepEqual(gridFor(8, 0, 0), { cols: 4, rows: 2 })
  assert.deepEqual(gridFor(0, 380, 650), { cols: 1, rows: 1 })
})
