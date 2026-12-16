import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addArcWall,
  addFixture,
  addFurniture,
  addHostedOpening,
  addLift,
  addRamp,
  addRoom,
  addStair,
  addWall,
  applyFinishToRoom,
  archIssues,
  archSchedules,
  archToDxf,
  archToGltfScene,
  archToIfcHook,
  buildWallGraph,
  chamferWall,
  createDefaultProject,
  deriveArch,
  estimatedArchTriangles,
  filletWall,
  finishScheduleCsv,
  migrateProjectDocument,
  polygonArea,
  polygonPerimeter,
  polygonIsWatertight,
  removeHostedOpening,
  removeWall,
  setArchRoof,
  stairCalculation,
  updateScheduleCell,
  wallAlongStart,
  wallAtPosition,
  wallLength,
  wallSegments
} from './design-model.mjs'

function firstFloor(project) {
  return project.building.floors[0]
}

function join(walls, x, z) {
  return buildWallGraph(walls).joints.find(joint => Math.abs(joint.x - x) < 0.002 && Math.abs(joint.z - z) < 0.002)
}

test('arch model exposes every 2.2 collection with IFC element names', () => {
  const project = createDefaultProject()
  const arch = project.arch
  assert.equal(arch.version, 1)
  for (const key of ['levels', 'walls', 'rooms', 'openings', 'stairs', 'ramps', 'slabs', 'roofs', 'fixtures', 'furniture', 'railings', 'voids', 'finishes', 'annotations']) {
    assert.ok(Array.isArray(arch[key]), `${key} should be an array`)
  }
  assert.ok(arch.walls.length > 0)
  assert.equal(arch.walls.length, 18)
  assert.equal(arch.rooms.length, project.building.floors.reduce((sum, floor) => sum + floor.rooms.length, 0))
  assert.ok(arch.openings.every(opening => opening.ifcType === 'IfcDoor' || opening.ifcType === 'IfcWindow'))
  assert.ok(arch.rooms.every(room => room.ifcType === 'IfcSpace'))
  assert.ok(arch.walls.every(wall => wall.ifcType === 'IfcWall' || wall.ifcType === 'IfcWallStandardCase'))
  assert.ok(arch.stairs.every(stair => stair.ifcType === 'IfcStair'))
  assert.ok(arch.stairs.every(stair => stair.flights.every(flight => flight.ifcType === 'IfcStairFlight')))
  assert.ok(arch.slabs.every(slab => slab.ifcType === 'IfcSlab'))
  assert.ok(arch.roofs.every(roof => roof.ifcType === 'IfcRoof'))
  assert.ok(arch.voids.every(item => item.ifcType === 'IfcOpeningElement' || item.ifcType === 'IfcSpace'))
  assert.equal(archIssues(project).length, 0)
})

test('wall graph resolves L, T and X junctions from endpoints', () => {
  const walls = [
    { id: 'a', points: [{ x: 0, z: 0 }, { x: 4, z: 0 }] },
    { id: 'b', points: [{ x: 0, z: 0 }, { x: 0, z: 3 }] },
    { id: 'c', points: [{ x: 4, z: 0 }, { x: 4, z: 3 }] },
    { id: 'd', points: [{ x: 4, z: 0 }, { x: 8, z: 0 }] },
    { id: 'e', points: [{ x: 4, z: 0 }, { x: 4, z: -3 }] }
  ]
  assert.equal(join(walls, 0, 0).type, 'L')
  assert.equal(join(walls, 4, 0).type, 'X')
  const tee = [
    { id: 'a', points: [{ x: 0, z: 0 }, { x: 6, z: 0 }] },
    { id: 'b', points: [{ x: 3, z: 0 }, { x: 3, z: 4 }] }
  ]
  assert.equal(join(tee, 3, 0).type, 'T')
})

test('polygon helpers report area, perimeter and watertight boundaries', () => {
  const square = [{ x: 0, z: 0 }, { x: 4, z: 0 }, { x: 4, z: 4 }, { x: 0, z: 4 }]
  assert.equal(polygonArea(square), 16)
  assert.equal(polygonPerimeter(square), 16)
  assert.equal(polygonIsWatertight(square), true)
  assert.equal(polygonIsWatertight([{ x: 0, z: 0 }, { x: 4, z: 0 }]), false)
})

test('walls keep a metric polyline length, relative origin and point lookup', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  project = addWall(project, floor.id, [{ x: 1, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 5 }], { kind: 'interior', thickness: 0.1 })
  const wall = project.arch.walls.find(item => item.origin === 'drawn')
  assert.equal(wallLength(wall), 8)
  assert.equal(wallAlongStart(wall), 1)
  assert.equal(wallSegments(wall).length, 2)
  const corner = wallAtPosition(wall, 6)
  assert.equal(Math.round(corner.x * 1000) / 1000, 5)
  assert.equal(Math.round(corner.z * 1000) / 1000, 3)
  assert.ok(Math.abs(corner.angle - Math.PI / 2) < 1e-6)
})

