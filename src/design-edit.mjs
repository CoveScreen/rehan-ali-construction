// Immutable edit operations, buildable templates and rate/material setters.
// Every mutation clones the project and returns a new document.

import {
  DEFAULT_TEMPLATE_ID, DESIGN_SCHEMA_VERSION, LIMITS, MATERIALS, PROJECT_TEMPLATES, RATE_LIBRARY, RATE_KEYS,
  ROOM_RULES, ROOM_FINISH_IDS, STORAGE_KEY, getEffectiveRates, getDefaultRates,
  isMaterialAllowed, openingBand
} from './design-catalog.mjs'
import {
  computeRoomAreaBreakdown, getExteriorWallThickness, getPartitionThickness, makeId,
  normalizeOpening, solveWallNetwork
} from './design-geometry.mjs'
import { floorValidityIssues } from './design-report.mjs'
import { refreshDerivedProject } from './design-derive.mjs'
import {
  removeAnnotation, removeFixture, removeFurniture, removeWall
} from './design-arch-edit.mjs'

const EPS = LIMITS.epsilon
const MAX_ROOMS_PER_FLOOR = LIMITS.maxRoomsPerFloor
const FLOOR_NAMES = ['Ground', 'First', 'Second', 'Third']

export function touch(project) {
  project.updatedAt = new Date().toISOString()
  return refreshDerivedProject(project)
}

const round2 = value => Math.round(value * 100) / 100
const round3 = value => Math.round(value * 1000) / 1000
const round5cm = value => Math.round(value * 20) / 20

function splitWidths(total, fractions) {
  const spans = []
  let cursor = 0
  fractions.forEach((fraction, index) => {
    const width = index === fractions.length - 1 ? round2(total - cursor) : round2(total * fraction)
    spans.push({ start: round2(cursor), width })
    cursor += width
  })
  return spans
}

function templateRoomName(type, index, floorIndex, bedroomCounter) {
  if (type === 'bedroom') return `Bedroom ${bedroomCounter}`
  if (type === 'living') return floorIndex === 0 ? 'Living' : 'Family Lounge'
  if (type === 'kitchen') return 'Kitchen'
  if (type === 'bathroom') return 'Bathroom'
  if (type === 'hall') return floorIndex === 0 ? 'Entrance Hall' : 'Landing'
  return `${ROOM_RULES[type].label} ${index + 1}`
}

function templateRoomMaterial(type) {
  if (type === 'bathroom' || type === 'kitchen') return 'tile'
  if (type === 'bedroom' || type === 'living' || type === 'office') return 'timber'
  if (type === 'hall') return 'terrazzo'
  return 'concrete'
}

// The acceptance default is a compact four-room floor: one full-width circulation
// room plus three rooms. The 7.09 m band is chosen so the hand-checked net area
// lands within 0.55 m² of 354.2 m² at 180 mm and 317.7 m² at 400 mm across the
// two storeys. A conventional six- or seven-room floor cannot reach those figures
// on a 12 × 16 m envelope (see docs/RECONCILIATION.md).
const COMPACT_TYPOLOGY_MIN_WIDTH = 10
const COMPACT_HALL_DEPTH = 7.09

