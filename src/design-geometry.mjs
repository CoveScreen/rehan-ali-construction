// Geometry, wall network, area conventions, opening rules, roof and collision.
// All stored coordinates are metres. width × depth is the external face of the
// exterior walls; walls are offset inboard from that envelope.

import { LIMITS, MATERIALS } from './design-catalog.mjs'

const EPS = LIMITS.epsilon

export function getExteriorWallThickness(building) {
  return Number.isFinite(building?.wallThickness) ? building.wallThickness : 0.18
}

// Partitions follow the active wall thickness unless an explicit override is
// stored. This is the convention the area acceptance figures assume.
export function getPartitionThickness(building) {
  return Number.isFinite(building?.partitionThickness) ? building.partitionThickness : getExteriorWallThickness(building)
}

export function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function normalizeOpening(opening, building) {
  if (!opening || typeof opening !== 'object') return opening
  let hostWallId = opening.hostWallId
  let positionAlongWall = opening.positionAlongWall
  if (!hostWallId && opening.side) hostWallId = `exterior-${opening.side}`
  if (!Number.isFinite(positionAlongWall) && Number.isFinite(opening.offset)) positionAlongWall = opening.offset
  return {
    ...opening,
    hostWallId,
    positionAlongWall,
    swing: ['left', 'right', 'in', 'out'].includes(opening.swing) ? opening.swing : 'in',
    frame: Number.isFinite(opening.frame) ? opening.frame : 0.05,
    leaf: Number.isFinite(opening.leaf) ? opening.leaf : (opening.kind === 'door' ? 0.045 : 0.025),
    isOpen: Boolean(opening.isOpen),
    ifcType: opening.kind === 'door' ? 'IfcDoor' : 'IfcWindow'
  }
}

