import assert from 'node:assert/strict'
import { test } from 'node:test'
import { guardOf, isDead, nameOf } from '../actionName.ts'

test('nameOf: readable label from the game action', () => {
  assert.equal(nameOf('v_ifcs_gravity_compensation_off'), 'Gravity compensation off')
  assert.equal(nameOf('hmd_toggle'), 'Hmd toggle')
})
test('guardOf: irreversible actions need a long hold, even unknown ones', () => {
  for (const a of ['v_eject', 'v_self_destruct', 'v_emergency_exit', 'v_jettison_volatile_cargo', 'v_eject_all_crew']) assert.equal(guardOf(a), 'danger', a)
  for (const a of ['v_power_set_off', 'v_power_set_thrusters_off', 'v_ifcs_core_off']) assert.equal(guardOf(a), 'caution', a)
  assert.equal(guardOf('v_lights_off'), undefined)
})
test('isDead: door actions are left out, ports are not', () => {
  assert.deepEqual(['v_open_all_doors', 'v_toggle_all_doorlocks', 'v_lock_all_ports'].map(isDead), [true, true, false])
})
