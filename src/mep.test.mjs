import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CIRCUIT_TYPES, MEP_DISCLAIMER, MEP_LAYERS, PLUMBING_FIXTURE_TYPES, VOLTAGE_PRESETS,
  addPileCap, addShaft, addShearWall, barBendingSchedule, createDefaultProject,
  cutShaftOpenings, deriveMep, lightingLux, mepQuantityTakeoff, mepScheduleCsv, mepSchedules,
  mepSummary, mepToDxf, mepToGltfScene, mepToIfcHook, migrateProjectDocument, rebarUnitWeight,
  removeElectricalDevice, removeLintel, setMepSettings, solarYield, suggestBreaker,
  tankCapacityLitres, toggleMepSystem, updateElectricalDevice
} from './design-model.mjs'

function fresh() {
  return createDefaultProject()
}

test('MEP: the current schema derives every MEP collection with IFC names', () => {
  const project = fresh()
  assert.equal(project.schemaVersion, 7)
  const mep = project.mep
  assert.ok(mep, 'the default project should carry an MEP model')
  assert.equal(mep.disclaimer, MEP_DISCLAIMER)
  assert.match(mep.disclaimer, /preliminary/i)
  assert.match(mep.disclaimer, /licensed MEP engineer/i)
  assert.equal(MEP_LAYERS.length, 8)
  assert.ok(VOLTAGE_PRESETS.some(preset => preset.id === 'pk-230-50'))
  assert.ok(CIRCUIT_TYPES.some(type => type.id === 'lighting'))
  for (const key of ['devices', 'circuits', 'panels', 'routes']) assert.ok(Array.isArray(mep.electrical[key]), `electrical.${key}`)
  for (const key of ['fixtures', 'pipes', 'valves', 'tanks', 'manholes', 'drains']) assert.ok(Array.isArray(mep.plumbing[key]), `plumbing.${key}`)
  assert.ok(Array.isArray(mep.hvac.equipment))
  assert.ok(Array.isArray(mep.gas.appliances))
  assert.ok(Array.isArray(mep.fire.devices))
  assert.ok(Array.isArray(mep.solar.pvArrays))
  assert.ok(Array.isArray(mep.shafts))
  assert.ok(Array.isArray(mep.clashes))
  assert.ok(Array.isArray(mep.checks))
  assert.ok(mep.electrical.devices.every(device => typeof device.ifcType === 'string'))
  assert.ok(mep.electrical.devices.some(device => device.ifcType === 'IfcLightFixture'))
  assert.ok(mep.electrical.devices.some(device => device.ifcType === 'IfcOutlet'))
  assert.ok(mep.electrical.devices.some(device => device.ifcType === 'IfcSwitchingDevice'))
  assert.ok(mep.plumbing.fixtures.every(fixture => fixture.ifcType === 'IfcSanitaryTerminal'))
  assert.ok(mep.plumbing.pipes.every(pipe => pipe.ifcType === 'IfcPipeSegment'))
  assert.ok(mep.plumbing.tanks.every(tank => tank.ifcType === 'IfcTank'))
  assert.ok(mep.shafts.every(shaft => shaft.ifcType === 'IfcSpace'))
})

test('MEP: electrical points follow room templates, circuits and breaker suggestions', () => {
  const project = fresh()
  const mep = project.mep
  assert.ok(mep.electrical.devices.length >= 30)
  assert.ok(mep.electrical.circuits.length >= 2)
  assert.ok(mep.electrical.panels.length >= 1)
  assert.ok(mep.electrical.routes.length >= 2)
  for (const circuit of mep.electrical.circuits) {
    assert.ok(circuit.breaker > 0)
    assert.ok(circuit.wire > 0)
    assert.ok(circuit.connectedLoad >= circuit.diversifiedLoad)
    assert.match(circuit.formula, /I = P \/ V/)
  }
  const suggestion = suggestBreaker(2300, 230)
  assert.equal(suggestion.current, 10)
  assert.equal(suggestion.breaker, 16)
  assert.equal(suggestion.wire, 2.5)
  assert.match(suggestion.formula, /1.25/)
  const device = mep.electrical.devices.find(item => item.type === 'socket')
  const next = updateElectricalDevice(project, device.id, { watts: 500 })
  assert.equal(next.mep.electrical.devices.find(item => item.id === device.id).watts, 500)
  const removed = removeElectricalDevice(next, device.id)
  assert.ok(!removed.mep.electrical.devices.some(item => item.id === device.id))
})

test('MEP: lighting estimate uses the lux formula and marks rooms', () => {
  const lux = lightingLux({ lumens: 2000, count: 2, area: 20 })
  assert.equal(lux, 96)
  const project = fresh()
  const mep = project.mep
  assert.ok(mep.electrical.devices.every(device => device.watts >= 0))
})

