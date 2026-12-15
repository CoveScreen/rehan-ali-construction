// Validation, quantity take-off, estimate, stage counts, import/migration and storage.

import {
  BASE_RATES, DESIGN_SCHEMA_VERSION, LEGACY_STORAGE_KEY, LEGACY_V2_STORAGE_KEY, LEGACY_V3_STORAGE_KEY, LEGACY_V4_STORAGE_KEY, LEGACY_V5_STORAGE_KEY, LIMITS, MATERIALS, RATE_KEYS,
  REJECTED_KEY, ROOM_FINISH_IDS, ROOM_RULES, ROOM_TYPES, STAGES, STORAGE_KEY,
  cloneBandRates, getEffectiveRates, isMaterialAllowed, openingBand
} from './design-catalog.mjs'
import { refreshDerivedProject } from './design-derive.mjs'
import {
  computeRoof, getExteriorWallThickness, getPartitionThickness, normalizeOpening,
  openingRuleIssues, roomsBorderingWallOpening, solveWallNetwork, windowAreaForRoom,
  computeRoomAreaBreakdown
} from './design-geometry.mjs'

const EPS = LIMITS.epsilon

const issue = (code, severity, elementId, message, fix) => ({ code, severity, elementId, message, fix })

export function formatIssue(item) {
  return item?.fix ? `${item.message} ${item.fix}` : (item?.message ?? '')
}

// ---------------------------------------------------------------------------
// Structural validity (includes D7 opening rules)
// ---------------------------------------------------------------------------

export function floorValidityIssues(floor, building) {
  const issues = []
  if (!floor || typeof floor !== 'object') return [issue('FLOOR_INVALID', 'error', 'floor', 'A floor record is missing or unreadable.', 'Remove the damaged floor or re-import the project.')]
  if (typeof floor.id !== 'string' || !floor.id) issues.push(issue('FLOOR_ID', 'error', 'floor', 'A floor has no identifier.', 'Re-import the project from a saved file.'))
  if (typeof floor.name !== 'string' || !floor.name.trim()) issues.push(issue('FLOOR_NAME', 'error', floor.id ?? 'floor', 'A floor has no name.', 'Give the floor a name.'))
  if (!Number.isFinite(floor.elevation) || floor.elevation < 0) issues.push(issue('FLOOR_ELEVATION', 'error', floor.id ?? 'floor', 'A floor height is missing or negative.', 'Set a storey height between 2 and 5 m.'))
  if (!Array.isArray(floor.rooms) || floor.rooms.length > LIMITS.maxRoomsPerFloor) {
    issues.push(issue('FLOOR_ROOMS', 'error', floor.id ?? 'floor', `A floor can contain at most ${LIMITS.maxRoomsPerFloor} rooms.`, 'Remove or merge rooms until the floor is below the limit.'))
    return issues
  }
  if (!Array.isArray(floor.openings)) {
    issues.push(issue('FLOOR_OPENINGS', 'error', floor.id ?? 'floor', 'The opening list on a floor is missing.', 'Re-import the project.'))
    return issues
  }
  if (floor.voids !== undefined && !Array.isArray(floor.voids)) issues.push(issue('FLOOR_VOIDS', 'error', floor.id ?? 'floor', 'The stair void list is unreadable.', 'Re-import the project.'))

  const roomIds = new Set()
  for (let index = 0; index < floor.rooms.length; index += 1) {
    const room = floor.rooms[index]
    const id = room?.id ?? 'room'
    if (!room || typeof room.id !== 'string' || roomIds.has(room.id)) {
      issues.push(issue('ROOM_ID', 'error', id, 'A room has a missing or duplicate identifier.', 'Delete the duplicate room and draw it again.'))
      continue
    }
    roomIds.add(room.id)
    if (typeof room.name !== 'string' || !room.name.trim() || room.name.length > 60) issues.push(issue('ROOM_NAME', 'error', room.id, 'A room needs a name of 1–60 characters.', 'Type a name in the room properties.'))
    if (!ROOM_TYPES.includes(room.type)) issues.push(issue('ROOM_TYPE', 'error', room.id, `“${room.name}” has an unknown room type.`, 'Choose a room type from the list.'))
    if (!Number.isFinite(room.x) || !Number.isFinite(room.z) || !Number.isFinite(room.width) || !Number.isFinite(room.depth)) {
      issues.push(issue('ROOM_DIMENSIONS', 'error', room.id, `“${room.name}” has a missing measurement.`, 'Enter its position, width and depth.'))
      continue
    }
    if (room.width < LIMITS.minRoomSize || room.depth < LIMITS.minRoomSize) issues.push(issue('ROOM_TOO_SMALL', 'error', room.id, `“${room.name}” is smaller than the minimum 0.8 × 0.8 m room.`, 'Make the room larger or remove it.'))
    if (room.x < -EPS || room.z < -EPS || room.x + room.width > building.width + EPS || room.z + room.depth > building.depth + EPS) {
      issues.push(issue('ROOM_OUTSIDE', 'error', room.id, `“${room.name}” extends outside the building.`, 'Move or resize it so it stays inside the external walls.'))
    }
    if (!ROOM_FINISH_IDS.includes(room.material)) issues.push(issue('ROOM_MATERIAL', 'error', room.id, `“${room.name}” has a finish that is not valid for a floor.`, 'Choose a flooring material from the room properties.'))
    for (const other of floor.rooms.slice(index + 1)) {
      if (!other || !Number.isFinite(other.x) || !Number.isFinite(other.z) || !Number.isFinite(other.width) || !Number.isFinite(other.depth)) continue
      const overlapX = Math.min(room.x + room.width, other.x + other.width) - Math.max(room.x, other.x)
      const overlapZ = Math.min(room.z + room.depth, other.z + other.depth) - Math.max(room.z, other.z)
      if (overlapX > EPS && overlapZ > EPS) issues.push(issue('ROOM_OVERLAP', 'error', room.id, `“${room.name}” overlaps “${other.name}”.`, 'Move or resize one of the rooms so they do not overlap.'))
    }
  }

  const network = solveWallNetwork(floor, building)
  const wallsById = new Map(network.walls.map(wall => [wall.id, wall]))
  const openingIds = new Set()
  const normalized = floor.openings.map(raw => normalizeOpening(raw, building))
  for (const opening of normalized) {
    if (!opening || typeof opening.id !== 'string' || openingIds.has(opening.id)) {
      issues.push(issue('OPENING_ID', 'error', opening?.id ?? 'opening', 'An opening has a missing or duplicate identifier.', 'Delete the duplicate opening and place it again.'))
      continue
    }
    openingIds.add(opening.id)
    const wall = wallsById.get(opening.hostWallId)
    for (const ruleIssue of openingRuleIssues(opening, wall, floor, building, network, normalized, opening.id)) issues.push({ ...ruleIssue, elementId: opening.id })

    if (opening.kind === 'door' && wall && !wall.exterior) {
      const rooms = roomsBorderingWallOpening(floor, wall, opening, building)
      if (rooms.length === 0) issues.push(issue('DOOR_NO_ROOM', 'error', opening.id, 'This door does not open into any room on either side of the partition.', 'Move it along the partition to a position between two rooms.'))
    }
  }

  for (const item of floor.voids ?? []) {
    if (!item || typeof item.id !== 'string' || !Number.isFinite(item.x) || !Number.isFinite(item.z) || !(item.width > 0) || !(item.depth > 0)) {
      issues.push(issue('VOID_INVALID', 'error', item?.id ?? 'void', 'A stair opening in the floor slab is unreadable.', 'Delete and re-add the floor from a template.'))
    } else if (item.x < -EPS || item.z < -EPS || item.x + item.width > building.width + EPS || item.z + item.depth > building.depth + EPS) {
      issues.push(issue('VOID_OUTSIDE', 'error', item.id, 'A stair opening extends outside the building.', 'Move the stair back inside the building.'))
    }
  }
  return issues
}

