// Preliminary structural model for a residential building.
// Grids, levels, columns, beams, slabs, shear walls, lintels, DPC, footings,
// retaining walls, loads, take-down and rule-based checks.
// Everything here is preliminary and schematic: not engineered, not for construction.

import { LIMITS, ROOM_RULES } from './design-catalog.mjs'
import { makeId } from './design-geometry.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000
const round2 = value => Math.round((Number(value) || 0) * 100) / 100
const EPS = LIMITS.epsilon

export const STRUCT_MODEL_VERSION = 1
export const STRUCT_DISCLAIMER = 'Preliminary only - structural engineer review required before construction.'
export const CHECK_STATUSES = Object.freeze(['PASS', 'WARN', 'FAIL', 'NOT CHECKED'])

// ---------------------------------------------------------------------------
// Catalogues
// ---------------------------------------------------------------------------

export const COLUMN_SHAPES = Object.freeze([
  { id: 'rect', label: 'Rectangular', required: true },
  { id: 'square', label: 'Square', required: true },
  { id: 'circular', label: 'Circular', required: true },
  { id: 'L', label: 'L-shaped (data only)', required: false },
  { id: 'T', label: 'T-shaped (data only)', required: false },
  { id: 'plus', label: 'Plus-shaped (data only)', required: false }
])

export const BEAM_TYPES = Object.freeze([
  { id: 'primary', label: 'Primary beam', limit: 16 },
  { id: 'secondary', label: 'Secondary beam', limit: 18 },
  { id: 'tie', label: 'Tie beam', limit: 21 },
  { id: 'plinth', label: 'Plinth beam', limit: 21 },
  { id: 'grade', label: 'Grade beam', limit: 21 },
  { id: 'ring', label: 'Ring beam', limit: 21 },
  { id: 'cantilever', label: 'Cantilever beam', limit: 8 },
  { id: 'hidden', label: 'Hidden beam (depth = slab)', limit: 21 }
])

export const SLAB_TYPES = Object.freeze([
  { id: 'one-way', label: 'One-way slab', rule: 'L / 28 (continuous)', divisor: 28, min: 0.1 },
  { id: 'two-way', label: 'Two-way slab', rule: 'Ln / 36 (ACI thumb rule)', divisor: 36, min: 0.125 },
  { id: 'flat-slab', label: 'Flat slab', rule: 'Ln / 30 with drop panels', divisor: 30, min: 0.15 },
  { id: 'flat-plate', label: 'Flat plate', rule: 'Ln / 33', divisor: 33, min: 0.15 },
  { id: 'beam-and-slab', label: 'Beam-and-slab', rule: 'Ln / 36 (two-way panel)', divisor: 36, min: 0.125 },
  { id: 'ribbed', label: 'Ribbed / waffle (schematic)', rule: 'Ln / 30 rib spacing check', divisor: 30, min: 0.1 },
  { id: 'cantilever', label: 'Cantilever slab', rule: 'L / 10', divisor: 10, min: 0.1 },
  { id: 'sunken', label: 'Sunken slab (wet area)', rule: 'Ln / 36 + 50 mm drop', divisor: 36, min: 0.125 },
  { id: 'roof', label: 'Roof slab', rule: 'Ln / 36', divisor: 36, min: 0.125 }
])

export const FOOTING_TYPES = Object.freeze([
  { id: 'isolated', label: 'Isolated footing', ifcType: 'IfcFooting' },
  { id: 'combined', label: 'Combined footing', ifcType: 'IfcFooting' },
  { id: 'strip', label: 'Strip footing', ifcType: 'IfcFooting' },
  { id: 'raft', label: 'Raft / mat (schematic)', ifcType: 'IfcSlab' }
])

export const RETAINING_TYPES = Object.freeze([
  { id: 'gravity', label: 'Gravity wall (masonry / mass concrete)' },
  { id: 'cantilever', label: 'Cantilever RCC wall' },
  { id: 'counterfort', label: 'Counterfort (data only)' }
])

export const DPC_MATERIALS = Object.freeze([
  { id: 'bitumen', label: 'Bitumen membrane' },
  { id: 'pvc', label: 'PVC membrane' },
  { id: 'rich-concrete', label: 'Rich concrete 1:2:4' }
])

export const STRUCT_LAYERS = Object.freeze([
  { id: 'S-GRID', name: 'Structural grid' },
  { id: 'S-COL', name: 'Columns' },
  { id: 'S-BEAM', name: 'Beams' },
  { id: 'S-SLAB', name: 'Slabs' },
  { id: 'S-WALL', name: 'Shear / structural walls' },
  { id: 'S-FOOT', name: 'Footings' },
  { id: 'S-REBAR', name: 'Reinforcement' },
  { id: 'S-DIMS', name: 'Dimensions' },
  { id: 'S-ANNO', name: 'Annotation' }
])

export const CONCRETE_GRADES = Object.freeze([
  { id: 'C16/20', label: 'C16/20', fck: 16, psi: 2320, use: 'Blinding / lean concrete' },
  { id: 'C20/25', label: 'C20/25', fck: 20, psi: 2900, use: 'Footings, plinth' },
  { id: 'C25/30', label: 'C25/30', fck: 25, psi: 3625, use: 'Columns, beams, slabs' },
  { id: 'C30/37', label: 'C30/37', fck: 30, psi: 4350, use: 'Higher-strength frame' },
  { id: 'C35/45', label: 'C35/45', fck: 35, psi: 5075, use: 'Shear walls, heavy loads' }
])

export const STEEL_GRADES = Object.freeze([
  { id: 'Grade 40', label: 'Grade 40 (280 MPa)', fy: 280 },
  { id: 'Grade 60', label: 'Grade 60 (420 MPa)', fy: 420 },
  { id: 'Grade 75', label: 'Grade 75 (500 MPa)', fy: 500 }
])

export const MASONRY_GRADES = Object.freeze([
  { id: 'brick-7.5', label: 'Brick masonry 7.5 MPa (typical)', f: 7.5, note: 'Typical value - verify with a materials test.' },
  { id: 'block-5', label: 'Concrete block 5 MPa (typical)', f: 5, note: 'Typical value - verify with a materials test.' },
  { id: 'custom', label: 'Custom / not provided', f: null, note: 'Strength not provided.' }
])

export const BAR_SIZES = Object.freeze([
  { id: '#3', metric: '10 mm', diameter: 10, area: 78.5 },
  { id: '#4', metric: '13 mm', diameter: 13, area: 126.7 },
  { id: '#5', metric: '16 mm', diameter: 16, area: 201.1 },
  { id: '#6', metric: '20 mm', diameter: 20, area: 314.2 },
  { id: '#8', metric: '25 mm', diameter: 25, area: 490.9 }
])

export const SHAPE_CODES = Object.freeze([
  { id: '00', label: 'Straight', bends: 0 },
  { id: '11', label: '90 deg hook one end', bends: 1 },
  { id: '21', label: 'U-bar / 180 hook', bends: 2 },
  { id: '31', label: 'Cranked top bar', bends: 2 },
  { id: '41', label: 'Closed stirrup / tie', bends: 4 },
  { id: '51', label: 'Chair bar', bends: 4 }
])

export const LIVE_LOAD_PRESETS = Object.freeze({
  residential: { id: 'residential', label: 'Residential', value: 2.0 },
  office: { id: 'office', label: 'Office', value: 3.0 },
  'roof-accessible': { id: 'roof-accessible', label: 'Roof accessible', value: 1.5 },
  'roof-inaccessible': { id: 'roof-inaccessible', label: 'Roof inaccessible', value: 0.75 },
  stair: { id: 'stair', label: 'Stair', value: 3.0 },
  balcony: { id: 'balcony', label: 'Balcony', value: 3.0 },
  storage: { id: 'storage', label: 'Storage', value: 5.0 }
})

export const DEAD_LOAD_DEFAULTS = Object.freeze({
  concreteDensity: 24, masonryDensity: 20, steelDensity: 78.5,
  floorFinish: 1.5, ceilingServices: 0.25, partitionAllowance: 1.0
})

export const SEISMIC_ZONES = Object.freeze([
  { id: 'unknown', label: 'Unknown / not provided', z: null },
  { id: 'zone-1', label: 'Zone 1 (Z = 0.075)', z: 0.075 },
  { id: 'zone-2a', label: 'Zone 2A (Z = 0.15)', z: 0.15 },
  { id: 'zone-2b', label: 'Zone 2B (Z = 0.2)', z: 0.2 },
  { id: 'zone-3', label: 'Zone 3 (Z = 0.3)', z: 0.3 },
  { id: 'zone-4', label: 'Zone 4 (Z = 0.4)', z: 0.4 }
])

export const STRUCTURE_TYPES = Object.freeze({
  'rcc-frame': { id: 'rcc-frame', label: 'RCC moment frame', R: 8.5 },
  mixed: { id: 'mixed', label: 'Mixed frame + walls', R: 6.5 },
  'load-bearing': { id: 'load-bearing', label: 'Load-bearing masonry', R: 4.5 },
  'shear-wall': { id: 'shear-wall', label: 'RCC shear wall', R: 5.5 }
})

export const LOAD_COMBINATIONS = Object.freeze([
  { id: 'service', name: 'Service: D + L', factors: { D: 1, L: 1 } },
  { id: 'u1', name: '1.4D', factors: { D: 1.4 } },
  { id: 'u2', name: '1.2D + 1.6L', factors: { D: 1.2, L: 1.6 } },
  { id: 'u3', name: '1.2D + 0.5L + 1.0E', factors: { D: 1.2, L: 0.5, E: 1.0 } },
  { id: 'u4', name: '0.9D + 1.0E', factors: { D: 0.9, E: 1.0 } },
  { id: 'u5', name: '1.2D + 1.0W + 0.5L', factors: { D: 1.2, W: 1.0, L: 0.5 } }
])

