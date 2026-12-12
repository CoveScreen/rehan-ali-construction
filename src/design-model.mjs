export const DESIGN_SCHEMA_VERSION = 2
export const STORAGE_KEY = 'rehan-construction-projects-v2'

const MIN_WIDTH = 6
const MAX_WIDTH = 30
const MIN_DEPTH = 6
const MAX_DEPTH = 40
const MIN_ROOM_SIZE = 0.8
const MAX_FLOORS = 4
const MAX_ROOMS_PER_FLOOR = 40
const MIN_WALL_THICKNESS = 0.08
const MAX_WALL_THICKNESS = 0.4
const MIN_DEMO_RATE = 100
const MAX_DEMO_RATE = 10000

const materialColors = Object.freeze({
  plaster: '#d8d3c7',
  brick: '#a76e54',
  timber: '#b58c5a',
  concrete: '#a8aaa4',
  glass: '#8faeb3',
  slate: '#3e4943'
})

const roomColors = Object.freeze({
  bedroom: '#e8e4d9',
  living: '#e0e6dd',
  kitchen: '#ebe2d3',
  bathroom: '#dfe9e7',
  hall: '#edece5',
  office: '#e4e6ed',
  storage: '#e9e1dc',
  other: '#e9e9df'
})

function makeId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function createRooms(width, depth, bedroomCount = 4) {
  const privateWidth = width * 0.6
  const sharedWidth = width - privateWidth
  const rows = Math.ceil(bedroomCount / 2)
  const bedroomDepth = Math.min(depth * 0.62, (bedroomCount * 14) / privateWidth)
  const rowDepth = bedroomDepth / rows
  const columnWidth = privateWidth / 2
  const rooms = []

  for (let index = 0; index < bedroomCount; index += 1) {
    const row = Math.floor(index / 2)
    const column = index % 2
    rooms.push({
      id: makeId('room'),
      name: `Bedroom ${index + 1}`,
      type: 'bedroom',
      x: column * columnWidth,
      z: row * rowDepth,
      width: columnWidth,
      depth: rowDepth,
      material: 'plaster'
    })
  }

  const serviceDepth = depth - bedroomDepth
  const amenityDepth = serviceDepth * 0.28
  rooms.push(
    { id: makeId('room'), name: 'Bathroom', type: 'bathroom', x: 0, z: bedroomDepth, width: privateWidth / 2, depth: amenityDepth, material: 'concrete' },
    { id: makeId('room'), name: 'Flex space', type: 'office', x: privateWidth / 2, z: bedroomDepth, width: privateWidth / 2, depth: amenityDepth, material: 'timber' },
    { id: makeId('room'), name: 'Hall', type: 'hall', x: 0, z: bedroomDepth + amenityDepth, width: privateWidth, depth: serviceDepth - amenityDepth, material: 'plaster' },
    { id: makeId('room'), name: 'Living', type: 'living', x: privateWidth, z: 0, width: sharedWidth, depth: depth * 0.58, material: 'timber' },
    { id: makeId('room'), name: 'Kitchen', type: 'kitchen', x: privateWidth, z: depth * 0.58, width: sharedWidth, depth: depth * 0.42, material: 'concrete' }
  )

  return rooms
}

function createFloor(index, width, depth) {
  return {
    id: makeId('floor'),
    name: ['Ground', 'First', 'Second', 'Third'][index] ?? `Level ${index}`,
    elevation: index * 2.8,
    rooms: createRooms(width, depth),
    openings: index === 0
      ? [
          { id: makeId('opening'), kind: 'door', side: 'south', offset: width * 0.18, width: 0.95, height: 2.1, sill: 0 },
          { id: makeId('opening'), kind: 'window', side: 'south', offset: width * 0.52, width: 1.4, height: 1.2, sill: 0.9 },
          { id: makeId('opening'), kind: 'window', side: 'north', offset: width * 0.35, width: 1.5, height: 1.2, sill: 0.9 }
        ]
      : [
          { id: makeId('opening'), kind: 'window', side: 'south', offset: width * 0.32, width: 1.5, height: 1.2, sill: 0.9 },
          { id: makeId('opening'), kind: 'window', side: 'east', offset: depth * 0.38, width: 1.4, height: 1.2, sill: 0.9 }
        ]
  }
}