function validRate(value) {
  return Number.isFinite(value) && value >= LIMITS.minRate && value <= LIMITS.maxRate
}

export function validateProject(project) {
  if (!project || typeof project !== 'object' || Array.isArray(project)) {
    return [issue('PROJECT_INVALID', 'error', 'project', 'The project data is not readable.', 'Import a valid project file.')]
  }
  const issues = []
  const add = (code, elementId, message, fix) => issues.push(issue(code, 'error', elementId, message, fix))
  if (project.schemaVersion !== DESIGN_SCHEMA_VERSION) {
    add('SCHEMA_VERSION', 'project', `This project uses format version ${project.schemaVersion ?? 'unknown'}; this workspace needs version ${DESIGN_SCHEMA_VERSION}.`, 'Open it with “Import project” so it can be upgraded automatically.')
    return issues
  }
  if (typeof project.name !== 'string' || !project.name.trim() || project.name.length > 80) add('PROJECT_NAME', 'project', 'Project name must contain 1–80 characters.', 'Type a shorter project name.')
  if (typeof project.currency !== 'string' || !/^[A-Z]{3}$/.test(project.currency)) add('CURRENCY', 'project', 'The project currency is missing or not a three-letter code.', 'Choose a currency such as PKR in the estimate settings.')
  const building = project.building
  if (!building || typeof building !== 'object') {
    add('BUILDING_MISSING', 'building', 'The building settings are missing.', 'Create a new project from a template.')
    return issues
  }
  if (!Number.isFinite(building.width) || building.width < LIMITS.minWidth || building.width > LIMITS.maxWidth) add('BUILDING_WIDTH', 'building', `Width must be between ${LIMITS.minWidth} and ${LIMITS.maxWidth} m.`, 'Enter a width in the building properties.')
  if (!Number.isFinite(building.depth) || building.depth < LIMITS.minDepth || building.depth > LIMITS.maxDepth) add('BUILDING_DEPTH', 'building', `Depth must be between ${LIMITS.minDepth} and ${LIMITS.maxDepth} m.`, 'Enter a depth in the building properties.')
  if (!Number.isFinite(building.floorHeight) || building.floorHeight < LIMITS.minFloorHeight || building.floorHeight > LIMITS.maxFloorHeight) add('FLOOR_HEIGHT', 'building', 'Storey height must be between 2 and 5 m.', 'Enter a storey height between 2 and 5 m.')
  if (!Number.isFinite(building.wallThickness) || building.wallThickness < LIMITS.minWallThickness || building.wallThickness > LIMITS.maxWallThickness) add('WALL_THICKNESS', 'building', `Exterior wall thickness must be between ${LIMITS.minWallThickness} and ${LIMITS.maxWallThickness} m.`, 'Enter a wall thickness between 80 and 400 mm.')
  if (building.partitionThickness !== undefined && (!Number.isFinite(building.partitionThickness) || building.partitionThickness < LIMITS.minPartitionThickness || building.partitionThickness > LIMITS.maxPartitionThickness)) add('PARTITION_THICKNESS', 'building', `Partition thickness must be between ${LIMITS.minPartitionThickness} and ${LIMITS.maxPartitionThickness} m.`, 'Enter a partition thickness between 80 and 400 mm.')
  if (building.roof !== undefined) {
    if (building.roof === null || typeof building.roof !== 'object') add('ROOF', 'roof', 'The roof settings are unreadable.', 'Turn the roof back on and choose a flat slab with parapet.')
    else {
      if (!['flat-slab-with-parapet'].includes(building.roof.type)) add('ROOF_TYPE', 'roof', 'This roof type is not modelled.', 'Choose “Flat slab with parapet”.')
      if (typeof building.roof.visible !== 'boolean') add('ROOF_VISIBLE', 'roof', 'The roof visibility setting is unreadable.', 'Turn the roof on or off.')
    }
  }
  if (!Array.isArray(building.floors) || building.floors.length < 1 || building.floors.length > LIMITS.maxFloors) {
    add('FLOOR_COUNT', 'building', `A project must have between 1 and ${LIMITS.maxFloors} floors.`, 'Add or remove floors.')
  } else {
    const floorIds = new Set()
    for (const floor of building.floors) {
      if (!floor || typeof floor.id !== 'string' || floorIds.has(floor.id)) add('FLOOR_ID_DUPLICATE', floor?.id ?? 'floor', 'Two floors share the same identifier.', 'Re-import the project.')
      if (floor?.id) floorIds.add(floor.id)
      for (const floorIssue of floorValidityIssues(floor, building)) issues.push(floorIssue)
    }
  }
  if (building.stairs !== undefined) {
    if (!Array.isArray(building.stairs)) add('STAIRS', 'building', 'The stair list is unreadable.', 'Re-import the project.')
    else {
      for (const stair of building.stairs) {
        const valid = stair && typeof stair.id === 'string' && Number.isFinite(stair.x) && Number.isFinite(stair.z) && Number.isFinite(stair.width) && Number.isFinite(stair.length) &&
          stair.width > 0 && stair.length > 0 && stair.x >= -EPS && stair.z >= -EPS && stair.x + stair.length <= building.width + EPS && stair.z + stair.width <= building.depth + EPS &&
          Array.isArray(building.floors) && building.floors.some(floor => floor.id === stair.fromFloorId) && building.floors.some(floor => floor.id === stair.toFloorId)
        if (!valid) add('STAIR_INVALID', stair?.id ?? 'stair', 'A stair is not positioned inside the building or does not connect two floors.', 'Delete it and add the floor again from a template.')
      }
    }
  }
  const materialPositions = { exterior: 'exterior-finish', interior: 'interior-finish', roof: 'roof', floor: 'floor-structure' }
  if (!project.materials || typeof project.materials !== 'object') add('MATERIALS', 'building', 'The material selections are missing.', 'Choose materials in the building properties.')
  else {
    for (const [key, element] of Object.entries(materialPositions)) {
      if (!isMaterialAllowed(project.materials[key], element)) {
        add('MATERIAL_NOT_ALLOWED', `material-${key}`, `“${MATERIALS[project.materials[key]]?.name ?? project.materials[key] ?? 'Nothing'}” cannot be used for ${key === 'floor' ? 'the floor structure' : key === 'exterior' ? 'exterior walls' : key === 'interior' ? 'interior partitions' : 'the roof'}.`, 'Choose a material from the allowed list for that element.')
      }
    }
  }
  if (project.wallAssembly !== undefined) {
    const { exteriorCore, interiorCore } = project.wallAssembly ?? {}
    if (!isMaterialAllowed(exteriorCore, 'exterior-wall-core')) add('WALL_CORE_EXTERIOR', 'material-exterior', 'The exterior wall core material is not valid.', 'Choose brick, block or concrete for the exterior wall core.')
    if (!isMaterialAllowed(interiorCore, 'partition-core')) add('WALL_CORE_INTERIOR', 'material-interior', 'The partition core material is not valid.', 'Choose brick, block or concrete for the partition core.')
  }
  const rates = project.estimateRates
  if (!rates || typeof rates !== 'object') add('RATES', 'estimate', 'The rate table is missing.', 'Reset the rates to the library.')
  else {
    for (const key of RATE_KEYS) {
      if (rates[key] === undefined) continue
      if (key === 'contingencyPercent') {
        if (!Number.isFinite(rates[key]) || rates[key] < 0 || rates[key] > 50) add('CONTINGENCY_RATE', 'estimate', 'Contingency must be between 0 and 50 percent.', 'Enter a contingency from 0 to 50.')
      } else if (!validRate(rates[key])) add('TRADE_RATE', `rate-${key}`, `The ${key} rate must be between 0 and ${LIMITS.maxRate.toLocaleString('en-US')}.`, 'Enter a rate in that range.')
    }
    for (const kind of ['doors', 'windows']) {
      if (rates[kind] === undefined) continue
      for (const band of ['small', 'medium', 'large']) {
        const entry = rates[kind]?.[band]
        if (!entry || !validRate(entry.unit) || !validRate(entry.area)) add('BAND_RATE', `rate-${kind}-${band}`, `The ${band} ${kind} rates must be numbers between 0 and ${LIMITS.maxRate.toLocaleString('en-US')}.`, 'Enter both a per-item and a per-square-metre rate.')
      }
    }
  }
  if (!Number.isInteger(project.stage) || project.stage < 0 || project.stage > STAGES.length - 1) add('STAGE', 'project', `Construction stage must be a whole number from 0 to ${STAGES.length - 1}.`, 'Move the stage slider to a valid stage.')
  if (!project.brief || typeof project.brief.intent !== 'string' || typeof project.brief.notes !== 'string' || project.brief.notes.length > 4000) add('BRIEF', 'project', 'The project brief fields are invalid.', 'Shorten the notes or re-enter the intent.')
  return issues
}