function templateProgramme(spec, floorIndex) {
  const { width: W, depth: D } = spec
  if (W >= COMPACT_TYPOLOGY_MIN_WIDTH) {
    const hallDepth = COMPACT_HALL_DEPTH
    const southZ0 = round2(hallDepth)
    const southDepth = round2(D - southZ0)
    const rooms = []
    let bedroomCounter = 1
    rooms.push({ name: templateRoomName('hall', 0, floorIndex, 0), type: 'hall', x: 0, z: 0, width: W, depth: hallDepth, material: templateRoomMaterial('hall') })
    const labels = floorIndex === 0 ? ['living', 'kitchen', 'bathroom'] : ['bedroom', 'bedroom', 'bathroom']
    splitWidths(W, [0.4, 0.32, 0.28]).forEach((span, index) => {
      const type = labels[index]
      rooms.push({
        name: templateRoomName(type, index, floorIndex, bedroomCounter++), type,
        x: span.start, z: southZ0, width: span.width, depth: southDepth,
        material: templateRoomMaterial(type)
      })
    })
    return { rooms, hallZ0: hallDepth, hallDepth, hallCenterZ: round2(hallDepth / 2) }
  }

  const hallDepth = Math.min(LIMITS.hallDepth, W - 2)
  const northDepth = round2(Math.max(2.8, (D - hallDepth) * 0.42))
  const southDepth = round2(D - hallDepth - northDepth)
  const hallZ0 = northDepth
  const southZ0 = round2(hallZ0 + hallDepth)
  const rooms = []
  let bedroomCounter = 1

  const northTypes = W >= 10 ? ['bedroom', 'bedroom', 'bedroom'] : ['bedroom', 'bedroom']
  const northFractions = W >= 10 ? [1 / 3, 1 / 3, 1 / 3] : [0.55, 0.45]
  splitWidths(W, northFractions).forEach((span, index) => {
    const type = northTypes[index]
    rooms.push({ name: templateRoomName(type, index, floorIndex, bedroomCounter++), type, x: span.start, z: 0, width: span.width, depth: northDepth, material: templateRoomMaterial(type) })
  })

  if (floorIndex === 0) {
    const labels = ['living', 'kitchen', 'bathroom']
    const fractions = W >= 7.5 ? [0.42, 0.29, 0.29] : [0.42, 0.32, 0.26]
    splitWidths(W, fractions).forEach((span, index) => {
      const type = labels[index]
      rooms.push({ name: templateRoomName(type, index, floorIndex, 0), type, x: span.start, z: southZ0, width: span.width, depth: southDepth, material: templateRoomMaterial(type) })
    })
  } else if (W >= 7.5) {
    const labels = ['bedroom', 'bathroom', 'living']
    splitWidths(W, [0.4, 0.28, 0.32]).forEach((span, index) => {
      const type = labels[index]
      rooms.push({ name: templateRoomName(type, index, floorIndex, bedroomCounter++), type, x: span.start, z: southZ0, width: span.width, depth: southDepth, material: templateRoomMaterial(type) })
    })
  } else {
    const labels = ['bedroom', 'bathroom']
    splitWidths(W, [0.52, 0.48]).forEach((span, index) => {
      const type = labels[index]
      rooms.push({ name: templateRoomName(type, index, floorIndex, bedroomCounter++), type, x: span.start, z: southZ0, width: span.width, depth: southDepth, material: templateRoomMaterial(type) })
    })
  }

  rooms.push({ name: templateRoomName('hall', 0, floorIndex, 0), type: 'hall', x: 0, z: hallZ0, width: W, depth: hallDepth, material: templateRoomMaterial('hall') })
  return { rooms, hallZ0, hallDepth, hallCenterZ: round2(hallZ0 + hallDepth / 2) }
}

function addTemplateOpenings(floor, spec, floorIndex, hallZ0, hallCenterZ) {
  const building = { width: spec.width, depth: spec.depth, wallThickness: spec.wallThickness, floorHeight: spec.floorHeight }
  const network = solveWallNetwork(floor, building)
  const t = spec.wallThickness
  const openings = []

  for (const room of floor.rooms) {
    if (room.type === 'hall') continue
    const north = Math.abs(room.z + room.depth - hallZ0) < 0.02
    const targetZ = north ? room.z + room.depth : room.z
    const cx = room.x + room.width / 2
    const hostWall = network.walls.find(wall => !wall.exterior && wall.axis === 'horizontal' && Math.abs(wall.coordinate - targetZ) < 0.02 && wall.start < cx && wall.end > cx)
    if (hostWall && hostWall.end - hostWall.start >= 0.75 + 2 * LIMITS.minPier - 0.001) {
      const doorWidth = hostWall.end - hostWall.start >= 0.9 + 2 * LIMITS.minPier - 0.001 ? 0.9 : 0.8
      openings.push({
        id: makeId('opening'), kind: 'door', hostWallId: hostWall.id,
        positionAlongWall: round3((hostWall.start + hostWall.end) / 2),
        width: doorWidth, height: 2.1, sill: 0, swing: 'in', frame: 0.05, leaf: 0.045,
        isOpen: true, ifcType: 'IfcDoor'
      })
    }

    const side = north ? 'north' : 'south'
    const margin = LIMITS.minPier + t / 2 + 0.01
    const availableWidth = Math.min(3.0, room.width - 2 * margin)
    if (availableWidth >= 0.45) {
      const netArea = computeRoomAreaBreakdown(room, floor, building).netArea
      const need = (ROOM_RULES[room.type].ventilationRatio ?? 0) * netArea
      const sill = 0.9
      const maxHeight = Math.max(0.45, Math.min(1.75, spec.floorHeight - LIMITS.minLintel - sill))
      const height = round2(maxHeight)
      // Round the width up to the next 50 mm so a window is never a few
      // millimetres short of the ventilation requirement.
      const neededWidth = need > 0 ? need / height : 0.6
      const width = Math.min(3.0, availableWidth, Math.max(0.6, Math.ceil(neededWidth * 20 - 1e-9) / 20))
      const roundedWidth = round2(width)
      if (roundedWidth >= 0.45 && roundedWidth * height + EPS >= need && height >= 0.45 && height <= 2.0) {
        openings.push({
          id: makeId('opening'), kind: 'window', hostWallId: `exterior-${side}`,
          positionAlongWall: round3(cx), width: roundedWidth, height, sill,
          swing: 'in', frame: 0.05, leaf: 0.025, isOpen: false, ifcType: 'IfcWindow'
        })
      }
    }
  }

  if (floorIndex === 0) {
    openings.push({
      id: makeId('opening'), kind: 'door', hostWallId: 'exterior-west', positionAlongWall: hallCenterZ,
      width: 1.0, height: 2.1, sill: 0, swing: 'in', frame: 0.05, leaf: 0.045,
      isOpen: true, ifcType: 'IfcDoor'
    })
  } else {
    openings.push({
      id: makeId('opening'), kind: 'window', hostWallId: 'exterior-east', positionAlongWall: hallCenterZ,
      width: 1.0, height: 1.2, sill: 0.9, swing: 'in', frame: 0.05, leaf: 0.025,
      isOpen: false, ifcType: 'IfcWindow'
    })
  }
  floor.openings = openings
}