export function createDefaultProject(name = 'My project concept') {
  const width = 12
  const depth = 16
  const floors = [createFloor(0, width, depth), createFloor(1, width, depth)]
  return {
    schemaVersion: DESIGN_SCHEMA_VERSION,
    id: makeId('project'),
    name,
    updatedAt: new Date().toISOString(),
    units: 'm',
    building: { width, depth, floorHeight: 2.8, wallThickness: 0.18, floors },
    materials: { exterior: 'plaster', interior: 'plaster', roof: 'slate', floor: 'concrete' },
    estimateRates: { shell: 1500, openings: 250, finishes: 200, contingencyPercent: 10 },
    brief: { intent: 'Still exploring', notes: '' },
    stage: 4
  }
}

export function cloneProject(project, name = `${project.name} copy`) {
  if (!isValidProjectDocument(project)) throw new RangeError('Cannot duplicate an invalid project.')
  return {
    ...structuredClone(project),
    id: makeId('project'),
    name,
    updatedAt: new Date().toISOString()
  }
}

export function resizeBuilding(project, width, depth) {
  if (!Number.isFinite(width) || !Number.isFinite(depth) || width < MIN_WIDTH || width > MAX_WIDTH || depth < MIN_DEPTH || depth > MAX_DEPTH) {
    throw new RangeError('Building dimensions are outside the supported range.')
  }
  const widthScale = width / project.building.width
  const depthScale = depth / project.building.depth
  const next = structuredClone(project)
  next.building.width = width
  next.building.depth = depth
  for (const floor of next.building.floors) {
    for (const room of floor.rooms) {
      room.x *= widthScale
      room.width *= widthScale
      room.z *= depthScale
      room.depth *= depthScale
    }
    for (const opening of floor.openings) {
      opening.offset *= opening.side === 'north' || opening.side === 'south' ? widthScale : depthScale
    }
  }
  return touch(next)
}

export function setFloorCount(project, count) {
  if (!Number.isInteger(count) || count < 1 || count > MAX_FLOORS) throw new RangeError('Floor count must be between 1 and 4.')
  const next = structuredClone(project)
  while (next.building.floors.length < count) {
    next.building.floors.push(createFloor(next.building.floors.length, next.building.width, next.building.depth))
  }
  next.building.floors.length = count
  next.building.floors.forEach((floor, index) => {
    floor.name = ['Ground', 'First', 'Second', 'Third'][index]
    floor.elevation = index * next.building.floorHeight
  })
  return touch(next)
}

export function setFloorHeight(project, height) {
  if (!Number.isFinite(height) || height < 2 || height > 5) throw new RangeError('Storey height must be between 2 and 5 m.')
  const next = structuredClone(project)
  next.building.floorHeight = height
  next.building.floors.forEach((floor, index) => {
    floor.elevation = index * height
    for (const opening of floor.openings) {
      opening.height = Math.min(opening.height, height)
      opening.sill = Math.min(opening.sill, height - opening.height)
    }
  })
  return touch(next)
}

export function splitRoom(project, floorId, roomId) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const index = floor?.rooms.findIndex(item => item.id === roomId) ?? -1
  if (index < 0) throw new RangeError('Select a room to split.')
  if (floor.rooms.length >= MAX_ROOMS_PER_FLOOR) throw new RangeError('This floor already has the maximum room count.')
  const room = floor.rooms[index]
  if (Math.max(room.width, room.depth) < MIN_ROOM_SIZE * 2) throw new RangeError('The selected room is too small to split.')

  const splitWidth = room.width >= room.depth
  const original = {
    ...room,
    width: splitWidth ? room.width / 2 : room.width,
    depth: splitWidth ? room.depth : room.depth / 2
  }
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
  return touch(next)
}

export function updateRoom(project, floorId, roomId, changes) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const room = floor?.rooms.find(item => item.id === roomId)
  if (!room) throw new RangeError('Select a room to edit.')
  Object.assign(room, changes)
  if (!isValidFloor(floor, next.building)) throw new RangeError('Room edits must stay within the building and cannot overlap another room.')
  return touch(next)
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

function canMerge(a, b) {
  const epsilon = 0.001
  const verticalMatch = Math.abs(a.z - b.z) < epsilon && Math.abs(a.depth - b.depth) < epsilon
  const horizontalMatch = Math.abs(a.x - b.x) < epsilon && Math.abs(a.width - b.width) < epsilon
  const edgeMatch = Math.abs(a.x + a.width - b.x) < epsilon || Math.abs(b.x + b.width - a.x) < epsilon ||
    Math.abs(a.z + a.depth - b.z) < epsilon || Math.abs(b.z + b.depth - a.z) < epsilon
  return edgeMatch && (verticalMatch || horizontalMatch)
}

