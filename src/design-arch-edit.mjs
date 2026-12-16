// Part 2.2 — architectural edit operations.
//
// Every operation is immutable: it clones the project, applies one change and
// re-derives `project.arch`. Derived entities keep stable ids so a mark such as
// D-01 never moves to a different door. Drawn entities live in the arch
// collections with `origin: 'drawn'` and survive re-derivation.

import { LIMITS, ROOM_RULES } from './design-catalog.mjs'
import {
  getExteriorWallThickness, getPartitionThickness, makeId
} from './design-geometry.mjs'
import {
  DEFAULT_ASSEMBLIES, DOOR_TYPES, FIXTURE_LIBRARY, FURNITURE_LIBRARY, ROOF_TYPES,
  ROOM_TYPE_DEFAULTS, WINDOW_TYPES, assemblyThickness, deriveArch, polygonArea,
  polygonCentroid, polygonPerimeter, transformPoints, wallAlongStart, wallAssemblyFor, wallAtPosition,
  wallLength
} from './design-arch.mjs'
import { refreshDerivedProject } from './design-derive.mjs'

const EPS = 0.001
const round3 = value => Math.round(value * 1000) / 1000
const round2 = value => Math.round(value * 100) / 100

function finishClone(project) {
  const next = structuredClone(project)
  next.updatedAt = new Date().toISOString()
  return refreshDerivedProject(next)
}

function fail(message) {
  throw new RangeError(message)
}

function floorOrFail(project, floorId) {
  const floor = project.building.floors.find(item => item.id === floorId)
  if (!floor) fail('That floor no longer exists. Choose another floor and try again.')
  return floor
}

function wallOrFail(project, wallId) {
  const wall = project.arch.walls.find(item => item.id === wallId)
  if (!wall) fail('That wall no longer exists. Pick a wall on the plan and try again.')
  return wall
}

function roomOrFail(project, roomId) {
  const room = project.arch.rooms.find(item => item.id === roomId)
  if (!room) fail('That room no longer exists. Pick a room on the plan and try again.')
  return room
}

function assertSegmentLengths(points, minimum = 0.1) {
  for (let index = 0; index < points.length - 1; index += 1) {
    if (Math.hypot(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z) < minimum - EPS) {
      fail(`Wall segments must be at least ${Math.round(minimum * 1000)} mm long. Move the points further apart.`)
    }
  }
}

function drawWall(project, floorId, points, options = {}) {
  const floor = floorOrFail(project, floorId)
  const clean = points.map(point => ({ x: round3(point.x), z: round3(point.z) }))
  if (clean.length < 2) fail('A wall needs at least two points.')
  assertSegmentLengths(clean)
  const building = project.building
  const kind = options.kind ?? 'interior'
  const thickness = Number(options.thickness) || (kind === 'exterior' ? getExteriorWallThickness(building) : getPartitionThickness(building))
  if (thickness < LIMITS.minWallThickness || thickness > LIMITS.maxWallThickness) {
    fail(`Wall thickness must be between ${LIMITS.minWallThickness * 1000} and ${LIMITS.maxWallThickness * 1000} mm.`)
  }
  const assembly = wallAssemblyFor(kind === 'exterior' ? 'exterior' : 'interior', thickness)
  const wall = {
    id: makeId('wall'),
    floorId: floor.id,
    levelId: `level-${floor.id}`,
    kind,
    points: clean,
    arc: options.arc ?? null,
    thickness: round3(thickness),
    assemblyId: assembly.id,
    layers: assembly.layers,
    heightMode: options.heightMode ?? 'storey',
    height: Number(options.height) || building.floorHeight,
    baseOffset: Number(options.baseOffset) || 0,
    topOffset: Number(options.topOffset) || 0,
    startCap: options.startCap ?? 'miter',
    endCap: options.endCap ?? 'miter',
    justify: options.justify ?? 'center',
    flipped: Boolean(options.flipped),
    leanAngle: Number(options.leanAngle) || 0,
    leanDirection: options.leanDirection ?? 'in',
    structural: Boolean(options.structural),
    groupId: options.groupId,
    joints: [],
    hostOpeningIds: [],
    fireRating: options.fireRating ?? null,
    acousticRating: options.acousticRating ?? null,
    origin: 'drawn',
    ifcType: kind === 'curtain' ? 'IfcCurtainWall' : 'IfcWall',
    layers: assembly.layers
  }
  project.arch.walls = [...(project.arch.walls ?? []), wall]
  return project
}

export function addWall(project, floorId, points, options = {}) {
  const next = structuredClone(project)
  drawWall(next, floorId, points, options)
  return finishClone(next)
}

export function addArcWall(project, floorId, start, end, bulge, options = {}) {
  if (!Number.isFinite(bulge) || Math.abs(bulge) < 0.01) fail('An arc wall needs a bulge different from zero. Drag the arc away from the straight line.')
  const chord = Math.hypot(end.x - start.x, end.z - start.z)
  if (chord < 0.3) fail('An arc wall needs a chord of at least 300 mm.')
  const segments = Math.max(4, Math.min(24, Math.ceil(Math.abs(bulge) * 10)))
  const points = []
  for (let index = 0; index <= segments; index += 1) {
    const t = index / segments
    const x = start.x + (end.x - start.x) * t
    const z = start.z + (end.z - start.z) * t
    const normalX = -(end.z - start.z) / chord
    const normalZ = (end.x - start.x) / chord
    const offset = Math.sin(Math.PI * t) * bulge * chord
    points.push({ x: round3(x + normalX * offset), z: round3(z + normalZ * offset) })
  }
  const next = structuredClone(project)
  drawWall(next, floorId, points, { ...options, arc: { bulge } })
  return finishClone(next)
}

