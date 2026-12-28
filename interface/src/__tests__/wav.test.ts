import assert from 'node:assert/strict'
import { test } from 'node:test'
import { autoRange, clampRange, cutSound, dragEdge, encodeWav, moveRange, peaks } from '../wav.ts'

const RATE = 1000
const near = (r: { start: number; end: number } | null, start: number, end: number) =>
  assert.ok(r && Math.abs(r.start - start) < 1e-9 && Math.abs(r.end - end) < 1e-9, JSON.stringify(r))

test('autoRange: skips silence at both ends, 4 s at most, null when silent', () => {
  near(autoRange(new Float32Array(500).fill(0.2, 100, 300), RATE), 0.1, 0.3)
  near(autoRange(new Float32Array(20 * RATE).fill(0.5, 2000), RATE), 2, 6)
  assert.equal(autoRange(new Float32Array(100), RATE), null)
})
test('dragEdge: the other edge follows past the maximum, never crosses', () => {
  near(dragEdge({ start: 5, end: 9 }, 'start', 3, 20), 3, 7)
  near(dragEdge({ start: 5, end: 9 }, 'end', 12, 20), 8, 12)
  near(dragEdge({ start: 5, end: 6 }, 'start', 8, 20), 5.95, 6)
  near(dragEdge({ start: 5, end: 6 }, 'end', 99, 7), 5, 7)
})
test('moveRange and clampRange: stay inside the sound', () => {
  near(moveRange({ start: 1, end: 3 }, 19, 20), 18, 20)
  near(moveRange({ start: 1, end: 3 }, -1, 20), 0, 2)
  near(clampRange({ start: 1, end: 30 }, 3), 1, 3)
  near(clampRange({ start: 9, end: 30 }, 3), 2.95, 3)
})
test('cutSound: only the selection, same loudness, soft edges, null when silent', () => {
  const s = new Float32Array(3000).fill(0.2, 1000, 2000)
  const out = cutSound(s, RATE, { start: 1, end: 1.5 })!
  assert.equal(out.length, 500)
  assert.ok(Math.abs(out[250]! - 0.95) < 1e-6)
  assert.deepEqual([out[0], out.at(-1)], [0, 0])
  assert.equal(s[1500], Math.fround(0.2)) // l'original n'est pas touché
  assert.equal(cutSound(s, RATE, { start: 0, end: 0.5 }), null)
})
test('peaks: one height per column, zoomed in or out', () => {
  const s = new Float32Array(1000)
  s.fill(-0.5, 500)
  assert.deepEqual([...peaks(s, RATE, { start: 0, end: 1 }, 4)], [0, 0, 0.5, 0.5])
  assert.deepEqual([...peaks(s, RATE, { start: 0.499, end: 0.501 }, 4)], [0, 0, 0.5, 0.5])
})
test('encodeWav: header and samples', () => {
  const v = new DataView(encodeWav(new Float32Array([0, 1, -1, 2]), 44100))
  const text = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => v.getUint8(at + i)))
  assert.deepEqual([text(0), text(8), text(36)], ['RIFF', 'WAVE', 'data'])
  assert.deepEqual([v.byteLength, v.getUint32(4, true), v.getUint32(24, true), v.getUint32(40, true)], [52, 44, 44100, 8])
  assert.deepEqual([44, 46, 48, 50].map((at) => v.getInt16(at, true)), [0, 32767, -32767, 32767])
})