export function moveRoom(project, floorId, roomId, x, z) {
  return updateRoom(project, floorId, roomId, { x, z })
}

export function addOpening(project, floorId, kind, side, offset) {
  if (!['door', 'window'].includes(kind) || !['north', 'south', 'east', 'west'].includes(side)) {
    throw new RangeError('Choose a supported opening type and exterior wall.')
  }
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  if (!floor) throw new RangeError('Choose a floor for the opening.')
  const length = side === 'north' || side === 'south' ? next.building.width : next.building.depth
  const width = kind === 'door' ? 0.95 : 1.3
  const opening = {
    id: makeId('opening'),
    kind,
    side,
    offset: Math.max(width / 2, Math.min(length - width / 2, offset)),
    width,
    height: kind === 'door' ? 2.1 : 1.2,
    sill: kind === 'door' ? 0 : 0.9
  }
  floor.openings.push(opening)
  if (!isValidFloor(floor, next.building)) throw new RangeError('The opening overlaps another opening or does not fit on this exterior wall.')
  return touch(next)
}

export function updateOpening(project, floorId, openingId, changes) {
  const next = structuredClone(project)
  const floor = next.building.floors.find(item => item.id === floorId)
  const opening = floor?.openings.find(item => item.id === openingId)
  if (!opening) throw new RangeError('Select an opening to edit.')
  Object.assign(opening, changes)
  if (!isValidFloor(floor, next.building)) throw new RangeError('Opening must fit within its wall and cannot overlap another opening.')
  return touch(next)
}

export function removeItem(project, floorId, selected) {
  if (!selected) return project
  if (selected.kind === 'room') return removeRoom(project, floorId, selected.id)
  if (selected.kind === 'opening') {
    const next = structuredClone(project)
    const floor = next.building.floors.find(item => item.id === floorId)
    floor.openings = floor.openings.filter(item => item.id !== selected.id)
    return touch(next)
  }
  throw new RangeError('Select a room or opening to remove.')
}

export function setBedrooms(project, count) {
  if (!Number.isInteger(count) || count < 1 || count > 8) throw new RangeError('Bedroom count must be between 1 and 8.')
  const next = structuredClone(project)
  for (const floor of next.building.floors) floor.rooms = createRooms(next.building.width, next.building.depth, count)
  return touch(next)
}

export function deriveWallSegments(floor, building) {
  const horizontal = new Map()
  const vertical = new Map()
  const addInterval = (map, coordinate, start, end) => {
    if (end - start < 0.001) return
    const key = Math.round(coordinate * 1000) / 1000
    if (!map.has(key)) map.set(key, [])
    map.get(key).push([Math.min(start, end), Math.max(start, end)])
  }

  for (const room of floor.rooms) {
    if (room.z > 0.001) addInterval(horizontal, room.z, room.x, room.x + room.width)
    if (room.z + room.depth < building.depth - 0.001) addInterval(horizontal, room.z + room.depth, room.x, room.x + room.width)
    if (room.x > 0.001) addInterval(vertical, room.x, room.z, room.z + room.depth)
    if (room.x + room.width < building.width - 0.001) addInterval(vertical, room.x + room.width, room.z, room.z + room.depth)
  }

  const merge = (map, axis) => {
    const segments = []
    for (const [coordinate, intervals] of map) {
      intervals.sort((a, b) => a[0] - b[0])
      let [start, end] = intervals[0] ?? []
      for (const interval of intervals.slice(1)) {
        if (interval[0] <= end + 0.001) end = Math.max(end, interval[1])
        else {
          segments.push({ axis, coordinate, start, end })
          ;[start, end] = interval
        }
      }
      if (start !== undefined) segments.push({ axis, coordinate, start, end })
    }
    return segments
  }

  return [
    { axis: 'horizontal', coordinate: 0, start: 0, end: building.width, exterior: true, side: 'north' },
    { axis: 'horizontal', coordinate: building.depth, start: 0, end: building.width, exterior: true, side: 'south' },
    { axis: 'vertical', coordinate: 0, start: 0, end: building.depth, exterior: true, side: 'west' },
    { axis: 'vertical', coordinate: building.width, start: 0, end: building.depth, exterior: true, side: 'east' },
    ...merge(horizontal, 'horizontal'),
    ...merge(vertical, 'vertical')
  ].map((wall, index) => ({ ...wall, id: wall.side ? `exterior-${wall.side}` : `partition-${index}` }))
}