export function updateWall(project, wallId, changes = {}) {
  const next = structuredClone(project)
  const wall = wallOrFail(next, wallId)
  if (changes.points) {
    if (changes.points.length < 2) fail('A wall needs at least two points.')
    assertSegmentLengths(changes.points, 0.1)
  }
  if (changes.thickness !== undefined) {
    const thickness = Number(changes.thickness)
    if (!Number.isFinite(thickness) || thickness < LIMITS.minWallThickness || thickness > LIMITS.maxWallThickness) {
      fail(`Wall thickness must be between ${LIMITS.minWallThickness * 1000} and ${LIMITS.maxWallThickness * 1000} mm.`)
    }
    changes.thickness = round3(thickness)
  }
  if (wall.origin === 'drawn') {
    Object.assign(wall, changes)
  } else {
    next.arch.wallEdits = { ...(next.arch.wallEdits ?? {}), [wallId]: { ...(next.arch.wallEdits?.[wallId] ?? {}), ...changes } }
  }
  return finishClone(next)
}

export function removeWall(project, wallId) {
  const next = structuredClone(project)
  const wall = wallOrFail(next, wallId)
  if (wall.origin === 'drawn') next.arch.walls = next.arch.walls.filter(item => item.id !== wallId)
  else next.arch.removedWalls = [...new Set([...(next.arch.removedWalls ?? []), wallId])]
  return finishClone(next)
}

export function setWallGroup(project, wallIds, groupId) {
  const next = structuredClone(project)
  for (const wallId of wallIds) {
    const wall = wallOrFail(next, wallId)
    if (wall.origin === 'drawn') wall.groupId = groupId
    else next.arch.wallEdits = { ...(next.arch.wallEdits ?? {}), [wallId]: { ...(next.arch.wallEdits?.[wallId] ?? {}), groupId } }
  }
  return finishClone(next)
}

// ---------------------------------------------------------------------------
// Drafting geometry: chamfer, fillet, trim, offset, mirror, copy, rotate
// ---------------------------------------------------------------------------

export function chamferWall(project, wallId, cornerIndex, distance = 0.3) {
  const next = structuredClone(project)
  const wall = wallOrFail(next, wallId)
  const points = wall.points.map(point => ({ ...point }))
  const index = Number(cornerIndex)
  if (!Number.isInteger(index) || index <= 0 || index >= points.length - 1) {
    fail('Choose a corner inside the wall, not an end point.')
  }
  const amount = Number(distance)
  if (!Number.isFinite(amount) || amount < 0.05) fail('Chamfer distance must be at least 50 mm.')
  const previous = points[index - 1]
  const corner = points[index]
  const following = points[index + 1]
  const backLength = Math.hypot(corner.x - previous.x, corner.z - previous.z)
  const forwardLength = Math.hypot(following.x - corner.x, following.z - corner.z)
  if (amount > backLength - 0.3 || amount > forwardLength - 0.3) {
    fail('The chamfer would leave a wall segment shorter than 300 mm. Reduce the chamfer or lengthen the wall.')
  }
  const back = { x: corner.x + ((previous.x - corner.x) / backLength) * amount, z: corner.z + ((previous.z - corner.z) / backLength) * amount }
  const forward = { x: corner.x + ((following.x - corner.x) / forwardLength) * amount, z: corner.z + ((following.z - corner.z) / forwardLength) * amount }
  points.splice(index, 1, { x: round3(back.x), z: round3(back.z) }, { x: round3(forward.x), z: round3(forward.z) })
  return updateWall(next, wallId, { points })
}

export function filletWall(project, wallId, cornerIndex, radius = 0.4) {
  const next = structuredClone(project)
  const wall = wallOrFail(next, wallId)
  const points = wall.points.map(point => ({ ...point }))
  const index = Number(cornerIndex)
  const value = Number(radius)
  if (!Number.isInteger(index) || index <= 0 || index >= points.length - 1) fail('Choose a corner inside the wall, not an end point.')
  if (!Number.isFinite(value) || value < 0.15) fail('Fillet radius must be at least 150 mm.')
  const previous = points[index - 1]
  const corner = points[index]
  const following = points[index + 1]
  const aLength = Math.hypot(previous.x - corner.x, previous.z - corner.z)
  const bLength = Math.hypot(following.x - corner.x, following.z - corner.z)
  const ux = (previous.x - corner.x) / aLength
  const uz = (previous.z - corner.z) / aLength
  const vx = (following.x - corner.x) / bLength
  const vz = (following.z - corner.z) / bLength
  const dot = Math.max(-1, Math.min(1, ux * vx + uz * vz))
  const theta = Math.acos(dot)
  if (theta < 0.1 || theta > Math.PI - 0.1) fail('That corner is too shallow or straight to fillet.')
  const tangent = value / Math.tan(theta / 2)
  if (tangent > aLength - 0.3 || tangent > bLength - 0.3) {
    fail('The fillet would leave a wall segment shorter than 300 mm. Reduce the radius or lengthen the wall.')
  }
  const start = { x: corner.x + ux * tangent, z: corner.z + uz * tangent }
  const end = { x: corner.x + vx * tangent, z: corner.z + vz * tangent }
  // Keep every tessellated segment at least 100 mm so wall validation stays happy.
  const arcLength = tangent * (Math.PI - theta)
  const steps = Math.max(2, Math.min(8, Math.floor(arcLength / 0.12)))
  const arc = []
  for (let step = 0; step <= steps; step += 1) {
    const t = step / steps
    // Quadratic Bezier through the corner keeps the arc inside the fillet zone.
    const x = (1 - t) * (1 - t) * start.x + 2 * (1 - t) * t * corner.x + t * t * end.x
    const z = (1 - t) * (1 - t) * start.z + 2 * (1 - t) * t * corner.z + t * t * end.z
    arc.push({ x: round3(x), z: round3(z) })
  }
  points.splice(index, 1, ...arc)
  return updateWall(next, wallId, { points })
}

export function offsetWall(project, wallId, distance) {
  const next = structuredClone(project)
  const wall = wallOrFail(next, wallId)
  const amount = Number(distance)
  if (!Number.isFinite(amount) || amount === 0) fail('Offset distance must be a non-zero number.')
  const points = wall.points
  const centroid = polygonCentroid(points)
  const shifted = points.map(point => {
    const dx = point.x - centroid.x
    const dz = point.z - centroid.z
    const length = Math.hypot(dx, dz) || 1
    return { x: round3(point.x + (dx / length) * amount), z: round3(point.z + (dz / length) * amount) }
  })
  return updateWall(next, wallId, { points: shifted })
}