export function solveWallNetwork(floor, building) {
  const tExt = getExteriorWallThickness(building)
  const tInt = getPartitionThickness(building)
  const horizontal = new Map()
  const vertical = new Map()
  const addInterval = (map, coordinate, start, end) => {
    if (end - start < EPS) return
    const key = Math.round(coordinate * 1000) / 1000
    if (!map.has(key)) map.set(key, [])
    map.get(key).push([Math.min(start, end), Math.max(start, end)])
  }

  for (const room of floor.rooms ?? []) {
    if (room.z > EPS) addInterval(horizontal, room.z, room.x, room.x + room.width)
    if (room.z + room.depth < building.depth - EPS) addInterval(horizontal, room.z + room.depth, room.x, room.x + room.width)
    if (room.x > EPS) addInterval(vertical, room.x, room.z, room.z + room.depth)
    if (room.x + room.width < building.width - EPS) addInterval(vertical, room.x + room.width, room.z, room.z + room.depth)
  }

  const merge = (map, axis) => {
    const segments = []
    for (const [coordinate, intervals] of map) {
      intervals.sort((a, b) => a[0] - b[0])
      let [start, end] = intervals[0] ?? []
      for (const interval of intervals.slice(1)) {
        if (interval[0] <= end + EPS) end = Math.max(end, interval[1])
        else {
          segments.push({ axis, coordinate, start, end, thickness: tInt })
          ;[start, end] = interval
        }
      }
      if (start !== undefined) segments.push({ axis, coordinate, start, end, thickness: tInt })
    }
    return segments
  }

  const rawH = merge(horizontal, 'horizontal')
  const rawV = merge(vertical, 'vertical')
  const junctionsMap = new Map()
  const walls = [
    { id: 'exterior-north', axis: 'horizontal', coordinate: tExt / 2, start: 0, end: building.width, gridStart: 0, gridEnd: building.width, thickness: tExt, exterior: true, side: 'north', ifcType: 'IfcWall' },
    { id: 'exterior-south', axis: 'horizontal', coordinate: building.depth - tExt / 2, start: 0, end: building.width, gridStart: 0, gridEnd: building.width, thickness: tExt, exterior: true, side: 'south', ifcType: 'IfcWall' },
    { id: 'exterior-west', axis: 'vertical', coordinate: tExt / 2, start: tExt, end: building.depth - tExt, gridStart: 0, gridEnd: building.depth, thickness: tExt, exterior: true, side: 'west', ifcType: 'IfcWall' },
    { id: 'exterior-east', axis: 'vertical', coordinate: building.width - tExt / 2, start: tExt, end: building.depth - tExt, gridStart: 0, gridEnd: building.depth, thickness: tExt, exterior: true, side: 'east', ifcType: 'IfcWall' }
  ]

  const registerJunction = (x, z, width, depth) => {
    if (x <= tExt + EPS || x >= building.width - tExt - EPS || z <= tExt + EPS || z >= building.depth - tExt - EPS) return
    const key = `${Math.round(x * 1000)}-${Math.round(z * 1000)}`
    if (!junctionsMap.has(key)) junctionsMap.set(key, { id: `junction-${key}`, x, z, width, depth, area: width * depth, ifcType: 'IfcWall' })
  }

  const splitByJoints = (segments, perpSegments, maxSpan) => {
    const out = []
    for (const seg of segments) {
      const cuts = [seg.start, seg.end]
      for (const perp of perpSegments) {
        if (perp.coordinate > seg.start + EPS && perp.coordinate < seg.end - EPS &&
            seg.coordinate >= perp.start - EPS && seg.coordinate <= perp.end + EPS) {
          cuts.push(perp.coordinate)
          registerJunction(
            seg.axis === 'horizontal' ? perp.coordinate : seg.coordinate,
            seg.axis === 'horizontal' ? seg.coordinate : perp.coordinate,
            seg.axis === 'horizontal' ? perp.thickness : seg.thickness,
            seg.axis === 'horizontal' ? seg.thickness : perp.thickness
          )
        }
      }
      for (const perp of perpSegments) {
        const atStart = Math.abs(perp.coordinate - seg.start) <= EPS
        const atEnd = Math.abs(perp.coordinate - seg.end) <= EPS
        if ((atStart || atEnd) && seg.coordinate >= perp.start - EPS && seg.coordinate <= perp.end + EPS) {
          registerJunction(
            seg.axis === 'horizontal' ? perp.coordinate : seg.coordinate,
            seg.axis === 'horizontal' ? seg.coordinate : perp.coordinate,
            seg.axis === 'horizontal' ? perp.thickness : seg.thickness,
            seg.axis === 'horizontal' ? seg.thickness : perp.thickness
          )
        }
      }
      const uniqueCuts = [...new Set(cuts.map(c => Math.round(c * 1000) / 1000))].sort((a, b) => a - b)
      for (let i = 0; i < uniqueCuts.length - 1; i += 1) {
        const gridA = uniqueCuts[i]
        const gridB = uniqueCuts[i + 1]
        const trimLeft = gridA <= EPS ? tExt : (() => {
          const hit = perpSegments.find(p => Math.abs(p.coordinate - gridA) <= EPS && seg.coordinate >= p.start - EPS && seg.coordinate <= p.end + EPS)
          return hit ? gridA + hit.thickness / 2 : gridA
        })()
        const trimRight = gridB >= maxSpan - EPS ? maxSpan - tExt : (() => {
          const hit = perpSegments.find(p => Math.abs(p.coordinate - gridB) <= EPS && seg.coordinate >= p.start - EPS && seg.coordinate <= p.end + EPS)
          return hit ? gridB - hit.thickness / 2 : gridB
        })()
        if (trimRight - trimLeft > EPS) {
          out.push({
            id: `int-${seg.axis === 'horizontal' ? 'h' : 'v'}-${Math.round(seg.coordinate * 1000)}-${Math.round(gridA * 1000)}-${Math.round(gridB * 1000)}`,
            axis: seg.axis,
            coordinate: seg.coordinate,
            start: trimLeft,
            end: trimRight,
            gridStart: gridA,
            gridEnd: gridB,
            thickness: seg.thickness,
            exterior: false,
            ifcType: 'IfcWall'
          })
        }
      }
    }
    return out
  }

  walls.push(...splitByJoints(rawH, rawV, building.width))
  walls.push(...splitByJoints(rawV, rawH, building.depth))
  return { walls, junctions: [...junctionsMap.values()] }
}