test('arc walls keep a bulge and tessellate into drawable segments', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  project = addArcWall(project, floor.id, { x: 0.5, z: 0.5 }, { x: 2.5, z: 0.5 }, 0.5, { kind: 'interior' })
  const wall = project.arch.walls.find(item => item.origin === 'drawn')
  assert.equal(wall.arc.bulge, 0.5)
  assert.ok(wall.points.length > 3)
  assert.ok(wallSegments(wall).length > 3)
})

test('chamfer and fillet keep at least 300 mm of remaining wall', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  project = addWall(project, floor.id, [{ x: 1, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 5 }], { kind: 'interior', thickness: 0.1 })
  const wall = project.arch.walls.find(item => item.origin === 'drawn')
  const chamfered = chamferWall(project, wall.id, 1, 0.4).arch.walls.find(item => item.id === wall.id)
  assert.equal(chamfered.points.length, 4)
  const filleted = filletWall(project, wall.id, 1, 0.4).arch.walls.find(item => item.id === wall.id)
  assert.ok(filleted.points.length >= 4)
  assert.ok(wallSegments(filleted).length > 2)

  let short = createDefaultProject()
  short = addWall(short, short.building.floors[0].id, [{ x: 1, z: 1 }, { x: 1.5, z: 1 }, { x: 1.5, z: 1.5 }], { kind: 'interior', thickness: 0.1 })
  const shortWall = short.arch.walls.find(item => item.origin === 'drawn')
  assert.throws(() => chamferWall(short, shortWall.id, 1, 0.4), /300 mm/)
})

test('rooms report net area to finished wall faces and reject open shapes', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  const square = [{ x: 1, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 5 }, { x: 1, z: 5 }]
  project = addRoom(project, floor.id, square, { type: 'bedroom', name: 'Test Bedroom' })
  const room = project.arch.rooms.find(item => item.name === 'Test Bedroom')
  assert.equal(room.netArea, 16)
  assert.match(room.areaBasis, /finished wall faces/i)
  assert.equal(room.holeArea, 0)
  assert.throws(() => addRoom(project, floor.id, [{ x: 0, z: 0 }, { x: 1, z: 1 }], { type: 'other' }), /three corners/)

  const broken = structuredClone(project)
  broken.arch.rooms[0].boundary = broken.arch.rooms[0].boundary.slice(0, 2)
  assert.ok(archIssues(broken).some(issue => issue.code === 'ROOM_OPEN'))
})

test('openings keep one host and never reuse a deleted mark', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  const wallIds = new Set(project.arch.walls.map(wall => wall.id))
  assert.ok(project.arch.openings.every(opening => wallIds.has(opening.hostWallId)))
  const door = project.arch.openings.find(opening => opening.floorId === floor.id && opening.mark === 'D-02')
  assert.ok(door)
  project = removeHostedOpening(project, door.id)
  const afterDelete = project.arch.openings.filter(opening => opening.floorId === floor.id).map(opening => opening.mark)
  assert.ok(!afterDelete.includes('D-02'))

  const host = project.arch.walls.find(wall => wall.floorId === floor.id && wall.kind === 'interior' && wallLength(wall) > 2.5)
  project = addHostedOpening(project, floor.id, host.id, 'door', 1.4, { width: 0.8 })
  const marks = project.arch.openings.filter(opening => opening.floorId === floor.id).map(opening => opening.mark)
  assert.ok(marks.includes('D-05'), 'the next door mark should continue the counter')
  assert.equal(new Set(marks).size, marks.length)
})

test('hosted opening positions are relative in arch and absolute in the plan grid', () => {
  const project = createDefaultProject()
  const floor = firstFloor(project)
  const host = project.arch.walls.find(wall => wall.floorId === floor.id && Math.abs(wallAlongStart(wall) - 4.89) < 0.01)
  assert.ok(host, 'expected a partition whose origin is offset along its polyline')
  const next = addHostedOpening(project, floor.id, host.id, 'door', 1, { width: 0.8 })
  const archOpening = next.arch.openings.find(opening => opening.hostWallId === host.id && Math.abs(opening.width - 0.8) < 0.001)
  assert.ok(archOpening)
  assert.equal(archOpening.positionAlongWall, 1)
  const planOpening = next.building.floors[0].openings.find(opening => opening.id === archOpening.id)
  assert.equal(Math.round(planOpening.positionAlongWall * 1000) / 1000, Math.round((1 + wallAlongStart(host)) * 1000) / 1000)
})