export function mirrorWalls(project, wallIds, axis = 'x') {
  const next = structuredClone(project)
  for (const wallId of wallIds) {
    const wall = wallOrFail(next, wallId)
    const points = wall.points.map(point => ({
      x: round3(axis === 'x' ? -point.x : point.x),
      z: round3(axis === 'x' ? point.z : -point.z)
    }))
    const target = next.arch.walls.find(item => item.id === wallId)
    if (target.origin === 'drawn') target.points = points
    else next.arch.wallEdits = { ...(next.arch.wallEdits ?? {}), [wallId]: { ...(next.arch.wallEdits?.[wallId] ?? {}), points } }
  }
  return finishClone(next)
}

export function copyWalls(project, wallIds, dx = 0, dz = 0, floorId = null) {
  const next = structuredClone(project)
  const source = wallIds.map(id => wallOrFail(next, id))
  for (const wall of source) {
    const copy = structuredClone(wall)
    copy.id = makeId('wall')
    copy.origin = 'drawn'
    copy.points = wall.points.map(point => ({ x: round3(point.x + dx), z: round3(point.z + dz) }))
    copy.floorId = floorId ?? wall.floorId
    copy.levelId = `level-${copy.floorId}`
    copy.joints = []
    copy.hostOpeningIds = []
    next.arch.walls.push(copy)
  }
  return finishClone(next)
}

export function rotateWalls(project, wallIds, degrees, center = null) {
  if (!Number.isFinite(degrees) || degrees === 0) fail('Rotation angle must be a non-zero number.')
  const next = structuredClone(project)
  const selected = wallIds.map(id => wallOrFail(next, id))
  const pivot = center ?? polygonCentroid(selected.flatMap(wall => wall.points))
  for (const wall of selected) {
    const local = wall.points.map(point => ({ x: point.x - pivot.x, z: point.z - pivot.z }))
    const rotated = transformPoints(local, { rotate: degrees }).map(point => ({ x: round3(point.x + pivot.x), z: round3(point.z + pivot.z) }))
    if (wall.origin === 'drawn') wall.points = rotated
    else next.arch.wallEdits = { ...(next.arch.wallEdits ?? {}), [wall.id]: { ...(next.arch.wallEdits?.[wall.id] ?? {}), points: rotated } }
  }
  return finishClone(next)
}

// ---------------------------------------------------------------------------
// Rooms and polygon spaces
// ---------------------------------------------------------------------------

function syncRoomBox(room, boundary) {
  const xs = boundary.map(point => point.x)
  const zs = boundary.map(point => point.z)
  room.x = round3(Math.min(...xs))
  room.z = round3(Math.min(...zs))
  room.width = round3(Math.max(...xs) - room.x)
  room.depth = round3(Math.max(...zs) - room.z)
}

export function addRoom(project, floorId, boundary, options = {}) {
  const next = structuredClone(project)
  const floor = floorOrFail(next, floorId)
  const points = boundary.map(point => ({ x: round3(point.x), z: round3(point.z) }))
  if (points.length < 3) fail('A room needs at least three corners. Click around the space and close the shape.')
  const area = polygonArea(points)
  if (area < LIMITS.minRoomSize * LIMITS.minRoomSize) fail(`A room must be at least ${LIMITS.minRoomSize} m × ${LIMITS.minRoomSize} m.`)
  const type = ROOM_RULES[options.type] ? options.type : 'other'
  const id = makeId('room')
  const room = {
    id,
    number: options.number,
    name: options.name || `New ${ROOM_TYPE_DEFAULTS[type].label.toLowerCase()}`,
    type,
    x: 0, z: 0, width: 1, depth: 1,
    material: options.material ?? ROOM_TYPE_DEFAULTS[type].floorFinish
  }
  syncRoomBox(room, points)
  if (floor.rooms.length >= LIMITS.maxRoomsPerFloor * 2) fail(`This floor already has the maximum number of spaces (${LIMITS.maxRoomsPerFloor * 2}).`)
  floor.rooms.push(room)
  next.arch.spaceEdits = {
    ...(next.arch.spaceEdits ?? {}),
    [id]: { boundary: points, areaBasis: 'Drawn polygon measured to the boundary you clicked.' }
  }
  return finishClone(next)
}

export function updateRoom(project, roomId, changes = {}) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  const buildingRoom = floor.rooms.find(item => item.id === roomId)
  if (!buildingRoom) fail('That space is drawn but has no planning cell. Delete it and draw it again.')
  if (changes.boundary) {
    if (changes.boundary.length < 3) fail('A room needs at least three corners.')
    if (polygonArea(changes.boundary) < 0.6) fail('A room must enclose at least 0.6 m².')
    syncRoomBox(buildingRoom, changes.boundary)
    next.arch.spaceEdits = {
      ...(next.arch.spaceEdits ?? {}),
      [roomId]: { ...(next.arch.spaceEdits?.[roomId] ?? {}), boundary: changes.boundary.map(point => ({ x: round3(point.x), z: round3(point.z) })) }
    }
  }
  const roomFields = ['name', 'type', 'number', 'material', 'ceilingFinish', 'wallFinish', 'floorFinish', 'skirtingFinish', 'falseCeiling', 'occupancy']
  for (const field of roomFields) {
    if (changes[field] === undefined) continue
    if (field === 'name') buildingRoom.name = String(changes.name).trim() || buildingRoom.name
    else if (field === 'type' && ROOM_RULES[changes.type]) buildingRoom.type = changes.type
    else if (field === 'material') buildingRoom.material = changes.material
    else {
      next.arch.spaceEdits = { ...(next.arch.spaceEdits ?? {}), [roomId]: { ...(next.arch.spaceEdits?.[roomId] ?? {}), [field]: changes[field] } }
    }
  }
  return finishClone(next)
}

