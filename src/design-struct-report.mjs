// Structural schedules, quantities, bar bending schedule and export hooks.
// DXF is a real R12 ASCII drawing; IFC and glTF are hooks, not certified files.

import { STRUCT_LAYERS, STRUCT_DISCLAIMER, SEISMIC_ZONES } from './design-struct.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csv(rows) {
  return rows.map(row => row.map(csvCell).join(',')).join('\n')
}

function polygonArea(points = []) {
  let sum = 0
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index]
    const b = points[(index + 1) % points.length]
    sum += a.x * b.z - b.x * a.z
  }
  return Math.abs(sum) / 2
}

function statusCounts(checks) {
  const counts = { pass: 0, warn: 0, fail: 0, notChecked: 0 }
  for (const item of checks) {
    if (item.status === 'PASS') counts.pass += 1
    else if (item.status === 'WARN') counts.warn += 1
    else if (item.status === 'FAIL') counts.fail += 1
    else counts.notChecked += 1
  }
  return counts
}

export function structSchedules(project) {
  const model = project.struct
  if (!model) return { columns: [], beams: [], slabs: [], footings: [], lintels: [], walls: [], retaining: [] }
  return {
    columns: model.columns.map(column => ({
      mark: column.mark, shape: column.shape, size: `${Math.round(column.width * 1000)}x${Math.round(column.depth * 1000)}`,
      grid: `${column.gridX ?? '-'}-${column.gridZ ?? '-'}`, base: column.baseLevelId, top: column.topLevelId,
      concrete: column.materialId, steel: column.steelGradeId,
      service: column.axialService, ultimate: column.axialUltimate, utilisation: column.utilisation, status: column.status
    })),
    beams: model.beams.map(beam => ({
      mark: beam.mark, type: beam.type, size: `${Math.round(beam.width * 1000)}x${Math.round(beam.depth * 1000)}`,
      span: beam.length, level: beam.levelId, start: beam.startSupportId, end: beam.endSupportId,
      ratio: beam.spanDepthRatio, limit: beam.depthLimit, status: beam.status
    })),
    slabs: model.slabs.map(slab => ({
      mark: slab.mark, type: slab.type, thickness: slab.thickness, level: slab.topLevelId,
      span: slab.governingSpan, ratio: slab.spanDepthRatio, status: slab.status
    })),
    footings: model.footings.map(footing => ({
      mark: footing.mark, column: footing.columnMark, size: `${Math.round(footing.length * 1000)}x${Math.round(footing.width * 1000)}`,
      thickness: footing.thickness, depth: footing.depthBelowNgl, sbc: footing.sbc ?? 'Not provided',
      service: footing.serviceLoad, q: footing.bearingPressure, status: footing.status
    })),
    lintels: model.lintels.map(lintel => ({
      mark: lintel.mark, opening: lintel.hostOpeningId, span: lintel.clearSpan, bearing: lintel.bearing,
      depth: lintel.depth, length: lintel.totalLength, status: lintel.status
    })),
    walls: model.walls.map(wall => ({
      mark: wall.mark, type: wall.wallType, thickness: wall.thickness, length: wall.length, height: wall.height,
      material: wall.materialId, status: wall.check?.status ?? 'NOT CHECKED'
    })),
    retaining: model.retainingWalls.map(wall => ({
      mark: wall.mark, type: wall.type, height: wall.height, base: wall.baseLength,
      fosOverturning: wall.check?.fosOverturning ?? null, fosSliding: wall.check?.fosSliding ?? null,
      qMax: wall.check?.qMax ?? null, status: wall.check?.status ?? 'NOT CHECKED'
    }))
  }
}

export function structScheduleCsv(project, kind) {
  const schedules = structSchedules(project)
  const rows = schedules[kind]
  if (!rows) throw new RangeError(`Unknown structural schedule "${kind}".`)
  if (rows.length === 0) return 'No structural elements of this type.'
  const headers = Object.keys(rows[0])
  return csv([headers, ...rows.map(row => headers.map(header => row[header]))])
}

// ---------------------------------------------------------------------------
// Quantities
// ---------------------------------------------------------------------------