export function isValidProjectDocument(project) {
  return validateProject(project).length === 0
}

// ---------------------------------------------------------------------------
// Design issues: connectivity, opening access, room rules, stairs (D3/D4/D7/D13)
// ---------------------------------------------------------------------------

function isCirculation(room) {
  return room.type === 'hall' || /hall|landing|lobby|corridor|stair/i.test(room.name)
}

function sharesEdge(a, b) {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const overlapZ = Math.min(a.z + a.depth, b.z + b.depth) - Math.max(a.z, b.z)
  const touchX = Math.abs(a.x + a.width - b.x) < 0.05 || Math.abs(b.x + b.width - a.x) < 0.05
  const touchZ = Math.abs(a.z + a.depth - b.z) < 0.05 || Math.abs(b.z + b.depth - a.z) < 0.05
  return (touchX && overlapZ > 0.5) || (touchZ && overlapX > 0.5)
}

export function validateDesignIssues(project) {
  const structural = validateProject(project)
  if (structural.length > 0) return structural
  const { building } = project
  const issues = []
  const adj = new Map()
  const ensure = id => { if (!adj.has(id)) adj.set(id, new Set()) }
  const link = (a, b) => { ensure(a); ensure(b); adj.get(a).add(b); adj.get(b).add(a) }
  ensure('EXTERIOR')
  const hasDoor = new Set()
  const directCirculation = new Set()
  const roomById = new Map()
  const floorByRoom = new Map()
  for (const floor of building.floors) for (const room of floor.rooms) { roomById.set(room.id, room); floorByRoom.set(room.id, floor) }

  building.floors.forEach((floor, floorIndex) => {
    const network = solveWallNetwork(floor, building)
    const wallsById = new Map(network.walls.map(wall => [wall.id, wall]))
    for (const room of floor.rooms) ensure(room.id)

    for (const raw of floor.openings) {
      const opening = normalizeOpening(raw, building)
      if (opening.kind !== 'door') continue
      const wall = wallsById.get(opening.hostWallId)
      if (!wall) continue
      const rooms = roomsBorderingWallOpening(floor, wall, opening, building)
      if (wall.exterior) {
        for (const room of rooms) {
          link('EXTERIOR', room.id)
          hasDoor.add(room.id)
          if (floorIndex === 0) directCirculation.add(room.id)
        }
        continue
      }
      if (rooms.length === 2) {
        const [a, b] = rooms
        link(a.id, b.id)
        hasDoor.add(a.id)
        hasDoor.add(b.id)
        if (isCirculation(a)) directCirculation.add(b.id)
        if (isCirculation(b)) directCirculation.add(a.id)
        const pair = [a.type, b.type]
        if (pair.includes('bathroom') && pair.includes('kitchen')) {
          issues.push(issue('WET_OPENING_TO_KITCHEN', 'error', opening.id, 'This door opens directly between the bathroom and the kitchen.', 'Move the door so the bathroom opens off the hall or landing instead.'))
        }
      } else if (rooms.length === 1) {
        hasDoor.add(rooms[0].id)
      }
    }

    for (const room of floor.rooms) {
      const rules = ROOM_RULES[room.type]
      const breakdown = computeRoomAreaBreakdown(room, floor, building)
      const label = `${room.name} (${floor.name} floor)`
      if (breakdown.netArea + 0.005 < rules.minArea) {
        issues.push(issue('ROOM_MIN_AREA', 'error', room.id, `${label} is ${breakdown.netArea.toFixed(1)} m² net; a ${rules.label.toLowerCase()} needs at least ${rules.minArea} m².`, `Enlarge it to at least ${rules.minArea} m² net, or change its room type.`))
      }
      const minDim = Math.min(breakdown.internalWidth, breakdown.internalDepth)
      if (minDim + 0.005 < rules.minDimension) {
        issues.push(issue('ROOM_MIN_DIMENSION', 'error', room.id, `${label} is ${minDim.toFixed(2)} m wide at its narrowest; a ${rules.label.toLowerCase()} needs at least ${rules.minDimension} m.`, `Make that side at least ${rules.minDimension} m wider.`))
      }
      if (rules.ventilationRatio > 0) {
        const windowArea = windowAreaForRoom(room, floor, network, building)
        const needed = rules.ventilationRatio * breakdown.netArea
        if (windowArea + 0.005 < needed) {
          const message = windowArea <= 0
            ? `${room.name} has no window. It needs at least ${needed.toFixed(2)} m² of window for ${Math.round(rules.ventilationRatio * 100)}% ventilation.`
            : `${room.name} has ${windowArea.toFixed(2)} m² of window; it needs at least ${needed.toFixed(2)} m² for ${Math.round(rules.ventilationRatio * 100)}% ventilation.`
          issues.push(issue('ROOM_VENTILATION', rules.ventilationSeverity, room.id, message, `Place a larger window on an outside wall of ${room.name}, at least ${needed.toFixed(2)} m².`))
        }
      }
    }

    const kitchens = floor.rooms.filter(room => room.type === 'kitchen')
    const dining = floor.rooms.filter(room => room.type === 'living')
    if (kitchens.length > 0 && dining.length > 0) {
      for (const kitchen of kitchens) {
        if (!dining.some(room => room.id !== kitchen.id && sharesEdge(kitchen, room))) {
          issues.push(issue('KITCHEN_NOT_NEAR_DINING', 'warning', kitchen.id, `${kitchen.name} is not next to a living or dining space on the ${floor.name} floor.`, 'Move the kitchen beside the living or dining room if you want a short serving route.'))
        }
      }
    }
  })

  // Stairs connect floors and floors above ground need one arriving from below.
  for (const stair of building.stairs ?? []) {
    const fromFloor = building.floors.find(floor => floor.id === stair.fromFloorId)
    const toFloor = building.floors.find(floor => floor.id === stair.toFloorId)
    if (!fromFloor || !toFloor) continue
    const cx = stair.x + stair.length / 2
    const cz = stair.z + stair.width / 2
    const fromRoom = fromFloor.rooms.find(room => cx >= room.x && cx <= room.x + room.width && cz >= room.z && cz <= room.z + room.depth)
    const toRoom = toFloor.rooms.find(room => cx >= room.x && cx <= room.x + room.width && cz >= room.z && cz <= room.z + room.depth)
    if (fromRoom && toRoom) link(fromRoom.id, toRoom.id)
  }
  building.floors.forEach((floor, floorIndex) => {
    if (floorIndex === 0) return
    const stair = (building.stairs ?? []).find(item => item.toFloorId === floor.id)
    if (!stair) {
      issues.push(issue('STAIR_MISSING', 'error', floor.id, `${floor.name} floor cannot be reached by stair. No stair connects it to the floor below.`, `Add a floor from a template, or place a stair in the ${building.floors[floorIndex - 1].name} floor hall.`))
    }
  })

  const visited = new Set(['EXTERIOR'])
  const queue = ['EXTERIOR']
  while (queue.length > 0) {
    const current = queue.shift()
    for (const nextId of adj.get(current) ?? []) {
      if (!visited.has(nextId)) { visited.add(nextId); queue.push(nextId) }
    }
  }

  for (const floor of building.floors) {
    for (const room of floor.rooms) {
      const label = `${room.name} (${floor.name} floor)`
      const circulation = isCirculation(room)
      if (!circulation && !hasDoor.has(room.id)) {
        issues.push(issue('ROOM_UNREACHABLE', 'error', room.id, `${room.name} has no door.`, `Select “Place door” and click a wall or partition that borders ${room.name}.`))
        continue
      }
      if (!visited.has(room.id)) {
        issues.push(issue('ROOM_DISCONNECTED', 'error', room.id, `${label} cannot be reached from the main entrance.`, floor.rooms && building.floors.indexOf(floor) > 0 ? `Connect ${room.name} by a door to the landing and make sure a stair reaches this floor.` : `Connect ${room.name} by a door to a hall or a room that leads to the entrance.`))
        continue
      }
      if (!circulation && ['bedroom', 'kitchen', 'bathroom'].includes(room.type) && !directCirculation.has(room.id)) {
        issues.push(issue('ROOM_NOT_FROM_CIRCULATION', 'error', room.id, `${label} is only reached through another room.`, `Give ${room.name} its own door from the hall or landing.`))
      }
    }
  }
  return issues
}

