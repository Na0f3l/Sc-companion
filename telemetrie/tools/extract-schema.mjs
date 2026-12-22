// Extrait le schéma de télémétrie embarqué dans StarCitizen.exe : les FileDescriptorProto sérialisés
// (package sc.game.telemetry.v1) que le runtime protobuf du jeu garde en clair dans le binaire.
// Lecture seule de l'exe. Écrit proto/extracted_<version>.proto pour comparaison avec sc_telemetry.proto.
//
// Usage : node tools/extract-schema.mjs [chemin\StarCitizen.exe]

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import protobuf from 'protobufjs'
import descriptor from 'protobufjs/ext/descriptor/index.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const exe = process.argv[2] ?? 'C:\\Program Files\\Roberts Space Industries\\StarCitizen\\LIVE\\Bin64\\StarCitizen.exe'
const buf = fs.readFileSync(exe)
const PKG = Buffer.from('sc.game.telemetry.v1')
const FDP = descriptor.FileDescriptorProto

function varint(pos) {
  let v = 0, s = 0, b
  do { b = buf[pos++]; v += (b & 0x7f) * 2 ** s; s += 7 } while (b & 0x80 && s < 35)
  return [v, pos]
}
// longueur d'un FileDescriptorProto qui commence à `start` : on avance tant que les champs sont valides (1..14)
function measure(start) {
  let pos = start
  while (pos < buf.length) {
    const [tag, p1] = varint(pos)
    const no = tag >>> 3, wt = tag & 7
    if (no < 1 || no > 14) break
    if (wt === 2) { const [len, p2] = varint(p1); if (len > 1e6) break; pos = p2 + len }
    else if (wt === 0) { pos = varint(p1)[1] }
    else break
  }
  return pos - start
}

const files = new Map()
for (let i = buf.indexOf(PKG); i >= 0; i = buf.indexOf(PKG, i + 1)) {
  if (buf[i - 2] !== 0x12 || buf[i - 1] !== PKG.length) continue // champ 2 (package) de FileDescriptorProto
  // champ 1 (name) juste avant : 0x0A <len> "xxx.proto"
  for (let n = 1; n < 120; n++) {
    const s = i - 2 - n - 2
    if (buf[s] === 0x0a && buf[s + 1] === n && buf.toString('latin1', s + 2, s + 2 + n).endsWith('.proto')) {
      const len = measure(s)
      try {
        const fd = FDP.decode(buf.subarray(s, s + len))
        files.set(fd.name, fd)
      } catch (e) { console.error('décodage raté à', s, e.message) }
      break
    }
  }
}
if (!files.size) { console.error('Aucun descripteur trouvé.'); process.exit(1) }


const fds = descriptor.FileDescriptorSet.create({ file: [...files.values()] })
const pbRoot = protobuf.Root.fromDescriptor(fds)
// impression .proto lisible
const lines = []
function print(ns, ind = '') {
  for (const o of ns.nestedArray) {
    if (o instanceof protobuf.Type) {
      lines.push(`${ind}message ${o.name} {`)
      if (o.nested) print(o, ind + '  ')
      for (const f of o.fieldsArray.sort((a, b) => a.id - b.id))
        lines.push(`${ind}  ${f.repeated ? 'repeated ' : f.options?.proto3_optional ? 'optional ' : ''}${f.type} ${f.name} = ${f.id};`)
      lines.push(`${ind}}`)
    } else if (o instanceof protobuf.Enum) {
      lines.push(`${ind}enum ${o.name} {`)
      for (const [k, v] of Object.entries(o.values)) lines.push(`${ind}  ${k} = ${v};`)
      lines.push(`${ind}}`)
    } else if (o instanceof protobuf.Service) {
      lines.push(`${ind}service ${o.name} {`)
      for (const m of o.methodsArray) lines.push(`${ind}  rpc ${m.name}(${m.requestType}) returns (${m.responseStream ? 'stream ' : ''}${m.responseType});`)
      lines.push(`${ind}}`)
    } else if (o.nestedArray) print(o, ind)
  }
}
print(pbRoot)
const out = path.join(root, 'proto', 'extracted.proto')
fs.writeFileSync(out, `// Extrait de ${exe}\n// fichiers : ${[...files.keys()].join(', ')}\nsyntax = "proto3";\n` + lines.join('\n') + '\n')
console.log('fichiers :', [...files.keys()].join(', '))
console.log('→', out)

// ---- Comparaison avec le schéma utilisé par l'appli ----------------------------------
function flat(r) {
  r.resolveAll()
  const acc = []
  const walk = ns => { for (const o of ns.nestedArray) {
    if (o instanceof protobuf.Type) for (const f of o.fieldsArray) acc.push(`${o.fullName}.${f.name} = ${f.id} : ${f.repeated ? 'repeated ' : ''}${f.resolvedType?.fullName ?? f.type}`)
    if (o instanceof protobuf.Enum) for (const [k, v] of Object.entries(o.values)) acc.push(`${o.fullName}.${k} = ${v}`)
    if (o instanceof protobuf.Service) for (const m of o.methodsArray) acc.push(`${o.fullName}/${m.name}(${m.requestType.replace(/^\./, '')}) -> ${m.responseStream ? 'stream ' : ''}${m.responseType.replace(/^\./, '')}`)
    if (o.nestedArray) walk(o) } }
  walk(r)
  return new Set(acc)
}
const cur = flat(new protobuf.Root().loadSync(path.join(root, 'proto', 'sc_telemetry.proto'), { keepCase: true }))
const live = flat(pbRoot)
const added = [...live].filter(x => !cur.has(x)).sort()
const removed = [...cur].filter(x => !live.has(x)).sort()
console.log(`\n${live.size} éléments dans l'exe, ${cur.size} dans sc_telemetry.proto`)
console.log(`\nNOUVEAU (${added.length}) :\n` + added.map(x => '  + ' + x).join('\n'))
console.log(`\nDISPARU / CHANGÉ (${removed.length}) :\n` + removed.map(x => '  - ' + x).join('\n'))