export const COVER_BY_ELEMENT = Object.freeze({
  slab: 0.02, beam: 0.025, column: 0.04, footing: 0.05, 'footing-earth-face': 0.075, lintel: 0.025
})

export const STRUCT_CHECK_LIMITS = Object.freeze({
  minColumnSize: 0.23,
  columnWarnSize: 0.23,
  maxSlenderness: 12,
  beamMinWidth: 0.23,
  beamMinDepth: 0.3,
  cantileverWarnSpan: 2.0,
  longSpanWarn: 6.0,
  lintelMinBearing: 0.15,
  lintelWarnSpan: 2.4,
  shearWallMinThickness: 0.15,
  shearWallMaxAspect: 3,
  footingMinThickness: 0.3,
  retainingMinFosOverturning: 1.5,
  retainingMinFosSliding: 1.5
})

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function gridLabel(index) {
  let label = ''
  let value = Math.max(0, Math.floor(index))
  do {
    label = String.fromCharCode(65 + (value % 26)) + label
    value = Math.floor(value / 26) - 1
  } while (value >= 0)
  return label
}

export function rebarUnitWeight(diameter) {
  // Metric formula d^2 / 162 kg per metre (d in mm).
  return round3((Number(diameter) || 0) ** 2 / 162)
}

export function rebarWeight(diameter, length, count = 1) {
  return round3(rebarUnitWeight(diameter) * (Number(length) || 0) * (Number(count) || 1))
}

export function ceilTo(value, increment) {
  if (!increment) return value
  return Math.round(Math.ceil((Number(value) - 1e-9) / increment) * increment * 1000) / 1000
}

function statusFromRatio(ratio, warnAt = 0.9) {
  if (ratio == null || !Number.isFinite(ratio)) return 'NOT CHECKED'
  if (ratio > 1.0001) return 'FAIL'
  if (ratio > warnAt) return 'WARN'
  return 'PASS'
}

function severityFor(status) {
  if (status === 'FAIL') return 'error'
  if (status === 'WARN') return 'warning'
  return 'info'
}

function check(id, code, elementId, elementType, status, title, message, extra = {}) {
  return {
    id, code, elementId, elementType, status,
    severity: extra.severity ?? severityFor(status),
    title, message,
    formula: extra.formula ?? null,
    inputs: extra.inputs ?? {},
    assumption: extra.assumption ?? null,
    fix: extra.fix ?? null,
    ifcType: extra.ifcType ?? null
  }
}

function spacingAround(value, positions) {
  const sorted = [...new Set(positions.map(item => round3(item)))].sort((a, b) => a - b)
  const index = sorted.findIndex(item => Math.abs(item - value) < EPS)
  if (index < 0) return { before: 0, after: 0, total: 0 }
  const before = index > 0 ? round3(value - sorted[index - 1]) : 0
  const after = index < sorted.length - 1 ? round3(sorted[index + 1] - value) : 0
  return { before, after, total: round3(before / 2 + after / 2) }
}

export function tribWidth(value, positions, fallback = 4.5) {
  const spacing = spacingAround(value, positions)
  if (spacing.total > EPS) return spacing.total
  if (spacing.after > EPS) return spacing.after
  if (spacing.before > EPS) return spacing.before
  return fallback
}

function hashString(seed) {
  let hash = 2166136261
  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function hashStructureSource(project) {
  const source = {
    width: project.building.width,
    depth: project.building.depth,
    floorHeight: project.building.floorHeight,
    floors: project.building.floors.map(floor => ({ id: floor.id, elevation: floor.elevation, rooms: floor.rooms.length, openings: floor.openings.length })),
    wallThickness: project.building.wallThickness,
    openings: project.arch?.openings?.length ?? 0,
    settings: project.struct?.settings ?? null
  }
  return hashString(JSON.stringify(source))
}

// ---------------------------------------------------------------------------
// Settings and levels
// ---------------------------------------------------------------------------

export function defaultStructSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    codePreset: prior.codePreset ?? 'BCP-SP-2007',
    units: prior.units ?? 'metric',
    disclaimerAccepted: prior.disclaimerAccepted ?? false,
    mode: prior.mode ?? 'simple',
    constructionType: prior.constructionType ?? 'rcc-frame',
    columnPlacement: prior.columnPlacement ?? 'all',
    maxGridSpan: prior.maxGridSpan ?? 4.5,
    sbc: prior.sbc ?? null,
    sbcUnit: prior.sbcUnit ?? 'kPa',
    ngl: prior.ngl ?? -0.45,
    footingDepth: prior.footingDepth ?? 1.2,
    footingThickness: prior.footingThickness ?? 0.35,
    groundwaterDepth: prior.groundwaterDepth ?? null,
    windSpeed: prior.windSpeed ?? null,
    seismicZone: prior.seismicZone ?? 'unknown',
    importanceFactor: prior.importanceFactor ?? 1,
    responseFactor: prior.responseFactor ?? 2.5,
    structureType: prior.structureType ?? 'rcc-frame',
    livePreset: prior.livePreset ?? 'residential',
    roofLivePreset: prior.roofLivePreset ?? 'roof-inaccessible',
    deadLoads: { ...DEAD_LOAD_DEFAULTS, ...(prior.deadLoads ?? {}) },
    slabType: prior.slabType ?? 'beam-and-slab',
    columnMaterial: prior.columnMaterial ?? 'C25/30',
    beamMaterial: prior.beamMaterial ?? 'C25/30',
    slabMaterial: prior.slabMaterial ?? 'C25/30',
    footingMaterial: prior.footingMaterial ?? 'C20/25',
    steelGrade: prior.steelGrade ?? 'Grade 60',
    showGrid: prior.showGrid ?? true,
    showStructure: prior.showStructure ?? true,
    showUnderground: prior.showUnderground ?? false,
    rebarView: prior.rebarView ?? false,
    colourMode: prior.colourMode ?? 'type',
    exploded: prior.exploded ?? 0,
    dpc: prior.dpc ?? { enabled: true, material: 'bitumen', thickness: 0.04, verticalAtJunctions: true },
    band: prior.band ?? { sill: false, lintel: false },
    sectionCut: prior.sectionCut ?? null,
    simple: prior.simple ?? { soilType: 'unknown', city: '', constructionType: 'rcc-frame', typicalSpan: null, seismicZone: 'unknown' }
  }
}

export function structLevels(project, settings = {}) {
  const building = project.building
  const floors = building.floors
  const top = floors[floors.length - 1]
  const roofElevation = round3((top?.elevation ?? 0) + building.floorHeight)
  const ngl = round3(settings.ngl ?? -0.45)
  const footingDepth = Number(settings.footingDepth) || 1.2
  const footingThickness = Number(settings.footingThickness) || 0.35
  const footingBottom = round3(ngl - footingDepth)
  const footingTop = round3(footingBottom + footingThickness)
  const plinth = round3(ngl + 0.3)
  const levels = [
    { id: 'level-footing-bottom', name: 'Footing bottom', elevation: footingBottom, kind: 'foundation', visible: true, ifcType: 'IfcBuildingStorey' },
    { id: 'level-top-of-footing', name: 'Top of footing', elevation: footingTop, kind: 'foundation', visible: true, ifcType: 'IfcBuildingStorey' },
    { id: 'level-grade', name: 'Grade (NGL)', elevation: ngl, kind: 'grade', visible: true, ifcType: 'IfcBuildingStorey' },
    { id: 'level-plinth', name: 'Plinth / DPC', elevation: plinth, kind: 'plinth', visible: true, ifcType: 'IfcBuildingStorey' },
    ...floors.map((floor, index) => ({
      id: `level-${floor.id}`,
      name: `${floor.name} FFL`,
      elevation: round3(floor.elevation),
      floorHeight: round3(building.floorHeight),
      floorId: floor.id,
      index,
      kind: 'storey',
      visible: true,
      ifcType: 'IfcBuildingStorey'
    })),
    { id: 'level-roof', name: 'Roof slab', elevation: roofElevation, kind: 'roof', visible: true, ifcType: 'IfcBuildingStorey' },
    { id: 'level-parapet', name: 'Parapet top', elevation: round3(roofElevation + (project.arch?.roofs?.[0]?.parapetHeight ?? 0.6)), kind: 'parapet', visible: true, ifcType: 'IfcBuildingStorey' }
  ]
  return levels
}

function levelElevation(levels, id, fallback = 0) {
  return levels.find(level => level.id === id)?.elevation ?? fallback
}

// ---------------------------------------------------------------------------
// Grids
// ---------------------------------------------------------------------------

export function axisPositions(total, maxSpan) {
  const span = Number(maxSpan) > 0 ? Number(maxSpan) : 4.5
  const count = Math.max(1, Math.ceil((Number(total) || 0) / span))
  const spacing = round3((Number(total) || 0) / count)
  return Array.from({ length: count + 1 }, (_, index) => round3(index * spacing))
}

export function defaultGridLines(building, maxSpan = 4.5) {
  const lines = []
  axisPositions(building.width, maxSpan).forEach((offset, index) => lines.push({
    id: `grid-x-${index}`, axis: 'x', direction: 'z', label: gridLabel(index), offset,
    start: round3(-0.6), end: round3(building.depth + 0.6),
    bubbleStart: true, bubbleEnd: true, origin: 'derived', ifcType: 'IfcGridAxis'
  }))
  axisPositions(building.depth, maxSpan).forEach((offset, index) => lines.push({
    id: `grid-z-${index}`, axis: 'z', direction: 'x', label: String(index + 1), offset,
    start: round3(-0.6), end: round3(building.width + 0.6),
    bubbleStart: true, bubbleEnd: true, origin: 'derived', ifcType: 'IfcGridAxis'
  }))
  return lines
}