export function deriveWallSegments(floor, building) {
  return solveWallNetwork(floor, building).walls
}

// ---------------------------------------------------------------------------
// Area conventions (D2)
// ---------------------------------------------------------------------------

export function computeRoomAreaBreakdown(room, _floor, building) {
  const tExt = getExteriorWallThickness(building)
  const tInt = getPartitionThickness(building)
  const west = room.x <= EPS ? tExt : tInt / 2
  const east = room.x + room.width >= building.width - EPS ? tExt : tInt / 2
  const north = room.z <= EPS ? tExt : tInt / 2
  const south = room.z + room.depth >= building.depth - EPS ? tExt : tInt / 2
  const internalX = room.x + west
  const internalZ = room.z + north
  const internalWidth = Math.max(0, room.width - west - east)
  const internalDepth = Math.max(0, room.depth - north - south)
  const grossZoneArea = room.width * room.depth
  const netArea = internalWidth * internalDepth
  return {
    roomId: room.id,
    internalX,
    internalZ,
    internalWidth,
    internalDepth,
    netArea,
    grossZoneArea,
    wallDeduction: Math.max(0, grossZoneArea - netArea),
    deductions: { north, south, west, east },
    ifcType: 'IfcSpace'
  }
}

function voidAreaForFloor(floor) {
  return (floor.voids ?? []).reduce((sum, item) => sum + Math.max(0, item.width) * Math.max(0, item.depth), 0)
}

export function computeFloorAreaSummary(floor, building) {
  const tExt = getExteriorWallThickness(building)
  const grossExternalArea = building.width * building.depth
  const grossInternalArea = Math.max(0, building.width - 2 * tExt) * Math.max(0, building.depth - 2 * tExt)
  const coveredArea = grossExternalArea
  const netInternalArea = (floor.rooms ?? []).reduce((sum, room) => sum + computeRoomAreaBreakdown(room, floor, building).netArea, 0)
  const exteriorWallFootprintArea = Math.max(0, grossExternalArea - grossInternalArea)
  const partitionFootprintArea = Math.max(0, grossInternalArea - netInternalArea)
  return {
    floorId: floor.id,
    grossExternalArea,
    grossInternalArea,
    coveredArea,
    netInternalArea,
    exteriorWallFootprintArea,
    partitionFootprintArea,
    voidArea: voidAreaForFloor(floor)
  }
}

function hashProject(project) {
  const source = JSON.stringify(project, (key, value) => key === 'updatedAt' ? undefined : value)
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return `${source.length}:${hash >>> 0}`
}

const memoCache = new Map()
function memoize(kind, project, compute) {
  const key = `${kind}:${hashProject(project)}`
  if (memoCache.has(key)) return memoCache.get(key)
  if (memoCache.size > 48) memoCache.delete(memoCache.keys().next().value)
  const value = compute()
  memoCache.set(key, value)
  return value
}

