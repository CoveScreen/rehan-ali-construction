// Part 2.8 - Interoperability and standards: naming, layers, classification,
// coordinate system, import/export records, OBJ export and compatibility matrix.
// No claim of Revit/AutoCAD parity.

import { DRAFT_LAYERS } from './design-arch.mjs'
import { STRUCT_LAYERS } from './design-struct.mjs'
import { MEP_LAYERS } from './design-mep.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

export const INTEROP_MODEL_VERSION = 1
export const MODEL_TOLERANCE = 0.001
export const UNIT_PRECISION = Object.freeze({ length: 0.0001, area: 0.01, angle: 0.1 })
export const LINE_WEIGHTS = Object.freeze([0.13, 0.18, 0.25, 0.35, 0.5, 0.7])

export const NAMING_FIELDS = Object.freeze([
  { key: 'project', label: 'Project', value: 'RAC' },
  { key: 'originator', label: 'Originator', value: 'RAC' },
  { key: 'volume', label: 'Volume / system', value: 'ZZ' },
  { key: 'level', label: 'Level', value: '00' },
  { key: 'type', label: 'Type', value: 'DR' },
  { key: 'role', label: 'Role', value: 'A' },
  { key: 'number', label: 'Number', value: '0001' },
  { key: 'status', label: 'Status', value: 'P01' },
  { key: 'revision', label: 'Revision', value: 'P1' }
])

export const COMPATIBILITY_MATRIX = Object.freeze([
  { format: 'DXF', direction: 'export', status: 'native', supported: ['LINE', 'POLYLINE', 'CIRCLE', 'TEXT', 'LAYER table', 'mm units'], partial: ['Dimensions as lines/text, no associative DIMENSION entity'], notSupported: ['HATCH patterns', 'paper-space layouts', 'blocks/INSERT'], note: 'R12 ASCII output; modern CAD opens it.' },
  { format: 'IFC', direction: 'export', status: 'hook', supported: ['IFC4 STEP structure', 'elements with IFC class names', 'spatial structure', 'GUIDs from element IDs'], partial: ['Property sets (names only)', 'geometry (placement and extents)'], notSupported: ['Certified IFC validation', 'IFC4.3 full schema', 'quantity sets'], note: 'Hook, not a certified IFC file.' },
  { format: 'glTF', direction: 'export', status: 'hook', supported: ['glTF 2.0 JSON scene graph', 'materials', 'node names by element ID'], partial: ['Geometry primitives described, no binary buffer'], notSupported: ['GLB binary', 'textures', 'animations'], note: 'Scene graph hook for a real exporter.' },
  { format: 'OBJ', direction: 'export', status: 'native', supported: ['Box geometry with vertex/face lists', 'material groups'], partial: ['No curves or text'], notSupported: ['Materials with textures'], note: 'Simple geometry export.' },
  { format: 'DWG', direction: 'both', status: 'not-supported', supported: [], partial: [], notSupported: ['Native DWG read/write'], note: 'Use DXF; convert in your CAD application.' },
  { format: 'USDZ', direction: 'export', status: 'not-supported', supported: [], partial: [], notSupported: ['USDZ packaging'], note: 'Use the glTF hook and convert.' },
  { format: 'FBX', direction: 'export', status: 'not-supported', supported: [], partial: [], notSupported: ['FBX'], note: 'Use the glTF hook and convert.' },
  { format: 'PDF', direction: 'import', status: 'reference', supported: ['Import record for a calibrated underlay'], partial: ['Calibration is manual (two points)'], notSupported: ['Vector extraction to native elements'], note: 'Reference underlay only.' },
  { format: 'CSV', direction: 'import', status: 'reference', supported: ['Import record and text storage'], partial: ['Room/schedule templates are manual'], notSupported: ['Automatic native conversion'], note: 'Reference data only.' }
])

