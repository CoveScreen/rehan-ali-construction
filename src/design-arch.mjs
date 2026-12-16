// Part 2.2 — Architectural modelling core.
//
// `project.arch` is the unified architectural projection read by the 2D plan,
// the 3D scene, schedules, finishes and the DXF / IFC / glTF export hooks.
// The legacy `project.building` remains the planning grid (room cells, envelope,
// storey height). `deriveArch()` projects it into real walls, spaces, openings,
// stairs, roofs, slabs, fixtures, finishes and annotations, then preserves
// anything the user has drawn by hand.
//
// All stored lengths are metres at three decimals. Nothing here performs
// structural or MEP design; schematic items say so in the model.

import { ELEMENT_MATERIAL_OPTIONS, LIMITS, MATERIALS, ROOM_FINISH_IDS, ROOM_RULES } from './design-catalog.mjs'
import {
  computeRoomAreaBreakdown, getExteriorWallThickness, getPartitionThickness, makeId,
  solveWallNetwork
} from './design-geometry.mjs'

const EPS = 0.001
export const ARCH_MODEL_VERSION = 1

const round3 = value => Math.round(value * 1000) / 1000
const round2 = value => Math.round(value * 100) / 100
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------

export const WALL_KINDS = Object.freeze(['exterior', 'interior', 'party', 'curtain', 'parapet', 'half-wall'])

export const DOOR_TYPES = Object.freeze([
  { id: 'single-flush', name: 'Single flush door', panels: 1, minWidth: 0.75, maxWidth: 1.05, height: 2.1, fire: null },
  { id: 'single-panel', name: 'Single panelled door', panels: 1, minWidth: 0.75, maxWidth: 1.05, height: 2.1, fire: null },
  { id: 'double', name: 'Double leaf door', panels: 2, minWidth: 1.2, maxWidth: 2.4, height: 2.1, fire: null },
  { id: 'sliding', name: 'Sliding door', panels: 1, minWidth: 0.9, maxWidth: 3.0, height: 2.1, fire: null },
  { id: 'folding', name: 'Folding door', panels: 2, minWidth: 0.9, maxWidth: 3.0, height: 2.1, fire: null },
  { id: 'french', name: 'French glazed door', panels: 2, minWidth: 1.2, maxWidth: 2.4, height: 2.1, fire: null },
  { id: 'security', name: 'Security / entrance door', panels: 1, minWidth: 0.9, maxWidth: 1.2, height: 2.2, fire: 'FD30' },
  { id: 'fire', name: 'Fire door (certified frame required)', panels: 1, minWidth: 0.85, maxWidth: 1.1, height: 2.1, fire: 'FD30' },
  { id: 'louvered', name: 'Louvered door', panels: 1, minWidth: 0.7, maxWidth: 1.0, height: 2.1, fire: null }
])

export const WINDOW_TYPES = Object.freeze([
  { id: 'casement', name: 'Casement window', minWidth: 0.45, maxWidth: 1.8, maxHeight: 2.0, openable: 0.9, glazing: 'double-6-12-6' },
  { id: 'sliding', name: 'Sliding window', minWidth: 0.6, maxWidth: 2.4, maxHeight: 2.0, openable: 0.5, glazing: 'double-6-12-6' },
  { id: 'fixed', name: 'Fixed picture window', minWidth: 0.45, maxWidth: 3.0, maxHeight: 2.4, openable: 0, glazing: 'double-6-12-6' },
  { id: 'awning', name: 'Awning window', minWidth: 0.45, maxWidth: 1.5, maxHeight: 1.2, openable: 0.85, glazing: 'double-6-12-6' },
  { id: 'bay', name: 'Bay window', minWidth: 1.2, maxWidth: 3.0, maxHeight: 2.2, openable: 0.4, glazing: 'double-6-12-6' },
  { id: 'clerestory', name: 'Clerestory window', minWidth: 0.45, maxWidth: 2.4, maxHeight: 1.0, openable: 0.5, glazing: 'double-6-12-6' },
  { id: 'louver', name: 'Louvered vent', minWidth: 0.3, maxWidth: 1.2, maxHeight: 0.8, openable: 0.8, glazing: null },
  { id: 'skylight', name: 'Skylight (roof hosted)', minWidth: 0.6, maxWidth: 2.0, maxHeight: 2.0, openable: 0, glazing: 'double-6-16-6' }
])

export const FIXTURE_LIBRARY = Object.freeze({
  wc: { name: 'Water closet', width: 0.38, depth: 0.7, height: 0.75, clearance: 0.6, wetWall: true },
  basin: { name: 'Wash basin', width: 0.55, depth: 0.45, height: 0.85, clearance: 0.55, wetWall: true },
  shower: { name: 'Shower tray', width: 0.9, depth: 0.9, height: 0.02, clearance: 0.6, wetWall: true },
  bath: { name: 'Bath tub', width: 0.75, depth: 1.7, height: 0.55, clearance: 0.6, wetWall: true },
  sink: { name: 'Kitchen sink', width: 0.6, depth: 0.5, height: 0.9, clearance: 0.6, wetWall: true },
  cooktop: { name: 'Cooktop', width: 0.6, depth: 0.5, height: 0.05, clearance: 0.75, wetWall: true },
  extract: { name: 'Extract hood', width: 0.6, depth: 0.5, height: 0.6, clearance: 0.75, wetWall: true },
  washer: { name: 'Washing machine', width: 0.6, depth: 0.6, height: 0.85, clearance: 0.6, wetWall: true }
})

export const FURNITURE_LIBRARY = Object.freeze({
  'bed-double': { name: 'Double bed', category: 'bedroom', width: 1.6, depth: 2.0, height: 0.55, layer: 'A-FURN' },
  'bed-single': { name: 'Single bed', category: 'bedroom', width: 1.0, depth: 2.0, height: 0.55, layer: 'A-FURN' },
  wardrobe: { name: 'Wardrobe', category: 'bedroom', width: 1.2, depth: 0.6, height: 2.1, layer: 'A-FURN' },
  sofa: { name: 'Sofa', category: 'living', width: 2.0, depth: 0.9, height: 0.8, layer: 'A-FURN' },
  'coffee-table': { name: 'Coffee table', category: 'living', width: 1.1, depth: 0.6, height: 0.45, layer: 'A-FURN' },
  'tv-unit': { name: 'TV unit', category: 'living', width: 1.6, depth: 0.4, height: 0.5, layer: 'A-FURN' },
  'dining-table': { name: 'Dining table', category: 'living', width: 1.6, depth: 0.9, height: 0.75, layer: 'A-FURN' },
  desk: { name: 'Desk', category: 'office', width: 1.2, depth: 0.6, height: 0.75, layer: 'A-FURN' },
  chair: { name: 'Chair', category: 'office', width: 0.45, depth: 0.45, height: 0.9, layer: 'A-FURN' },
  counter: { name: 'Kitchen counter run', category: 'kitchen', width: 1.8, depth: 0.6, height: 0.9, layer: 'A-FURN' },
  fridge: { name: 'Refrigerator', category: 'kitchen', width: 0.7, depth: 0.7, height: 1.8, layer: 'A-FURN' },
  crib: { name: 'Cot', category: 'bedroom', width: 0.7, depth: 1.3, height: 0.9, layer: 'A-FURN' }
})

export const DRAFT_LAYERS = Object.freeze([
  { id: 'A-WALL-EXT', name: 'Exterior walls', colour: '#2f3b45', lineWeight: 0.5, default: true },
  { id: 'A-WALL-INT', name: 'Interior partitions', colour: '#5a6670', lineWeight: 0.35, default: true },
  { id: 'A-DOOR', name: 'Doors', colour: '#8a5a2b', lineWeight: 0.25, default: true },
  { id: 'A-GLAZ', name: 'Windows', colour: '#2f6f8f', lineWeight: 0.25, default: true },
  { id: 'A-ROOM', name: 'Rooms and names', colour: '#6b6b5f', lineWeight: 0.18, default: true },
  { id: 'A-FURN', name: 'Furniture', colour: '#8a7a5f', lineWeight: 0.18, default: true },
  { id: 'A-FIXT', name: 'Fixtures', colour: '#4f7f7a', lineWeight: 0.18, default: true },
  { id: 'A-STAIR', name: 'Stairs and ramps', colour: '#7a5a8a', lineWeight: 0.25, default: true },
  { id: 'A-ROOF', name: 'Roof over plans', colour: '#9a7a3a', lineWeight: 0.18, default: false },
  { id: 'A-DIMS', name: 'Dimensions', colour: '#4a5a6a', lineWeight: 0.18, default: true },
  { id: 'A-TEXT', name: 'Text and annotations', colour: '#333333', lineWeight: 0.18, default: true },
  { id: 'A-SITE', name: 'Site and reference', colour: '#8a8a8a', lineWeight: 0.18, default: false }
])