// ---------------------------------------------------------------------------
// Quantity take-off (D1/D2/D8)
// ---------------------------------------------------------------------------

function openingVolume(opening, wall, building) {
  return opening.width * opening.height * (wall?.thickness ?? getExteriorWallThickness(building))
}

export function computeModelQuantities(project) {
  const building = project.building
  const tExt = getExteriorWallThickness(building)
  const tInt = getPartitionThickness(building)
  const outerFinish = MATERIALS[project.materials?.exterior] ?? MATERIALS.plaster
  const innerFinish = MATERIALS[project.materials?.interior] ?? MATERIALS.plaster
  const extCoreMaterial = MATERIALS[project.wallAssembly?.exteriorCore] ?? MATERIALS.brick
  const intCoreMaterial = MATERIALS[project.wallAssembly?.interiorCore] ?? MATERIALS.brick
  const extCoreThickness = Math.max(0.02, tExt - outerFinish.thickness - innerFinish.thickness)
  const intCoreThickness = Math.max(0.02, tInt - 2 * innerFinish.thickness)

  const floors = building.floors.map(floor => {
    const network = solveWallNetwork(floor, building)
    const walls = network.walls
    const wallMap = new Map(walls.map(wall => [wall.id, wall]))
    const exteriorWalls = walls.filter(wall => wall.exterior)
    const interiorWalls = walls.filter(wall => !wall.exterior)
    const exteriorLength = exteriorWalls.reduce((sum, wall) => sum + Math.max(0, wall.end - wall.start), 0)
    const partitionLength = interiorWalls.reduce((sum, wall) => sum + Math.max(0, wall.end - wall.start), 0)
    const exteriorWallGrossArea = exteriorLength * building.floorHeight
    const partitionGrossArea = partitionLength * building.floorHeight
    const normalized = (floor.openings ?? []).map(raw => normalizeOpening(raw, building))
    const extOpenings = normalized.filter(opening => wallMap.get(opening.hostWallId)?.exterior)
    const intOpenings = normalized.filter(opening => { const wall = wallMap.get(opening.hostWallId); return wall && !wall.exterior })
    const extOpeningArea = extOpenings.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const intOpeningArea = intOpenings.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const doors = normalized.filter(opening => opening.kind === 'door')
    const windows = normalized.filter(opening => opening.kind === 'window')
    const doorArea = doors.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const windowArea = windows.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const doorVolume = doors.reduce((sum, opening) => sum + openingVolume(opening, wallMap.get(opening.hostWallId), building), 0)
    const windowVolume = windows.reduce((sum, opening) => sum + openingVolume(opening, wallMap.get(opening.hostWallId), building), 0)

    const exteriorWallNetArea = Math.max(0, exteriorWallGrossArea - extOpeningArea)
    const exteriorWallVolume = exteriorWallNetArea * tExt
    const exteriorCoreVolume = exteriorWallNetArea * extCoreThickness
    const partitionNetArea = Math.max(0, partitionGrossArea - intOpeningArea)
    const partitionVolume = partitionNetArea * tInt
    const partitionCoreVolume = partitionNetArea * intCoreThickness

    const breakdowns = floor.rooms.map(room => computeRoomAreaBreakdown(room, floor, building))
    const roomFloorArea = breakdowns.reduce((sum, item) => sum + item.netArea, 0)
    const voidArea = (floor.voids ?? []).reduce((sum, item) => sum + item.width * item.depth, 0)
    const slabArea = Math.max(0, building.width * building.depth - voidArea)
    const slabVolume = slabArea * LIMITS.slabThickness
    const rawPerimeter = breakdowns.reduce((sum, item) => sum + 2 * (item.internalWidth + item.internalDepth), 0)
    const doorPerimeterDeduction = doors.reduce((sum, door) => {
      const host = wallMap.get(door.hostWallId)
      return sum + (host?.exterior ? door.width : door.width * 2)
    }, 0)
    const skirtingLength = Math.max(0, rawPerimeter - doorPerimeterDeduction)
    const externalFinishArea = exteriorWallNetArea
    const internalWallFinishArea = exteriorWallNetArea + 2 * partitionNetArea

    return {
      floorId: floor.id, floorName: floor.name,
      exteriorWallGrossArea, exteriorWallNetArea, exteriorWallVolume, exteriorCoreVolume,
      partitionLength, partitionGrossArea, partitionNetArea, partitionVolume, partitionCoreVolume,
      doorCount: doors.length, doorArea, doorVolume,
      windowCount: windows.length, windowArea, windowVolume,
      openingAreaDeducted: doorArea + windowArea,
      slabArea, slabVolume, voidArea,
      roomFloorArea, ceilingArea: roomFloorArea, skirtingLength,
      externalFinishArea, internalWallFinishArea,
      extOpeningArea, intOpeningArea
    }
  })

  const sumKey = key => floors.reduce((sum, floor) => sum + floor[key], 0)
  const roof = computeRoof(project)
  const roofArea = roof.width * roof.depth
  const substructureArea = (building.width + 0.25) * (building.depth + 0.25)
  const roomCount = building.floors.reduce((sum, floor) => sum + floor.rooms.length, 0)
  const fixtureCount = building.floors.reduce((sum, floor) => sum + floor.rooms.reduce((total, room) => total + (ROOM_RULES[room.type]?.fixtures.length ?? 0), 0), 0)

  return {
    floors,
    totals: {
      exteriorWallGrossArea: sumKey('exteriorWallGrossArea'),
      exteriorWallNetArea: sumKey('exteriorWallNetArea'),
      exteriorWallVolume: sumKey('exteriorWallVolume'),
      exteriorCoreVolume: sumKey('exteriorCoreVolume'),
      partitionLength: sumKey('partitionLength'),
      partitionGrossArea: sumKey('partitionGrossArea'),
      partitionNetArea: sumKey('partitionNetArea'),
      partitionVolume: sumKey('partitionVolume'),
      partitionCoreVolume: sumKey('partitionCoreVolume'),
      doorCount: sumKey('doorCount'), doorArea: sumKey('doorArea'), doorVolume: sumKey('doorVolume'),
      windowCount: sumKey('windowCount'), windowArea: sumKey('windowArea'), windowVolume: sumKey('windowVolume'),
      openingAreaDeducted: sumKey('openingAreaDeducted'),
      slabArea: sumKey('slabArea'), slabVolume: sumKey('slabVolume'), voidArea: sumKey('voidArea'),
      roomFloorArea: sumKey('roomFloorArea'), ceilingArea: sumKey('ceilingArea'), skirtingLength: sumKey('skirtingLength'),
      externalFinishArea: sumKey('externalFinishArea'), internalWallFinishArea: sumKey('internalWallFinishArea'),
      substructureArea, substructureVolume: substructureArea * LIMITS.foundationThickness,
      roofArea, roofVolume: roofArea * roof.thickness,
      roomCount, fixtureCount,
      extCoreThickness, intCoreThickness
    }
  }
}

