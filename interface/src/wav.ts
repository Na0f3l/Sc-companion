// Découpe d'un son d'alerte : fonctions pures, sans navigateur (testées). Temps en secondes.
// Toujours le même format en sortie (WAV mono 16 bits, court) : lu par tous les appareils, léger en mémoire.
export const MAX_SECONDS = 4 // une alerte reste 1,5 s à l'écran
export const MIN_SECONDS = 0.05
const SILENCE = 0.01
const PEAK = 0.95
const FADE_IN = 0.003 // une coupe en plein son claquerait
const FADE_OUT = 0.02

export interface Range {
  start: number
  end: number
}

/** Portion proposée au départ : sans le silence du début ni de la fin, MAX_SECONDS au plus. null : rien d'audible. */
export function autoRange(samples: Float32Array, rate: number): Range | null {
  const first = samples.findIndex((v) => Math.abs(v) > SILENCE)
  if (first < 0) return null
  let last = samples.length - 1
  while (Math.abs(samples[last]!) <= SILENCE) last--
  return clampRange({ start: first / rate, end: (last + 1) / rate }, samples.length / rate)
}

const within = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))

/** Portion valide dans un son de `total` secondes (le début est gardé, la fin s'adapte). */
export function clampRange(r: Range, total: number): Range {
  const start = within(r.start, 0, Math.max(0, total - MIN_SECONDS))
  return { start, end: within(r.end, Math.min(total, start + MIN_SECONDS), Math.min(total, start + MAX_SECONDS)) }
}
/** Bord déplacé à `t` : au-delà de la durée maximale, l'autre bord suit. */
export function dragEdge(r: Range, edge: 'start' | 'end', t: number, total: number): Range {
  if (edge === 'start') {
    const start = within(t, 0, r.end - MIN_SECONDS)
    return { start, end: Math.min(r.end, start + MAX_SECONDS) }
  }
  const end = within(t, r.start + MIN_SECONDS, total)
  return { start: Math.max(r.start, end - MAX_SECONDS), end }
}
/** Portion déplacée telle quelle. */
export function moveRange(r: Range, start: number, total: number): Range {
  const len = r.end - r.start
  const s = within(start, 0, Math.max(0, total - len))
  return { start: s, end: s + len }
}

/** Portion découpée, ramenée au même volume que les autres sons. null : silence. */
export function cutSound(samples: Float32Array, rate: number, r: Range): Float32Array | null {
  const out = samples.slice(Math.round(r.start * rate), Math.round(r.end * rate))
  const peak = out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
  if (peak <= SILENCE) return null
  const fadeIn = Math.max(1, FADE_IN * rate)
  const fadeOut = Math.max(1, FADE_OUT * rate)
  for (let i = 0; i < out.length; i++) out[i]! *= (PEAK / peak) * Math.min(1, i / fadeIn, (out.length - 1 - i) / fadeOut)
  return out
}

/** Hauteur du son (0 à 1) pour chaque colonne du graphique. Au plus 400 mesures par colonne : rapide même sur 5 minutes. */
export function peaks(samples: Float32Array, rate: number, view: Range, columns: number): Float32Array {
  const out = new Float32Array(columns)
  const from = view.start * rate
  const step = ((view.end - view.start) * rate) / columns
  const stride = Math.max(1, Math.floor(step / 400))
  for (let c = 0; c < columns; c++) {
    const a = Math.floor(from + c * step)
    const b = Math.min(samples.length, Math.max(a + 1, Math.floor(from + (c + 1) * step)))
    let max = 0
    for (let i = a; i < b; i += stride) max = Math.max(max, Math.abs(samples[i]!))
    out[c] = max
  }
  return out
}

export function encodeWav(samples: Float32Array, rate: number): ArrayBuffer {
  const buf = new ArrayBuffer(44 + samples.length * 2)
  const v = new DataView(buf)
  const text = (at: number, s: string): void => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  v.setUint32(4, 36 + samples.length * 2, true)
  text(8, 'WAVEfmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true) // PCM
  v.setUint16(22, 1, true) // mono
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  text(36, 'data')
  v.setUint32(40, samples.length * 2, true)
  samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, s)) * 32767), true))
  return buf
}