export function defaultInteropSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    template: prior.template ?? '{project}-{originator}-{volume}-{level}-{type}-{role}-{number}-{status}-{revision}',
    fields: { ...Object.fromEntries(NAMING_FIELDS.map(field => [field.key, field.value])), ...(prior.fields ?? {}) },
    layerStandard: prior.layerStandard ?? 'AIA-NCS',
    unitSystem: prior.unitSystem ?? 'metric',
    lengthDisplay: prior.lengthDisplay ?? 'mm',
    areaDisplay: prior.areaDisplay ?? 'm2',
    tolerance: prior.tolerance ?? MODEL_TOLERANCE,
    trueNorth: prior.trueNorth ?? 0,
    latitude: prior.latitude ?? null,
    longitude: prior.longitude ?? null,
    epsg: prior.epsg ?? null,
    classificationSystem: prior.classificationSystem ?? 'IFC',
    showReference: prior.showReference ?? true
  }
}

export function formatExportName(project, settings, { type = 'DR', number = '0001', revision = 'P1', status = 'P01', level = '00' } = {}) {
  const fields = { ...settings.fields, level, type, number, revision, status }
  return settings.template.replace(/\{(\w+)\}/g, (_, key) => fields[key] ?? '')
}

function classifyElements(project) {
  const rows = []
  const add = (elementType, ifcClass, count) => { if (count > 0) rows.push({ elementType, ifcClass, count }) }
  add('Architectural wall', 'IfcWall', project.arch?.walls?.length ?? 0)
  add('Room / space', 'IfcSpace', project.arch?.rooms?.length ?? 0)
  add('Door / window', 'IfcDoor / IfcWindow', project.arch?.openings?.length ?? 0)
  add('Stair', 'IfcStair', project.arch?.stairs?.length ?? 0)
  add('Roof', 'IfcRoof', project.arch?.roofs?.length ?? 0)
  add('Architectural slab', 'IfcSlab', project.arch?.slabs?.length ?? 0)
  add('Sanitary fixture', 'IfcSanitaryTerminal', project.arch?.fixtures?.length ?? 0)
  add('Furniture', 'IfcFurnishingElement', project.arch?.furniture?.length ?? 0)
  add('Railing', 'IfcRailing', project.arch?.railings?.length ?? 0)
  add('Structural column', 'IfcColumn', project.struct?.columns?.length ?? 0)
  add('Structural beam', 'IfcBeam', project.struct?.beams?.length ?? 0)
  add('Structural slab', 'IfcSlab', project.struct?.slabs?.length ?? 0)
  add('Footing', 'IfcFooting', project.struct?.footings?.length ?? 0)
  add('Lintel', 'IfcBeam', project.struct?.lintels?.length ?? 0)
  add('Shear wall', 'IfcWall', project.struct?.walls?.length ?? 0)
  add('Electrical device', 'IfcOutlet / IfcLightFixture / IfcSwitchingDevice', project.mep?.electrical?.devices?.length ?? 0)
  add('Distribution board', 'IfcElectricDistributionBoard', project.mep?.electrical?.panels?.length ?? 0)
  add('Plumbing fixture', 'IfcSanitaryTerminal', project.mep?.plumbing?.fixtures?.length ?? 0)
  add('Pipe segment', 'IfcPipeSegment', project.mep?.plumbing?.pipes?.length ?? 0)
  add('Tank', 'IfcTank', project.mep?.plumbing?.tanks?.length ?? 0)
  add('HVAC unit', 'IfcUnitaryEquipment', project.mep?.hvac?.equipment?.length ?? 0)
  add('Duct segment', 'IfcDuctSegment', project.mep?.hvac?.ducts?.length ?? 0)
  add('Gas appliance', 'IfcBurner / IfcSpaceHeater', project.mep?.gas?.appliances?.length ?? 0)
  add('Fire device', 'IfcSensor / IfcAlarm', project.mep?.fire?.devices?.length ?? 0)
  add('Solar array', 'IfcSolarDevice', project.mep?.solar?.pvArrays?.length ?? 0)
  add('Service shaft', 'IfcSpace', project.mep?.shafts?.length ?? 0)
  return rows
}