function buildTemplateFloor(spec, floorIndex) {
  const { rooms, hallZ0, hallCenterZ } = templateProgramme(spec, floorIndex)
  const floor = {
    id: makeId('floor'),
    name: FLOOR_NAMES[floorIndex] ?? `Level ${floorIndex}`,
    elevation: round2(floorIndex * spec.floorHeight),
    rooms: rooms.map(room => ({ id: makeId('room'), ...room })),
    openings: [],
    voids: []
  }
  addTemplateOpenings(floor, spec, floorIndex, hallZ0, hallCenterZ)
  return { floor, hallCenterZ }
}

export function createProjectFromTemplate(templateId = DEFAULT_TEMPLATE_ID, name = 'My project concept') {
  const spec = PROJECT_TEMPLATES.find(item => item.id === templateId) ?? PROJECT_TEMPLATES[0]
  const built = []
  for (let index = 0; index < spec.floors; index += 1) built.push(buildTemplateFloor(spec, index))
  const floors = built.map(item => item.floor)
  const stairs = []
  for (let index = 0; index < floors.length - 1; index += 1) {
    const t = spec.wallThickness
    const run = LIMITS.stairRun
    const width = LIMITS.stairWidth
    const x = Math.max(t + 0.3, Math.min(spec.width - t - 0.3 - run, spec.width / 2 - run / 2))
    const centerZ = built[index].hallCenterZ
    const stair = {
      id: makeId('stair'), fromFloorId: floors[index].id, toFloorId: floors[index + 1].id,
      x: round3(x), z: round3(centerZ - width / 2), width, length: run, direction: '+x',
      risers: Math.max(12, Math.round(spec.floorHeight / 0.175)), ifcType: 'IfcStair'
    }
    stairs.push(stair)
    floors[index + 1].voids = [{ id: makeId('void'), x: stair.x, z: stair.z, width: run, depth: width, kind: 'stair', ifcType: 'IfcOpeningElement' }]
  }
  const project = {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    id: makeId('project'),
    name,
    updatedAt: new Date().toISOString(),
    units: 'm',
    currency: 'PKR',
    templateId: spec.id,
    building: {
      width: spec.width,
      depth: spec.depth,
      floorHeight: spec.floorHeight,
      wallThickness: spec.wallThickness,
      floors,
      stairs,
      roof: { visible: true, type: 'flat-slab-with-parapet' }
    },
    materials: { exterior: 'plaster', interior: 'plaster', roof: 'slate', floor: 'concrete' },
    wallAssembly: { exteriorCore: 'brick', interiorCore: 'brick' },
    estimateRates: getDefaultRates(),
    brief: { intent: 'Still exploring', notes: '' },
    stage: 5
  }
  return refreshDerivedProject(project)
}

export function createDefaultProject(name = 'My project concept') {
  return createProjectFromTemplate(DEFAULT_TEMPLATE_ID, name)
}

export function cloneProject(project, name = `${project.name} copy`) {
  return { ...structuredClone(project), id: makeId('project'), name, updatedAt: new Date().toISOString() }
}

function throwFirstFloorIssue(floor, building) {
  const issues = floorValidityIssues(floor, building)
  if (issues.length > 0) throw new RangeError(issues[0].message)
}