export const DIM_STYLES = Object.freeze({
  'ARCH-100': { name: 'Architectural 100', arrow: 'architectural-tick', textHeight: 0.18, offset: 0.6, decimals: 2, unit: 'm' },
  'ARCH-50': { name: 'Architectural 50', arrow: 'architectural-tick', textHeight: 0.12, offset: 0.4, decimals: 3, unit: 'm' },
  'MM-25': { name: 'Millimetre 25', arrow: 'arrow', textHeight: 2.5, offset: 8, decimals: 0, unit: 'mm' }
})

export const SNAP_MODES = Object.freeze(['grid', 'endpoint', 'midpoint', 'centre', 'intersection', 'perpendicular', 'nearest', 'angle'])

export const ROOF_TYPES = Object.freeze(['flat', 'flat-slope', 'gable', 'hip', 'shed', 'gambrel', 'mansard'])

export const ROOM_TYPE_DEFAULTS = Object.freeze(Object.fromEntries(
  Object.entries(ROOM_RULES).map(([type, rule]) => [type, {
    type,
    label: rule.label,
    wet: rule.wet,
    occupancy: rule.wet ? '2 persons' : type === 'bedroom' ? '2 persons' : type === 'living' ? '4 persons' : '1 person',
    floorFinish: rule.wet ? 'tile' : (type === 'bedroom' || type === 'living' || type === 'office') ? 'timber' : 'terrazzo',
    ceilingFinish: 'plaster',
    wallFinish: rule.wet ? 'tile' : 'plaster',
    skirting: rule.wet ? 'tile' : 'timber'
  }])
))

export const DEFAULT_ASSEMBLIES = Object.freeze([
  { id: 'ext-brick-180', name: 'Exterior brick 180 + plaster', layers: [
    { id: 'outer-finish', name: 'Exterior plaster', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' },
    { id: 'core', name: 'Brick masonry', materialId: 'brick', thickness: 0.15, structural: true, function: 'structure' },
    { id: 'inner-finish', name: 'Interior plaster', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' }
  ] },
  { id: 'ext-brick-230', name: 'Exterior brick 230 + plaster', layers: [
    { id: 'outer-finish', name: 'Exterior plaster', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' },
    { id: 'core', name: 'Brick masonry', materialId: 'brick', thickness: 0.2, structural: true, function: 'structure' },
    { id: 'inner-finish', name: 'Interior plaster', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' }
  ] },
  { id: 'int-brick-115', name: 'Partition brick 115 + plaster', layers: [
    { id: 'core', name: 'Brick masonry', materialId: 'brick', thickness: 0.085, structural: false, function: 'structure' },
    { id: 'face-a', name: 'Plaster face A', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' },
    { id: 'face-b', name: 'Plaster face B', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' }
  ] },
  { id: 'int-block-100', name: 'Block partition 100 + plaster', layers: [
    { id: 'core', name: 'Concrete block', materialId: 'block', thickness: 0.1, structural: false, function: 'structure' },
    { id: 'face-a', name: 'Plaster face A', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' },
    { id: 'face-b', name: 'Plaster face B', materialId: 'plaster', thickness: 0.015, structural: false, function: 'finish' }
  ] },
  { id: 'rcc-150', name: 'RCC 150 (schematic)', layers: [
    { id: 'core', name: 'Reinforced concrete', materialId: 'concrete', thickness: 0.15, structural: true, function: 'structure' }
  ] }
])

// ---------------------------------------------------------------------------
// Polygon helpers. Boundaries are arrays of { x, z }, always closed by the
// consumer, never by the data.
// ---------------------------------------------------------------------------

export function polygonArea(points = []) {
  if (!Array.isArray(points) || points.length < 3) return 0
  let total = 0
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    total += a.x * b.z - b.x * a.z
  }
  return Math.abs(total) / 2
}

export function polygonPerimeter(points = []) {
  if (!Array.isArray(points) || points.length < 2) return 0
  let total = 0
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    total += Math.hypot(b.x - a.x, b.z - a.z)
  }
  return total
}

export function polygonCentroid(points = []) {
  if (!Array.isArray(points) || points.length === 0) return { x: 0, z: 0 }
  if (points.length < 3) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      z: points.reduce((sum, point) => sum + point.z, 0) / points.length
    }
  }
  let crossSum = 0
  let x = 0
  let z = 0
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    const cross = a.x * b.z - b.x * a.z
    crossSum += cross
    x += (a.x + b.x) * cross
    z += (a.z + b.z) * cross
  }
  if (Math.abs(crossSum) < 1e-9) {
    return {
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      z: points.reduce((sum, point) => sum + point.z, 0) / points.length
    }
  }
  return { x: x / (3 * crossSum), z: z / (3 * crossSum) }
}

export function pointInPolygon(point, points = []) {
  let inside = false
  for (let index = 0, previous = points.length - 1; index < points.length; previous = index, index += 1) {
    const a = points[index]
    const b = points[previous]
    const intersects = (a.z > point.z) !== (b.z > point.z) &&
      point.x < ((b.x - a.x) * (point.z - a.z)) / ((b.z - a.z) || EPS) + a.x
    if (intersects) inside = !inside
  }
  return inside
}

export function polygonIsWatertight(points = [], tolerance = 0.002) {
  if (!Array.isArray(points) || points.length < 3) return false
  return points.every((point, index) => {
    const next = points[(index + 1) % points.length]
    return Number.isFinite(point.x) && Number.isFinite(point.z) && Math.hypot(next.x - point.x, next.z - point.z) > tolerance
  })
}

export function offsetPolygon(points, distance) {
  // Inward offset for a convex-ish footprint; corners are mitered. This is a
  // drafting aid, not a general polygon clipper.
  const centroid = polygonCentroid(points)
  return points.map(point => {
    const dx = point.x - centroid.x
    const dz = point.z - centroid.z
    const length = Math.hypot(dx, dz) || 1
    return { x: round3(point.x - (dx / length) * distance), z: round3(point.z - (dz / length) * distance) }
  })
}

export function transformPoints(points, { rotate = 0, mirror = false, dx = 0, dz = 0 } = {}) {
  const radians = (rotate * Math.PI) / 180
  return points.map(point => {
    const x = mirror ? -point.x : point.x
    const z = point.z
    return {
      x: round3(x * Math.cos(radians) - z * Math.sin(radians) + dx),
      z: round3(x * Math.sin(radians) + z * Math.cos(radians) + dz)
    }
  })
}

// ---------------------------------------------------------------------------
// Assemblies and wall geometry
// ---------------------------------------------------------------------------

export function wallAssemblyFor(kind, thickness, materialId = 'brick') {
  const target = Number.isFinite(thickness) ? thickness : 0.18
  const preset = DEFAULT_ASSEMBLIES.find(item =>
    Math.abs(item.layers.reduce((sum, layer) => sum + layer.thickness, 0) - target) < 0.006 &&
    (kind === 'exterior' ? item.id.startsWith('ext-') : item.id.startsWith('int-'))
  )
  if (preset) return structuredClone(preset)
  const finish = 0.015
  const core = Math.max(0.05, target - finish * 2)
  return {
    id: `custom-${kind}-${Math.round(target * 1000)}`,
    name: `${kind === 'exterior' ? 'Exterior' : 'Partition'} assembly ${Math.round(target * 1000)} mm`,
    layers: [
      { id: 'face-a', name: 'Finish face A', materialId: 'plaster', thickness: finish, structural: false, function: 'finish' },
      { id: 'core', name: materialId === 'block' ? 'Concrete block' : 'Brick masonry', materialId, thickness: round3(core), structural: kind === 'exterior', function: 'structure' },
      { id: 'face-b', name: 'Finish face B', materialId: 'plaster', thickness: finish, structural: false, function: 'finish' }
    ]
  }
}

export function assemblyThickness(layers = []) {
  return round3(layers.reduce((sum, layer) => sum + (Number(layer.thickness) || 0), 0))
}

export function wallLength(wall) {
  const points = wall?.points ?? []
  let total = 0
  for (let index = 0; index < points.length - 1; index += 1) {
    total += Math.hypot(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z)
  }
  return round3(total)
}

export function wallAlongStart(wall) {
  const points = wall?.points ?? []
  if (points.length < 2) return 0
  return Math.abs(points[1].x - points[0].x) >= Math.abs(points[1].z - points[0].z) ? points[0].x : points[0].z
}

export function wallSegments(wall) {
  const points = wall?.points ?? []
  const half = (Number(wall?.thickness) || 0) / 2
  const out = []
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]
    const b = points[index + 1]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const length = Math.hypot(dx, dz)
    if (length < EPS) continue
    const nx = (-dz / length) * half
    const nz = (dx / length) * half
    out.push({
      index,
      a,
      b,
      length: round3(length),
      start: round3(index === 0 ? 0 : out.reduce((sum, segment) => sum + segment.length, 0)),
      quad: [
        { x: round3(a.x - nx), z: round3(a.z - nz) },
        { x: round3(b.x - nx), z: round3(b.z - nz) },
        { x: round3(b.x + nx), z: round3(b.z + nz) },
        { x: round3(a.x + nx), z: round3(a.z + nz) }
      ]
    })
  }
  return out
}

