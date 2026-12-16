// Immutable MEP edits. Every operation clones the project, records the edit
// and re-derives the MEP model. Derived elements keep stable ids and marks.

import { makeId } from './design-geometry.mjs'
import {
  CLIMATE_PRESETS, ELECTRICAL_DEVICE_TYPES, MEP_DISCLAIMER,
  VOLTAGE_PRESETS, defaultMepSettings, deriveMep
} from './design-mep.mjs'
import { refreshDerivedProject } from './design-derive.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

const EDIT_FIELDS = [
  'deviceEdits', 'removedDevices', 'drawnDevices', 'circuitEdits', 'panelEdits',
  'fixtureEdits', 'removedFixtures', 'drawnFixtures', 'pipeEdits', 'removedPipes',
  'tankEdits', 'manholeEdits', 'removedManholes', 'hvacEdits', 'removedHvac',
  'drawnDucts', 'gasEdits', 'removedGas', 'fireEdits', 'removedFire', 'solarEdits',
  'shaftEdits', 'removedShafts', 'drawnShafts'
]

function fail(message) {
  throw new RangeError(message)
}

function finish(project) {
  const next = project
  next.updatedAt = new Date().toISOString()
  return refreshDerivedProject(next)
}

function ensureMep(next) {
  if (!next.mep) next.mep = deriveMep(next)
  return next.mep
}

function pushUnique(list, id) {
  return [...new Set([...(list ?? []), id])]
}

function setEdit(next, mapField, id, changes) {
  next.mep[mapField] = { ...(next.mep[mapField] ?? {}), [id]: { ...(next.mep[mapField]?.[id] ?? {}), ...changes } }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export function setMepSettings(project, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const settings = defaultMepSettings(mep)
  const merged = { ...settings, ...changes }
  if (changes.systems) merged.systems = { ...settings.systems, ...changes.systems }
  if (merged.voltagePreset) {
    const preset = VOLTAGE_PRESETS.find(item => item.id === merged.voltagePreset)
    if (!preset) fail('Choose a voltage preset from the list.')
    merged.voltage = preset.voltage
    merged.frequency = preset.frequency
  }
  if (changes.persons !== undefined) {
    const persons = Number(changes.persons)
    if (!Number.isInteger(persons) || persons < 1 || persons > 50) fail('Occupants must be a whole number between 1 and 50.')
    merged.persons = persons
  }
  if (changes.storageDays !== undefined) {
    const days = Number(changes.storageDays)
    if (!Number.isFinite(days) || days < 0.5 || days > 7) fail('Water storage must be between 0.5 and 7 days.')
    merged.storageDays = round3(days)
  }
  if (changes.solarFraction !== undefined) {
    const fraction = Number(changes.solarFraction)
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) fail('Solar fraction must be between 0 and 1.')
    merged.solarFraction = round3(fraction)
  }
  if (changes.tankCapacityL !== undefined) {
    const litres = Number(changes.tankCapacityL)
    if (!Number.isFinite(litres) || litres < 100 || litres > 100000) fail('Tank capacity must be between 100 and 100000 litres.')
    merged.tankCapacityL = Math.round(litres)
  }
  if (changes.climate && !CLIMATE_PRESETS.some(item => item.id === changes.climate)) fail('Choose a climate preset from the list.')
  mep.settings = merged
  return finish(next)
}

export function toggleMepSystem(project, system, enabled) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const settings = defaultMepSettings(mep)
  if (!(system in settings.systems)) fail(`Unknown MEP system "${system}".`)
  mep.settings = { ...settings, systems: { ...settings.systems, [system]: Boolean(enabled) } }
  return finish(next)
}

// ---------------------------------------------------------------------------
// Electrical
// ---------------------------------------------------------------------------

export function addElectricalDevice(project, type, options = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const spec = ELECTRICAL_DEVICE_TYPES.find(item => item.id === type)
  if (!spec) fail('Choose a valid electrical device type.')
  const x = Number(options.x ?? 0.5)
  const z = Number(options.z ?? 0.5)
  const elevation = Number(options.elevation ?? spec.height)
  const device = {
    id: makeId('device'), type, label: spec.label, roomId: options.roomId ?? null,
    floorId: options.floorId ?? next.building.floors[0].id,
    x: round3(x), z: round3(z), elevation: round3(elevation), mountingHeight: round3(elevation),
    watts: Number(options.watts ?? spec.watts), voltage: Number(options.voltage ?? 230),
    phase: 'L1', circuitId: options.circuitId ?? null, ipRating: options.ipRating ?? null,
    origin: 'drawn', ifcType: spec.ifcType, symbol: spec.symbol
  }
  mep.drawnDevices = [...(mep.drawnDevices ?? []), device]
  return finish(next)
}