export function structQuantityTakeoff(project) {
  const model = project.struct
  if (!model) return { concrete: 0, steel: 0, formwork: 0, byType: {} }
  const byType = {}
  const add = (kind, key, value) => {
    if (!byType[kind]) byType[kind] = { concrete: 0, steel: 0, formwork: 0 }
    byType[kind][key] = round3(byType[kind][key] + value)
  }
  let concrete = 0
  let formwork = 0
  for (const column of model.columns) {
    const volume = column.width * column.depth * column.height
    const area = 2 * (column.width + column.depth) * column.height
    add('columns', 'concrete', volume)
    add('columns', 'formwork', area)
    concrete += volume
    formwork += area
  }
  for (const beam of model.beams) {
    const volume = beam.width * beam.depth * beam.length
    const area = (2 * beam.depth + beam.width) * beam.length
    add('beams', 'concrete', volume)
    add('beams', 'formwork', area)
    concrete += volume
    formwork += area
  }
  for (const slab of model.slabs) {
    const baseArea = Math.max(0, polygonArea(slab.boundary) - slab.holes.reduce((sum, hole) => sum + polygonArea(hole), 0))
    const volume = baseArea * slab.thickness
    add('slabs', 'concrete', volume)
    add('slabs', 'formwork', baseArea)
    concrete += volume
    formwork += baseArea
  }
  for (const footing of model.footings) {
    const volume = footing.length * footing.width * footing.thickness
    const area = 2 * (footing.length + footing.width) * footing.thickness
    add('footings', 'concrete', volume)
    add('footings', 'formwork', area)
    concrete += volume
    formwork += area
  }
  for (const lintel of model.lintels) {
    const volume = lintel.width * lintel.depth * lintel.totalLength
    const area = (2 * lintel.depth + lintel.width) * lintel.totalLength
    add('lintels', 'concrete', volume)
    add('lintels', 'formwork', area)
    concrete += volume
    formwork += area
  }
  for (const wall of model.walls) {
    const volume = wall.thickness * wall.length * wall.height
    const area = 2 * wall.length * wall.height
    add('walls', 'concrete', volume)
    add('walls', 'formwork', area)
    concrete += volume
    formwork += area
  }
  for (const run of model.dpc) {
    const volume = run.thickness * run.width * run.length
    add('dpc', 'concrete', volume)
    concrete += volume
  }
  for (const cap of model.pileCaps) {
    const volume = cap.length * cap.width * cap.thickness
    add('pileCaps', 'concrete', volume)
    concrete += volume
  }
  let steel = 0
  for (const set of model.rebarSets) {
    const weight = ((Number(set.dia) || 0) ** 2 / 162) * (Number(set.cutLength) || 0) * (Number(set.count) || 1)
    steel += weight
  }
  return {
    concrete: round3(concrete),
    steel: round3(steel),
    formwork: round3(formwork),
    byType
  }
}

// ---------------------------------------------------------------------------
// Bar bending schedule
// ---------------------------------------------------------------------------

export function barBendingSchedule(project) {
  const model = project.struct
  if (!model) return { rows: [], totals: { count: 0, weight: 0 } }
  const rows = model.rebarSets.map(set => {
    const unitWeight = round3((set.dia ** 2) / 162)
    return {
      mark: set.barMark,
      member: set.member,
      kind: set.kind,
      dia: set.dia,
      shape: set.shapeCode,
      cutLength: round3(set.cutLength),
      count: set.count,
      unitWeight,
      totalWeight: round3(unitWeight * set.cutLength * set.count),
      remarks: set.note
    }
  })
  const totals = {
    count: rows.reduce((sum, row) => sum + row.count, 0),
    weight: round3(rows.reduce((sum, row) => sum + row.totalWeight, 0))
  }
  return { rows, totals, formula: 'unit weight = d^2 / 162 kg/m (d in mm)' }
}