export function wallAtPosition(wall, position) {
  const segments = wallSegments(wall)
  const target = clamp(Number(position) || 0, 0, wallLength(wall))
  let cursor = 0
  for (const segment of segments) {
    if (target <= cursor + segment.length || segment === segments[segments.length - 1]) {
      const t = segment.length ? clamp((target - cursor) / segment.length, 0, 1) : 0
      return {
        x: segment.a.x + (segment.b.x - segment.a.x) * t,
        z: segment.a.z + (segment.b.z - segment.a.z) * t,
        angle: Math.atan2(segment.b.z - segment.a.z, segment.b.x - segment.a.x),
        segment
      }
    }
    cursor += segment.length
  }
  return { x: wall?.points?.[0]?.x ?? 0, z: wall?.points?.[0]?.z ?? 0, angle: 0, segment: null }
}

function jointId(point) {
  return `joint-${Math.round(point.x * 1000)}-${Math.round(point.z * 1000)}`
}

export function buildWallGraph(walls = []) {
  const joints = new Map()
  const register = (point, wallId, role) => {
    const key = jointId(point)
    if (!joints.has(key)) joints.set(key, { id: key, x: round3(point.x), z: round3(point.z), walls: [], type: 'L', ifcType: 'IfcWall' })
    const joint = joints.get(key)
    if (!joint.walls.includes(wallId)) joint.walls.push(wallId)
    if (role) joint.role = joint.role ?? role
    return joint
  }
  for (const wall of walls) {
    const first = wall.points?.[0]
    const last = wall.points?.[wall.points.length - 1]
    if (first) register(first, wall.id, 'end')
    if (last) register(last, wall.id, 'end')
  }
  // Endpoints that land on another wall's centreline become T junctions.
  for (const wall of walls) {
    for (const endpoint of [wall.points?.[0], wall.points?.[wall.points.length - 1]]) {
      if (!endpoint) continue
      for (const other of walls) {
        if (other.id === wall.id) continue
        for (const segment of wallSegments({ ...other, thickness: 0 })) {
          const length = segment.length || 1
          const cross = ((endpoint.x - segment.a.x) * (segment.b.z - segment.a.z) - (endpoint.z - segment.a.z) * (segment.b.x - segment.a.x)) / (length * length)
          const dot = ((endpoint.x - segment.a.x) * (segment.b.x - segment.a.x) + (endpoint.z - segment.a.z) * (segment.b.z - segment.a.z)) / (length * length)
          if (Math.abs(cross) < 1e-6 && dot > 0.02 && dot < 0.98) {
            const joint = register(endpoint, wall.id, 'end')
            if (!joint.walls.includes(other.id)) joint.walls.push(other.id)
            joint.type = 'T'
          }
        }
      }
    }
  }
  const values = [...joints.values()]
  for (const joint of values) {
    if (joint.walls.length >= 4) joint.type = 'X'
    else if (joint.walls.length === 3 || joint.type === 'T') joint.type = 'T'
    else joint.type = 'L'
  }
  for (const wall of walls) {
    const first = wall.points?.[0]
    const last = wall.points?.[wall.points.length - 1]
    const ids = values.filter(joint => (first && joint.id === jointId(first)) || (last && joint.id === jointId(last))).map(joint => joint.id)
    wall.joints = ids
  }
  return { joints: values }
}

function deriveWalls(project, floor, level, previous, openingsByWall) {
  const building = project.building
  const network = solveWallNetwork(floor, building)
  const tExt = getExteriorWallThickness(building)
  const tInt = getPartitionThickness(building)
  const edits = previous?.wallEdits ?? {}
  const removed = new Set(previous?.removedWalls ?? [])
  const custom = (previous?.walls ?? []).filter(wall => wall.origin === 'drawn' && wall.floorId === floor.id && !removed.has(wall.id))
  const derived = network.walls.filter(wall => !removed.has(wall.id)).map(wall => {
    const thickness = wall.thickness
    const assembly = wallAssemblyFor(wall.exterior ? 'exterior' : 'interior', thickness, building.wallAssembly?.[wall.exterior ? 'exteriorCore' : 'interiorCore'] ?? 'brick')
    const horizontal = wall.axis === 'horizontal'
    return {
      id: wall.id,
      floorId: floor.id,
      levelId: level.id,
      kind: wall.exterior ? 'exterior' : 'interior',
      points: horizontal
        ? [{ x: wall.start, z: wall.coordinate }, { x: wall.end, z: wall.coordinate }]
        : [{ x: wall.coordinate, z: wall.start }, { x: wall.coordinate, z: wall.end }],
      arc: null,
      thickness,
      assemblyId: assembly.id,
      layers: assembly.layers,
      heightMode: 'storey',
      height: building.floorHeight,
      baseOffset: 0,
      topOffset: 0,
      startCap: wall.exterior ? 'miter' : 'butt',
      endCap: wall.exterior ? 'miter' : 'butt',
      justify: 'center',
      flipped: false,
      leanAngle: 0,
      leanDirection: 'in',
      structural: wall.exterior,
      joints: [],
      hostOpeningIds: openingsByWall.get(wall.id) ?? [],
      fireRating: wall.exterior ? '60 min (schematic)' : null,
      acousticRating: wall.exterior ? 'Rw 45 (schematic)' : 'Rw 35 (schematic)',
      origin: 'derived',
      ifcType: wall.exterior ? 'IfcWallStandardCase' : 'IfcWall',
      ...(edits[wall.id] ?? {})
    }
  })
  const all = [...derived, ...custom]
  buildWallGraph(all)
  return all
}

// ---------------------------------------------------------------------------
// Rooms / spaces
// ---------------------------------------------------------------------------

export function roomGrossBoundary(room, building) {
  return [
    { x: round3(room.x), z: round3(room.z) },
    { x: round3(room.x + room.width), z: round3(room.z) },
    { x: round3(room.x + room.width), z: round3(room.z + room.depth) },
    { x: round3(room.x), z: round3(room.z + room.depth) }
  ]
}

export function roomNetBoundary(room, floor, building) {
  const breakdown = computeRoomAreaBreakdown(room, floor, building)
  return [
    { x: round3(breakdown.internalX), z: round3(breakdown.internalZ) },
    { x: round3(breakdown.internalX + breakdown.internalWidth), z: round3(breakdown.internalZ) },
    { x: round3(breakdown.internalX + breakdown.internalWidth), z: round3(breakdown.internalZ + breakdown.internalDepth) },
    { x: round3(breakdown.internalX), z: round3(breakdown.internalZ + breakdown.internalDepth) }
  ]
}

function roomWalls(space, walls) {
  const points = space.boundary
  const result = []
  for (const wall of walls) {
    if (wall.kind === 'parapet') continue
    for (let index = 0; index < points.length; index += 1) {
      const a = points[index]
      const b = points[(index + 1) % points.length]
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }
      const distance = wallSegments(wall).some(segment => {
        const length = segment.length || 1
        const cross = ((mid.x - segment.a.x) * (segment.b.z - segment.a.z) - (mid.z - segment.a.z) * (segment.b.x - segment.a.x)) / (length * length)
        const dot = ((mid.x - segment.a.x) * (segment.b.x - segment.a.x) + (mid.z - segment.a.z) * (segment.b.z - segment.a.z)) / (length * length)
        return Math.abs(cross) < 0.18 && dot >= -0.1 && dot <= 1.1
      })
      if (distance && !result.includes(wall.id)) result.push(wall.id)
    }
  }
  return result
}

