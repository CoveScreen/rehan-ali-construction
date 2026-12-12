import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addOpening,
  cloneProject,
  createDefaultProject,
  deriveWallSegments,
  estimateProject,
  getStageVisibility,
  isValidProjectDocument,
  moveRoom,
  removeItem,
  resizeBuilding,
  setBedrooms,
  setFloorCount,
  setFloorHeight,
  splitRoom,
  updateOpening,
  updateRoom,
  validateProject
} from './design-model.mjs'

test('default project is a versioned, non-overlapping multi-floor document', () => {
  const project = createDefaultProject()
  assert.equal(project.schemaVersion, 2)
  assert.equal(project.building.floors.length, 2)
  assert.equal(project.building.floors[0].rooms.length, 9)
  assert.deepEqual(validateProject(project), [])
  assert.equal(isValidProjectDocument(project), true)
})

test('room partitions generate unique interior walls and exterior boundary segments', () => {
  const project = createDefaultProject()
  const walls = deriveWallSegments(project.building.floors[0], project.building)
  assert.deepEqual(walls.filter(wall => wall.exterior).map(wall => wall.side), ['north', 'south', 'west', 'east'])
  assert.ok(walls.some(wall => !wall.exterior))
  assert.equal(new Set(walls.map(wall => wall.id)).size, walls.length)
})

test('resize and floor-count edits update all floor configurations', () => {
  const resized = resizeBuilding(createDefaultProject(), 14, 18)
  assert.equal(resized.building.width, 14)
  assert.ok(resized.building.floors.every(floor => floor.rooms.every(room =>
    room.x + room.width <= 14.001 && room.z + room.depth <= 18.001
  )))
  const fourFloors = setFloorCount(resized, 4)
  assert.equal(fourFloors.building.floors.length, 4)
  assert.ok(Math.abs(fourFloors.building.floors[3].elevation - 8.4) < 1e-8)
  assert.deepEqual(validateProject(fourFloors), [])
})

test('storey height updates every floor elevation and keeps openings valid', () => {
  const project = setFloorCount(createDefaultProject(), 4)
  const shorter = setFloorHeight(project, 2)
  assert.deepEqual(shorter.building.floors.map(floor => floor.elevation), [0, 2, 4, 6])
  assert.deepEqual(validateProject(shorter), [])
  assert.throws(() => setFloorHeight(project, 1.9), RangeError)
})

test('bedroom preset rebuilds every floor with the same bedroom count', () => {
  const project = setBedrooms(createDefaultProject(), 3)
  assert.ok(project.building.floors.every(floor => floor.rooms.filter(room => room.type === 'bedroom').length === 3))
  assert.deepEqual(validateProject(project), [])
})

test('split, move and safe merge/delete edit the plan geometry', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const room = floor.rooms[0]
  const split = splitRoom(project, floor.id, room.id)
  assert.equal(split.building.floors[0].rooms.length, floor.rooms.length + 1)
  const movedRoom = split.building.floors[0].rooms.find(item => item.id === room.id)
  assert.throws(() => moveRoom(split, floor.id, movedRoom.id, 3.6, 0), RangeError)
  const editable = updateRoom(project, floor.id, room.id, { name: 'Main bedroom' })
  assert.equal(editable.building.floors[0].rooms[0].name, 'Main bedroom')
  const afterDelete = removeItem(split, floor.id, { kind: 'room', id: split.building.floors[0].rooms[1].id })
  assert.equal(afterDelete.building.floors[0].rooms.length, floor.rooms.length)
  assert.deepEqual(validateProject(afterDelete), [])
})

test('openings create actual modeled gaps and reject overlap', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const updated = addOpening(project, floor.id, 'window', 'east', 8)
  const opening = updated.building.floors[0].openings.at(-1)
  assert.equal(opening.side, 'east')
  assert.throws(() => updateOpening(updated, floor.id, opening.id, { offset: -1 }), RangeError)
  assert.deepEqual(validateProject(updated), [])
})

test('itemized estimate and construction visibility derive from current project data', () => {
  const project = createDefaultProject()
  const estimate = estimateProject(project)
  assert.deepEqual(estimate.lines.map(line => line.id), ['shell', 'openings', 'finishes'])
  assert.equal(estimate.total, estimate.subtotal + estimate.contingency)
  assert.equal(getStageVisibility(0).roof, false)
  assert.equal(getStageVisibility(2).partitions, true)
  assert.equal(getStageVisibility(4).openings, true)
})

test('duplicate creates an independent document and invalid data is rejected', () => {
  const project = createDefaultProject()
  const duplicate = cloneProject(project)
  duplicate.building.floors[0].rooms[0].name = 'Changed copy'
  assert.notEqual(duplicate.id, project.id)
  assert.notEqual(duplicate.building.floors[0].rooms[0].name, project.building.floors[0].rooms[0].name)
  assert.throws(() => resizeBuilding(project, 50, 16), RangeError)
  assert.equal(isValidProjectDocument({ ...project, schemaVersion: 1 }), false)
})