function deriveGrids(building, settings, previous) {
  const base = defaultGridLines(building, settings.maxGridSpan)
  const edits = previous.gridEdits ?? {}
  const removed = new Set(previous.removedGrids ?? [])
  const merged = base
    .filter(line => !removed.has(line.id))
    .map(line => ({ ...line, ...(edits[line.id] ?? {}) }))
  const drawn = (previous.drawnGrids ?? []).filter(line => !removed.has(line.id))
  return [...merged, ...drawn].sort((a, b) => (a.axis === b.axis ? a.offset - b.offset : a.axis.localeCompare(b.axis)))
}

// ---------------------------------------------------------------------------
// Seismic and wind (preliminary, coefficient-driven)
// ---------------------------------------------------------------------------

export function seismicParameters(settings = {}) {
  const zone = SEISMIC_ZONES.find(item => item.id === settings.seismicZone)
  const Z = zone?.z ?? null
  const I = Number(settings.importanceFactor) || 1
  const C = Number(settings.responseFactor) || 2.5
  const type = STRUCTURE_TYPES[settings.structureType] ?? STRUCTURE_TYPES['rcc-frame']
  const R = type.R
  if (Z == null) {
    return { available: false, reason: 'Seismic zone not provided. Choose a zone to run the preliminary base-shear estimate.', Z: null, I, C, R, Cs: null, formula: 'V = Cs x W, Cs = Z x I x C / R' }
  }
  const Cs = round3((Z * I * C) / R)
  return {
    available: true, Z, I, C, R, Cs, structureType: type.label,
    formula: 'V = Cs x W, Cs = Z x I x C / R',
    note: 'Simplified equivalent-static estimate (UBC-style coefficients). Verify the zone and coefficients with BCP:SP-2007 and a structural engineer.'
  }
}

export function windPressure(settings = {}) {
  const speed = Number(settings.windSpeed)
  if (!Number.isFinite(speed) || speed <= 0) {
    return { available: false, reason: 'Basic wind speed not provided.', q: null, formula: 'q = 0.613 x V^2 (N/m2), V in m/s' }
  }
  const q = round3(0.613 * speed * speed / 1000)
  return {
    available: true, speed, q,
    formula: 'q = 0.613 x V^2 (N/m2) = q_kPa',
    note: 'Simplified static pressure. Exposure, topography, shape factors and internal pressure are not modelled.'
  }
}

// ---------------------------------------------------------------------------
// Column capacity proxy
// ---------------------------------------------------------------------------

export function columnCapacityProxy({ width = 0.3, depth = 0.3, fck = 25, fy = 420, steelRatio = 0.01 }) {
  const Ag = width * depth * 1e6
  const As = Ag * steelRatio
  const phiPn = round3((0.65 * 0.8 * (0.85 * fck * (Ag - As) + fy * As)) / 1000)
  return {
    Ag: round3(Ag), As: round3(As), phiPn, steelRatio,
    formula: "phiPn = 0.65 x 0.80 x (0.85 f'c (Ag - As) + fy As), with As = 1% Ag (schematic)"
  }
}

export function beamDepthLimit(type) {
  return BEAM_TYPES.find(item => item.id === type)?.limit ?? 16
}

export function slabRule(type) {
  return SLAB_TYPES.find(item => item.id === type) ?? SLAB_TYPES[1]
}

// ---------------------------------------------------------------------------
// Derivation
// ---------------------------------------------------------------------------

function deriveColumns(project, grids, levels, settings, previous) {
  const xLines = grids.filter(line => line.axis === 'x').sort((a, b) => a.offset - b.offset)
  const zLines = grids.filter(line => line.axis === 'z').sort((a, b) => a.offset - b.offset)
  const xPositions = xLines.map(line => line.offset)
  const zPositions = zLines.map(line => line.offset)
  const edits = previous.columnEdits ?? {}
  const removed = new Set(previous.removedColumns ?? [])
  const baseLevel = levels.find(level => level.id === 'level-top-of-footing')
  const topLevel = levels.find(level => level.id === 'level-roof')
  const floors = project.building.floors.length
  const concrete = CONCRETE_GRADES.find(item => item.id === settings.columnMaterial) ?? CONCRETE_GRADES[2]
  const steel = STEEL_GRADES.find(item => item.id === settings.steelGrade) ?? STEEL_GRADES[1]
  const columns = []
  const placement = settings.columnPlacement
  for (const gx of xLines) {
    for (const gz of zLines) {
      const onXEdge = gx === xLines[0] || gx === xLines[xLines.length - 1]
      const onZEdge = gz === zLines[0] || gz === zLines[zLines.length - 1]
      const isEdge = onXEdge || onZEdge
      const isCorner = onXEdge && onZEdge
      if (placement === 'perimeter' && !isEdge) continue
      if (placement === 'corners' && !isCorner) continue
      const id = `col-${gx.id}-${gz.id}`
      if (removed.has(id)) continue
      const tributaryX = tribWidth(gx.offset, xPositions)
      const tributaryZ = tribWidth(gz.offset, zPositions)
      const tributaryArea = round3(tributaryX * tributaryZ)
      const edit = edits[id] ?? {}
      const shape = edit.shape ?? 'square'
      const suggestedSide = ceilTo(Math.max(0.23, Math.sqrt((tributaryArea * floors * 14) / (0.35 * concrete.fck * 1000))), 0.025)
      const width = edit.width ?? Math.min(0.6, suggestedSide)
      const depth = edit.depth ?? width
      const height = round3((topLevel?.elevation ?? 5.6) - (baseLevel?.elevation ?? -1.3))
      columns.push({
        id,
        mark: null,
        shape,
        width: round3(width),
        depth: round3(depth),
        diameter: shape === 'circular' ? round3(Math.min(width, depth)) : null,
        rotation: edit.rotation ?? 0,
        gridX: gx.label,
        gridZ: gz.label,
        gridXId: gx.id,
        gridZId: gz.id,
        x: round3(gx.offset + (edit.offsetX ?? 0)),
        z: round3(gz.offset + (edit.offsetZ ?? 0)),
        offsetX: round3(edit.offsetX ?? 0),
        offsetZ: round3(edit.offsetZ ?? 0),
        baseLevelId: edit.baseLevelId ?? baseLevel?.id ?? 'level-top-of-footing',
        topLevelId: edit.topLevelId ?? topLevel?.id ?? 'level-roof',
        materialId: edit.materialId ?? concrete.id,
        steelGradeId: edit.steelGradeId ?? steel.id,
        cover: edit.cover ?? COVER_BY_ELEMENT.column,
        confinementZone: edit.confinementZone ?? 0.45,
        reinforcementPreset: edit.reinforcementPreset ?? 'starter',
        fireRating: edit.fireRating ?? null,
        notes: edit.notes ?? [],
        origin: 'derived',
        ifcType: 'IfcColumn',
        floorsSupported: floors,
        tributaryArea,
        height,
        ...edit,
        id
      })
    }
  }
  for (const drawn of previous.drawnColumns ?? []) {
    if (removed.has(drawn.id)) continue
    columns.push({ ...drawn, ...(edits[drawn.id] ?? {}) })
  }
  return columns
}