export function updateElectricalDevice(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const device = mep.electrical.devices.find(item => item.id === id)
  if (!device) fail('That electrical device no longer exists. Select another one.')
  if (changes.watts !== undefined) {
    const watts = Number(changes.watts)
    if (!Number.isFinite(watts) || watts < 0 || watts > 20000) fail('Device load must be between 0 and 20000 W.')
    changes.watts = round3(watts)
  }
  if (changes.mountingHeight !== undefined) {
    const height = Number(changes.mountingHeight)
    if (!Number.isFinite(height) || height < 0.1 || height > 6) fail('Mounting height must be between 100 mm and 6 m.')
    changes.mountingHeight = round3(height)
    changes.elevation = round3(height)
  }
  if (device.origin === 'drawn') Object.assign(mep.drawnDevices.find(item => item.id === id), changes)
  else setEdit(next, 'deviceEdits', id, changes)
  return finish(next)
}

export function removeElectricalDevice(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.electrical.devices.some(item => item.id === id) && !mep.electrical.panels.some(item => item.id === id)) fail('That electrical device no longer exists.')
  mep.removedDevices = pushUnique(mep.removedDevices, id)
  return finish(next)
}

export function updateCircuit(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const circuit = mep.electrical.circuits.find(item => item.id === id)
  if (!circuit) fail('That circuit no longer exists.')
  if (changes.breaker !== undefined) {
    const breaker = Number(changes.breaker)
    if (!Number.isFinite(breaker) || breaker <= 0 || breaker > 400) fail('Breaker rating must be between 1 and 400 A.')
    changes.breaker = breaker
  }
  if (changes.wire !== undefined) {
    const wire = Number(changes.wire)
    if (!Number.isFinite(wire) || wire < 1 || wire > 300) fail('Wire size must be between 1 and 300 mm2.')
    changes.wire = wire
  }
  setEdit(next, 'circuitEdits', id, changes)
  return finish(next)
}

export function updatePanel(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.electrical.panels.some(item => item.id === id)) fail('That distribution board no longer exists.')
  if (changes.mainBreaker !== undefined) {
    const breaker = Number(changes.mainBreaker)
    if (!Number.isFinite(breaker) || breaker <= 0 || breaker > 400) fail('Main breaker must be between 1 and 400 A.')
    changes.mainBreaker = breaker
  }
  setEdit(next, 'panelEdits', id, changes)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Plumbing
// ---------------------------------------------------------------------------

export function updatePlumbingFixture(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const fixture = mep.plumbing.fixtures.find(item => item.id === id)
  if (!fixture) fail('That plumbing fixture no longer exists.')
  if (changes.fixtureUnits !== undefined) {
    const units = Number(changes.fixtureUnits)
    if (!Number.isFinite(units) || units < 0 || units > 100) fail('Fixture units must be between 0 and 100.')
    changes.fixtureUnits = round3(units)
  }
  if (changes.supplySize !== undefined) {
    const size = Number(changes.supplySize)
    if (![15, 20, 25, 32, 40, 50].includes(size)) fail('Choose a supply size of 15, 20, 25, 32, 40 or 50 mm.')
    changes.supplySize = size
  }
  setEdit(next, 'fixtureEdits', id, changes)
  return finish(next)
}

export function removePlumbingFixture(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.plumbing.fixtures.some(item => item.id === id)) fail('That plumbing fixture no longer exists.')
  mep.removedFixtures = pushUnique(mep.removedFixtures, id)
  return finish(next)
}

export function updatePipe(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const pipe = mep.plumbing.pipes.find(item => item.id === id)
  if (!pipe) fail('That pipe no longer exists.')
  if (changes.diameter !== undefined) {
    const diameter = Number(changes.diameter)
    if (![15, 20, 25, 32, 40, 50, 75, 100, 110, 150].includes(diameter)) fail('Choose a standard pipe diameter.')
    changes.diameter = diameter
  }
  if (changes.slopePercent !== undefined) {
    const slope = Number(changes.slopePercent)
    if (!Number.isFinite(slope) || slope < 0 || slope > 20) fail('Drain slope must be between 0 and 20 percent.')
    changes.slopePercent = round3(slope)
  }
  setEdit(next, 'pipeEdits', id, changes)
  return finish(next)
}

export function removePipe(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.plumbing.pipes.some(item => item.id === id)) fail('That pipe no longer exists.')
  mep.removedPipes = pushUnique(mep.removedPipes, id)
  return finish(next)
}