export function moveRoom(project, roomId, x, z) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  const buildingRoom = floor.rooms.find(item => item.id === roomId)
  if (!buildingRoom) fail('That space cannot be moved.')
  const dx = Number(x) - buildingRoom.x
  const dz = Number(z) - buildingRoom.z
  if (!Number.isFinite(dx) || !Number.isFinite(dz)) fail('Move the room to a valid position.')
  buildingRoom.x = round3(Number(x))
  buildingRoom.z = round3(Number(z))
  const boundary = room.boundary.map(point => ({ x: round3(point.x + dx), z: round3(point.z + dz) }))
  next.arch.spaceEdits = { ...(next.arch.spaceEdits ?? {}), [roomId]: { ...(next.arch.spaceEdits?.[roomId] ?? {}), boundary } }
  return finishClone(next)
}

export function resizeRoom(project, roomId, width, depth) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  const buildingRoom = floor.rooms.find(item => item.id === roomId)
  if (!buildingRoom) fail('That space cannot be resized.')
  const w = Number(width)
  const d = Number(depth)
  if (!Number.isFinite(w) || !Number.isFinite(d) || w < LIMITS.minRoomSize || d < LIMITS.minRoomSize) {
    fail(`Room width and depth must each be at least ${LIMITS.minRoomSize} m.`)
  }
  buildingRoom.width = round3(w)
  buildingRoom.depth = round3(d)
  if (next.arch.spaceEdits?.[roomId]?.boundary) {
    const edits = { ...next.arch.spaceEdits[roomId] }
    delete edits.boundary
    next.arch.spaceEdits = { ...next.arch.spaceEdits, [roomId]: edits }
  }
  return finishClone(next)
}

export function removeRoom(project, roomId) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  floor.rooms = floor.rooms.filter(item => item.id !== roomId)
  if (room.origin === 'drawn') next.arch.rooms = next.arch.rooms.filter(item => item.id !== roomId)
  else next.arch.removedRooms = [...new Set([...(next.arch.removedRooms ?? []), roomId])]
  return finishClone(next)
}

export function roomTypeDefaults(type) {
  return ROOM_TYPE_DEFAULTS[type] ?? ROOM_TYPE_DEFAULTS.other
}

function clipPolygon(points, axis, value, keepGreater) {
  const result = []
  const inside = point => keepGreater ? point[axis] >= value - EPS : point[axis] <= value + EPS
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]
    const previous = points[(index + points.length - 1) % points.length]
    const currentInside = inside(current)
    const previousInside = inside(previous)
    if (currentInside !== previousInside) {
      const denominator = current[axis] - previous[axis]
      const t = Math.abs(denominator) < EPS ? 0 : (value - previous[axis]) / denominator
      result.push({
        x: round3(previous.x + (current.x - previous.x) * t),
        z: round3(previous.z + (current.z - previous.z) * t)
      })
    }
    if (currentInside) result.push({ x: current.x, z: current.z })
  }
  return result
}

export function splitRoomPolygon(project, roomId, axis = 'x', value = null) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  const buildingRoom = floor.rooms.find(item => item.id === roomId)
  if (!buildingRoom) fail('Only planned rooms can be split. Draw a new room instead.')
  const centroid = room.centroid
  const cut = Number.isFinite(Number(value)) ? Number(value) : (axis === 'x' ? centroid.x : centroid.z)
  const firstPoints = clipPolygon(room.boundary, axis, cut, false)
  const secondPoints = clipPolygon(room.boundary, axis, cut, true)
  if (firstPoints.length < 3 || secondPoints.length < 3 || polygonArea(firstPoints) < 0.6 || polygonArea(secondPoints) < 0.6) {
    fail('The split line leaves a piece smaller than 0.6 m². Move the line towards the middle of the room.')
  }
  const baseName = room.name.replace(/\s+[AB]$/, '')
  const firstId = makeId('room')
  const secondId = makeId('room')
  const makeRoom = (id, name, points) => {
    const created = { ...buildingRoom, id, name, number: undefined }
    syncRoomBox(created, points)
    return { room: created, boundary: points }
  }
  const first = makeRoom(firstId, `${baseName} A`, firstPoints)
  const second = makeRoom(secondId, `${baseName} B`, secondPoints)
  floor.rooms = floor.rooms.filter(item => item.id !== roomId).concat([first.room, second.room])
  const edits = { ...(next.arch.spaceEdits ?? {}) }
  delete edits[roomId]
  edits[firstId] = { boundary: first.boundary }
  edits[secondId] = { boundary: second.boundary }
  next.arch.spaceEdits = edits
  next.arch.removedRooms = [...new Set([...(next.arch.removedRooms ?? []), roomId])]
  return finishClone(next)
}

function convexHull(points) {
  const sorted = [...points].sort((a, b) => a.x - b.x || a.z - b.z)
  if (sorted.length <= 2) return sorted
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x)
  const lower = []
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop()
    lower.push(point)
  }
  const upper = []
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    const point = sorted[index]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop()
    upper.push(point)
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1))
}

export function mergeRooms(project, roomIds, name = null) {
  const next = structuredClone(project)
  if (!Array.isArray(roomIds) || roomIds.length < 2) fail('Select at least two rooms to merge.')
  const rooms = roomIds.map(id => roomOrFail(next, id))
  const floorId = rooms[0].floorId
  if (rooms.some(room => room.floorId !== floorId)) fail('Rooms on different floors cannot be merged.')
  const floor = floorOrFail(next, floorId)
  const boundary = convexHull(rooms.flatMap(room => room.boundary))
  if (boundary.length < 3) fail('Those rooms could not be merged into one outline.')
  const source = floor.rooms.find(room => room.id === roomIds[0])
  const merged = { ...source, id: makeId('room'), name: name || rooms.map(room => room.name).join(' + '), number: undefined }
  syncRoomBox(merged, boundary)
  floor.rooms = floor.rooms.filter(room => !roomIds.includes(room.id)).concat(merged)
  const edits = { ...(next.arch.spaceEdits ?? {}) }
  for (const id of roomIds) delete edits[id]
  edits[merged.id] = { boundary }
  next.arch.spaceEdits = edits
  next.arch.removedRooms = [...new Set([...(next.arch.removedRooms ?? []), ...roomIds])]
  return finishClone(next)
}

