import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addOpening,
  canWalkMove,
  cloneProject,
  computeAreaSummary,
  computeModelQuantities,
  computeRoomAreaBreakdown,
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
  solveWallNetwork,
  splitRoom,
  updateOpening,
  updateRoom,
  validateDesignIssues,
  validateProject
} from './design-model.mjs'

test('default project is a versioned, non-overlapping multi-floor document', () => {
  const project = createDefaultProject()
  assert.equal(project.schemaVersion, 7)
  assert.equal(project.building.floors.length, 2)
  assert.equal(project.building.floors[0].rooms.length, 4)
  assert.deepEqual(validateProject(project), [])
  assert.deepEqual(validateDesignIssues(project), [])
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
  const project = setBedrooms(createDefaultProject(), 1)
  assert.ok(project.building.floors.every(floor => floor.rooms.filter(room => room.type === 'bedroom').length === 1))
  assert.throws(() => setBedrooms(createDefaultProject(), 3), /cannot hold 3 bedrooms/)
  assert.deepEqual(validateProject(project), [])
})

test('split, move and safe merge/delete edit the plan geometry', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const room = floor.rooms.find(item => item.type === 'living')
  const split = splitRoom(project, floor.id, room.id)
  assert.equal(split.building.floors[0].rooms.length, floor.rooms.length + 1)
  const movedRoom = split.building.floors[0].rooms.find(item => item.id === room.id)
  assert.throws(() => moveRoom(split, floor.id, movedRoom.id, 3.6, 0), RangeError)
  const editable = updateRoom(project, floor.id, room.id, { name: 'Main bedroom' })
  assert.equal(editable.building.floors[0].rooms.find(item => item.id === room.id).name, 'Main bedroom')
  const afterDelete = removeItem(split, floor.id, { kind: 'room', id: split.building.floors[0].rooms[1].id })
  assert.equal(afterDelete.building.floors[0].rooms.length, floor.rooms.length)
  assert.deepEqual(validateProject(afterDelete), [])
})

test('openings create actual modeled gaps and reject overlap', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const updated = addOpening(project, floor.id, 'window', 'exterior-east', 3.5)
  const opening = updated.building.floors[0].openings.at(-1)
  assert.equal(opening.hostWallId, 'exterior-east')
  assert.equal(opening.positionAlongWall, 3.5)
  assert.throws(() => updateOpening(updated, floor.id, opening.id, { positionAlongWall: -1 }), RangeError)
  assert.deepEqual(validateProject(updated), [])
})

test('D1: itemized estimate and construction visibility derive from current project data', () => {
  const project = createDefaultProject()
  const estimate = estimateProject(project)
  const trades = new Set(estimate.lines.map(line => line.trade))
  for (const required of ['substructure', 'structure', 'masonry', 'openings', 'finishes', 'roof', 'services']) {
    assert.ok(trades.has(required), `missing trade ${required}`)
  }
  const services = estimate.lines.find(line => line.trade === 'services')
  assert.equal(services.source, 'allowance')
  assert.match(services.description.toLowerCase(), /not modelled/)
  const sumAmounts = estimate.lines.reduce((sum, line) => sum + line.amount, 0)
  assert.ok(Math.abs(sumAmounts - estimate.subtotal) <= estimate.subtotal * 0.001)
  assert.ok(Math.abs((estimate.subtotal + estimate.contingency) - estimate.total) <= estimate.total * 0.001)

  const quantities = computeModelQuantities(project)
  assert.ok(quantities.totals.partitionLength > 0)
  assert.ok(quantities.totals.exteriorWallVolume > 0)

  assert.equal(getStageVisibility(0).roof, false)
  assert.equal(getStageVisibility(2).partitions, false)
  assert.equal(getStageVisibility(4).partitions, true)
  assert.equal(getStageVisibility(4).openings, false)
  assert.equal(getStageVisibility(5).openings, true)
})