test('MEP: plumbing fixtures, tank estimate and drainage slope rules', () => {
  const project = fresh()
  const mep = project.mep
  assert.ok(mep.plumbing.fixtures.length >= 5)
  assert.ok(mep.plumbing.fixtures.every(fixture => fixture.fixtureUnits > 0))
  assert.ok(mep.plumbing.fixtures.every(fixture => PLUMBING_FIXTURE_TYPES.some(type => type.id === fixture.type)))
  assert.equal(tankCapacityLitres({ persons: 6, storageDays: 2 }), 1620)
  assert.ok(mep.plumbing.tanks.some(tank => tank.type === 'overhead' && tank.capacityL > 0))
  assert.ok(mep.plumbing.tanks.some(tank => tank.type === 'underground'))
  const drains = mep.plumbing.pipes.filter(pipe => (pipe.system === 'soil' || pipe.system === 'waste') && pipe.slopePercent != null)
  assert.ok(drains.length > 0)
  assert.ok(drains.every(pipe => pipe.slopePercent > 0))
  assert.ok(mep.plumbing.pipes.some(pipe => pipe.system === 'vent'))
  assert.ok(mep.plumbing.manholes.length >= 2)
  assert.ok(mep.plumbing.drains.length >= 1)
  assert.ok(mep.plumbing.valves.length >= 2)
  assert.equal(rebarUnitWeight(16), 1.58)
})

test('MEP: HVAC capacity rule, sleeves and gas appliances', () => {
  const project = fresh()
  const mep = project.mep
  const indoor = mep.hvac.equipment.filter(unit => unit.type === 'split-indoor')
  assert.ok(indoor.length >= 1)
  assert.ok(indoor.every(unit => unit.capacityBtu >= 1000 && unit.tons >= 0.75))
  assert.ok(mep.hvac.equipment.some(unit => unit.type === 'split-outdoor'))
  assert.ok(mep.hvac.sleeves.length === indoor.length)
  assert.ok(mep.gas.appliances.length >= 1)
  assert.ok(mep.gas.appliances.every(appliance => appliance.loadMj > 0))
  assert.ok(mep.gas.cylinder, 'LPG cylinder should exist for the default gas type')
  assert.ok(!mep.gas.cylinder.insideBuilding, 'the cylinder should be outside the footprint')
  assert.ok(mep.gas.valves.length >= 2)
})

test('MEP: fire detection and solar yield are model-derived', () => {
  const project = fresh()
  const mep = project.mep
  assert.ok(mep.fire.devices.some(device => device.type === 'panel'))
  assert.ok(mep.fire.devices.some(device => device.type === 'smoke'))
  assert.ok(mep.fire.devices.some(device => device.type === 'heat'))
  assert.ok(mep.fire.extinguishers.length >= 1)
  const array = mep.solar.pvArrays[0]
  assert.ok(array.panels >= 1)
  assert.ok(array.kwp > 0)
  assert.equal(array.yieldKwhDay, solarYield({ kwp: array.kwp, peakSunHours: array.peakSunHours, derate: 0.8 }))
  assert.match(array.formula, /kWh\/day/)
  assert.ok(mep.solar.inverters.length === 1)
  assert.ok(mep.solar.waterHeaters.length === 1)
})

test('MEP: shafts are coordinated, clash with a column when moved, and can cut slab openings', () => {
  let project = fresh()
  assert.ok(project.mep.shafts.length >= 2)
  const column = project.struct.columns[0]
  const before = project.mep.clashes.length
  project = addShaft(project, { type: 'combined', x: column.x, z: column.z })
  assert.ok(project.mep.clashes.length > before)
  const shaft = project.mep.shafts.find(item => item.type === 'combined' && Math.abs(item.x - column.x) < 0.01)
  assert.ok(shaft)
  assert.ok(project.mep.clashes.some(clash => clash.severity === 'error' && clash.aId === shaft.id))
  const voidsBefore = project.building.floors.reduce((sum, floor) => sum + floor.voids.length, 0)
  project = cutShaftOpenings(project)
  const voidsAfter = project.building.floors.reduce((sum, floor) => sum + floor.voids.length, 0)
  assert.ok(voidsAfter > voidsBefore)
  assert.ok(project.building.floors.every(floor => floor.voids.some(item => item.kind === 'shaft')))
  assert.throws(() => cutShaftOpenings(project), /already has a slab opening/)
})

test('MEP: system toggles exclude a system and record it', () => {
  let project = fresh()
  project = toggleMepSystem(project, 'electrical', false)
  assert.equal(project.mep.settings.systems.electrical, false)
  assert.ok(project.mep.checks.some(item => item.code === 'SYSTEM_OFF' && /Electrical/.test(item.title)))
  project = toggleMepSystem(project, 'electrical', true)
  assert.equal(project.mep.settings.systems.electrical, true)
})