const round2 = value => Math.round(value * 100) / 100

export function estimateProject(project) {
  const quantities = computeModelQuantities(project)
  const totals = quantities.totals
  const rates = getEffectiveRates(project.estimateRates)
  const currency = project.currency ?? 'PKR'
  const outerFinish = MATERIALS[project.materials.exterior] ?? MATERIALS.plaster
  const innerFinish = MATERIALS[project.materials.interior] ?? MATERIALS.plaster
  const extCore = MATERIALS[project.wallAssembly?.exteriorCore] ?? MATERIALS.brick
  const intCore = MATERIALS[project.wallAssembly?.interiorCore] ?? MATERIALS.brick
  const floorStructure = MATERIALS[project.materials.floor] ?? MATERIALS.concrete
  const roofMaterial = MATERIALS[project.materials.roof] ?? MATERIALS.slate
  const lines = []

  const addLine = ({ id, trade, description, element, quantity, unit, rate, source = 'model', highlightTarget, rateKey = null }) => {
    const amount = round2(quantity * rate)
    lines.push({ id, trade, description, label: description, element, quantity: round2(quantity), unit, rate, rateKey, amount, total: amount, source, highlightTarget })
  }

  addLine({ id: 'substructure-foundation', trade: 'substructure', description: 'Foundation concrete bed (plinth footing pad)', element: 'IfcSlab', quantity: totals.substructureVolume, unit: 'm³', rate: rates.substructure, highlightTarget: 'foundation' })
  addLine({ id: 'structure-slabs', trade: 'structure', description: `Floor slabs and stair voids (${floorStructure.name}${totals.voidArea > 0 ? `, ${totals.voidArea.toFixed(2)} m² void deducted` : ''})`, element: 'IfcSlab', quantity: totals.slabVolume, unit: 'm³', rate: rates.slabs + floorStructure.costRate, highlightTarget: 'slabs' })
  addLine({ id: 'masonry-exterior', trade: 'masonry', description: `Exterior wall core — ${extCore.name}, ${Math.round(totals.extCoreThickness * 1000)} mm core, net of openings`, element: 'IfcWall', quantity: totals.exteriorCoreVolume, unit: 'm³', rate: rates.exteriorMasonry + extCore.costRate, highlightTarget: 'exterior-walls' })
  addLine({ id: 'masonry-partitions', trade: 'masonry', description: `Interior partition core — ${intCore.name}, ${Math.round(totals.intCoreThickness * 1000)} mm core, ${totals.partitionLength.toFixed(1)} m long`, element: 'IfcWall', quantity: totals.partitionCoreVolume, unit: 'm³', rate: rates.partitionMasonry + intCore.costRate, highlightTarget: 'partitions' })

  const banded = { doors: { small: [], medium: [], large: [] }, windows: { small: [], medium: [], large: [] } }
  for (const floor of project.building.floors) {
    for (const raw of floor.openings) {
      const opening = normalizeOpening(raw, project.building)
      banded[opening.kind === 'door' ? 'doors' : 'windows'][openingBand(opening.kind, opening.width, opening.height)].push(opening)
    }
  }
  for (const kind of ['doors', 'windows']) {
    const singular = kind === 'doors' ? 'door' : 'window'
    const element = kind === 'doors' ? 'IfcDoor' : 'IfcWindow'
    for (const band of ['small', 'medium', 'large']) {
      const group = banded[kind][band]
      if (group.length === 0) continue
      const bandRates = rates[kind][band]
      const totalArea = group.reduce((sum, opening) => sum + opening.width * opening.height, 0)
      addLine({ id: `openings-${kind}-${band}-unit`, trade: 'openings', description: `${kind === 'doors' ? 'Doors' : 'Windows'} — ${band} (${group.length} off, ${bandRates.unit} per item + supply)`, element, quantity: group.length, unit: 'items', rate: bandRates.unit, highlightTarget: kind, rateKey: `${kind}.${band}.unit` })
      addLine({ id: `openings-${kind}-${band}-area`, trade: 'openings', description: `${kind === 'doors' ? 'Door leaves / frames' : 'Window glazing / frames'} — ${band} band, total ${totalArea.toFixed(2)} m²`, element, quantity: totalArea, unit: 'm²', rate: bandRates.area, highlightTarget: kind, rateKey: `${kind}.${band}.area` })
    }
  }

  addLine({ id: 'finishes-external', trade: 'finishes', description: `External wall finish (${outerFinish.name}, net of openings)`, element: 'IfcWall', quantity: totals.externalFinishArea, unit: 'm²', rate: rates.externalFinish + outerFinish.costRate, highlightTarget: 'exterior-walls' })
  addLine({ id: 'finishes-internal-walls', trade: 'finishes', description: `Internal wall and partition finish (${innerFinish.name})`, element: 'IfcWall', quantity: totals.internalWallFinishArea, unit: 'm²', rate: rates.internalWallFinish + innerFinish.costRate, highlightTarget: 'partitions' })

  const floorFinishAreas = new Map()
  for (const floor of project.building.floors) {
    for (const room of floor.rooms) {
      const area = computeRoomAreaBreakdown(room, floor, project.building).netArea
      floorFinishAreas.set(room.material, (floorFinishAreas.get(room.material) ?? 0) + area)
    }
  }
  for (const [materialId, area] of [...floorFinishAreas.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const material = MATERIALS[materialId]
    if (!material || area <= 0) continue
    addLine({ id: `finishes-floor-${materialId}`, trade: 'finishes', description: `Room floor finish — ${material.name}`, element: 'IfcSpace', quantity: area, unit: 'm²', rate: rates.floorFinish + material.costRate, highlightTarget: 'rooms' })
  }
  addLine({ id: 'finishes-ceilings', trade: 'finishes', description: `Room ceiling finish (${innerFinish.name})`, element: 'IfcSpace', quantity: totals.ceilingArea, unit: 'm²', rate: rates.ceilingFinish + innerFinish.costRate, highlightTarget: 'rooms' })
  addLine({ id: 'finishes-skirting', trade: 'finishes', description: 'Room perimeter skirting (net of doors)', element: 'IfcSpace', quantity: totals.skirtingLength, unit: 'm', rate: rates.skirting, highlightTarget: 'rooms' })
  if (totals.fixtureCount > 0) {
    addLine({ id: 'finishes-fixtures', trade: 'finishes', description: 'Sanitary and kitchen fixtures (allowance counted from room rules)', element: 'IfcSpace', quantity: totals.fixtureCount, unit: 'items', rate: rates.fixtureUnit, source: 'allowance', highlightTarget: 'rooms' })
  }
  addLine({ id: 'roof-slab', trade: 'roof', description: `Roof — flat slab with parapet (${roofMaterial.name})`, element: 'IfcRoof', quantity: totals.roofArea, unit: 'm²', rate: rates.roof + roofMaterial.costRate, highlightTarget: 'roof' })
  addLine({ id: 'services-allowance', trade: 'services', description: 'MEP and building services (not modelled — excluded)', element: 'Not modelled', quantity: 0, unit: 'allowance', rate: 0, source: 'allowance', highlightTarget: 'none' })

  const subtotal = round2(lines.reduce((sum, line) => sum + line.amount, 0))
  const contingency = round2(subtotal * rates.contingencyPercent / 100)
  const total = round2(subtotal + contingency)
  const coveredArea = project.building.width * project.building.depth * project.building.floors.length
  return {
    lines, subtotal, contingency, total,
    unit: currency,
    currency,
    quantities,
    contingencyPercent: rates.contingencyPercent,
    costPerSqm: coveredArea > 0 ? round2(total / coveredArea) : null,
    costPerRoom: totals.roomCount > 0 ? round2(total / totals.roomCount) : null,
    lineAmountSum: round2(lines.reduce((sum, line) => sum + line.amount, 0))
  }
}

// ---------------------------------------------------------------------------
// Stages (D12)
// ---------------------------------------------------------------------------

export function getStageVisibility(stage) {
  if (!Number.isInteger(stage) || stage < 0 || stage > STAGES.length - 1) throw new RangeError(`Stage must be between 0 and ${STAGES.length - 1}.`)
  return {
    site: true,
    foundation: stage >= 1,
    slabs: stage >= 2,
    stairs: stage >= 2,
    exteriorWalls: stage >= 3,
    roof: stage >= 3,
    partitions: stage >= 4,
    junctions: stage >= 4,
    openings: stage >= 5,
    finishes: stage >= 5
  }
}

export function countStageElements(project) {
  const building = project.building
  const roof = computeRoof(project)
  let interiorWalls = 0
  let junctions = 0
  let openings = 0
  let rooms = 0
  let fixtures = 0
  for (const floor of building.floors) {
    const network = solveWallNetwork(floor, building)
    interiorWalls += network.walls.filter(wall => !wall.exterior).length
    junctions += network.junctions.length
    openings += floor.openings.length
    rooms += floor.rooms.length
    fixtures += floor.rooms.reduce((sum, room) => sum + (ROOM_RULES[room.type]?.fixtures.length ?? 0), 0)
  }
  const counts = [
    0,
    1,
    building.floors.length + (building.stairs?.length ?? 0),
    4 * building.floors.length + (roof.visible ? 1 : 0),
    interiorWalls + junctions,
    openings + rooms + fixtures
  ]
  let cumulative = 0
  const stages = STAGES.map((stage, index) => {
    cumulative += counts[index]
    return { ...stage, count: counts[index], cumulative }
  })
  return { stages, total: cumulative }
}

// ---------------------------------------------------------------------------
// Import / export, v2 → v3 migration, quarantine, storage (D10)
// ---------------------------------------------------------------------------

export function exportProjectDocument(project, estimate) {
  return {
    format: 'rehan-construction-project',
    schemaVersion: DESIGN_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    project: structuredClone(project),
    ...(estimate ? { estimate } : {})
  }
}

const LEGACY_MATERIAL_MAP = {
  exterior: { plaster: 'plaster', brick: 'brick', timber: 'plaster', concrete: 'concrete', glass: 'plaster', slate: 'slate' },
  interior: { plaster: 'plaster', brick: 'brick', timber: 'plaster', concrete: 'plaster', glass: 'gypsum', slate: 'gypsum' },
  roof: { plaster: 'concrete', brick: 'brick', timber: 'concrete', concrete: 'concrete', glass: 'slate', slate: 'slate' },
  floor: { plaster: 'concrete', brick: 'concrete', timber: 'concrete', concrete: 'concrete', glass: 'concrete', slate: 'concrete' },
  room: { plaster: 'terrazzo', brick: 'tile', timber: 'timber', concrete: 'concrete', glass: 'tile', slate: 'tile' }
}

const LEGACY_STAGE_MAP = [1, 2, 4, 3, 5]

export function migrateProjectDocument(input) {
  const report = []
  const rejected = []
  let payload = input
  if (payload && typeof payload === 'object' && !Array.isArray(payload) && payload.format === 'rehan-construction-project' && payload.project) payload = payload.project
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    const reason = 'The file does not contain a project.'
    return { ok: false, project: null, fromVersion: null, migrated: false, report: [reason], rejected: [{ record: input, reason }] }
  }
  if (payload.schemaVersion === DESIGN_SCHEMA_VERSION) {
    const issues = validateProject(payload)
    if (issues.length > 0) {
      const reason = issues[0].message
      return { ok: false, project: null, fromVersion: DESIGN_SCHEMA_VERSION, migrated: false, report: issues.map(formatIssue), rejected: [{ record: payload, reason }] }
    }
    return { ok: true, project: structuredClone(payload), fromVersion: DESIGN_SCHEMA_VERSION, migrated: false, report: [`Format version ${DESIGN_SCHEMA_VERSION} — opened without conversion.`], rejected: [] }
  }
  if ([3, 4, 5, 6].includes(payload.schemaVersion)) {
    const fromVersion = payload.schemaVersion
    const next = structuredClone(payload)
    next.schemaVersion = DESIGN_SCHEMA_VERSION
    if (next.building) refreshDerivedProject(next)
    const issues = validateProject(next)
    if (issues.length > 0) {
      const reason = issues[0].message
      return { ok: false, project: null, fromVersion, migrated: false, report: issues.map(formatIssue), rejected: [{ record: payload, reason }] }
    }
    return {
      ok: true,
      project: next,
      fromVersion,
      migrated: true,
      report: [`Format version ${fromVersion} project upgraded to version ${DESIGN_SCHEMA_VERSION}. The architectural, structural, MEP, documentation, quality, interoperability, 3D, collaboration and experience models were generated without changing the plan.`],
      rejected: []
    }
  }
  if (payload.schemaVersion !== 2) {
    const reason = `This file uses format version ${payload.schemaVersion ?? 'unknown'}. This workspace can open version 2, 3, 4, 5, 6 or 7 files.`
    return { ok: false, project: null, fromVersion: payload.schemaVersion ?? null, migrated: false, report: [reason], rejected: [{ record: payload, reason }] }
  }

  const next = structuredClone(payload)
  next.schemaVersion = DESIGN_SCHEMA_VERSION
  next.currency = 'PKR'
  delete next.templateId
  const legacyMaterials = next.materials ?? {}
  next.materials = {
    exterior: LEGACY_MATERIAL_MAP.exterior[legacyMaterials.exterior] ?? 'plaster',
    interior: LEGACY_MATERIAL_MAP.interior[legacyMaterials.interior] ?? 'plaster',
    roof: LEGACY_MATERIAL_MAP.roof[legacyMaterials.roof] ?? 'slate',
    floor: LEGACY_MATERIAL_MAP.floor[legacyMaterials.floor] ?? 'concrete'
  }
  if (legacyMaterials.exterior === 'glass') report.push('The glass exterior wall material was replaced with cement plaster because glass cannot be a wall finish.')
  if (legacyMaterials.roof === 'glass') report.push('The glass roof material was replaced with slate because glass cannot be a roof covering.')
  next.wallAssembly = { exteriorCore: 'brick', interiorCore: 'brick' }
  next.building.roof = { visible: true, type: 'flat-slab-with-parapet' }
  next.building.stairs = Array.isArray(next.building.stairs) ? next.building.stairs.filter(stair => stair && stair.fromFloorId && stair.toFloorId) : []
  if (next.building.partitionThickness === undefined) delete next.building.partitionThickness

  const oldStage = Number.isInteger(next.stage) ? next.stage : 4
  next.stage = LEGACY_STAGE_MAP[Math.max(0, Math.min(4, oldStage))] ?? 5
  if (oldStage !== next.stage) report.push(`Construction stage was converted from the old 5-step scale (stage ${oldStage}) to the new 6-step scale (stage ${next.stage}).`)

  let repairedOpenings = 0
  let keptOpenings = 0
  for (const floor of next.building.floors) {
    if (!Array.isArray(floor.rooms)) floor.rooms = []
    if (!Array.isArray(floor.openings)) floor.openings = []
    if (!Array.isArray(floor.voids)) floor.voids = []
    for (const room of floor.rooms) {
      const mapped = LEGACY_MATERIAL_MAP.room[room.material] ?? 'terrazzo'
      const wet = room.type === 'bathroom' || room.type === 'kitchen'
      const finalMaterial = wet ? 'tile' : mapped
      if (finalMaterial !== room.material) {
        report.push(`Room “${room.name}” finish “${room.material ?? 'missing'}” was mapped to ${finalMaterial}.`)
        room.material = finalMaterial
      }
    }
    const network = solveWallNetwork(floor, next.building)
    const wallsById = new Map(network.walls.map(wall => [wall.id, wall]))
    const kept = []
    for (const raw of floor.openings) {
      const opening = normalizeOpening(raw, next.building)
      if (!opening.hostWallId && ['north', 'south', 'east', 'west'].includes(raw.side)) opening.hostWallId = `exterior-${raw.side}`
      let wall = wallsById.get(opening.hostWallId)
      if (!wall) {
        const reason = `An opening on the ${floor.name} floor was attached to a wall that no longer exists and could not be placed.`
        rejected.push({ record: raw, reason })
        report.push(reason)
        continue
      }
      const before = `${opening.width}/${opening.height}/${opening.sill}`
      if (opening.kind === 'door') {
        opening.width = Math.min(1.2, Math.max(0.75, Number(opening.width) || 0.9))
        opening.height = Math.min(2.4, Math.max(2.0, Number(opening.height) || 2.1))
        opening.sill = 0
        if (opening.isOpen === undefined) opening.isOpen = true
      } else {
        opening.width = Math.min(3.0, Math.max(0.45, Number(opening.width) || 1.2))
        opening.height = Math.min(2.0, Math.max(0.45, Number(opening.height) || 1.2))
        opening.sill = Math.min(1.5, Math.max(0.45, Number(opening.sill) || 0.9))
        const maxHeight = next.building.floorHeight - LIMITS.minLintel - opening.sill
        if (opening.height > maxHeight && maxHeight >= 0.45) opening.height = Math.floor(maxHeight * 100) / 100
        if (opening.sill + opening.height > next.building.floorHeight - LIMITS.minLintel) opening.sill = 0.45
      }
      opening.positionAlongWall = Number(opening.positionAlongWall)
      if (!Number.isFinite(opening.positionAlongWall)) opening.positionAlongWall = (wall.start + wall.end) / 2
      const width = opening.width
      const minPos = wall.start + LIMITS.minPier + width / 2
      const maxPos = wall.end - LIMITS.minPier - width / 2
      if (minPos > maxPos) {
        const reason = `A ${opening.kind} on the ${floor.name} floor is too wide for the wall section that remains after the upgrade and was quarantined.`
        rejected.push({ record: raw, reason })
        report.push(reason)
        continue
      }
      const preferred = Math.min(maxPos, Math.max(minPos, opening.positionAlongWall))
      const candidates = [preferred]
      for (let step = 0.05; step <= wall.end - wall.start; step += 0.05) {
        if (preferred - step >= minPos) candidates.push(preferred - step)
        if (preferred + step <= maxPos) candidates.push(preferred + step)
      }
      let placed = null
      for (const candidate of candidates) {
        const trial = { ...opening, positionAlongWall: Math.round(candidate * 1000) / 1000 }
        const issues = openingRuleIssues(trial, wall, floor, next.building, network, [...kept, trial], trial.id)
        if (issues.length === 0) { placed = trial; break }
      }
      if (!placed) {
        const reason = `A ${opening.kind} on the ${floor.name} floor could not be fitted to its wall with the current opening rules and was quarantined.`
        rejected.push({ record: raw, reason })
        report.push(reason)
        continue
      }
      if (`${placed.width}/${placed.height}/${placed.sill}` !== before) {
        repairedOpenings += 1
        report.push(`A ${placed.kind} on the ${floor.name} floor was adjusted to ${placed.width.toFixed(2)} × ${placed.height.toFixed(2)} m to meet the current opening rules.`)
      }
      if (Math.abs(placed.positionAlongWall - opening.positionAlongWall) > 0.001) {
        repairedOpenings += 1
        report.push(`A ${placed.kind} on the ${floor.name} floor was moved along its wall to keep ${LIMITS.minPier.toFixed(2)} m clear of corners and partitions.`)
      }
      kept.push(placed)
      keptOpenings += 1
    }
    floor.openings = kept
  }

  const oldRates = next.estimateRates ?? {}
  const effective = getEffectiveRates(oldRates)
  const migratedRates = {}
  for (const key of Object.keys(BASE_RATES)) migratedRates[key] = effective[key]
  migratedRates.contingencyPercent = effective.contingencyPercent
  migratedRates.doors = cloneBandRates(effective).doors
  migratedRates.windows = cloneBandRates(effective).windows
  next.estimateRates = migratedRates
  report.unshift('Format version 2 project upgraded to version 7. Rooms keep their plan positions; areas are measured to internal wall faces, and every derived model is generated from the upgraded plan.')
  report.push(`Openings: ${keptOpenings} kept, ${repairedOpenings} adjusted, ${rejected.length} quarantined. Rates now use PKR trade rates and door/window size bands.`)

  refreshDerivedProject(next)
  const issues = validateProject(next)
  if (issues.length > 0) {
    for (const item of issues) report.push(formatIssue(item))
    return { ok: false, project: null, fromVersion: 2, migrated: true, report, rejected: [...rejected, { record: payload, reason: issues[0].message }] }
  }
  return { ok: true, project: next, fromVersion: 2, migrated: true, report, rejected }
}