function deriveRooms(project, floor, level, walls, previous) {
  const building = project.building
  const edits = previous?.spaceEdits ?? {}
  const previousRooms = new Map((previous?.rooms ?? []).map(room => [room.id, room]))
  const drawn = (previous?.rooms ?? []).filter(room => room.origin === 'drawn' && room.floorId === floor.id && !(previous?.removedRooms ?? []).includes(room.id))
  let counter = Math.max(0, previous?.markCounters?.room ?? 0)
  const usedNumbers = new Set((previous?.rooms ?? []).map(room => room.number).filter(Boolean))

  const derived = floor.rooms.map(room => {
    const rule = ROOM_RULES[room.type] ?? ROOM_RULES.other
    const defaults = ROOM_TYPE_DEFAULTS[room.type] ?? ROOM_TYPE_DEFAULTS.other
    const previousRoom = previousRooms.get(room.id)
    let number = previousRoom?.number
    if (!number) {
      do { counter += 1; number = `R-${String(counter).padStart(2, '0')}` } while (usedNumbers.has(number))
      usedNumbers.add(number)
    }
    const gross = roomGrossBoundary(room, building)
    const boundary = edits[room.id]?.boundary?.length >= 3
      ? edits[room.id].boundary.map(point => ({ x: round3(point.x), z: round3(point.z) }))
      : roomNetBoundary(room, floor, building)
    const holes = (floor.voids ?? []).filter(voidItem => {
      const center = { x: voidItem.x + voidItem.width / 2, z: voidItem.z + voidItem.depth / 2 }
      return pointInPolygon(center, gross)
    }).map(voidItem => [
      { x: round3(voidItem.x), z: round3(voidItem.z) },
      { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z) },
      { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z + voidItem.depth) },
      { x: round3(voidItem.x), z: round3(voidItem.z + voidItem.depth) }
    ])
    const netArea = polygonArea(boundary)
    const holeArea = holes.reduce((sum, hole) => sum + polygonArea(hole), 0)
    const space = {
      id: room.id,
      number,
      name: room.name,
      type: room.type,
      floorId: floor.id,
      levelId: level.id,
      boundary,
      holes,
      boundaryWalls: [],
      netArea: round3(netArea),
      holeArea: round3(holeArea),
      grossArea: round3(room.width * room.depth),
      perimeter: round3(polygonPerimeter(boundary) + holes.reduce((sum, hole) => sum + polygonPerimeter(hole), 0)),
      centroid: { x: round3(polygonCentroid(boundary).x), z: round3(polygonCentroid(boundary).z) },
      ceilingHeight: round3(building.floorHeight - (edits[room.id]?.falseCeiling ?? 0)),
      falseCeiling: edits[room.id]?.falseCeiling ?? 0,
      occupancy: defaults.occupancy,
      wet: rule.wet,
      floorFinish: room.material ?? defaults.floorFinish,
      ceilingFinish: defaults.ceilingFinish,
      wallFinish: edits[room.id]?.wallFinish ?? defaults.wallFinish,
      skirtingFinish: defaults.skirting,
      origin: 'derived',
      ifcType: 'IfcSpace',
      predefinedType: rule.wet ? 'BATHROOM' : room.type === 'bedroom' ? 'BEDROOM' : room.type === 'kitchen' ? 'KITCHEN' : room.type === 'living' ? 'LIVING' : 'SPACE',
      ...(edits[room.id] ?? {})
    }
    space.areaBasis = 'Net internal area measured to finished wall faces; stair and shaft voids are listed separately.'
    space.boundaryWalls = roomWalls(space, walls)
    return space
  })
  return [...derived, ...drawn]
}

// ---------------------------------------------------------------------------
// Hosted openings
// ---------------------------------------------------------------------------

export function openingTypeFor(kind, width, height, exterior = false) {
  if (kind === 'door') {
    if (exterior && width >= 0.9) return 'security'
    if (width >= 1.2) return 'double'
    return 'single-flush'
  }
  if (width >= 1.8) return 'sliding'
  if (height <= 0.85) return 'louver'
  if (width >= 1.2) return 'fixed'
  return 'casement'
}

function deriveOpenings(project, floor, level, walls, previous) {
  const wallMap = new Map(walls.map(wall => [wall.id, wall]))
  const previousById = new Map((previous?.openings ?? []).map(opening => [opening.id, opening]))
  const counters = {
    door: Math.max(0, previous?.markCounters?.door ?? 0),
    window: Math.max(0, previous?.markCounters?.window ?? 0)
  }
  const used = new Set((previous?.openings ?? []).map(opening => opening.mark).filter(Boolean))
  const allocate = kind => {
    let mark
    do {
      counters[kind] += 1
      mark = `${kind === 'door' ? 'D' : 'W'}-${String(counters[kind]).padStart(2, '0')}`
    } while (used.has(mark))
    used.add(mark)
    return mark
  }
  const openings = (floor.openings ?? []).map(raw => {
    const prior = previousById.get(raw.id)
    const host = wallMap.get(raw.hostWallId)
    const kind = raw.kind
    const width = Number(raw.width) || (kind === 'door' ? 0.9 : 1.2)
    const height = Number(raw.height) || (kind === 'door' ? 2.1 : 1.2)
    const sill = kind === 'door' ? 0 : (Number(raw.sill) || 0.9)
    const typeId = raw.doorType ?? raw.windowType ?? raw.type ??
      openingTypeFor(kind, width, height, Boolean(host?.kind === 'exterior'))
    const catalogue = (kind === 'door' ? DOOR_TYPES : WINDOW_TYPES).find(item => item.id === typeId) ??
      (kind === 'door' ? DOOR_TYPES[0] : WINDOW_TYPES[0])
    const hand = raw.swing === 'left' ? 'LH' : raw.swing === 'right' ? 'RH' : raw.swing === 'out' ? 'LHR' : 'RHR'
    const alongStart = host ? wallAlongStart(host) : 0
    const relativePosition = round3((Number(raw.positionAlongWall) || 0) - alongStart)
    return {
      id: raw.id,
      mark: raw.mark ?? prior?.mark ?? allocate(kind),
      kind,
      hostWallId: raw.hostWallId,
      floorId: floor.id,
      levelId: level.id,
      positionAlongWall: round3(Math.max(0, Math.min(wallLength(host ?? { points: [] }), relativePosition))),
      width: round3(width),
      height: round3(height),
      sill: round3(sill),
      head: round3(sill + height),
      doorType: kind === 'door' ? typeId : undefined,
      windowType: kind === 'window' ? typeId : undefined,
      swingAngle: kind === 'door' ? 90 : 0,
      hand,
      panelCount: catalogue.panels ?? 1,
      frame: Number(raw.frame) || 0.05,
      leaf: Number(raw.leaf) || 0.04,
      glazing: catalogue.glazing ?? null,
      openableRatio: catalogue.openable ?? (kind === 'door' ? 1 : 0.5),
      ventilationArea: round3(width * height * (catalogue.openable ?? (kind === 'door' ? 1 : 0.5))),
      clearOpeningWidth: round3(Math.max(0, width - 2 * (Number(raw.frame) || 0.05))),
      fireRating: catalogue.fire ?? null,
      acousticRating: kind === 'door' ? 'Rw 30 (schematic)' : 'Rw 32 (schematic)',
      isOpen: raw.isOpen ?? kind === 'door',
      origin: 'derived',
      ifcType: kind === 'door' ? 'IfcDoor' : 'IfcWindow',
      missingHost: !host,
      ...(previous?.openingEdits?.[raw.id] ?? {})
    }
  })
  return { openings, counters }
}

// ---------------------------------------------------------------------------
// Stairs, ramps, lifts
// ---------------------------------------------------------------------------

export function stairCalculation(floorToFloor, going = 0.28) {
  const targetRiser = 0.175
  const risers = Math.max(3, Math.ceil((Number(floorToFloor) || 2.8) / targetRiser))
  const riserHeight = round3((Number(floorToFloor) || 2.8) / risers)
  const treads = risers - 1
  const run = round3(treads * going)
  const rule = round3(2 * riserHeight + going)
  return {
    risers,
    riserHeight,
    treads,
    going: round3(going),
    run,
    rule,
    ruleOk: rule >= 0.6 && rule <= 0.64,
    note: rule > 0.64 ? 'Step is too deep for the riser: 2R+G exceeds 640 mm.' : rule < 0.6 ? 'Step is too shallow for the riser: 2R+G is below 600 mm.' : '2R+G is within the 600–640 mm comfort band.'
  }
}

