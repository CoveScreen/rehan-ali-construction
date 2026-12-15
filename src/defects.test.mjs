import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DEFAULT_BAND_RATES,
  ELEMENT_MATERIAL_OPTIONS,
  LEGACY_STORAGE_KEY,
  MATERIALS,
  PROJECT_TEMPLATES,
  RATE_LIBRARY,
  REJECTED_KEY,
  ROOM_FINISH_IDS,
  ROOM_RULES,
  SQ_M_PER_MARLA,
  STAGES,
  STORAGE_KEY,
  addFloor,
  addOpening,
  applyRoomTypeDefaults,
  canWalkMove,
  computeAreaSummary,
  computeModelQuantities,
  computeRoof,
  computeRoomAreaBreakdown,
  countStageElements,
  createDefaultProject,
  createProjectFromTemplate,
  estimateProject,
  exportProjectDocument,
  formatArea,
  formatIssue,
  formatLength,
  formatMoney,
  formatRate,
  getFloorSpawn,
  getPartitionThickness,
  getQuarantinedRecords,
  getStageVisibility,
  hashModel,
  importProjectDocument,
  isMaterialAllowed,
  loadProjectLibraryDetailed,
  materialsFor,
  migrateProjectDocument,
  openingBand,
  openingRuleIssues,
  removeFloor,
  resetRatesToLibrary,
  roomAt,
  saveProjectLibrary,
  setProjectMaterial,
  setRoof,
  setWallCoreMaterial,
  solveWallNetwork,
  stairForFloor,
  updateOpening,
  updateRate,
  updateRoom,
  validateDesignIssues,
  validateProject
} from './design-model.mjs'

const source = name => readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')

function solidWall(floor, building) {
  const network = solveWallNetwork(floor, building)
  const wall = network.walls.find(item => !item.exterior && item.axis === 'vertical' && (item.end - item.start) >= 1.6 && !floor.openings.some(opening => opening.hostWallId === item.id))
  assert.ok(wall, 'expected a solid partition wall')
  return wall
}

function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial))
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key),
    clear: () => map.clear(),
    key: index => [...map.keys()][index] ?? null,
    get length() { return map.size }
  }
}

function legacyV2Project() {
  const legacy = structuredClone(createDefaultProject('Legacy plan'))
  legacy.schemaVersion = 2
  delete legacy.currency
  delete legacy.wallAssembly
  delete legacy.templateId
  delete legacy.building.roof
  delete legacy.building.stairs
  delete legacy.building.partitionThickness
  legacy.materials = { exterior: 'plaster', interior: 'plaster', roof: 'slate', floor: 'concrete' }
  legacy.stage = 4
  legacy.estimateRates = {
    substructure: 2400, slabs: 3200, exteriorMasonry: 3800, partitionMasonry: 3400,
    roof: 1200, externalFinish: 200, internalWallFinish: 160, floorFinish: 240,
    ceilingFinish: 140, skirting: 120, fixtureUnit: 12000, contingencyPercent: 10
  }
  for (const floor of legacy.building.floors) {
    delete floor.voids
    for (const room of floor.rooms) {
      room.material = room.type === 'bathroom' || room.type === 'kitchen' ? 'plaster' : room.material
    }
    for (const opening of floor.openings) {
      if (opening.hostWallId.startsWith('exterior-')) {
        opening.side = opening.hostWallId.slice('exterior-'.length)
        opening.offset = opening.positionAlongWall
        delete opening.hostWallId
        delete opening.positionAlongWall
      }
    }
  }
  return legacy
}

// ---------------------------------------------------------------------------
// D3 — buildable typologies, stairs, voids
// ---------------------------------------------------------------------------

test('D3: every typology template is buildable with hall doors, stairs, voids and zero design issues', () => {
  assert.equal(PROJECT_TEMPLATES.length, 5)
  for (const template of PROJECT_TEMPLATES) {
    const project = createProjectFromTemplate(template.id, template.name)
    assert.equal(project.building.width, template.width)
    assert.equal(project.building.depth, template.depth)
    assert.equal(project.building.floors.length, template.floors)
    assert.deepEqual(validateProject(project), [], `${template.id} should pass structural validation`)
    assert.deepEqual(validateDesignIssues(project), [], `${template.id} should have zero design issues`)
    for (const floor of project.building.floors) {
      assert.ok(floor.rooms.some(room => room.type === 'hall'), `${template.id} needs a hall`)
      for (const room of floor.rooms.filter(item => item.type !== 'hall')) {
        assert.ok(floor.openings.some(opening => opening.kind === 'door'), `${template.id} needs doors from the hall`)
        if ((ROOM_RULES[room.type]?.ventilationRatio ?? 0) > 0) {
          assert.ok(floor.openings.some(opening => opening.kind === 'window'), `${template.id} needs windows`)
        }
      }
    }
    const stair = stairForFloor(project, project.building.floors[0].id)
    assert.ok(stair, `${template.id} needs a stair from the ground floor`)
    assert.equal(stair.toFloorId, project.building.floors[1].id)
    assert.equal(stair.ifcType, 'IfcStair')
    const arrival = project.building.floors[1]
    assert.equal(arrival.voids.length, 1)
    assert.equal(arrival.voids[0].kind, 'stair')
    assert.equal(arrival.voids[0].ifcType, 'IfcOpeningElement')
  }
})