// ---------------------------------------------------------------------------
// Hosted openings
// ---------------------------------------------------------------------------

export function addHostedOpening(project, floorId, hostWallId, kind, positionAlongWall, options = {}) {
  const next = structuredClone(project)
  const floor = floorOrFail(next, floorId)
  const wall = wallOrFail(next, hostWallId)
  if (wall.floorId !== floorId) fail('That wall is on another floor. Choose a wall on the active floor.')
  if (kind !== 'door' && kind !== 'window') fail('Choose a door or a window.')
  const length = wallLength(wall)
  const width = Number(options.width) || (kind === 'door' ? 0.9 : 1.2)
  const height = Number(options.height) || (kind === 'door' ? 2.1 : 1.2)
  const sill = kind === 'door' ? 0 : Number(options.sill ?? 0.9)
  if (width <= 0 || height <= 0) fail('Opening width and height must be greater than zero.')
  if (width + 2 * LIMITS.minPier > length) {
    fail(`A ${width.toFixed(2)} m opening does not fit on this ${length.toFixed(2)} m wall with ${Math.round(LIMITS.minPier * 1000)} mm piers.`)
  }
  if (kind === 'window' && sill + height > next.building.floorHeight - LIMITS.minLintel) {
    fail(`The window head would leave less than ${Math.round(LIMITS.minLintel * 1000)} mm for the lintel. Lower the window or reduce its height.`)
  }
  const position = Math.min(length - LIMITS.minPier - width / 2, Math.max(LIMITS.minPier + width / 2, Number(positionAlongWall) || length / 2))
  const typeCatalogue = kind === 'door' ? DOOR_TYPES : WINDOW_TYPES
  const type = options.type || typeCatalogue[0].id
  const opening = {
    id: makeId('opening'),
    kind,
    hostWallId,
    positionAlongWall: round3(position + wallAlongStart(wall)),
    width: round3(width),
    height: round3(height),
    sill: round3(sill),
    swing: options.swing ?? (kind === 'door' ? 'left' : 'left'),
    frame: Number(options.frame) || 0.05,
    leaf: Number(options.leaf) || 0.04,
    isOpen: options.isOpen ?? true,
    ifcType: kind === 'door' ? 'IfcDoor' : 'IfcWindow',
    ...(kind === 'door' ? { doorType: type } : { windowType: type })
  }
  floor.openings.push(opening)
  return finishClone(next)
}

export function updateHostedOpening(project, openingId, changes = {}) {
  const next = structuredClone(project)
  let floor = null
  let opening = null
  for (const item of next.building.floors) {
    const found = item.openings.find(candidate => candidate.id === openingId)
    if (found) { floor = item; opening = found; break }
  }
  if (!opening) fail('That opening no longer exists.')
  const wall = wallOrFail(next, changes.hostWallId ?? opening.hostWallId)
  if (changes.hostWallId && wall.floorId !== floor.id) fail('Do not move an opening to a wall on another floor. Delete it and add a new one.')
  const kind = changes.kind ?? opening.kind
  if (kind !== 'door' && kind !== 'window') fail('Choose a door or a window.')
  const width = changes.width === undefined ? opening.width : Number(changes.width)
  const height = changes.height === undefined ? opening.height : Number(changes.height)
  const sill = kind === 'door' ? 0 : changes.sill === undefined ? opening.sill : Number(changes.sill)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) fail('Opening width and height must be numbers greater than zero.')
  const length = wallLength(wall)
  if (width + 2 * LIMITS.minPier > length) fail(`A ${width.toFixed(2)} m opening does not fit on a ${length.toFixed(2)} m wall.`)
  if (sill < 0 || sill + height > next.building.floorHeight - LIMITS.minLintel) fail('The opening does not fit between the floor and the lintel.')
  const position = changes.positionAlongWall === undefined ? opening.positionAlongWall - wallAlongStart(wall) : Number(changes.positionAlongWall)
  if (!Number.isFinite(position)) fail('Opening position must be a number.')
  Object.assign(opening, { ...changes, kind, width: round3(width), height: round3(height), sill: round3(sill), positionAlongWall: round3(Math.min(length - LIMITS.minPier - width / 2, Math.max(LIMITS.minPier + width / 2, position)) + wallAlongStart(wall)) })
  if (kind === 'door') { delete opening.windowType; opening.sill = 0 }
  else delete opening.doorType
  return finishClone(next)
}

export function removeHostedOpening(project, openingId) {
  const next = structuredClone(project)
  let found = false
  for (const floor of next.building.floors) {
    const before = floor.openings.length
    floor.openings = floor.openings.filter(opening => opening.id !== openingId)
    if (floor.openings.length !== before) found = true
  }
  if (!found) fail('That opening no longer exists.')
  return finishClone(next)
}

// ---------------------------------------------------------------------------
// Stairs, ramps and lifts
// ---------------------------------------------------------------------------

