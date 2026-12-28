// Sons d'alerte (Web Audio).
//
// Contrainte des navigateurs : pas de son avant une première interaction avec la page
// (clic, toucher, touche). On « déverrouille » l'audio à ce moment-là, une fois par chargement.
import { computed, ref, watch } from 'vue'
import type { AlertSound } from './alertSounds'
import { ALERT_GROUPS, settings } from './settings'
import { has, str } from './telemetry'

// Bouton son de l'en-tête = interrupteur général des sons du menu (réglage « sound » de chaque alerte) :
//  - allumé dès qu'au moins une alerte a son son actif ; éteint quand toutes sont muettes ;
//  - un clic coupe (ou rallume) le son de toutes les alertes d'un coup.
const SOUNDED = ALERT_GROUPS.filter((g) => !('silent' in g)) // le flash de tir n'a pas de son
export const soundOn = computed(() => SOUNDED.some((g) => settings.sound[g.key]))

// Ancien réglage séparé du bouton (avant le son par alerte) : « off » devient « toutes muettes », une fois
const OLD_KEY = 'sc-companion.sound'
try {
  if (localStorage.getItem(OLD_KEY) === 'off') for (const g of SOUNDED) settings.sound[g.key] = false
  localStorage.removeItem(OLD_KEY)
} catch {
  /* stockage indisponible */
}

export const soundUnlocked = ref(false)

let ctx: AudioContext | null = null

function unlock(): void {
  try {
    ctx ??= new AudioContext()
    void ctx.resume().then(() => (soundUnlocked.value = ctx?.state === 'running'))
    load()
  } catch {
    /* audio indisponible : on reste silencieux */
  }
}
for (const ev of ['pointerdown', 'keydown'] as const) window.addEventListener(ev, unlock, { passive: true })

export function toggleSound(): void {
  const on = !soundOn.value
  for (const g of SOUNDED) settings.sound[g.key] = on
}

// Sons d'alerte : deux petits fichiers (interface/public/sounds), décodés une seule fois au
// déverrouillage de l'audio puis rejoués depuis la mémoire (~0,3 Mo une fois décodés).
//  - critical : « warning » de Lyubomir Ikonomov (Freesound 787777), début silencieux de 0,16 s coupé, 0,6 s
//  - warning  : « mechanical gas release alert » (Mixkit), partie utile seulement (0,56 s), plus discret
//  - info     : le son « warning » joué à l'envers (le « pfouit » montant devient un « pfiout » descendant),
//               copie inversée créée une fois au décodage, sans fichier de plus
// Sons propres à un type d'alerte, pour reconnaître ce qui se passe sans regarder l'écran :
//  - lock      : verrouillage radar / missile (0,46 s, fin silencieuse coupée)
//  - unlock    : le son « lock » joué à l'envers, même principe que info
//  - component : composant endommagé (0,19 s, fin silencieuse coupée)
export type SoundKind = 'critical' | 'warning' | 'info' | 'lock' | 'unlock' | 'component'
const FILES = { critical: '/sounds/critical.mp3', warning: '/sounds/warning.mp3', lock: '/sounds/lock.mp3', component: '/sounds/component.mp3' } as const
const REVERSED = { warning: 'info', lock: 'unlock' } as const
// volumes ajustés aux fichiers : le rouge reste nettement plus présent que l'orange
const VOLUME: Record<SoundKind, number> = { critical: 0.4, warning: 0.6, info: 0.5, lock: 0.7, unlock: 0.7, component: 0.7 }
const buffers: Partial<Record<SoundKind, AudioBuffer>> = {}
let loading = false

function reversed(c: AudioContext, buf: AudioBuffer): AudioBuffer {
  const out = c.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate)
  for (let ch = 0; ch < buf.numberOfChannels; ch++) out.getChannelData(ch).set(buf.getChannelData(ch).slice().reverse())
  return out
}

function load(): void {
  if (loading || !ctx) return
  loading = true
  void loadCustom()
  for (const [level, url] of Object.entries(FILES) as [keyof typeof FILES, string][]) {
    fetch(url)
      .then((r) => r.arrayBuffer())
      .then((data) => ctx!.decodeAudioData(data))
      .then((buf) => {
        buffers[level] = buf
        if (level in REVERSED) buffers[REVERSED[level as keyof typeof REVERSED]] = reversed(ctx!, buf)
      })
      .catch(() => { /* fichier absent : cette alerte reste muette */ })
  }
}

