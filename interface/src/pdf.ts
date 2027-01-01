// PDF minimal : une image en niveaux de gris (compressée zlib) par page A4 paysage.
export interface GrayImage { w: number; h: number; data: Uint8Array }

const A4 = [841.89, 595.28] as const // points

export function pdfOf(pages: GrayImage[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const put = (x: string | Uint8Array): void => {
    const b = typeof x === 'string' ? enc.encode(x) : x
    parts.push(b)
    size += b.length
  }
  const obj = (head: string, stream?: string | Uint8Array): void => {
    offsets.push(size)
    put(`${offsets.length} 0 obj\n${head}\n`)
    if (stream !== undefined) {
      put('stream\n')
      put(stream)
      put('\nendstream\n')
    }
    put('endobj\n')
  }
  put('%PDF-1.4\n')
  // 1 : catalogue, 2 : liste des pages, puis par page : page, dessin, image
  obj('<< /Type /Catalog /Pages 2 0 R >>')
  obj(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`)
  pages.forEach((p, i) => {
    const n = 3 + i * 3
    const content = `q ${A4[0]} 0 0 ${A4[1]} 0 0 cm /I Do Q`
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4[0]} ${A4[1]}] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`)
    obj(`<< /Length ${content.length} >>`, content)
    obj(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${p.data.length} >>`, p.data)
  })
  const xref = size
  put(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`)
  put(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const out = new Uint8Array(size)
  let at = 0
  for (const b of parts) {
    out.set(b, at)
    at += b.length
  }
  return out
}
