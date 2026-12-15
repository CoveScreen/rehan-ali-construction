// Immutable structural edits: settings, grids, columns, beams, slabs, walls,
// footings, DPC, lintels, retaining walls, pile caps and load combinations.
// Every mutation clones the project, records the edit and re-derives the model.

import { makeId } from './design-geometry.mjs'
import { deriveStructure, defaultStructSettings, SEISMIC_ZONES, STRUCTURE_TYPES, LOAD_COMBINATIONS } from './design-struct.mjs'
import { refreshDerivedProject } from './design-derive.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

const EDIT_FIELDS = [
  'gridEdits', 'removedGrids', 'drawnGrids', 'gridSettings',
  'columnEdits', 'removedColumns', 'drawnColumns',
  'beamEdits', 'removedBeams', 'drawnBeams',
  'slabEdits', 'removedSlabs',
  'wallEdits', 'removedWalls', 'drawnWalls',
  'retainingEdits', 'removedRetainingWalls', 'drawnRetainingWalls',
  'lintelEdits', 'removedLintels',
  'dpcEdits', 'removedDpc',
  'footingEdits', 'pileCaps', 'removedPileCaps',
  'customCombos'
]

function fail(message) {
  throw new RangeError(message)
}

function finish(project) {
  const next = project
  next.updatedAt = new Date().toISOString()
  return refreshDerivedProject(next)
}

function ensureStruct(next) {
  if (!next.struct) next.struct = deriveStructure(next)
  return next.struct
}

