// Changer et découper les sons d'alerte (SoundsPanel, SoundEditor). Chargé avec la fenêtre, jamais avant ; la lecture
// des alertes est dans sound.ts. Le service garde le fichier d'origine (pour redécouper) et l'extrait joué (WAV court).
import type { AlertSound } from './alertSounds'
import { customSounds, defaultSamples, type SoundKind } from './sound'
import { autoRange, clampRange, cutSound, encodeWav, type Range } from './wav'

const RATE = 44100
const MAX_FILE = 10 * 2 ** 20 // même limite que le service (sounds.ts)
export const MAX_SOURCE_SECONDS = 300 // ~50 Mo en mémoire, seulement tant que l'éditeur est ouvert

/** Son ouvert dans l'éditeur. */
export interface Source {
  name: string
  samples: Float32Array
  rate: number
  range: Range
  vol: number
  from: 'file' | 'default'
  upload: Blob | null // fichier d'origine que le service n'a pas encore
}

const urlOf = (key: AlertSound): string => `/alert-sounds/${key}`
async function send(url: string, init: RequestInit): Promise<void> {
  const res = await fetch(url, init).catch(() => null)
  if (res?.status === 404 && init.method === 'PUT') throw new Error('Restart SC Companion to update its service')
  if (!res?.ok) throw new Error(res ? `Not saved (error ${res.status})` : 'Not saved: PC not reachable')
}

/** Fichier audio → échantillons mono (la stéréo est mélangée par le navigateur). */
async function decode(file: Blob): Promise<Float32Array> {
  try {
    const full = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())
    const mono = new OfflineAudioContext(1, Math.max(1, Math.min(full.length, MAX_SOURCE_SECONDS * RATE)), RATE)
    const src = mono.createBufferSource()
    src.buffer = full
    src.connect(mono.destination)
    src.start()
    return (await mono.startRendering()).getChannelData(0)
  } catch {
    throw new Error('This file can’t be read as audio')
  }
}

/** Son actuel d'une alerte, avec sa découpe : le fichier d'origine s'il y en a un, sinon le son de l'appli. */
export async function openSource(key: AlertSound, kind: SoundKind): Promise<Source> {
  const e = customSounds.value[key]
  const saved = (total: number): Range | null => (e?.start !== undefined && e.end !== undefined ? clampRange({ start: e.start, end: e.end }, total) : null)
  if (!e?.v || e.from === 'default') {
    const d = defaultSamples(kind)
    if (!d) throw new Error('Sound not loaded yet, try again')
    const total = d.samples.length / d.rate
    return { ...d, name: 'Default (edited)', range: saved(total) ?? clampRange({ start: 0, end: total }, total), vol: e?.vol ?? 1, from: 'default', upload: null }
  }
  // choisi avant l'éditeur : l'original n'a pas été gardé, l'extrait en tient lieu
  const kept = e.from === 'file'
  const res = await fetch(`${urlOf(key)}${kept ? '/original' : ''}?v=${e.v}`).catch(() => null)
  if (!res?.ok) throw new Error('Sound not found on your PC')
  const blob = await res.blob()
  const samples = await decode(blob)
  const range = (kept && saved(samples.length / RATE)) || autoRange(samples, RATE)
  if (!range) throw new Error('This sound is silent')
  return { name: e.name ?? '', samples, rate: RATE, range, vol: e.vol ?? 1, from: 'file', upload: kept ? null : blob }
}

export async function saveSource(key: AlertSound, s: Source): Promise<void> {
  const clip = cutSound(s.samples, s.rate, s.range)
  if (!clip) throw new Error('Nothing to hear in this selection')
  if (s.upload) await send(`${urlOf(key)}/original`, { method: 'PUT', body: s.upload, headers: { 'content-type': 'application/octet-stream' } })
  await send(urlOf(key), {
    method: 'PUT',
    body: encodeWav(clip, s.rate),
    headers: {
      'content-type': 'audio/wav',
      'x-file-name': encodeURIComponent(s.name),
      'x-source': s.from === 'default' ? 'default' : s.upload ? 'new' : 'keep',
      'x-edit': [s.range.start, s.range.end, s.vol].map((n) => n.toFixed(4)).join(','),
    },
  })
  s.upload = null
}

/** Remplace le son d'une alerte par un fichier audio, découpe automatique. Erreur : message à afficher. */
export async function setSound(key: AlertSound, file: File): Promise<Source> {
  if (file.size > MAX_FILE) throw new Error('File too big (10 MB at most)')
  const samples = await decode(file)
  const range = autoRange(samples, RATE)
  if (!range) throw new Error('This file is silent')
  const source: Source = { name: file.name, samples, rate: RATE, range, vol: 1, from: 'file', upload: file }
  await saveSource(key, source)
  return source
}
export const resetSound = (key: AlertSound): Promise<void> => send(urlOf(key), { method: 'DELETE' })
export const invertSound = (key: AlertSound, on: boolean): Promise<void> => send(`${urlOf(key)}/invert`, { method: on ? 'PUT' : 'DELETE' })
