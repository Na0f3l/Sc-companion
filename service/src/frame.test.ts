import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { prepareFrame, resetFrameCache } from './frame.ts'

const C = 'actor.state.tracked_contract.'
beforeEach(resetFrameCache)

test('header retiré', () => {
  const fl = prepareFrame({ 'header.sequence': 12, 'header.game_time_unix_ms': 5, 'game.state': 'GAME_STATE_IN_GAME' })
  assert.deepEqual(fl, { 'game.state': 'GAME_STATE_IN_GAME' })
})

test('détails du contrat gardés tant que la révision ne change pas', () => {
  prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 1, [C + 'details.title']: 'Claim', [C + 'details.objectives_total']: 1 })
  const next = prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 1 })
  assert.equal(next[C + 'details.title'], 'Claim')
  // nouvelle révision sans détails (pas encore reçus) : on ne remet pas les anciens
  const other = prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 2 })
  assert.equal(other[C + 'details.title'], undefined)
})

test('plus de contrat suivi : cache vidé ; sans section actor, rien de conclu', () => {
  prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 3, [C + 'details.title']: 'A' })
  prepareFrame({ 'game.state': 'GAME_STATE_LOADING' }) // pas d'actor : on garde
  assert.equal(prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 3 })[C + 'details.title'], 'A')
  prepareFrame({ 'actor.state.locomotion': 'X' }) // actor sans contrat : abandonné / terminé
  assert.equal(prepareFrame({ 'actor.state.locomotion': 'X', [C + 'revision']: 3 })[C + 'details.title'], undefined)
})
