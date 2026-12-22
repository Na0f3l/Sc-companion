// Passphrase de télémétrie pour les outils (5.0 LIVE et après : le jeu refuse le flux sans
// « authorization: Bearer <passphrase> »). Même logique que service/src/passphrase.ts :
//   --pass <passphrase>  sinon celle que le jeu garde dans son profil (attributes.xml, GameTelemetryPassphrase)
//   --game <dossier>     dossier du jeu (défaut : installation LIVE standard)
import fs from 'node:fs'
import path from 'node:path'
import grpc from '@grpc/grpc-js'

const XML = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

export function passphraseMetadata(args) {
  const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : '' }
  const game = opt('game') || 'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE'
  let pass = opt('pass'), src = '--pass'
  if (!pass) {
    src = 'profil du jeu'
    try {
      const xml = fs.readFileSync(path.join(game, 'user', 'client', '0', 'Profiles', 'default', 'attributes.xml'), 'utf8')
      pass = xml.match(/<Attr\s+name="GameTelemetryPassphrase"\s+value="([^"]*)"/)?.[1]?.replace(/&(amp|lt|gt|quot|apos);/g, (_, e) => XML[e]) ?? ''
    } catch { /* pas de profil */ }
  }
  const meta = new grpc.Metadata()
  if (pass) meta.set('authorization', `Bearer ${pass}`)
  console.log(pass ? `Passphrase : ${src} (${pass.length} caractères)` : 'Passphrase : aucune (ni --pass, ni dans le profil du jeu)')
  return meta
}