export function addStair(project, fromFloorId, toFloorId, options = {}) {
  const next = structuredClone(project)
  const floors = next.building.floors
  const fromIndex = floors.findIndex(floor => floor.id === fromFloorId)
  const toIndex = floors.findIndex(floor => floor.id === toFloorId)
  if (fromIndex < 0 || toIndex < 0) fail('Choose two existing floors for the stair.')
  if (toIndex <= fromIndex) fail('A stair must go up to a higher floor.')
  const existing = (next.building.stairs ?? []).find(stair => stair.fromFloorId === fromFloorId && stair.toFloorId === toFloorId)
  if (existing) fail('Those two floors already have a stair. Edit the existing stair instead.')
  const width = Number(options.width) || LIMITS.stairWidth
  const run = Number(options.run) || LIMITS.stairRun
  const x = Number.isFinite(Number(options.x)) ? Number(options.x) : Math.max(0.4, next.building.width / 2 - run / 2)
  const z = Number.isFinite(Number(options.z)) ? Number(options.z) : Math.max(0.4, next.building.depth / 2 - width / 2)
  if (x < 0 || z < 0 || x + run > next.building.width || z + width > next.building.depth) fail('The stair must fit inside the building footprint.')
  const risers = Math.max(3, Math.ceil((floors[toIndex].elevation - floors[fromIndex].elevation) / 0.175))
  const stair = {
    id: makeId('stair'),
    fromFloorId,
    toFloorId,
    x: round3(x),
    z: round3(z),
    width: round3(width),
    length: round3(run),
    direction: '+x',
    risers,
    ifcType: 'IfcStair'
  }
  next.building.stairs = [...(next.building.stairs ?? []), stair]
  const upper = floors[toIndex]
  upper.voids = [...(upper.voids ?? []), {
    id: makeId('void'), x: round3(x - 0.05), z: round3(z - 0.05),
    width: round3(run + 0.1), depth: round3(width + 0.1), kind: 'stair', ifcType: 'IfcOpeningElement'
  }]
  return finishClone(next)
}

export function updateStair(project, stairId, changes = {}) {
  const next = structuredClone(project)
  const stair = (next.building.stairs ?? []).find(item => item.id === stairId)
  if (!stair) fail('That stair no longer exists.')
  if (changes.going !== undefined) {
    const going = Number(changes.going)
    if (!Number.isFinite(going) || going < 0.22 || going > 0.32) fail('Going must be between 220 and 320 mm for a comfortable stair.')
    next.arch.stairEdits = { ...(next.arch.stairEdits ?? {}), [stairId]: { ...(next.arch.stairEdits?.[stairId] ?? {}), going: round3(going) } }
  }
  if (changes.width !== undefined) {
    const width = Number(changes.width)
    if (!Number.isFinite(width) || width < 0.8) fail('A stair must be at least 0.80 m wide for this schematic check.')
    stair.width = round3(width)
  }
  if (changes.type !== undefined) {
    next.arch.stairEdits = { ...(next.arch.stairEdits ?? {}), [stairId]: { ...(next.arch.stairEdits?.[stairId] ?? {}), type: changes.type } }
  }
  return finishClone(next)
}

export function removeStair(project, stairId) {
  const next = structuredClone(project)
  const stair = (next.building.stairs ?? []).find(item => item.id === stairId)
  if (!stair) fail('That stair no longer exists.')
  next.building.stairs = next.building.stairs.filter(item => item.id !== stairId)
  const upper = next.building.floors.find(floor => floor.id === stair.toFloorId)
  if (upper) upper.voids = (upper.voids ?? []).filter(voidItem => voidItem.kind !== 'stair' || !(Math.abs(voidItem.x - (stair.x - 0.05)) < 0.2 && Math.abs(voidItem.z - (stair.z - 0.05)) < 0.2))
  return finishClone(next)
}

export function addRamp(project, fromFloorId, toFloorId, options = {}) {
  const next = structuredClone(project)
  const floors = next.building.floors
  const from = floors.find(floor => floor.id === fromFloorId)
  const to = floors.find(floor => floor.id === toFloorId)
  if (!from || !to) fail('Choose two existing floors for the ramp.')
  const rise = round3(to.elevation - from.elevation)
  if (rise <= 0) fail('A ramp must rise to a higher floor or level.')
  const run = Number(options.run) || Math.max(2, rise * 12)
  const slope = rise / run
  const ramp = {
    id: makeId('ramp'),
    fromFloorId,
    toFloorId,
    rise,
    run: round3(run),
    slope: round3(slope),
    width: Number(options.width) || 1.2,
    landings: Number(options.landings) || Math.max(0, Math.ceil(run / 9) - 1),
    handrails: options.handrails !== false,
    notes: [
      'Schematic only — not engineered.',
      slope > 1 / 12 ? `Slope is 1:${Math.round(1 / slope)}; a 1:12 ramp is the usual accessible limit.` : `Slope is 1:${Math.round(1 / slope)}, within the 1:12 accessible limit.`,
      slope > 1 / 8 ? 'Steeper than 1:8 and not suitable as an accessible route.' : ''
    ].filter(Boolean),
    origin: 'drawn',
    ifcType: 'IfcRamp'
  }
  next.arch.ramps = [...(next.arch.ramps ?? []), ramp]
  return finishClone(next)
}

export function updateRamp(project, rampId, changes = {}) {
  const next = structuredClone(project)
  const ramp = (next.arch.ramps ?? []).find(item => item.id === rampId)
  if (!ramp) fail('That ramp no longer exists.')
  if (changes.run !== undefined) {
    const run = Number(changes.run)
    if (!Number.isFinite(run) || run <= 0) fail('Ramp run must be a positive length.')
    ramp.run = round3(run)
    ramp.slope = round3(ramp.rise / run)
  }
  if (changes.width !== undefined) ramp.width = round3(Number(changes.width) || ramp.width)
  if (changes.handrails !== undefined) ramp.handrails = Boolean(changes.handrails)
  ramp.notes = [
    'Schematic only — not engineered.',
    ramp.slope > 1 / 12 ? `Slope is 1:${Math.round(1 / ramp.slope)}; a 1:12 ramp is the usual accessible limit.` : `Slope is 1:${Math.round(1 / ramp.slope)}, within the 1:12 accessible limit.`,
    ramp.slope > 1 / 8 ? 'Steeper than 1:8 and not suitable as an accessible route.' : ''
  ].filter(Boolean)
  return finishClone(next)
}

export function removeRamp(project, rampId) {
  const next = structuredClone(project)
  next.arch.ramps = (next.arch.ramps ?? []).filter(item => item.id !== rampId)
  return finishClone(next)
}