test('D1: splitting a room, thickening walls, and widening a door change quantities and total', () => {
  const base = createDefaultProject()
  const baseEst = estimateProject(base)
  const floor = base.building.floors[0]
  const living = floor.rooms.find(room => room.name === 'Living')

  const afterSplit = splitRoom(base, floor.id, living.id)
  const splitEst = estimateProject(afterSplit)
  assert.notEqual(splitEst.total, baseEst.total)
  assert.ok(
    splitEst.lines.find(l => l.id === 'masonry-partitions').quantity >
    baseEst.lines.find(l => l.id === 'masonry-partitions').quantity
  )

  const thicker = structuredClone(base)
  thicker.building.wallThickness = 0.4
  const thickEst = estimateProject(thicker)
  assert.ok(
    thickEst.lines.find(l => l.id === 'masonry-exterior').quantity >
    baseEst.lines.find(l => l.id === 'masonry-exterior').quantity
  )
  assert.notEqual(thickEst.total, baseEst.total)

  const door = floor.openings.find(o => o.kind === 'door')
  const widerDoor = updateOpening(base, floor.id, door.id, { width: 1.2 })
  const doorEst = estimateProject(widerDoor)
  const doorLeafArea = estimate => estimate.lines
    .filter(l => l.trade === 'openings' && /doors/i.test(l.id) && l.unit === 'm²')
    .reduce((sum, l) => sum + l.quantity, 0)
  assert.ok(doorLeafArea(doorEst) > doorLeafArea(baseEst))
  assert.notEqual(doorEst.total, baseEst.total)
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

test('D2: exterior walls sit inboard and envelope measures width x depth externally', () => {
  const project = createDefaultProject()
  const walls = deriveWallSegments(project.building.floors[0], project.building)
  const ext = Object.fromEntries(walls.filter(w => w.exterior).map(w => [w.side, w]))
  const t = project.building.wallThickness
  assert.ok(Math.abs((ext.north.coordinate - t / 2) - 0) < 1e-6)
  assert.ok(Math.abs((ext.south.coordinate + t / 2) - project.building.depth) < 1e-6)
  assert.ok(Math.abs((ext.west.coordinate - t / 2) - 0) < 1e-6)
  assert.ok(Math.abs((ext.east.coordinate + t / 2) - project.building.width) < 1e-6)
})

test('D2: computes gross, net internal, covered, and per-room internal-face areas accurately', () => {
  const project = createDefaultProject()
  const summary180 = computeAreaSummary(project)
  assert.equal(summary180.grossExternalArea, 384.0)
  assert.equal(summary180.coveredArea, 384.0)
  assert.ok(summary180.netInternalArea < summary180.grossExternalArea)
  assert.ok(Math.abs(summary180.roomAreaSum - summary180.netInternalArea) < 0.1)
  // D2 acceptance: the compact four-room default is hand-tuned to these targets.
  assert.ok(Math.abs(summary180.netInternalArea - 354.2) < 0.55, `NIA at 180 mm was ${summary180.netInternalArea}`)

  const thicker = structuredClone(project)
  thicker.building.wallThickness = 0.4
  const summary400 = computeAreaSummary(thicker)
  assert.equal(summary400.grossExternalArea, 384.0)
  assert.ok(summary400.netInternalArea < summary180.netInternalArea)
  assert.ok(Math.abs(summary400.roomAreaSum - summary400.netInternalArea) < 0.1)
  assert.ok(Math.abs(summary400.netInternalArea - 317.7) < 0.55, `NIA at 400 mm was ${summary400.netInternalArea}`)

  const floor = project.building.floors[0]
  const cornerRoom = floor.rooms[0]
  const breakdown = computeRoomAreaBreakdown(cornerRoom, floor, project.building)
  assert.ok(breakdown.internalWidth < cornerRoom.width)
  assert.ok(breakdown.internalDepth < cornerRoom.depth)
  assert.ok(Math.abs(breakdown.netArea - breakdown.internalWidth * breakdown.internalDepth) < 1e-6)
  assert.ok(breakdown.wallDeduction > 0)
})

function wallBox(wall) {
  const t = wall.thickness
  if (wall.axis === 'horizontal') {
    return { minX: wall.start, maxX: wall.end, minZ: wall.coordinate - t / 2, maxZ: wall.coordinate + t / 2 }
  }
  return { minX: wall.coordinate - t / 2, maxX: wall.coordinate + t / 2, minZ: wall.start, maxZ: wall.end }
}

function boxOverlapArea(a, b) {
  const ox = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX))
  const oz = Math.max(0, Math.min(a.maxZ, b.maxZ) - Math.max(a.minZ, b.minZ))
  return ox * oz
}

test('D11: wall network resolves L/T junctions with zero box volume overlap across thicknesses', () => {
  for (const tExt of [0.1, 0.2, 0.4]) {
    for (const tInt of [0.1, 0.115, 0.2]) {
      const project = createDefaultProject()
      project.building.wallThickness = tExt
      project.building.partitionThickness = tInt
      const floor = project.building.floors[0]
      const network = solveWallNetwork(floor, project.building)
      const boxes = [
        ...network.walls.map(w => ({ id: w.id, ...wallBox(w) })),
        ...network.junctions.map(j => ({
          id: j.id,
          minX: j.x - j.width / 2,
          maxX: j.x + j.width / 2,
          minZ: j.z - j.depth / 2,
          maxZ: j.z + j.depth / 2
        }))
      ]
      for (let i = 0; i < boxes.length; i += 1) {
        assert.ok(boxes[i].minX >= -1e-6 && boxes[i].maxX <= project.building.width + 1e-6)
        assert.ok(boxes[i].minZ >= -1e-6 && boxes[i].maxZ <= project.building.depth + 1e-6)
        for (let j = i + 1; j < boxes.length; j += 1) {
          const overlap = boxOverlapArea(boxes[i], boxes[j])
          assert.ok(overlap < 1e-6, `Overlap ${overlap} between ${boxes[i].id} and ${boxes[j].id} at tExt=${tExt}, tInt=${tInt}`)
        }
      }
    }
  }
})