export function computeAreaSummary(project) {
  return memoize('areas', project, () => {
    const floors = project.building.floors.map(floor => {
      const base = computeFloorAreaSummary(floor, project.building)
      const archRooms = (project.arch?.rooms ?? []).filter(room => room.floorId === floor.id)
      if (archRooms.length === 0) return base
      const netInternalArea = archRooms.reduce((sum, space) => {
        const designRoom = floor.rooms.find(room => room.id === space.id)
        const drawnBoundary = project.arch?.spaceEdits?.[space.id]?.boundary
        if (designRoom && !drawnBoundary && space.origin === 'derived') {
          return sum + computeRoomAreaBreakdown(designRoom, floor, project.building).netArea
        }
        return sum + space.netArea
      }, 0)
      return {
        ...base,
        netInternalArea: Math.round(netInternalArea * 1000) / 1000,
        partitionFootprintArea: Math.max(0, Math.round((base.grossInternalArea - netInternalArea) * 1000) / 1000)
      }
    })
    const footprintArea = project.building.width * project.building.depth
    const sum = key => floors.reduce((total, floor) => total + floor[key], 0)
    return {
      footprintArea,
      grossExternalArea: sum('grossExternalArea'),
      grossInternalArea: sum('grossInternalArea'),
      coveredArea: sum('coveredArea'),
      netInternalArea: sum('netInternalArea'),
      roomAreaSum: sum('netInternalArea'),
      voidArea: sum('voidArea'),
      floors
    }
  })
}

export function computeRoof(project) {
  const { building } = project
  const roof = building.roof ?? {}
  const top = building.floors[building.floors.length - 1]
  const elevation = top.elevation + building.floorHeight
  return {
    id: 'roof',
    type: roof.type ?? 'flat-slab-with-parapet',
    visible: roof.visible !== false,
    elevation,
    thickness: LIMITS.roofThickness,
    overhang: LIMITS.roofOverhang,
    parapetHeight: LIMITS.parapetHeight,
    width: building.width + LIMITS.roofOverhang * 2,
    depth: building.depth + LIMITS.roofOverhang * 2,
    x: building.width / 2,
    z: building.depth / 2,
    ifcType: 'IfcRoof'
  }
}

// ---------------------------------------------------------------------------
// Openings: hosted rule checks (D7)
// ---------------------------------------------------------------------------

function perpWallsFor(wall, network) {
  const tol = Math.max(0.05, wall.thickness ?? 0.1)
  return network.walls.filter(other => {
    if (other.id === wall.id || other.axis === wall.axis) return false
    const along = other.coordinate
    if (along <= wall.start - EPS || along >= wall.end + EPS) return false
    return other.start <= wall.coordinate + tol + EPS && other.end >= wall.coordinate - tol - EPS
  })
}