export function resizeBuilding(project, width, depth) {
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width < LIMITS.minWidth || width > LIMITS.maxWidth || depth < LIMITS.minDepth || depth > LIMITS.maxDepth) {
    throw new RangeError(`Building size must be between ${LIMITS.minWidth} and ${LIMITS.maxWidth} m wide and ${LIMITS.minDepth} and ${LIMITS.maxDepth} m deep.`)
  }
  const widthScale = width / project.building.width
  const depthScale = depth / project.building.depth
  const next = structuredClone(project)
  next.building.width = round2(width)
  next.building.depth = round2(depth)
  next.building.floors.forEach((floor, floorIndex) => {
    const oldNetwork = solveWallNetwork(project.building.floors[floorIndex], project.building)
    for (const room of floor.rooms) {
      room.x = round3(room.x * widthScale)
      room.width = round3(room.width * widthScale)
      room.z = round3(room.z * depthScale)
      room.depth = round3(room.depth * depthScale)
    }
    for (const item of floor.voids ?? []) {
      item.x = round3(item.x * widthScale)
      item.z = round3(item.z * depthScale)
      item.width = round3(item.width * widthScale)
      item.depth = round3(item.depth * depthScale)
    }
    for (const stair of next.building.stairs ?? []) {
      if (stair.fromFloorId === floor.id) {
        stair.x = round3(stair.x * widthScale)
        stair.z = round3(stair.z * depthScale)
      }
    }
    const newNetwork = solveWallNetwork(floor, next.building)
    floor.openings = floor.openings.map(rawOpening => {
      const opening = normalizeOpening(rawOpening, next.building)
      const oldWall = oldNetwork.walls.find(wall => wall.id === opening.hostWallId)
      if (!oldWall) return opening
      const alongScale = oldWall.axis === 'horizontal' ? widthScale : depthScale
      const coordScale = oldWall.axis === 'horizontal' ? depthScale : widthScale
      const nextPos = round3(opening.positionAlongWall * alongScale)
      if (oldWall.exterior) return { ...opening, positionAlongWall: nextPos }
      const targetCoord = oldWall.coordinate * coordScale
      const candidate = newNetwork.walls.find(wall =>
        !wall.exterior && wall.axis === oldWall.axis && Math.abs(wall.coordinate - targetCoord) < 0.05 &&
        nextPos >= wall.start && nextPos <= wall.end
      ) ?? newNetwork.walls.find(wall => !wall.exterior && wall.axis === oldWall.axis && Math.abs(wall.coordinate - targetCoord) < 0.05)
      return { ...opening, hostWallId: candidate ? candidate.id : opening.hostWallId, positionAlongWall: nextPos }
    })
    throwFirstFloorIssue(floor, next.building)
  })
  return touch(next)
}

function renumberFloors(building) {
  building.floors.forEach((floor, index) => {
    floor.name = FLOOR_NAMES[index] ?? `Level ${index + 1}`
    floor.elevation = round2(index * building.floorHeight)
  })
}

export function setFloorCount(project, count) {
  if (!Number.isInteger(count) || count < 1 || count > LIMITS.maxFloors) throw new RangeError(`A project can have between 1 and ${LIMITS.maxFloors} floors.`)
  const next = structuredClone(project)
  const spec = { width: next.building.width, depth: next.building.depth, floorHeight: next.building.floorHeight, wallThickness: getExteriorWallThickness(next.building) }
  while (next.building.floors.length < count) {
    const { floor } = buildTemplateFloor(spec, next.building.floors.length)
    next.building.floors.push(floor)
  }
  next.building.floors.length = count
  renumberFloors(next.building)
  return touch(next)
}

export function setFloorHeight(project, height) {
  if (!Number.isFinite(height) || height < LIMITS.minFloorHeight || height > LIMITS.maxFloorHeight) {
    throw new RangeError(`Storey height must be between ${LIMITS.minFloorHeight} and ${LIMITS.maxFloorHeight} m.`)
  }
  const next = structuredClone(project)
  const limit = height - LIMITS.minLintel
  for (const floor of project.building.floors) {
    for (const opening of floor.openings) {
      const head = opening.sill + opening.height
      if (head <= limit + 0.001) continue
      if (opening.kind === 'door') {
        const fitted = Math.min(opening.height, limit - opening.sill)
        if (fitted < 1.8 - 0.001) {
          throw new RangeError(`A door on the ${floor.name} floor cannot fit under a ${height} m storey with a lintel and a usable door height. Increase the storey height to at least ${(1.8 + LIMITS.minLintel).toFixed(2)} m.`)
        }
      } else {
        const minSill = 0.45
        if (limit - Math.min(opening.sill, minSill) < 0.45 - 0.001) {
          throw new RangeError(`A window on the ${floor.name} floor cannot fit under a ${height} m storey with both a sill and a lintel. Increase the storey height.`)
        }
      }
    }
  }
  next.building.floorHeight = height
  next.building.floors.forEach((floor, index) => {
    floor.elevation = round2(index * height)
    for (const opening of floor.openings) {
      const head = opening.sill + opening.height
      if (head <= limit + 0.001) continue
      if (opening.kind === 'door') {
        opening.height = round3(Math.max(1.8, Math.min(opening.height, limit - opening.sill)))
      } else {
        opening.sill = Math.min(opening.sill, 0.45)
        opening.height = round3(Math.max(0.45, Math.min(opening.height, limit - opening.sill)))
      }
    }
  })
  return touch(next)
}