export function updateTank(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const tank = mep.plumbing.tanks.find(item => item.id === id)
  if (!tank) fail('That tank no longer exists.')
  if (changes.capacityL !== undefined) {
    const litres = Number(changes.capacityL)
    if (!Number.isFinite(litres) || litres < 100 || litres > 100000) fail('Tank capacity must be between 100 and 100000 litres.')
    changes.capacityL = Math.round(litres)
  }
  setEdit(next, 'tankEdits', id, changes)
  return finish(next)
}

export function updateManhole(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.plumbing.manholes.some(item => item.id === id)) fail('That manhole no longer exists.')
  for (const key of ['invertIn', 'invertOut', 'depth']) {
    if (changes[key] === undefined) continue
    const value = Number(changes[key])
    if (!Number.isFinite(value)) fail('Invert levels must be numbers.')
    changes[key] = round3(value)
  }
  setEdit(next, 'manholeEdits', id, changes)
  return finish(next)
}

export function removeManhole(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.plumbing.manholes.some(item => item.id === id)) fail('That manhole no longer exists.')
  mep.removedManholes = pushUnique(mep.removedManholes, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// HVAC and gas
// ---------------------------------------------------------------------------

export function updateHvacUnit(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const unit = mep.hvac.equipment.find(item => item.id === id)
  if (!unit) fail('That HVAC unit no longer exists.')
  if (changes.capacityBtu !== undefined) {
    const btu = Number(changes.capacityBtu)
    if (!Number.isFinite(btu) || btu < 1000 || btu > 200000) fail('Cooling capacity must be between 1000 and 200000 BTU/h.')
    changes.capacityBtu = Math.round(btu)
    changes.tons = Math.round((btu / 12000) * 4) / 4
  }
  setEdit(next, 'hvacEdits', id, changes)
  return finish(next)
}

export function removeHvacUnit(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.hvac.equipment.some(item => item.id === id)) fail('That HVAC unit no longer exists.')
  mep.removedHvac = pushUnique(mep.removedHvac, id)
  return finish(next)
}

export function addDuct(project, options = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const start = options.start ?? { x: 0.5, y: 2.6, z: 0.5 }
  const end = options.end ?? { x: 4, y: 2.6, z: 0.5 }
  const width = Number(options.width ?? 0.4)
  const height = Number(options.height ?? 0.25)
  if (width < 0.1 || height < 0.1) fail('Duct width and height must be at least 100 mm.')
  const duct = {
    id: makeId('duct'), type: options.type ?? 'supply', shape: 'rectangular',
    width: round3(width), height: round3(height), diameter: null,
    cfm: Number(options.cfm ?? 200), material: 'GI', insulation: 'data',
    points: [{ x: round3(start.x), y: round3(start.y), z: round3(start.z) }, { x: round3(end.x), y: round3(end.y), z: round3(end.z) }],
    ifcType: 'IfcDuctSegment', origin: 'drawn'
  }
  mep.drawnDucts = [...(mep.drawnDucts ?? []), duct]
  return finish(next)
}

export function removeDuct(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.hvac.ducts.some(item => item.id === id)) fail('That duct no longer exists.')
  mep.removedHvac = pushUnique(mep.removedHvac, id)
  return finish(next)
}

export function updateGasAppliance(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.gas.appliances.some(item => item.id === id)) fail('That gas appliance no longer exists.')
  if (changes.loadKw !== undefined) {
    const load = Number(changes.loadKw)
    if (!Number.isFinite(load) || load <= 0 || load > 100) fail('Appliance input must be between 0 and 100 kW.')
    changes.loadKw = round3(load)
    changes.loadMj = round3(load * 3.6)
  }
  setEdit(next, 'gasEdits', id, changes)
  return finish(next)
}

export function removeGasAppliance(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.gas.appliances.some(item => item.id === id)) fail('That gas appliance no longer exists.')
  mep.removedGas = pushUnique(mep.removedGas, id)
  return finish(next)
}

// ---------------------------------------------------------------------------
// Fire and solar
// ---------------------------------------------------------------------------

export function removeFireDevice(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.fire.devices.some(item => item.id === id) && !mep.fire.extinguishers.some(item => item.id === id)) fail('That fire device no longer exists.')
  mep.removedFire = pushUnique(mep.removedFire, id)
  return finish(next)
}

export function updateSolar(project, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const edit = { ...(mep.solarEdits ?? {}) }
  if (changes.tilt !== undefined) {
    const tilt = Number(changes.tilt)
    if (!Number.isFinite(tilt) || tilt < 0 || tilt > 60) fail('Panel tilt must be between 0 and 60 degrees.')
    edit.tilt = round3(tilt)
  }
  if (changes.azimuth !== undefined) {
    const azimuth = Number(changes.azimuth)
    if (!Number.isFinite(azimuth) || azimuth < 0 || azimuth > 360) fail('Azimuth must be between 0 and 360 degrees.')
    edit.azimuth = round3(azimuth)
  }
  if (changes.collectorArea !== undefined) edit.collectorArea = round3(Number(changes.collectorArea))
  if (changes.tankL !== undefined) edit.tankL = Math.round(Number(changes.tankL))
  mep.solarEdits = edit
  return finish(next)
}

