import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createCommands } from './actions.ts'

function setup(on = true, online = true) {
  const sent: [string, number][] = []
  let t = 1000
  const source = {
    actions: async () => (online ? new Map([['toggle_flashlight', false], ['v_lights', false], ['v_invoke_ping', true], ['v_eject', false]]) : null),
    trigger: async (name: string, hold: number) => (sent.push([name, hold]), { status: 'OK' }),
  }
  return { sent, cmd: createCommands(source, () => on, () => (t += 1000)) }
}

test('désactivé : rien ne part, liste vide', async () => {
  const { sent, cmd } = setup(false)
  assert.equal((await cmd.run('v_lights', 0, false)).status, 'DISABLED')
  assert.deepEqual(await cmd.list(), {})
  assert.deepEqual(sent, [])
})

test('seulement les actions de la liste du jeu', async () => {
  const { sent, cmd } = setup()
  assert.equal((await cmd.run('v_lights', 0, false)).status, 'OK')
  assert.equal((await cmd.run('v_attack1', 0, false)).status, 'UNKNOWN_ACTION')
  assert.equal((await cmd.run({ a: 1 }, 0, false)).status, 'UNKNOWN_ACTION')
  assert.deepEqual(sent, [['v_lights', 0]])
})

test('action irréversible : refusée sans confirmation', async () => {
  const { sent, cmd } = setup()
  assert.equal((await cmd.run('v_eject', 0, undefined)).status, 'CONFIRM')
  assert.deepEqual(sent, [])
  assert.equal((await cmd.run('v_eject', 0, true)).status, 'OK')
})

test('maintien : borné, et ignoré si le jeu ne le permet pas', async () => {
  const { sent, cmd } = setup()
  await cmd.run('v_invoke_ping', 99999, false)
  await cmd.run('v_lights', 500, false)
  await cmd.run('v_invoke_ping', 'x', false)
  assert.deepEqual(sent, [['v_invoke_ping', 3000], ['v_lights', 0], ['v_invoke_ping', 0]])
})

test('jeu injoignable, appuis trop rapprochés', async () => {
  assert.equal((await setup(true, false).cmd.run('v_lights', 0, false)).status, 'OFFLINE')
  const cmd = createCommands({ actions: async () => new Map([['a', false]]), trigger: async () => ({ status: 'OK' }) }, () => true, () => 5000)
  assert.equal((await cmd.run('a', 0, false)).status, 'OK')
  assert.equal((await cmd.run('a', 0, false)).status, 'RATE_LIMITED')
})

test('état retenu : seulement les bascules connues, après un OK ; corrigeable, remis à zéro', async () => {
  const { sent, cmd } = setup()
  await cmd.run('v_lights', 0, false)
  assert.deepEqual(cmd.flat(), {})
  await cmd.run('toggle_flashlight', 0, false)
  assert.deepEqual(cmd.flat(), { 'cmd.toggle_flashlight': true })
  cmd.flip('toggle_flashlight')
  cmd.flip('v_lights')
  assert.deepEqual(cmd.flat(), {})
  assert.equal(sent.length, 2) // corriger n'envoie rien au jeu
  await cmd.run('toggle_flashlight', 0, false)
  cmd.reset()
  assert.deepEqual(cmd.flat(), {})
  const refused = createCommands({ actions: async () => new Map([['toggle_flashlight', false]]), trigger: async () => ({ status: 'MAP_INACTIVE' }) }, () => true)
  await refused.run('toggle_flashlight', 0, false)
  assert.deepEqual(refused.flat(), {})
})