function deriveStairs(project, previous) {
  const building = project.building
  const floorById = new Map(building.floors.map(floor => [floor.id, floor]))
  const levelByFloor = new Map((project.arch?.levels ?? []).filter(level => level.floorId).map(level => [level.floorId, level]))
  const drawn = (previous?.stairs ?? []).filter(stair => stair.origin === 'drawn')
  const derived = (building.stairs ?? []).map(stair => {
    const fromFloor = floorById.get(stair.fromFloorId)
    const toFloor = floorById.get(stair.toFloorId)
    const floorToFloor = round3((toFloor?.elevation ?? ((fromFloor?.elevation ?? 0) + building.floorHeight)) - (fromFloor?.elevation ?? 0))
    const calculation = stairCalculation(floorToFloor, previous?.stairEdits?.[stair.id]?.going ?? 0.28)
    const width = Number(stair.width) || LIMITS.stairWidth
    const run = Number(stair.length) || calculation.run
    const flightsCount = calculation.risers > 16 ? 3 : calculation.risers > 9 ? 2 : 1
    const perFlight = Math.ceil(calculation.risers / flightsCount)
    const flights = []
    for (let index = 0; index < flightsCount; index += 1) {
      flights.push({
        id: `${stair.id}-flight-${index + 1}`,
        startRiser: index * perFlight + 1,
        endRiser: Math.min(calculation.risers, (index + 1) * perFlight),
        direction: index % 2 === 0 ? '+x' : '-x',
        length: round3(run / flightsCount),
        width,
        landingAfter: index < flightsCount - 1,
        ifcType: 'IfcStairFlight'
      })
    }
    const landings = []
    for (let index = 1; index < flightsCount; index += 1) {
      landings.push({ id: `${stair.id}-landing-${index}`, width, length: width, x: round3(stair.x + (index % 2 === 0 ? 0 : run)), z: round3(stair.z) })
    }
    return {
      id: stair.id,
      type: previous?.stairEdits?.[stair.id]?.type ?? 'straight',
      fromFloorId: stair.fromFloorId,
      toFloorId: stair.toFloorId,
      floorId: stair.fromFloorId,
      floorToFloor,
      risers: calculation.risers,
      riserHeight: calculation.riserHeight,
      going: calculation.going,
      width,
      headroom: round3(floorToFloor - LIMITS.slabThickness - 0.15),
      flights,
      landings,
      opening: {
        boundary: [
          { x: round3(stair.x - 0.05), z: round3(stair.z - 0.05) },
          { x: round3(stair.x + run + 0.05), z: round3(stair.z - 0.05) },
          { x: round3(stair.x + run + 0.05), z: round3(stair.z + width + 0.05) },
          { x: round3(stair.x - 0.05), z: round3(stair.z + width + 0.05) }
        ],
        margin: 0.05
      },
      notes: [
        'Schematic only — not engineered. A structural engineer must size the stair, openings and guards.',
        calculation.note,
        'Plan cut line shown at 1.0 m above the floor; below-cut treads are drawn solid, above-cut treads dashed.'
      ],
      origin: 'derived',
      ifcType: 'IfcStair',
      ...(previous?.stairEdits?.[stair.id] ?? {})
    }
  })
  return [...derived, ...drawn]
}

// ---------------------------------------------------------------------------
// Slabs
// ---------------------------------------------------------------------------

function envelopePolygon(building) {
  return [
    { x: 0, z: 0 },
    { x: round3(building.width), z: 0 },
    { x: round3(building.width), z: round3(building.depth) },
    { x: 0, z: round3(building.depth) }
  ]
}

function deriveSlabs(project, levels) {
  const building = project.building
  const envelope = envelopePolygon(building)
  return building.floors.map(floor => {
    const level = levels.find(item => item.floorId === floor.id)
    const holes = (floor.voids ?? []).map(voidItem => [
      { x: round3(voidItem.x), z: round3(voidItem.z) },
      { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z) },
      { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z + voidItem.depth) },
      { x: round3(voidItem.x), z: round3(voidItem.z + voidItem.depth) }
    ])
    return {
      id: `slab-${floor.id}`,
      floorId: floor.id,
      levelId: level?.id ?? `level-${floor.id}`,
      boundary: envelope,
      holes,
      thickness: LIMITS.slabThickness,
      materialId: 'concrete',
      topOffset: 0,
      origin: 'derived',
      ifcType: 'IfcSlab',
      predefinedType: 'FLOOR'
    }
  })
}

// ---------------------------------------------------------------------------
// Roof
// ---------------------------------------------------------------------------

function roofPlanes(type, footprint, eaveHeight, pitch, thickness, ridgeDirection) {
  const xs = footprint.map(point => point.x)
  const zs = footprint.map(point => point.z)
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minZ = Math.min(...zs)
  const maxZ = Math.max(...zs)
  const width = maxX - minX
  const depth = maxZ - minZ
  const rise = Math.tan((pitch * Math.PI) / 180) * (ridgeDirection === 'x' ? depth / 2 : width / 2)
  const ridgeY = round3(eaveHeight + rise)
  const planes = []
  const ridges = []
  const hips = []
  const valleys = []
  const push = (id, kind, corners) => {
    const points = corners.map(([x, y, z]) => ({ x: round3(x), y: round3(y), z: round3(z) }))
    const area = points.length === 3
      ? Math.abs((points[1].x - points[0].x) * (points[2].z - points[0].z) - (points[2].x - points[0].x) * (points[1].z - points[0].z)) / 2
      : Math.abs(
        (points[0].x * (points[1].z - points[3].z) + points[1].x * (points[2].z - points[0].z) +
         points[2].x * (points[3].z - points[1].z) + points[3].x * (points[0].z - points[2].z)) / 2
      )
    const [a, b, c] = points
    const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
    const v = { x: c.x - a.x, y: c.y - a.y, z: c.z - a.z }
    const nx = u.y * v.z - u.z * v.y
    const ny = u.z * v.x - u.x * v.z
    const nz = u.x * v.y - u.y * v.x
    const scale = ny < 0 ? -1 : 1
    const length = Math.hypot(nx, ny, nz) || 1
    const normal = { x: round3((nx * scale) / length), y: round3((ny * scale) / length), z: round3((nz * scale) / length) }
    planes.push({ id, kind, points, normal, area: round3(area) })
  }
  if (type === 'flat' || type === 'flat-slope') {
    const tilt = type === 'flat-slope' ? Math.tan((pitch * Math.PI) / 180) * depth : 0
    push('plane-1', 'flat', [
      [minX, eaveHeight, minZ],
      [maxX, eaveHeight, minZ],
      [maxX, round3(eaveHeight + tilt), maxZ],
      [minX, round3(eaveHeight + tilt), maxZ]
    ])
  } else if (type === 'shed') {
    push('plane-1', 'slope', [
      [minX, eaveHeight, minZ],
      [maxX, eaveHeight, minZ],
      [maxX, ridgeY, maxZ],
      [minX, ridgeY, maxZ]
    ])
    ridges.push([{ x: minX, y: ridgeY, z: maxZ }, { x: maxX, y: ridgeY, z: maxZ }])
  } else if (type === 'gable' || type === 'gambrel' || type === 'mansard') {
    const mid = ridgeDirection === 'x' ? round3((minZ + maxZ) / 2) : round3((minX + maxX) / 2)
    if (ridgeDirection === 'x') {
      push('plane-1', type === 'gambrel' ? 'lower' : 'slope', [[minX, eaveHeight, minZ], [maxX, eaveHeight, minZ], [maxX, ridgeY, mid], [minX, ridgeY, mid]])
      push('plane-2', type === 'gambrel' ? 'lower' : 'slope', [[minX, ridgeY, mid], [maxX, ridgeY, mid], [maxX, eaveHeight, maxZ], [minX, eaveHeight, maxZ]])
      if (type === 'gambrel') {
        push('plane-3', 'upper', [[minX, eaveHeight + rise * 0.55, round3(minZ + depth * 0.18)], [maxX, eaveHeight + rise * 0.55, round3(minZ + depth * 0.18)], [maxX, ridgeY, mid], [minX, ridgeY, mid]])
        push('plane-4', 'upper', [[minX, ridgeY, mid], [maxX, ridgeY, mid], [maxX, eaveHeight + rise * 0.55, round3(maxZ - depth * 0.18)], [minX, eaveHeight + rise * 0.55, round3(maxZ - depth * 0.18)]])
      }
      ridges.push([{ x: minX, y: ridgeY, z: mid }, { x: maxX, y: ridgeY, z: mid }])
    } else {
      push('plane-1', type === 'gambrel' ? 'lower' : 'slope', [[minX, eaveHeight, minZ], [minX, eaveHeight, maxZ], [mid, ridgeY, maxZ], [mid, ridgeY, minZ]])
      push('plane-2', type === 'gambrel' ? 'lower' : 'slope', [[mid, ridgeY, minZ], [mid, ridgeY, maxZ], [maxX, eaveHeight, maxZ], [maxX, eaveHeight, minZ]])
      if (type === 'gambrel') {
        push('plane-3', 'upper', [[round3(minX + width * 0.18), round3(eaveHeight + rise * 0.55), minZ], [round3(minX + width * 0.18), round3(eaveHeight + rise * 0.55), maxZ], [mid, ridgeY, maxZ], [mid, ridgeY, minZ]])
        push('plane-4', 'upper', [[mid, ridgeY, minZ], [mid, ridgeY, maxZ], [round3(maxX - width * 0.18), round3(eaveHeight + rise * 0.55), maxZ], [round3(maxX - width * 0.18), round3(eaveHeight + rise * 0.55), minZ]])
      }
      ridges.push([{ x: mid, y: ridgeY, z: minZ }, { x: mid, y: ridgeY, z: maxZ }])
    }
    if (type === 'mansard') {
      const inset = Math.min(width, depth) * 0.18
      push('plane-3', 'upper', [[minX + inset, eaveHeight + rise * 0.7, minZ + inset], [maxX - inset, eaveHeight + rise * 0.7, minZ + inset], [maxX - inset, eaveHeight + rise * 0.7, maxZ - inset], [minX + inset, eaveHeight + rise * 0.7, maxZ - inset]])
    }
  } else if (type === 'hip') {
    const ridgeHalf = Math.max(0, (ridgeDirection === 'x' ? width : depth) / 2 - (ridgeDirection === 'x' ? depth : width) / 2)
    if (ridgeDirection === 'x') {
      const midZ = round3((minZ + maxZ) / 2)
      push('plane-1', 'slope', [[minX, eaveHeight, minZ], [maxX, eaveHeight, minZ], [round3((minX + maxX) / 2 + ridgeHalf), ridgeY, midZ], [round3((minX + maxX) / 2 - ridgeHalf), ridgeY, midZ]])
      push('plane-2', 'slope', [[minX, eaveHeight, maxZ], [maxX, eaveHeight, maxZ], [round3((minX + maxX) / 2 + ridgeHalf), ridgeY, midZ], [round3((minX + maxX) / 2 - ridgeHalf), ridgeY, midZ]])
      push('plane-3', 'hip', [[minX, eaveHeight, minZ], [minX, eaveHeight, maxZ], [round3((minX + maxX) / 2 - ridgeHalf), ridgeY, midZ]])
      push('plane-4', 'hip', [[maxX, eaveHeight, minZ], [maxX, eaveHeight, maxZ], [round3((minX + maxX) / 2 + ridgeHalf), ridgeY, midZ]])
      ridges.push([{ x: round3((minX + maxX) / 2 - ridgeHalf), y: ridgeY, z: midZ }, { x: round3((minX + maxX) / 2 + ridgeHalf), y: ridgeY, z: midZ }])
      hips.push([{ x: minX, y: eaveHeight, z: minZ }, { x: round3((minX + maxX) / 2 - ridgeHalf), y: ridgeY, z: midZ }])
      hips.push([{ x: maxX, y: eaveHeight, z: minZ }, { x: round3((minX + maxX) / 2 + ridgeHalf), y: ridgeY, z: midZ }])
    } else {
      const midX = round3((minX + maxX) / 2)
      const midZ = round3((minZ + maxZ) / 2)
      push('plane-1', 'slope', [[minX, eaveHeight, minZ], [minX, eaveHeight, maxZ], [midX, ridgeY, round3(midZ + ridgeHalf)], [midX, ridgeY, round3(midZ - ridgeHalf)]])
      push('plane-2', 'slope', [[maxX, eaveHeight, minZ], [maxX, eaveHeight, maxZ], [midX, ridgeY, round3(midZ + ridgeHalf)], [midX, ridgeY, round3(midZ - ridgeHalf)]])
      push('plane-3', 'hip', [[minX, eaveHeight, minZ], [maxX, eaveHeight, minZ], [midX, ridgeY, round3(midZ - ridgeHalf)]])
      push('plane-4', 'hip', [[minX, eaveHeight, maxZ], [maxX, eaveHeight, maxZ], [midX, ridgeY, round3(midZ + ridgeHalf)]])
      ridges.push([{ x: midX, y: ridgeY, z: round3(midZ - ridgeHalf) }, { x: midX, y: ridgeY, z: round3(midZ + ridgeHalf) }])
      hips.push([{ x: minX, y: eaveHeight, z: minZ }, { x: midX, y: ridgeY, z: round3(midZ - ridgeHalf) }])
      hips.push([{ x: maxX, y: eaveHeight, z: minZ }, { x: midX, y: ridgeY, z: round3(midZ - ridgeHalf) }])
      hips.push([{ x: minX, y: eaveHeight, z: maxZ }, { x: midX, y: ridgeY, z: round3(midZ + ridgeHalf) }])
      hips.push([{ x: maxX, y: eaveHeight, z: maxZ }, { x: midX, y: ridgeY, z: round3(midZ + ridgeHalf) }])
    }
  }
  return { planes, ridges, hips, valleys, ridgeY }
}