export function bbsCsv(project) {
  const bbs = barBendingSchedule(project)
  const headers = ['mark', 'member', 'kind', 'dia', 'shape', 'cutLength', 'count', 'unitWeight', 'totalWeight', 'remarks']
  const rows = [headers, ...bbs.rows.map(row => headers.map(header => row[header]))]
  rows.push([], ['TOTAL', '', '', '', '', '', bbs.totals.count, '', bbs.totals.weight, bbs.formula])
  return csv(rows)
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export function structSummary(project) {
  const model = project.struct
  if (!model) return null
  const quantities = structQuantityTakeoff(project)
  const counts = statusCounts(model.checks)
  return {
    disclaimer: STRUCT_DISCLAIMER,
    elements: {
      grids: model.grids.length, columns: model.columns.length, beams: model.beams.length,
      slabs: model.slabs.length, footings: model.footings.length, lintels: model.lintels.length,
      walls: model.walls.length, retainingWalls: model.retainingWalls.length, dpc: model.dpc.length,
      rebarSets: model.rebarSets.length
    },
    checks: counts,
    advisories: model.advisories,
    quantities,
    loads: {
      dead: model.loadCases.find(item => item.id === 'dead')?.value ?? 0,
      live: model.loadCases.find(item => item.id === 'live')?.value ?? 0,
      seismic: model.loadCases.find(item => item.id === 'seismic')?.value ?? 0,
      wind: model.loadCases.find(item => item.id === 'wind')?.value ?? 0
    }
  }
}

// ---------------------------------------------------------------------------
// DXF (real R12 ASCII drawing)
// ---------------------------------------------------------------------------

const pair = (code, value) => `${code}\n${value}\n`
const line = (layer, a, b) => pair(0, 'LINE') + pair(8, layer) + pair(10, a.x) + pair(20, a.z) + pair(11, b.x) + pair(21, b.z)
const circle = (layer, centre, radius) => pair(0, 'CIRCLE') + pair(8, layer) + pair(10, centre.x) + pair(20, centre.z) + pair(40, radius)
const text = (layer, point, height, value) => pair(0, 'TEXT') + pair(8, layer) + pair(10, point.x) + pair(20, point.z) + pair(40, height) + pair(1, value)
const lwpolyline = (layer, points) => {
  let out = pair(0, 'POLYLINE') + pair(8, layer) + pair(66, 1) + pair(70, 1) + pair(10, 0) + pair(20, 0) + pair(30, 0)
  for (const point of points) out += pair(0, 'VERTEX') + pair(8, layer) + pair(10, point.x) + pair(20, point.z)
  out += pair(0, 'SEQEND') + pair(8, layer)
  return out
}

export function structToDxf(project) {
  const model = project.struct
  if (!model) throw new RangeError('This project has no structural model.')
  let out = pair(0, 'SECTION') + pair(2, 'HEADER') +
    pair(9, '$ACADVER') + pair(1, 'AC1009') +
    pair(9, '$INSUNITS') + pair(70, 6) +
    pair(0, 'ENDSEC')
  out += pair(0, 'SECTION') + pair(2, 'TABLES') + pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, STRUCT_LAYERS.length)
  for (const layer of STRUCT_LAYERS) out += pair(0, 'LAYER') + pair(2, layer.id) + pair(70, 0) + pair(62, 7) + pair(6, 'CONTINUOUS')
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC')
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES')
  // Grid
  for (const grid of model.grids) {
    const a = grid.direction === 'z' ? { x: grid.offset, z: grid.start } : { x: grid.start, z: grid.offset }
    const b = grid.direction === 'z' ? { x: grid.offset, z: grid.end } : { x: grid.end, z: grid.offset }
    out += line('S-GRID', a, b)
    if (grid.bubbleStart) {
      out += circle('S-GRID', a, 0.35)
      out += text('S-GRID', { x: a.x - 0.12, z: a.z + 0.1 }, 0.25, grid.label)
    }
    if (grid.bubbleEnd) {
      out += circle('S-GRID', b, 0.35)
      out += text('S-GRID', { x: b.x - 0.12, z: b.z + 0.1 }, 0.25, grid.label)
    }
    // Dimension chain between adjacent grids.
  }
  const xLines = model.grids.filter(grid => grid.axis === 'x').sort((a, b) => a.offset - b.offset)
  const zLines = model.grids.filter(grid => grid.axis === 'z').sort((a, b) => a.offset - b.offset)
  for (let index = 0; index < xLines.length - 1; index += 1) {
    const span = round3(xLines[index + 1].offset - xLines[index].offset)
    out += text('S-DIMS', { x: xLines[index].offset + span / 2, z: -1.0 }, 0.18, `${span} m`)
  }
  for (let index = 0; index < zLines.length - 1; index += 1) {
    const span = round3(zLines[index + 1].offset - zLines[index].offset)
    out += text('S-DIMS', { x: -1.0, z: zLines[index].offset + span / 2 }, 0.18, `${span} m`)
  }
  // Columns
  for (const column of model.columns) {
    const halfW = column.width / 2
    const halfD = column.depth / 2
    const corners = [
      { x: column.x - halfW, z: column.z - halfD }, { x: column.x + halfW, z: column.z - halfD },
      { x: column.x + halfW, z: column.z + halfD }, { x: column.x - halfW, z: column.z + halfD }
    ]
    out += lwpolyline('S-COL', corners)
    out += text('S-COL', { x: column.x + halfW + 0.05, z: column.z - 0.1 }, 0.16, column.mark)
  }
  // Beams (centre lines, deduplicated by id)
  for (const beam of model.beams) {
    out += line('S-BEAM', beam.points[0], beam.points[1])
  }
  // Slab boundary
  for (const slab of model.slabs) {
    out += lwpolyline('S-SLAB', slab.boundary)
    for (const hole of slab.holes) out += lwpolyline('S-SLAB', hole)
    out += text('S-SLAB', slab.boundary[0], 0.18, `${slab.mark} ${Math.round(slab.thickness * 1000)} mm`)
  }
  // Footings
  for (const footing of model.footings) {
    const column = model.columns.find(item => item.id === footing.columnId)
    if (!column) continue
    const halfL = footing.length / 2
    const halfW = footing.width / 2
    out += lwpolyline('S-FOOT', [
      { x: column.x - halfL, z: column.z - halfW }, { x: column.x + halfL, z: column.z - halfW },
      { x: column.x + halfL, z: column.z + halfW }, { x: column.x - halfL, z: column.z + halfW }
    ])
    out += text('S-FOOT', { x: column.x + halfL + 0.05, z: column.z + 0.1 }, 0.15, `${footing.mark} ${Math.round(footing.length * 1000)}x${Math.round(footing.width * 1000)}`)
  }
  // Lintels
  for (const lintel of model.lintels) {
    const half = lintel.totalLength / 2
    const dx = Math.cos(lintel.rotation) * half
    const dz = Math.sin(lintel.rotation) * half
    out += line('S-BEAM', { x: lintel.x - dx, z: lintel.z - dz }, { x: lintel.x + dx, z: lintel.z + dz })
    out += text('S-ANNO', { x: lintel.x, z: lintel.z - 0.2 }, 0.12, lintel.mark)
  }
  // Shear walls
  for (const wall of model.walls) {
    const dx = wall.end.x - wall.start.x
    const dz = wall.end.z - wall.start.z
    const length = Math.hypot(dx, dz) || 1
    const nx = (-dz / length) * wall.thickness / 2
    const nz = (dx / length) * wall.thickness / 2
    out += lwpolyline('S-WALL', [
      { x: wall.start.x + nx, z: wall.start.z + nz }, { x: wall.end.x + nx, z: wall.end.z + nz },
      { x: wall.end.x - nx, z: wall.end.z - nz }, { x: wall.start.x - nx, z: wall.start.z - nz }
    ])
    out += text('S-WALL', { x: wall.start.x, z: wall.start.z - 0.2 }, 0.15, wall.mark ?? 'SW')
  }
  // DPC
  for (const run of model.dpc) out += line('S-ANNO', run.start, run.end)
  // Title
  out += text('S-ANNO', { x: 0, z: -1.8 }, 0.3, 'PRELIMINARY STRUCTURAL PLAN - NOT FOR CONSTRUCTION')
  out += text('S-ANNO', { x: 0, z: -2.2 }, 0.2, 'Structural engineer review required. Grid, columns, beams, footings are schematic.')
  out += pair(0, 'ENDSEC') + pair(0, 'EOF')
  return out
}

