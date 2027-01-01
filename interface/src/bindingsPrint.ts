// Feuilles à imprimer de la fenêtre Bindings : chaque feuille (BindingsPrint.vue) est mise dans une image SVG, dessinée
// sur un canvas, puis rendue en PNG ou en page de PDF. Aucune bibliothèque : le PDF ne contient que ces images.
import { pdfOf, type GrayImage } from './pdf'

// A4 paysage, à 300 points par pouce
export const SHEET_W = 2480
export const SHEET_H = 1754
const OUT_W = 3508
const OUT_H = 2481

const dataUrlOf = async (url: string): Promise<string> => {
  const blob = await (await fetch(url)).blob()
  return new Promise((ok, ko) => {
    const r = new FileReader()
    r.onload = () => ok(r.result as string)
    r.onerror = () => ko(r.error)
    r.readAsDataURL(blob)
  })
}

/** Les styles de la page, polices comprises : une image SVG ne va rien chercher au-dehors. */
async function pageCss(): Promise<string> {
  const out: string[] = []
  for (const sheet of document.styleSheets) {
    for (const rule of sheet.cssRules) {
      if (!(rule instanceof CSSFontFaceRule)) {
        out.push(rule.cssText)
        continue
      }
      const url = /url\("?([^")]+\.woff2[^")]*)"?\)/.exec(rule.style.getPropertyValue('src'))?.[1]
      const weight = rule.style.getPropertyValue('font-weight')
      if (!url || weight === '400') continue // les feuilles n'utilisent que 500 et 600
      const data = await dataUrlOf(new URL(url, sheet.href ?? document.baseURI).href)
      out.push(`@font-face{font-family:${rule.style.getPropertyValue('font-family')};font-weight:${weight};src:url(${data}) format("woff2")}`)
    }
  }
  return out.join('\n')
}

let css: Promise<string> | null = null

async function draw(sheet: HTMLElement): Promise<HTMLCanvasElement> {
  css ??= pageCss()
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ width: OUT_W, height: OUT_H, viewBox: `0 0 ${SHEET_W} ${SHEET_H}` })) svg.setAttribute(k, String(v))
  const style = document.createElementNS(NS, 'style')
  style.textContent = await css
  const box = document.createElementNS(NS, 'foreignObject')
  box.setAttribute('width', String(SHEET_W))
  box.setAttribute('height', String(SHEET_H))
  box.append(sheet.cloneNode(true))
  svg.append(style, box)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}` // un blob: rendrait le canvas illisible
  await img.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: OUT_W, height: OUT_H })
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, OUT_W, OUT_H)
  ctx.drawImage(img, 0, 0, OUT_W, OUT_H)
  return canvas
}

export async function sheetToPng(sheet: HTMLElement): Promise<Blob> {
  const canvas = await draw(sheet)
  return new Promise((ok, ko) => canvas.toBlob((b) => (b ? ok(b) : ko(new Error('PNG'))), 'image/png'))
}

async function grayOf(canvas: HTMLCanvasElement): Promise<GrayImage> {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, OUT_W, OUT_H)
  const gray = new Uint8Array(OUT_W * OUT_H)
  for (let i = 0; i < gray.length; i++) gray[i] = (data[i * 4]! * 77 + data[i * 4 + 1]! * 150 + data[i * 4 + 2]! * 29) >> 8
  const zipped = new Blob([gray]).stream().pipeThrough(new CompressionStream('deflate'))
  return { w: OUT_W, h: OUT_H, data: new Uint8Array(await new Response(zipped).arrayBuffer()) }
}

export async function sheetsToPdf(sheets: HTMLElement[]): Promise<Blob> {
  const pages: GrayImage[] = []
  for (const s of sheets) pages.push(await grayOf(await draw(s))) // une à la fois : ~45 Mo de pixels chacune
  return new Blob([pdfOf(pages)], { type: 'application/pdf' })
}
