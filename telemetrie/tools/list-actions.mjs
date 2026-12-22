// Liste des actions que le jeu accepte (ListTriggerableActions). Lecture seule : n'appelle jamais TriggerGameAction.
// Passphrase et schéma : ceux du service (profil du jeu, StarCitizen.exe). La passphrase n'est jamais affichée.
//
// Usage : node telemetrie/tools/list-actions.mjs [--game-dir <dossier>] [--json]
import { createRequire } from 'node:module'
import { gameDir, setForcedGameDir } from '../../service/src/paths.ts'
import '../../service/src/config.ts' // dossier du jeu choisi dans le menu
import { gameTelemetryOptions, telemetryPassphrase } from '../../service/src/passphrase.ts'
import { loadTelemetryDefinition } from '../../service/src/sources/schema.ts'

const grpc = createRequire(new URL('../../service/package.json', import.meta.url))('@grpc/grpc-js')
const args = process.argv.slice(2)
const i = args.indexOf('--game-dir')
if (i >= 0) setForcedGameDir(args[i + 1])

const dir = gameDir()
const def = loadTelemetryDefinition(dir)
const svc = def['sc.game.telemetry.v1.GameTelemetryService']
if (!args.includes('--json')) {
  console.log('Dossier du jeu :', dir)
  console.log('Options du profil :', gameTelemetryOptions(dir))
  console.log('Méthodes :', Object.keys(svc).join(', '))
  for (const [name, d] of Object.entries(def)) {
    if (!/Action/.test(name) || !d.type) continue
    const fields = d.type.field ?? d.type.value ?? []
    console.log(`  ${name} : ${fields.map((f) => `${f.name}=${f.number}${f.type ? ` (${f.typeName || f.type})` : ''}`).join(', ')}`)
  }
}
const Client = grpc.makeGenericClientConstructor(svc, 'GameTelemetryService')
const client = new Client('127.0.0.1:2942', grpc.credentials.createInsecure())
const meta = new grpc.Metadata()
const pass = telemetryPassphrase(dir)
if (pass) meta.set('authorization', `Bearer ${pass}`)
client.ListTriggerableActions({}, meta, { deadline: Date.now() + 5000 }, (err, res) => {
  if (err) {
    console.error(`Erreur ${grpc.status[err.code]} : ${err.details}`)
    process.exitCode = 1
  } else console.log(JSON.stringify(res, null, 1))
  client.close()
})