test('stair calculator applies 2R+G and keeps schematic labels', () => {
  const calculation = stairCalculation(2.8, 0.28)
  assert.equal(calculation.risers, 16)
  assert.equal(calculation.riserHeight, 0.175)
  assert.equal(calculation.rule, 0.63)
  assert.equal(calculation.ruleOk, true)
  const shallow = stairCalculation(2.8, 0.22)
  assert.equal(shallow.ruleOk, false)
  assert.match(shallow.note, /below 600 mm/)

  const project = createDefaultProject()
  const stair = project.arch.stairs[0]
  assert.match(stair.notes[0], /schematic only/i)
  assert.ok(stair.flights.length >= 1)
  assert.ok(stair.opening.margin >= 0.05)
})

test('stairs, ramps and lifts are expressible and marked schematic', () => {
  let project = createDefaultProject()
  const floors = project.building.floors
  assert.equal(project.arch.stairs.length, 1)
  assert.throws(() => addStair(project, floors[0].id, floors[1].id, {}), /already have a stair/)
  assert.ok(project.arch.stairs[0].schematic !== false)

  project = addRamp(project, floors[0].id, floors[1].id, {})
  assert.ok(project.arch.ramps.length >= 1)
  const ramp = project.arch.ramps.at(-1)
  assert.ok(ramp.slope > 0)
  assert.match(ramp.notes.join(' '), /schematic/i)

  project = addLift(project, floors[0].id, {})
  const lift = project.arch.lifts.at(-1)
  assert.equal(lift.ifcType, 'IfcTransportElement')
  assert.ok(lift.stops.length >= 1)
})

test('roof types generate planes, per-side overhangs and drainage markers', () => {
  let project = createDefaultProject()
  project = setArchRoof(project, { type: 'gable', pitch: 30, overhang: { north: 0.6 } })
  const gable = project.arch.roofs[0]
  assert.equal(gable.type, 'gable')
  assert.equal(gable.planes.length, 2)
  assert.equal(gable.overhang.north, 0.6)
  assert.ok(gable.drains.length >= 1)
  assert.ok(gable.gutters.length >= 1)

  project = setArchRoof(project, { type: 'mansard', pitch: 60 })
  assert.equal(project.arch.roofs[0].planes.length, 3)
  project = setArchRoof(project, { type: 'hip', pitch: 25 })
  assert.equal(project.arch.roofs[0].planes.length, 4)
  project = setArchRoof(project, { type: 'gambrel', pitch: 28 })
  assert.equal(project.arch.roofs[0].planes.length, 4)
  project = setArchRoof(project, { type: 'shed', pitch: 15 })
  assert.equal(project.arch.roofs[0].planes.length, 1)
})

test('finishes are stored per surface, not per room, and export to CSV', () => {
  let project = createDefaultProject()
  const room = project.arch.rooms[0]
  const roomFinishes = project.arch.finishes.filter(finish => finish.roomId === room.id)
  const kinds = new Set(roomFinishes.map(finish => finish.kind))
  assert.ok(kinds.has('floor'))
  assert.ok(kinds.has('ceiling'))
  assert.ok(kinds.has('skirting'))
  assert.ok(roomFinishes.filter(finish => finish.kind === 'wall-face').length >= 2)

  const floorSurface = roomFinishes.find(finish => finish.kind === 'floor')
  const before = floorSurface.materialId
  project = applyFinishToRoom(project, room.id, 'floor', before === 'tile' ? 'timber' : 'tile')
  const changed = project.arch.finishes.find(finish => finish.id === floorSurface.id)
  assert.notEqual(changed.materialId, before)
  const ceiling = project.arch.finishes.filter(finish => finish.roomId === room.id && finish.kind === 'ceiling')
  assert.ok(ceiling.every(finish => finish.materialId === 'plaster'), 'changing the floor must not repaint the ceiling')

  const csv = finishScheduleCsv(project).split('\n')
  assert.match(csv[0], /side/)
  assert.equal(csv.length, project.arch.finishes.length + 1)
})

test('schedules are live and editing a cell edits the element', async () => {
  const project = createDefaultProject()
  const door = project.arch.openings.find(opening => opening.kind === 'door')
  const next = await updateScheduleCell(project, 'doors', door.id, 'width', 1.05)
  const updated = next.arch.openings.find(opening => opening.id === door.id)
  assert.equal(updated.width, 1.05)
  const row = archSchedules(next).doors.find(item => item.id === door.id)
  assert.equal(row.width, 1.05)
  assert.match(archSchedules(next).doors[0].floor, /Ground/)
})