function deriveRoof(project, levels, previous) {
  const building = project.building
  const topFloor = [...building.floors].sort((a, b) => b.elevation - a.elevation)[0]
  const settings = previous?.roofSettings ?? {}
  const type = settings.type ?? (building.roof?.type === 'flat-slab-with-parapet' ? 'flat' : (building.roof?.type ?? 'flat'))
  const overhang = {
    north: 0.35, south: 0.35, east: 0.35, west: 0.35,
    ...(settings.overhang ?? {})
  }
  const pitch = settings.pitch ?? (type === 'flat' ? 2 : type === 'flat-slope' ? 5 : 30)
  const ridgeDirection = settings.ridgeDirection ?? (building.width >= building.depth ? 'x' : 'z')
  const eaveHeight = round3((topFloor?.elevation ?? 0) + building.floorHeight)
  const footprint = [
    { x: round3(-overhang.west), z: round3(-overhang.north) },
    { x: round3(building.width + overhang.east), z: round3(-overhang.north) },
    { x: round3(building.width + overhang.east), z: round3(building.depth + overhang.south) },
    { x: round3(-overhang.west), z: round3(building.depth + overhang.south) }
  ]
  const thickness = Math.max(0.12, Number(building.roof?.thickness) || LIMITS.roofThickness)
  const geometry = roofPlanes(type, footprint, eaveHeight, pitch, thickness, ridgeDirection)
  const roofLevel = levels.find(level => level.kind === 'roof')
  const flat = type === 'flat' || type === 'flat-slope'
  const prior = previous?.roofs?.[0]
  return {
    id: prior?.id ?? 'roof-main',
    type,
    levelId: roofLevel?.id ?? `level-roof`,
    footprint,
    pitch,
    ridgeDirection,
    eaveHeight,
    thickness,
    overhang,
    parapetHeight: flat ? (settings.parapetHeight ?? LIMITS.parapetHeight) : 0,
    parapetThickness: settings.parapetThickness ?? 0.23,
    drains: prior?.drains?.length ? prior.drains : flat ? [
      { x: round3(building.width - 1), z: round3(building.depth - 1) },
      { x: round3(1), z: round3(building.depth - 1) }
    ] : [],
    openings: prior?.openings ?? [],
    planes: geometry.planes,
    ridges: geometry.ridges,
    hips: geometry.hips,
    valleys: geometry.valleys,
    gutters: flat ? [] : [
      { side: 'north', length: round3(building.width + overhang.east + overhang.west) },
      { side: 'south', length: round3(building.width + overhang.east + overhang.west) }
    ],
    downpipes: flat ? [] : [{ x: round3(building.width - 0.2), z: round3(building.depth - 0.2), diameter: 0.1 }],
    trusses: flat ? null : { spacing: 0.6, member: '50 × 150 mm (schematic)', note: 'Schematic truss layout — not engineered.' },
    schematic: true,
    origin: 'derived',
    ifcType: 'IfcRoof',
    predefinedType: type === 'flat' || type === 'flat-slope' ? 'FLAT_ROOF' : type === 'shed' ? 'SHED_ROOF' : type === 'hip' ? 'HIP_ROOF' : type === 'gambrel' ? 'GAMBREL_ROOF' : type === 'mansard' ? 'MANSARD_ROOF' : 'GABLE_ROOF'
  }
}

// ---------------------------------------------------------------------------
// Fixtures and furniture
// ---------------------------------------------------------------------------

function placeOnWall(wall, room, distanceFromStart, depth, sideHint = 0) {
  const point = wallAtPosition(wall, distanceFromStart)
  const centroid = polygonCentroid(room.boundary)
  const nx = -Math.sin(point.angle)
  const nz = Math.cos(point.angle)
  const cross = (centroid.x - point.x) * nx + (centroid.z - point.z) * nz
  const side = Math.sign(cross) || sideHint || 1
  return {
    x: round3(point.x + nx * side * (wall.thickness / 2 + depth / 2 + 0.03)),
    z: round3(point.z + nz * side * (wall.thickness / 2 + depth / 2 + 0.03)),
    rotation: round3((point.angle * 180) / Math.PI + (side > 0 ? 90 : -90))
  }
}

function longestWetWall(room, wallMap) {
  const candidates = (room.boundaryWalls ?? []).map(id => wallMap.get(id)).filter(wall => wall && wall.kind !== 'parapet')
  if (candidates.length === 0) return null
  return candidates.sort((a, b) => wallLength(b) - wallLength(a))[0]
}