export function importProjectDocument(input) {
  return migrateProjectDocument(input)
}

export function describeStorageError(error) {
  const name = error?.name ?? ''
  const code = error?.code ?? error?.number ?? 0
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' || code === 22 || code === 1014 || /quota/i.test(error?.message ?? '')) {
    return 'This browser is out of local storage space, so the project was not saved. Export it as a JSON file, delete or archive an old project, then try again.'
  }
  return 'The project could not be saved in this browser. Export it as a JSON file to keep a copy, or check that browser storage is allowed for this site.'
}

export function saveProjectLibrary(projects, storage = globalThis.localStorage) {
  if (!Array.isArray(projects)) throw new RangeError('The project library is unreadable and was not saved.')
  for (const project of projects) {
    const issues = validateProject(project)
    if (issues.length > 0) throw new RangeError(`Project “${project?.name ?? 'unnamed'}” was not saved: ${formatIssue(issues[0])}`)
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: DESIGN_SCHEMA_VERSION, savedAt: new Date().toISOString(), projects }))
  } catch (error) {
    throw new RangeError(describeStorageError(error))
  }
}

function readQuarantine(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(REJECTED_KEY) ?? 'null')
    return Array.isArray(parsed?.items) ? parsed.items : []
  } catch { return [] }
}

function appendQuarantine(storage, records) {
  if (!records || records.length === 0) return
  const current = readQuarantine(storage)
  const additions = records.map(item => ({ record: item.record, reason: item.reason, at: new Date().toISOString() }))
  try {
    storage.setItem(REJECTED_KEY, JSON.stringify({ schemaVersion: DESIGN_SCHEMA_VERSION, items: [...current, ...additions].slice(-50) }))
  } catch { /* quarantine is best-effort; the user still sees the report */ }
}