function deriveBeams(project, grids, columns, levels, settings, previous) {
  const edits = previous.beamEdits ?? {}
  const removed = new Set(previous.removedBeams ?? [])
  const floors = project.building.floors
  const roofElevation = levels.find(level => level.id === 'level-roof')?.elevation ?? 5.6
  const plinthElevation = levels.find(level => level.id === 'level-plinth')?.elevation ?? -0.15
  const gradeElevation = levels.find(level => level.id === 'level-top-of-footing')?.elevation ?? -1.3
  const columnsByGrid = new Map()
  for (const column of columns) {
    if (!columnsByGrid.has(column.gridXId)) columnsByGrid.set(column.gridXId, [])
    columnsByGrid.get(column.gridXId).push(column)
  }
  const columnsByGridZ = new Map()
  for (const column of columns) {
    if (!columnsByGridZ.has(column.gridZId)) columnsByGridZ.set(column.gridZId, [])
    columnsByGridZ.get(column.gridZId).push(column)
  }
  const beams = []
  const pushBeam = (start, end, levelId, levelKey, elevation, type, floorId = null) => {
    const length = round3(Math.hypot(end.x - start.x, end.z - start.z))
    if (length < 0.3) return
    const id = `beam-${levelKey}-${start.id}-${end.id}`
    if (removed.has(id)) return
    const edit = edits[id] ?? {}
    const span = length
    const suggestedDepth = ceilTo(Math.max(STRUCT_CHECK_LIMITS.beamMinDepth, span / 12), 0.025)
    const width = edit.width ?? Math.max(STRUCT_CHECK_LIMITS.beamMinWidth, ceilTo(suggestedDepth / 2, 0.025))
    const depth = edit.depth ?? suggestedDepth
    beams.push({
      id, mark: null, type: edit.type ?? type,
      width: round3(width), depth: round3(depth),
      length: span,
      startSupportId: start.id, endSupportId: end.id,
      startSupportKind: 'column', endSupportKind: 'column',
      startOffset: round3(edit.startOffset ?? 0), endOffset: round3(edit.endOffset ?? 0),
      levelId, levelKey, elevation: round3(elevation),
      topOffset: round3(edit.topOffset ?? 0),
      bottomOffset: round3(edit.bottomOffset ?? 0),
      floorId,
      materialId: edit.materialId ?? settings.beamMaterial,
      steelGradeId: edit.steelGradeId ?? settings.steelGrade,
      cover: edit.cover ?? COVER_BY_ELEMENT.beam,
      cantilever: Boolean(edit.cantilever),
      hidden: Boolean(edit.hidden),
      points: [{ x: start.x, z: start.z }, { x: end.x, z: end.z }],
      rotation: Math.atan2(end.z - start.z, end.x - start.x),
      notes: edit.notes ?? [],
      origin: 'derived',
      ifcType: 'IfcBeam'
    })
  }
  // Floor beam levels: ceiling of every storey (last one is the roof slab).
  floors.forEach((floor, index) => {
    const elevation = index === floors.length - 1 ? roofElevation : round3(floor.elevation + project.building.floorHeight)
    const levelKey = `floor-${floor.id}-top`
    const levelId = index === floors.length - 1 ? 'level-roof' : `level-${floors[index + 1].id}`
    for (const [gridId, list] of columnsByGrid) {
      const sorted = [...list].sort((a, b) => a.z - b.z)
      for (let i = 0; i < sorted.length - 1; i += 1) pushBeam(sorted[i], sorted[i + 1], levelId, levelKey, elevation, 'primary', floor.id)
      void gridId
    }
    for (const list of columnsByGridZ.values()) {
      const sorted = [...list].sort((a, b) => a.x - b.x)
      for (let i = 0; i < sorted.length - 1; i += 1) pushBeam(sorted[i], sorted[i + 1], levelId, levelKey, elevation, 'primary', floor.id)
    }
  })
  // Plinth ring beams connect every column at plinth level.
  for (const list of columnsByGrid.values()) {
    const sorted = [...list].sort((a, b) => a.z - b.z)
    for (let i = 0; i < sorted.length - 1; i += 1) pushBeam(sorted[i], sorted[i + 1], 'level-plinth', 'plinth', plinthElevation, 'plinth')
  }
  for (const list of columnsByGridZ.values()) {
    const sorted = [...list].sort((a, b) => a.x - b.x)
    for (let i = 0; i < sorted.length - 1; i += 1) pushBeam(sorted[i], sorted[i + 1], 'level-plinth', 'plinth', plinthElevation, 'plinth')
  }
  // Grade beams around the perimeter at footing level.
  const xLines = grids.filter(line => line.axis === 'x').sort((a, b) => a.offset - b.offset)
  const zLines = grids.filter(line => line.axis === 'z').sort((a, b) => a.offset - b.offset)
  if (xLines.length >= 2 && zLines.length >= 2) {
    const perimeter = [
      ...(columnsByGrid.get(xLines[0].id) ?? []).sort((a, b) => a.z - b.z),
      ...(columnsByGridZ.get(zLines[zLines.length - 1].id) ?? []).sort((a, b) => a.x - b.x),
      ...(columnsByGrid.get(xLines[xLines.length - 1].id) ?? []).sort((a, b) => b.z - a.z),
      ...(columnsByGridZ.get(zLines[0].id) ?? []).sort((a, b) => b.x - a.x)
    ]
    for (let i = 0; i < perimeter.length; i += 1) {
      const start = perimeter[i]
      const end = perimeter[(i + 1) % perimeter.length]
      if (start.id !== end.id) pushBeam(start, end, 'level-top-of-footing', 'grade', gradeElevation, 'grade')
    }
  }
  const drawn = (previous.drawnBeams ?? []).filter(beam => !removed.has(beam.id)).map(beam => ({ ...beam, ...(edits[beam.id] ?? {}) }))
  return [...beams, ...drawn]
}

function deriveStructSlabs(project, grids, levels, settings, previous) {
  const edits = previous.slabEdits ?? {}
  const removed = new Set(previous.removedSlabs ?? [])
  const xPositions = grids.filter(line => line.axis === 'x').map(line => line.offset)
  const zPositions = grids.filter(line => line.axis === 'z').map(line => line.offset)
  const bayX = xPositions.length > 1 ? Math.max(...xPositions.slice(1).map((value, index) => value - xPositions[index])) : project.building.width
  const bayZ = zPositions.length > 1 ? Math.max(...zPositions.slice(1).map((value, index) => value - zPositions[index])) : project.building.depth
  const Lx = Math.min(bayX, bayZ)
  const Ly = Math.max(bayX, bayZ)
  const aspect = Lx > 0 ? Ly / Lx : 1
  const type = settings.slabType === 'flat-slab' ? 'flat-slab' : aspect > 2 ? 'one-way' : 'two-way'
  const rule = slabRule(type)
  const governing = aspect > 2 ? Lx : Ly
  const suggested = Math.max(rule.min, ceilTo(governing / rule.divisor, 0.025))
  const floors = project.building.floors
  const slabs = []
  const footprint = [
    { x: 0, z: 0 }, { x: round3(project.building.width), z: 0 },
    { x: round3(project.building.width), z: round3(project.building.depth) }, { x: 0, z: round3(project.building.depth) }
  ]
  const levelsForSlabs = [
    ...floors.map((floor, index) => ({ id: `level-${floor.id}`, name: `${floor.name} slab`, elevation: round3(floor.elevation), floorId: floor.id, kind: index === 0 ? 'ground' : 'floor' })),
    { id: 'level-roof', name: 'Roof slab', elevation: levels.find(level => level.id === 'level-roof')?.elevation ?? 5.6, floorId: null, kind: 'roof' }
  ]
  levelsForSlabs.forEach((level, index) => {
    const id = `slab-${level.id}`
    if (removed.has(id)) return
    const edit = edits[id] ?? {}
    const holes = index < floors.length
      ? (floors[index].voids ?? []).map(voidItem => [
        { x: round3(voidItem.x), z: round3(voidItem.z) },
        { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z) },
        { x: round3(voidItem.x + voidItem.width), z: round3(voidItem.z + voidItem.depth) },
        { x: round3(voidItem.x), z: round3(voidItem.z + voidItem.depth) }
      ])
      : []
    const thickness = round3(edit.thickness ?? suggested)
    slabs.push({
      id, mark: null, type: edit.type ?? type, boundary: footprint.map(point => ({ ...point })), holes,
      thickness, topLevelId: level.id, topElevation: level.elevation,
      materialId: edit.materialId ?? settings.slabMaterial,
      direction: aspect > 2 ? 'x' : 'two-way',
      spanX: round3(bayX), spanZ: round3(bayZ), governingSpan: round3(governing),
      dropPanel: Boolean(edit.dropPanel ?? false), columnCapital: Boolean(edit.columnCapital ?? false),
      slope: Number(edit.slope ?? 0), edgeCondition: edit.edgeCondition ?? 'continuous',
      floorId: level.floorId, kind: level.kind,
      origin: 'derived', ifcType: 'IfcSlab'
    })
  })
  return slabs
}

function deriveLintels(project, previous) {
  const arch = project.arch
  const edits = previous.lintelEdits ?? {}
  const removed = new Set(previous.removedLintels ?? [])
  const lintels = []
  for (const opening of arch?.openings ?? []) {
    const id = `lintel-${opening.id}`
    if (removed.has(id)) continue
    const host = arch.walls.find(wall => wall.id === opening.hostWallId)
    const edit = edits[id] ?? {}
    const bearing = round3(edit.bearing ?? 0.2)
    const depth = round3(edit.depth ?? Math.max(0.15, ceilTo(opening.width / 12, 0.025)))
    const width = round3(edit.width ?? host?.thickness ?? 0.23)
    const point = host ? wallPointOnPolyline(host, opening.positionAlongWall) : { x: 0, z: 0, angle: 0 }
    lintels.push({
      id, mark: null,
      hostOpeningId: opening.id, hostWallId: opening.hostWallId,
      kind: edit.kind ?? (opening.kind === 'door' ? 'cast-in-place' : 'cast-in-place'),
      materialId: edit.materialId ?? 'C25/30',
      width, depth, bearing,
      clearSpan: round3(opening.width),
      totalLength: round3(opening.width + 2 * bearing),
      topLevel: round3(opening.head),
      x: round3(point.x), z: round3(point.z), rotation: round3(point.angle),
      reinforcementPreset: edit.reinforcementPreset ?? 'starter',
      notes: edit.notes ?? [],
      origin: 'derived', ifcType: 'IfcBeam'
    })
  }
  return lintels
}

function wallPointOnPolyline(wall, position) {
  const points = wall?.points ?? []
  if (points.length < 2) return { x: 0, z: 0, angle: 0 }
  let remaining = Math.max(0, Number(position) || 0)
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]
    const b = points[index + 1]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < EPS) continue
    if (remaining <= length || index === points.length - 2) {
      const t = Math.min(1, remaining / length)
      return { x: round3(a.x + (b.x - a.x) * t), z: round3(a.z + (b.z - a.z) * t), angle: Math.atan2(b.z - a.z, b.x - a.x) }
    }
    remaining -= length
  }
  return { x: 0, z: 0, angle: 0 }
}

function deriveDpc(project, levels, settings, previous) {
  if (!settings.dpc?.enabled) return []
  const edits = previous.dpcEdits ?? {}
  const removed = new Set(previous.removedDpc ?? [])
  const elevation = levels.find(level => level.id === 'level-plinth')?.elevation ?? -0.15
  const width = project.building.width
  const depth = project.building.depth
  const corners = [
    { x: 0, z: 0 }, { x: round3(width), z: 0 },
    { x: round3(width), z: round3(depth) }, { x: 0, z: round3(depth) }
  ]
  const names = ['North', 'East', 'South', 'West']
  const runs = []
  for (let index = 0; index < 4; index += 1) {
    const id = `dpc-${index}`
    if (removed.has(id)) continue
    const start = corners[index]
    const end = corners[(index + 1) % 4]
    const edit = edits[id] ?? {}
    runs.push({
      id, name: `${names[index]} DPC`, start, end,
      length: round3(Math.hypot(end.x - start.x, end.z - start.z)),
      levelId: 'level-plinth', elevation,
      materialId: edit.materialId ?? settings.dpc.material ?? 'bitumen',
      thickness: round3(edit.thickness ?? settings.dpc.thickness ?? 0.04),
      width: round3(edit.width ?? project.building.wallThickness + 0.02),
      verticalAtJunctions: settings.dpc.verticalAtJunctions ?? true,
      origin: 'derived', ifcType: 'IfcCovering'
    })
  }
  return runs
}