export function openingRuleIssues(opening, wall, floor, building, network = solveWallNetwork(floor, building), allOpenings = floor.openings, skipId = opening?.id) {
  const issues = []
  const add = (code, message, fix) => issues.push({ code, severity: 'error', elementId: opening?.id ?? 'opening', message, fix })
  if (!opening || typeof opening !== 'object') {
    add('OPENING_MISSING', 'This opening could not be read.', 'Delete it and place a new door or window.')
    return issues
  }
  if (!wall) {
    add('OPENING_HOST_MISSING', 'This opening is not attached to a wall.', 'Delete it and place it again on a wall or partition.')
    return issues
  }
  const width = Number(opening.width)
  const height = Number(opening.height)
  const sill = Number(opening.sill)
  const pos = Number(opening.positionAlongWall)
  if (!Number.isFinite(width) || !Number.isFinite(height) || !Number.isFinite(sill) || !Number.isFinite(pos)) {
    add('OPENING_NUMBERS', 'This opening has a missing measurement.', 'Enter a width, height and position in metres.')
    return issues
  }
  if (opening.kind === 'door') {
    if (width < 0.75 || width > 1.2) add('DOOR_WIDTH', `A door must be 0.75–1.20 m wide. This one is ${width.toFixed(2)} m.`, `Change the width to 0.90 m (or between 0.75 and 1.20 m).`)
    if (height < 1.8 || height > 2.4) add('DOOR_HEIGHT', `A door must be 1.80–2.40 m high. This one is ${height.toFixed(2)} m.`, 'Set the door height to 2.10 m.')
    if (Math.abs(sill) > 0.001) add('DOOR_SILL', 'A door must sit on the floor, so its sill is 0.', 'Set the sill to 0 m.')
    if (opening.swing === undefined) add('DOOR_SWING', 'Choose which way this door opens.', 'Pick a swing direction in the opening properties.')
  } else if (opening.kind === 'window') {
    if (width < 0.45 || width > 3.0) add('WINDOW_WIDTH', `A window must be 0.45–3.00 m wide. This one is ${width.toFixed(2)} m.`, 'Change the width to between 0.45 and 3.00 m.')
    if (height < 0.45 || height > 2.0) add('WINDOW_HEIGHT', `A window must be 0.45–2.00 m high. This one is ${height.toFixed(2)} m.`, 'Change the height to between 0.45 and 2.00 m.')
    if (sill < 0.45 || sill > 1.5) add('WINDOW_SILL', `A window sill must be 0.45–1.50 m above the floor. This one is ${sill.toFixed(2)} m.`, 'Set the sill to 0.90 m.')
  } else {
    add('OPENING_KIND', 'This opening is neither a door nor a window.', 'Choose Door or Window, or delete the opening.')
    return issues
  }
  const head = sill + height
  if (head > building.floorHeight - LIMITS.minLintel + EPS) {
    add('OPENING_LINTEL', `This opening leaves no room for a lintel above it. A ${building.floorHeight.toFixed(2)} m storey needs at least ${LIMITS.minLintel.toFixed(2)} m above the opening.`, 'Lower the window, reduce its height, or increase the storey height.')
  }
  const start = pos - width / 2
  const end = pos + width / 2
  if (start < wall.start + LIMITS.minPier - EPS) {
    add('OPENING_PIER_START', `This opening is too close to the end of its wall. Leave at least ${LIMITS.minPier.toFixed(2)} m of wall beside every end and corner.`, 'Move the opening away from the corner or make it narrower.')
  }
  if (end > wall.end - LIMITS.minPier + EPS) {
    add('OPENING_PIER_END', `This opening is too close to the end of its wall. Leave at least ${LIMITS.minPier.toFixed(2)} m of wall beside every end and corner.`, 'Move the opening away from the corner or make it narrower.')
  }
  if (start < wall.start - EPS || end > wall.end + EPS) {
    add('OPENING_OUTSIDE_WALL', 'This opening extends beyond its wall.', 'Move it back inside the wall or choose a longer wall.')
  }
  for (const perp of perpWallsFor(wall, network)) {
    let gap
    if (start < perp.coordinate && end > perp.coordinate) gap = -perp.thickness / 2
    else gap = Math.min(Math.abs(perp.coordinate - start), Math.abs(end - perp.coordinate)) - perp.thickness / 2
    if (gap < LIMITS.minPier - EPS) {
      add('OPENING_PIER_PERP', `This opening is ${Math.max(0, gap).toFixed(2)} m from a perpendicular wall. Leave at least ${LIMITS.minPier.toFixed(2)} m clear.`, 'Move the opening towards the middle of the room, away from the partition meeting this wall.')
    }
  }
  for (const other of allOpenings ?? []) {
    if (other.id === skipId) continue
    if (other.hostWallId !== opening.hostWallId) continue
    const otherWidth = Number(other.width)
    const otherPos = Number(other.positionAlongWall)
    if (!Number.isFinite(otherWidth) || !Number.isFinite(otherPos)) continue
    if (Math.abs(pos - otherPos) < (width + otherWidth) / 2 - EPS) {
      add('OPENING_OVERLAP', 'This opening overlaps another opening on the same wall.', 'Move one of the openings along the wall so they do not overlap.')
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// Wall panels with jambs, sill and lintel bands (D4/D7)
// ---------------------------------------------------------------------------

export function computeWallPanels(wall, openings, floorHeight) {
  const visible = (openings ?? []).filter(opening => opening.hostWallId === wall.id)
  const breakpoints = [wall.start, wall.end]
  for (const opening of visible) {
    breakpoints.push(
      Math.max(wall.start, opening.positionAlongWall - opening.width / 2),
      Math.min(wall.end, opening.positionAlongWall + opening.width / 2)
    )
  }
  const sorted = [...new Set(breakpoints.map(value => Math.round(value * 1000) / 1000))].sort((a, b) => a - b)
  const panels = []
  for (let index = 0; index < sorted.length - 1; index += 1) {
    const start = sorted[index]
    const end = sorted[index + 1]
    const center = (start + end) / 2
    const opening = visible.find(item => center > item.positionAlongWall - item.width / 2 + EPS && center < item.positionAlongWall + item.width / 2 - EPS)
    if (!opening) {
      panels.push({ start, end, lower: 0, upper: floorHeight, isLintel: false, openingId: null })
      continue
    }
    const head = opening.sill + opening.height
    const lintelTop = Math.min(floorHeight, head + LIMITS.lintel)
    panels.push({ start, end, lower: 0, upper: opening.sill, isLintel: false, openingId: opening.id })
    panels.push({ start, end, lower: head, upper: lintelTop, isLintel: true, openingId: opening.id })
    panels.push({ start, end, lower: lintelTop, upper: floorHeight, isLintel: false, openingId: opening.id })
  }
  return panels.filter(panel => panel.end - panel.start > EPS && panel.upper - panel.lower > EPS)
}

export function roomsBorderingWallOpening(floor, wall, opening, building) {
  const pos = opening.positionAlongWall
  const eps = 0.05
  const rooms = floor.rooms ?? []
  if (wall.exterior) {
    if (wall.side === 'north') return rooms.filter(room => room.z < eps && pos >= room.x - eps && pos <= room.x + room.width + eps)
    if (wall.side === 'south') return rooms.filter(room => room.z + room.depth > building.depth - eps && pos >= room.x - eps && pos <= room.x + room.width + eps)
    if (wall.side === 'west') return rooms.filter(room => room.x < eps && pos >= room.z - eps && pos <= room.z + room.depth + eps)
    return rooms.filter(room => room.x + room.width > building.width - eps && pos >= room.z - eps && pos <= room.z + room.depth + eps)
  }
  if (wall.axis === 'horizontal') {
    const northRoom = rooms.find(room => Math.abs((room.z + room.depth) - wall.coordinate) < eps && pos >= room.x - eps && pos <= room.x + room.width + eps)
    const southRoom = rooms.find(room => Math.abs(room.z - wall.coordinate) < eps && pos >= room.x - eps && pos <= room.x + room.width + eps)
    return [northRoom, southRoom].filter(Boolean)
  }
  const westRoom = rooms.find(room => Math.abs((room.x + room.width) - wall.coordinate) < eps && pos >= room.z - eps && pos <= room.z + room.depth + eps)
  const eastRoom = rooms.find(room => Math.abs(room.x - wall.coordinate) < eps && pos >= room.z - eps && pos <= room.z + room.depth + eps)
  return [westRoom, eastRoom].filter(Boolean)
}

export function windowAreaForRoom(room, floor, network, building) {
  let area = 0
  for (const raw of floor.openings ?? []) {
    const opening = normalizeOpening(raw, building)
    if (opening.kind !== 'window') continue
    const wall = network.walls.find(item => item.id === opening.hostWallId)
    if (!wall?.exterior) continue
    if (roomsBorderingWallOpening(floor, wall, opening, building).some(item => item.id === room.id)) {
      area += opening.width * opening.height
    }
  }
  return area
}

// ---------------------------------------------------------------------------
// Walkthrough: capsule collision against every wall and junction (D5)
// ---------------------------------------------------------------------------

export function canWalkMove(project, floor, fromX, fromZ, toX, toZ, eyeY = 1.65, radius = 0.3) {
  const building = project.building
  const network = solveWallNetwork(floor, building)
  const openingsByWall = new Map()
  for (const raw of floor.openings ?? []) {
    const opening = normalizeOpening(raw, building)
    if (!openingsByWall.has(opening.hostWallId)) openingsByWall.set(opening.hostWallId, [])
    openingsByWall.get(opening.hostWallId).push(opening)
  }

  const segmentHitsRect = (x1, z1, x2, z2, minX, maxX, minZ, maxZ) => {
    const dx = x2 - x1
    const dz = z2 - z1
    let t0 = 0
    let t1 = 1
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0
      const r = q / p
      if (p < 0) {
        if (r > t1) return false
        if (r > t0) t0 = r
      } else {
        if (r < t0) return false
        if (r < t1) t1 = r
      }
      return true
    }
    if (!clip(-dx, x1 - minX) || !clip(dx, maxX - x1) || !clip(-dz, z1 - minZ) || !clip(dz, maxZ - z1)) return null
    const tMid = (t0 + t1) / 2
    return { x: x1 + dx * tMid, z: z1 + dz * tMid }
  }

  const pathBlocked = (x1, z1, x2, z2) => {
    if (x2 < radius || x2 > building.width - radius || z2 < radius || z2 > building.depth - radius) return 'exterior-boundary'
    for (const wall of network.walls) {
      const t = wall.thickness ?? getExteriorWallThickness(building)
      const minX = (wall.axis === 'horizontal' ? wall.start : wall.coordinate - t / 2) - radius
      const maxX = (wall.axis === 'horizontal' ? wall.end : wall.coordinate + t / 2) + radius
      const minZ = (wall.axis === 'horizontal' ? wall.coordinate - t / 2 : wall.start) - radius
      const maxZ = (wall.axis === 'horizontal' ? wall.coordinate + t / 2 : wall.end) + radius
      const hit = segmentHitsRect(x1, z1, x2, z2, minX, maxX, minZ, maxZ)
      if (!hit) continue
      const along = wall.axis === 'horizontal' ? hit.x : hit.z
      const wallOpenings = openingsByWall.get(wall.id) ?? []
      const passable = wallOpenings.find(opening =>
        opening.kind === 'door' &&
        Boolean(opening.isOpen) &&
        Math.abs(along - opening.positionAlongWall) <= Math.max(0.05, opening.width / 2 - radius * 0.55) &&
        eyeY <= floor.elevation + opening.sill + opening.height + 0.01
      )
      if (!passable) return wall.id
    }
    for (const junction of network.junctions) {
      if (segmentHitsRect(x1, z1, x2, z2, junction.x - junction.width / 2 - radius, junction.x + junction.width / 2 + radius, junction.z - junction.depth / 2 - radius, junction.z + junction.depth / 2 + radius)) {
        return junction.id
      }
    }
    return null
  }

  const fullHit = pathBlocked(fromX, fromZ, toX, toZ)
  if (!fullHit) return { allowed: true, x: toX, z: toZ, blockedBy: null }
  if (!pathBlocked(fromX, fromZ, toX, fromZ)) return { allowed: false, x: toX, z: fromZ, blockedBy: fullHit }
  if (!pathBlocked(fromX, fromZ, fromX, toZ)) return { allowed: false, x: fromX, z: toZ, blockedBy: fullHit }
  return { allowed: false, x: fromX, z: fromZ, blockedBy: fullHit }
}

export function roomAt(floor, x, z) {
  return (floor.rooms ?? []).find(room => x >= room.x && x <= room.x + room.width && z >= room.z && z <= room.z + room.depth) ?? null
}

export function getFloorSpawn(project, floor) {
  const circulation = (floor.rooms ?? []).find(room => room.type === 'hall' || /hall|landing|lobby|corridor/i.test(room.name))
  const room = circulation ?? (floor.rooms ?? [])[0]
  if (room) return { x: room.x + room.width / 2, z: room.z + room.depth / 2, eyeY: floor.elevation + 1.65 }
  return { x: project.building.width / 2, z: project.building.depth / 2, eyeY: floor.elevation + 1.65 }
}

export function getStairs(project) {
  return project.building.stairs ?? []
}

export function stairForFloor(project, floorId) {
  return getStairs(project).find(stair => stair.fromFloorId === floorId) ?? null
}

export function hashModel(project) {
  return hashProject(project)
}