export function getQuarantinedRecords(storage = globalThis.localStorage) {
  return readQuarantine(storage)
}

export function clearQuarantinedRecords(storage = globalThis.localStorage) {
  try { storage.removeItem(REJECTED_KEY) } catch { /* ignore */ }
}

export function loadProjectLibraryDetailed(storage = globalThis.localStorage) {
  const result = { projects: [], rejected: [], report: [], migratedFrom: null, source: null }
  let rawValue = null
  try {
    rawValue = storage.getItem(STORAGE_KEY)
    if (rawValue) result.source = STORAGE_KEY
    else {
      rawValue = storage.getItem(LEGACY_STORAGE_KEY)
      if (rawValue) result.source = LEGACY_STORAGE_KEY
      else {
        rawValue = storage.getItem(LEGACY_V2_STORAGE_KEY)
        if (rawValue) result.source = LEGACY_V2_STORAGE_KEY
        else {
          rawValue = storage.getItem(LEGACY_V3_STORAGE_KEY)
          if (rawValue) result.source = LEGACY_V3_STORAGE_KEY
          else {
            rawValue = storage.getItem(LEGACY_V4_STORAGE_KEY)
            if (rawValue) result.source = LEGACY_V4_STORAGE_KEY
            else { rawValue = storage.getItem(LEGACY_V5_STORAGE_KEY); if (rawValue) result.source = LEGACY_V5_STORAGE_KEY }
          }
        }
      }
    }
  } catch (error) {
    result.report.push(describeStorageError(error))
    return result
  }
  if (!rawValue) return result
  let parsed
  try { parsed = JSON.parse(rawValue) } catch {
    const record = { record: rawValue, reason: 'The saved project data is not valid JSON and could not be read.' }
    result.rejected.push(record)
    appendQuarantine(storage, [record])
    result.report.push(record.reason)
    return result
  }
  const records = Array.isArray(parsed?.projects) ? parsed.projects : (parsed && typeof parsed === 'object' ? [parsed] : [])
  for (const record of records) {
    const migrated = migrateProjectDocument(record)
    if (migrated.ok) {
      result.projects.push(migrated.project)
      if (migrated.migrated) { result.migratedFrom = migrated.fromVersion; result.report.push(...migrated.report) }
      if (migrated.rejected?.length) result.rejected.push(...migrated.rejected)
    } else {
      const reason = migrated.report[0] ?? 'The saved project could not be opened.'
      result.rejected.push({ record, reason })
      result.report.push(reason)
    }
  }
  if (result.rejected.length > 0) appendQuarantine(storage, result.rejected)
  if ((result.source === LEGACY_STORAGE_KEY || result.source === LEGACY_V2_STORAGE_KEY || result.source === LEGACY_V3_STORAGE_KEY || result.source === LEGACY_V4_STORAGE_KEY || result.source === LEGACY_V5_STORAGE_KEY) && result.projects.length > 0) {
    try { saveProjectLibrary(result.projects, storage) } catch { /* keep the legacy copy if the new one cannot be written */ }
  }
  return result
}

export function loadProjectLibrary(storage = globalThis.localStorage) {
  return loadProjectLibraryDetailed(storage).projects
}
