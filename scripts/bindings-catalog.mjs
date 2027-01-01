// Fabrique interface/public/data/bindings.json : les actions du jeu (nom, libellé anglais, mode d'appui, touches
// joystick, clavier et souris par défaut) pour la fenêtre Bindings. À relancer après un patch qui change les commandes.
//
//   node scripts/bindings-catalog.mjs <defaultProfile.xml> <global.ini> <version du jeu>
//
// Les deux fichiers viennent du jeu (Data\Libs\Config et Data\Localization\english), publiés à chaque patch par des
// projets de la communauté, par exemple hamlet2k/star-controls (data/game).
import fs from 'node:fs'
import path from 'node:path'

const [profile, ini, version] = process.argv.slice(2)
if (!version) throw new Error('Usage: node scripts/bindings-catalog.mjs <defaultProfile.xml> <global.ini> <game version>')

const text = new Map()
for (const line of fs.readFileSync(ini, 'utf8').split(/\r?\n/)) {
  const i = line.indexOf('=')
  if (i > 0) text.set(line.slice(0, i).split(',')[0].trim().toLowerCase(), line.slice(i + 1).trim())
}
const label = (key) => (key?.startsWith('@') ? text.get(key.slice(1).toLowerCase()) : '') || ''
const attrs = (s) => Object.fromEntries([...s.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]))

// commandes internes du jeu, inutiles à un joueur
// défaut clavier ou souris : attribut, ou balise <keyboard> / <mouse> (plusieurs touches possibles : « enter|np_enter »)
const ALIAS = { ']': 'rbracket', '[': 'lbracket' }
const inputs = (a, inner, tag) => {
  const nested = inner.match(new RegExp(`<${tag}([^>]*?)(?:/>|>([\\s\\S]*?)</${tag}>)`))
  const list = nested ? [attrs(nested[1]).input, ...[...(nested[2] ?? '').matchAll(/<inputdata input="([^"]*)"/g)].map((m) => m[1])] : [a[tag]]
  return {
    list: list.map((s) => (s ?? '').trim().toLowerCase().split('+').map((k) => ALIAS[k] ?? k).join('+')).filter((s) => s && !/^(hmd_|\d$)/.test(tag === 'mouse' ? s : s.replace(/^\d$/, 'n'))),
    double: /^double_tap/.test(nested ? (attrs(nested[1]).activationMode ?? '') : ''),
  }
}

const SKIP = new Set(['debug', 'flycam', 'IFCS_controls', 'RemoteRigidEntityController', 'server_renderer', 'character_customizer', 'ui_textfield', 'spaceship_auto_weapons', 'mining'])
// rubriques sans titre, ou dont le titre du jeu prête à confusion (trois s'appellent « On Foot »)
const TITLE = { prone: 'Prone', tractor_beam: 'Tractor beam', incapacitated: 'Incapacitated', mapui: 'Map', hacking: 'Hacking' }

const xml = fs.readFileSync(profile, 'utf8')
const maps = []
for (const [, head, body] of xml.matchAll(/<actionmap\s([^>]*)>([\s\S]*?)<\/actionmap>/g)) {
  const map = attrs(head)
  if (SKIP.has(map.name)) continue
  const actions = []
  for (const [, raw, inner = ''] of body.matchAll(/<action\s([^>]*?)(?:\/>|>([\s\S]*?)<\/action>)/g)) {
    const a = attrs(raw)
    const joy = (a.joystick ?? '').trim()
    const name = label(a.UILabel)
    if (!name && !joy) continue
    const kb = inputs(a, inner, 'keyboard')
    const mo = inputs(a, inner, 'mouse')
    const mode = a.activationMode ?? a.ActivationMode ?? ''
    const o = { n: a.name }
    if (name) o.l = name.replace(/\\n|\s+/g, ' ')
    if (/^double_tap/.test(mode)) o.k = 'double'
    else if (/^delayed_/.test(mode) || (/\((hold|long press)\)\s*$/i.test(name) && !/\(tap\)/i.test(name))) o.k = 'long'
    if (joy) o.j = joy
    if (kb.list.length) o.b = kb.list.join('|')
    if (mo.list.length) o.m = mo.list.join('|')
    if (kb.double && !o.k) o.d = 1
    if (/_mouse$/.test(a.name)) o.o = 1 // variante réservée à la souris
    // axe analogique : pas de mode d'appui, et une courbe réglable ou un nom en _abs / _rel
    const curve = a.optionGroup && (!a.onPress || /_throttle$/.test(a.optionGroup))
    if (!mode && (curve || /_(abs|rel)$/.test(a.name))) o.x = 1
    actions.push(o)
  }
  if (actions.length) maps.push({ n: map.name, l: TITLE[map.name] ?? (label(map.UILabel) || map.name), a: actions })
}
const out = path.resolve(import.meta.dirname, '../interface/public/data/bindings.json')
fs.writeFileSync(out, JSON.stringify({ gameVersion: version, maps }) + '\n')
console.log(`${maps.length} groups, ${maps.reduce((n, m) => n + m.a.length, 0)} actions, ${(fs.statSync(out).size / 1024).toFixed(0)} KB`)