function deriveFixtures(rooms, wallMap, previous) {
  const removed = new Set(previous?.removedFixtures ?? [])
  const custom = (previous?.fixtures ?? []).filter(item => item.origin === 'drawn' && !removed.has(item.id) && (!item.roomId || rooms.some(room => room.id === item.roomId)))
  const edits = previous?.fixtureEdits ?? {}
  const result = []
  for (const room of rooms) {
    if (room.origin !== 'derived' || !room.wet) continue
    const rule = ROOM_RULES[room.type]
    const wall = longestWetWall(room, wallMap)
    if (!wall) continue
    const length = wallLength(wall)
    let cursor = Math.min(0.6, length / 3)
    for (const type of rule?.fixtures ?? []) {
      const spec = FIXTURE_LIBRARY[type]
      if (!spec) continue
      if (cursor + spec.width > length - 0.3) cursor = Math.min(0.6, length / 3)
      const placed = placeOnWall(wall, room, cursor + spec.width / 2, spec.depth)
      const fixtureId = `fixture-${room.id}-${type}`
      if (removed.has(fixtureId)) {
        cursor += spec.width + spec.clearance
        continue
      }
      result.push({
        id: fixtureId,
        type,
        roomId: room.id,
        wallId: wall.id,
        x: placed.x,
        z: placed.z,
        rotation: placed.rotation,
        width: spec.width,
        depth: spec.depth,
        height: spec.height,
        clearance: spec.clearance,
        wetWall: spec.wetWall,
        origin: 'derived',
        ifcType: type === 'extract' ? 'IfcFurnishingElement' : 'IfcSanitaryTerminal',
        ...(edits[`fixture-${room.id}-${type}`] ?? {})
      })
      cursor += spec.width + spec.clearance
    }
  }
  return [...result, ...custom]
}

function deriveFurniture(rooms, wallMap, previous) {
  const removed = new Set(previous?.removedFurniture ?? [])
  const custom = (previous?.furniture ?? []).filter(item => item.origin === 'drawn' && !removed.has(item.id) && (!item.roomId || rooms.some(room => room.id === item.roomId)))
  const edits = previous?.furnitureEdits ?? {}
  const result = []
  const schemes = {
    bedroom: ['bed-double', 'wardrobe'],
    living: ['sofa', 'coffee-table', 'dining-table'],
    office: ['desk', 'chair'],
    kitchen: ['counter', 'fridge']
  }
  for (const room of rooms) {
    if (room.origin !== 'derived') continue
    const scheme = schemes[room.type] ?? []
    const wall = longestWetWall(room, wallMap)
    if (!wall || scheme.length === 0) continue
    const centroid = room.centroid
    let index = 0
    for (const type of scheme) {
      const spec = FURNITURE_LIBRARY[type]
      if (!spec) continue
      const offset = index === 0
        ? { x: centroid.x, z: centroid.z }
        : placeOnWall(wall, room, Math.min(wallLength(wall) - 0.8, 1 + index * 1.3), spec.depth)
      const furnitureId = `furniture-${room.id}-${type}`
      if (removed.has(furnitureId)) {
        index += 1
        continue
      }
      result.push({
        id: furnitureId,
        type,
        category: spec.category,
        roomId: room.id,
        x: round3(offset.x),
        z: round3(offset.z),
        rotation: round3(offset.rotation ?? 0),
        width: spec.width,
        depth: spec.depth,
        height: spec.height,
        layer: spec.layer,
        locked: false,
        nonPrinting: false,
        origin: 'derived',
        ifcType: 'IfcFurnishingElement',
        ...(edits[`furniture-${room.id}-${type}`] ?? {})
      })
      index += 1
    }
  }
  return [...result, ...custom]
}

// ---------------------------------------------------------------------------
// Surface-level finishes
// ---------------------------------------------------------------------------

export function finishMaterialId(value, fallback = 'plaster') {
  if (!value) return fallback
  if (MATERIALS[value]) return value
  if (MATERIALS[value] === undefined && ROOM_FINISH_IDS.includes(value)) return value
  return fallback
}

function finishSurface(id, kind, elementId, materialId, area, perimeter, extra = {}) {
  const material = MATERIALS[materialId] ?? MATERIALS.plaster
  return {
    id,
    surfaceId: id,
    kind,
    elementId,
    finishId: materialId,
    materialId: material.id,
    colour: material.colour,
    textureKey: material.textureSet,
    area: round3(Math.max(0, area)),
    perimeter: round3(Math.max(0, perimeter)),
    ...extra
  }
}

function deriveFinishes(arch, rooms, walls, openings, roof, overrides = {}) {
  const wallMap = new Map(walls.map(wall => [wall.id, wall]))
  const roomMap = new Map(rooms.map(room => [room.id, room]))
  const finishes = []
  for (const room of rooms) {
    const defaults = ROOM_TYPE_DEFAULTS[room.type] ?? ROOM_TYPE_DEFAULTS.other
    const floorFinish = finishMaterialId(overrides[`floor-${room.id}`] ?? room.floorFinish ?? defaults.floorFinish, 'terrazzo')
    const ceilingFinish = finishMaterialId(overrides[`ceiling-${room.id}`] ?? room.ceilingFinish ?? defaults.ceilingFinish, 'plaster')
    finishes.push(finishSurface(`floor-${room.id}`, 'floor', room.id, floorFinish, room.netArea, room.perimeter, { roomId: room.id }))
    finishes.push(finishSurface(`ceiling-${room.id}`, 'ceiling', room.id, ceilingFinish, room.netArea, room.perimeter, { roomId: room.id }))
    const skirtingFinish = finishMaterialId(defaults.skirting, 'timber')
    finishes.push(finishSurface(`skirting-${room.id}`, 'skirting', room.id, skirtingFinish, room.perimeter * 0.1, room.perimeter, { roomId: room.id }))
    for (const wallId of room.boundaryWalls ?? []) {
      const wall = wallMap.get(wallId)
      if (!wall) continue
      const hosted = openings.filter(opening => opening.hostWallId === wallId)
      const centroid = room.centroid
      const openingArea = hosted.filter(opening => {
        const point = wallAtPosition(wall, opening.positionAlongWall)
        return Math.hypot(point.x - centroid.x, point.z - centroid.z) < Math.max(room.grossArea ** 0.5, 1.2)
      }).reduce((sum, opening) => sum + opening.width * opening.height, 0)
      const area = Math.max(0, wallLength(wall) * room.ceilingHeight - openingArea)
      const side = wall.kind === 'exterior' ? 'exterior' : 'interior'
      const id = `wall-${wall.id}-${room.id}`
      const finishId = finishMaterialId(overrides[id] ?? room.wallFinish ?? defaults.wallFinish, side === 'exterior' ? 'plaster' : 'plaster')
      finishes.push(finishSurface(id, 'wall-face', wall.id, finishId, area, wallLength(wall), { roomId: room.id, wallId: wall.id, side }))
    }
  }
  for (const wall of walls.filter(item => item.kind === 'exterior')) {
    const hosted = openings.filter(opening => opening.hostWallId === wall.id)
    const openingArea = hosted.reduce((sum, opening) => sum + opening.width * opening.height, 0)
    const id = `exterior-${wall.id}`
    const finishId = finishMaterialId(overrides[id] ?? 'plaster', 'plaster')
    finishes.push(finishSurface(id, 'wall-face', wall.id, finishId, wallLength(wall) * wall.height - openingArea, wallLength(wall), { wallId: wall.id, side: 'exterior' }))
  }
  if (roof) {
    const overhangArea = Math.max(0, ARCH_SOFFIT_FACTOR(roof))
    if (overhangArea > 0) {
      finishes.push(finishSurface('soffit-roof', 'soffit', roof.id, finishMaterialId(overrides['soffit-roof'] ?? 'plaster', 'plaster'), overhangArea, polygonPerimeter(roof.footprint), { side: 'exterior' }))
    }
    const roofArea = (roof.planes ?? []).reduce((sum, plane) => sum + plane.area, 0)
    finishes.push(finishSurface('roof-top', 'roof-top', roof.id, finishMaterialId(overrides['roof-top'] ?? 'slate', 'slate'), roofArea, polygonPerimeter(roof.footprint), { side: 'exterior' }))
  }
  return finishes
}

function ARCH_SOFFIT_FACTOR(roof) {
  const o = roof.overhang ?? {}
  const average = ((o.north ?? 0) + (o.south ?? 0) + (o.east ?? 0) + (o.west ?? 0)) / 4
  return polygonPerimeter(roof.footprint) * average
}

// ---------------------------------------------------------------------------
// Levels, voids, railings and the full projection
// ---------------------------------------------------------------------------