export function addLift(project, floorId, options = {}) {
  const next = structuredClone(project)
  floorOrFail(next, floorId)
  const lift = {
    id: makeId('lift'),
    x: Number(options.x) || 0.5,
    z: Number(options.z) || 0.5,
    width: Number(options.width) || 1.5,
    depth: Number(options.depth) || 1.5,
    height: Number(options.height) || next.building.floorHeight,
    stops: next.building.floors.map(floor => floor.id),
    pitDepth: Number(options.pitDepth) || 1.4,
    overhead: Number(options.overhead) || 4.2,
    notes: ['Schematic shaft only — lift type, pit, overhead and structure are not engineered.'],
    origin: 'drawn',
    ifcType: 'IfcTransportElement'
  }
  next.arch.lifts = [...(next.arch.lifts ?? []), lift]
  return finishClone(next)
}

export function removeLift(project, liftId) {
  const next = structuredClone(project)
  next.arch.lifts = (next.arch.lifts ?? []).filter(item => item.id !== liftId)
  return finishClone(next)
}

// ---------------------------------------------------------------------------
// Roof, fixtures, furniture, finishes, annotations, drafting settings
// ---------------------------------------------------------------------------

export function setRoof(project, changes = {}) {
  const next = structuredClone(project)
  if (changes.type && !ROOF_TYPES.includes(changes.type)) fail(`Choose a roof type from: ${ROOF_TYPES.join(', ')}.`)
  if (changes.pitch !== undefined && (!Number.isFinite(Number(changes.pitch)) || Number(changes.pitch) < 0 || Number(changes.pitch) > 70)) {
    fail('Roof pitch must be between 0° and 70°.')
  }
  if (changes.overhang) {
    for (const side of ['north', 'south', 'east', 'west']) {
      const value = changes.overhang[side]
      if (value !== undefined && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1.5)) {
        fail('Roof overhang must be between 0 and 1.5 m on each side.')
      }
    }
  }
  next.arch.roofSettings = { ...(next.arch.roofSettings ?? {}), ...changes }
  return finishClone(next)
}

export function addRoofOpening(project, options = {}) {
  const next = structuredClone(project)
  const roof = next.arch.roofs?.[0]
  if (!roof) fail('Add a roof before adding a skylight or hatch.')
  const kind = options.kind === 'hatch' || options.kind === 'flue' ? options.kind : 'skylight'
  const x = Number(options.x)
  const z = Number(options.z)
  if (!Number.isFinite(x) || !Number.isFinite(z)) fail('Choose a position on the roof plan for the opening.')
  if (x < 0 || z < 0 || x > next.building.width || z > next.building.depth) fail('Roof openings must sit inside the roof footprint.')
  roof.openings = [...(roof.openings ?? []), {
    id: makeId('roof-opening'), kind, x: round3(x), z: round3(z),
    width: Number(options.width) || 0.9, depth: Number(options.depth) || 1.2,
    curb: Number(options.curb) || 0.15
  }]
  return finishClone(next)
}

export function removeRoofOpening(project, openingId) {
  const next = structuredClone(project)
  const roof = next.arch.roofs?.[0]
  if (!roof) fail('There is no roof to edit.')
  roof.openings = (roof.openings ?? []).filter(item => item.id !== openingId)
  return finishClone(next)
}

export function addFixture(project, roomId, type, options = {}) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const spec = FIXTURE_LIBRARY[type]
  if (!spec) fail('Choose a fixture from the sanitary list.')
  const fixture = {
    id: makeId('fixture'),
    type,
    roomId,
    wallId: options.wallId ?? room.boundaryWalls?.[0] ?? null,
    x: Number.isFinite(Number(options.x)) ? round3(Number(options.x)) : room.centroid.x,
    z: Number.isFinite(Number(options.z)) ? round3(Number(options.z)) : room.centroid.z,
    rotation: Number(options.rotation) || 0,
    width: spec.width,
    depth: spec.depth,
    height: spec.height,
    clearance: spec.clearance,
    wetWall: spec.wetWall,
    origin: 'drawn',
    ifcType: type === 'extract' ? 'IfcFurnishingElement' : 'IfcSanitaryTerminal'
  }
  next.arch.fixtures = [...(next.arch.fixtures ?? []), fixture]
  return finishClone(next)
}

export function moveFixture(project, fixtureId, x, z) {
  const next = structuredClone(project)
  const fixture = (next.arch.fixtures ?? []).find(item => item.id === fixtureId)
  if (!fixture) fail('That fixture no longer exists.')
  fixture.x = round3(Number(x) || 0)
  fixture.z = round3(Number(z) || 0)
  return finishClone(next)
}

export function removeFixture(project, fixtureId) {
  const next = structuredClone(project)
  const fixture = (next.arch.fixtures ?? []).find(item => item.id === fixtureId)
  if (!fixture) fail('That fixture no longer exists.')
  if (fixture.origin === 'drawn') next.arch.fixtures = (next.arch.fixtures ?? []).filter(item => item.id !== fixtureId)
  else next.arch.removedFixtures = [...new Set([...(next.arch.removedFixtures ?? []), fixtureId])]
  return finishClone(next)
}

export function addFurniture(project, roomId, type, options = {}) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const spec = FURNITURE_LIBRARY[type]
  if (!spec) fail('Choose a furniture item from the catalogue.')
  const item = {
    id: makeId('furniture'),
    type,
    category: spec.category,
    roomId,
    x: Number.isFinite(Number(options.x)) ? round3(Number(options.x)) : room.centroid.x,
    z: Number.isFinite(Number(options.z)) ? round3(Number(options.z)) : room.centroid.z,
    rotation: Number(options.rotation) || 0,
    width: Number(options.width) || spec.width,
    depth: Number(options.depth) || spec.depth,
    height: Number(options.height) || spec.height,
    layer: spec.layer,
    locked: false,
    nonPrinting: false,
    origin: 'drawn',
    ifcType: 'IfcFurnishingElement'
  }
  next.arch.furniture = [...(next.arch.furniture ?? []), item]
  return finishClone(next)
}

