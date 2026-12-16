import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BAR_SIZES, CHECK_STATUSES, CONCRETE_GRADES, LOAD_COMBINATIONS, SEISMIC_ZONES, STRUCT_DISCLAIMER,
  STRUCT_LAYERS, addColumn, addLoadCombination, addPileCap, addRetainingWall, addShearWall,
  applyAutoGrid, applySimpleBrief, axisPositions, bbsCsv, beamDepthLimit, columnCapacityProxy,
  createDefaultProject, deriveStructure, gridLabel, migrateProjectDocument, rebarUnitWeight,
  removeColumn, removeDpcRun, removeLintel, removeShearWall, seismicParameters,
  setStructSettings, slabRule, structSchedules, structScheduleCsv, structSummary, structToDxf,
  structToGltfScene, structToIfcHook, structQuantityTakeoff, barBendingSchedule, updateBeam,
  updateFooting, updateGridLine, updateRetainingWall, windPressure
} from './design-model.mjs'

function fresh() {
  const project = createDefaultProject()
  return project
}

test('structure: the current schema derives every structural collection with IFC names', () => {
  const project = fresh()
  assert.equal(project.schemaVersion, 7)
  const struct = project.struct
  assert.ok(struct, 'the default project should carry a structural model')
  for (const key of ['grids', 'levels', 'columns', 'beams', 'slabs', 'walls', 'footings', 'lintels', 'dpc', 'rebarSets', 'loadCases', 'loadCombos', 'checks', 'advisories']) {
    assert.ok(Array.isArray(struct[key]), `${key} should be an array`)
  }
  assert.equal(struct.disclaimer, STRUCT_DISCLAIMER)
  assert.match(struct.disclaimer, /preliminary only/i)
  assert.ok(struct.grids.every(line => line.ifcType === 'IfcGridAxis'))
  assert.ok(struct.columns.every(column => column.ifcType === 'IfcColumn'))
  assert.ok(struct.beams.every(beam => beam.ifcType === 'IfcBeam'))
  assert.ok(struct.slabs.every(slab => slab.ifcType === 'IfcSlab'))
  assert.ok(struct.footings.every(footing => footing.ifcType === 'IfcFooting'))
  assert.ok(struct.lintels.every(lintel => lintel.ifcType === 'IfcBeam'))
  assert.ok(struct.dpc.every(run => run.ifcType === 'IfcCovering'))
  assert.ok(struct.walls.every(wall => wall.ifcType === 'IfcWall'))
  assert.ok(struct.rebarSets.every(set => set.ifcType === 'IfcReinforcingBar' || set.ifcType === 'IfcReinforcingMesh'))
  assert.equal(CHECK_STATUSES.length, 4)
  assert.equal(STRUCT_LAYERS[0].id, 'S-GRID')
  assert.ok(CONCRETE_GRADES.some(grade => grade.id === 'C25/30'))
  assert.ok(SEISMIC_ZONES.some(zone => zone.id === 'zone-2b'))
  assert.ok(LOAD_COMBINATIONS.some(combo => combo.id === 'u2'))
  assert.ok(struct.columns.length > 0)
  assert.ok(struct.beams.length > 0)
  assert.ok(struct.slabs.length >= project.building.floors.length + 1)
})

test('structure: auto grid follows the max-span rule and labels A,B,C / 1,2,3', () => {
  const positions = axisPositions(12, 4.5)
  assert.deepEqual(positions, [0, 4, 8, 12])
  assert.equal(gridLabel(0), 'A')
  assert.equal(gridLabel(25), 'Z')
  assert.equal(gridLabel(26), 'AA')
  let project = fresh()
  project = applyAutoGrid(project, 3)
  const xLines = project.struct.grids.filter(line => line.axis === 'x')
  assert.deepEqual(xLines.map(line => line.offset), [0, 3, 6, 9, 12])
  assert.deepEqual(xLines.map(line => line.label), ['A', 'B', 'C', 'D', 'E'])
  const zLines = project.struct.grids.filter(line => line.axis === 'z')
  assert.equal(zLines[0].label, '1')
  assert.ok(project.struct.grids.every(line => line.origin === 'derived'))
  const first = xLines[0]
  project = updateGridLine(project, first.id, { label: 'AA', bubbleEnd: false })
  const edited = project.struct.grids.find(line => line.id === first.id)
  assert.equal(edited.label, 'AA')
  assert.equal(edited.bubbleEnd, false)
})