test('MEP: settings validate values', () => {
  const project = fresh()
  assert.throws(() => setMepSettings(project, { persons: 0 }), /between 1 and 50/)
  assert.throws(() => setMepSettings(project, { storageDays: 30 }), /between 0.5 and 7/)
  const next = setMepSettings(project, { persons: 8, storageDays: 1 })
  assert.equal(next.mep.settings.persons, 8)
  assert.ok(next.mep.plumbing.tanks[0].capacityL >= 8 * 135)
})

test('MEP: schedules, quantities and export hooks are model-driven', () => {
  const project = fresh()
  const schedules = mepSchedules(project)
  for (const key of ['electricalDevices', 'circuits', 'panels', 'plumbingFixtures', 'pipes', 'manholes', 'hvac', 'gas', 'solar', 'fire', 'shafts']) {
    assert.ok(Array.isArray(schedules[key]), key)
  }
  const quantities = mepQuantityTakeoff(project)
  assert.ok(quantities.pointTotal > 0)
  assert.ok(quantities.cableTotal > 0)
  assert.ok(quantities.pipeTotal > 0)
  assert.ok(quantities.tankLitres > 0)
  assert.ok(quantities.solarKwp > 0)
  const csv = mepScheduleCsv(project, 'circuits')
  assert.match(csv.split('\n')[0], /name,type,breaker/)
  assert.match(mepScheduleCsv(project, 'pipes'), /system,diameter/)
  const dxf = mepToDxf(project)
  assert.ok(dxf.startsWith('0\nSECTION'))
  assert.match(dxf, /M-ELEC/)
  assert.match(dxf, /M-PLMB-W/)
  assert.match(dxf, /NOT FOR CONSTRUCTION/)
  const ifc = mepToIfcHook(project)
  for (const name of ['IFCLIGHTFIXTURE', 'IFCOUTLET', 'IFCSANITARYTERMINAL', 'IFCPIPESEGMENT', 'IFCTANK', 'IFCSOLARDEVICE', 'IFCBUILDINGSTOREY']) {
    assert.ok(ifc.toUpperCase().includes(name), `IFC hook should contain ${name}`)
  }
  const scene = mepToGltfScene(project)
  assert.equal(scene.asset.version, '2.0')
  assert.ok(Array.isArray(scene.nodes) && scene.nodes.length > 0)
  assert.ok(scene.materials.some(material => material.id === 'pipe-cold'))
  const summary = mepSummary(project)
  assert.ok(summary.counts.electricalDevices > 0)
  assert.ok(summary.checks.ok >= 0)
})

test('MEP: schema v5 documents migrate to the current schema with an MEP model', () => {
  const current = fresh()
  const legacy = structuredClone(current)
  legacy.schemaVersion = 5
  delete legacy.mep
  const migrated = migrateProjectDocument(legacy)
  assert.equal(migrated.ok, true, migrated.report?.join(' | '))
  assert.equal(migrated.fromVersion, 5)
  assert.equal(migrated.migrated, true)
  assert.equal(migrated.project.schemaVersion, 7)
  assert.ok(migrated.project.mep)
  assert.equal(migrated.project.mep.electrical.devices.length, current.mep.electrical.devices.length)
  assert.match(migrated.report[0], /upgraded to version 7/)
  const roundTrip = migrateProjectDocument(structuredClone(current))
  assert.equal(roundTrip.ok, true)
  assert.equal(roundTrip.migrated, false)
  assert.equal(roundTrip.fromVersion, 7)
})

test('MEP: derivation is deterministic for stable IDs and marks', () => {
  const project = fresh()
  const again = deriveMep(structuredClone(project))
  assert.deepEqual(again.electrical.devices.map(item => item.id), project.mep.electrical.devices.map(item => item.id))
  assert.deepEqual(again.electrical.devices.map(item => item.mark), project.mep.electrical.devices.map(item => item.mark))
  assert.deepEqual(again.plumbing.pipes.map(item => item.id), project.mep.plumbing.pipes.map(item => item.id))
  assert.deepEqual(again.shafts.map(item => item.id), project.mep.shafts.map(item => item.id))
})

test('MEP: arch edits re-derive the MEP model', () => {
  let project = fresh()
  const devicesBefore = project.mep.electrical.devices.length
  const lintelsBefore = project.struct.lintels.length
  project = removeLintel(project, project.struct.lintels[0].id)
  assert.equal(project.struct.lintels.length, lintelsBefore - 1)
  assert.ok(project.mep)
  assert.equal(project.mep.electrical.devices.length, devicesBefore)
  const floor = project.building.floors[0]
  project = addShearWall(project, { start: { x: 0, z: 1 }, end: { x: 3, z: 1 }, floorId: floor.id })
  assert.ok(project.mep)
  const pileCap = addPileCap(project, project.struct.columns[0].id, { piles: 4, pileCapacity: 300 })
  assert.ok(pileCap.struct.pileCaps.length >= 1)
})