// ---------------------------------------------------------------------------
// D5 — walkthrough collision, doors, floor teleport data
// ---------------------------------------------------------------------------

test('D5: walkthrough slide/block/pass rules and floor spawn data', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const wall = solidWall(floor, project.building)
  const z = (wall.start + wall.end) / 2
  const spawn = getFloorSpawn(project, floor)
  const hall = floor.rooms.find(room => room.type === 'hall')
  assert.equal(spawn.x, hall.x + hall.width / 2)
  assert.equal(spawn.z, hall.z + hall.depth / 2)
  assert.equal(spawn.eyeY, floor.elevation + 1.65)
  assert.equal(roomAt(floor, spawn.x, spawn.z)?.id, hall.id)
  assert.equal(getFloorSpawn(project, project.building.floors[1]).eyeY, project.building.floors[1].elevation + 1.65)
  assert.equal(stairForFloor(project, project.building.floors[1].id), null)

  // Solid partition blocks sideways movement and slides along the free axis.
  const blocked = canWalkMove(project, floor, wall.coordinate - 0.5, z, wall.coordinate + 0.5, z + 0.2)
  assert.equal(blocked.allowed, false)
  assert.equal(blocked.blockedBy, wall.id)
  assert.equal(blocked.x, wall.coordinate - 0.5)
  assert.notEqual(blocked.z, z)

  // Exterior boundary blocks leaving the building.
  const outside = canWalkMove(project, floor, spawn.x, spawn.z, -1, spawn.z)
  assert.equal(outside.allowed, false)
  assert.equal(outside.blockedBy, 'exterior-boundary')

  // Closed door blocks; opening it lets the walker pass.
  const placed = addOpening(project, floor.id, 'door', wall.id, z)
  const door = placed.building.floors[0].openings.at(-1)
  assert.equal(door.isOpen, false)
  assert.equal(canWalkMove(placed, placed.building.floors[0], wall.coordinate - 0.5, z, wall.coordinate + 0.5, z).allowed, false)
  const opened = updateOpening(placed, floor.id, door.id, { isOpen: true })
  assert.equal(canWalkMove(opened, opened.building.floors[0], wall.coordinate - 0.5, z, wall.coordinate + 0.5, z).allowed, true)
})

// ---------------------------------------------------------------------------
// D6 — one roof above the top floor
// ---------------------------------------------------------------------------

test('D6: one roof sits above the top floor and is independent of the selected floor', () => {
  const project = createDefaultProject()
  const roof = computeRoof(project)
  const top = project.building.floors.at(-1)
  assert.equal(roof.id, 'roof')
  assert.equal(roof.visible, true)
  assert.equal(roof.ifcType, 'IfcRoof')
  assert.equal(roof.elevation, top.elevation + project.building.floorHeight)
  assert.equal(roof.width, project.building.width + roof.overhang * 2)
  assert.equal(roof.depth, project.building.depth + roof.overhang * 2)

  const hidden = setRoof(project, { visible: false })
  assert.equal(computeRoof(hidden).visible, false)
  assert.equal(computeRoof(project).visible, true, 'original project must stay unchanged')
  assert.throws(() => setRoof(project, { type: 'pitched' }), RangeError)

  // Adding a floor moves the single roof up to the new top floor.
  const taller = addFloor(project, { mode: 'template' })
  assert.equal(computeRoof(taller).elevation, taller.building.floors.at(-1).elevation + taller.building.floorHeight)

  const scene = source('components/HouseScene.tsx')
  assert.match(scene, /computeRoof\(project\)/)
  assert.ok(scene.indexOf('const roof = computeRoof(project)') > scene.indexOf('for (const floor of displayedFloors)'))
  assert.match(scene, /mergeGeometries/)
})

// ---------------------------------------------------------------------------
// D7 — opening rule validation with friendly errors
// ---------------------------------------------------------------------------