test('structure: levels include foundation, plinth, storeys and roof', () => {
  const project = fresh()
  const ids = project.struct.levels.map(level => level.id)
  for (const id of ['level-footing-bottom', 'level-top-of-footing', 'level-grade', 'level-plinth', 'level-roof', 'level-parapet']) {
    assert.ok(ids.includes(id), `${id} should exist`)
  }
  assert.ok(project.struct.levels.some(level => level.kind === 'storey' && level.floorId))
  const bottom = project.struct.levels.find(level => level.id === 'level-footing-bottom')
  const top = project.struct.levels.find(level => level.id === 'level-top-of-footing')
  assert.ok(top.elevation > bottom.elevation)
})

test('structure: columns sit at grid intersections and marks are never reused', () => {
  let project = fresh()
  const xCount = project.struct.grids.filter(line => line.axis === 'x').length
  const zCount = project.struct.grids.filter(line => line.axis === 'z').length
  assert.equal(project.struct.columns.length, xCount * zCount)
  const marks = project.struct.columns.map(column => column.mark)
  assert.equal(new Set(marks).size, marks.length)
  const removed = project.struct.columns[0]
  project = removeColumn(project, removed.id)
  assert.ok(!project.struct.columns.some(column => column.id === removed.id))
  assert.ok(!project.struct.columns.some(column => column.mark === removed.mark), 'a deleted mark must not move to another column')
  project = addColumn(project, { x: 6, z: 8 })
  const drawn = project.struct.columns.find(column => column.origin === 'drawn')
  assert.ok(drawn)
  assert.ok(!marks.includes(drawn.mark))
})

test('structure: column capacity proxy shows its formula and utilisation', () => {
  const capacity = columnCapacityProxy({ width: 0.3, depth: 0.3, fck: 25, fy: 420 })
  assert.ok(capacity.phiPn > 500)
  assert.match(capacity.formula, /phiPn/)
  const project = fresh()
  const column = project.struct.columns[0]
  assert.ok(column.utilisation != null)
  assert.ok(['PASS', 'WARN', 'FAIL'].includes(column.status))
  assert.ok(column.axialUltimate >= column.axialService)
})

test('structure: beam depth uses span/12 and flags long spans', () => {
  let project = fresh()
  const beam = project.struct.beams[0]
  assert.ok(beam.depth >= 0.3)
  assert.ok(beam.depthLimit === beamDepthLimit(beam.type))
  assert.ok(beam.spanDepthRatio > 0)
  const long = project.struct.beams.find(item => item.length > 0.3)
  project = updateBeam(project, long.id, { depth: 0.2, width: 0.23 })
  const updated = project.struct.beams.find(item => item.id === long.id)
  assert.equal(updated.depth, 0.2)
  assert.equal(updated.status, 'FAIL')
})

test('structure: slabs classify by aspect ratio and apply the thumb rule', () => {
  const project = fresh()
  const slab = project.struct.slabs.find(item => item.kind !== 'ground')
  assert.ok(['one-way', 'two-way', 'flat-slab', 'beam-and-slab'].includes(slab.type))
  assert.ok(slab.thickness >= slabRule(slab.type).min)
  assert.ok(slab.governingSpan > 0)
  assert.ok(slab.holes.length >= 0)
})

test('structure: footing size follows P/SBC and stays "not checked" without SBC', () => {
  let project = fresh()
  assert.equal(project.struct.settings.sbc, null)
  assert.ok(project.struct.footings.every(footing => footing.status === 'NOT CHECKED'))
  assert.ok(project.struct.advisories.some(advisory => advisory.id === 'adv-sbc'))
  project = setStructSettings(project, { sbc: 100 })
  const footing = project.struct.footings[0]
  assert.equal(footing.sbc, 100)
  assert.ok(footing.requiredArea != null)
  assert.ok(footing.providedArea >= footing.requiredArea)
  assert.ok(footing.bearingPressure <= 100 + 0.001)
  assert.equal(footing.status, 'PASS')
  assert.ok(!project.struct.advisories.some(advisory => advisory.id === 'adv-sbc'))
  const column = project.struct.columns.find(item => item.id === footing.columnId)
  const requirement = column.axialService / 100
  assert.ok(Math.abs(footing.requiredArea - Math.round(requirement * 1000) / 1000) < 0.01)
  project = updateFooting(project, footing.id, { length: 2, width: 2 })
  assert.equal(project.struct.footings.find(item => item.id === footing.id).length, 2)
})