export function estimateProject(project) {
  if (!isValidProjectDocument(project)) throw new RangeError('Cannot estimate an invalid project.')
  const { building, estimateRates, materials } = project
  const footprint = building.width * building.depth
  const grossArea = footprint * building.floors.length
  const openings = building.floors.reduce((sum, floor) => sum + floor.openings.length, 0)
  const perimeter = 2 * (building.width + building.depth)
  const wallArea = perimeter * building.floorHeight * building.floors.length
  const lines = [
    { id: 'shell', label: 'Illustrative gross floor area / shell', quantity: grossArea, unit: 'm²', rate: estimateRates.shell, total: grossArea * estimateRates.shell },
    { id: 'openings', label: 'Illustrative doors and windows', quantity: openings, unit: 'items', rate: estimateRates.openings, total: openings * estimateRates.openings },
    { id: 'finishes', label: `Illustrative exterior ${materials.exterior} wall finishes`, quantity: wallArea, unit: 'm²', rate: estimateRates.finishes, total: wallArea * estimateRates.finishes }
  ]
  const subtotal = lines.reduce((sum, item) => sum + item.total, 0)
  const contingency = subtotal * estimateRates.contingencyPercent / 100
  return { lines, subtotal, contingency, total: subtotal + contingency, unit: 'unitless demo units' }
}

export function getStageVisibility(stage) {
  if (!Number.isInteger(stage) || stage < 0 || stage > 4) throw new RangeError('Stage must be between 0 and 4.')
  return {
    foundation: stage >= 0,
    slabs: stage >= 1,
    partitions: stage >= 2,
    exteriorWalls: stage >= 2,
    roof: stage >= 3,
    openings: stage >= 4,
    finishes: stage >= 4
  }
}

export function validateProject(project) {
  if (!project || typeof project !== 'object' || Array.isArray(project)) return ['Project must be an object.']
  if (project.schemaVersion !== DESIGN_SCHEMA_VERSION) return [`Unsupported project schema version; expected ${DESIGN_SCHEMA_VERSION}.`]
  const errors = []
  if (typeof project.name !== 'string' || !project.name.trim() || project.name.length > 80) errors.push('Project name must contain 1–80 characters.')
  if (!project.building || !Number.isFinite(project.building.width) || project.building.width < MIN_WIDTH || project.building.width > MAX_WIDTH) errors.push(`Width must be between ${MIN_WIDTH} and ${MAX_WIDTH} m.`)
  if (!project.building || !Number.isFinite(project.building.depth) || project.building.depth < MIN_DEPTH || project.building.depth > MAX_DEPTH) errors.push(`Depth must be between ${MIN_DEPTH} and ${MAX_DEPTH} m.`)
  if (!project.building || !Number.isFinite(project.building.floorHeight) || project.building.floorHeight < 2 || project.building.floorHeight > 5) errors.push('Storey height must be between 2 and 5 m.')
  if (!project.building || !Number.isFinite(project.building.wallThickness) || project.building.wallThickness < MIN_WALL_THICKNESS || project.building.wallThickness > MAX_WALL_THICKNESS) errors.push('Wall thickness must be between 0.08 and 0.4 m.')
  if (!project.building || !Array.isArray(project.building.floors) || project.building.floors.length < 1 || project.building.floors.length > MAX_FLOORS) errors.push('A project must have between 1 and 4 floors.')
  else {
    const floorIds = new Set()
    for (const floor of project.building.floors) {
      if (!floor || typeof floor.id !== 'string' || floorIds.has(floor.id)) errors.push('Floor identifiers must be unique.')
      floorIds.add(floor?.id)
      if (!isValidFloor(floor, project.building)) errors.push(`${floor?.name || 'A floor'} has invalid geometry or openings.`)
    }
  }
  if (!project.materials || !Object.values(project.materials).every(material => Object.hasOwn(materialColors, material))) errors.push('Every material must use a supported material name.')
  if (!project.estimateRates || !['shell', 'openings', 'finishes'].every(key => Number.isInteger(project.estimateRates[key]) && project.estimateRates[key] >= MIN_DEMO_RATE && project.estimateRates[key] <= MAX_DEMO_RATE) ||
      !project.estimateRates || !Number.isInteger(project.estimateRates.contingencyPercent) || project.estimateRates.contingencyPercent < 0 || project.estimateRates.contingencyPercent > 50) errors.push('Demonstration rates or contingency are outside the supported range.')
  if (!Number.isInteger(project.stage) || project.stage < 0 || project.stage > 4) errors.push('Stage must be an integer from 0 to 4.')
  if (!project.brief || typeof project.brief.intent !== 'string' || typeof project.brief.notes !== 'string' || project.brief.notes.length > 4000) errors.push('Project brief fields are invalid.')
  return errors
}

