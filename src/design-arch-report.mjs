// Part 2.2 — architectural validation, schedules, quantity hooks and exporter
// adapters. The DXF writer is a real file for drafting review. The IFC and
// glTF adapters are deliberately labelled hooks: they expose the element tree,
// names and geometry the future certified exporters need, without pretending to
// be certified files.

import { LIMITS, MATERIALS, ROOM_RULES } from './design-catalog.mjs'
import {
  DIM_STYLES, DRAFT_LAYERS, DOOR_TYPES, FIXTURE_LIBRARY, FURNITURE_LIBRARY,
  ROOM_TYPE_DEFAULTS, WINDOW_TYPES, polygonArea, polygonIsWatertight, polygonPerimeter,
  wallLength
} from './design-arch.mjs'

const round3 = value => Math.round(value * 1000) / 1000
const round2 = value => Math.round(value * 100) / 100

const issue = (code, severity, elementId, message, fix) => ({ code, severity, elementId, message, fix })

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export function archIssues(project) {
  const arch = project?.arch
  const issues = []
  if (!arch) {
    return [issue('ARCH_MISSING', 'error', 'project', 'This project has no architectural model yet.', 'Open the project again so the architectural model can be rebuilt.')]
  }
  const walls = new Map(arch.walls.map(wall => [wall.id, wall]))
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  const floorHeight = project.building.floorHeight

  for (let index = 1; index < project.building.floors.length; index += 1) {
    if (project.building.floors[index].elevation <= project.building.floors[index - 1].elevation) {
      issues.push(issue('LEVEL_ORDER', 'error', project.building.floors[index].id, `Level “${project.building.floors[index].name}” is not above the level below it.`, 'Set storey heights so each floor is higher than the one below.'))
    }
  }

  for (const wall of arch.walls) {
    const length = wallLength(wall)
    if (length < 0.1) issues.push(issue('WALL_TOO_SHORT', 'error', wall.id, `Wall ${wall.id} is shorter than 100 mm.`, 'Delete the wall or lengthen it.'))
    if (wall.thickness < LIMITS.minWallThickness || wall.thickness > LIMITS.maxWallThickness) {
      issues.push(issue('WALL_THICKNESS', 'error', wall.id, `Wall ${wall.id} is ${Math.round(wall.thickness * 1000)} mm thick, outside the supported range.`, `Use a thickness between ${LIMITS.minWallThickness * 1000} and ${LIMITS.maxWallThickness * 1000} mm.`))
    }
    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const segment = Math.hypot(wall.points[index + 1].x - wall.points[index].x, wall.points[index + 1].z - wall.points[index].z)
      if (segment < 0.1) issues.push(issue('WALL_SEGMENT', 'error', wall.id, `Wall ${wall.id} has a segment shorter than 100 mm.`, 'Remove the short segment or lengthen it.'))
    }
    if (wall.leanAngle > 0 && Math.abs(wall.leanAngle) > 25) {
      issues.push(issue('WALL_LEAN', 'warning', wall.id, `Wall ${wall.id} leans more than 25°.`, 'Check the wall is intentionally slanted; structure is not designed here.'))
    }
  }

  const openingHost = new Map()
  for (const opening of arch.openings) {
    const host = walls.get(opening.hostWallId)
    if (!host) {
      issues.push(issue('OPENING_HOST', 'warning', opening.id, `${opening.mark} is attached to a wall that no longer exists.`, 'Move it to a wall or delete it; the schedule keeps its mark so another opening will not take it.'))
      continue
    }
    openingHost.set(host.id, (openingHost.get(host.id) ?? 0) + 1)
    const length = wallLength(host)
    if (opening.positionAlongWall < LIMITS.minPier + opening.width / 2 - 0.001 ||
        opening.positionAlongWall > length - LIMITS.minPier - opening.width / 2 + 0.001) {
      issues.push(issue('OPENING_PIER', 'error', opening.id, `${opening.mark} leaves less than ${Math.round(LIMITS.minPier * 1000)} mm of wall at a corner or partition.`, 'Move the opening along its wall or make it narrower.'))
    }
    if (opening.head > floorHeight - LIMITS.minLintel + 0.001) {
      issues.push(issue('OPENING_LINTEL', 'error', opening.id, `${opening.mark} leaves less than ${Math.round(LIMITS.minLintel * 1000)} mm for its lintel.`, 'Lower the head or reduce the opening height.'))
    }
    if (opening.kind === 'door') {
      if (opening.width < 0.75) issues.push(issue('DOOR_NARROW', 'error', opening.id, `${opening.mark} is only ${Math.round(opening.width * 1000)} mm wide.`, 'Use at least 750 mm clear for a door.'))
      if (opening.width > 2.4) issues.push(issue('DOOR_WIDE', 'warning', opening.id, `${opening.mark} is wider than a normal door leaf.`, 'Use a double or sliding door type.'))
      if (opening.height < 2.0) issues.push(issue('DOOR_LOW', 'warning', opening.id, `${opening.mark} is lower than 2.00 m.`, 'Check that the door type is intentional.'))
    } else {
      if (opening.sill + opening.height > floorHeight - LIMITS.minLintel + 0.001) {
        issues.push(issue('WINDOW_HEAD', 'error', opening.id, `${opening.mark} does not fit under the floor above.`, 'Lower the window or reduce its height.'))
      }
      if (opening.width > 3.0) issues.push(issue('WINDOW_WIDE', 'warning', opening.id, `${opening.mark} is wider than 3.00 m.`, 'Split it into two windows or use a curtain wall.'))
    }
  }
  const sorted = [...arch.openings].sort((a, b) => `${a.floorId}:${a.hostWallId}`.localeCompare(`${b.floorId}:${b.hostWallId}`) || a.positionAlongWall - b.positionAlongWall)
  for (let index = 1; index < sorted.length; index += 1) {
    const a = sorted[index - 1]
    const b = sorted[index]
    if (a.hostWallId !== b.hostWallId || a.floorId !== b.floorId) continue
    const gap = Math.abs(b.positionAlongWall - a.positionAlongWall)
    const needed = (a.width + b.width) / 2 + 0.15
    if (gap < needed) issues.push(issue('OPENING_OVERLAP', 'error', b.id, `${a.mark} and ${b.mark} overlap or leave less than 150 mm between them.`, 'Move one opening or reduce its width.'))
  }

  for (const room of arch.rooms) {
    const rule = ROOM_RULES[room.type] ?? ROOM_RULES.other
    if (!polygonIsWatertight(room.boundary)) {
      issues.push(issue('ROOM_OPEN', 'error', room.id, `Room “${room.name}” has a boundary that is not closed.`, 'Close the polygon or draw the room again.'))
    }
    if (room.netArea < rule.minArea - 0.001) {
      issues.push(issue('ROOM_SMALL', 'warning', room.id, `Room “${room.name}” is ${room.netArea.toFixed(2)} m²; ${rule.label.toLowerCase()} guidance starts at ${rule.minArea} m².`, 'Enlarge the room or choose a different room type.'))
    }
    const floor = floorById.get(room.floorId)
    if (!floor) issues.push(issue('ROOM_FLOOR', 'error', room.id, `Room “${room.name}” is not on an existing floor.`, 'Delete the room or move it to an existing floor.'))
    if (room.wet) {
      const fixtures = arch.fixtures.filter(fixture => fixture.roomId === room.id)
      const ruleFixtures = (ROOM_RULES[room.type]?.fixtures ?? []).filter(type => type !== 'extract')
      for (const required of ruleFixtures) {
        if (!fixtures.some(fixture => fixture.type === required)) {
          issues.push(issue('ROOM_FIXTURE', 'warning', room.id, `Wet room “${room.name}” has no ${FIXTURE_LIBRARY[required]?.name ?? required}.`, 'Add the missing fixture from the Fixtures panel.'))
        }
      }
      if (!arch.finishes.some(finish => finish.roomId === room.id && finish.kind === 'wall-face' && finish.finishId === 'tile')) {
        issues.push(issue('WET_FINISH', 'warning', room.id, `Wet room “${room.name}” has no tiled wall finish.`, 'Set a tiled wall finish on the wet wall faces.'))
      }
    }
    if (!arch.finishes.some(finish => finish.roomId === room.id && finish.kind === 'floor')) {
      issues.push(issue('ROOM_FLOOR_FINISH', 'warning', room.id, `Room “${room.name}” has no floor finish.`, 'Choose a floor finish for the room.'))
    }
    if (!arch.finishes.some(finish => finish.roomId === room.id && finish.kind === 'ceiling')) {
      issues.push(issue('ROOM_CEILING', 'warning', room.id, `Room “${room.name}” has no ceiling finish.`, 'Choose a ceiling finish for the room.'))
    }
  }

  const roomWindowArea = new Map()
  for (const opening of arch.openings) {
    if (opening.kind !== 'window') continue
    for (const room of arch.rooms) {
      const host = walls.get(opening.hostWallId)
      if (!host) continue
      if (!room.boundaryWalls.includes(host.id)) continue
      const point = wallPoint(host, opening.positionAlongWall)
      const distance = Math.hypot(point.x - room.centroid.x, point.z - room.centroid.z)
      if (distance < Math.max(Math.sqrt(room.grossArea), 1.5)) {
        roomWindowArea.set(room.id, (roomWindowArea.get(room.id) ?? 0) + opening.width * opening.height)
      }
    }
  }
  for (const room of arch.rooms) {
    const rule = ROOM_RULES[room.type] ?? ROOM_RULES.other
    if (!rule.ventilationRatio) continue
    const required = room.netArea * rule.ventilationRatio
    const provided = roomWindowArea.get(room.id) ?? 0
    if (provided + 0.01 < required) {
      issues.push(issue('ROOM_VENTILATION', 'warning', room.id, `Room “${room.name}” has ${provided.toFixed(2)} m² of window; ${required.toFixed(2)} m² is needed for 10 % ventilation.`, 'Widen or add a window on an exterior wall.'))
    }
  }

  for (const stair of arch.stairs) {
    const rule = round3(2 * stair.riserHeight + stair.going)
    if (rule < 0.6 || rule > 0.64) {
      issues.push(issue('STAIR_RULE', 'warning', stair.id, `Stair 2R+G is ${Math.round(rule * 1000)} mm; the comfort band is 600–640 mm.`, 'Adjust the going or the number of risers.'))
    }
    if (stair.riserHeight > 0.19) issues.push(issue('STAIR_RISER', 'warning', stair.id, `Stair riser is ${Math.round(stair.riserHeight * 1000)} mm.`, 'Aim for 150–180 mm risers.'))
    if (stair.headroom < 2.0) issues.push(issue('STAIR_HEADROOM', 'warning', stair.id, `Stair headroom is ${stair.headroom.toFixed(2)} m.`, 'Increase the floor-to-floor height or revise the flight.'))
    if (stair.width < 0.9) issues.push(issue('STAIR_WIDTH', 'warning', stair.id, `Stair is ${stair.width.toFixed(2)} m wide.`, 'Use at least 0.90 m for a domestic stair.'))
    if (stair.opening.boundary.length < 3) issues.push(issue('STAIR_OPENING', 'error', stair.id, 'The stair opening is missing.', 'Delete and re-add the stair so the upper floor opening is regenerated.'))
    if (stair.origin === 'drawn' && !stair.notes.some(note => /schematic only/i.test(note))) {
      issues.push(issue('STAIR_SCHEMATIC', 'warning', stair.id, 'The stair is not marked as schematic.', 'Add a note saying the stair is schematic only and not engineered.'))
    }
  }

  for (const ramp of arch.ramps) {
    if (ramp.slope > 1 / 12) issues.push(issue('RAMP_SLOPE', 'warning', ramp.id, `Ramp slope is 1:${Math.round(1 / ramp.slope)}; 1:12 is the usual accessible limit.`, 'Lengthen the ramp or reduce the rise.'))
    if (ramp.handrails && ramp.width < 1.0) issues.push(issue('RAMP_WIDTH', 'warning', ramp.id, 'A ramp with handrails should be at least 1.00 m wide.', 'Widen the ramp.'))
    if (!ramp.notes.some(note => /schematic only/i.test(note))) issues.push(issue('RAMP_SCHEMATIC', 'warning', ramp.id, 'The ramp is not marked as schematic.', 'Add the schematic-only note.'))
  }
  for (const lift of arch.lifts) {
    if (!lift.notes.some(note => /schematic/i.test(note))) issues.push(issue('LIFT_SCHEMATIC', 'warning', lift.id, 'The lift shaft is not marked as schematic.', 'Add the schematic-only note.'))
    if (lift.width < 1.1 || lift.depth < 1.4) issues.push(issue('LIFT_SIZE', 'warning', lift.id, 'Lift shaft is smaller than a typical 1.1 × 1.4 m car plus structure.', 'Check the lift supplier’s shaft dimensions.'))
  }

  const roof = arch.roofs?.[0]
  if (roof) {
    if ((roof.type === 'flat' || roof.type === 'flat-slope') && roof.parapetHeight > 0 && roof.parapetHeight < 0.45) {
      issues.push(issue('ROOF_PARAPET', 'warning', roof.id, `Parapet is ${Math.round(roof.parapetHeight * 1000)} mm high.`, 'Use at least 450 mm for a safe low parapet, or confirm the design.'))
    }
    if ((roof.type === 'flat' || roof.type === 'flat-slope') && roof.drains.length === 0) {
      issues.push(issue('ROOF_DRAIN', 'warning', roof.id, 'The flat roof has no drain marker.', 'Add at least one roof drain so ponding is considered.'))
    }
    if (roof.pitch > 45) issues.push(issue('ROOF_PITCH', 'warning', roof.id, `Roof pitch is ${roof.pitch}°.`, 'Steep roofs need specialist fixing and access; this is schematic.'))
    for (const opening of roof.openings ?? []) {
      if (opening.kind === 'skylight' && roof.type !== 'flat' && roof.pitch > 40) {
        issues.push(issue('ROOF_OPENING', 'warning', opening.id, 'A skylight on a steep roof needs a raised curb and specialist flashing.', 'Confirm the curb detail before construction.'))
      }
    }
    if (!roof.schematic) issues.push(issue('ROOF_SCHEMATIC', 'warning', roof.id, 'The roof is not marked as schematic.', 'Mark it schematic until it is engineered.'))
  } else {
    issues.push(issue('ROOF_MISSING', 'warning', 'roof', 'The building has no roof.', 'Add a roof on the Roof panel.'))
  }

  if (arch.finishes.length === 0) {
    issues.push(issue('FINISH_MISSING', 'error', 'finishes', 'No surface finishes exist.', 'Set finishes for the rooms and wall faces.'))
  }
  for (const finish of arch.finishes) {
    if (finish.area <= 0.0001 && finish.kind !== 'skirting') {
      issues.push(issue('FINISH_ZERO', 'warning', finish.id, `Finish on ${finish.kind} has zero area.`, 'Check for a removed surface or a fully glazed wall.'))
    }
  }
  return issues
}