test('structure: lintels cover every arch opening and removal raises a blocking check', () => {
  let project = fresh()
  const openings = project.arch.openings.length
  assert.equal(project.struct.lintels.length, openings)
  assert.ok(project.struct.lintels.every(lintel => lintel.bearing >= 0.15))
  const removed = project.struct.lintels[0]
  project = removeLintel(project, removed.id)
  assert.equal(project.struct.lintels.length, openings - 1)
  assert.ok(project.struct.checks.some(item => item.code === 'LINTEL_MISSING' && item.status === 'FAIL' && item.elementId === removed.hostOpeningId))
})

test('structure: DPC is a continuous ring and warns when a run is removed', () => {
  let project = fresh()
  assert.equal(project.struct.dpc.length, 4)
  const totalLength = project.struct.dpc.reduce((sum, run) => sum + run.length, 0)
  const perimeter = 2 * (project.building.width + project.building.depth)
  assert.ok(Math.abs(totalLength - perimeter) < 0.01)
  project = removeDpcRun(project, project.struct.dpc[0].id)
  assert.ok(project.struct.checks.some(item => item.code === 'DPC_DISCONTINUOUS'))
})

test('structure: load take-down, base shear and load combinations are transparent', () => {
  let project = fresh()
  const columns = project.struct.columns
  assert.ok(columns.every(column => column.tributaryArea > 0))
  assert.ok(columns.every(column => column.deadLoad > 0 && column.liveLoad > 0))
  assert.ok(columns.every(column => column.combinations.length === LOAD_COMBINATIONS.length))
  const totalDead = project.struct.loadCases.find(item => item.id === 'dead').value
  assert.ok(totalDead > columns.reduce((sum, column) => sum + column.deadLoad, 0) - 1)
  assert.equal(seismicParameters(project.struct.settings).available, false)
  project = setStructSettings(project, { seismicZone: 'zone-2b' })
  const parameters = seismicParameters(project.struct.settings)
  assert.equal(parameters.available, true)
  assert.equal(parameters.Z, 0.2)
  assert.ok(parameters.Cs > 0)
  const baseShear = project.struct.loadCases.find(item => item.id === 'seismic').value
  assert.ok(baseShear > 0)
  assert.ok(Math.abs(baseShear - parameters.Cs * totalDead) < 1)
  assert.equal(windPressure(project.struct.settings).available, false)
  project = setStructSettings(project, { windSpeed: 40 })
  assert.ok(windPressure(project.struct.settings).q > 0)
  project = addLoadCombination(project, { name: '1.0D + 1.0L + 0.3E', factors: { D: 1, L: 1, E: 0.3 } })
  assert.ok(project.struct.loadCombos.some(combo => combo.custom))
})

test('structure: load-bearing construction raises a blocking advisory when unsuitable', () => {
  let project = fresh()
  project = applySimpleBrief(project, { constructionType: 'load-bearing' })
  assert.equal(project.struct.settings.constructionType, 'load-bearing')
  assert.equal(project.struct.settings.columnPlacement, 'corners')
  const advisory = project.struct.advisories.find(item => item.id === 'adv-loadbearing-thickness')
  assert.ok(advisory, '180 mm load-bearing walls should be blocked')
  assert.equal(advisory.severity, 'error')
  assert.match(advisory.message, /230 mm/)
})

test('structure: shear walls and pile caps are checkable', () => {
  let project = fresh()
  const floor = project.building.floors[0]
  project = addShearWall(project, { start: { x: 0, z: project.building.depth / 2 }, end: { x: 4, z: project.building.depth / 2 }, floorId: floor.id })
  const wall = project.struct.walls[0]
  assert.ok(wall)
  assert.equal(wall.ifcType, 'IfcWall')
  assert.ok(wall.mark)
  project = addPileCap(project, project.struct.columns[0].id, { piles: 4, pileCapacity: 300 })
  const cap = project.struct.pileCaps[0]
  assert.equal(cap.piles, 4)
  assert.ok(['PASS', 'FAIL'].includes(cap.status))
  assert.equal(cap.pileIfcType, 'IfcPile')
  project = removeShearWall(project, wall.id)
  assert.equal(project.struct.walls.length, 0)
})