export function deriveInterop(project) {
  const previous = project.interop ?? {}
  const settings = defaultInteropSettings(previous)
  const layers = []
  for (const layer of DRAFT_LAYERS) layers.push({ id: layer.id, discipline: 'Architecture', element: layer.name, standard: 'AIA-NCS', colour: 7, lineWeight: 0.25, source: 'arch' })
  for (const layer of STRUCT_LAYERS) layers.push({ id: layer.id, discipline: 'Structure', element: layer.name, standard: 'AIA-NCS', colour: 7, lineWeight: 0.35, source: 'struct' })
  for (const layer of MEP_LAYERS) layers.push({ id: layer.id, discipline: 'MEP', element: layer.name, standard: 'AIA-NCS', colour: 4, lineWeight: 0.18, source: 'mep' })
  const classifications = classifyElements(project)
  const imports = (previous.imports ?? []).slice(-20)
  const exports = (previous.exports ?? []).slice(-20)
  const coordinateSystem = {
    origin: previous.coordinateSystem?.origin ?? { x: 0, y: 0, z: 0 },
    surveyPoint: previous.coordinateSystem?.surveyPoint ?? null,
    basePoint: previous.coordinateSystem?.basePoint ?? { x: 0, y: 0, z: 0 },
    trueNorth: settings.trueNorth,
    georeference: {
      latitude: settings.latitude,
      longitude: settings.longitude,
      elevation: previous.coordinateSystem?.georeference?.elevation ?? null,
      epsg: settings.epsg
    },
    note: settings.latitude == null || settings.longitude == null
      ? 'Georeference not provided. Project datum 0.000 is assumed.'
      : 'Georeference entered by the user; confirm with the site survey.'
  }
  return {
    version: INTEROP_MODEL_VERSION,
    settings,
    naming: {
      template: settings.template,
      fields: NAMING_FIELDS.map(field => ({ ...field, value: settings.fields[field.key] ?? field.value })),
      example: formatExportName(project, settings)
    },
    layers,
    classifications,
    mappings: classifications.map((row, index) => ({ id: `map-${index + 1}`, elementType: row.elementType, ifcClass: row.ifcClass, count: row.count })),
    coordinateSystem,
    imports, exports,
    compatibility: COMPATIBILITY_MATRIX,
    metadataTemplate: exportMetadata(project, 'native')
  }
}

export function exportMetadata(project, format = 'native') {
  return {
    app: 'Rehan Ali Construction - Project Workspace',
    appVersion: '2.11',
    schemaVersion: project.schemaVersion,
    format,
    units: 'metres (SI)',
    coordinateSystem: { origin: { x: 0, y: 0, z: 0 }, trueNorth: project.interop?.settings?.trueNorth ?? 0, epsg: project.interop?.settings?.epsg ?? null },
    date: project.updatedAt,
    author: 'RAC Workspace',
    tolerance: project.interop?.settings?.tolerance ?? MODEL_TOLERANCE
  }
}

export function validateForExport(project) {
  const issues = []
  if (project.schemaVersion !== 6 && project.schemaVersion !== 7) {
    // The schema version is informational here; the caller exports the current document.
  }
  if (!project.building?.width || !project.building?.depth) issues.push({ code: 'GEOMETRY', severity: 'error', message: 'The building has no valid dimensions.' })
  if ((project.arch?.rooms ?? []).length === 0) issues.push({ code: 'EMPTY', severity: 'warning', message: 'There are no rooms to export.' })
  const unnamed = (project.arch?.walls ?? []).filter(wall => !wall.id).length + (project.mep?.electrical?.devices ?? []).filter(device => !device.id).length
  if (unnamed > 0) issues.push({ code: 'UNNAMED', severity: 'error', message: `${unnamed} elements have no stable ID.` })
  if ((project.mep?.electrical?.devices ?? []).some(device => !Number.isFinite(device.x) || !Number.isFinite(device.z))) {
    issues.push({ code: 'INVALID_GEOMETRY', severity: 'error', message: 'Some MEP devices have invalid coordinates.' })
  }
  if (project.interop?.settings?.latitude == null) issues.push({ code: 'GEOREFERENCE', severity: 'info', message: 'No georeference is set; the export uses project coordinates.' })
  const unmapped = (project.interop?.mappings ?? []).filter(mapping => !mapping.ifcClass)
  if (unmapped.length > 0) issues.push({ code: 'UNMAPPED_CLASS', severity: 'warning', message: `${unmapped.length} element types have no IFC class.` })
  return issues
}

// ---------------------------------------------------------------------------
// OBJ export (real geometry, boxes)
// ---------------------------------------------------------------------------