function wallPoint(wall, position) {
  let remaining = Math.max(0, position)
  for (let index = 0; index < wall.points.length - 1; index += 1) {
    const a = wall.points[index]
    const b = wall.points[index + 1]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (remaining <= length || index === wall.points.length - 2) {
      const t = length ? Math.min(1, remaining / length) : 0
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    }
    remaining -= length
  }
  return { x: wall.points[0]?.x ?? 0, z: wall.points[0]?.z ?? 0 }
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

function doorTypeName(id) {
  return DOOR_TYPES.find(item => item.id === id)?.name ?? id ?? 'Door'
}
function windowTypeName(id) {
  return WINDOW_TYPES.find(item => item.id === id)?.name ?? id ?? 'Window'
}
function floorName(project, floorId) {
  return project.building.floors.find(floor => floor.id === floorId)?.name ?? 'Unknown floor'
}
function roomName(arch, roomId) {
  return arch.rooms.find(room => room.id === roomId)?.name ?? ''
}

export function archSchedules(project) {
  const arch = project.arch
  const doors = arch.openings.filter(opening => opening.kind === 'door').map(opening => ({
    id: opening.id,
    mark: opening.mark,
    type: doorTypeName(opening.doorType),
    width: opening.width,
    height: opening.height,
    host: opening.hostWallId,
    floor: floorName(project, opening.floorId),
    fire: opening.fireRating ?? '—',
    clear: opening.clearOpeningWidth,
    hand: opening.hand,
    ifc: opening.ifcType
  }))
  const windows = arch.openings.filter(opening => opening.kind === 'window').map(opening => ({
    id: opening.id,
    mark: opening.mark,
    type: windowTypeName(opening.windowType),
    width: opening.width,
    height: opening.height,
    sill: opening.sill,
    head: opening.head,
    ventilation: opening.ventilationArea,
    host: opening.hostWallId,
    floor: floorName(project, opening.floorId),
    glazing: opening.glazing ?? '—',
    ifc: opening.ifcType
  }))
  const rooms = arch.rooms.map(room => ({
    id: room.id,
    number: room.number,
    name: room.name,
    type: ROOM_RULES[room.type]?.label ?? room.type,
    floor: floorName(project, room.floorId),
    netArea: room.netArea,
    grossArea: room.grossArea,
    perimeter: room.perimeter,
    height: room.ceilingHeight,
    occupancy: room.occupancy,
    floorFinish: room.floorFinish,
    wallFinish: room.wallFinish,
    ceilingFinish: room.ceilingFinish,
    ifc: room.ifcType
  }))
  const walls = arch.walls.map(wall => ({
    id: wall.id,
    kind: wall.kind,
    thickness: wall.thickness,
    length: wallLength(wall),
    height: wall.height,
    assembly: arch.assemblies.find(item => item.id === wall.assemblyId)?.name ?? wall.assemblyId,
    floor: floorName(project, wall.floorId),
    openings: wall.hostOpeningIds.length,
    fire: wall.fireRating ?? '—',
    origin: wall.origin,
    ifc: wall.ifcType
  }))
  const finishes = arch.finishes.map(finish => ({
    id: finish.id,
    kind: finish.kind,
    element: finish.elementId,
    room: finish.roomId ? roomName(arch, finish.roomId) : '',
    side: finish.side ?? '',
    finish: MATERIALS[finish.materialId]?.name ?? finish.finishId,
    material: finish.materialId,
    colour: finish.colour,
    area: finish.area,
    perimeter: finish.perimeter
  }))
  const furniture = arch.furniture.map(item => ({
    id: item.id,
    type: FURNITURE_LIBRARY[item.type]?.name ?? item.type,
    category: item.category,
    room: item.roomId ? roomName(arch, item.roomId) : '',
    width: item.width,
    depth: item.depth,
    height: item.height,
    layer: item.layer,
    origin: item.origin,
    ifc: item.ifcType
  }))
  return { doors, windows, rooms, walls, finishes, furniture }
}

export function scheduleCsv(project, kind) {
  const schedules = archSchedules(project)
  const rows = schedules[kind]
  if (!rows) throw new RangeError(`No ${kind} schedule exists.`)
  const columns = Object.keys(rows[0] ?? { id: '' })
  const escape = value => {
    const text = value === null || value === undefined ? '' : String(value)
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  return [columns.join(','), ...rows.map(row => columns.map(column => escape(row[column])).join(','))].join('\r\n')
}

export function finishScheduleCsv(project) {
  return scheduleCsv(project, 'finishes')
}

// ---------------------------------------------------------------------------
// Schedule cell editing
// ---------------------------------------------------------------------------

export async function updateScheduleCell(project, kind, id, field, value, operations) {
  const ops = operations ?? await import('./design-arch-edit.mjs')
  const number = Number(value)
  if (kind === 'doors' || kind === 'windows') {
    if (field === 'width') return ops.updateHostedOpening(project, id, { width: number })
    if (field === 'height') return ops.updateHostedOpening(project, id, { height: number })
    if (field === 'sill') return ops.updateHostedOpening(project, id, { sill: number })
    if (field === 'mark') return ops.updateHostedOpening(project, id, { mark: String(value) })
    if (field === 'type') {
      return ops.updateHostedOpening(project, id, kind === 'doors' ? { doorType: String(value) } : { windowType: String(value) })
    }
    throw new RangeError('That opening cell is calculated and cannot be edited directly. Edit width, height, sill, type or mark.')
  }
  if (kind === 'rooms') {
    if (field === 'name') return ops.updateRoom(project, id, { name: value })
    if (field === 'number') return ops.setRoomNumber(project, id, value)
    if (field === 'occupancy') return ops.updateRoom(project, id, { occupancy: value })
    if (field === 'floorFinish' || field === 'wallFinish' || field === 'ceilingFinish') return ops.updateRoom(project, id, { [field]: value })
    if (field === 'type') return ops.updateRoom(project, id, { type: value })
    throw new RangeError('That room cell is calculated and cannot be edited directly. Edit the name, type, occupancy or finishes.')
  }
  if (kind === 'walls') {
    if (field === 'thickness') return ops.updateWall(project, id, { thickness: number })
    if (field === 'height') return ops.updateWall(project, id, { height: number })
    if (field === 'kind') return ops.updateWall(project, id, { kind: value })
    throw new RangeError('That wall cell is calculated and cannot be edited directly. Edit thickness, height or wall type.')
  }
  if (kind === 'finishes') {
    if (field === 'material') return ops.setFinish(project, id, value)
    throw new RangeError('Only the finish material can be changed from the schedule.')
  }
  if (kind === 'furniture') {
    if (field === 'width') return ops.updateFurniture(project, id, { width: number })
    if (field === 'depth') return ops.updateFurniture(project, id, { depth: number })
    throw new RangeError('Furniture type and position are edited on the plan.')
  }
  throw new RangeError(`The ${kind} schedule cannot be edited in place.`)
}

// ---------------------------------------------------------------------------
// Area and quantity hooks
// ---------------------------------------------------------------------------

export function archAreaSummary(architecture) {
  const floors = new Map()
  for (const room of architecture.rooms) {
    if (!floors.has(room.floorId)) floors.set(room.floorId, { floorId: room.floorId, netInternalArea: 0, grossInternalArea: 0, roomCount: 0 })
    const item = floors.get(room.floorId)
    item.netInternalArea += room.netArea
    item.grossInternalArea += room.grossArea
    item.roomCount += 1
  }
  const values = [...floors.values()].map(item => ({
    ...item,
    netInternalArea: round3(item.netInternalArea),
    grossInternalArea: round3(item.grossInternalArea)
  }))
  return {
    netInternalArea: round3(values.reduce((sum, item) => sum + item.netInternalArea, 0)),
    grossInternalArea: round3(values.reduce((sum, item) => sum + item.grossInternalArea, 0)),
    roomCount: architecture.rooms.length,
    floors: values,
    basis: 'Net internal area to finished wall faces, excluding voids and shafts.'
  }
}

export function archQuantityTakeoff(architecture) {
  const wallArea = architecture.walls.reduce((sum, wall) => {
    const openings = architecture.openings.filter(opening => opening.hostWallId === wall.id).reduce((area, opening) => area + opening.width * opening.height, 0)
    return sum + Math.max(0, wallLength(wall) * wall.height - openings)
  }, 0)
  return {
    wallLength: round3(architecture.walls.reduce((sum, wall) => sum + wallLength(wall), 0)),
    wallArea: round3(wallArea),
    wallVolume: round3(architecture.walls.reduce((sum, wall) => sum + wallLength(wall) * wall.height * wall.thickness, 0)),
    roomArea: round3(architecture.rooms.reduce((sum, room) => sum + room.netArea, 0)),
    doorCount: architecture.openings.filter(opening => opening.kind === 'door').length,
    windowCount: architecture.openings.filter(opening => opening.kind === 'window').length,
    stairCount: architecture.stairs.length,
    roofArea: round3((architecture.roofs?.[0]?.planes ?? []).reduce((sum, plane) => sum + plane.area, 0)),
    finishArea: round3(architecture.finishes.reduce((sum, finish) => sum + finish.area, 0)),
    furnitureTriangles: architecture.furniture.length * 12 + architecture.fixtures.length * 12
  }
}

// ---------------------------------------------------------------------------
// DXF export — real R12 ASCII drawing on architectural layers.
// ---------------------------------------------------------------------------

function dxfPair(code, value) {
  return `${code}\n${value}\n`
}

function dxfLine(layer, a, b) {
  return dxfPair(0, 'LINE') + dxfPair(8, layer) + dxfPair(10, a.x) + dxfPair(20, a.z) + dxfPair(30, 0) + dxfPair(11, b.x) + dxfPair(21, b.z) + dxfPair(31, 0)
}

function dxfPolyline(layer, points, closed = true) {
  let out = dxfPair(0, 'POLYLINE') + dxfPair(8, layer) + dxfPair(66, 1) + dxfPair(70, closed ? 1 : 0)
  for (const point of points) out += dxfPair(0, 'VERTEX') + dxfPair(8, layer) + dxfPair(10, point.x) + dxfPair(20, point.z) + dxfPair(30, 0)
  out += dxfPair(0, 'SEQEND') + dxfPair(8, layer)
  return out
}

function dxfText(layer, point, height, text, rotation = 0) {
  return dxfPair(0, 'TEXT') + dxfPair(8, layer) + dxfPair(10, point.x) + dxfPair(20, point.z) + dxfPair(30, 0) +
    dxfPair(40, height) + dxfPair(1, text) + dxfPair(50, rotation)
}

export function archToDxf(project) {
  const arch = project.arch
  let out = dxfPair(0, 'SECTION') + dxfPair(2, 'HEADER') +
    dxfPair(9, '$ACADVER') + dxfPair(1, 'AC1009') +
    dxfPair(9, '$INSUNITS') + dxfPair(70, 6) +
    dxfPair(0, 'ENDSEC')
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'TABLES') + dxfPair(0, 'TABLE') + dxfPair(2, 'LAYER') + dxfPair(70, DRAFT_LAYERS.length)
  for (const layer of DRAFT_LAYERS) {
    out += dxfPair(0, 'LAYER') + dxfPair(2, layer.id) + dxfPair(70, 0) + dxfPair(62, 7) + dxfPair(6, 'CONTINUOUS')
  }
  out += dxfPair(0, 'ENDTAB') + dxfPair(0, 'ENDSEC')
  out += dxfPair(0, 'SECTION') + dxfPair(2, 'ENTITIES')
  const levelFloor = new Map(project.building.floors.map(floor => [floor.id, floor]))
  for (const wall of arch.walls) {
    const layer = wall.kind === 'exterior' ? 'A-WALL-EXT' : 'A-WALL-INT'
    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const a = wall.points[index]
      const b = wall.points[index + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const nx = (-(b.z - a.z) / length) * wall.thickness / 2
      const nz = ((b.x - a.x) / length) * wall.thickness / 2
      out += dxfLine(layer, { x: a.x + nx, z: a.z + nz }, { x: b.x + nx, z: b.z + nz })
      out += dxfLine(layer, { x: a.x - nx, z: a.z - nz }, { x: b.x - nx, z: b.z - nz })
    }
  }
  for (const room of arch.rooms) {
    out += dxfPolyline('A-ROOM', room.boundary)
    for (const hole of room.holes) out += dxfPolyline('A-ROOM', hole)
    out += dxfText('A-ROOM', room.centroid, 0.18, `${room.number ?? ''} ${room.name}`.trim())
  }
  for (const opening of arch.openings) {
    const wall = arch.walls.find(item => item.id === opening.hostWallId)
    if (!wall) continue
    const layer = opening.kind === 'door' ? 'A-DOOR' : 'A-GLAZ'
    const centre = wallPoint(wall, opening.positionAlongWall)
    out += dxfText(layer, centre, 0.14, opening.mark)
  }
  for (const stair of arch.stairs) {
    out += dxfPolyline('A-STAIR', stair.opening.boundary)
    for (let index = 0; index <= stair.risers; index += 1) {
      const x = stair.opening.boundary[0].x + 0.05 + (index / stair.risers) * Math.max(0.1, stair.opening.boundary[1].x - stair.opening.boundary[0].x - 0.1)
      out += dxfLine('A-STAIR', { x, z: stair.opening.boundary[0].z + 0.05 }, { x, z: stair.opening.boundary[3].z - 0.05 })
    }
  }
  for (const fixture of arch.fixtures) {
    const halfW = fixture.width / 2
    const halfD = fixture.depth / 2
    out += dxfPolyline('A-FIXT', [
      { x: fixture.x - halfW, z: fixture.z - halfD }, { x: fixture.x + halfW, z: fixture.z - halfD },
      { x: fixture.x + halfW, z: fixture.z + halfD }, { x: fixture.x - halfW, z: fixture.z + halfD }
    ])
  }
  for (const item of arch.furniture) {
    const halfW = item.width / 2
    const halfD = item.depth / 2
    out += dxfPolyline(item.layer ?? 'A-FURN', [
      { x: item.x - halfW, z: item.z - halfD }, { x: item.x + halfW, z: item.z - halfD },
      { x: item.x + halfW, z: item.z + halfD }, { x: item.x - halfW, z: item.z + halfD }
    ])
  }
  for (const [floorId, floor] of levelFloor) {
    out += dxfLine('A-DIMS', { x: 0, z: -0.8 }, { x: floor.width ?? project.building.width, z: -0.8 })
    out += dxfText('A-DIMS', { x: project.building.width / 2, z: -1.1 }, 0.18, `${floor.name}: ${project.building.width.toFixed(2)} m`)
    void floorId
  }
  for (const annotation of arch.annotations ?? []) {
    if (annotation.kind === 'text' && annotation.points[0]) out += dxfText('A-TEXT', annotation.points[0], 0.18, annotation.text)
    if (annotation.kind === 'dimension' && annotation.points.length >= 2) {
      out += dxfLine('A-DIMS', annotation.points[0], annotation.points[1])
      const mid = { x: (annotation.points[0].x + annotation.points[1].x) / 2, z: (annotation.points[0].z + annotation.points[1].z) / 2 }
      const length = Math.hypot(annotation.points[1].x - annotation.points[0].x, annotation.points[1].z - annotation.points[0].z)
      out += dxfText('A-DIMS', mid, DIM_STYLES[annotation.style ?? 'ARCH-100']?.textHeight ?? 0.18, `${Math.round(length * 100) / 100} m`)
    }
  }
  out += dxfPair(0, 'ENDSEC') + dxfPair(0, 'EOF')
  return out
}

// ---------------------------------------------------------------------------
// IFC / glTF hooks. These are intentionally not certified exporters.
// ---------------------------------------------------------------------------

function globalId(seed) {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  const base = Math.abs(hash).toString(36).toUpperCase().padStart(8, '0')
  return `${base}${base}${base}${base}`.slice(0, 22)
}

function stepText(value) {
  return `'${String(value ?? '').replace(/'/g, "''")}'`
}

export function archToIfcHook(project) {
  const arch = project.arch
  const lines = []
  let id = 0
  const entity = (type, args) => {
    id += 1
    lines.push(`#${id}= ${type}(${args});`)
    return id
  }
  const projectId = entity('IFCPROJECT', `${stepText(globalId(project.id))},$,'${stepText(project.name)}',$,$,$,$,$,$`)
  const siteId = entity('IFCSITE', `${stepText(globalId(`${project.id}-site`))},$,'Site (not modelled in 2.2)',$,$,$,$,$,$,.ELEMENT.,$,$,$,$,$`)
  const buildingId = entity('IFCBUILDING', `${stepText(globalId(`${project.id}-building`))},$,'${stepText(project.name)}',$,$,$,$,$,$,.ELEMENT.,$,$,$`)
  const storeys = arch.levels.filter(level => level.kind === 'storey').map(level =>
    entity('IFCBUILDINGSTOREY', `${stepText(globalId(level.id))},$,'${stepText(level.name)}',$,$,$,$,$,$,.ELEMENT.,${level.elevation.toFixed(3)}`)
  )
  const wallIds = arch.walls.map(wall => entity('IFCWALL', `${stepText(globalId(`${wall.floorId}:${wall.id}`))},$,'${stepText(wall.kind)} wall ${stepText(wall.id)}',${stepText('Schematic architectural wall - not engineered')},$,$,$,$,$,.STANDARD.`))
  const spaceIds = arch.rooms.map(room => entity('IFCSPACE', `${stepText(globalId(room.id))},$,'${stepText(room.name)}',${stepText(room.areaBasis ?? 'Net internal area')},$,$,$,$,$,.ELEMENT.,.INTERNAL.,${room.netArea.toFixed(3)}`))
  const doorIds = arch.openings.filter(opening => opening.kind === 'door').map(opening => entity('IFCDOOR', `${stepText(globalId(opening.id))},$,'${stepText(opening.mark)}',${stepText(`${doorTypeName(opening.doorType)} — schematic`)}`,))
  const windowIds = arch.openings.filter(opening => opening.kind === 'window').map(opening => entity('IFCWINDOW', `${stepText(globalId(opening.id))},$,'${stepText(opening.mark)}',${stepText(`${windowTypeName(opening.windowType)} — schematic`)}`))
  const stairIds = arch.stairs.map(stair => entity('IFCSTAIR', `${stepText(globalId(stair.id))},$,'Stair ${stepText(stair.id)}',${stepText('Schematic only — not engineered')},$,$,$,$,$,.STRAIGHT_RUN_STAIR.`))
  const flightIds = arch.stairs.flatMap(stair => (stair.flights ?? []).map(flight => entity('IFCSTAIRFLIGHT', `${stepText(globalId(flight.id))},$,'Flight ${flight.startRiser}-${flight.endRiser}',$,$,$,$,$,$,.STRAIGHT.`)))
  const openingElementIds = arch.voids.map(item => entity('IFCOPENINGELEMENT', `${stepText(globalId(item.id))},$,'${stepText(item.kind)} void',${stepText('Schematic opening; not engineered')},$,$,$,$,$,.OPENING.`))
  const slabIds = arch.slabs.map(slab => entity('IFCSLAB', `${stepText(globalId(slab.id))},$,'Floor slab ${stepText(slab.floorId)}',${stepText('Schematic slab')},$,$,$,$,$,.FLOOR.`))
  const roofId = arch.roofs[0] ? entity('IFCROOF', `${stepText(globalId(arch.roofs[0].id))},$,'${stepText(arch.roofs[0].type)} roof',${stepText('Schematic only — not engineered')},$,$,$,$,$,.NOTDEFINED.`) : null
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-site'))},$,$,$,#${projectId},(#${siteId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-building'))},$,$,$,#${siteId},(#${buildingId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-storeys'))},$,$,$,#${buildingId},(${storeys.map(value => `#${value}`).join(',')})`)
  const all = [...wallIds, ...spaceIds, ...doorIds, ...windowIds, ...stairIds, ...flightIds, ...openingElementIds, ...slabIds]
  if (roofId) all.push(roofId)
  if (all.length) entity('IFCRELCONTAINEDINSPATIALSTRUCTURE', `${stepText(globalId('rel-contained'))},$,$,$,(${all.map(value => `#${value}`).join(',')}),#${storeys[0] ?? buildingId}`)
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');",
    `FILE_NAME('${project.name.replace(/'/g, "''")}.ifc','${new Date().toISOString()}',('Rehan Ali Construction'),('Rehan Ali Construction'),'OpenCode 2.2 IFC hook','OpenCode','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    '/* Elements: IfcProject, IfcSite, IfcBuilding, IfcBuildingStorey, IfcWall, IfcSpace, IfcDoor, IfcWindow, IfcStair, IfcStairFlight, IfcOpeningElement, IfcSlab, IfcRoof. Schematic hook; not a certified IFC file. */',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;'
  ].join('\n')
}

export function archToGltfScene(project) {
  const arch = project.arch
  const nodes = []
  const materials = arch.materials.map(material => ({ id: material.id, name: material.name, colour: material.colour, roughness: 0.8, metalness: 0 }))
  const pushNode = (id, name, kind, transform, extras = {}) => nodes.push({
    id, name, kind,
    translation: transform,
    mesh: { primitive: kind, material: extras.materialId ?? 'plaster' },
    matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, transform.x ?? 0, transform.y ?? 0, transform.z ?? 0, 1],
    extras
  })
  for (const wall of arch.walls) {
    const centre = wall.points.reduce((sum, point) => ({ x: sum.x + point.x / wall.points.length, z: sum.z + point.z / wall.points.length }), { x: 0, z: 0 })
    pushNode(`node-${wall.floorId}-${wall.id}`, wall.id, 'box', { x: centre.x, y: wall.height / 2, z: centre.z }, {
      materialId: wall.layers?.[0]?.materialId ?? 'plaster',
      ifcType: wall.ifcType,
      size: { x: wallLength(wall), y: wall.height, z: wall.thickness },
      rotationZ: Math.atan2(wall.points[wall.points.length - 1].z - wall.points[0].z, wall.points[wall.points.length - 1].x - wall.points[0].x)
    })
  }
  for (const room of arch.rooms) {
    pushNode(`node-${room.id}`, room.name, 'floor-plane', { x: room.centroid.x, y: 0.02, z: room.centroid.z }, {
      materialId: room.floorFinish,
      ifcType: room.ifcType,
      area: room.netArea,
      boundary: room.boundary
    })
  }
  for (const opening of arch.openings) {
    const wall = arch.walls.find(item => item.id === opening.hostWallId)
    if (!wall) continue
    const point = wallPoint(wall, opening.positionAlongWall)
    pushNode(`node-${opening.id}`, opening.mark, 'opening', { x: point.x, y: opening.sill + opening.height / 2, z: point.z }, {
      materialId: opening.glazing ? 'glass' : 'timber',
      ifcType: opening.ifcType,
      size: { x: opening.width, y: opening.height, z: opening.leaf }
    })
  }
  for (const stair of arch.stairs) {
    pushNode(`node-${stair.id}`, stair.id, 'stair', { x: stair.opening.boundary[0].x, y: 0, z: stair.opening.boundary[0].z }, {
      materialId: 'concrete',
      ifcType: stair.ifcType,
      risers: stair.risers,
      schematic: true
    })
  }
  const roof = arch.roofs?.[0]
  if (roof) {
    for (const plane of roof.planes) {
      const centre = plane.points.reduce((sum, point) => ({ x: sum.x + point.x / plane.points.length, y: sum.y + point.y / plane.points.length, z: sum.z + point.z / plane.points.length }), { x: 0, y: 0, z: 0 })
      pushNode(`node-${roof.id}-${plane.id}`, `${roof.type} ${plane.kind}`, 'roof-plane', centre, {
        materialId: 'slate',
        ifcType: roof.ifcType,
        area: plane.area,
        points: plane.points
      })
    }
  }
  for (const item of arch.furniture) {
    pushNode(`node-${item.id}`, FURNITURE_LIBRARY[item.type]?.name ?? item.type, 'box', { x: item.x, y: item.height / 2, z: item.z }, {
      materialId: 'timber',
      ifcType: item.ifcType,
      size: { x: item.width, y: item.height, z: item.depth }
    })
  }
  for (const fixture of arch.fixtures) {
    pushNode(`node-${fixture.id}`, FIXTURE_LIBRARY[fixture.type]?.name ?? fixture.type, 'box', { x: fixture.x, y: fixture.height / 2, z: fixture.z }, {
      materialId: 'plaster',
      ifcType: fixture.ifcType,
      size: { x: fixture.width, y: fixture.height, z: fixture.depth }
    })
  }
  return {
    asset: { version: '2.0', generator: 'Rehan Ali Construction 2.2 glTF export hook', copyright: 'Schematic model — not engineered' },
    scene: 0,
    scenes: [{ name: project.name, nodes: nodes.map(node => node.id) }],
    nodes,
    materials,
    extensionsUsed: [],
    extras: {
      meaning: 'Scene graph ready for a glTF/Blender exporter. Binary buffers are produced by the downstream exporter, not this hook.',
      ifcTypes: [...new Set(nodes.map(node => node.extras?.ifcType).filter(Boolean))],
      triangleEstimate: nodes.reduce((sum, node) => sum + (node.name === 'stair' ? 24 : 12), 0)
    }
  }
}

export function estimatedArchTriangles(architecture) {
  return architecture.walls.length * 12 +
    architecture.rooms.length * 2 +
    architecture.openings.length * 12 +
    architecture.stairs.length * 24 +
    (architecture.roofs?.[0]?.planes?.length ?? 0) * 2 +
    architecture.furniture.length * 12 +
    architecture.fixtures.length * 12
}

export function exportHookSummary(project) {
  const arch = project.arch
  return {
    dxf: { ready: true, layers: DRAFT_LAYERS.map(layer => layer.id), note: 'R12 ASCII drawing with millimetre unit header.' },
    ifc: {
      ready: true,
      note: 'IFC4 STEP hook with IfcWall, IfcSpace, IfcDoor, IfcWindow, IfcStair, IfcStairFlight, IfcOpeningElement, IfcSlab and IfcRoof instances. Not a certified IFC file.',
      elementCount: arch.walls.length + arch.rooms.length + arch.openings.length + arch.stairs.length + arch.slabs.length + arch.roofs.length
    },
    gltf: {
      ready: true,
      note: 'Scene graph and material table ready for glTF/Blender export. No binary buffer is written by this hook.',
      triangles: estimatedArchTriangles(arch)
    },
    finishesCsv: { ready: true, note: 'Per-surface finish schedule with room, side, material, colour and area.' }
  }
}

