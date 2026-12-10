import assert from 'node:assert/strict'
import test from 'node:test'
import { createRoomLabels } from './floor-plan-rooms.mjs'

test('every supported bedroom count includes a bathroom exactly once', () => {
  for (const bedrooms of [2, 6]) {
    const labels = createRoomLabels(bedrooms)
    assert.equal(labels.length, bedrooms + 3)
    assert.equal(labels.filter(label => label === 'BATHROOM').length, 1)
  }
})

test('room labels include each requested bedroom and shared space', () => {
  assert.deepEqual(createRoomLabels(2), [
    'BEDROOM 1',
    'BEDROOM 2',
    'LIVING',
    'KITCHEN',
    'BATHROOM'
  ])
})

test('unsupported bedroom counts are rejected', () => {
  assert.throws(() => createRoomLabels(0), RangeError)
  assert.throws(() => createRoomLabels(7), RangeError)
})