// ---- Sons choisis par l'utilisateur (Menu › Change sounds), un par alerte ----------------------
// Gardés par le service (service/src/sounds.ts), qui en envoie la liste dans cfg.sounds. Seuls les sons choisis sont
// chargés ; en leur absence (service coupé, fichier illisible), l'alerte garde son son d'origine.
// invert : joué à l'envers, que le son soit choisi ou d'origine (alors sans name ni v). start, end, vol, from : découpe
// faite dans l'éditeur (soundEdit.ts, qui enregistre aussi les changements).
type Entry = { name?: string; v?: number; invert?: true; start?: number; end?: number; vol?: number; from?: 'file' | 'default' }
type Custom = Partial<Record<AlertSound, Entry>>
export const customSounds = ref<Custom>({})
const customBuffers = new Map<AlertSound, { v: number; invert: boolean; buf: AudioBuffer }>()
const inverted: Partial<Record<SoundKind, AudioBuffer>> = {} // sons d'origine à l'envers, créés au premier besoin
const CUSTOM_VOLUME = 0.6 // fichiers ramenés au même niveau à l'enregistrement (wav.ts), puis volume choisi dans l'éditeur

watch(
  () => (has('cfg.sounds') ? str('cfg.sounds') : null),
  (raw) => {
    if (raw === null) return // hors ligne ou démo : on garde les sons déjà chargés
    try {
      customSounds.value = JSON.parse(raw) as Custom
    } catch {
      customSounds.value = {}
    }
    void loadCustom()
  },
  { immediate: true },
)

async function loadCustom(): Promise<void> {
  if (!ctx) return // rien n'est chargé tant que le son n'est pas autorisé
  for (const key of customBuffers.keys()) if (!customSounds.value[key]?.v) customBuffers.delete(key)
  for (const [key, s] of Object.entries(customSounds.value) as [AlertSound, Entry][]) {
    const { v, invert = false } = s
    const old = customBuffers.get(key)
    if (!v || (old?.v === v && old.invert === invert)) continue
    customBuffers.delete(key)
    try {
      const res = await fetch(`/alert-sounds/${key}?v=${v}`)
      if (!res.ok) continue
      const buf = await ctx.decodeAudioData(await res.arrayBuffer())
      if (customSounds.value[key] === s) customBuffers.set(key, { v, invert, buf: invert ? reversed(ctx, buf) : buf }) // pas remplacé entre-temps
    } catch {
      /* illisible : son d'origine */
    }
  }
}

/** Son d'une alerte : celui choisi par l'utilisateur, sinon celui d'origine. */
export function playAlert(level: SoundKind, key?: AlertSound): void {
  if (soundOn.value) play(level, key)
}
/** Écoute depuis la fenêtre des sons, même si les alertes sont muettes. */
export const previewSound = (key: AlertSound, level: SoundKind): void => play(level, key)

function play(level: SoundKind, key?: AlertSound): void {
  const custom = key && customBuffers.get(key)?.buf
  const original = buffers[level]
  if (!ctx || ctx.state !== 'running') return
  const buf = custom || (original && key && customSounds.value[key]?.invert ? (inverted[level] ??= reversed(ctx, original)) : original)
  if (!buf) return
  start(ctx, buf, custom ? CUSTOM_VOLUME * (customSounds.value[key!]?.vol ?? 1) : VOLUME[level])
}

function start(c: AudioContext, buf: AudioBuffer, volume: number): AudioBufferSourceNode {
  const src = c.createBufferSource()
  const gain = c.createGain()
  src.buffer = buf
  gain.gain.value = volume
  src.connect(gain).connect(c.destination)
  src.start() // la source est libérée toute seule à la fin de la lecture
  return src
}

/** Écoute dans l'éditeur ; renvoie de quoi l'arrêter. */
export function playSamples(samples: Float32Array, rate: number, vol: number, invert: boolean, done: () => void): (() => void) | undefined {
  if (!ctx || ctx.state !== 'running') return
  const buf = ctx.createBuffer(1, samples.length, rate)
  buf.getChannelData(0).set(invert ? samples.slice().reverse() : samples)
  const src = start(ctx, buf, CUSTOM_VOLUME * vol)
  src.onended = done
  return () => {
    src.onended = null
    src.stop()
  }
}
/** Son d'origine en mono, pour l'éditeur. */
export function defaultSamples(kind: SoundKind): { samples: Float32Array; rate: number } | null {
  const buf = buffers[kind]
  if (!buf) return null
  const samples = new Float32Array(buf.length)
  for (let ch = 0; ch < buf.numberOfChannels; ch++) buf.getChannelData(ch).forEach((v, i) => (samples[i]! += v / buf.numberOfChannels))
  return { samples, rate: buf.sampleRate }
}
