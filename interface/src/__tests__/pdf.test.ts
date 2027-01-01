import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pdfOf } from '../pdf.ts'

test('PDF: every offset of the table points to its object', () => {
  const img = { w: 1, h: 1, data: new Uint8Array([120, 156, 99, 0, 0, 0, 1, 0, 1]) }
  const pdf = Buffer.from(pdfOf([img, img])).toString('latin1')
  const at = Number(/startxref\n(\d+)/.exec(pdf)![1])
  assert.equal(pdf.slice(at, at + 4), 'xref')
  const offsets = [...pdf.slice(at).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]))
  assert.equal(offsets.length, 8) // catalogue, liste, 2 × (page, dessin, image)
  offsets.forEach((o, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj\n`, o)))
  assert.match(pdf, /\/Count 2 \/Kids \[3 0 R 6 0 R\]/)
})