function boxObj(out, { x, y, z, width, height, depth, rotation = 0, name = 'element' }) {
  const cos = Math.cos(rotation)
  const sin = Math.sin(rotation)
  const corners = [
    [-width / 2, 0, -depth / 2], [width / 2, 0, -depth / 2], [width / 2, 0, depth / 2], [-width / 2, 0, depth / 2],
    [-width / 2, height, -depth / 2], [width / 2, height, -depth / 2], [width / 2, height, depth / 2], [-width / 2, height, depth / 2]
  ].map(([dx, dy, dz]) => [x + dx * cos - dz * sin, y + dy, z + dx * sin + dz * cos])
  const base = out.vertexCount
  for (const corner of corners) out.lines.push(`v ${corner[0].toFixed(3)} ${corner[1].toFixed(3)} ${corner[2].toFixed(3)}`)
  out.vertexCount += 8
  const faces = [[1, 2, 3, 4], [5, 8, 7, 6], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 8, 4], [4, 8, 5, 1]]
  out.lines.push(`g ${name.replace(/\s+/g, '_')}`)
  for (const face of faces) out.lines.push(`f ${face.map(index => base + index).join(' ')}`)
}

export function toObj(project) {
  const out = { lines: ['# Rehan Ali Construction OBJ export - preliminary model', '# units: metres', `# generated: ${project.updatedAt}`], vertexCount: 0 }
  for (const column of project.struct?.columns ?? []) boxObj(out, { x: column.x, y: column.baseLevelId ? (project.struct.levels.find(level => level.id === column.baseLevelId)?.elevation ?? 0) : 0, z: column.z, width: column.width, height: column.height, depth: column.depth, name: `Column_${column.mark ?? column.id}` })
  for (const beam of project.struct?.beams ?? []) boxObj(out, { x: (beam.points[0].x + beam.points[1].x) / 2, y: beam.elevation - beam.depth, z: (beam.points[0].z + beam.points[1].z) / 2, width: beam.length, height: beam.depth, depth: beam.width, rotation: beam.rotation, name: `Beam_${beam.mark ?? beam.id}` })
  for (const wall of project.arch?.walls ?? []) {
    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const a = wall.points[index]
      const b = wall.points[index + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 0.05) continue
      boxObj(out, { x: (a.x + b.x) / 2, y: 0, z: (a.z + b.z) / 2, width: length, height: wall.height ?? project.building.floorHeight, depth: wall.thickness, rotation: Math.atan2(b.z - a.z, b.x - a.x), name: `Wall_${wall.id}` })
    }
  }
  for (const footing of project.struct?.footings ?? []) {
    const column = project.struct.columns.find(item => item.id === footing.columnId)
    if (!column) continue
    boxObj(out, { x: column.x, y: footing.topElevation - footing.thickness, z: column.z, width: footing.length, height: footing.thickness, depth: footing.width, name: `Footing_${footing.mark ?? footing.id}` })
  }
  for (const tank of project.mep?.plumbing?.tanks ?? []) boxObj(out, { x: tank.x, y: tank.elevation, z: tank.z, width: tank.width, height: tank.height, depth: tank.depth, name: `Tank_${tank.mark ?? tank.id}` })
  for (const device of project.mep?.electrical?.devices ?? []) boxObj(out, { x: device.x, y: device.elevation, z: device.z, width: 0.12, height: 0.12, depth: 0.08, name: `Device_${device.mark ?? device.id}` })
  for (const item of project.arch?.furniture ?? []) boxObj(out, { x: item.x, y: 0, z: item.z, width: item.width, height: item.height, depth: item.depth, rotation: (item.rotation * Math.PI) / 180, name: `Furniture_${item.id}` })
  return out.lines.join('\n')
}

// ---------------------------------------------------------------------------
// DXF reference import (a small LINE/POLYLINE reader)
// ---------------------------------------------------------------------------