// ---------------------------------------------------------------------------
// IFC / glTF hooks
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
  return String(value ?? '').replace(/'/g, "''")
}

export function structToIfcHook(project) {
  const model = project.struct
  if (!model) throw new RangeError('This project has no structural model.')
  const lines = []
  let id = 0
  const entity = (type, args) => {
    id += 1
    lines.push(`#${id}= ${type}(${args});`)
    return id
  }
  const projectId = entity('IFCPROJECT', `${stepText(globalId(project.id))},$,'${stepText(project.name)}',$,$,$,$,$,$`)
  const siteId = entity('IFCSITE', `${stepText(globalId(`${project.id}-site`))},$,'Site (datum assumed)',$,$,$,$,$,$,.ELEMENT.,$,$,$,$,$`)
  const buildingId = entity('IFCBUILDING', `${stepText(globalId(`${project.id}-building`))},$,'${stepText(project.name)}',$,$,$,$,$,$,.ELEMENT.,$,$,$`)
  const storeyIds = model.levels.map(level => entity('IFCBUILDINGSTOREY', `${stepText(globalId(level.id))},$,'${stepText(level.name)}',$,$,$,$,$,$,.ELEMENT.,${Number(level.elevation).toFixed(3)}`))
  const gridAxisIds = model.grids.map(grid => entity('IFCGRIDAXIS', `${stepText(globalId(grid.id))},'${stepText(grid.label)}',$,.U.,`))
  const gridId = gridAxisIds.length ? entity('IFCGRID', `${stepText(globalId('struct-grid'))},$,'Structural grid',$,(#${gridAxisIds.join(',#')}),$`) : null
  const columnIds = model.columns.map(column => entity('IFCCOLUMN', `${stepText(globalId(column.id))},$,'${stepText(column.mark)}',${stepText('Preliminary column - not for construction')},$,$,$,$,$,.COLUMN.`))
  const beamIds = model.beams.map(beam => entity('IFCBEAM', `${stepText(globalId(beam.id))},$,'${stepText(beam.mark)}',${stepText('Preliminary beam - not for construction')},$,$,$,$,$,.BEAM.`))
  const slabIds = model.slabs.map(slab => entity('IFCSLAB', `${stepText(globalId(slab.id))},$,'${stepText(slab.mark)}',${stepText('Preliminary slab')},$,$,$,$,$,.FLOOR.`))
  const wallIds = model.walls.map(wall => entity('IFCWALL', `${stepText(globalId(wall.id))},$,'${stepText(wall.mark ?? wall.id)}',${stepText('Preliminary shear wall - engineer to design')},$,$,$,$,$,.SOLIDWALL.`))
  const footingIds = model.footings.map(footing => entity('IFCFOOTING', `${stepText(globalId(footing.id))},$,'${stepText(footing.mark)}',${stepText('Preliminary footing - SBC dependent')},$,$,$,$,$,.PAD_FOOTING.`))
  const pileIds = model.pileCaps.flatMap(cap => Array.from({ length: cap.piles }, (_, index) => entity('IFCPILE', `${stepText(globalId(`${cap.id}-pile-${index + 1}`))},$,'Pile ${index + 1}',${stepText('Pile design not performed')},$,$,$,$,$,.BORED.`)))
  const dpcIds = model.dpc.map(run => entity('IFCCOVERING', `${stepText(globalId(run.id))},$,'${stepText(run.name)}',${stepText('DPC')},$,$,$,$,$,.CLADDING.`))
  const rebarIds = model.rebarSets.filter(set => set.ifcType === 'IfcReinforcingBar').map(set => entity('IFCREINFORCINGBAR', `${stepText(globalId(set.id))},$,'${stepText(set.barMark)}',${stepText('Schematic starter bar')},$,$,$,$,$,.MAIN.,${Number(set.cutLength).toFixed(3)},${Number(set.dia) / 1000}`))
  const meshIds = model.rebarSets.filter(set => set.ifcType === 'IfcReinforcingMesh').map(set => entity('IFCREINFORCINGMESH', `${stepText(globalId(set.id))},$,'${stepText(set.barMark)}',${stepText('Schematic starter mesh')},$,$,$,$,$,$,${Number(set.cutLength).toFixed(3)},$`))
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-site'))},$,$,$,#${projectId},(#${siteId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-building'))},$,$,$,#${siteId},(#${buildingId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-storeys'))},$,$,$,#${buildingId},(${storeyIds.map(value => `#${value}`).join(',')})`)
  const contained = [...columnIds, ...beamIds, ...slabIds, ...wallIds, ...footingIds, ...pileIds, ...dpcIds, ...rebarIds, ...meshIds]
  if (gridId) contained.push(gridId)
  if (contained.length) entity('IFCRELCONTAINEDINSPATIALSTRUCTURE', `${stepText(globalId('rel-contained'))},$,$,$,(${contained.map(value => `#${value}`).join(',')}),#${storeyIds[0] ?? buildingId}`)
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');",
    `FILE_NAME('${project.name.replace(/'/g, "''")}.ifc','${new Date().toISOString()}',('Rehan Ali Construction'),('Rehan Ali Construction'),'OpenCode 2.3 STRUCTURE hook','OpenCode','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    '/* Structural hook: IfcGrid/IfcGridAxis, IfcColumn, IfcBeam, IfcSlab, IfcWall, IfcFooting, IfcPile, IfcCovering, IfcReinforcingBar, IfcReinforcingMesh. Preliminary only - not a certified IFC file, not for construction. */',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;'
  ].join('\n')
}

export function structToGltfScene(project) {
  const model = project.struct
  if (!model) throw new RangeError('This project has no structural model.')
  const nodes = []
  const materials = model.materials.concrete.map(grade => ({ id: grade.id, name: grade.label, strength: grade.fck, roughness: 0.9, metalness: 0 }))
  const pushNode = (id, name, kind, translation, extras = {}) => nodes.push({
    id: `node-${id}`, name, kind, translation,
    mesh: { primitive: kind, material: extras.materialId ?? 'C25/30' },
    extras
  })
  for (const column of model.columns) {
    pushNode(column.id, column.mark, 'box', { x: column.x, y: column.height / 2, z: column.z }, {
      ifcType: column.ifcType, size: { x: column.width, y: column.height, z: column.depth },
      status: column.status, utilisation: column.utilisation
    })
  }
  for (const beam of model.beams) {
    pushNode(beam.id, beam.mark, 'box', { x: (beam.points[0].x + beam.points[1].x) / 2, y: beam.elevation - beam.depth / 2, z: (beam.points[0].z + beam.points[1].z) / 2 }, {
      ifcType: beam.ifcType, size: { x: beam.length, y: beam.depth, z: beam.width }, rotation: beam.rotation, status: beam.status
    })
  }
  for (const slab of model.slabs) {
    pushNode(slab.id, slab.mark, 'floor-plane', { x: slab.boundary[0].x, y: slab.topElevation, z: slab.boundary[0].z }, {
      ifcType: slab.ifcType, thickness: slab.thickness, boundary: slab.boundary, holes: slab.holes, status: slab.status
    })
  }
  for (const footing of model.footings) {
    const column = model.columns.find(item => item.id === footing.columnId)
    pushNode(footing.id, footing.mark, 'box', { x: column?.x ?? 0, y: footing.topElevation - footing.thickness / 2, z: column?.z ?? 0 }, {
      ifcType: footing.ifcType, size: { x: footing.length, y: footing.thickness, z: footing.width }, status: footing.status
    })
  }
  for (const wall of model.walls) {
    pushNode(wall.id, wall.mark ?? wall.id, 'box', { x: (wall.start.x + wall.end.x) / 2, y: wall.height / 2, z: (wall.start.z + wall.end.z) / 2 }, {
      ifcType: wall.ifcType, size: { x: wall.length, y: wall.height, z: wall.thickness }, rotation: Math.atan2(wall.end.z - wall.start.z, wall.end.x - wall.start.x)
    })
  }
  for (const lintel of model.lintels) {
    pushNode(lintel.id, lintel.mark, 'box', { x: lintel.x, y: lintel.topLevel - lintel.depth / 2, z: lintel.z }, {
      ifcType: lintel.ifcType, size: { x: lintel.totalLength, y: lintel.depth, z: lintel.width }, rotation: lintel.rotation, status: lintel.status
    })
  }
  return {
    asset: { version: '2.0', generator: 'Rehan Ali Construction 2.3 STRUCTURE hook', copyright: 'Preliminary only - structural engineer review required' },
    scene: 0,
    scenes: [{ name: 'Structure', nodes: nodes.map(node => node.id) }],
    nodes,
    materials,
    extensionsUsed: [],
    extras: {
      disclaimer: STRUCT_DISCLAIMER,
      counts: { columns: model.columns.length, beams: model.beams.length, slabs: model.slabs.length, footings: model.footings.length },
      seismicZone: SEISMIC_ZONES.find(zone => zone.id === model.settings.seismicZone)?.label ?? 'Unknown'
    }
  }
}

export function estimatedStructTriangles(model) {
  if (!model) return 0
  const boxes = model.columns.length + model.beams.length + model.footings.length + model.walls.length + model.lintels.length + model.pileCaps.length + model.dpc.length
  const plates = model.slabs.reduce((sum, slab) => sum + 2 + slab.holes.length * 4, 0)
  const rebar = model.settings?.rebarView ? model.rebarSets.length * 8 : 0
  return boxes * 12 + plates * 2 + rebar
}