function deriveShearWalls(project, levels, previous) {
  const edits = previous.wallEdits ?? {}
  const removed = new Set(previous.removedWalls ?? [])
  return (previous.drawnWalls ?? [])
    .filter(wall => !removed.has(wall.id))
    .map(wall => {
      const merged = { ...wall, ...(edits[wall.id] ?? {}) }
      const length = round3(Math.hypot(merged.end.x - merged.start.x, merged.end.z - merged.start.z))
      return {
        ...merged,
        length,
        height: round3(merged.height ?? (levels.find(level => level.id === merged.topLevelId)?.elevation ?? 2.8) - (levels.find(level => level.id === merged.baseLevelId)?.elevation ?? 0)),
        ifcType: merged.wallType === 'load-bearing' ? 'IfcWall' : 'IfcWall',
        origin: 'drawn'
      }
    })
}

function deriveRetainingWalls(previous) {
  const edits = previous.retainingEdits ?? {}
  const removed = new Set(previous.removedRetainingWalls ?? [])
  return (previous.drawnRetainingWalls ?? [])
    .filter(wall => !removed.has(wall.id))
    .map(wall => ({ ...wall, ...(edits[wall.id] ?? {}) }))
}

function deriveFootings(columns, settings, levels, previous) {
  const edits = previous?.footingEdits ?? {}
  const sbc = Number(settings.sbc)
  const hasSbc = Number.isFinite(sbc) && sbc > 0
  const top = levels.find(level => level.id === 'level-top-of-footing')?.elevation ?? -1.3
  const bottom = levels.find(level => level.id === 'level-footing-bottom')?.elevation ?? -1.65
  return columns.filter(column => column.origin === 'derived').map(column => {
    const id = `footing-${column.id}`
    const edit = edits[id] ?? {}
    const service = Number(column.axialService) || 0
    const requiredArea = hasSbc ? round3(service / sbc) : null
    const side = requiredArea ? Math.max(0.8, ceilTo(Math.sqrt(requiredArea), 0.05)) : 1.2
    const length = round3(edit.length ?? side)
    const width = round3(edit.width ?? side)
    const thickness = round3(edit.thickness ?? Math.max(STRUCT_CHECK_LIMITS.footingMinThickness, ceilTo(Math.min(length, width) / 4, 0.025)))
    const providedArea = round3(length * width)
    const bearingPressure = providedArea > 0 ? round3(service / providedArea) : null
    const status = hasSbc
      ? (bearingPressure <= sbc + 1e-6 ? 'PASS' : 'FAIL')
      : 'NOT CHECKED'
    return {
      id, mark: null, type: edit.type ?? 'isolated', columnId: column.id, columnMark: column.mark,
      length, width, thickness,
      depthBelowNgl: round3((settings.ngl ?? -0.45) - bottom),
      topElevation: top, bottomElevation: bottom,
      pedestal: { width: round3(column.width + 0.1), depth: round3(column.depth + 0.1), height: 0.3 },
      sbc: hasSbc ? sbc : null, serviceLoad: service,
      requiredArea, providedArea, bearingPressure, status,
      concreteGrade: settings.footingMaterial,
      cover: COVER_BY_ELEMENT['footing-earth-face'],
      reinforcementPreset: 'starter',
      origin: 'derived', ifcType: 'IfcFooting'
    }
  })
}

function derivePileCaps(columns, previous) {
  const removed = new Set(previous.removedPileCaps ?? [])
  return (previous.pileCaps ?? []).filter(cap => !removed.has(cap.id)).map(cap => {
    const column = columns.find(item => item.id === cap.columnId)
    const service = Number(column?.axialService) || 0
    const capacity = Number(cap.pileCapacity)
    const hasCapacity = Number.isFinite(capacity) && capacity > 0
    const requiredPiles = hasCapacity ? Math.ceil(service / capacity) : null
    const status = hasCapacity ? (cap.piles * capacity >= service ? 'PASS' : 'FAIL') : 'NOT CHECKED'
    return { ...cap, serviceLoad: service, requiredPiles, status, ifcType: 'IfcFooting', pileIfcType: 'IfcPile', schematic: true }
  })
}

function starterRebarSets(elements) {
  const sets = []
  const push = (set) => sets.push({ origin: 'schematic', note: 'Schematic starter - engineer to design', ...set })
  for (const column of elements.columns) {
    push({
      id: `${column.id}-main`, elementId: column.id, member: column.mark, barMark: `${column.mark}-M`,
      kind: 'longitudinal', dia: column.width >= 0.4 ? 20 : 16, count: 4, spacing: null,
      shapeCode: '00', cutLength: round3(column.height + 0.6), ifcType: 'IfcReinforcingBar'
    })
    push({
      id: `${column.id}-ties`, elementId: column.id, member: column.mark, barMark: `${column.mark}-T`,
      kind: 'tie', dia: 10, count: Math.max(4, Math.floor(column.height / 0.2) + 1), spacing: 0.2,
      shapeCode: '41', cutLength: round3(2 * (column.width + column.depth) + 0.2), ifcType: 'IfcReinforcingBar'
    })
  }
  for (const beam of elements.beams) {
    const mainDia = beam.depth >= 0.45 ? 16 : 13
    push({
      id: `${beam.id}-top`, elementId: beam.id, member: beam.mark, barMark: `${beam.mark}-T`,
      kind: 'top', dia: mainDia, count: 3, spacing: null, shapeCode: '00', cutLength: round3(beam.length + 0.6), ifcType: 'IfcReinforcingBar'
    })
    push({
      id: `${beam.id}-bottom`, elementId: beam.id, member: beam.mark, barMark: `${beam.mark}-B`,
      kind: 'bottom', dia: mainDia, count: 3, spacing: null, shapeCode: '00', cutLength: round3(beam.length + 0.6), ifcType: 'IfcReinforcingBar'
    })
    push({
      id: `${beam.id}-stirrups`, elementId: beam.id, member: beam.mark, barMark: `${beam.mark}-S`,
      kind: 'stirrup', dia: 10, count: Math.max(4, Math.floor(beam.length / 0.2)), spacing: 0.2,
      shapeCode: '41', cutLength: round3(2 * ((beam.width - 0.05) + (beam.depth - 0.05)) + 0.2), ifcType: 'IfcReinforcingBar'
    })
  }
  for (const slab of elements.slabs) {
    push({
      id: `${slab.id}-mesh`, elementId: slab.id, member: slab.mark, barMark: `${slab.mark}-M`,
      kind: 'mesh', dia: 13, count: 2, spacing: 0.2, shapeCode: '00',
      cutLength: round3(Math.max(slab.spanX, slab.spanZ)), ifcType: 'IfcReinforcingMesh'
    })
  }
  for (const footing of elements.footings) {
    push({
      id: `${footing.id}-mesh`, elementId: footing.id, member: footing.mark, barMark: `${footing.mark}-M`,
      kind: 'mesh', dia: 16, count: 2, spacing: 0.15, shapeCode: '00',
      cutLength: round3(Math.max(footing.length, footing.width) + 0.6), ifcType: 'IfcReinforcingMesh'
    })
  }
  for (const lintel of elements.lintels) {
    push({
      id: `${lintel.id}-main`, elementId: lintel.id, member: lintel.mark, barMark: `${lintel.mark}-M`,
      kind: 'main', dia: 13, count: 4, spacing: null, shapeCode: '00', cutLength: round3(lintel.totalLength + 0.4), ifcType: 'IfcReinforcingBar'
    })
    push({
      id: `${lintel.id}-ties`, elementId: lintel.id, member: lintel.mark, barMark: `${lintel.mark}-T`,
      kind: 'tie', dia: 10, count: Math.max(2, Math.floor(lintel.totalLength / 0.2)), spacing: 0.2,
      shapeCode: '41', cutLength: round3(2 * ((lintel.width - 0.05) + (lintel.depth - 0.05)) + 0.2), ifcType: 'IfcReinforcingBar'
    })
  }
  return sets
}

function allocateMarks(previous, kind, prefix, ids) {
  const marks = { ...(previous?.marks?.[kind] ?? {}) }
  const counters = { ...(previous?.markCounters ?? {}) }
  let counter = Math.max(0, counters[kind] ?? 0)
  const used = new Set(Object.values(marks))
  for (const id of ids) {
    if (marks[id]) continue
    let candidate
    do {
      counter += 1
      candidate = `${prefix}-${String(counter).padStart(2, '0')}`
    } while (used.has(candidate))
    marks[id] = candidate
    used.add(candidate)
  }
  counters[kind] = counter
  return { marks, counters }
}