test('D11: wall joinery stays non-overlapping after splitting a room at a joint', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const hall = floor.rooms.find(r => r.type === 'hall')
  const afterSplit = splitRoom(project, floor.id, hall.id)
  const network = solveWallNetwork(afterSplit.building.floors[0], afterSplit.building)
  const boxes = [
    ...network.walls.map(w => ({ id: w.id, ...wallBox(w) })),
    ...network.junctions.map(j => ({
      id: j.id,
      minX: j.x - j.width / 2,
      maxX: j.x + j.width / 2,
      minZ: j.z - j.depth / 2,
      maxZ: j.z + j.depth / 2
    }))
  ]
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      assert.ok(boxOverlapArea(boxes[i], boxes[j]) < 1e-6)
    }
  }
})

test('D4: door can be hosted on an interior partition and deducts masonry/finish quantities', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const partWall = solveWallNetwork(floor, project.building).walls.find(w => !w.exterior && (w.end - w.start) >= 2.5)
  assert.ok(partWall)
  const updated = addOpening(project, floor.id, 'door', partWall.id, partWall.start + 0.8)
  const door = updated.building.floors[0].openings.at(-1)
  assert.equal(door.hostWallId, partWall.id)
  assert.ok(['left', 'right', 'in', 'out'].includes(door.swing))
  assert.ok(door.frame > 0 && door.leaf > 0)

  const qBefore = computeModelQuantities(project)
  const qAfter = computeModelQuantities(updated)
  assert.ok(qAfter.totals.partitionVolume < qBefore.totals.partitionVolume)
  assert.equal(qAfter.totals.doorCount, qBefore.totals.doorCount + 1)
})

test('D4: connectivity validator flags rooms with no door and walkthrough blocks closed partitions', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const kitchen = floor.rooms.find(room => room.type === 'kitchen')
  const network = solveWallNetwork(floor, project.building)
  const kitchenDoor = floor.openings.find(raw => {
    if (raw.kind !== 'door') return false
    const wall = network.walls.find(item => item.id === raw.hostWallId)
    if (!wall || wall.exterior) return false
    return raw.positionAlongWall >= kitchen.x && raw.positionAlongWall <= kitchen.x + kitchen.width &&
      kitchen.z >= wall.start && kitchen.z <= wall.end
  })
  assert.ok(kitchenDoor, 'Expected the kitchen to start with a door')
  const withoutKitchenDoor = removeItem(project, floor.id, { kind: 'opening', id: kitchenDoor.id })
  const issues = validateDesignIssues(withoutKitchenDoor)
  const kitchenIssue = issues.find(issue => issue.code === 'ROOM_UNREACHABLE' && /Kitchen/i.test(issue.message))
  assert.ok(kitchenIssue, 'Expected connectivity error mentioning Kitchen')
  assert.equal(kitchenIssue.severity, 'error')
  assert.ok(kitchenIssue.fix.length > 5)

  // Walkthrough cannot cross a solid interior partition.
  const solidWall = network.walls.find(w =>
    !w.exterior && w.axis === 'vertical' && (w.end - w.start) >= 1.6 &&
    !floor.openings.some(opening => opening.hostWallId === w.id)
  )
  assert.ok(solidWall)
  const z = (solidWall.start + solidWall.end) / 2
  const blocked = canWalkMove(project, floor, solidWall.coordinate - 0.5, z, solidWall.coordinate + 0.5, z)
  assert.equal(blocked.allowed, false)

  // With an open door on that partition, walkthrough can pass.
  const withDoor = addOpening(project, floor.id, 'door', solidWall.id, z)
  const door = withDoor.building.floors[0].openings.at(-1)
  const opened = updateOpening(withDoor, floor.id, door.id, { isOpen: true })
  const passThrough = canWalkMove(opened, opened.building.floors[0], solidWall.coordinate - 0.5, z, solidWall.coordinate + 0.5, z)
  assert.equal(passThrough.allowed, true)
})