// ---------------------------------------------------------------------------
// Shafts
// ---------------------------------------------------------------------------

export function addShaft(project, options = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const shaft = {
    id: makeId('shaft'), type: options.type ?? 'combined',
    x: round3(Number(options.x ?? project.building.width / 2)),
    z: round3(Number(options.z ?? project.building.depth / 2)),
    width: round3(Number(options.width ?? 0.6)), depth: round3(Number(options.depth ?? 0.6)),
    fromLevelId: options.fromLevelId ?? 'level-top-of-footing', toLevelId: options.toLevelId ?? 'level-roof',
    floorsServed: project.building.floors.map(floor => floor.id),
    fireRating: null, accessPanel: true, cutsSlab: true, ifcType: 'IfcSpace', origin: 'drawn'
  }
  if (shaft.width < 0.2 || shaft.depth < 0.2) fail('A shaft must be at least 200 x 200 mm.')
  mep.drawnShafts = [...(mep.drawnShafts ?? []), shaft]
  return finish(next)
}

export function updateShaft(project, id, changes = {}) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.shafts.some(item => item.id === id)) fail('That shaft no longer exists.')
  for (const key of ['width', 'depth']) {
    if (changes[key] === undefined) continue
    const value = Number(changes[key])
    if (!Number.isFinite(value) || value < 0.2 || value > 5) fail('Shaft size must be between 200 mm and 5 m.')
    changes[key] = round3(value)
  }
  if (changes.x !== undefined) changes.x = round3(Number(changes.x))
  if (changes.z !== undefined) changes.z = round3(Number(changes.z))
  mep.shaftEdits = { ...(mep.shaftEdits ?? {}), [id]: { ...(mep.shaftEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeShaft(project, id) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  if (!mep.shafts.some(item => item.id === id)) fail('That shaft no longer exists.')
  mep.removedShafts = pushUnique(mep.removedShafts, id)
  return finish(next)
}

export function cutShaftOpenings(project) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  const floorById = new Map(next.building.floors.map(floor => [floor.id, floor]))
  let added = 0
  for (const shaft of mep.shafts) {
    for (const floorId of shaft.floorsServed ?? []) {
      const floor = floorById.get(floorId)
      if (!floor) continue
      if (!Array.isArray(floor.voids)) floor.voids = []
      const exists = floor.voids.some(item => item.kind === 'shaft' && Math.abs(item.x - (shaft.x - shaft.width / 2)) < 0.01 && Math.abs(item.z - (shaft.z - shaft.depth / 2)) < 0.01)
      if (exists) continue
      floor.voids.push({
        id: makeId('void'), x: round3(shaft.x - shaft.width / 2), z: round3(shaft.z - shaft.depth / 2),
        width: shaft.width, depth: shaft.depth, kind: 'shaft', ifcType: 'IfcOpeningElement'
      })
      added += 1
    }
  }
  if (added === 0) fail('Every shaft already has a slab opening.')
  return finish(next)
}

// ---------------------------------------------------------------------------
// Generic removal used by the plan selection
// ---------------------------------------------------------------------------

export function removeMepElement(project, id) {
  if (String(id).startsWith('ed-') || String(id).startsWith('db-')) return removeElectricalDevice(project, id)
  if (String(id).startsWith('pf-')) return removePlumbingFixture(project, id)
  if (String(id).startsWith('pipe-')) return removePipe(project, id)
  if (String(id).startsWith('hvac-')) return removeHvacUnit(project, id)
  if (String(id).startsWith('gas-')) return removeGasAppliance(project, id)
  if (String(id).startsWith('fire-') || String(id).startsWith('fe-')) return removeFireDevice(project, id)
  if (String(id).startsWith('shaft-')) return removeShaft(project, id)
  if (String(id).startsWith('duct-')) return removeDuct(project, id)
  throw new RangeError('That MEP element cannot be removed. Edit it in the MEP panel instead.')
}

// ---------------------------------------------------------------------------
// Reset
// ---------------------------------------------------------------------------

export function resetMepEdits(project) {
  const next = structuredClone(project)
  const mep = ensureMep(next)
  for (const field of EDIT_FIELDS) delete mep[field]
  mep.marks = {}
  mep.markCounters = {}
  return finish(next)
}

export { MEP_DISCLAIMER }