function pushUnique(list, id) {
  return [...new Set([...(list ?? []), id])]
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function setStructSettings(project, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const settings = defaultStructSettings(struct)
  const merged = { ...settings, ...changes }
  if (changes.deadLoads) merged.deadLoads = { ...settings.deadLoads, ...changes.deadLoads }
  if (changes.simple) merged.simple = { ...settings.simple, ...changes.simple }
  if (changes.dpc) merged.dpc = { ...settings.dpc, ...changes.dpc }
  if (changes.band) merged.band = { ...settings.band, ...changes.band }
  if (merged.sbc !== null && merged.sbc !== undefined && merged.sbc !== '') {
    const sbc = Number(merged.sbc)
    if (!Number.isFinite(sbc) || sbc <= 0) fail('Soil bearing capacity must be a positive number in kPa, or left blank.')
    merged.sbc = round3(sbc)
  } else {
    merged.sbc = null
  }
  if (merged.windSpeed !== null && merged.windSpeed !== undefined && merged.windSpeed !== '') {
    const speed = Number(merged.windSpeed)
    if (!Number.isFinite(speed) || speed <= 0) fail('Basic wind speed must be a positive number in m/s, or left blank.')
    merged.windSpeed = round3(speed)
  } else {
    merged.windSpeed = null
  }
  if (!SEISMIC_ZONES.some(zone => zone.id === merged.seismicZone)) fail('Choose a seismic zone from the list, or Unknown.')
  if (!STRUCTURE_TYPES[merged.structureType]) fail('Choose a structure type from the list.')
  struct.settings = merged
  return finish(next)
}

export function applySimpleBrief(project, answers = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const settings = defaultStructSettings(struct)
  const simple = { ...settings.simple, ...answers }
  const changes = {
    mode: 'simple',
    simple,
    constructionType: simple.constructionType ?? settings.constructionType,
    maxGridSpan: Number(simple.typicalSpan) > 0 ? Number(simple.typicalSpan) : settings.maxGridSpan,
    seismicZone: simple.seismicZone ?? settings.seismicZone,
    structureType: simple.constructionType ?? settings.structureType,
    columnPlacement: simple.constructionType === 'load-bearing' ? 'corners' : settings.columnPlacement
  }
  struct.settings = { ...settings, ...changes }
  return finish(next)
}

export function acceptStructDisclaimer(project) {
  return setStructSettings(project, { disclaimerAccepted: true })
}

// ---------------------------------------------------------------------------
// Grids
// ---------------------------------------------------------------------------

export function applyAutoGrid(project, maxSpan = 4.5) {
  const span = Number(maxSpan)
  if (!Number.isFinite(span) || span < 2 || span > 12) fail('Grid spacing must be between 2 and 12 metres.')
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  struct.gridSettings = { maxSpan: round3(span) }
  struct.gridEdits = {}
  struct.removedGrids = []
  struct.drawnGrids = []
  struct.settings = { ...defaultStructSettings(struct), maxGridSpan: round3(span) }
  return finish(next)
}

export function addGridLine(project, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const axis = options.axis === 'z' ? 'z' : 'x'
  const offset = Number(options.offset)
  if (!Number.isFinite(offset) || offset < -5 || offset > 50) fail('Grid offset must be between -5 and 50 metres.')
  const count = struct.grids.filter(line => line.axis === axis).length
  const line = {
    id: makeId('grid'),
    axis,
    direction: axis === 'x' ? 'z' : 'x',
    label: String(options.label ?? (axis === 'x' ? String.fromCharCode(65 + count) : count + 1)),
    offset: round3(offset),
    start: round3(options.start ?? -0.6),
    end: round3(options.end ?? (axis === 'x' ? project.building.depth : project.building.width) + 0.6),
    bubbleStart: options.bubbleStart ?? true,
    bubbleEnd: options.bubbleEnd ?? true,
    origin: 'drawn',
    ifcType: 'IfcGridAxis'
  }
  struct.drawnGrids = [...(struct.drawnGrids ?? []), line]
  return finish(next)
}

export function updateGridLine(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const line = struct.grids.find(item => item.id === id)
  if (!line) fail('That grid line no longer exists. Add it again or reload the project.')
  if (changes.offset !== undefined) {
    const offset = Number(changes.offset)
    if (!Number.isFinite(offset) || offset < -5 || offset > 50) fail('Grid offset must be between -5 and 50 metres.')
    changes.offset = round3(offset)
  }
  if (line.origin === 'drawn') {
    Object.assign(struct.drawnGrids.find(item => item.id === id), changes)
  } else {
    struct.gridEdits = { ...(struct.gridEdits ?? {}), [id]: { ...(struct.gridEdits?.[id] ?? {}), ...changes } }
  }
  return finish(next)
}

export function removeGridLine(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.grids.some(line => line.id === id)) fail('That grid line no longer exists.')
  struct.removedGrids = pushUnique(struct.removedGrids, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Columns and beams
// ---------------------------------------------------------------------------

export function addColumn(project, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const x = Number(options.x)
  const z = Number(options.z)
  if (!Number.isFinite(x) || !Number.isFinite(z)) fail('Choose a point on the plan for the column.')
  const width = Number(options.width ?? 0.23)
  if (width < 0.15 || width > 1) fail('Column width must be between 150 and 1000 mm.')
  const levels = struct.levels
  const baseLevelId = options.baseLevelId ?? 'level-top-of-footing'
  const topLevelId = options.topLevelId ?? 'level-roof'
  const base = levels.find(level => level.id === baseLevelId)?.elevation ?? -1.3
  const top = levels.find(level => level.id === topLevelId)?.elevation ?? 5.6
  if (top <= base) fail('The column top level must be above its base level.')
  const column = {
    id: makeId('column'),
    shape: options.shape ?? 'square',
    width: round3(width),
    depth: round3(Number(options.depth ?? width)),
    gridX: options.gridX ?? null,
    gridZ: options.gridZ ?? null,
    gridXId: options.gridXId ?? null,
    gridZId: options.gridZId ?? null,
    x: round3(x),
    z: round3(z),
    offsetX: 0,
    offsetZ: 0,
    baseLevelId,
    topLevelId,
    materialId: options.materialId ?? 'C25/30',
    steelGradeId: options.steelGradeId ?? 'Grade 60',
    cover: 0.04,
    confinementZone: 0.45,
    reinforcementPreset: 'starter',
    fireRating: null,
    notes: ['Added by hand. Preliminary only.'],
    origin: 'drawn',
    ifcType: 'IfcColumn',
    floorsSupported: project.building.floors.length,
    tributaryArea: 0,
    height: round3(top - base)
  }
  struct.drawnColumns = [...(struct.drawnColumns ?? []), column]
  return finish(next)
}

export function updateColumn(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const column = struct.columns.find(item => item.id === id)
  if (!column) fail('That column no longer exists. Select another column.')
  if (changes.width !== undefined || changes.depth !== undefined) {
    const width = Number(changes.width ?? column.width)
    const depth = Number(changes.depth ?? column.depth)
    if (width < 0.15 || width > 1 || depth < 0.15 || depth > 1) fail('Column size must be between 150 and 1000 mm.')
    changes.width = round3(width)
    changes.depth = round3(depth)
  }
  if (column.origin === 'drawn') {
    const target = struct.drawnColumns.find(item => item.id === id)
    Object.assign(target, changes)
  } else {
    struct.columnEdits = { ...(struct.columnEdits ?? {}), [id]: { ...(struct.columnEdits?.[id] ?? {}), ...changes } }
  }
  return finish(next)
}

export function removeColumn(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.columns.some(item => item.id === id)) fail('That column no longer exists.')
  struct.removedColumns = pushUnique(struct.removedColumns, id)
  return finish(next)
}

export function addBeam(project, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const start = options.start
  const end = options.end
  if (!start || !end) fail('Draw the beam between two points.')
  const length = Math.hypot(end.x - start.x, end.z - start.z)
  if (length < 0.3) fail('A beam must be at least 300 mm long.')
  const depth = Number(options.depth ?? Math.max(0.3, Math.ceil(length / 12 / 0.025) * 0.025))
  const width = Number(options.width ?? 0.23)
  if (width < 0.15 || depth < 0.2) fail('Beam width must be at least 150 mm and depth at least 200 mm.')
  const level = struct.levels.find(item => item.id === (options.levelId ?? 'level-roof')) ?? struct.levels.find(item => item.kind === 'roof')
  const beam = {
    id: makeId('beam'),
    type: options.type ?? 'secondary',
    width: round3(width),
    depth: round3(depth),
    length: round3(length),
    startSupportId: options.startSupportId ?? null,
    endSupportId: options.endSupportId ?? null,
    startSupportKind: options.startSupportKind ?? 'free',
    endSupportKind: options.endSupportKind ?? 'free',
    startOffset: 0,
    endOffset: 0,
    levelId: level?.id ?? 'level-roof',
    levelKey: `drawn-${level?.id ?? 'roof'}`,
    elevation: round3(options.elevation ?? level?.elevation ?? 5.6),
    topOffset: 0,
    bottomOffset: 0,
    floorId: options.floorId ?? null,
    materialId: options.materialId ?? 'C25/30',
    steelGradeId: options.steelGradeId ?? 'Grade 60',
    cover: 0.025,
    cantilever: Boolean(options.cantilever),
    hidden: Boolean(options.hidden),
    points: [{ x: round3(start.x), z: round3(start.z) }, { x: round3(end.x), z: round3(end.z) }],
    rotation: Math.atan2(end.z - start.z, end.x - start.x),
    notes: ['Added by hand. Preliminary only.'],
    origin: 'drawn',
    ifcType: 'IfcBeam'
  }
  struct.drawnBeams = [...(struct.drawnBeams ?? []), beam]
  return finish(next)
}

export function updateBeam(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const beam = struct.beams.find(item => item.id === id)
  if (!beam) fail('That beam no longer exists. Select another beam.')
  if (changes.width !== undefined || changes.depth !== undefined) {
    const width = Number(changes.width ?? beam.width)
    const depth = Number(changes.depth ?? beam.depth)
    if (width < 0.15 || width > 1 || depth < 0.2 || depth > 2) fail('Beam size must be between 150 mm wide and 2000 mm deep.')
    changes.width = round3(width)
    changes.depth = round3(depth)
  }
  if (beam.origin === 'drawn') {
    Object.assign(struct.drawnBeams.find(item => item.id === id), changes)
  } else {
    struct.beamEdits = { ...(struct.beamEdits ?? {}), [id]: { ...(struct.beamEdits?.[id] ?? {}), ...changes } }
  }
  return finish(next)
}

export function removeBeam(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.beams.some(item => item.id === id)) fail('That beam no longer exists.')
  struct.removedBeams = pushUnique(struct.removedBeams, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Slabs
// ---------------------------------------------------------------------------

export function updateSlab(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const slab = struct.slabs.find(item => item.id === id)
  if (!slab) fail('That slab no longer exists.')
  if (changes.thickness !== undefined) {
    const thickness = Number(changes.thickness)
    if (!Number.isFinite(thickness) || thickness < 0.075 || thickness > 0.6) fail('Slab thickness must be between 75 and 600 mm.')
    changes.thickness = round3(thickness)
  }
  struct.slabEdits = { ...(struct.slabEdits ?? {}), [id]: { ...(struct.slabEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeSlab(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.slabs.some(item => item.id === id)) fail('That slab no longer exists.')
  struct.removedSlabs = pushUnique(struct.removedSlabs, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Shear walls
// ---------------------------------------------------------------------------

export function addShearWall(project, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const start = options.start
  const end = options.end
  if (!start || !end) fail('Draw the wall between two points.')
  const length = Math.hypot(end.x - start.x, end.z - start.z)
  if (length < 0.5) fail('A shear wall must be at least 500 mm long.')
  const thickness = Number(options.thickness ?? 0.2)
  if (thickness < 0.1 || thickness > 0.6) fail('Shear wall thickness must be between 100 and 600 mm.')
  const floors = project.building.floors
  const floorIndex = Math.max(0, floors.findIndex(floor => floor.id === options.floorId))
  const baseLevelId = options.baseLevelId ?? `level-${floors[floorIndex]?.id}`
  const topLevelId = options.topLevelId ?? (floors[floorIndex + 1] ? `level-${floors[floorIndex + 1].id}` : 'level-roof')
  const wall = {
    id: makeId('shearwall'),
    wallType: options.wallType ?? 'shear',
    thickness: round3(thickness),
    start: { x: round3(start.x), z: round3(start.z) },
    end: { x: round3(end.x), z: round3(end.z) },
    baseLevelId,
    topLevelId,
    materialId: options.materialId ?? 'C30/37',
    reinforcementLayers: options.reinforcementLayers ?? 2,
    boundaryElements: options.boundaryElements ?? true,
    openings: [],
    notes: ['Schematic only - engineer to design shear reinforcement.'],
    origin: 'drawn',
    ifcType: 'IfcWall'
  }
  struct.drawnWalls = [...(struct.drawnWalls ?? []), wall]
  return finish(next)
}

export function updateShearWall(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.walls.some(item => item.id === id)) fail('That shear wall no longer exists.')
  if (changes.thickness !== undefined) {
    const thickness = Number(changes.thickness)
    if (!Number.isFinite(thickness) || thickness < 0.1 || thickness > 0.6) fail('Shear wall thickness must be between 100 and 600 mm.')
    changes.thickness = round3(thickness)
  }
  struct.wallEdits = { ...(struct.wallEdits ?? {}), [id]: { ...(struct.wallEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeShearWall(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.walls.some(item => item.id === id)) fail('That shear wall no longer exists.')
  struct.removedWalls = pushUnique(struct.removedWalls, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Footings, pile caps and retaining walls
// ---------------------------------------------------------------------------

export function updateFooting(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const footing = struct.footings.find(item => item.id === id)
  if (!footing) fail('That footing no longer exists.')
  for (const key of ['length', 'width', 'thickness']) {
    if (changes[key] === undefined) continue
    const value = Number(changes[key])
    if (!Number.isFinite(value) || value < 0.3 || value > 6) fail('Footing dimensions must be between 300 mm and 6 m.')
    changes[key] = round3(value)
  }
  struct.footingEdits = { ...(struct.footingEdits ?? {}), [id]: { ...(struct.footingEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function addPileCap(project, columnId, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.columns.some(column => column.id === columnId)) fail('Choose a column for the pile cap.')
  const piles = Number(options.piles ?? 4)
  if (!Number.isInteger(piles) || piles < 2 || piles > 9) fail('A pile cap holds 2 to 9 piles.')
  const cap = {
    id: makeId('pilecap'),
    columnId,
    piles,
    pileDiameter: round3(Number(options.pileDiameter ?? 0.3)),
    pileSpacing: round3(Number(options.pileSpacing ?? 0.9)),
    pileCapacity: options.pileCapacity === null || options.pileCapacity === undefined || options.pileCapacity === '' ? null : round3(Number(options.pileCapacity)),
    length: round3(Number(options.length ?? 1.5)),
    width: round3(Number(options.width ?? 1.5)),
    thickness: round3(Number(options.thickness ?? 0.45)),
    notes: ['Pile design is not performed. Schematic cap only.'],
    ifcType: 'IfcFooting'
  }
  struct.pileCaps = [...(struct.pileCaps ?? []), cap]
  return finish(next)
}

export function updatePileCap(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const cap = struct.pileCaps?.find(item => item.id === id)
  if (!cap) fail('That pile cap no longer exists.')
  if (changes.piles !== undefined) {
    const piles = Number(changes.piles)
    if (!Number.isInteger(piles) || piles < 2 || piles > 9) fail('A pile cap holds 2 to 9 piles.')
    changes.piles = piles
  }
  if (changes.pileCapacity !== undefined) {
    changes.pileCapacity = changes.pileCapacity === null || changes.pileCapacity === '' ? null : round3(Number(changes.pileCapacity))
  }
  Object.assign(cap, changes)
  return finish(next)
}

export function removePileCap(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.pileCaps?.some(item => item.id === id)) fail('That pile cap no longer exists.')
  struct.removedPileCaps = pushUnique(struct.removedPileCaps, id)
  struct.pileCaps = struct.pileCaps.filter(item => item.id !== id)
  return finish(next)
}

export function addRetainingWall(project, options = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const start = options.start ?? { x: 0, z: 0 }
  const end = options.end ?? { x: 6, z: 0 }
  const wall = {
    id: makeId('retaining'),
    type: options.type ?? 'cantilever',
    height: round3(Number(options.height ?? 2)),
    stemTop: round3(Number(options.stemTop ?? 0.2)),
    stemBottom: round3(Number(options.stemBottom ?? 0.3)),
    baseLength: round3(Number(options.baseLength ?? 1.6)),
    baseThickness: round3(Number(options.baseThickness ?? 0.35)),
    toe: round3(Number(options.toe ?? 0.4)),
    surcharge: round3(Number(options.surcharge ?? 10)),
    backfillSlope: round3(Number(options.backfillSlope ?? 0)),
    waterTable: options.waterTable ?? null,
    phi: options.phi ?? null,
    sbc: options.sbc ?? null,
    gamma: round3(Number(options.gamma ?? 18)),
    length: round3(Math.hypot(end.x - start.x, end.z - start.z)),
    start: { x: round3(start.x), z: round3(start.z) },
    end: { x: round3(end.x), z: round3(end.z) },
    weepHoles: round3(Number(options.weepHoles ?? 1.5)),
    drainLayer: options.drainLayer ?? true,
    notes: ['Retaining walls are geotechnical structures - preliminary geometry only.']
  }
  struct.drawnRetainingWalls = [...(struct.drawnRetainingWalls ?? []), wall]
  return finish(next)
}

export function updateRetainingWall(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const wall = struct.retainingWalls.find(item => item.id === id)
  if (!wall) fail('That retaining wall no longer exists.')
  for (const key of ['height', 'baseLength', 'stemBottom', 'baseThickness', 'toe', 'surcharge']) {
    if (changes[key] === undefined) continue
    const value = Number(changes[key])
    if (!Number.isFinite(value) || value < 0) fail(`${key} must be zero or a positive number.`)
    changes[key] = round3(value)
  }
  if (changes.phi !== undefined) changes.phi = changes.phi === null || changes.phi === '' ? null : round3(Number(changes.phi))
  if (changes.sbc !== undefined) changes.sbc = changes.sbc === null || changes.sbc === '' ? null : round3(Number(changes.sbc))
  struct.retainingEdits = { ...(struct.retainingEdits ?? {}), [id]: { ...(struct.retainingEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeRetainingWall(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.retainingWalls.some(item => item.id === id)) fail('That retaining wall no longer exists.')
  struct.removedRetainingWalls = pushUnique(struct.removedRetainingWalls, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Lintels and DPC
// ---------------------------------------------------------------------------

export function updateLintel(project, id, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const lintel = struct.lintels.find(item => item.id === id)
  if (!lintel) fail('That lintel no longer exists. Restore it first.')
  if (changes.depth !== undefined) {
    const depth = Number(changes.depth)
    if (!Number.isFinite(depth) || depth < 0.1 || depth > 0.6) fail('Lintel depth must be between 100 and 600 mm.')
    changes.depth = round3(depth)
  }
  if (changes.bearing !== undefined) {
    const bearing = Number(changes.bearing)
    if (!Number.isFinite(bearing) || bearing < 0.05 || bearing > 0.5) fail('Lintel bearing must be between 50 and 500 mm.')
    changes.bearing = round3(bearing)
  }
  struct.lintelEdits = { ...(struct.lintelEdits ?? {}), [id]: { ...(struct.lintelEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeLintel(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.lintels.some(item => item.id === id)) fail('That lintel no longer exists.')
  struct.removedLintels = pushUnique(struct.removedLintels, id)
  return finish(next)
}

export function restoreLintel(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  struct.removedLintels = (struct.removedLintels ?? []).filter(item => item !== id)
  return finish(next)
}

export function updateDpcSettings(project, changes = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const settings = defaultStructSettings(struct)
  if (changes.thickness !== undefined) {
    const thickness = Number(changes.thickness)
    if (!Number.isFinite(thickness) || thickness < 0.02 || thickness > 0.1) fail('DPC thickness must be between 20 and 100 mm.')
    changes.thickness = round3(thickness)
  }
  struct.settings = { ...settings, dpc: { ...settings.dpc, ...changes } }
  return finish(next)
}

export function removeDpcRun(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!struct.dpc.some(run => run.id === id)) fail('That DPC run no longer exists.')
  struct.removedDpc = pushUnique(struct.removedDpc, id)
  return finish(next)
}

export function restoreDpcRun(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  struct.removedDpc = (struct.removedDpc ?? []).filter(item => item !== id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Loads
// ---------------------------------------------------------------------------

export function addLoadCombination(project, combination = {}) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  const name = String(combination.name ?? '').trim()
  if (name.length < 3) fail('Give the load combination a short name, e.g. "1.2D + 1.0E".')
  const factors = {}
  for (const key of ['D', 'L', 'E', 'W']) {
    const value = Number(combination.factors?.[key] ?? 0)
    if (value !== 0) factors[key] = round3(value)
  }
  if (Object.keys(factors).length === 0) fail('A load combination needs at least one non-zero factor.')
  const combo = { id: makeId('combo'), name, factors, custom: true }
  struct.customCombos = [...(struct.customCombos ?? []), combo]
  return finish(next)
}

export function removeLoadCombination(project, id) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  if (!(struct.customCombos ?? []).some(item => item.id === id) && !LOAD_COMBINATIONS.some(item => item.id === id)) fail('That combination no longer exists.')
  struct.customCombos = (struct.customCombos ?? []).filter(item => item.id !== id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------

export function resetStructureEdits(project) {
  const next = structuredClone(project)
  const struct = ensureStruct(next)
  for (const field of EDIT_FIELDS) delete struct[field]
  struct.marks = {}
  struct.markCounters = {}
  return finish(next)
}