export function deriveStructure(project) {
  const previous = project.struct ?? {}
  const building = project.building
  const settings = defaultStructSettings(previous)
  const levels = structLevels(project, settings)
  const grids = deriveGrids(building, settings, previous)
  const columns = deriveColumns(project, grids, levels, settings, previous)
  const beams = deriveBeams(project, grids, columns, levels, settings, previous)
  const slabs = deriveStructSlabs(project, grids, levels, settings, previous)
  const lintels = deriveLintels(project, previous)
  const dpc = deriveDpc(project, levels, settings, previous)
  const shearWalls = deriveShearWalls(project, levels, previous)
  const retainingWalls = deriveRetainingWalls(previous)

  // Marks are allocated before footings and rebar need them. Gaps are never reused.
  let markState = { marks: previous.marks ?? {}, counters: previous.markCounters ?? {} }
  const applyMarks = (kind, prefix, elements) => {
    const result = allocateMarks({ marks: markState.marks, markCounters: markState.counters }, kind, prefix, elements.map(item => item.id))
    markState = { marks: { ...markState.marks, [kind]: result.marks }, counters: result.counters }
    for (const element of elements) element.mark = result.marks[element.id]
  }
  applyMarks('column', 'C', columns)
  applyMarks('beam', 'B', beams)
  applyMarks('slab', 'S', slabs)
  applyMarks('lintel', 'LNT', lintels)
  applyMarks('wall', 'SW', shearWalls)
  applyMarks('retaining', 'RW', retainingWalls)

  // --- load take-down -----------------------------------------------------
  const dead = settings.deadLoads
  const live = LIVE_LOAD_PRESETS[settings.livePreset]?.value ?? 2.0
  const roofLive = LIVE_LOAD_PRESETS[settings.roofLivePreset]?.value ?? 0.75
  const floors = building.floors
  const storeyCount = Math.max(1, floors.length)
  const slabThickness = slabs.find(slab => slab.kind !== 'ground')?.thickness ?? 0.15
  const xPositions = grids.filter(line => line.axis === 'x').map(line => line.offset)
  const zPositions = grids.filter(line => line.axis === 'z').map(line => line.offset)
  const totalTributary = columns.reduce((sum, column) => sum + column.tributaryArea, 0) || 1
  const beamVolumeByColumn = new Map()
  for (const beam of beams) {
    if (beam.elevation < 0) continue
    const volume = beam.width * beam.depth * beam.length
    for (const supportId of [beam.startSupportId, beam.endSupportId]) {
      beamVolumeByColumn.set(supportId, (beamVolumeByColumn.get(supportId) ?? 0) + volume / 2)
    }
  }
  let totalDead = 0
  let totalLive = 0
  for (const column of columns) {
    const area = column.tributaryArea
    const slabDead = (slabThickness * dead.concreteDensity + dead.floorFinish + dead.ceilingServices + dead.partitionAllowance) * area * storeyCount
    const beamDead = (beamVolumeByColumn.get(column.id) ?? 0) * dead.concreteDensity
    const isNorthSouthEdge = Math.abs(column.z - zPositions[0]) < EPS || Math.abs(column.z - zPositions[zPositions.length - 1]) < EPS
    const isEastWestEdge = Math.abs(column.x - xPositions[0]) < EPS || Math.abs(column.x - xPositions[xPositions.length - 1]) < EPS
    const wallLength = (isNorthSouthEdge ? tribWidth(column.x, xPositions) : 0) + (isEastWestEdge ? tribWidth(column.z, zPositions) : 0)
    const wallDead = wallLength * building.floorHeight * building.wallThickness * dead.masonryDensity * storeyCount
    const columnDead = column.width * column.depth * column.height * dead.concreteDensity
    const D = round3(slabDead + beamDead + wallDead + columnDead)
    const L = round3(live * area * storeyCount)
    const roofAdjust = round3((roofLive - live) * area)
    column.deadLoad = D
    column.liveLoad = L
    column.roofAdjust = roofAdjust
    column.axialService = round3(D + L + roofAdjust)
    totalDead += D
    totalLive += L + roofAdjust
  }
  const seismic = seismicParameters(settings)
  const wind = windPressure(settings)
  const baseShear = seismic.available ? round3(seismic.Cs * totalDead) : null
  for (const column of columns) {
    const share = totalTributary > 0 ? column.tributaryArea / totalTributary : 0
    column.seismicForce = baseShear != null ? round3(baseShear * share) : null
    column.windForce = wind.available ? round3(wind.q * column.tributaryArea * 1.3) : null
    const combos = LOAD_COMBINATIONS.map(combo => {
      const factors = combo.factors
      const value = (factors.D ?? 0) * column.deadLoad + (factors.L ?? 0) * (column.liveLoad + column.roofAdjust) +
        (factors.E ?? 0) * (column.seismicForce ?? 0) + (factors.W ?? 0) * (column.windForce ?? 0)
      return { id: combo.id, name: combo.name, value: round3(value) }
    })
    column.combinations = combos
    const governing = combos.reduce((max, item) => (item.value > max.value ? item : max), combos[0])
    column.governingCombo = governing
    column.axialUltimate = governing.value
  }
  const footings = deriveFootings(columns, settings, levels, previous)
  applyMarks('footing', 'F', footings)
  const pileCaps = derivePileCaps(columns, previous)
  applyMarks('pilecap', 'PC', pileCaps)

  // --- element checks -----------------------------------------------------
  const checks = []
  const concreteFor = id => CONCRETE_GRADES.find(item => item.id === id) ?? CONCRETE_GRADES[2]
  const steelFor = id => STEEL_GRADES.find(item => item.id === id) ?? STEEL_GRADES[1]
  for (const column of columns) {
    const fck = concreteFor(column.materialId).fck
    const fy = steelFor(column.steelGradeId).fy
    const capacity = columnCapacityProxy({ width: column.width, depth: column.depth, fck, fy })
    column.capacityProxy = capacity.phiPn
    column.utilisation = capacity.phiPn > 0 ? round3(column.axialUltimate / capacity.phiPn) : null
    column.status = statusFromRatio(column.utilisation)
    checks.push(check(`chk-col-axial-${column.id}`, 'COLUMN_AXIAL', column.id, 'IfcColumn', column.status,
      `${column.mark} axial check`,
      column.status === 'PASS' ? `${column.mark} carries an estimated ${column.governingCombo?.value ?? 0} kN against a ${capacity.phiPn} kN capacity proxy.`
        : column.status === 'WARN' ? `${column.mark} is close to the capacity proxy (${column.utilisation}x).`
          : column.status === 'FAIL' ? `${column.mark} exceeds the capacity proxy (${column.utilisation}x). Increase the size or get an engineer's design.`
            : `${column.mark} could not be checked.`,
      { formula: `${capacity.formula}; Pu = ${column.axialUltimate} kN`, inputs: { width: column.width, depth: column.depth, fck, fy, Pu: column.axialUltimate }, fix: 'Ask a structural engineer to design the column.' }))
    if (Math.min(column.width, column.depth) < STRUCT_CHECK_LIMITS.minColumnSize) {
      checks.push(check(`chk-col-size-${column.id}`, 'COLUMN_SIZE', column.id, 'IfcColumn', 'WARN',
        `${column.mark} size below practical minimum`,
        `${column.mark} is ${Math.round(Math.min(column.width, column.depth) * 1000)} mm; practical minimum is ${Math.round(STRUCT_CHECK_LIMITS.minColumnSize * 1000)} mm.`,
        { formula: 'min practical column size 230 mm (9 in)', inputs: { width: column.width, depth: column.depth }, fix: 'Increase the column size to at least 230 mm.' }))
    }
    const leastSide = Math.min(column.width, column.depth)
    const slenderness = leastSide > 0 ? round3(building.floorHeight / leastSide) : null
    column.slenderness = slenderness
    if (slenderness != null && slenderness > STRUCT_CHECK_LIMITS.maxSlenderness) {
      checks.push(check(`chk-col-slender-${column.id}`, 'COLUMN_SLENDER', column.id, 'IfcColumn', 'WARN',
        `${column.mark} is slender`,
        `${column.mark} has an estimated slenderness le/b of ${slenderness} for a ${building.floorHeight} m storey; a simple limit is ${STRUCT_CHECK_LIMITS.maxSlenderness}. An engineer must check buckling and sway.`,
        { formula: 'le / b with le = storey height', inputs: { storeyHeight: building.floorHeight, b: leastSide, slenderness }, fix: 'Increase the column size or add tie beams.' }))
    }
    if (column.origin === 'drawn') {
      const below = columns.some(other => other.id !== column.id && Math.abs(other.x - column.x) < 0.05 && Math.abs(other.z - column.z) < 0.05 && other.baseLevelId === column.baseLevelId)
      if (!below && column.baseLevelId !== 'level-top-of-footing') {
        checks.push(check(`chk-col-support-${column.id}`, 'COLUMN_DISCONTINUITY', column.id, 'IfcColumn', 'FAIL',
          `${column.mark} has no column below`,
          `${column.mark} starts above the footing with no column under it. Loads cannot reach the foundation.`,
          { fix: 'Move it to a lower level or add a supporting column below.' }))
      }
    }
  }
  for (const beam of beams) {
    const limit = beamDepthLimit(beam.type)
    const effectiveDepth = Math.max(0.05, beam.depth - beam.cover - 0.01)
    const ratio = round3(beam.length / effectiveDepth)
    beam.spanDepthRatio = ratio
    beam.depthLimit = limit
    beam.status = statusFromRatio(ratio / limit)
    checks.push(check(`chk-beam-span-${beam.id}`, 'BEAM_SPAN_DEPTH', beam.id, 'IfcBeam', beam.status,
      `${beam.mark} span/depth`,
      beam.status === 'PASS' ? `${beam.mark} span ${beam.length} m with effective depth ${effectiveDepth} m gives L/d ${ratio} (limit ${limit}).`
        : beam.status === 'WARN' ? `${beam.mark} L/d ${ratio} is close to the limit ${limit}.`
          : `${beam.mark} L/d ${ratio} exceeds the limit ${limit}. Increase the depth or shorten the span.`,
      { formula: 'L / d versus basic span/depth limit (modification factor 1.0)', inputs: { span: beam.length, depth: beam.depth, effectiveDepth, ratio, limit }, fix: 'Increase the beam depth or get an engineer to check deflection.' }))
    if (beam.length > STRUCT_CHECK_LIMITS.longSpanWarn) {
      checks.push(check(`chk-beam-long-${beam.id}`, 'BEAM_LONG_SPAN', beam.id, 'IfcBeam', 'WARN',
        `${beam.mark} is a long span`,
        `${beam.mark} spans ${beam.length} m. Long spans need a deflection, vibration and cracking check.`,
        { fix: 'Ask an engineer to check deflection and vibration, or add an intermediate support.' }))
    }
    if (beam.cantilever && beam.depth < beam.length / 7) {
      checks.push(check(`chk-beam-cant-${beam.id}`, 'BEAM_CANTILEVER', beam.id, 'IfcBeam', 'WARN',
        `${beam.mark} cantilever depth`,
        `Cantilever depth ${beam.depth} m is below L/7 (${round3(beam.length / 7)} m).`,
        { formula: 'cantilever depth >= L / 7', inputs: { span: beam.length, depth: beam.depth }, fix: 'Increase the depth or reduce the cantilever.' }))
    }
    if (beam.cantilever && beam.length > STRUCT_CHECK_LIMITS.cantileverWarnSpan) {
      checks.push(check(`chk-beam-cant-long-${beam.id}`, 'BEAM_CANTILEVER_LONG', beam.id, 'IfcBeam', 'FAIL',
        `${beam.mark} cantilever is too long`,
        `A ${beam.length} m cantilever is beyond a normal residential cantilever. This is an unsafe configuration.`,
        { fix: 'Add a support or reduce the cantilever below 2 m.' }))
    }
  }
  for (const slab of slabs) {
    const rule = slabRule(slab.type)
    const ratio = slab.governingSpan / Math.max(0.001, slab.thickness)
    slab.spanDepthRatio = round3(ratio)
    slab.status = slab.thickness >= rule.min && ratio <= rule.divisor ? 'PASS' : slab.thickness >= rule.min && ratio <= rule.divisor * 1.1 ? 'WARN' : 'FAIL'
    checks.push(check(`chk-slab-${slab.id}`, 'SLAB_THICKNESS', slab.id, 'IfcSlab', slab.status,
      `${slab.mark} thickness`,
      slab.status === 'PASS' ? `${slab.mark} is ${Math.round(slab.thickness * 1000)} mm for a ${slab.governingSpan} m governing span (${rule.rule}).`
        : slab.status === 'WARN' ? `${slab.mark} thickness is near the thumb-rule minimum for its span.`
          : `${slab.mark} at ${Math.round(slab.thickness * 1000)} mm is thin for a ${slab.governingSpan} m span (${rule.rule}).`,
      { formula: `${rule.rule}; provided ${Math.round(slab.thickness * 1000)} mm`, inputs: { span: slab.governingSpan, thickness: slab.thickness }, fix: 'Increase the slab thickness or add beams to reduce the span.' }))
  }
  const lintelByOpening = new Set(lintels.map(lintel => lintel.hostOpeningId))
  for (const opening of project.arch?.openings ?? []) {
    if (!lintelByOpening.has(opening.id)) {
      checks.push(check(`chk-lintel-missing-${opening.id}`, 'LINTEL_MISSING', opening.id, 'IfcBeam', 'FAIL',
        `No lintel over ${opening.mark}`,
        `${opening.mark} has no lintel. The wall above the opening has nothing to carry it.`,
        { fix: 'Restore the lintel or add a beam over the opening.' }))
    }
  }
  for (const lintel of lintels) {
    lintel.status = lintel.bearing < STRUCT_CHECK_LIMITS.lintelMinBearing ? 'FAIL' : lintel.clearSpan > STRUCT_CHECK_LIMITS.lintelWarnSpan ? 'WARN' : 'PASS'
    if (lintel.bearing < STRUCT_CHECK_LIMITS.lintelMinBearing) {
      checks.push(check(`chk-lintel-bearing-${lintel.id}`, 'LINTEL_BEARING', lintel.id, 'IfcBeam', 'FAIL',
        `${lintel.mark} bearing is short`,
        `Bearing is ${Math.round(lintel.bearing * 1000)} mm; use at least ${Math.round(STRUCT_CHECK_LIMITS.lintelMinBearing * 1000)} mm each side.`,
        { fix: 'Increase the bearing to 150-230 mm.' }))
    }
    if (lintel.clearSpan > STRUCT_CHECK_LIMITS.lintelWarnSpan) {
      checks.push(check(`chk-lintel-span-${lintel.id}`, 'LINTEL_LARGE_SPAN', lintel.id, 'IfcBeam', 'WARN',
        `${lintel.mark} spans a large opening`,
        `Clear span ${lintel.clearSpan} m is over ${STRUCT_CHECK_LIMITS.lintelWarnSpan} m. Design this as a lintel beam.`,
        { fix: 'Ask an engineer to design the lintel as a beam.' }))
    }
  }
  const plinth = levels.find(level => level.id === 'level-plinth')?.elevation ?? -0.15
  const ngl = levels.find(level => level.id === 'level-grade')?.elevation ?? -0.45
  if (dpc.length > 0) {
    if (plinth < ngl) {
      checks.push(check('chk-dpc-below-ngl', 'DPC_BELOW_NGL', 'dpc', 'IfcCovering', 'WARN',
        'DPC is below ground level', `The DPC at ${plinth} m is below the grade level ${ngl} m; it cannot stop rising damp.`,
        { fix: 'Raise the plinth/DPC above grade.' }))
    }
    if (dpc.length < 4) {
      checks.push(check('chk-dpc-continuity', 'DPC_DISCONTINUOUS', 'dpc', 'IfcCovering', 'WARN',
        'DPC is not continuous', 'One or more DPC runs were removed, so damp can rise through the gap.',
        { fix: 'Restore the missing DPC run.' }))
    }
  }
  for (const wall of shearWalls) {
    if (wall.thickness < STRUCT_CHECK_LIMITS.shearWallMinThickness) {
      checks.push(check(`chk-sw-thick-${wall.id}`, 'SHEAR_WALL_THICKNESS', wall.id, 'IfcWall', 'WARN',
        `${wall.mark ?? wall.id} is thin`, `Thickness ${Math.round(wall.thickness * 1000)} mm is below ${Math.round(STRUCT_CHECK_LIMITS.shearWallMinThickness * 1000)} mm for a shear wall.`,
        { fix: 'Increase the wall thickness.' }))
    }
    const aspect = wall.length > 0 ? wall.height / wall.length : 0
    if (aspect > STRUCT_CHECK_LIMITS.shearWallMaxAspect) {
      checks.push(check(`chk-sw-aspect-${wall.id}`, 'SHEAR_WALL_ASPECT', wall.id, 'IfcWall', 'WARN',
        `${wall.mark ?? wall.id} is tall and narrow`, `Height/length is ${round3(aspect)}; over ${STRUCT_CHECK_LIMITS.shearWallMaxAspect} it behaves like a column, not a shear wall.`,
        { fix: 'Lengthen the shear wall or add another one.' }))
    }
    const crossing = (project.arch?.openings ?? []).filter(opening => {
      const host = project.arch.walls.find(item => item.id === opening.hostWallId)
      if (!host) return false
      const point = wallPointOnPolyline(host, opening.positionAlongWall)
      return distanceToSegment(point, wall.start, wall.end) < Math.max(0.3, wall.thickness)
    })
    for (const opening of crossing) {
      checks.push(check(`chk-sw-opening-${wall.id}-${opening.id}`, 'SHEAR_WALL_OPENING', wall.id, 'IfcWall', 'WARN',
        `${opening.mark} cuts the shear wall`, 'An opening reduces the shear length. Add a coupling beam or boundary element designed by an engineer.',
        { fix: 'Move the opening or get the wall designed for it.' }))
    }
  }
  for (const wall of retainingWalls) {
    const result = retainingWallCheck(wall, settings)
    wall.check = result
    wall.status = result.status
    if (result.status !== 'PASS') {
      checks.push(check(`chk-ret-${wall.id}`, 'RETAINING_WALL', wall.id, 'IfcWall', result.status,
        `${wall.mark ?? wall.id} retaining wall`, result.message,
        { formula: result.formula, inputs: result.inputs, fix: result.status === 'NOT CHECKED' ? 'Provide the soil angle of friction and SBC.' : 'Increase the base width/heel or get a geotechnical and structural design.' }))
    }
  }
  for (const footing of footings) {
    if (footing.status === 'NOT CHECKED') {
      checks.push(check(`chk-foot-sbc-${footing.id}`, 'FOOTING_SBC', footing.id, 'IfcFooting', 'NOT CHECKED',
        `${footing.mark} bearing not checked`, 'Soil bearing capacity (SBC) is not provided, so the footing size is a placeholder only.',
        { formula: 'Area = P_service / SBC', inputs: { serviceLoad: footing.serviceLoad, providedArea: footing.providedArea }, severity: 'warning', fix: 'Enter the SBC from a geotechnical report or ask an engineer.' }))
    } else if (footing.status === 'FAIL') {
      checks.push(check(`chk-foot-bear-${footing.id}`, 'FOOTING_BEARING', footing.id, 'IfcFooting', 'FAIL',
        `${footing.mark} bearing pressure exceeds SBC`, `Bearing ${footing.bearingPressure} kPa is above the allowable ${footing.sbc} kPa.`,
        { formula: 'q = P / (L x B)', inputs: { serviceLoad: footing.serviceLoad, length: footing.length, width: footing.width, q: footing.bearingPressure, sbc: footing.sbc }, fix: 'Increase the footing size or improve the soil.' }))
    }
  }
  for (const cap of pileCaps) {
    if (cap.status === 'FAIL') {
      checks.push(check(`chk-pile-${cap.id}`, 'PILE_CAPACITY', cap.id, 'IfcFooting', 'FAIL',
        `${cap.mark ?? cap.id} pile capacity`, 'The provided pile capacity is less than the column load.', { fix: 'Add piles or increase the pile capacity.' }))
    }
  }

  // --- advisories (blocking red / amber notes) ----------------------------
  const advisories = []
  const loadBearing = settings.constructionType === 'load-bearing'
  if (loadBearing) {
    if (storeyCount > 2) {
      advisories.push({ id: 'adv-loadbearing-height', severity: 'error', title: 'Load-bearing masonry is not suitable for this height', message: `${storeyCount} storeys of load-bearing masonry is outside normal residential practice. Use an RCC frame or get a structural engineer's design.` })
    }
    if (building.wallThickness < 0.23) {
      advisories.push({ id: 'adv-loadbearing-thickness', severity: 'error', title: 'Load-bearing wall is too thin', message: `${Math.round(building.wallThickness * 1000)} mm masonry walls cannot carry multi-storey load-bearing construction. Use at least 230 mm and an engineer's check.` })
    }
    const longSpan = Math.max(...metalSpans(grids))
    if (longSpan > 6) {
      advisories.push({ id: 'adv-loadbearing-span', severity: 'error', title: 'Load-bearing span is too long', message: `A ${round3(longSpan)} m clear span in load-bearing masonry needs a beam or a redesign.` })
    }
  }
  if (!Number.isFinite(Number(settings.sbc)) || Number(settings.sbc) <= 0) {
    advisories.push({ id: 'adv-sbc', severity: 'error', title: 'Soil bearing capacity is not provided', message: 'Footing sizes are placeholders only. Enter the SBC from a geotechnical report before relying on them.' })
  }
  if (columns.length === 0) {
    advisories.push({ id: 'adv-no-columns', severity: 'error', title: 'No columns in the structure', message: 'Add columns or choose a load-bearing construction type.' })
  }
  const fails = checks.filter(item => item.status === 'FAIL')
  if (fails.length > 0) {
    advisories.push({ id: 'adv-fails', severity: 'error', title: `${fails.length} structural check${fails.length === 1 ? '' : 's'} failed`, message: fails.slice(0, 3).map(item => item.title).join('; ') + (fails.length > 3 ? '; ...' : '') })
  }
  if (!seismic.available) {
    advisories.push({ id: 'adv-seismic', severity: 'info', title: 'Seismic loading not checked', message: 'No seismic zone was provided. The preliminary model does not include earthquake forces.' })
  }
  if (!wind.available) {
    advisories.push({ id: 'adv-wind', severity: 'info', title: 'Wind loading not checked', message: 'No basic wind speed was provided. The preliminary model does not include wind forces.' })
  }

  const rebarSets = starterRebarSets({ columns, beams, slabs, footings, lintels })
  const loadCases = [
    { id: 'dead', name: 'Dead load (D)', type: 'dead', value: totalDead, unit: 'kN', ifcType: 'IfcStructuralLoadGroup' },
    { id: 'live', name: 'Live load (L)', type: 'live', value: totalLive, unit: 'kN', ifcType: 'IfcStructuralLoadGroup' },
    { id: 'seismic', name: 'Seismic (E)', type: 'seismic', value: baseShear ?? 0, unit: 'kN', available: seismic.available, ifcType: 'IfcStructuralLoadGroup' },
    { id: 'wind', name: 'Wind (W)', type: 'wind', value: wind.available ? round3(wind.q * building.width * building.depth * 0.7) : 0, unit: 'kN', available: wind.available, ifcType: 'IfcStructuralLoadGroup' }
  ]
  const loadCombos = [...LOAD_COMBINATIONS, ...(previous.customCombos ?? []).map(item => ({ ...item, custom: true }))]
  const analysisResults = columns.map(column => ({
    id: `result-${column.id}`, elementId: column.id,
    dead: column.deadLoad, live: column.liveLoad, seismic: column.seismicForce, wind: column.windForce,
    governing: column.governingCombo, utilisation: column.utilisation, status: column.status
  }))

  const struct = {
    version: STRUCT_MODEL_VERSION,
    sourceHash: hashStructureSource(project),
    disclaimer: STRUCT_DISCLAIMER,
    grids,
    levels,
    materials: { concrete: CONCRETE_GRADES, steel: STEEL_GRADES, masonry: MASONRY_GRADES },
    columns, beams, slabs, walls: shearWalls,
    footings, pileCaps, retainingWalls,
    lintels, dpc, rebarSets,
    loadCases, loadCombos, analysisResults,
    checks, advisories,
    settings,
    assumptions: [
      STRUCT_DISCLAIMER,
      'Loads use simplified tributary areas, not finite-element analysis.',
      'Column capacity is a gross-section proxy with 1% steel; it is not a design.',
      'SBC, seismic zone and wind speed are used only when you provide them.',
      'Roofs, stairs, ramps and lifts stay in the architectural schematic model; structure is coordinated with them by level.'
    ],
    marks: markState.marks,
    markCounters: markState.counters,
    gridEdits: previous.gridEdits ?? {},
    removedGrids: previous.removedGrids ?? [],
    drawnGrids: previous.drawnGrids ?? [],
    gridSettings: previous.gridSettings ?? { maxSpan: settings.maxGridSpan },
    columnEdits: previous.columnEdits ?? {},
    removedColumns: previous.removedColumns ?? [],
    drawnColumns: previous.drawnColumns ?? [],
    beamEdits: previous.beamEdits ?? {},
    removedBeams: previous.removedBeams ?? [],
    drawnBeams: previous.drawnBeams ?? [],
    slabEdits: previous.slabEdits ?? {},
    removedSlabs: previous.removedSlabs ?? [],
    wallEdits: previous.wallEdits ?? {},
    removedWalls: previous.removedWalls ?? [],
    drawnWalls: previous.drawnWalls ?? [],
    retainingEdits: previous.retainingEdits ?? {},
    removedRetainingWalls: previous.removedRetainingWalls ?? [],
    drawnRetainingWalls: previous.drawnRetainingWalls ?? [],
    lintelEdits: previous.lintelEdits ?? {},
    removedLintels: previous.removedLintels ?? [],
    dpcEdits: previous.dpcEdits ?? {},
    removedDpc: previous.removedDpc ?? [],
    footingEdits: previous.footingEdits ?? {},
    removedPileCaps: previous.removedPileCaps ?? [],
    customCombos: previous.customCombos ?? []
  }
  return struct
}

