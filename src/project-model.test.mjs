import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateEstimate,
  createPlanLayout,
  initialHouseConfig,
  isValidConceptDraft
} from './project-model.mjs'

test('estimate derives footprint and gross area from the concept configuration', () => {
  const estimate = calculateEstimate({ ...initialHouseConfig, width: 10, depth: 12, floors: 2, demoRate: 900 })
  assert.deepEqual(estimate, {
    footprintArea: 120,
    grossFloorArea: 240,
    rate: 900,
    total: 216000
  })
})

test('schematic room layout follows dimensions and partitions the footprint', () => {
  const config = { ...initialHouseConfig, width: 12, depth: 16, bedrooms: 5 }
  const layout = createPlanLayout(config)
  const roomArea = layout.rooms.reduce((total, room) => total + room.width * room.depth, 0)
  const bathroom = layout.rooms.find(room => room.kind === 'bathroom')
  assert.equal(layout.width, 12)
  assert.equal(layout.depth, 16)
  assert.equal(layout.rooms.filter(room => room.kind === 'bedroom').length, 5)
  assert.ok(Math.abs(roomArea - config.width * config.depth) < 1e-8)
  assert.ok(bathroom.width * bathroom.depth < config.width * config.depth * 0.08)
  assert.deepEqual(
    layout.rooms.filter(room => ['living', 'kitchen', 'bathroom'].includes(room.kind)).map(room => room.kind),
    ['bathroom', 'living', 'kitchen']
  )
})

test('estimate and plan reject unsupported configuration values', () => {
  assert.throws(() => calculateEstimate({ ...initialHouseConfig, floors: 0 }), RangeError)
  assert.throws(() => createPlanLayout({ ...initialHouseConfig, bedrooms: 7 }), RangeError)
  assert.throws(() => calculateEstimate({ ...initialHouseConfig, demoRate: 100000 }), RangeError)
})

test('saved concept validation accepts versioned drafts and rejects invalid data', () => {
  const draft = {
    version: 1,
    savedAt: '2026-12-10T00:00:00.000Z',
    projectName: 'Garden concept',
    intent: 'New space',
    brief: 'A quiet place to work.',
    config: { ...initialHouseConfig }
  }
  assert.equal(isValidConceptDraft(draft), true)
  assert.equal(isValidConceptDraft({ ...draft, config: { ...draft.config, width: 100 } }), false)
  assert.equal(isValidConceptDraft({ ...draft, intent: 'Verified service' }), false)
})