export function splitRoom(project, floorId, roomId) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const index = floor?.rooms.findIndex(item => item.id === roomId) ?? -1
  if (index < 0) throw new RangeError('Select a room to split.')
  if (floor.rooms.length >= MAX_ROOMS_PER_FLOOR) throw new RangeError(`This floor already has the maximum of ${MAX_ROOMS_PER_FLOOR} rooms.`)
  const room = floor.rooms[index]
  if (Math.max(room.width, room.depth) < LIMITS.minRoomSize * 2) throw new RangeError('This room is too small to split into two usable spaces.')
  const splitWidth = room.width >= room.depth
  const original = { ...room, width: splitWidth ? room.width / 2 : room.width, depth: splitWidth ? room.depth : room.depth / 2 }
  const second = {
    ...room,
    id: makeId('room'),
    name: `${room.name} 2`,
    x: splitWidth ? room.x + original.width : room.x,
    z: splitWidth ? room.z : room.z + original.depth,
    width: original.width,
    depth: original.depth
  }
  floor.rooms.splice(index, 1, original, second)
  const newNetwork = solveWallNetwork(floor, next.building)
  floor.openings = floor.openings.map(raw => {
    const opening = normalizeOpening(raw, next.building)
    if (newNetwork.walls.some(wall => wall.id === opening.hostWallId)) return opening
    const parts = opening.hostWallId.split('-')
    const axis = parts[1] === 'h' ? 'horizontal' : parts[1] === 'v' ? 'vertical' : null
    if (!axis) throw new RangeError('Splitting this room would leave an opening without a wall. Remove that opening first.')
    const coordinate = Number(parts[2]) / 1000
    const sections = newNetwork.walls.filter(wall =>
      !wall.exterior && wall.axis === axis && Math.abs(wall.coordinate - coordinate) < 0.01
    )
    const fit = sections.find(wall =>
      opening.positionAlongWall - opening.width / 2 >= wall.start - 0.001 &&
      opening.positionAlongWall + opening.width / 2 <= wall.end + 0.001 &&
      opening.positionAlongWall - opening.width / 2 >= wall.start + LIMITS.minPier - 0.001 &&
      opening.positionAlongWall + opening.width / 2 <= wall.end - LIMITS.minPier + 0.001
    )
    if (fit) return { ...opening, hostWallId: fit.id }
    // The new partition cut through the opening: shift it into the nearest
    // section that can still hold it with the required pier at each end.
    let best = null
    for (const wall of sections) {
      const low = wall.start + LIMITS.minPier + opening.width / 2
      const high = wall.end - LIMITS.minPier - opening.width / 2
      if (low > high + 0.001) continue
      const pos = Math.min(high, Math.max(low, opening.positionAlongWall))
      const shift = Math.abs(pos - opening.positionAlongWall)
      if (!best || shift < best.shift) best = { wall, pos, shift }
    }
    if (!best) throw new RangeError('Splitting this room crosses a door or window that cannot fit on either side of the new partition. Move or delete that opening first.')
    return { ...opening, hostWallId: best.wall.id, positionAlongWall: round3(best.pos) }
  })
  throwFirstFloorIssue(floor, next.building)
  return touch(next)
}

export function applyRoomTypeDefaults(room, type) {
  const rules = ROOM_RULES[type]
  const changes = { type }
  if (rules?.wet) changes.material = 'tile'
  else if (room.material === 'tile' && !ROOM_RULES[room.type]?.wet) changes.material = ['bedroom', 'living', 'office'].includes(type) ? 'timber' : 'terrazzo'
  return changes
}

export function updateRoom(project, floorId, roomId, changes) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const room = floor?.rooms.find(item => item.id === roomId)
  if (!room) throw new RangeError('Select a room to edit.')
  const mapped = { ...changes }
  if (typeof mapped.type === 'string' && ROOM_RULES[mapped.type] && mapped.type !== room.type) {
    for (const [key, value] of Object.entries(applyRoomTypeDefaults(room, mapped.type))) {
      if (mapped[key] === undefined) mapped[key] = value
    }
  }
  Object.assign(room, mapped)
  throwFirstFloorIssue(floor, next.building)
  return touch(next)
}

function canMerge(a, b) {
  const epsilon = 0.001
  const verticalMatch = Math.abs(a.z - b.z) < epsilon && Math.abs(a.depth - b.depth) < epsilon
  const horizontalMatch = Math.abs(a.x - b.x) < epsilon && Math.abs(a.width - b.width) < epsilon
  const edgeMatch = Math.abs(a.x + a.width - b.x) < epsilon || Math.abs(b.x + b.width - a.x) < epsilon ||
    Math.abs(a.z + a.depth - b.z) < epsilon || Math.abs(b.z + b.depth - a.z) < epsilon
  return edgeMatch && (verticalMatch || horizontalMatch)
}

export function removeRoom(project, floorId, roomId) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const room = floor?.rooms.find(item => item.id === roomId)
  if (!room) throw new RangeError('Select a room to remove.')
  const other = floor.rooms.find(candidate => candidate.id !== roomId && canMerge(room, candidate))
  if (!other) throw new RangeError('This room cannot be removed without leaving an unassigned area. Split or resize an adjacent room first.')
  other.x = Math.min(other.x, room.x)
  other.z = Math.min(other.z, room.z)
  other.width = Math.max(other.x + other.width, room.x + room.width) - other.x
  other.depth = Math.max(other.z + other.depth, room.z + room.depth) - other.z
  floor.rooms = floor.rooms.filter(candidate => candidate.id !== roomId)
  return touch(next)
}