test('structure: retaining wall check requires soil inputs and reports factors', () => {
  let project = fresh()
  project = addRetainingWall(project, { start: { x: 0, z: 0 }, end: { x: 6, z: 0 } })
  const wall = project.struct.retainingWalls[0]
  assert.equal(wall.check.status, 'NOT CHECKED')
  project = updateRetainingWall(project, wall.id, { phi: 30, sbc: 150 })
  const checked = project.struct.retainingWalls[0]
  assert.ok(['PASS', 'WARN', 'FAIL'].includes(checked.check.status))
  assert.ok(checked.check.fosOverturning > 0)
  assert.ok(checked.check.fosSliding > 0)
  assert.ok(checked.check.qMax > 0)
  assert.match(checked.check.formula, /Rankine/)
  assert.ok(checked.notes.join(' ').match(/preliminary/i))
})

test('structure: schedules, quantities, BBS and hooks are model-driven', () => {
  const project = fresh()
  const schedules = structSchedules(project)
  for (const key of ['columns', 'beams', 'slabs', 'footings', 'lintels', 'walls', 'retaining']) assert.ok(Array.isArray(schedules[key]))
  const quantities = structQuantityTakeoff(project)
  assert.ok(quantities.concrete > 0)
  assert.ok(quantities.formwork > 0)
  assert.ok(quantities.steel > 0)
  const bbs = barBendingSchedule(project)
  assert.ok(bbs.rows.length > 0)
  assert.ok(bbs.totals.weight > 0)
  assert.match(bbs.formula, /d\^2 \/ 162/)
  assert.equal(rebarUnitWeight(16), 1.58)
  assert.ok(BAR_SIZES.some(bar => bar.id === '#5'))
  const csv = structScheduleCsv(project, 'columns')
  assert.match(csv.split('\n')[0], /mark,shape,size/)
  assert.match(bbsCsv(project), /TOTAL/)
  const dxf = structToDxf(project)
  assert.ok(dxf.startsWith('0\nSECTION'))
  assert.match(dxf, /S-GRID/)
  assert.match(dxf, /S-FOOT/)
  assert.match(dxf, /NOT FOR CONSTRUCTION/)
  const ifc = structToIfcHook(project)
  for (const name of ['IFCGRID', 'IFCCOLUMN', 'IFCBEAM', 'IFCSLAB', 'IFCFOOTING', 'IFCREINFORCINGBAR', 'IFCBUILDINGSTOREY']) {
    assert.ok(ifc.includes(name), `IFC hook should contain ${name}`)
  }
  const scene = structToGltfScene(project)
  assert.equal(scene.asset.version, '2.0')
  assert.ok(scene.nodes.length >= project.struct.columns.length + project.struct.beams.length)
  const summary = structSummary(project)
  assert.equal(summary.disclaimer, STRUCT_DISCLAIMER)
  assert.ok(summary.checks.pass > 0)
})

test('structure: schema v4 documents migrate to the current schema with a generated structural model', () => {
  const current = fresh()
  const legacy = structuredClone(current)
  legacy.schemaVersion = 4
  delete legacy.struct
  const migrated = migrateProjectDocument(legacy)
  assert.equal(migrated.ok, true, migrated.report?.join(' | '))
  assert.equal(migrated.fromVersion, 4)
  assert.equal(migrated.migrated, true)
  assert.equal(migrated.project.schemaVersion, 7)
  assert.ok(migrated.project.struct)
  assert.equal(migrated.project.struct.columns.length, current.struct.columns.length)
  assert.match(migrated.report[0], /upgraded to version 7/)
  const roundTrip = migrateProjectDocument(structuredClone(current))
  assert.equal(roundTrip.ok, true)
  assert.equal(roundTrip.migrated, false)
  assert.equal(roundTrip.fromVersion, 7)
})

test('structure: derivation is deterministic for stable IDs and marks', () => {
  const project = fresh()
  const again = deriveStructure(structuredClone(project))
  assert.deepEqual(again.columns.map(item => item.id), project.struct.columns.map(item => item.id))
  assert.deepEqual(again.columns.map(item => item.mark), project.struct.columns.map(item => item.mark))
  assert.deepEqual(again.beams.map(item => item.mark), project.struct.beams.map(item => item.mark))
  assert.deepEqual(again.grids.map(item => item.id), project.struct.grids.map(item => item.id))
})