export function parseDxfReference(text) {
  const lines = String(text ?? '').split(/\r?\n/)
  const result = { lines: [], count: 0, layers: new Set(), truncated: false }
  let index = 0
  const pairs = []
  while (index + 1 < lines.length) {
    pairs.push([lines[index].trim(), lines[index + 1]])
    index += 2
  }
  let cursor = 0
  while (cursor < pairs.length) {
    const [code, value] = pairs[cursor]
    if (code === '0' && value.trim() === 'LINE') {
      const entity = {}
      let next = cursor + 1
      while (next < pairs.length && pairs[next][0] !== '0') {
        const [c, v] = pairs[next]
        if (c === '8') entity.layer = v
        if (c === '10') entity.x1 = Number(v)
        if (c === '20') entity.z1 = Number(v)
        if (c === '11') entity.x2 = Number(v)
        if (c === '21') entity.z2 = Number(v)
        next += 1
      }
      if ([entity.x1, entity.z1, entity.x2, entity.z2].every(Number.isFinite)) {
        if (result.lines.length >= 500) result.truncated = true
        else {
          result.lines.push({ layer: entity.layer ?? '0', x1: entity.x1, z1: entity.z1, x2: entity.x2, z2: entity.z2 })
          result.count += 1
          result.layers.add(entity.layer ?? '0')
        }
      }
      cursor = next
      continue
    }
    cursor += 1
  }
  result.layers = [...result.layers]
  return result
}

export function importReference(project, { kind, name, text = '', scale = 1, note = '' }) {
  if (!['dxf', 'pdf', 'image', 'csv', 'ifc'].includes(kind)) throw new RangeError('Choose DXF, PDF, image, CSV or IFC.')
  const record = {
    id: `import-${Date.now().toString(36)}`,
    kind,
    name: String(name ?? `${kind} import`),
    date: new Date().toISOString(),
    scale: round3(scale) || 1,
    crs: project.interop?.coordinateSystem?.georeference?.epsg ?? null,
    hash: `${String(text).length.toString(36)}-${String(name).length.toString(36)}`,
    status: 'reference',
    note,
    geometry: null
  }
  if (kind === 'dxf') {
    const parsed = parseDxfReference(text)
    record.geometry = parsed.lines
    record.count = parsed.count
    record.layers = parsed.layers
    record.truncated = parsed.truncated
  } else {
    record.count = 0
    record.content = String(text).slice(0, 20000)
  }
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  next.interop.imports = [...(next.interop.imports ?? []), record].slice(-20)
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  return next
}

export function removeImport(project, id) {
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  const before = next.interop.imports?.length ?? 0
  next.interop.imports = (next.interop.imports ?? []).filter(item => item.id !== id)
  if (next.interop.imports.length === before) throw new RangeError('That import no longer exists.')
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  return next
}

export function recordExport(project, { format, elementCount = 0, mappedPercent = 100, warnings = [], filename = null }) {
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  const record = {
    id: `export-${Date.now().toString(36)}`,
    format, date: new Date().toISOString(),
    elements: elementCount, mappedPercent, warnings,
    filename: filename ?? formatExportName(next, next.interop.settings, { type: format.toUpperCase().slice(0, 2) })
  }
  next.interop.exports = [...(next.interop.exports ?? []), record].slice(-20)
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  return next
}

export function setNamingField(project, key, value) {
  if (!NAMING_FIELDS.some(field => field.key === key)) throw new RangeError('Unknown naming field.')
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  const settings = defaultInteropSettings(next.interop)
  next.interop.settings = { ...settings, fields: { ...settings.fields, [key]: String(value ?? '').slice(0, 24) } }
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  return next
}

export function setNamingTemplate(project, template) {
  const value = String(template ?? '').trim()
  if (!value.includes('{')) throw new RangeError('The naming template needs at least one {field}.')
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  const settings = defaultInteropSettings(next.interop)
  next.interop.settings = { ...settings, template: value }
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  return next
}

export function setCoordinateSystem(project, changes) {
  const next = structuredClone(project)
  next.interop = next.interop ?? deriveInterop(next)
  const settings = defaultInteropSettings(next.interop)
  const merged = { ...settings, ...changes }
  if (merged.trueNorth !== undefined) {
    const angle = Number(merged.trueNorth)
    if (!Number.isFinite(angle) || angle < -360 || angle > 360) throw new RangeError('True north must be an angle between -360 and 360 degrees.')
    merged.trueNorth = round3(angle)
  }
  next.interop.settings = merged
  next.updatedAt = new Date().toISOString()
  next.interop = deriveInterop(next)
  next.docs = undefined
  return next
}
