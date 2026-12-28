// Alertes dont le son se change une par une (Menu › Change sounds), et leur son d'origine (sound.ts).
import type { SoundKind } from './sound'

export const ALERT_SOUNDS = [
  { title: 'Flight', sounds: [
    { key: 'crash', label: 'Crash imminent', level: 'critical', kind: 'critical' },
    { key: 'sink', label: 'Descent too fast', level: 'warning', kind: 'warning' },
    { key: 'collision', label: 'Collision imminent', level: 'critical', kind: 'critical' },
    { key: 'collision-risk', label: 'Collision risk', level: 'warning', kind: 'warning' },
    { key: 'component', label: 'Component damaged', level: 'warning', kind: 'component' },
    { key: 'component-critical', label: 'Component critical', level: 'critical', kind: 'component' },
  ] },
  { title: 'Threats', sounds: [
    { key: 'radar-lock', label: 'Radar lock', level: 'warning', kind: 'lock' },
    { key: 'radar-unlocked', label: 'Radar unlocked', level: 'info', kind: 'unlock' },
    { key: 'missile-lock', label: 'Missile lock', level: 'warning', kind: 'lock' },
    { key: 'missile-launch', label: 'Missile incoming', level: 'critical', kind: 'critical' },
  ] },
  { title: 'Player', sounds: [
    { key: 'health', label: 'Critical health', level: 'critical', kind: 'critical' },
    { key: 'hunger', label: 'Starving', level: 'warning', kind: 'warning' },
    { key: 'thirst', label: 'Dehydrated', level: 'warning', kind: 'warning' },
    { key: 'body-temp', label: 'Body temp high / low', level: 'warning', kind: 'warning' },
    { key: 'body-temp-critical', label: 'Hyperthermia / hypothermia', level: 'critical', kind: 'critical' },
  ] },
  { title: 'Memory', sounds: [
    { key: 'ram-leak', label: 'RAM leak detected', level: 'critical', kind: 'critical' },
    { key: 'mem-high', label: 'Memory high', level: 'warning', kind: 'warning' },
    { key: 'mem-crit', label: 'Memory critical', level: 'critical', kind: 'critical' },
    { key: 'game-ram', label: 'Game RAM high', level: 'warning', kind: 'warning' },
  ] },
] as const satisfies { title: string; sounds: { key: string; label: string; level: 'critical' | 'warning' | 'info'; kind: SoundKind }[] }[]

export type AlertSound = (typeof ALERT_SOUNDS)[number]['sounds'][number]['key']