export function isValidProjectDocument(project) {
  return validateProject(project).length === 0
}

export function getMaterialColor(name) {
  if (!Object.hasOwn(materialColors, name)) throw new RangeError(`Unsupported material: ${name}`)
  return materialColors[name]
}

export function getRoomColor(type) {
  if (!Object.hasOwn(roomColors, type)) throw new RangeError(`Unsupported room type: ${type}`)
  return roomColors[type]
}

export function saveProjectLibrary(projects) {
  if (!Array.isArray(projects) || !projects.every(isValidProjectDocument)) throw new RangeError('Project library contains invalid data.')
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ schemaVersion: DESIGN_SCHEMA_VERSION, projects }))
}

export function loadProjectLibrary(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (parsed?.schemaVersion !== DESIGN_SCHEMA_VERSION || !Array.isArray(parsed.projects)) return []
    return parsed.projects.filter(isValidProjectDocument)
  } catch {
    return []
  }
}

export function touch(project) {
  project.updatedAt = new Date().toISOString()
  return project
}

function isValidFloor(floor, building) {
  if (!floor || typeof floor.id !== 'string' || typeof floor.name !== 'string' ||
      !Number.isFinite(floor.elevation) || floor.elevation < 0 ||
      !Array.isArray(floor.rooms) || floor.rooms.length < 1 || floor.rooms.length > MAX_ROOMS_PER_FLOOR ||
      !Array.isArray(floor.openings)) return false

  const roomIds = new Set()
  for (let index = 0; index < floor.rooms.length; index += 1) {
    const room = floor.rooms[index]
    if (!room || typeof room.id !== 'string' || roomIds.has(room.id) ||
        typeof room.name !== 'string' || !room.name.trim() || room.name.length > 60 ||
        !['bedroom', 'living', 'kitchen', 'bathroom', 'hall', 'office', 'storage', 'other'].includes(room.type) ||
        !Number.isFinite(room.x) || !Number.isFinite(room.z) ||
        !Number.isFinite(room.width) || room.width < MIN_ROOM_SIZE ||
        !Number.isFinite(room.depth) || room.depth < MIN_ROOM_SIZE ||
        room.x < 0 || room.z < 0 ||
        room.x + room.width > building.width + 0.001 ||
        room.z + room.depth > building.depth + 0.001 ||
        !Object.hasOwn(materialColors, room.material)) return false
    roomIds.add(room.id)
    for (const other of floor.rooms.slice(index + 1)) {
      const overlapX = Math.min(room.x + room.width, other.x + other.width) - Math.max(room.x, other.x)
      const overlapZ = Math.min(room.z + room.depth, other.z + other.depth) - Math.max(room.z, other.z)
      if (overlapX > 0.001 && overlapZ > 0.001) return false
    }
  }

  const openingIds = new Set()
  for (const opening of floor.openings) {
    const wallLength = opening?.side === 'north' || opening?.side === 'south' ? building.width : building.depth
    if (!opening || typeof opening.id !== 'string' || openingIds.has(opening.id) ||
        !['door', 'window'].includes(opening.kind) ||
        !['north', 'south', 'east', 'west'].includes(opening.side) ||
        !Number.isFinite(opening.offset) || !Number.isFinite(opening.width) || opening.width < 0.3 || opening.width > 4 ||
        !Number.isFinite(opening.height) || opening.height < 0.4 || opening.height > building.floorHeight ||
        !Number.isFinite(opening.sill) || opening.sill < 0 || opening.sill + opening.height > building.floorHeight ||
        opening.offset - opening.width / 2 < 0 || opening.offset + opening.width / 2 > wallLength) return false
    openingIds.add(opening.id)
    if (floor.openings.some(other => other !== opening && other.side === opening.side &&
        Math.abs(opening.offset - other.offset) < (opening.width + other.width) / 2)) return false
  }
  return true
}