function metalSpans(grids) {
  const spans = []
  for (const axis of ['x', 'z']) {
    const offsets = grids.filter(line => line.axis === axis).map(line => line.offset).sort((a, b) => a - b)
    for (let index = 0; index < offsets.length - 1; index += 1) spans.push(offsets[index + 1] - offsets[index])
  }
  return spans.length > 0 ? spans : [0]
}

function distanceToSegment(point, a, b) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.z - a.z)
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq))
  return Math.hypot(point.x - (a.x + t * dx), point.z - (a.z + t * dz))
}

export function retainingWallCheck(wall, settings = {}) {
  const phi = Number(wall.phi)
  const sbc = Number(wall.sbc ?? settings.sbc)
  const gamma = Number(wall.gamma) || 18
  const H = Number(wall.height) || 0
  const base = Number(wall.baseLength) || 0
  const tBottom = Number(wall.stemBottom) || 0
  const toe = Number(wall.toe) || 0
  const baseThickness = Number(wall.baseThickness) || 0
  const surcharge = Number(wall.surcharge) || 0
  const formula = 'Rankine: Ka = (1 - sin phi)/(1 + sin phi); Pa = 0.5 Ka gamma H^2 + Ka q H'
  const inputs = { height: H, phi: Number.isFinite(phi) ? phi : 'Not provided', gamma, sbc: Number.isFinite(sbc) && sbc > 0 ? sbc : 'Not provided', base, stemBottom: tBottom, toe, baseThickness, surcharge }
  if (!Number.isFinite(phi) || phi <= 0 || !Number.isFinite(sbc) || sbc <= 0 || H <= 0 || base <= 0) {
    return { status: 'NOT CHECKED', message: 'Provide the angle of friction, backfill density and SBC to run the preliminary retaining-wall check.', formula, inputs, fosOverturning: null, fosSliding: null, qMax: null }
  }
  const phiRad = (phi * Math.PI) / 180
  const Ka = (1 - Math.sin(phiRad)) / (1 + Math.sin(phiRad))
  const PaSoil = 0.5 * Ka * gamma * H * H
  const PaSurcharge = Ka * surcharge * H
  const Pa = PaSoil + PaSurcharge
  const Mo = PaSoil * (H / 3) + PaSurcharge * (H / 2)
  const stemWeight = ((Number(wall.stemTop) || 0.2) + tBottom) / 2 * H * 24
  const baseWeight = base * baseThickness * 24
  const heel = Math.max(0, base - toe - tBottom)
  const soilWeight = heel * H * gamma
  const N = stemWeight + baseWeight + soilWeight
  const Mr = stemWeight * (toe + tBottom / 2) + baseWeight * (base / 2) + soilWeight * (toe + tBottom + heel / 2)
  const fosOverturning = Mo > 0 ? round3(Mr / Mo) : null
  const friction = Math.tan((2 * phiRad) / 3)
  const fosSliding = Pa > 0 ? round3((friction * N) / Pa) : null
  const e = base / 2 - (Mr - Mo) / Math.max(1, N)
  const qMax = round3((N / base) * (1 + (6 * Math.abs(e)) / base))
  const status = fosOverturning < STRUCT_CHECK_LIMITS.retainingMinFosOverturning || fosSliding < STRUCT_CHECK_LIMITS.retainingMinFosSliding || qMax > sbc ? 'FAIL'
    : fosOverturning < 1.8 || fosSliding < 1.8 || qMax > sbc * 0.85 ? 'WARN' : 'PASS'
  const message = status === 'PASS'
    ? `Overturning FOS ${fosOverturning}, sliding FOS ${fosSliding}, max bearing ${qMax} kPa (SBC ${sbc} kPa). Preliminary only.`
    : `Overturning FOS ${fosOverturning}, sliding FOS ${fosSliding}, max bearing ${qMax} kPa versus SBC ${sbc} kPa. Geotechnical and structural design required.`
  return { status, message, formula, inputs, Ka: round3(Ka), Pa: round3(Pa), fosOverturning, fosSliding, qMax, eccentricity: round3(e) }
}

export function withStructure(project) {
  project.struct = deriveStructure(project)
  return project
}