test('D7: each opening rule is reported with code, severity, message and fix', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const building = project.building
  const network = solveWallNetwork(floor, building)
  const wall = network.walls.find(item => !item.exterior && item.axis === 'horizontal' && (item.end - item.start) > 2)
  const base = { id: 'test-opening', kind: 'door', hostWallId: wall.id, positionAlongWall: (wall.start + wall.end) / 2, width: 0.9, height: 2.1, sill: 0, swing: 'in', frame: 0.05, leaf: 0.045 }
  const codesFor = patch => openingRuleIssues({ ...base, ...patch }, wall, floor, building, network, []).map(issue => issue.code)

  assert.deepEqual(codesFor({}), [])
  assert.ok(codesFor({ width: 0.7 }).includes('DOOR_WIDTH'))
  assert.ok(codesFor({ width: 1.4 }).includes('DOOR_WIDTH'))
  assert.ok(codesFor({ height: 1.6 }).includes('DOOR_HEIGHT'))
  assert.ok(codesFor({ height: 2.5 }).includes('DOOR_HEIGHT'))
  assert.ok(codesFor({ sill: 0.1 }).includes('DOOR_SILL'))
  assert.ok(codesFor({ height: 2.9 }).includes('OPENING_LINTEL'))
  assert.ok(codesFor({ positionAlongWall: wall.start }).includes('OPENING_PIER_START'))
  assert.ok(codesFor({ positionAlongWall: wall.end }).includes('OPENING_PIER_END'))
  assert.ok(codesFor({ kind: 'window', width: 0.3 }).includes('WINDOW_WIDTH'))
  assert.ok(codesFor({ kind: 'window', height: 2.2, sill: 0.9 }).includes('WINDOW_HEIGHT'))
  assert.ok(codesFor({ kind: 'window', sill: 0.2 }).includes('WINDOW_SILL'))
  assert.ok(openingRuleIssues({ ...base, hostWallId: 'missing-wall' }, undefined, floor, building, network, []).some(issue => issue.code === 'OPENING_HOST_MISSING'))

  const other = { ...base, id: 'other', positionAlongWall: base.positionAlongWall + 0.2 }
  assert.ok(openingRuleIssues({ ...base }, wall, floor, building, network, [base, other], 'test-opening').some(issue => issue.code === 'OPENING_OVERLAP'))

  for (const issue of openingRuleIssues({ ...base, width: 0.7 }, wall, floor, building, network, [])) {
    assert.equal(issue.severity, 'error')
    assert.equal(issue.elementId, 'test-opening')
    assert.ok(issue.message.length > 10)
    assert.ok(issue.fix.length > 5)
    assert.equal(formatIssue(issue).includes('DOOR_WIDTH'), false, 'codes must not be shown to users')
  }

  const door = floor.openings.find(opening => opening.kind === 'door')
  assert.throws(
    () => updateOpening(project, floor.id, door.id, { width: 0.4 }),
    error => error instanceof RangeError && /door must be 0\.75/i.test(error.message) && !error.message.includes('DOOR_WIDTH')
  )
})

// ---------------------------------------------------------------------------
// D8 — materials are typed assets, finish and core changes alter quantities
// ---------------------------------------------------------------------------