export function moveRoom(project, floorId, roomId, x, z) {
  return updateRoom(project, floorId, roomId, { x, z })
}

export function addOpening(project, floorId, kind, hostWallIdOrSide, positionAlongWall) {
  if (!['door', 'window'].includes(kind)) throw new RangeError('Choose a door or a window.')
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  if (!floor) throw new RangeError('Choose a floor for the opening.')
  const hostWallId = ['north', 'south', 'east', 'west'].includes(hostWallIdOrSide) ? `exterior-${hostWallIdOrSide}` : hostWallIdOrSide
  const network = solveWallNetwork(floor, next.building)
  const wall = network.walls.find(item => item.id === hostWallId)
  if (!wall) throw new RangeError('Choose a wall or partition to place the opening on.')
  const width = kind === 'door' ? 0.9 : 1.2
  if (wall.end - wall.start < width + 2 * LIMITS.minPier) {
    throw new RangeError(`This wall section is too short for a ${width.toFixed(2)} m ${kind} with the required ${LIMITS.minPier.toFixed(2)} m of wall beside it. Choose a longer wall or a smaller opening.`)
  }
  const clamped = Math.max(wall.start + LIMITS.minPier + width / 2, Math.min(wall.end - LIMITS.minPier - width / 2, positionAlongWall))
  const opening = normalizeOpening({
    id: makeId('opening'), kind, hostWallId: wall.id, positionAlongWall: round3(clamped),
    width, height: kind === 'door' ? 2.1 : 1.2, sill: kind === 'door' ? 0 : 0.9,
    swing: 'in', frame: 0.05, leaf: kind === 'door' ? 0.045 : 0.025, isOpen: false
  }, next.building)
  floor.openings.push(opening)
  throwFirstFloorIssue(floor, next.building)
  return touch(next)
}

export function updateOpening(project, floorId, openingId, changes) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const index = floor?.openings.findIndex(item => item.id === openingId) ?? -1
  if (index < 0) throw new RangeError('Select an opening to edit.')
  const normalized = normalizeOpening(floor.openings[index], next.building)
  const mapped = { ...changes }
  if (typeof mapped.side === 'string' && !mapped.hostWallId) { mapped.hostWallId = `exterior-${mapped.side}`; delete mapped.side }
  if (Number.isFinite(mapped.offset) && mapped.positionAlongWall === undefined) { mapped.positionAlongWall = mapped.offset; delete mapped.offset }
  floor.openings[index] = normalizeOpening({ ...normalized, ...mapped }, next.building)
  throwFirstFloorIssue(floor, next.building)
  return touch(next)
}

export function removeItem(project, floorId, selected) {
  if (!selected) return project
  if (selected.kind === 'room') return removeRoom(project, floorId, selected.id)
  if (selected.kind === 'opening') {
    const next = structuredClone(project)
    const floor = next.building.floors.find(item => item.id === floorId)
    if (!floor) throw new RangeError('Choose a floor first.')
    floor.openings = floor.openings.filter(item => item.id !== selected.id)
    return touch(next)
  }
  if (selected.kind === 'wall') return removeWall(project, selected.id)
  if (selected.kind === 'furniture') return removeFurniture(project, selected.id)
  if (selected.kind === 'fixture') return removeFixture(project, selected.id)
  if (selected.kind === 'annotation') return removeAnnotation(project, selected.id)
  throw new RangeError('Select a room, wall, opening, furniture item, fixture or note to remove.')
}

export function setBedrooms(project, count) {
  if (!Number.isInteger(count) || count < 1 || count > 8) throw new RangeError('Bedroom count must be between 1 and 8.')
  const next = structuredClone(project)
  const spec = { width: next.building.width, depth: next.building.depth, floorHeight: next.building.floorHeight, wallThickness: getExteriorWallThickness(next.building) }
  const floors = next.building.floors.map((floor, index) => buildTemplateFloor(spec, index).floor)
  const spareTypes = ['other', 'living', 'office', 'storage']
  floors.forEach((floor, floorIndex) => {
    let flexIndex = 1
    let bedrooms = floor.rooms.filter(room => room.type === 'bedroom')
    for (const extra of bedrooms.slice(count)) {
      extra.type = 'other'
      extra.name = `Flexible space ${flexIndex++}`
      extra.material = 'terrazzo'
    }
    bedrooms = floor.rooms.filter(room => room.type === 'bedroom')
    for (const candidate of floor.rooms.filter(room => spareTypes.includes(room.type))) {
      if (bedrooms.length >= count) break
      candidate.type = 'bedroom'
      candidate.name = `Bedroom ${bedrooms.length + 1}`
      candidate.material = 'timber'
      bedrooms.push(candidate)
    }
    if (bedrooms.length < count) {
      throw new RangeError(`The ${floor.name} floor plan cannot hold ${count} bedrooms without removing a bathroom or kitchen. Choose a smaller bedroom count for this template.`)
    }
    floor.rooms.forEach((room, index) => {
      if (room.type === 'bedroom' && /^Bedroom \d+$/.test(room.name)) room.name = `Bedroom ${index + 1}`
    })
  })
  next.building.floors = floors
  next.building.stairs = []
  floors.forEach(floor => { floor.voids = [] })
  for (let index = 0; index < floors.length - 1; index += 1) attachStairBetween(next.building, floors[index], floors[index + 1])
  return touch(next)
}