export function moveFurniture(project, furnitureId, x, z, rotation = null) {
  const next = structuredClone(project)
  const item = (next.arch.furniture ?? []).find(candidate => candidate.id === furnitureId)
  if (!item) fail('That furniture item no longer exists.')
  if (item.origin === 'drawn') {
    item.x = round3(Number(x) || 0)
    item.z = round3(Number(z) || 0)
    if (rotation !== null) item.rotation = Number(rotation) || 0
  } else {
    next.arch.furnitureEdits = {
      ...(next.arch.furnitureEdits ?? {}),
      [furnitureId]: { ...(next.arch.furnitureEdits?.[furnitureId] ?? {}), x: round3(Number(x) || 0), z: round3(Number(z) || 0), ...(rotation !== null ? { rotation: Number(rotation) || 0 } : {}) }
    }
  }
  return finishClone(next)
}

export function updateFurniture(project, furnitureId, changes = {}) {
  const next = structuredClone(project)
  const item = (next.arch.furniture ?? []).find(candidate => candidate.id === furnitureId)
  if (!item) fail('That furniture item no longer exists.')
  const allowed = ['width', 'depth', 'height', 'rotation', 'x', 'z', 'locked', 'nonPrinting']
  const patch = {}
  for (const field of allowed) {
    if (changes[field] === undefined) continue
    const value = field === 'locked' || field === 'nonPrinting' ? Boolean(changes[field]) : Number(changes[field])
    if (Number.isNaN(value)) fail(`Furniture ${field} must be a number.`)
    if ((field === 'width' || field === 'depth' || field === 'height') && value <= 0.05) fail('Furniture dimensions must be greater than 50 mm.')
    patch[field] = value
  }
  if (item.origin === 'drawn') Object.assign(item, patch)
  else next.arch.furnitureEdits = { ...(next.arch.furnitureEdits ?? {}), [furnitureId]: { ...(next.arch.furnitureEdits?.[furnitureId] ?? {}), ...patch } }
  return finishClone(next)
}

export function removeFurniture(project, furnitureId) {
  const next = structuredClone(project)
  const item = (next.arch.furniture ?? []).find(candidate => candidate.id === furnitureId)
  if (!item) fail('That furniture item no longer exists.')
  if (item.origin === 'drawn') next.arch.furniture = (next.arch.furniture ?? []).filter(candidate => candidate.id !== furnitureId)
  else next.arch.removedFurniture = [...new Set([...(next.arch.removedFurniture ?? []), furnitureId])]
  return finishClone(next)
}

export function setFinish(project, surfaceId, materialId) {
  const next = structuredClone(project)
  const finish = (next.arch.finishes ?? []).find(item => item.id === surfaceId || item.surfaceId === surfaceId)
  if (!finish) fail('That finish surface no longer exists. Re-select a surface on the plan.')
  next.arch.finishOverrides = { ...(next.arch.finishOverrides ?? {}), [surfaceId]: materialId }
  return finishClone(next)
}

export function applyFinishToRoom(project, roomId, kind, materialId) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const targets = next.arch.finishes.filter(finish => finish.roomId === roomId && finish.kind === kind)
  if (targets.length === 0) fail(`This room has no ${kind} surfaces to finish.`)
  const overrides = { ...(next.arch.finishOverrides ?? {}) }
  for (const finish of targets) overrides[finish.id] = materialId
  next.arch.finishOverrides = overrides
  return finishClone(next)
}

export function addAnnotation(project, floorId, annotation) {
  const next = structuredClone(project)
  floorOrFail(next, floorId)
  const kind = annotation.kind === 'dimension' || annotation.kind === 'leader' ? annotation.kind : 'text'
  const item = {
    id: makeId('annotation'),
    kind,
    floorId,
    layer: annotation.layer ?? (kind === 'dimension' ? 'A-DIMS' : 'A-TEXT'),
    text: String(annotation.text ?? ''),
    points: (annotation.points ?? []).map(point => ({ x: round3(point.x), z: round3(point.z) })),
    style: annotation.style ?? 'ARCH-100',
    offset: Number(annotation.offset) || 0,
    rotation: Number(annotation.rotation) || 0,
    origin: 'drawn'
  }
  next.arch.annotations = [...(next.arch.annotations ?? []), item]
  return finishClone(next)
}

export function updateAnnotation(project, annotationId, changes = {}) {
  const next = structuredClone(project)
  const item = (next.arch.annotations ?? []).find(annotation => annotation.id === annotationId)
  if (!item) fail('That annotation no longer exists.')
  Object.assign(item, changes)
  return finishClone(next)
}

export function removeAnnotation(project, annotationId) {
  const next = structuredClone(project)
  if ((next.arch.annotations ?? []).some(item => item.id === annotationId)) {
    next.arch.annotations = (next.arch.annotations ?? []).filter(item => item.id !== annotationId)
  }
  next.arch.removedAnnotations = [...new Set([...(next.arch.removedAnnotations ?? []), annotationId])]
  return finishClone(next)
}

export function updateDraft(project, changes = {}) {
  const next = structuredClone(project)
  next.arch.draft = { ...(next.arch.draft ?? {}), ...changes }
  return finishClone(next)
}

export function setScheduleVisible(project, kind, visible) {
  const next = structuredClone(project)
  if (!(kind in (next.arch.schedules ?? {}))) fail('That schedule does not exist.')
  next.arch.schedules = { ...(next.arch.schedules ?? {}), [kind]: Boolean(visible) }
  return finishClone(next)
}

export function setRoomNumber(project, roomId, number) {
  const next = structuredClone(project)
  const room = roomOrFail(next, roomId)
  const floor = floorOrFail(next, room.floorId)
  const buildingRoom = floor.rooms.find(item => item.id === roomId)
  if (buildingRoom) buildingRoom.number = String(number ?? '').trim() || undefined
  next.arch.spaceEdits = { ...(next.arch.spaceEdits ?? {}), [roomId]: { ...(next.arch.spaceEdits?.[roomId] ?? {}), number: String(number ?? '').trim() || undefined } }
  return finishClone(next)
}