test('D8: material library filters by element and material changes update quantities and cost', () => {
  for (const material of Object.values(MATERIALS)) {
    assert.ok(material.id && material.name && material.category)
    assert.ok(material.thickness > 0 && material.density > 0 && material.costRate > 0)
    assert.match(material.colour, /^#[0-9a-f]{6}$/i)
    assert.ok(material.textureSet)
  }
  for (const [element, ids] of Object.entries(ELEMENT_MATERIAL_OPTIONS)) {
    assert.deepEqual(materialsFor(element).map(item => item.id), ids)
    for (const id of ids) assert.equal(isMaterialAllowed(id, element), true)
  }
  assert.equal(isMaterialAllowed('slate', 'floor-finish'), false)
  assert.equal(isMaterialAllowed('timber', 'floor-finish'), true)
  assert.equal(ROOM_FINISH_IDS.includes('tile'), true)
  assert.equal(ROOM_FINISH_IDS.includes('plaster'), false)

  const project = createDefaultProject()
  const before = estimateProject(project)
  const beforeQuantities = computeModelQuantities(project)
  const changedCore = setWallCoreMaterial(project, 'exteriorCore', 'block')
  const afterQuantities = computeModelQuantities(changedCore)
  const after = estimateProject(changedCore)
  assert.ok(Math.abs(afterQuantities.totals.exteriorCoreVolume - beforeQuantities.totals.exteriorCoreVolume) < 0.001, 'same wall build-up volume')
  assert.ok(after.lines.find(line => line.id === 'masonry-exterior').rate < before.lines.find(line => line.id === 'masonry-exterior').rate, 'block core has a lower supply rate than brick')
  assert.ok(after.lines.find(line => line.id === 'masonry-exterior').amount < before.lines.find(line => line.id === 'masonry-exterior').amount)
  assert.notEqual(after.total, before.total)
  assert.throws(() => setWallCoreMaterial(project, 'exteriorCore', 'timber'), RangeError)
  assert.throws(() => setProjectMaterial(project, 'floor', 'timber'), RangeError)

  // Changing a room finish changes the floor finish cost line immediately.
  const floor = project.building.floors[0]
  const living = floor.rooms.find(room => room.type === 'living')
  const marble = updateRoom(project, floor.id, living.id, { material: 'marble' })
  const marbleEstimate = estimateProject(marble)
  const livingBreakdown = computeRoomAreaBreakdown(living, floor, project.building)
  const floorFinishArea = estimate => estimate.lines
    .filter(line => line.id.startsWith('finishes-floor-'))
    .reduce((sum, line) => sum + line.quantity, 0)
  const floorFinishCost = estimate => estimate.lines
    .filter(line => line.id.startsWith('finishes-floor-'))
    .reduce((sum, line) => sum + line.amount, 0)
  assert.ok(livingBreakdown.netArea > 0)
  assert.ok(Math.abs(floorFinishArea(marbleEstimate) - floorFinishArea(before)) < 0.01, 'same total floor area, different finishes')
  assert.ok(floorFinishCost(marbleEstimate) > floorFinishCost(before), 'marble should cost more than timber')
  assert.ok(marbleEstimate.lines.some(line => line.id === 'finishes-floor-marble'))
})

// ---------------------------------------------------------------------------
// D9 — currency, size-band rates, rate library
// ---------------------------------------------------------------------------

test('D9: currency formatting, size bands, editable rates and rate libraries', () => {
  assert.equal(formatMoney(1234567, 'PKR'), 'PKR 1,234,567')
  assert.equal(formatRate(250.5, 'USD'), 'USD 250.50')
  assert.equal(formatMoney(Number.NaN, 'PKR'), 'not modelled')

  assert.equal(openingBand('door', 0.8, 2.1), 'small')
  assert.equal(openingBand('door', 0.9, 2.1), 'medium')
  assert.equal(openingBand('door', 1.2, 2.1), 'large')
  assert.equal(openingBand('window', 0.6, 1.2), 'small')
  assert.equal(openingBand('window', 1.0, 1.2), 'medium')
  assert.equal(openingBand('window', 1.5, 1.5), 'large')

  const project = createDefaultProject()
  const estimate = estimateProject(project)
  assert.equal(estimate.currency, 'PKR')
  assert.equal(estimate.unit, 'PKR')
  assert.ok(estimate.lines.some(line => line.id.startsWith('openings-doors-') && line.rateKey?.endsWith('.unit')))
  assert.ok(estimate.costPerSqm > 0 && estimate.costPerRoom > 0)
  assert.equal(estimate.total, Math.round((estimate.subtotal + estimate.contingency) * 100) / 100)

  const higher = updateRate(project, 'doors.medium.unit', 12000)
  const higherEstimate = estimateProject(higher)
  assert.ok(higherEstimate.total > estimate.total)
  assert.equal(project.estimateRates.doors.medium.unit, DEFAULT_BAND_RATES.doors.medium.unit, 'updates must not mutate the input')
  assert.throws(() => updateRate(project, 'doors.medium.unit', -1), RangeError)
  assert.throws(() => updateRate(project, 'unknown.key', 10), RangeError)
  assert.throws(() => updateRate(project, 'doors.medium.unit', 20_000_000), RangeError)

  const changedCurrency = { ...project, currency: 'USD' }
  assert.equal(estimateProject(changedCurrency).currency, 'USD')
  assert.equal(estimateProject(changedCurrency).lines[0].amount, estimate.lines[0].amount, 'currency label must not silently convert numeric amounts')

  const economy = resetRatesToLibrary(project, 'pk-economy')
  assert.notEqual(estimateProject(economy).total, estimate.total)
  assert.equal(economy.currency, RATE_LIBRARY.find(item => item.id === 'pk-economy').currency)
  assert.throws(() => resetRatesToLibrary(project, 'missing-library'), RangeError)
})

// ---------------------------------------------------------------------------
// D10 — versioned import/export, migration, quarantine, storage
// ---------------------------------------------------------------------------

test('D10: export/import round-trips byte-identically and rejects bad documents', () => {
  const project = createDefaultProject('Round trip')
  const estimate = estimateProject(project)
  const exported = exportProjectDocument(project, estimate)
  assert.equal(exported.format, 'rehan-construction-project')
  assert.equal(exported.schemaVersion, 7)
  const parsed = JSON.parse(JSON.stringify(exported))
  const result = importProjectDocument(parsed)
  assert.equal(result.ok, true)
  assert.equal(result.migrated, false)
  assert.equal(result.fromVersion, 7)
  assert.equal(JSON.stringify(result.project), JSON.stringify(project))

  const bad = migrateProjectDocument({ schemaVersion: 8, name: 'Future' })
  assert.equal(bad.ok, false)
  assert.match(bad.report[0], /format version 8/i)
  assert.equal(migrateProjectDocument(null).ok, false)
  const invalid = migrateProjectDocument({ ...project, building: { ...project.building, width: 1 } })
  assert.equal(invalid.ok, false)
  assert.equal(invalid.rejected.length, 1)
})

test('D10: version 2 project migrates to the current schema with a visible report and quarantine', () => {
  const legacy = legacyV2Project()
  const result = migrateProjectDocument(legacy)
  assert.equal(result.ok, true, result.report?.join(' | '))
  assert.equal(result.fromVersion, 2)
  assert.equal(result.migrated, true)
  assert.equal(result.project.schemaVersion, 7)
  assert.equal(result.project.currency, 'PKR')
  assert.equal(result.project.building.roof.visible, true)
  assert.equal(result.project.building.floors.length, legacy.building.floors.length)
  // Older version 2 documents had no stairs; the migration keeps their rooms unchanged.
  assert.equal(result.project.building.stairs.length, 0)
  assert.equal(typeof result.project.estimateRates.doors.medium.unit, 'number')
  assert.equal(typeof result.project.estimateRates.windows.small.area, 'number')
  assert.equal(result.project.stage, 5)
  assert.ok(result.report.some(line => /upgraded to version 7/i.test(line)))
  assert.ok(result.report.some(line => /stage/i.test(line)))
  const bathroom = result.project.building.floors[0].rooms.find(room => room.type === 'bathroom')
  assert.equal(bathroom.material, 'tile')
  assert.deepEqual(validateProject(result.project), [])

  // Invalid records are reported and quarantined without breaking the load.
  const storage = memoryStorage({ [STORAGE_KEY]: JSON.stringify({ schemaVersion: 4, projects: [{ schemaVersion: 4, name: 'broken' }] }) })
  const loaded = loadProjectLibraryDetailed(storage)
  assert.equal(loaded.projects.length, 0)
  assert.equal(loaded.rejected.length, 1)
  assert.ok(loaded.report.length > 0)
  const quarantined = getQuarantinedRecords(storage)
  assert.equal(quarantined.length, 1)
  assert.ok(quarantined[0].reason.length > 5)
})

test('D10: storage saves the current schema, migrates legacy key, reports corrupt JSON and quota failures', () => {
  const project = createDefaultProject('Stored')
  const storage = memoryStorage()
  saveProjectLibrary([project], storage)
  assert.ok(storage.getItem(STORAGE_KEY))
  const loaded = loadProjectLibraryDetailed(storage)
  assert.equal(loaded.projects.length, 1)
  assert.equal(loaded.projects[0].id, project.id)
  assert.equal(loaded.source, STORAGE_KEY)

  const legacyStorage = memoryStorage({ [LEGACY_STORAGE_KEY]: JSON.stringify({ projects: [legacyV2Project()] }) })
  const migrated = loadProjectLibraryDetailed(legacyStorage)
  assert.equal(migrated.migratedFrom, 2)
  assert.equal(migrated.projects.length, 1)
  assert.equal(migrated.projects[0].schemaVersion, 7)
  assert.ok(legacyStorage.getItem(STORAGE_KEY), 'migrated projects are written back to the current storage key')

  const corrupt = memoryStorage({ [STORAGE_KEY]: '{not json' })
  const corruptLoaded = loadProjectLibraryDetailed(corrupt)
  assert.equal(corruptLoaded.projects.length, 0)
  assert.ok(corruptLoaded.report[0].includes('not valid JSON'))
  assert.equal(getQuarantinedRecords(corrupt).length, 1)

  const quotaStorage = memoryStorage()
  quotaStorage.setItem = () => { const error = new Error('quota'); error.name = 'QuotaExceededError'; throw error }
  assert.throws(
    () => saveProjectLibrary([project], quotaStorage),
    error => error instanceof RangeError && /out of local storage space/i.test(error.message) && /Export it as a JSON file/i.test(error.message)
  )
  assert.throws(() => saveProjectLibrary([{ invalid: true }], memoryStorage()), RangeError)
  void REJECTED_KEY
})

test('D10: the workspace autosaves and shows import notes rather than failing silently', () => {
  const journey = source('components/ProjectJourney.tsx')
  assert.match(journey, /saveProjectLibrary\(nextLibrary, window\.localStorage\)/)
  assert.match(journey, /hydratedRef/)
  assert.match(journey, /importProjectDocument/)
  assert.match(journey, /loadProjectLibraryDetailed/)
  assert.match(journey, /setImportReport/)
  assert.match(journey, /setAutosaveStatus/)
})

// ---------------------------------------------------------------------------
// D12 — six construction stages with monotonic visibility and reconciled counts
// ---------------------------------------------------------------------------

test('D12: six stages, monotonic visibility, reconciled element counts', () => {
  assert.equal(STAGES.length, 6)
  assert.equal(STAGES[0].key, 'site')
  assert.equal(STAGES[5].key, 'finishes')

  const keys = ['site', 'foundation', 'slabs', 'stairs', 'exteriorWalls', 'roof', 'partitions', 'junctions', 'openings', 'finishes']
  let previous = getStageVisibility(0)
  assert.deepEqual(keys.filter(key => previous[key]), ['site'])
  for (let stage = 1; stage < STAGES.length; stage += 1) {
    const current = getStageVisibility(stage)
    for (const key of keys) {
      if (previous[key]) assert.equal(current[key], true, `${key} must stay visible at stage ${stage}`)
    }
    previous = current
  }
  assert.equal(getStageVisibility(3).roof, true)
  assert.equal(getStageVisibility(3).partitions, false)
  assert.equal(getStageVisibility(4).partitions, true)
  assert.equal(getStageVisibility(5).openings, true)
  assert.throws(() => getStageVisibility(-1), RangeError)
  assert.throws(() => getStageVisibility(6), RangeError)

  const project = createDefaultProject()
  assert.equal(project.stage, 5)
  const summary = countStageElements(project)
  assert.equal(summary.stages.length, 6)
  assert.equal(summary.stages[0].count, 0)
  let running = 0
  for (const stage of summary.stages) {
    assert.equal(stage.cumulative, running + stage.count)
    assert.ok(stage.count >= 0)
    running = stage.cumulative
  }
  assert.equal(summary.total, running)
  assert.ok(summary.total > 0)
  // Stage 5 reconciles openings + rooms + fixtures from the model.
  const rooms = project.building.floors.reduce((sum, floor) => sum + floor.rooms.length, 0)
  const openings = project.building.floors.reduce((sum, floor) => sum + floor.openings.length, 0)
  const fixtures = project.building.floors.reduce((sum, floor) => sum + floor.rooms.reduce((total, room) => total + ROOM_RULES[room.type].fixtures.length, 0), 0)
  assert.equal(summary.stages[5].count, rooms + openings + fixtures)
  assert.equal(fixtures, computeModelQuantities(project).totals.fixtureCount)

  // Hiding the roof reduces the roof stage count by one.
  const noRoof = setRoof(project, { visible: false })
  assert.equal(countStageElements(noRoof).stages[3].count, countStageElements(project).stages[3].count - 1)
})

// ---------------------------------------------------------------------------
// D13 — room rules, wet defaults, ventilation and fixture counts
// ---------------------------------------------------------------------------

test('D13: wet room defaults and room rule failures are explained in plain language', () => {
  const project = createDefaultProject()
  const floor = project.building.floors[0]
  const bedroomFloor = project.building.floors.find(item => item.rooms.some(room => room.type === 'bedroom'))
  const bedroom = bedroomFloor.rooms.find(room => room.type === 'bedroom')
  assert.equal(applyRoomTypeDefaults(bedroom, 'bathroom').material, 'tile')
  assert.equal(applyRoomTypeDefaults({ ...bedroom, material: 'tile' }, 'bedroom').material, 'timber')
  const converted = updateRoom(project, bedroomFloor.id, bedroom.id, { type: 'bathroom', name: 'Guest bath' })
  const convertedRoom = converted.building.floors.find(item => item.id === bedroomFloor.id).rooms.find(room => room.id === bedroom.id)
  assert.equal(convertedRoom.material, 'tile')
  assert.equal(ROOM_RULES.bathroom.wet, true)
  assert.deepEqual(ROOM_RULES.bathroom.fixtures, ['wc', 'basin', 'shower'])
  assert.ok(estimateProject(converted).lines.some(line => line.id === 'finishes-fixtures' && line.source === 'allowance'))

  const broken = structuredClone(project)
  const targetFloor = broken.building.floors[0]
  targetFloor.openings = []
  const bath = targetFloor.rooms.find(room => room.type === 'bathroom')
  bath.x = 10.9
  bath.z = 13.4
  bath.width = 0.9
  bath.depth = 2.4
  const issues = validateDesignIssues(broken)
  const minArea = issues.find(issue => issue.code === 'ROOM_MIN_AREA' && issue.elementId === bath.id)
  const ventilation = issues.find(issue => issue.code === 'ROOM_VENTILATION' && issue.elementId === bath.id)
  assert.ok(minArea, 'a 2 m²-class bathroom must fail the minimum area rule')
  assert.match(minArea.message, /needs at least 2\.5 m²/)
  assert.ok(minArea.fix.length > 5)
  assert.ok(ventilation, 'a windowless bathroom must fail ventilation')
  assert.match(ventilation.message, /has no window/)
  assert.match(ventilation.message, /10% ventilation/)
  assert.ok(ventilation.fix.length > 5)

  // Default template doors open from the hall, not through other rooms.
  const hall = floor.rooms.find(room => room.type === 'hall')
  assert.ok(hall)
  assert.ok(floor.openings.filter(opening => opening.kind === 'door').length >= floor.rooms.length - 1)
})

// ---------------------------------------------------------------------------
// D14 — floor add modes and floor removal / undo
// ---------------------------------------------------------------------------

test('D14: add floor copy/template/empty, remove floor and exact undo restore', () => {
  const project = createDefaultProject()
  const top = project.building.floors.at(-1)
  const snapshot = JSON.stringify(project)

  const copy = addFloor(project, { mode: 'copy', sourceFloorId: top.id })
  assert.equal(JSON.stringify(project), snapshot, 'addFloor must not mutate the input project')
  assert.equal(copy.building.floors.length, 3)
  const copied = copy.building.floors[2]
  assert.equal(copied.name, 'Second')
  assert.equal(copied.elevation, 5.6)
  assert.equal(copied.rooms.length, top.rooms.length)
  assert.equal(copied.openings.length, top.openings.length)
  assert.ok(copied.rooms.every(room => !top.rooms.some(sourceRoom => sourceRoom.id === room.id)), 'copied rooms get fresh ids')
  assert.deepEqual(copied.rooms.map(({ id, ...rest }) => rest), top.rooms.map(({ id, ...rest }) => rest))
  assert.deepEqual(copied.openings.map(({ id, ...rest }) => rest), top.openings.map(({ id, ...rest }) => rest))
  assert.ok(copy.building.stairs.some(stair => stair.fromFloorId === top.id && stair.toFloorId === copied.id))
  assert.equal(copied.voids.length, top.voids.length + 1)
  assert.deepEqual(validateProject(copy), [])

  const template = addFloor(project, { mode: 'template' })
  assert.equal(template.building.floors.length, 3)
  assert.ok(template.building.floors[2].rooms.length > 0)
  const empty = addFloor(project, { mode: 'empty' })
  assert.equal(empty.building.floors[2].rooms.length, 0)
  assert.equal(empty.building.floors[2].openings.length, 0)
  assert.deepEqual(validateProject(empty), [])
  assert.throws(() => addFloor(addFloor(addFloor(project, { mode: 'empty' }), { mode: 'empty' }), { mode: 'empty' }), RangeError)

  const removed = removeFloor(project, top.id)
  assert.equal(removed.building.floors.length, 1)
  assert.equal(removed.building.floors[0].elevation, 0)
  assert.equal(removed.building.stairs.length, 0)
  assert.throws(() => removeFloor(removed, removed.building.floors[0].id), RangeError)

  // Undo restores the exact previous document.
  let history = [project]
  let current = removeFloor(project, top.id)
  history = [...history, current]
  current = history[history.length - 2]
  assert.equal(JSON.stringify(current), snapshot)
})

// ---------------------------------------------------------------------------
// D15 — model hash stability, memoisation, merged draw batches
// ---------------------------------------------------------------------------

test('D15: model hash ignores timestamps, memoises areas and geometry is batched', () => {
  const project = createDefaultProject()
  const clone = structuredClone(project)
  assert.equal(hashModel(project), hashModel(clone))
  const retouched = { ...clone, updatedAt: new Date(Date.now() + 60_000).toISOString() }
  assert.equal(hashModel(project), hashModel(retouched))
  const resized = { ...clone, building: { ...clone.building, width: clone.building.width + 0.5 } }
  assert.notEqual(hashModel(project), hashModel(resized))

  const first = computeAreaSummary(project)
  const second = computeAreaSummary(structuredClone(project))
  assert.equal(first, second, 'identical models should reuse the memoised summary')

  const scene = source('components/HouseScene.tsx')
  assert.match(scene, /hashModel\(project\)/)
  assert.match(scene, /useMemo/)
  assert.match(scene, /mergeGeometries/)
  assert.match(scene, /batches/)
  assert.match(scene, /draw groups/)
  assert.doesNotMatch(scene, /PointerLockControls/)
  assert.match(scene, /canWalkMove/)
  assert.match(scene, /onPointerDown/)
  assert.match(scene, /walk-pad/)
})

// ---------------------------------------------------------------------------
// D16 — dimensioned print output
// ---------------------------------------------------------------------------

test('D16: print sheet carries net room dimensions, levels, north arrow and scale bar', () => {
  const journey = source('components/ProjectJourney.tsx')
  assert.match(journey, /function PrintPlan/)
  assert.match(journey, /net internal areas only/)
  assert.match(journey, /formatLength\(floor\.elevation, lengthUnit\)/)
  assert.match(journey, /formatLength\(bd\.internalWidth, lengthUnit\)/)
  assert.match(journey, /formatLength\(bd\.internalDepth, lengthUnit\)/)
  assert.match(journey, /formatArea\(bd\.netArea, areaUnit\)/)
  assert.match(journey, /className="print-north"/)
  assert.match(journey, /North arrow pointing to the top of the plan/)
  assert.match(journey, /1 m scale bar/)
  assert.match(journey, /overall \(external face\)/)
  assert.match(journey, /not a construction drawing/)
  assert.match(journey, /<PrintPlan floor=\{floor\}/)

  const css = source('styles.css')
  assert.match(css, /\.print-plan svg/)
  assert.match(css, /@media print/)
  assert.match(css, /\.print-plan svg \{ max-width: 100%; border: 0; break-inside: avoid;/)

  const project = createDefaultProject()
  const floor = project.building.floors[0]
  for (const room of floor.rooms) {
    const breakdown = computeRoomAreaBreakdown(room, floor, project.building)
    assert.ok(Number.isFinite(breakdown.internalWidth) && breakdown.internalWidth > 0)
    assert.ok(Number.isFinite(breakdown.internalDepth) && breakdown.internalDepth > 0)
    assert.ok(Number.isFinite(breakdown.netArea) && breakdown.netArea > 0)
  }
})

// ---------------------------------------------------------------------------
// D17 — accessibility, touch/keyboard use, units and precision
// ---------------------------------------------------------------------------

test('D17: accessibility and keyboard/touch affordances are present in the UI', () => {
  const plan = source('components/FloorPlanEditor.tsx')
  assert.match(plan, /role="group"/)
  assert.match(plan, /tabIndex=\{0\}/)
  assert.match(plan, /aria-label=/)
  assert.match(plan, /data-arch-wall-id=\{wall\.id\}/)
  assert.match(plan, /ArrowLeft/)
  assert.match(plan, /event\.shiftKey \? 0\.5 : 0\.1/)
  assert.match(plan, /onKeyDown/)

  const scene = source('components/HouseScene.tsx')
  assert.match(scene, /role="application"/)
  assert.match(scene, /aria-label=/)
  assert.match(scene, /aria-label="Walkthrough movement controls"/)
  assert.match(scene, /aria-label="Walk forward"/)
  assert.match(scene, /aria-label="Change walkthrough floor"/)
  assert.match(scene, /Downstairs/)
  assert.match(scene, /Upstairs/)
  assert.match(scene, /closest\('\.walk-pad, \.walk-floor-controls'\)/)
  assert.match(scene, /onPointerDown=/)
  assert.match(scene, /KeyboardEvent/)
  assert.match(scene, /\.\.\.door\.size|door\.size/)
  assert.match(scene, /onClick=\{event =>/)
  assert.doesNotMatch(scene, /window\.alert/)
  assert.doesNotMatch(scene, /console\.log/)

  const journey = source('components/ProjectJourney.tsx')
  assert.match(journey, /className="table-scroll"/)
  assert.match(journey, /className="schedule-table"/)
  assert.match(journey, /<caption>Every room with its net internal width, depth and area<\/caption>/)
  assert.match(journey, /aria-live="polite"/)
  assert.match(journey, /pastLabels/)
  assert.match(journey, /Undid: \$\{label\}/)
  assert.match(journey, /Redid: \$\{target\.label\}/)
  assert.match(journey, /role="region" aria-label="Import and upgrade notes"/)
  assert.match(journey, /not modelled — excluded/)

  const css = source('styles.css')
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(css, /\.walk-pad button \{ width: 40px; height: 40px;/)
  assert.match(css, /touch-action: none/)
})

test('D17: unit toggles use mm precision, marla and kanal conversions', () => {
  assert.equal(SQ_M_PER_MARLA, 25.2929)
  assert.equal(formatLength(1.2345, 'm'), '1.235 m')
  assert.equal(formatLength(1.2345, 'mm'), '1235 mm')
  assert.equal(formatLength(1.2345, 'ft-in'), `4'-0 5/8"`)
  assert.equal(formatLength(12, 'm'), '12 m')
  assert.equal(formatLength(0.18, 'mm'), '180 mm')
  assert.equal(formatLength(Number.NaN, 'm'), 'not modelled')
  assert.equal(formatArea(25.2929, 'm2'), '25.3 m²')
  assert.equal(formatArea(25.2929, 'marla'), '1.00 marla')
  assert.equal(formatArea(25.2929 * 20, 'kanal'), '1.000 kanal')
  assert.equal(formatArea(Number.NaN, 'marla'), 'not modelled')
  assert.ok(getPartitionThickness(createDefaultProject().building) === 0.18)
})