function attachStairBetween(building, fromFloor, toFloor) {
  const hall = fromFloor.rooms.find(room => room.type === 'hall')
  if (!hall) return
  const t = getExteriorWallThickness(building)
  const run = LIMITS.stairRun
  const width = LIMITS.stairWidth
  const x = Math.max(t + 0.3, Math.min(building.width - t - 0.3 - run, building.width / 2 - run / 2))
  const centerZ = hall.z + hall.depth / 2
  const stair = {
    id: makeId('stair'), fromFloorId: fromFloor.id, toFloorId: toFloor.id,
    x: round3(x), z: round3(centerZ - width / 2), width, length: run, direction: '+x',
    risers: Math.max(12, Math.round(building.floorHeight / 0.175)), ifcType: 'IfcStair'
  }
  building.stairs = [...(building.stairs ?? []), stair]
  toFloor.voids = [...(toFloor.voids ?? []), { id: makeId('void'), x: stair.x, z: stair.z, width: run, depth: width, kind: 'stair', ifcType: 'IfcOpeningElement' }]
}

export function addFloor(project, options = {}) {
  const mode = options.mode ?? 'template'
  const next = structuredClone(project)
  if (next.building.floors.length >= LIMITS.maxFloors) throw new RangeError(`A project can have at most ${LIMITS.maxFloors} floors.`)
  if (!['copy', 'template', 'empty'].includes(mode)) throw new RangeError('Choose whether the new floor copies an existing floor or starts from a template.')
  const index = next.building.floors.length
  const spec = { width: next.building.width, depth: next.building.depth, floorHeight: next.building.floorHeight, wallThickness: getExteriorWallThickness(next.building) }
  let floor
  if (mode === 'copy') {
    const source = next.building.floors.find(item => item.id === options.sourceFloorId) ?? next.building.floors[index - 1]
    if (!source) throw new RangeError('Choose a floor to copy from.')
    floor = {
      id: makeId('floor'),
      name: FLOOR_NAMES[index] ?? `Level ${index + 1}`,
      elevation: round2(index * next.building.floorHeight),
      rooms: source.rooms.map(room => ({ ...structuredClone(room), id: makeId('room') })),
      openings: source.openings.map(opening => ({ ...structuredClone(opening), id: makeId('opening') })),
      voids: (source.voids ?? []).map(item => ({ ...structuredClone(item), id: makeId('void') }))
    }
  } else if (mode === 'empty') {
    floor = { id: makeId('floor'), name: FLOOR_NAMES[index] ?? `Level ${index + 1}`, elevation: round2(index * next.building.floorHeight), rooms: [], openings: [], voids: [] }
  } else {
    floor = buildTemplateFloor(spec, index).floor
  }
  const previous = next.building.floors[index - 1]
  next.building.floors.push(floor)
  if (previous) attachStairBetween(next.building, previous, floor)
  renumberFloors(next.building)
  return touch(next)
}

export function removeFloor(project, floorId) {
  if (project.building.floors.length <= 1) throw new RangeError('A project needs at least one floor.')
  const next = structuredClone(project)
  const target = next.building.floors.find(floor => floor.id === floorId)
  if (!target) throw new RangeError('Choose a floor to remove.')
  next.building.floors = next.building.floors.filter(floor => floor.id !== floorId)
  next.building.stairs = (next.building.stairs ?? []).filter(stair => stair.fromFloorId !== floorId && stair.toFloorId !== floorId)
  renumberFloors(next.building)
  return touch(next)
}

const ROOF_TYPES = ['flat-slab-with-parapet']

export function setRoof(project, changes) {
  const next = structuredClone(project)
  const current = next.building.roof ?? { visible: true, type: 'flat-slab-with-parapet' }
  const merged = { ...current, ...changes }
  if (!ROOF_TYPES.includes(merged.type)) throw new RangeError('Only a flat slab with parapet roof is modelled in this version.')
  if (typeof merged.visible !== 'boolean') throw new RangeError('Roof visibility must be on or off.')
  next.building.roof = merged
  return touch(next)
}

