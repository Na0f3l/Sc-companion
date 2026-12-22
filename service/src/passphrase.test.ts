import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

process.env.SCC_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'scc-data-')) // config.json de test
const { profilePassphrase, telemetryPassphrase, passphraseSrc, gameTelemetryOptions } = await import('./passphrase.ts')
const { config } = await import('./config.ts')

function gameWith(attrs: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scc-game-'))
  const prof = path.join(dir, 'user', 'client', '0', 'Profiles', 'default')
  fs.mkdirSync(prof, { recursive: true })
  fs.writeFileSync(path.join(prof, 'attributes.xml'), `<Attributes Version="35">\n${attrs}\n</Attributes>\n`)
  return dir
}

test('lit la passphrase du profil, entités XML décodées', () => {
  const dir = gameWith(' <Attr name="AutoDetect" value="1"/>\n <Attr name="GameTelemetryPassphrase" value="ab&amp;c-&quot;d"/>')
  assert.equal(profilePassphrase(dir), 'ab&c-"d')
})

test('absente, vide ou invalide → chaîne vide', () => {
  assert.equal(profilePassphrase(gameWith(' <Attr name="AutoDetect" value="1"/>')), '')
  assert.equal(profilePassphrase(gameWith(' <Attr name="GameTelemetryPassphrase" value=""/>')), '')
  assert.equal(profilePassphrase(gameWith(' <Attr name="GameTelemetryPassphrase" value=" espace"/>')), '')
  assert.equal(profilePassphrase(path.join(os.tmpdir(), 'pas-de-jeu-ici')), '')
})

test('celle du menu passe avant celle du profil', () => {
  const dir = gameWith(' <Attr name="GameTelemetryPassphrase" value="profil"/>')
  assert.equal(telemetryPassphrase(dir), 'profil')
  assert.equal(passphraseSrc(), 'profile')
  config.passphrase = 'menu'
  assert.equal(telemetryPassphrase(dir), 'menu')
  assert.equal(passphraseSrc(), 'manual')
  config.passphrase = ''
})

test('options Game Telemetry du profil (5.0+), null pour un profil 4.x', () => {
  const on = gameWith(
    ' <Attr name="GameTelemetryDebugInfo" value="1"/>\n <Attr name="GameTelemetryEnabled" value="1"/>\n <Attr name="GameTelemetryTriggerActions" value="1"/>',
  )
  assert.deepEqual(gameTelemetryOptions(on), { enabled: true, actions: true, debug: true, local: true }) // Local Only par défaut
  const off = gameWith(' <Attr name="GameTelemetryEnabled" value="0"/>\n <Attr name="LocalServicesAccess" value="1"/>')
  assert.deepEqual(gameTelemetryOptions(off), { enabled: false, actions: false, debug: false, local: false })
  assert.equal(gameTelemetryOptions(gameWith(' <Attr name="AutoDetect" value="1"/>')), null)
})