export function deriveLevels(building) {
  const levels = building.floors.map((floor, index) => ({
    id: `level-${floor.id}`,
    name: floor.name,
    elevation: round3(floor.elevation),
    floorHeight: round3(building.floorHeight),
    planCut: round3(floor.elevation + Math.min(1.2, building.floorHeight * 0.45)),
    kind: 'storey',
    floorId: floor.id,
    index,
    ifcType: 'IfcBuildingStorey'
  }))
  const top = [...building.floors].sort((a, b) => b.elevation - a.elevation)[0]
  const topElevation = top ? top.elevation + building.floorHeight : building.floorHeight
  levels.push({
    id: 'level-roof',
    name: 'Roof',
    elevation: round3(topElevation),
    floorHeight: 0.3,
    planCut: round3(topElevation + 1),
    kind: 'roof',
    ifcType: 'IfcBuildingStorey'
  })
  return levels
}

function deriveVoids(project, levels, previous) {
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  const derived = []
  for (const floor of project.building.floors) {
    const level = levels.find(item => item.floorId === floor.id)
    const levelIndex = project.building.floors.findIndex(item => item.id === floor.id)
    const nextFloor = project.building.floors[levelIndex + 1]
    const nextLevel = nextFloor ? levels.find(item => item.floorId === nextFloor.id) : levels.find(item => item.kind === 'roof')
    for (const voidItem of floor.voids ?? []) {
      derived.push({
        id: voidItem.id,
        kind: voidItem.kind ?? 'stair',
        fromLevelId: level?.id ?? `level-${floorById.get(floor.id)?.id}`,
        toLevelId: nextLevel?.id ?? 'level-roof',
        boundary: [
          { x: round3(voidItem.x), z: round3(voidItem.z) },
          { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z) },
          { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z + voidItem.depth) },
          { x: round3(voidItem.x), z: round3(voidItem.z + voidItem.depth) }
        ],
        origin: 'derived',
        ifcType: voidItem.kind === 'courtyard' ? 'IfcSpace' : 'IfcOpeningElement'
      })
    }
  }
  const drawn = (previous?.voids ?? []).filter(item => item.origin === 'drawn')
  return [...derived, ...drawn]
}

function deriveRailings(project, stairs, previous) {
  const derived = []
  for (const stair of stairs) {
    if (stair.origin !== 'derived') continue
    const width = stair.width
    const length = stair.flights?.reduce((sum, flight) => sum + flight.length, 0) ?? 0
    if (length <= 0) continue
    const floor = project.building.floors.find(item => item.id === stair.fromFloorId)
    if (!floor) continue
    // The opening boundary is already in plan coordinates; rails run along both
    // long sides of the stair. This is a guard marker, not an engineered design.
    const boundary = stair.opening.boundary
    const north = [boundary[0], boundary[1]]
    const south = [boundary[3], boundary[2]]
    derived.push({
      id: `${stair.id}-rail-north`,
      levelId: `level-${floor.id}`,
      path: north,
      height: 1.0,
      type: 'stair-guard',
      note: 'Schematic guard — verify height, infill and fixing with a designer.',
      origin: 'derived',
      ifcType: 'IfcRailing'
    })
    derived.push({
      id: `${stair.id}-rail-south`,
      levelId: `level-${floor.id}`,
      path: south,
      height: 1.0,
      type: 'stair-guard',
      note: 'Schematic guard — verify height, infill and fixing with a designer.',
      origin: 'derived',
      ifcType: 'IfcRailing'
    })
  }
  const drawn = (previous?.railings ?? []).filter(item => item.origin === 'drawn')
  return [...derived, ...drawn]
}

export function hashArchSource(project) {
  const arch = project.arch ?? {}
  const source = JSON.stringify({
    building: project.building,
    wallEdits: arch.wallEdits ?? {},
    spaceEdits: arch.spaceEdits ?? {},
    openingEdits: arch.openingEdits ?? {},
    stairEdits: arch.stairEdits ?? {},
    removedWalls: arch.removedWalls ?? [],
    removedRooms: arch.removedRooms ?? [],
    roofSettings: arch.roofSettings ?? {},
    drawn: {
      walls: (arch.walls ?? []).filter(item => item.origin === 'drawn').map(item => item.id),
      rooms: (arch.rooms ?? []).filter(item => item.origin === 'drawn').map(item => item.id)
    }
  })
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function defaultDraft(previous) {
  return {
    activeLayer: 'A-WALL-EXT',
    visibleLayers: Object.fromEntries(DRAFT_LAYERS.map(layer => [layer.id, layer.default])),
    dimensionStyle: 'ARCH-100',
    snapModes: ['endpoint', 'midpoint', 'intersection', 'perpendicular'],
    ortho: true,
    polar: false,
    polarAngle: 45,
    gridSize: 0.25,
    showGrid: true,
    ...(previous?.draft ?? {})
  }
}

export function deriveArch(project) {
  const previous = project.arch ?? {}
  const building = project.building
  const levels = deriveLevels(building)
  const walls = []
  const rooms = []
  const openings = []
  const markCounters = { door: 0, window: 0, room: 0 }
  const floors = building.floors
  for (const floor of floors) {
    const level = levels.find(item => item.floorId === floor.id)
    const openingsByWall = new Map()
    for (const opening of floor.openings ?? []) {
      if (!openingsByWall.has(opening.hostWallId)) openingsByWall.set(opening.hostWallId, [])
      openingsByWall.get(opening.hostWallId).push(opening.id)
    }
    const floorWalls = deriveWalls(project, floor, level, previous, openingsByWall)
    walls.push(...floorWalls)
    const floorRooms = deriveRooms(project, floor, level, floorWalls, previous)
    rooms.push(...floorRooms)
    const result = deriveOpenings(project, floor, level, floorWalls, previous)
    openings.push(...result.openings)
    markCounters.door = Math.max(markCounters.door, result.counters.door)
    markCounters.window = Math.max(markCounters.window, result.counters.window)
  }
  markCounters.room = rooms.reduce((max, room) => {
    const value = Number(String(room.number ?? '').replace(/[^0-9]/g, ''))
    return Number.isFinite(value) ? Math.max(max, value) : max
  }, 0)
  const stairs = deriveStairs(project, previous)
  const roof = deriveRoof(project, levels, previous)
  const slabs = deriveSlabs(project, levels)
  const wallMap = new Map(walls.map(wall => [wall.id, wall]))
  const fixtures = deriveFixtures(rooms, wallMap, previous)
  const furniture = deriveFurniture(rooms, wallMap, previous)
  const railings = deriveRailings(project, stairs, previous)
  const voids = deriveVoids(project, levels, previous)
  const overrides = previous.finishOverrides ?? {}
  const finishes = deriveFinishes({ levels }, rooms, walls, openings, roof, overrides)
  const assemblies = [...DEFAULT_ASSEMBLIES]
  for (const wall of walls) {
    if (!assemblies.some(item => item.id === wall.assemblyId)) {
      assemblies.push({ id: wall.assemblyId, name: `${wall.kind} assembly`, layers: wall.layers })
    }
  }
  const arch = {
    version: ARCH_MODEL_VERSION,
    sourceHash: hashArchSource(project),
    levels,
    walls,
    rooms,
    openings,
    stairs,
    ramps: (previous.ramps ?? []).filter(item => item.origin === 'drawn'),
    lifts: (previous.lifts ?? []).filter(item => item.origin === 'drawn'),
    slabs,
    roofs: [roof],
    fixtures,
    furniture,
    railings,
    voids,
    assemblies,
    materials: Object.entries(MATERIALS).map(([id, material]) => ({
      id,
      name: material.name,
      category: material.category,
      colour: material.colour,
      textureKey: material.textureSet,
      costRate: material.costRate,
      uValue: material.uValue
    })),
    schedules: { doors: true, windows: true, finishes: true, rooms: true, walls: true, furniture: true, ...(previous.schedules ?? {}) },
    finishOverrides: overrides,
    finishes,
    annotations: (previous.annotations ?? []).filter(item => !(previous.removedAnnotations ?? []).includes(item.id)),
    dimensions: (previous.dimensions ?? []).filter(item => !(previous.removedAnnotations ?? []).includes(item.id)),
    draft: defaultDraft(previous),
    markCounters,
    wallEdits: previous.wallEdits ?? {},
    spaceEdits: previous.spaceEdits ?? {},
    openingEdits: previous.openingEdits ?? {},
    stairEdits: previous.stairEdits ?? {},
    furnitureEdits: previous.furnitureEdits ?? {},
    fixtureEdits: previous.fixtureEdits ?? {},
    removedFurniture: previous.removedFurniture ?? [],
    removedFixtures: previous.removedFixtures ?? [],
    removedAnnotations: previous.removedAnnotations ?? [],
    removedWalls: previous.removedWalls ?? [],
    removedRooms: previous.removedRooms ?? [],
    roofSettings: previous.roofSettings ?? {}
  }
  return arch
}

export function withArch(project) {
  const next = project
  next.arch = deriveArch(next)
  return next
}