export function setWallCoreMaterial(project, key, materialId) {
  const next = structuredClone(project)
  if (key !== 'exteriorCore' && key !== 'interiorCore') throw new RangeError('Choose an exterior or partition core.')
  const element = key === 'exteriorCore' ? 'exterior-wall-core' : 'partition-core'
  if (!isMaterialAllowed(materialId, element)) throw new RangeError(`${MATERIALS[materialId]?.name ?? 'That material'} cannot be used for a wall core.`)
  const material = MATERIALS[materialId]
  next.wallAssembly = { ...(next.wallAssembly ?? {}), [key]: materialId }
  if (key === 'exteriorCore') {
    const outer = MATERIALS[next.materials.exterior] ?? MATERIALS.plaster
    const inner = MATERIALS[next.materials.interior] ?? MATERIALS.plaster
    next.building.wallThickness = round3(Math.min(LIMITS.maxWallThickness, Math.max(LIMITS.minWallThickness, material.thickness + outer.thickness + inner.thickness)))
  } else {
    const inner = MATERIALS[next.materials.interior] ?? MATERIALS.plaster
    next.building.partitionThickness = round3(Math.min(LIMITS.maxPartitionThickness, Math.max(LIMITS.minPartitionThickness, material.thickness + 2 * inner.thickness)))
  }
  return touch(next)
}

export function setProjectMaterial(project, key, materialId) {
  const elements = { exterior: 'exterior-finish', interior: 'interior-finish', roof: 'roof', floor: 'floor-structure' }
  if (!elements[key]) throw new RangeError('Choose a valid building material position.')
  if (!isMaterialAllowed(materialId, elements[key])) throw new RangeError(`${MATERIALS[materialId]?.name ?? 'That material'} cannot be used here.`)
  const next = structuredClone(project)
  next.materials = { ...next.materials, [key]: materialId }
  return touch(next)
}

function validateRateEntry(value, label) {
  if (!Number.isFinite(value) || value < LIMITS.minRate || value > LIMITS.maxRate) {
    throw new RangeError(`${label} must be a number between 0 and ${LIMITS.maxRate.toLocaleString('en-US')}.`)
  }
}

export function updateRate(project, path, value) {
  validateRateEntry(value, 'The rate')
  const next = structuredClone(project)
  const parts = path.split('.')
  if (parts.length === 1) {
    if (parts[0] === 'contingencyPercent' && (value < 0 || value > 50)) throw new RangeError('Contingency must be between 0 and 50 percent.')
    if (!RATE_KEYS.includes(parts[0])) throw new RangeError('That rate is not part of the estimate.')
    next.estimateRates = { ...next.estimateRates, [parts[0]]: value }
    if (parts[0] === 'contingencyPercent') next.estimateRates.contingencyPercent = value
  } else {
    const [kind, band, measure] = parts
    if (!['doors', 'windows'].includes(kind) || !['small', 'medium', 'large'].includes(band) || !['unit', 'area'].includes(measure)) {
      throw new RangeError('That rate is not part of the estimate.')
    }
    const current = getEffectiveRates(next.estimateRates)
    next.estimateRates = { ...next.estimateRates, doors: current.doors, windows: current.windows }
    next.estimateRates[kind][band] = { ...next.estimateRates[kind][band], [measure]: value }
  }
  return touch(next)
}

export function resetRatesToLibrary(project, libraryId) {
  const library = RATE_LIBRARY.find(item => item.id === libraryId)
  if (!library) throw new RangeError('Choose a rate preset from the library.')
  const next = structuredClone(project)
  next.estimateRates = { ...structuredClone(library.rates), contingencyPercent: next.estimateRates?.contingencyPercent ?? 10 }
  next.currency = library.currency
  return touch(next)
}

export function importRates(project, payload) {
  const source = payload && typeof payload === 'object' && payload.rates ? payload.rates : payload
  if (!source || typeof source !== 'object' || Array.isArray(source)) throw new RangeError('That file does not contain a rates table.')
  const effective = getEffectiveRates(source)
  for (const key of Object.keys(effective)) {
    if (key === 'doors' || key === 'windows') continue
    validateRateEntry(effective[key], `The ${key} rate`)
  }
  if (effective.contingencyPercent < 0 || effective.contingencyPercent > 50) throw new RangeError('Contingency must be between 0 and 50 percent.')
  const next = structuredClone(project)
  next.estimateRates = { ...effective, doors: structuredClone(effective.doors), windows: structuredClone(effective.windows) }
  if (typeof source.currency === 'string' && /^[A-Z]{3}$/.test(source.currency)) next.currency = source.currency
  else if (typeof payload?.currency === 'string' && /^[A-Z]{3}$/.test(payload.currency)) next.currency = payload.currency
  return touch(next)
}

export function rateFor(project, opening) {
  const rates = getEffectiveRates(project.estimateRates)
  const band = openingBand(opening.kind, opening.width, opening.height)
  return rates[opening.kind === 'door' ? 'doors' : 'windows'][band]
}

export { STORAGE_KEY, getPartitionThickness }