test('removing a wall keeps hosted opening marks and raises a warning', () => {
  let project = createDefaultProject()
  const floor = firstFloor(project)
  const wall = project.arch.walls.find(item => item.floorId === floor.id && item.kind === 'interior')
  const hosted = project.arch.openings.filter(opening => opening.hostWallId === wall.id)
  assert.ok(hosted.length > 0)
  project = removeWall(project, wall.id)
  assert.equal(project.arch.walls.some(item => item.id === wall.id), false)
  for (const opening of hosted) {
    const kept = project.arch.openings.find(item => item.id === opening.id)
    assert.ok(kept, 'the opening should not be deleted with its host')
    assert.equal(kept.mark, opening.mark)
    assert.equal(kept.missingHost, true)
  }
  const warnings = archIssues(project).filter(issue => issue.code === 'OPENING_HOST')
  assert.ok(warnings.length >= hosted.length)
  assert.ok(warnings.every(issue => issue.severity === 'warning'))
})

test('DXF, IFC and glTF hooks carry layers, element names and geometry', () => {
  const project = createDefaultProject()
  const dxf = archToDxf(project)
  assert.ok(dxf.startsWith('0\nSECTION'))
  assert.match(dxf, /A-WALL-EXT/)
  assert.match(dxf, /A-DIMS/)
  assert.match(dxf, /SECTION/)

  const ifc = archToIfcHook(project)
  assert.match(ifc, /^ISO-10303-21;/)
  for (const name of ['IFCWALL', 'IFCSPACE', 'IFCDOOR', 'IFCWINDOW', 'IFCSTAIR', 'IFCSTAIRFLIGHT', 'IFCOPENINGELEMENT', 'IFCSLAB', 'IFCROOF']) {
    assert.ok(ifc.includes(name), `IFC hook should include ${name}`)
  }
  for (const name of ['IfcWall', 'IfcSpace', 'IfcOpeningElement', 'IfcStairFlight']) {
    assert.ok(ifc.includes(name), `IFC hook should name ${name}`)
  }

  const scene = archToGltfScene(project)
  assert.equal(scene.asset.version, '2.0')
  assert.ok(scene.nodes.length >= project.arch.walls.length + project.arch.rooms.length)
  const types = new Set(scene.nodes.map(node => node.extras?.ifcType))
  assert.ok(types.has('IfcWallStandardCase') || types.has('IfcWall'))
  assert.ok(types.has('IfcSpace'))
  assert.ok(types.has('IfcDoor') || types.has('IfcWindow'))
  assert.ok(estimatedArchTriangles(project.arch) < 50000)
})

test('furniture and fixtures stay in their room and inside the triangle budget', () => {
  let project = createDefaultProject()
  const room = project.arch.rooms[0]
  const before = estimatedArchTriangles(project.arch)
  project = addFurniture(project, room.id, 'bed-double', { x: room.centroid.x, z: room.centroid.z })
  project = addFixture(project, room.id, 'basin', { x: room.centroid.x, z: room.centroid.z })
  const furniture = project.arch.furniture.find(item => item.roomId === room.id && item.type === 'bed-double')
  assert.ok(furniture)
  assert.equal(furniture.ifcType, 'IfcFurnishingElement')
  const fixture = project.arch.fixtures.find(item => item.roomId === room.id && item.type === 'basin')
  assert.equal(fixture.ifcType, 'IfcSanitaryTerminal')
  assert.ok(estimatedArchTriangles(project.arch) - before < 50000)
})

test('version 3 documents migrate to the current schema with generated arch and struct models', () => {
  const current = createDefaultProject()
  const legacy = structuredClone(current)
  legacy.schemaVersion = 3
  delete legacy.arch
  const migrated = migrateProjectDocument(legacy)
  assert.equal(migrated.ok, true)
  assert.equal(migrated.fromVersion, 3)
  assert.equal(migrated.migrated, true)
  assert.equal(migrated.project.schemaVersion, 7)
  assert.ok(migrated.project.arch)
  assert.equal(migrated.project.arch.rooms.length, current.arch.rooms.length)
  assert.equal(migrated.project.arch.openings.length, current.arch.openings.length)
  assert.match(migrated.report[0], /upgraded to version 7/)

  const roundTrip = migrateProjectDocument(structuredClone(current))
  assert.equal(roundTrip.ok, true)
  assert.equal(roundTrip.fromVersion, 7)
  assert.equal(roundTrip.migrated, false)
  assert.equal(roundTrip.project.schemaVersion, 7)
})

test('deriveArch is deterministic for stable IDs', () => {
  const project = createDefaultProject()
  const again = deriveArch(structuredClone(project))
  assert.deepEqual(again.walls.map(wall => wall.id), project.arch.walls.map(wall => wall.id))
  assert.deepEqual(again.rooms.map(room => room.id), project.arch.rooms.map(room => room.id))
  assert.deepEqual(again.openings.map(opening => opening.id), project.arch.openings.map(opening => opening.id))
})
