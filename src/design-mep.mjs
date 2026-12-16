// Preliminary MEP model: electrical, plumbing, drainage, HVAC, gas, fire,
// solar, water treatment and service shafts, with coordination clashes.
// Schematic layout and quantity estimation only - not engineered.

import { LIMITS, ROOM_RULES } from './design-catalog.mjs'
import { makeId } from './design-geometry.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000
const round2 = value => Math.round((Number(value) || 0) * 100) / 100
const EPS = LIMITS.epsilon

export const MEP_MODEL_VERSION = 1
export const MEP_DISCLAIMER = 'Preliminary MEP layout - licensed MEP engineer review required before construction.'
export const MEP_STATUSES = Object.freeze(['OK', 'WARN', 'FAIL', 'NOT CHECKED', 'SCHEMATIC'])

export const MEP_LAYERS = Object.freeze([
  { id: 'M-ELEC', name: 'Electrical power' },
  { id: 'M-LITE', name: 'Lighting' },
  { id: 'M-PLMB-W', name: 'Plumbing water supply' },
  { id: 'M-PLMB-D', name: 'Plumbing drainage' },
  { id: 'M-HVAC', name: 'HVAC' },
  { id: 'M-GAS', name: 'Gas' },
  { id: 'M-FIRE', name: 'Fire detection' },
  { id: 'M-SOLAR', name: 'Solar' }
])

export const VOLTAGE_PRESETS = Object.freeze([
  { id: 'pk-230-50', label: '230 V / 50 Hz (PK / UK)', voltage: 230, frequency: 50 },
  { id: 'us-120-60', label: '120 / 240 V / 60 Hz (US)', voltage: 120, frequency: 60 }
])

export const WATER_SUPPLY_TYPES = Object.freeze([
  { id: 'municipal', label: 'Municipal mains' },
  { id: 'bore', label: 'Bore / tube well' },
  { id: 'overhead', label: 'Overhead tank only' },
  { id: 'gravity', label: 'Gravity feed' }
])

export const DRAINAGE_TYPES = Object.freeze([
  { id: 'sewer', label: 'Public sewer line' },
  { id: 'septic', label: 'Septic tank + soakaway' }
])

export const GAS_TYPES = Object.freeze([
  { id: 'lpg', label: 'LPG cylinders' },
  { id: 'natural', label: 'Natural gas' },
  { id: 'none', label: 'No gas' }
])

export const CLIMATE_PRESETS = Object.freeze([
  { id: 'hot-dry', label: 'Hot-dry', peakSunHours: 5.5, acFactorBtuPerM2: 135, ventilationAch: 6 },
  { id: 'hot-humid', label: 'Hot-humid', peakSunHours: 5.0, acFactorBtuPerM2: 150, ventilationAch: 8 },
  { id: 'temperate', label: 'Temperate', peakSunHours: 4.5, acFactorBtuPerM2: 110, ventilationAch: 4 }
])

export const ELECTRICAL_DEVICE_TYPES = Object.freeze([
  { id: 'light', label: 'Light point', prefix: 'E-LT', watts: 18, height: 2.4, ifcType: 'IfcLightFixture', symbol: 'circle-cross' },
  { id: 'fan', label: 'Ceiling fan', prefix: 'E-FN', watts: 75, height: 2.4, ifcType: 'IfcFan', symbol: 'fan' },
  { id: 'exhaust', label: 'Exhaust fan', prefix: 'E-EF', watts: 40, height: 2.2, ifcType: 'IfcFan', symbol: 'fan' },
  { id: 'switch', label: 'Switch', prefix: 'E-SW', watts: 0, height: 1.2, ifcType: 'IfcSwitchingDevice', symbol: 'switch' },
  { id: 'switch-2', label: 'Switch 2-gang', prefix: 'E-SW', watts: 0, height: 1.2, ifcType: 'IfcSwitchingDevice', symbol: 'switch' },
  { id: 'switch-3', label: 'Switch 3-gang', prefix: 'E-SW', watts: 0, height: 1.2, ifcType: 'IfcSwitchingDevice', symbol: 'switch' },
  { id: 'switch-2way', label: 'Switch 2-way', prefix: 'E-SW', watts: 0, height: 1.2, ifcType: 'IfcSwitchingDevice', symbol: 'switch' },
  { id: 'switch-dimmer', label: 'Dimmer / data switch', prefix: 'E-SW', watts: 0, height: 1.2, ifcType: 'IfcSwitchingDevice', symbol: 'switch' },
  { id: 'socket', label: '13 A socket', prefix: 'E-SK', watts: 150, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'socket-15', label: '15 A socket', prefix: 'E-SK', watts: 200, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'socket-20', label: '20 A socket', prefix: 'E-SK', watts: 300, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'socket-wp', label: 'Waterproof socket', prefix: 'E-SK', watts: 150, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'socket-usb', label: 'USB socket', prefix: 'E-SK', watts: 60, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'ac', label: 'AC isolator', prefix: 'E-AC', watts: 0, height: 1.8, ifcType: 'IfcOutlet', symbol: 'isolator' },
  { id: 'dedicated', label: 'Dedicated outlet', prefix: 'E-DD', watts: 2000, height: 0.3, ifcType: 'IfcOutlet', symbol: 'socket' },
  { id: 'tv', label: 'TV / data point', prefix: 'E-TD', watts: 0, height: 0.3, ifcType: 'IfcOutlet', symbol: 'data' },
  { id: 'doorbell', label: 'Doorbell', prefix: 'E-DL', watts: 5, height: 1.4, ifcType: 'IfcAudioVisualAppliance', symbol: 'data' },
  { id: 'cctv', label: 'CCTV point', prefix: 'E-CV', watts: 12, height: 2.6, ifcType: 'IfcOutlet', symbol: 'data' },
  { id: 'intercom', label: 'Intercom', prefix: 'E-IC', watts: 8, height: 1.4, ifcType: 'IfcOutlet', symbol: 'data' },
  { id: 'db', label: 'Distribution board', prefix: 'E-DB', watts: 0, height: 1.5, ifcType: 'IfcElectricDistributionBoard', symbol: 'board' },
  { id: 'sub-db', label: 'Sub distribution board', prefix: 'E-SD', watts: 0, height: 1.5, ifcType: 'IfcElectricDistributionBoard', symbol: 'board' },
  { id: 'meter', label: 'Energy meter', prefix: 'E-MT', watts: 0, height: 1.5, ifcType: 'IfcElectricDistributionBoard', symbol: 'board' },
  { id: 'earth', label: 'Earthing point', prefix: 'E-ET', watts: 0, height: 0.3, ifcType: 'IfcDistributionElement', symbol: 'earth' }
])

export const CIRCUIT_TYPES = Object.freeze([
  { id: 'lighting', label: 'Lighting', demandFactor: 1, diversityFactor: 1 },
  { id: 'power', label: 'Power sockets', demandFactor: 0.8, diversityFactor: 0.6 },
  { id: 'dedicated', label: 'Dedicated appliance', demandFactor: 1, diversityFactor: 0.8 },
  { id: 'hvac', label: 'HVAC', demandFactor: 1, diversityFactor: 0.9 },
  { id: 'pump', label: 'Pump', demandFactor: 1, diversityFactor: 0.8 },
  { id: 'solar', label: 'Solar input', demandFactor: 1, diversityFactor: 1 }
])

export const STANDARD_BREAKERS = Object.freeze([6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200])

export const WIRE_BY_BREAKER = Object.freeze({ 6: 1.5, 10: 1.5, 16: 2.5, 20: 4, 25: 6, 32: 6, 40: 10, 50: 10, 63: 16, 80: 25, 100: 35, 125: 50, 160: 70, 200: 95 })

export const PLUMBING_FIXTURE_TYPES = Object.freeze([
  { id: 'wc', label: 'WC', prefix: 'P-WC', units: 6, hotCold: 'cold', outletHeight: 0.4, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'basin', label: 'Wash basin', prefix: 'P-BS', units: 1, hotCold: 'both', outletHeight: 0.75, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'shower', label: 'Shower', prefix: 'P-SH', units: 2, hotCold: 'both', outletHeight: 1.0, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'bath', label: 'Bath tub', prefix: 'P-BT', units: 4, hotCold: 'both', outletHeight: 0.6, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'sink', label: 'Kitchen sink', prefix: 'P-KS', units: 2, hotCold: 'both', outletHeight: 0.9, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'washing-machine', label: 'Washing machine', prefix: 'P-WM', units: 2, hotCold: 'cold', outletHeight: 0.9, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' },
  { id: 'hose-bibb', label: 'Hose bibb', prefix: 'P-HB', units: 1, hotCold: 'cold', outletHeight: 0.5, pipeSize: 15, ifcType: 'IfcSanitaryTerminal' }
])

export const PIPE_DIAMETERS = Object.freeze([15, 20, 25, 32, 40, 50, 75, 100, 110, 150])

export const DRAIN_SLOPE_PRESETS = Object.freeze({
  soil100: { diameter: 100, slopePercent: 1.5, label: '100 mm soil 1:67' },
  waste75: { diameter: 75, slopePercent: 2.5, label: '75 mm waste 1:40' },
  storm100: { diameter: 100, slopePercent: 1.0, label: '100 mm storm 1:100' }
})

export const HVAC_UNIT_TYPES = Object.freeze([
  { id: 'split-indoor', label: 'Split AC indoor', prefix: 'AC', ifcType: 'IfcUnitaryEquipment' },
  { id: 'split-outdoor', label: 'Split AC outdoor', prefix: 'AC-O', ifcType: 'IfcCondenser' },
  { id: 'window', label: 'Window AC', prefix: 'AC-W', ifcType: 'IfcUnitaryEquipment' },
  { id: 'vrf', label: 'VRF indoor (schematic)', prefix: 'VRF', ifcType: 'IfcUnitaryEquipment' },
  { id: 'ahu', label: 'AHU (schematic)', prefix: 'AHU', ifcType: 'IfcUnitaryEquipment' }
])

export const GAS_APPLIANCE_TYPES = Object.freeze([
  { id: 'hob', label: 'Cooker / hob', loadKw: 6, ifcType: 'IfcBurner' },
  { id: 'oven', label: 'Oven', loadKw: 3, ifcType: 'IfcBurner' },
  { id: 'geyser', label: 'Gas geyser', loadKw: 6, ifcType: 'IfcSpaceHeater' }
])

export const FIRE_DEVICE_TYPES = Object.freeze([
  { id: 'smoke', label: 'Smoke detector', prefix: 'FD', ifcType: 'IfcSensor' },
  { id: 'heat', label: 'Heat detector', prefix: 'FD', ifcType: 'IfcSensor' },
  { id: 'co', label: 'CO detector', prefix: 'FD', ifcType: 'IfcSensor' },
  { id: 'panel', label: 'Fire panel', prefix: 'FA', ifcType: 'IfcAlarm' },
  { id: 'bell', label: 'Alarm bell', prefix: 'FA', ifcType: 'IfcAlarm' },
  { id: 'extinguisher', label: 'Extinguisher', prefix: 'FE', ifcType: 'IfcFireSuppressionTerminal' },
  { id: 'sand-bucket', label: 'Sand bucket', prefix: 'FE', ifcType: 'IfcFireSuppressionTerminal' }
])

export const SHAFT_TYPES = Object.freeze([
  { id: 'plumbing', label: 'Plumbing shaft', prefix: 'SH-P' },
  { id: 'electrical', label: 'Electrical riser', prefix: 'SH-E' },
  { id: 'hvac', label: 'HVAC shaft', prefix: 'SH-H' },
  { id: 'combined', label: 'Combined service shaft', prefix: 'SH-C' }
])

const ROOM_TEMPLATES = Object.freeze({
  bedroom: { lights: 2, fans: 1, sockets: 3, switches: 2 },
  living: { lights: 3, fans: 1, sockets: 4, switches: 2 },
  kitchen: { lights: 2, fans: 1, sockets: 3, switches: 2 },
  bathroom: { lights: 1, fans: 1, sockets: 1, switches: 1 },
  hall: { lights: 1, fans: 0, sockets: 2, switches: 2 },
  office: { lights: 2, fans: 1, sockets: 3, switches: 2 },
  storage: { lights: 1, fans: 0, sockets: 1, switches: 1 },
  other: { lights: 1, fans: 0, sockets: 1, switches: 1 }
})

const AC_ROOMS = new Set(['bedroom', 'living', 'office'])
const WET_ROOMS = new Set(['bathroom', 'kitchen'])

// ---------------------------------------------------------------------------
// Settings and levels
// ---------------------------------------------------------------------------

export function defaultMepSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    units: prior.units ?? 'metric',
    voltagePreset: prior.voltagePreset ?? 'pk-230-50',
    voltage: prior.voltage ?? 230,
    frequency: prior.frequency ?? 50,
    waterSupply: prior.waterSupply ?? 'municipal',
    drainage: prior.drainage ?? 'sewer',
    gasType: prior.gasType ?? 'lpg',
    climate: prior.climate ?? 'hot-dry',
    persons: prior.persons ?? null,
    storageDays: prior.storageDays ?? 1.5,
    fixtureUnitsPerPerson: prior.fixtureUnitsPerPerson ?? 135,
    septicRetentionDays: prior.septicRetentionDays ?? 1,
    peakSunHours: prior.peakSunHours ?? null,
    solarFraction: prior.solarFraction ?? 0.3,
    hvacSystem: prior.hvacSystem ?? 'split',
    ductedAch: prior.ductedAch ?? 6,
    wastagePercent: prior.wastagePercent ?? 10,
    cableWastagePercent: prior.cableWastagePercent ?? 10,
    voltageDropEnabled: prior.voltageDropEnabled ?? false,
    resistivity: prior.resistivity ?? 0.0175,
    showSymbols: prior.showSymbols ?? true,
    showPipes: prior.showPipes ?? true,
    showShafts: prior.showShafts ?? true,
    systems: {
      electrical: true, plumbing: true, drainage: true, hvac: true,
      gas: true, fire: true, solar: true, treatment: true, shafts: true,
      ...(prior.systems ?? {})
    }
  }
}

export function mepLevels(project, settings = {}) {
  const struct = project.struct
  const levels = struct?.levels ?? []
  const grade = levels.find(level => level.id === 'level-grade')?.elevation ?? -0.45
  const plinth = levels.find(level => level.id === 'level-plinth')?.elevation ?? -0.15
  const roof = levels.find(level => level.id === 'level-roof')?.elevation ?? 5.6
  const floors = project.building.floors
  const ceilingVoid = floors.map((floor, index) => ({
    id: `mep-ceiling-${floor.id}`,
    name: `${floor.name} ceiling void`,
    elevation: round3(floor.elevation + project.building.floorHeight - 0.3),
    kind: 'ceiling',
    floorId: floor.id,
    ifcType: 'IfcBuildingStorey'
  }))
  return [
    { id: 'mep-invert-sewer', name: 'Sewer invert', elevation: round3(grade - 0.6), kind: 'drainage', ifcType: 'IfcBuildingStorey' },
    { id: 'mep-slab-soffit', name: 'Ground slab soffit', elevation: round3(-0.15), kind: 'slab', ifcType: 'IfcBuildingStorey' },
    ...ceilingVoid,
    { id: 'mep-roof-tank', name: 'Roof tank base', elevation: round3(roof + 0.1), kind: 'tank', ifcType: 'IfcBuildingStorey' },
    { id: 'mep-solar', name: 'Solar array', elevation: round3(roof + 0.4), kind: 'solar', ifcType: 'IfcBuildingStorey' },
    { id: 'mep-plinth', name: 'Plinth / DPC', elevation: plinth, kind: 'plinth', ifcType: 'IfcBuildingStorey' }
  ]
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function roomBounds(room) {
  const xs = room.boundary.map(point => point.x)
  const zs = room.boundary.map(point => point.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) }
}

function roomCentre(room) {
  const bounds = roomBounds(room)
  return { x: round3((bounds.minX + bounds.maxX) / 2), z: round3((bounds.minZ + bounds.maxZ) / 2) }
}

function floorOf(project, floorId) {
  return project.building.floors.find(floor => floor.id === floorId) ?? project.building.floors[0]
}

function personCount(project) {
  const bedrooms = (project.arch?.rooms ?? []).filter(room => room.type === 'bedroom').length
  return Math.max(2, bedrooms * 2 + 2)
}

function distanceToSegment(point, a, b) {
  const dx = b.x - a.x
  const dz = b.z - a.z
  const lengthSq = dx * dx + dz * dz
  if (lengthSq === 0) return Math.hypot(point.x - a.x, point.z - a.z)
  const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSq))
  return Math.hypot(point.x - (a.x + t * dx), point.z - (a.z + t * dz))
}

function segmentIntersection(a1, a2, b1, b2) {
  const d1x = a2.x - a1.x
  const d1z = a2.z - a1.z
  const d2x = b2.x - b1.x
  const d2z = b2.z - b1.z
  const denominator = d1x * d2z - d1z * d2x
  if (Math.abs(denominator) < 1e-9) return null
  const t = ((b1.x - a1.x) * d2z - (b1.z - a1.z) * d2x) / denominator
  const u = ((b1.x - a1.x) * d1z - (b1.z - a1.z) * d1x) / denominator
  if (t < 0 || t > 1 || u < 0 || u > 1) return null
  return { x: round3(a1.x + t * d1x), z: round3(a1.z + t * d1z) }
}

function polylineLength(points) {
  let total = 0
  for (let index = 0; index < points.length - 1; index += 1) {
    total += Math.hypot(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z)
  }
  return round3(total)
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

function nextBreaker(amps) {
  return STANDARD_BREAKERS.find(value => value >= amps) ?? STANDARD_BREAKERS[STANDARD_BREAKERS.length - 1]
}

export function suggestBreaker(loadW, voltage = 230, factor = 1.25) {
  const current = voltage > 0 ? loadW / voltage : 0
  const design = current * factor
  const breaker = nextBreaker(design)
  return { current: round3(current), design: round3(design), breaker, wire: WIRE_BY_BREAKER[breaker] ?? 1.5, formula: `I = P / V = ${round3(loadW)} / ${voltage} = ${round3(current)} A; breaker >= ${factor} x I = ${round3(design)} A` }
}

export function lightingLux({ lumens, count, area, cu = 0.6, mf = 0.8 }) {
  if (!area || area <= 0) return null
  return round2((lumens * count * cu * mf) / area)
}

export function solarYield({ kwp, peakSunHours = 5.5, derate = 0.8 }) {
  return round2(kwp * peakSunHours * derate)
}

export function tankCapacityLitres({ persons, litresPerPersonDay = 135, storageDays = 1.5 }) {
  return Math.round(persons * litresPerPersonDay * storageDays)
}

// ---------------------------------------------------------------------------
// Electrical
// ---------------------------------------------------------------------------

function deriveElectrical(project, rooms, levels, settings, previous) {
  const edits = previous.deviceEdits ?? {}
  const removed = new Set(previous.removedDevices ?? [])
  const devices = []
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  for (const room of rooms) {
    const floor = floorById.get(room.floorId)
    if (!floor) continue
    const bounds = roomBounds(room)
    const centre = roomCentre(room)
    const template = ROOM_TEMPLATES[room.type] ?? ROOM_TEMPLATES.other
    const push = (type, x, z, elevation) => {
      const spec = ELECTRICAL_DEVICE_TYPES.find(item => item.id === type) ?? ELECTRICAL_DEVICE_TYPES[0]
      const id = `ed-${room.id}-${type}-${devices.length + 1}`
      if (removed.has(id)) return
      devices.push({
        id, mark: null, type, label: spec.label, roomId: room.id, floorId: floor.id,
        x: round3(x), z: round3(z), elevation: round3(elevation),
        mountingHeight: round3(elevation - floor.elevation),
        watts: spec.watts, voltage: settings.voltage, phase: 'L1', circuitId: null,
        ipRating: type === 'socket-wp' ? 'IP55' : null,
        origin: 'derived', ifcType: spec.ifcType, symbol: spec.symbol,
        ...(edits[id] ?? {})
      })
    }
    for (let index = 0; index < template.lights; index += 1) {
      push('light', bounds.minX + ((index + 1) / (template.lights + 1)) * (bounds.maxX - bounds.minX), centre.z, floor.elevation + 2.4)
    }
    if (template.fans) push('fan', centre.x, centre.z, floor.elevation + 2.4)
    if (WET_ROOMS.has(room.type)) push('exhaust', centre.x, bounds.minZ + 0.2, floor.elevation + 2.2)
    for (let index = 0; index < template.sockets; index += 1) {
      push('socket', bounds.minX + ((index + 1) / (template.sockets + 1)) * (bounds.maxX - bounds.minX), bounds.maxZ - 0.08, floor.elevation + 0.3)
    }
    for (let index = 0; index < template.switches; index += 1) {
      push('switch', bounds.minX + 0.12, bounds.minZ + (index + 1) * 0.18, floor.elevation + 1.2)
    }
    if (AC_ROOMS.has(room.type) && room.netArea >= 10) push('ac', centre.x, bounds.minZ + 0.1, floor.elevation + 2.2)
  }
  // One distribution board per floor, in the hall or the first room.
  const panels = []
  for (const floor of project.building.floors) {
    const floorRooms = rooms.filter(room => room.floorId === floor.id)
    const host = floorRooms.find(room => room.type === 'hall') ?? floorRooms[0]
    const point = host ? roomCentre(host) : { x: 0.3, z: 0.3 }
    const id = `db-${floor.id}`
    if (removed.has(id)) continue
    const edit = edits[id] ?? {}
    panels.push({
      id, mark: null, name: `${floor.name} DB`, floorId: floor.id,
      x: round3(edit.x ?? point.x), z: round3(edit.z ?? point.z), elevation: round3(floor.elevation + 1.5),
      phases: 1, mainBreaker: 63, incomingWire: 16, meterId: null,
      origin: 'derived', ifcType: 'IfcElectricDistributionBoard', ...edit, id
    })
  }
  // Circuits per floor.
  const circuits = []
  for (const floor of project.building.floors) {
    const floorDevices = devices.filter(device => device.floorId === floor.id)
    if (floorDevices.length === 0) continue
    const panel = panels.find(item => item.floorId === floor.id)
    const lighting = floorDevices.filter(device => ['light', 'fan', 'exhaust'].includes(device.type))
    const power = floorDevices.filter(device => device.type.startsWith('socket'))
    const hvacDevices = floorDevices.filter(device => device.type === 'ac')
    const groups = [
      { type: 'lighting', name: `Lighting - ${floor.name}`, devices: lighting },
      { type: 'power', name: `Power - ${floor.name}`, devices: power },
      ...(hvacDevices.length ? [{ type: 'hvac', name: `AC - ${floor.name}`, devices: hvacDevices }] : [])
    ]
    for (const group of groups) {
      if (group.devices.length === 0) continue
      const spec = CIRCUIT_TYPES.find(item => item.id === group.type) ?? CIRCUIT_TYPES[0]
      const connected = round3(group.devices.reduce((sum, device) => sum + (Number(device.watts) || 0), 0))
      const demand = round3(connected * spec.demandFactor)
      const diversified = round3(demand * spec.diversityFactor)
      const suggestion = suggestBreaker(diversified, settings.voltage)
      circuits.push({
        id: `circuit-${group.type}-${floor.id}`,
        name: group.name, type: group.type, panelId: panel?.id ?? null, floorId: floor.id,
        breaker: suggestion.breaker, wire: suggestion.wire, phase: 'L1',
        deviceIds: group.devices.map(device => device.id),
        connectedLoad: connected, demandFactor: spec.demandFactor, demandLoad: demand,
        diversityFactor: spec.diversityFactor, diversifiedLoad: diversified,
        current: suggestion.current, designCurrent: suggestion.design,
        formula: suggestion.formula,
        origin: 'derived', ifcType: 'IfcElectricalCircuit'
      })
      for (const device of group.devices) device.circuitId = circuits[circuits.length - 1].id
    }
  }
  // Schematic home-run routes.
  const routes = []
  for (const circuit of circuits) {
    const panel = panels.find(item => item.id === circuit.panelId)
    if (!panel) continue
    const circuitDevices = devices.filter(device => circuit.deviceIds.includes(device.id))
    if (circuitDevices.length === 0) continue
    const anchor = circuitDevices.reduce((far, device) => (
      Math.hypot(device.x - panel.x, device.z - panel.z) > Math.hypot(far.x - panel.x, far.z - panel.z) ? device : far
    ), circuitDevices[0])
    const ceiling = round3(panel.elevation + 1.0)
    const points = [
      { x: anchor.x, y: anchor.elevation, z: anchor.z },
      { x: anchor.x, y: ceiling, z: anchor.z },
      { x: panel.x, y: ceiling, z: anchor.z },
      { x: panel.x, y: ceiling, z: panel.z }
    ]
    const length = round3(polylineLength(points) * 1.15)
    routes.push({
      id: `route-${circuit.id}`, circuitId: circuit.id, type: circuit.type,
      points, length, deviceCount: circuitDevices.length,
      conduitSize: circuit.breaker >= 32 ? 25 : circuit.breaker >= 16 ? 20 : 20,
      colour: circuit.type === 'lighting' ? '#b08a3d' : circuit.type === 'power' ? '#52708a' : circuit.type === 'hvac' ? '#7f9b78' : '#8a5f8a',
      ifcType: 'IfcCableCarrierSegment'
    })
  }
  // Drawn devices and edits.
  const drawn = (previous.drawnDevices ?? []).filter(device => !removed.has(device.id)).map(device => ({ ...device, ...(edits[device.id] ?? {}) }))
  return { devices: [...devices, ...drawn].map(device => ({ ...device, ...(edits[device.id] ?? {}) })), circuits, panels, routes }
}

// ---------------------------------------------------------------------------
// Plumbing, drainage and treatment
// ---------------------------------------------------------------------------

function derivePlumbing(project, rooms, levels, settings, previous) {
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  const roomById = new Map(rooms.map(room => [room.id, room]))
  const fixtureEdits = previous.fixtureEdits ?? {}
  const removedFixtures = new Set(previous.removedFixtures ?? [])
  const fixtures = []
  const archFixtures = project.arch?.fixtures ?? []
  const typeMap = { wc: 'wc', basin: 'basin', shower: 'shower', bath: 'bath', sink: 'sink', washer: 'washing-machine' }
  for (const archFixture of archFixtures) {
    const mapped = typeMap[archFixture.type]
    if (!mapped) continue
    const room = roomById.get(archFixture.roomId)
    const floor = room ? floorById.get(room.floorId) : null
    if (!room || !floor) continue
    const spec = PLUMBING_FIXTURE_TYPES.find(item => item.id === mapped)
    const id = `pf-${archFixture.id}`
    if (removedFixtures.has(id)) continue
    fixtures.push({
      id, mark: null, type: mapped, label: spec.label, roomId: room.id, floorId: floor.id,
      x: archFixture.x, z: archFixture.z, elevation: round3(floor.elevation + spec.outletHeight),
      fixtureUnits: spec.units, hotCold: spec.hotCold, flowLpm: mapped === 'wc' ? 6 : mapped === 'shower' ? 9 : 8,
      supplySize: spec.pipeSize, outletHeight: spec.outletHeight,
      origin: 'derived', ifcType: spec.ifcType, ...(fixtureEdits[id] ?? {})
    })
  }
  // Kitchen sink and washer if the arch model has no such fixture.
  for (const room of rooms) {
    if (room.type !== 'kitchen') continue
    const floor = floorById.get(room.floorId)
    if (!floor) continue
    const centre = roomCentre(room)
    if (!fixtures.some(item => item.roomId === room.id && item.type === 'sink')) {
      const id = `pf-kitchen-sink-${room.id}`
      if (!removedFixtures.has(id)) fixtures.push({
        id, mark: null, type: 'sink', label: 'Kitchen sink', roomId: room.id, floorId: floor.id,
        x: round3(centre.x - 0.4), z: round3(centre.z), elevation: round3(floor.elevation + 0.9),
        fixtureUnits: 2, hotCold: 'both', flowLpm: 8, supplySize: 15, outletHeight: 0.9,
        origin: 'derived', ifcType: 'IfcSanitaryTerminal', ...(fixtureEdits[id] ?? {})
      })
    }
  }
  // Hose bibb outside.
  const groundFloor = project.building.floors[0]
  if (groundFloor && !removedFixtures.has('pf-hose-bibb')) fixtures.push({
    id: 'pf-hose-bibb', mark: null, type: 'hose-bibb', label: 'Hose bibb', roomId: null, floorId: groundFloor.id,
    x: round3(project.building.width + 0.3), z: round3(project.building.depth - 1), elevation: round3(groundFloor.elevation + 0.5),
    fixtureUnits: 1, hotCold: 'cold', flowLpm: 10, supplySize: 15, outletHeight: 0.5,
    origin: 'derived', ifcType: 'IfcSanitaryTerminal'
  })
  const drawnFixtures = (previous.drawnFixtures ?? []).filter(item => !removedFixtures.has(item.id))

  // Tanks, pump, manholes, treatment.
  const persons = settings.persons ?? personCount(project)
  const capacityL = Number(settings.tankCapacityL) || tankCapacityLitres({ persons, storageDays: settings.storageDays })
  const tankEdits = previous.tankEdits ?? {}
  const roof = levels.find(level => level.kind === 'tank')?.elevation ?? 5.7
  const tankSide = round3(Math.cbrt(capacityL / 1000))
  const overheadTank = {
    id: 'tank-overhead', mark: null, type: 'overhead', capacityL,
    x: round3(project.building.width / 2 - 1), z: round3(project.building.depth / 2),
    elevation: roof, width: round3(Math.max(0.9, tankSide)), depth: round3(Math.max(0.9, tankSide)), height: round3(Math.max(0.9, tankSide)),
    inlet: roof + 2, outlet: roof + 0.1, overflow: roof + 2.1, drain: roof + 0.05,
    materialId: 'HDPE', ifcType: 'IfcTank', ...(tankEdits['tank-overhead'] ?? {})
  }
  const undergroundTank = {
    id: 'tank-underground', mark: null, type: 'underground', capacityL: capacityL * 2,
    x: 1, z: round3(project.building.depth - 1), elevation: round3(levels.find(level => level.id === 'mep-invert-sewer')?.elevation ?? -1),
    width: round3(Math.max(1.2, tankSide * 1.2)), depth: round3(Math.max(1.2, tankSide * 1.2)), height: round3(Math.max(1.2, tankSide * 1.2)),
    materialId: 'RCC', ifcType: 'IfcTank', ...(tankEdits['tank-underground'] ?? {})
  }
  const pump = {
    id: 'pump-booster', mark: null, type: 'booster', x: 1.3, z: round3(project.building.depth - 0.7),
    elevation: round3((levels.find(level => level.id === 'mep-plinth')?.elevation ?? -0.15) + 0.2),
    powerW: 750, head: null, flow: null, circuitId: null, ifcType: 'IfcPump'
  }
  const sewerInvert = levels.find(level => level.id === 'mep-invert-sewer')?.elevation ?? -1.05
  const wetRoom = rooms.find(room => room.type === 'bathroom') ?? rooms[0]
  const stackPoint = wetRoom ? roomCentre(wetRoom) : { x: project.building.width / 2, z: project.building.depth / 2 }
  const manholeEdits = previous.manholeEdits ?? {}
  const removedManholes = new Set(previous.removedManholes ?? [])
  const manholes = []
  const manholeDefs = [
    { id: 'MH-01', x: stackPoint.x, z: round3(project.building.depth + 0.6), invertIn: round3(sewerInvert - 0.15), invertOut: round3(sewerInvert - 0.25), depth: round3(0.6 + 0.3) },
    { id: 'MH-02', x: round3(project.building.width / 2), z: round3(project.building.depth + 1.6), invertIn: round3(sewerInvert - 0.25), invertOut: round3(sewerInvert - 0.35), depth: round3(0.6 + 0.4) }
  ]
  manholeDefs.forEach((definition, index) => {
    if (removedManholes.has(definition.id)) return
    manholes.push({
      ...definition, mark: definition.id, size: 0.9, cover: 'RCC heavy duty', index: index + 1,
      ifcType: 'IfcDistributionChamberElement', ...(manholeEdits[definition.id] ?? {})
    })
  })
  const septic = settings.drainage === 'septic' ? {
    id: 'septic-tank', x: round3(project.building.width / 2 + 2), z: round3(project.building.depth + 2.5),
    volumeL: Math.round(persons * 90 * settings.septicRetentionDays * 2), compartments: 2,
    inletInvert: round3(sewerInvert - 0.25), outletInvert: round3(sewerInvert - 0.35),
    soakaway: { width: 2, depth: 1.5 }, ifcType: 'IfcTank',
    note: 'Septic design requires site, soil and percolation tests.'
  } : null

  // Pipes: cold, hot, soil, waste, vent, storm.
  const pipes = []
  const pipeEdits = previous.pipeEdits ?? {}
  const removedPipes = new Set(previous.removedPipes ?? [])
  const pushPipe = (definition) => {
    if (removedPipes.has(definition.id)) return
    pipes.push({
      slopePercent: null, invertStart: null, invertEnd: null, material: 'PPR', ifcType: 'IfcPipeSegment',
      ...definition, ...(pipeEdits[definition.id] ?? {})
    })
  }
  const topFloor = project.building.floors[project.building.floors.length - 1]
  const plinth = levels.find(level => level.id === 'mep-plinth')?.elevation ?? -0.15
  pushPipe({ id: 'pipe-cold-riser', system: 'cold', diameter: 25, material: 'PPR', points: [
    { x: overheadTank.x, y: overheadTank.elevation, z: overheadTank.z },
    { x: overheadTank.x, y: round3((topFloor?.elevation ?? 0) + 0.3), z: overheadTank.z },
    { x: overheadTank.x, y: round3(plinth + 0.3), z: overheadTank.z }
  ] })
  pushPipe({ id: 'pipe-cold-main', system: 'cold', diameter: 25, material: 'PPR', points: [
    { x: overheadTank.x, y: round3(plinth + 0.3), z: overheadTank.z },
    { x: pump.x, y: round3(plinth + 0.3), z: pump.z },
    { x: pump.x, y: pump.elevation, z: pump.z }
  ] })
  for (const fixture of fixtures) {
    if (fixture.hotCold === 'cold' || fixture.hotCold === 'both') {
      pushPipe({
        id: `pipe-cold-${fixture.id}`, system: 'cold', diameter: fixture.supplySize, material: 'PPR',
        points: [
          { x: overheadTank.x, y: round3((floorById.get(fixture.floorId)?.elevation ?? 0) + 2.5), z: overheadTank.z },
          { x: fixture.x, y: round3((floorById.get(fixture.floorId)?.elevation ?? 0) + 2.5), z: overheadTank.z },
          { x: fixture.x, y: fixture.elevation, z: fixture.z }
        ]
      })
    }
  }
  const heaterRoom = wetRoom
  const heaterPoint = heaterRoom ? roomCentre(heaterRoom) : { x: 1, z: 1 }
  pushPipe({ id: 'pipe-hot-riser', system: 'hot', diameter: 20, material: 'PPR', points: [
    { x: heaterPoint.x, y: round3((floorById.get(heaterRoom?.floorId)?.elevation ?? 0) + 1.5), z: heaterPoint.z },
    { x: overheadTank.x, y: round3(plinth + 0.5), z: overheadTank.z }
  ] })
  for (const fixture of fixtures) {
    if (fixture.hotCold === 'both') pushPipe({
      id: `pipe-hot-${fixture.id}`, system: 'hot', diameter: 15, material: 'PPR',
      points: [
        { x: heaterPoint.x, y: round3(fixture.elevation + 0.2), z: heaterPoint.z },
        { x: fixture.x, y: round3(fixture.elevation + 0.2), z: fixture.z },
        { x: fixture.x, y: fixture.elevation, z: fixture.z }
      ]
    })
  }
  // Soil stack and fixture drains.
  const stackTop = round3((topFloor?.elevation ?? 0) + project.building.floorHeight + 0.8)
  pushPipe({ id: 'pipe-soil-stack', system: 'soil', diameter: 100, material: 'uPVC', points: [
    { x: stackPoint.x, y: stackTop, z: stackPoint.z },
    { x: stackPoint.x, y: round3(sewerInvert), z: stackPoint.z }
  ], slopePercent: null })
  pushPipe({ id: 'pipe-vent-stack', system: 'vent', diameter: 50, material: 'uPVC', points: [
    { x: stackPoint.x, y: stackTop + 0.6, z: stackPoint.z },
    { x: stackPoint.x, y: round3((topFloor?.elevation ?? 0) + project.building.floorHeight), z: stackPoint.z }
  ] })
  for (const fixture of fixtures) {
    const floor = floorById.get(fixture.floorId)
    if (!floor) continue
    const isSoil = fixture.type === 'wc'
    const slope = isSoil ? DRAIN_SLOPE_PRESETS.soil100.slopePercent : DRAIN_SLOPE_PRESETS.waste75.slopePercent
    const start = round3(floor.elevation + 0.05)
    pushPipe({
      id: `pipe-drain-${fixture.id}`, system: isSoil ? 'soil' : 'waste', diameter: isSoil ? 100 : 75, material: 'uPVC',
      slopePercent: slope, invertStart: start, invertEnd: round3(start - (slope / 100) * Math.hypot(fixture.x - stackPoint.x, fixture.z - stackPoint.z)),
      points: [
        { x: fixture.x, y: start, z: fixture.z },
        { x: stackPoint.x, y: round3(start - (slope / 100) * Math.hypot(fixture.x - stackPoint.x, fixture.z - stackPoint.z)), z: stackPoint.z }
      ]
    })
  }
  for (let index = 0; index < manholes.length - 1; index += 1) {
    const from = manholes[index]
    const to = manholes[index + 1]
    pushPipe({
      id: `pipe-sewer-${from.id}-${to.id}`, system: 'soil', diameter: 150, material: 'uPVC',
      slopePercent: 1, invertStart: from.invertOut, invertEnd: to.invertIn,
      points: [{ x: from.x, y: from.invertOut, z: from.z }, { x: to.x, y: to.invertIn, z: to.z }]
    })
  }
  // Floor drains.
  const drains = []
  for (const room of rooms) {
    if (!WET_ROOMS.has(room.type)) continue
    const floor = floorById.get(room.floorId)
    const centre = roomCentre(room)
    drains.push({
      id: `drain-${room.id}`, roomId: room.id, x: round3(centre.x), z: round3(centre.z + 0.5),
      elevation: round3((floor?.elevation ?? 0) + 0.02), diameter: 50, slopePercent: 1.5,
      ifcType: 'IfcWasteTerminal'
    })
  }
  // Valves.
  const valves = [
    { id: 'valve-main', type: 'gate', x: overheadTank.x, z: overheadTank.z, elevation: overheadTank.elevation, size: 25, isolation: true, nonReturn: false, ifcType: 'IfcValve' },
    { id: 'valve-nrv', type: 'non-return', x: pump.x, z: pump.z, elevation: pump.elevation, size: 25, isolation: false, nonReturn: true, ifcType: 'IfcValve' }
  ]
  for (const room of rooms.filter(item => WET_ROOMS.has(item.type))) {
    const centre = roomCentre(room)
    const floor = floorById.get(room.floorId)
    valves.push({ id: `valve-${room.id}`, type: 'gate', x: centre.x, z: centre.z, elevation: round3((floor?.elevation ?? 0) + 1.4), size: 15, isolation: true, nonReturn: false, ifcType: 'IfcValve' })
  }
  // Water treatment.
  const treatment = settings.systems.treatment ? [
    { id: 'wt-filter', type: 'filtration', x: round3(overheadTank.x + 0.4), z: overheadTank.z, elevation: overheadTank.elevation, connectsTo: 'tank-overhead', ifcType: 'IfcFilter', note: 'Sand/cartridge filter at tank outlet.' },
    { id: 'wt-uv', type: 'uv', x: round3(overheadTank.x + 0.4), z: round3(overheadTank.z + 0.4), elevation: round3(overheadTank.elevation - 0.2), connectsTo: 'tank-overhead', ifcType: 'IfcFilter', note: 'UV disinfection after filtration.' },
    { id: 'wt-ro', type: 'ro', x: round3(heaterPoint.x + 0.4), z: round3(heaterPoint.z), elevation: round3((floorById.get(heaterRoom?.floorId)?.elevation ?? 0) + 0.9), connectsTo: 'kitchen-sink', ifcType: 'IfcFilter', note: 'RO drinking point at the kitchen sink; drain to floor drain.' }
  ] : []
  return {
    fixtures: [...fixtures, ...drawnFixtures], pipes, valves, tanks: [overheadTank, undergroundTank],
    manholes, drains, septic, treatment, pump,
    stack: { x: stackPoint.x, z: stackPoint.z, top: stackTop, invert: sewerInvert },
    heater: { id: 'heater-1', type: 'electric-storage', x: heaterPoint.x, z: heaterPoint.z, elevation: round3((floorById.get(heaterRoom?.floorId)?.elevation ?? 0) + 1.5), capacityL: 100, ifcType: 'IfcSpaceHeater' },
    sewerConnection: { x: round3(project.building.width / 2), z: round3(project.building.depth + 2.2), invert: round3(sewerInvert - 0.35) }
  }
}

// ---------------------------------------------------------------------------
// HVAC
// ---------------------------------------------------------------------------

function deriveHvac(project, rooms, levels, settings, previous) {
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  const climate = CLIMATE_PRESETS.find(item => item.id === settings.climate) ?? CLIMATE_PRESETS[0]
  const edits = previous.hvacEdits ?? {}
  const removed = new Set(previous.removedHvac ?? [])
  const equipment = []
  const sleeves = []
  const ducts = []
  const diffusers = []
  const pipes = []
  const wetRoom = rooms.find(room => room.type === 'bathroom')
  const wetPoint = wetRoom ? roomCentre(wetRoom) : null
  for (const room of rooms) {
    if (!AC_ROOMS.has(room.type) || room.netArea < 10) continue
    const floor = floorById.get(room.floorId)
    if (!floor) continue
    const bounds = roomBounds(room)
    const indoorId = `hvac-${room.id}`
    if (removed.has(indoorId)) continue
    const btu = Math.round(room.netArea * climate.acFactorBtuPerM2)
    const tons = Math.max(0.75, Math.round((btu / 12000) * 4) / 4)
    const isWest = bounds.minX < project.building.width / 2
    const outdoorX = isWest ? -0.4 : round3(project.building.width + 0.4)
    equipment.push({
      id: indoorId, mark: null, type: 'split-indoor', roomId: room.id, floorId: floor.id,
      x: round3((bounds.minX + bounds.maxX) / 2), z: round3(bounds.minZ + 0.1), elevation: round3(floor.elevation + 2.2),
      capacityBtu: btu, tons, circuitId: null,
      origin: 'derived', ifcType: 'IfcUnitaryEquipment', ...(edits[indoorId] ?? {})
    })
    const outdoorId = `hvac-out-${room.id}`
    equipment.push({
      id: outdoorId, mark: null, type: 'split-outdoor', roomId: room.id, floorId: floor.id,
      x: round3(outdoorX), z: round3((bounds.minZ + bounds.maxZ) / 2), elevation: round3((levels.find(level => level.id === 'level-plinth')?.elevation ?? -0.15) + 0.3),
      capacityBtu: btu, tons, circuitId: null,
      origin: 'derived', ifcType: 'IfcCondenser', ...(edits[outdoorId] ?? {})
    })
    sleeves.push({
      id: `sleeve-${room.id}`, roomId: room.id, diameter: 75, elevation: round3(floor.elevation + 2.2),
      x: isWest ? bounds.minX : bounds.maxX, z: round3((bounds.minZ + bounds.maxZ) / 2),
      firestop: true, ifcType: 'IfcBuildingElementProxy'
    })
    const indoorPoint = { x: round3((bounds.minX + bounds.maxX) / 2), z: round3(bounds.minZ + 0.1) }
    const outdoorPoint = { x: round3(outdoorX), z: round3((bounds.minZ + bounds.maxZ) / 2) }
    pipes.push({
      id: `pipe-refrigerant-${room.id}`, system: 'refrigerant', diameter: 10, material: 'copper',
      points: [
        { x: indoorPoint.x, y: round3(floor.elevation + 2.2), z: indoorPoint.z },
        { x: indoorPoint.x, y: round3(floor.elevation + 2.2), z: outdoorPoint.z },
        { x: outdoorPoint.x, y: round3(floor.elevation + 2.2), z: outdoorPoint.z },
        { x: outdoorPoint.x, y: 0.3, z: outdoorPoint.z }
      ], slopePercent: null, invertStart: null, invertEnd: null, ifcType: 'IfcPipeSegment'
    })
    const target = wetPoint ?? { x: indoorPoint.x, z: round3(bounds.maxZ + 0.3) }
    pipes.push({
      id: `pipe-condensate-${room.id}`, system: 'condensate', diameter: 25, material: 'uPVC',
      points: [
        { x: indoorPoint.x, y: round3(floor.elevation + 2.15), z: indoorPoint.z },
        { x: target.x, y: round3(floor.elevation + 0.05), z: target.z }
      ], slopePercent: 1, invertStart: round3(floor.elevation + 2.15), invertEnd: round3(floor.elevation + 0.05), ifcType: 'IfcPipeSegment'
    })
  }
  if (settings.hvacSystem === 'ducted') {
    const hall = rooms.find(room => room.type === 'hall') ?? rooms[0]
    const floor = hall ? floorById.get(hall.floorId) : null
    if (hall && floor) {
      const centre = roomCentre(hall)
      const ceiling = round3(floor.elevation + project.building.floorHeight - 0.45)
      ducts.push({
        id: 'duct-trunk', type: 'supply', shape: 'rectangular', width: 0.6, height: 0.3, diameter: null,
        cfm: round2(rooms.filter(room => room.floorId === floor.id).reduce((sum, room) => sum + room.netArea, 0) * 10 / 1.7),
        material: 'GI', insulation: 'data', points: [{ x: 0.5, y: ceiling, z: centre.z }, { x: round3(project.building.width - 0.5), y: ceiling, z: centre.z }],
        ifcType: 'IfcDuctSegment'
      })
      for (const room of rooms.filter(item => item.floorId === floor.id)) {
        const point = roomCentre(room)
        const cfm = round2(room.netArea * 10 / 1.7)
        diffusers.push({
          id: `diffuser-${room.id}`, roomId: room.id, x: point.x, z: point.z, elevation: ceiling,
          size: '300x150', cfm, ifcType: 'IfcAirTerminal'
        })
      }
    }
  }
  const drawnDucts = (previous.drawnDucts ?? []).filter(duct => !removed.has(duct.id))
  for (const duct of drawnDucts) ducts.push({ ...duct, ...(edits[duct.id] ?? {}) })
  const ventilation = rooms.filter(room => WET_ROOMS.has(room.type)).map(room => ({
    id: `vent-${room.id}`, roomId: room.id,
    type: room.type === 'kitchen' ? 'kitchen-exhaust' : 'bathroom-exhaust',
    cfm: room.type === 'kitchen' ? 300 : 80,
    note: room.type === 'kitchen' ? 'Kitchen hood 300 CFM (preset).' : 'Bathroom exhaust 80 CFM (preset).'
  }))
  return { equipment, ducts, diffusers, sleeves, ventilation, pipes }
}

// ---------------------------------------------------------------------------
// Gas
// ---------------------------------------------------------------------------

function deriveGas(project, rooms, levels, settings, previous) {
  if (settings.gasType === 'none') return { appliances: [], pipes: [], valves: [], cylinder: null }
  const kitchen = rooms.find(room => room.type === 'kitchen') ?? rooms[0]
  const bathroom = rooms.find(room => room.type === 'bathroom')
  const kitchenCentre = kitchen ? roomCentre(kitchen) : { x: 1, z: 1 }
  const cylinderX = kitchenCentre.x < project.building.width / 2 ? -0.4 : round3(project.building.width + 0.4)
  const cylinder = settings.gasType === 'lpg' ? {
    id: 'gas-cylinder', mark: null, x: cylinderX, z: kitchenCentre.z, elevation: 0.1,
    cylinders: 2, capacityKg: 11.8, regulator: true, ifcType: 'IfcTank', insideBuilding: cylinderX > 0 && cylinderX < project.building.width
  } : null
  const applianceDefs = []
  if (kitchen) applianceDefs.push({ id: `gas-hob-${kitchen.id}`, type: 'hob', roomId: kitchen.id, x: round3(kitchenCentre.x), z: round3(kitchenCentre.z - 0.3) })
  if (bathroom) applianceDefs.push({ id: `gas-geyser-${bathroom.id}`, type: 'geyser', roomId: bathroom.id, x: round3(bathroom ? roomCentre(bathroom).x : 1), z: round3(bathroom ? roomCentre(bathroom).z : 1) })
  const edits = previous.gasEdits ?? {}
  const removed = new Set(previous.removedGas ?? [])
  const appliances = applianceDefs.filter(item => !removed.has(item.id)).map(item => {
    const spec = GAS_APPLIANCE_TYPES.find(type => type.id === item.type)
    const floor = floorOf(project, rooms.find(room => room.id === item.roomId)?.floorId)
    return {
      ...item, mark: null, label: spec.label, loadKw: spec.loadKw, loadMj: round3(spec.loadKw * 3.6),
      elevation: round3((floor?.elevation ?? 0) + (item.type === 'hob' ? 0.9 : 1.4)),
      ifcType: spec.ifcType, note: 'Typical appliance input - check the nameplate.', ...(edits[item.id] ?? {})
    }
  })
  const pipes = []
  const start = cylinder ? { x: cylinder.x, z: cylinder.z } : { x: 0, z: 0 }
  for (const appliance of appliances) {
    pipes.push({
      id: `gas-pipe-${appliance.id}`, system: 'gas', diameter: 15, material: 'copper-coated MS',
      points: [
        { x: start.x, y: 0.4, z: start.z },
        { x: appliance.x, y: 0.4, z: start.z },
        { x: appliance.x, y: appliance.elevation, z: appliance.z }
      ], ifcType: 'IfcPipeSegment'
    })
  }
  const valves = [
    { id: 'gas-valve-main', type: 'shutoff', x: start.x, z: start.z, elevation: 0.4, size: 15, ifcType: 'IfcValve' },
    ...appliances.map(appliance => ({ id: `gas-valve-${appliance.id}`, type: 'appliance', x: appliance.x, z: appliance.z, elevation: appliance.elevation, size: 15, ifcType: 'IfcValve' }))
  ]
  return { appliances, pipes, valves, cylinder }
}

// ---------------------------------------------------------------------------
// Fire detection
// ---------------------------------------------------------------------------

function deriveFire(project, rooms, levels, settings, previous) {
  const edits = previous.fireEdits ?? {}
  const removed = new Set(previous.removedFire ?? [])
  const devices = []
  const floorById = new Map(project.building.floors.map(floor => [floor.id, floor]))
  for (const room of rooms) {
    const floor = floorById.get(room.floorId)
    if (!floor) continue
    const centre = roomCentre(room)
    const type = room.type === 'kitchen' ? 'heat' : room.type === 'bathroom' ? null : 'smoke'
    if (!type) continue
    const id = `fire-${room.id}`
    if (removed.has(id)) continue
    const spec = FIRE_DEVICE_TYPES.find(item => item.id === type)
    devices.push({
      id, mark: null, type, roomId: room.id, floorId: floor.id,
      x: centre.x, z: centre.z, elevation: round3(floor.elevation + 2.6),
      coverageRadius: 6, ifcType: spec.ifcType, origin: 'derived', ...(edits[id] ?? {})
    })
    if (room.type === 'kitchen') {
      const coId = `fire-co-${room.id}`
      if (!removed.has(coId)) devices.push({
        id: coId, mark: null, type: 'co', roomId: room.id, floorId: floor.id,
        x: round3(centre.x + 0.5), z: centre.z, elevation: round3(floor.elevation + 1.6),
        coverageRadius: 4, ifcType: 'IfcSensor', origin: 'derived', ...(edits[coId] ?? {})
      })
    }
  }
  const groundFloor = project.building.floors[0]
  const hall = rooms.find(room => room.type === 'hall' && room.floorId === groundFloor?.id) ?? rooms[0]
  const panelPoint = hall ? roomCentre(hall) : { x: 0.3, z: 0.3 }
  const panelId = 'fire-panel'
  if (!removed.has(panelId)) devices.push({
    id: panelId, mark: null, type: 'panel', roomId: hall?.id ?? null, floorId: groundFloor?.id,
    x: round3(panelPoint.x), z: round3(panelPoint.z), elevation: round3((groundFloor?.elevation ?? 0) + 1.5),
    coverageRadius: 0, ifcType: 'IfcAlarm', origin: 'derived', ...(edits[panelId] ?? {})
  })
  const bellId = 'fire-bell'
  if (!removed.has(bellId)) devices.push({
    id: bellId, mark: null, type: 'bell', roomId: null, floorId: groundFloor?.id,
    x: round3(project.building.width / 2), z: -0.3, elevation: round3((groundFloor?.elevation ?? 0) + 2.4),
    coverageRadius: 0, ifcType: 'IfcAlarm', origin: 'derived', ...(edits[bellId] ?? {})
  })
  const extinguishers = []
  const kitchen = rooms.find(room => room.type === 'kitchen')
  if (kitchen && !removed.has('fe-kitchen')) extinguishers.push({
    id: 'fe-kitchen', mark: null, type: 'extinguisher', roomId: kitchen.id,
    x: round3(roomCentre(kitchen).x), z: round3(roomCentre(kitchen).z + 0.4), elevation: round3((floorById.get(kitchen.floorId)?.elevation ?? 0) + 0.9),
    ifcType: 'IfcFireSuppressionTerminal'
  })
  if (hall && !removed.has('fe-sand')) extinguishers.push({
    id: 'fe-sand', mark: null, type: 'sand-bucket', roomId: hall.id,
    x: round3(panelPoint.x + 0.4), z: round3(panelPoint.z + 0.4), elevation: round3((groundFloor?.elevation ?? 0) + 0.3),
    ifcType: 'IfcFireSuppressionTerminal'
  })
  return { devices, extinguishers }
}

// ---------------------------------------------------------------------------
// Solar
// ---------------------------------------------------------------------------

function deriveSolar(project, electrical, levels, settings, previous) {
  const edits = previous.solarEdits ?? {}
  const connectedKw = round2(electrical.circuits.reduce((sum, circuit) => sum + circuit.connectedLoad, 0) / 1000)
  const targetKwp = round2(Math.max(0.55, connectedKw * settings.solarFraction))
  const panelWatt = 550
  const panels = Math.max(1, Math.ceil((targetKwp * 1000) / panelWatt))
  const kwp = round2((panels * panelWatt) / 1000)
  const climate = CLIMATE_PRESETS.find(item => item.id === settings.climate) ?? CLIMATE_PRESETS[0]
  const peakSunHours = Number(settings.peakSunHours) || climate.peakSunHours
  const roofLevel = levels.find(level => level.kind === 'solar')?.elevation ?? 6
  const db = electrical.panels[0]
  const pvArray = {
    id: 'pv-array-1', mark: null, panels, wattPerPanel: panelWatt, kwp,
    area: round2(panels * 2.58), tilt: edits.tilt ?? 30, azimuth: edits.azimuth ?? 180,
    x: round3(project.building.width / 2), z: round3(project.building.depth / 2), elevation: roofLevel,
    peakSunHours, yieldKwhDay: solarYield({ kwp, peakSunHours, derate: 0.8 }),
    ifcType: 'IfcSolarDevice',
    formula: 'kWh/day = kWp x peak sun hours x 0.8 derate'
  }
  const inverter = {
    id: 'inverter-1', mark: null, kw: Math.max(0.6, round2(kwp * 0.9)),
    x: db ? round3(db.x + 0.3) : 0.5, z: db ? db.z : 0.5, elevation: db ? db.elevation : 1.5,
    dbId: db?.id ?? null, ifcType: 'IfcElectricGenerator'
  }
  const waterHeaters = settings.systems.solar ? [{
    id: 'solar-thermal-1', mark: null, type: 'solar-hot-water',
    collectorArea: edits.collectorArea ?? 4, tankL: edits.tankL ?? 200,
    x: round3(project.building.width / 2 + 1), z: round3(project.building.depth / 2 + 1), elevation: roofLevel,
    ifcType: 'IfcSolarDevice', note: 'Collector and tank are schematic; freeze protection not modelled.'
  }] : []
  return { pvArrays: [pvArray], inverters: [inverter], waterHeaters }
}

// ---------------------------------------------------------------------------
// Shafts
// ---------------------------------------------------------------------------

function deriveShafts(project, plumbing, electrical, levels, settings, previous) {
  if (!settings.systems.shafts) return []
  const edits = previous.shaftEdits ?? {}
  const removed = new Set(previous.removedShafts ?? [])
  const floors = project.building.floors
  const shafts = []
  const plumbingShaftId = 'shaft-plumbing'
  if (!removed.has(plumbingShaftId)) shafts.push({
    id: plumbingShaftId, mark: null, type: 'plumbing',
    x: plumbing.stack.x, z: plumbing.stack.z, width: 0.6, depth: 0.6,
    fromLevelId: 'level-top-of-footing', toLevelId: 'level-roof',
    floorsServed: floors.map(floor => floor.id), fireRating: null, accessPanel: true,
    cutsSlab: true, ifcType: 'IfcSpace', ...(edits[plumbingShaftId] ?? {})
  })
  const db = electrical.panels[0]
  if (db && !removed.has('shaft-electrical')) shafts.push({
    id: 'shaft-electrical', mark: null, type: 'electrical',
    x: round3(db.x + 0.5), z: round3(db.z + 0.5), width: 0.3, depth: 0.4,
    fromLevelId: 'level-plinth', toLevelId: 'level-roof',
    floorsServed: floors.map(floor => floor.id), fireRating: null, accessPanel: true,
    cutsSlab: true, ifcType: 'IfcSpace', ...(edits['shaft-electrical'] ?? {})
  })
  for (const drawn of (previous.drawnShafts ?? []).filter(shaft => !removed.has(shaft.id))) {
    shafts.push({ ...drawn, ...(edits[drawn.id] ?? {}) })
  }
  return shafts
}

// ---------------------------------------------------------------------------
// Coordination clashes
// ---------------------------------------------------------------------------

function detectClashes({ project, shafts, plumbing, hvac, gas, electrical }) {
  const clashes = []
  const columns = project.struct?.columns ?? []
  const beams = project.struct?.beams ?? []
  const footings = project.struct?.footings ?? []
  const seen = new Set()
  const push = (aId, aType, bId, bType, severity, point, message, suggestion) => {
    const key = `${aId}|${bId}|${severity}`
    if (seen.has(key)) return
    seen.add(key)
    clashes.push({
      id: `clash-${clashes.length + 1}`, aId, aType, bId, bType, severity,
      point: { x: round3(point.x), y: round3(point.y ?? 0), z: round3(point.z) },
      message, suggestion
    })
  }
  for (const shaft of shafts) {
    for (const column of columns) {
      if (Math.abs(shaft.x - column.x) < shaft.width / 2 + column.width / 2 && Math.abs(shaft.z - column.z) < shaft.depth / 2 + column.depth / 2) {
        push(shaft.id, 'shaft', column.id, 'column', 'error', { x: shaft.x, z: shaft.z }, `Shaft ${shaft.id} passes through column ${column.mark}.`, 'Move the shaft clear of the column.')
      }
    }
  }
  const verticalSegments = []
  const horizontalSegments = []
  for (const pipe of [...plumbing.pipes, ...hvac.ducts.map(duct => ({ ...duct, diameter: duct.diameter ?? Math.max(duct.width, duct.height) * 1000 })), ...gas.pipes]) {
    for (let index = 0; index < pipe.points.length - 1; index += 1) {
      const a = pipe.points[index]
      const b = pipe.points[index + 1]
      const segment = { a, b, element: pipe }
      if (Math.abs(a.x - b.x) < 0.01 && Math.abs(a.z - b.z) < 0.01) verticalSegments.push(segment)
      else horizontalSegments.push(segment)
    }
  }
  for (const segment of verticalSegments) {
    for (const column of columns) {
      if (Math.abs(segment.a.x - column.x) < column.width / 2 + 0.05 && Math.abs(segment.a.z - column.z) < column.depth / 2 + 0.05) {
        push(segment.element.id, segment.element.system ?? 'service', column.id, 'column', 'error', { x: segment.a.x, z: segment.a.z }, `Riser ${segment.element.id} passes through column ${column.mark}.`, 'Shift the riser or provide a designed sleeve.')
      }
    }
  }
  for (const segment of horizontalSegments) {
    const elevation = segment.a.y
    for (const beam of beams) {
      if (Math.abs(beam.elevation - beam.depth / 2 - elevation) > beam.depth / 2 + 0.12) continue
      const distance = distanceToSegment(
        { x: (segment.a.x + segment.b.x) / 2, z: (segment.a.z + segment.b.z) / 2 },
        { x: beam.points[0].x, z: beam.points[0].z },
        { x: beam.points[1].x, z: beam.points[1].z }
      )
      if (distance < beam.width / 2 + 0.08) {
        push(segment.element.id, segment.element.system ?? 'service', beam.id, 'beam', 'warning', { x: (segment.a.x + segment.b.x) / 2, y: elevation, z: (segment.a.z + segment.b.z) / 2 }, `${segment.element.id} runs through beam ${beam.mark} at ${elevation} m.`, 'Lower the route below the beam soffit or use a sleeve.')
      }
    }
  }
  // Gas versus electrical proximity.
  const gasSegments = gas.pipes.flatMap(pipe => pipe.points.slice(0, -1).map((point, index) => ({ a: point, b: pipe.points[index + 1], element: pipe })))
  const electricalSegments = (electrical.routes ?? []).flatMap(route => route.points.slice(0, -1).map((point, index) => ({ a: point, b: route.points[index + 1], element: route })))
  for (const gasSegment of gasSegments) {
    for (const electricalSegment of electricalSegments) {
      const hit = segmentIntersection(gasSegment.a, gasSegment.b, electricalSegment.a, electricalSegment.b)
      if (hit) {
        push(gasSegment.element.id, 'gas-pipe', electricalSegment.element.id, 'electrical-route', 'warning', { x: hit.x, z: hit.z }, 'Gas pipe crosses an electrical route.', 'Keep gas and electrical routes separated by at least 300 mm.')
      }
    }
  }
  // Manholes and tanks against footings.
  for (const manhole of plumbing.manholes) {
    for (const footing of footings) {
      const column = columns.find(item => item.id === footing.columnId)
      if (!column) continue
      if (Math.abs(manhole.x - column.x) < footing.length / 2 && Math.abs(manhole.z - column.z) < footing.width / 2) {
        push(manhole.id, 'manhole', footing.id, 'footing', 'error', { x: manhole.x, z: manhole.z }, `Manhole ${manhole.id} sits on footing ${footing.mark}.`, 'Move the manhole clear of the footing.')
      }
    }
  }
  // Shaft outside the building footprint.
  for (const shaft of shafts) {
    if (shaft.x < 0 || shaft.z < 0 || shaft.x > project.building.width || shaft.z > project.building.depth) {
      push(shaft.id, 'shaft', 'building', 'building', 'warning', { x: shaft.x, z: shaft.z }, `Shaft ${shaft.id} is outside the building footprint.`, 'Move it inside the plan.')
    }
  }
  return clashes
}

// ---------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------

function collectChecks({ project, settings, electrical, plumbing, hvac, gas, fire, solar, shafts, clashes, levels }) {
  const checks = []
  const push = (id, code, status, title, message, extra = {}) => checks.push({
    id, code, status, title, message,
    severity: extra.severity ?? (status === 'FAIL' ? 'error' : status === 'WARN' || status === 'NOT CHECKED' ? 'warning' : 'info'),
    formula: extra.formula ?? null, inputs: extra.inputs ?? {}, fix: extra.fix ?? null, elementId: extra.elementId ?? null
  })
  for (const circuit of electrical.circuits) {
    const load = circuit.current
    const status = circuit.breaker >= load ? 'OK' : 'FAIL'
    push(`chk-circuit-${circuit.id}`, 'CIRCUIT_BREAKER', status, `${circuit.name} breaker`,
      status === 'OK' ? `${circuit.breaker} A breaker covers ${load} A (diversified ${circuit.diversifiedLoad} W).`
        : `${circuit.breaker} A breaker is below the ${load} A load current.`,
      { formula: circuit.formula, inputs: { breaker: circuit.breaker, current: load, diversifiedLoad: circuit.diversifiedLoad }, fix: 'Reduce the load or use a larger circuit.', elementId: circuit.id })
  }
  for (const panel of electrical.panels) {
    const ownCircuits = electrical.circuits.filter(circuit => circuit.panelId === panel.id)
    const total = round3(ownCircuits.reduce((sum, circuit) => sum + circuit.diversifiedLoad, 0))
    const amps = round3(total / settings.voltage)
    const status = panel.mainBreaker >= amps ? 'OK' : 'FAIL'
    push(`chk-panel-${panel.id}`, 'PANEL_MAIN', status, `${panel.name} main`,
      status === 'OK' ? `Main ${panel.mainBreaker} A covers ${amps} A diversified.` : `Main ${panel.mainBreaker} A is below ${amps} A diversified.`,
      { formula: 'I = diversified load / voltage', inputs: { diversifiedW: total, amps, mainBreaker: panel.mainBreaker }, fix: 'Re-balance circuits or use a larger main.', elementId: panel.id })
  }
  if (settings.voltageDropEnabled) {
    for (const circuit of electrical.circuits) {
      const route = electrical.routes.find(item => item.circuitId === circuit.id)
      const length = route?.length ?? 0
      const area = Number(circuit.wire) || 0
      const current = Number(circuit.current) || 0
      const rho = Number(settings.resistivity) || 0.0175
      if (!(length > 0) || !(area > 0) || !(current > 0)) {
        push(`chk-vdrop-${circuit.id}`, 'VOLTAGE_DROP', 'NOT CHECKED', `${circuit.name} voltage drop`, 'Route length, wire size or current is missing.', { elementId: circuit.id })
        continue
      }
      const drop = round3((2 * length * current * rho) / area)
      const percent = round3((drop / settings.voltage) * 100)
      const status = percent <= 3 ? 'OK' : percent <= 5 ? 'WARN' : 'FAIL'
      push(`chk-vdrop-${circuit.id}`, 'VOLTAGE_DROP', status, `${circuit.name} voltage drop`,
        `${percent}% drop over ${length} m at ${current} A with ${area} mm² (limit 3%).`,
        { formula: 'Vdrop = 2 x L x I x rho / A; percent = Vdrop / V x 100', inputs: { length, current, area, rho, drop, percent }, fix: 'Increase the wire size or shorten the run.', elementId: circuit.id })
    }
  }
  if (electrical.devices.length > 0 && !electrical.devices.some(device => device.type === 'earth')) {
    push('chk-earthing', 'EARTHING', 'NOT CHECKED', 'Earthing point', 'No earthing point is modelled. Earthing and bonding must be designed and tested by a licensed electrician.', { fix: 'Add an earthing point and get it tested.' })
  }
  for (const pipe of plumbing.pipes.filter(item => ['soil', 'waste'].includes(item.system))) {
    const slope = pipe.slopePercent == null ? null : Number(pipe.slopePercent)
    const status = slope == null ? 'SCHEMATIC' : slope <= 0 ? 'FAIL' : slope < 1 ? 'WARN' : 'OK'
    push(`chk-slope-${pipe.id}`, 'DRAIN_SLOPE', status, `${pipe.id} slope`,
      status === 'OK' ? `Slope ${slope}% is within the preset range.` : status === 'WARN' ? `Slope ${slope}% is shallow; check the minimum fall.` : status === 'FAIL' ? 'Slope is zero or negative - the drain will not flow.' : 'Slope is not modelled for this segment.',
      { formula: 'self-cleansing fall 1:40 to 1:100 for 75-100 mm drains', inputs: { diameter: pipe.diameter, slopePercent: slope }, fix: 'Increase the fall or shorten the run.', elementId: pipe.id })
  }
  if (plumbing.fixtures.length > 0 && !plumbing.pipes.some(pipe => pipe.system === 'vent')) {
    push('chk-vent', 'VENT_MISSING', 'WARN', 'No vent path', 'Fixtures need a vent path or air admittance valve to stop trap siphonage.', { fix: 'Add a vent stack or AAV.' })
  }
  const estimatedTank = tankCapacityLitres({ persons: settings.persons ?? 4, storageDays: settings.storageDays })
  const tank = plumbing.tanks.find(item => item.type === 'overhead')
  push('chk-tank', 'TANK_CAPACITY', tank && tank.capacityL >= estimatedTank ? 'OK' : 'WARN', 'Overhead tank capacity',
    `Provided ${tank?.capacityL ?? 0} L against an estimate of ${estimatedTank} L (persons x 135 L/day x ${settings.storageDays} days).`,
    { formula: 'capacity = persons x 135 L/day x storage days', inputs: { persons: settings.persons ?? 4, storageDays: settings.storageDays, provided: tank?.capacityL ?? 0 }, fix: 'Increase the tank capacity.' })
  if (plumbing.septic) {
    push('chk-septic', 'SEPTIC_SCHEMATIC', 'SCHEMATIC', 'Septic tank is schematic',
      `Suggested volume ${plumbing.septic.volumeL} L. Septic design requires site, soil and percolation tests.`,
      { formula: 'persons x 90 L/day x retention days x 2 (schematic)', inputs: { persons: settings.persons ?? 4, retentionDays: settings.septicRetentionDays }, fix: 'Get a septic design from a specialist.' })
  }
  for (const unit of hvac.equipment.filter(item => item.type === 'split-indoor')) {
    push(`chk-hvac-${unit.id}`, 'HVAC_CAPACITY', 'SCHEMATIC', `${unit.mark ?? unit.id} capacity`,
      `${unit.capacityBtu} BTU (${unit.tons} ton) from area x ${CLIMATE_PRESETS.find(item => item.id === settings.climate)?.acFactorBtuPerM2 ?? 135} BTU/m². A heat-load calculation is required.`,
      { formula: 'BTU = room area x climate factor (rough rule of thumb)', inputs: { area: unit.roomId, capacityBtu: unit.capacityBtu }, fix: 'Get a room-by-room heat load from an HVAC engineer.' })
  }
  if (gas.cylinder && gas.cylinder.insideBuilding) {
    push('chk-gas-cylinder', 'GAS_CYLINDER_LOCATION', 'FAIL', 'Gas cylinder inside the building',
      'LPG cylinders must be outside in a ventilated position, away from drains and ignition sources.', { fix: 'Move the cylinder outside.' })
  }
  if (gas.appliances.length > 0 && !fire.devices.some(device => device.type === 'co')) {
    push('chk-gas-detector', 'GAS_DETECTOR', 'WARN', 'No gas / CO detector', 'A gas appliance is modelled without a CO detector nearby.', { fix: 'Add a CO detector.' })
  }
  for (const room of project.arch?.rooms ?? []) {
    if (room.type === 'bathroom' || room.type === 'storage') continue
    const centre = roomCentre(room)
    const covered = fire.devices.some(device => device.type !== 'panel' && Math.hypot(device.x - centre.x, device.z - centre.z) <= 6)
    if (!covered) {
      push(`chk-fire-${room.id}`, 'FIRE_COVERAGE', 'WARN', `No fire detector covers ${room.name}`, 'Place a smoke detector within 6 m of the room centre.', { fix: 'Add a detector in or near the room.' })
    }
  }
  const pv = solar.pvArrays[0]
  if (pv) {
    push('chk-solar', 'SOLAR_YIELD', 'SCHEMATIC', 'Solar yield estimate',
      `${pv.kwp} kWp x ${pv.peakSunHours} h x 0.8 = ${pv.yieldKwhDay} kWh/day (estimate). Inverter, protection and net metering require an engineer.`,
      { formula: pv.formula, inputs: { kwp: pv.kwp, peakSunHours: pv.peakSunHours } })
  }
  for (const shaft of shafts) {
    const status = shaft.x >= 0 && shaft.z >= 0 && shaft.x <= project.building.width && shaft.z <= project.building.depth ? 'OK' : 'WARN'
    push(`chk-shaft-${shaft.id}`, 'SHAFT_POSITION', status, `${shaft.type} shaft`,
      status === 'OK' ? `Shaft ${shaft.id} is inside the footprint and serves ${shaft.floorsServed.length} floors.` : `Shaft ${shaft.id} is outside the footprint.`,
      { fix: 'Move the shaft inside the building.' })
  }
  const hardClashes = clashes.filter(clash => clash.severity === 'error')
  push('chk-clashes', 'CLASH_SUMMARY', hardClashes.length > 0 ? 'FAIL' : clashes.length > 0 ? 'WARN' : 'OK', 'Service coordination',
    hardClashes.length > 0 ? `${hardClashes.length} hard clashes and ${clashes.length - hardClashes.length} clearance warnings.` : `${clashes.length} clearance warnings.`,
    { fix: 'Move the services or provide designed sleeves / openings.' })
  if (!settings.systems.electrical) push('chk-sys-elec', 'SYSTEM_OFF', 'NOT CHECKED', 'Electrical is off', 'Electrical is switched off and excluded from quantities.')
  if (!settings.systems.plumbing) push('chk-sys-plumb', 'SYSTEM_OFF', 'NOT CHECKED', 'Plumbing is off', 'Plumbing is switched off and excluded from quantities.')
  if (!settings.systems.hvac) push('chk-sys-hvac', 'SYSTEM_OFF', 'NOT CHECKED', 'HVAC is off', 'HVAC is switched off and excluded from quantities.')
  if (!settings.systems.gas) push('chk-sys-gas', 'SYSTEM_OFF', 'NOT CHECKED', 'Gas is off', 'Gas is switched off and excluded from quantities.')
  if (!settings.systems.fire) push('chk-sys-fire', 'SYSTEM_OFF', 'NOT CHECKED', 'Fire detection is off', 'Fire detection is switched off and excluded from quantities.')
  if (!settings.systems.solar) push('chk-sys-solar', 'SYSTEM_OFF', 'NOT CHECKED', 'Solar is off', 'Solar is switched off and excluded from quantities.')
  return checks
}

// ---------------------------------------------------------------------------
// Derivation
// ---------------------------------------------------------------------------

export function hashMepSource(project) {
  const source = {
    rooms: project.arch?.rooms?.map(room => [room.id, room.type, room.netArea]) ?? [],
    fixtures: project.arch?.fixtures?.map(fixture => fixture.id) ?? [],
    floors: project.building.floors.map(floor => [floor.id, floor.elevation]),
    settings: project.mep?.settings ?? null
  }
  let hash = 2166136261
  const text = JSON.stringify(source)
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

export function deriveMep(project) {
  const previous = project.mep ?? {}
  const settings = defaultMepSettings(previous)
  const levels = mepLevels(project, settings)
  const rooms = project.arch?.rooms ?? []
  const electrical = deriveElectrical(project, rooms, levels, settings, previous)
  const plumbing = derivePlumbing(project, rooms, levels, settings, previous)
  const hvac = deriveHvac(project, rooms, levels, settings, previous)
  plumbing.pipes.push(...hvac.pipes)
  const gas = deriveGas(project, rooms, levels, settings, previous)
  const fire = deriveFire(project, rooms, levels, settings, previous)
  const solar = deriveSolar(project, electrical, levels, settings, previous)
  const shafts = deriveShafts(project, plumbing, electrical, levels, settings, previous)
  const clashes = detectClashes({ project, shafts, plumbing, hvac, gas, electrical })

  // Stable marks per collection.
  let markState = { marks: previous.marks ?? {}, counters: previous.markCounters ?? {} }
  const applyMarks = (kind, prefix, elements) => {
    const result = allocateMarks({ marks: markState.marks, markCounters: markState.counters }, kind, prefix, elements.map(item => item.id))
    markState = { marks: { ...markState.marks, [kind]: result.marks }, counters: result.counters }
    for (const element of elements) element.mark = result.marks[element.id]
  }
  const byPrefix = (type) => ELECTRICAL_DEVICE_TYPES.find(item => item.id === type)?.prefix ?? 'E-DV'
  const deviceGroups = new Map()
  for (const device of electrical.devices) {
    const prefix = byPrefix(device.type)
    if (!deviceGroups.has(prefix)) deviceGroups.set(prefix, [])
    deviceGroups.get(prefix).push(device)
  }
  for (const [prefix, items] of deviceGroups) applyMarks(`device-${prefix}`, prefix, items)
  applyMarks('panel', 'E-DB', electrical.panels)
  const plumbingPrefix = (type) => PLUMBING_FIXTURE_TYPES.find(item => item.id === type)?.prefix ?? 'P-FX'
  for (const type of [...new Set(plumbing.fixtures.map(fixture => fixture.type))]) {
    applyMarks(`fixture-${type}`, plumbingPrefix(type), plumbing.fixtures.filter(fixture => fixture.type === type))
  }
  applyMarks('tank', 'P-TK', plumbing.tanks)
  applyMarks('pump', 'P-PM', [plumbing.pump])
  applyMarks('water-pipe', 'PL-W', plumbing.pipes.filter(pipe => pipe.system === 'cold' || pipe.system === 'hot'))
  applyMarks('drain-pipe', 'PL-D', plumbing.pipes.filter(pipe => ['soil', 'waste', 'vent'].includes(pipe.system)))
  applyMarks('manhole', 'MH', plumbing.manholes)
  applyMarks('hvac', 'AC', hvac.equipment.filter(unit => unit.type === 'split-indoor'))
  applyMarks('hvac-out', 'AC-O', hvac.equipment.filter(unit => unit.type === 'split-outdoor'))
  applyMarks('duct', 'AD', hvac.ducts)
  for (const type of [...new Set(gas.appliances.map(appliance => appliance.type))]) {
    applyMarks(`gas-${type}`, type === 'hob' ? 'G-HB' : type === 'oven' ? 'G-OV' : 'G-GY', gas.appliances.filter(appliance => appliance.type === type))
  }
  const fireGroups = new Map()
  for (const device of fire.devices) {
    const prefix = FIRE_DEVICE_TYPES.find(item => item.id === device.type)?.prefix ?? 'FD'
    if (!fireGroups.has(prefix)) fireGroups.set(prefix, [])
    fireGroups.get(prefix).push(device)
  }
  for (const [prefix, items] of fireGroups) applyMarks(`fire-${prefix}`, prefix, items)
  applyMarks('extinguisher', 'FE', fire.extinguishers)
  applyMarks('solar', 'PV', solar.pvArrays)
  applyMarks('inverter', 'INV', solar.inverters)
  applyMarks('solar-thermal', 'SWH', solar.waterHeaters)
  applyMarks('shaft', 'SH', shafts)

  const checks = collectChecks({ project, settings, electrical, plumbing, hvac, gas, fire, solar, shafts, clashes, levels })
  const persons = settings.persons ?? personCount(project)
  return {
    version: MEP_MODEL_VERSION,
    sourceHash: hashMepSource(project),
    disclaimer: MEP_DISCLAIMER,
    settings: { ...settings, persons },
    levels,
    electrical, plumbing, hvac, gas, fire, solar, shafts, clashes, checks,
    assumptions: [
      MEP_DISCLAIMER,
      'Device counts follow room-type templates; positions are schematic and must be set out by an MEP engineer.',
      'Circuits, breakers and wire sizes are suggestions from connected load; voltage drop, fault level and protection coordination are not checked.',
      'Pipe sizes are suggestions from fixture units, not hydraulic calculations.',
      'Drain slopes use the preset fall; invert levels are schematic.',
      'Septic, solar and HVAC capacities are rule-of-thumb estimates only.'
    ],
    marks: markState.marks,
    markCounters: markState.counters,
    deviceEdits: previous.deviceEdits ?? {},
    removedDevices: previous.removedDevices ?? [],
    drawnDevices: previous.drawnDevices ?? [],
    circuitEdits: previous.circuitEdits ?? {},
    panelEdits: previous.panelEdits ?? {},
    fixtureEdits: previous.fixtureEdits ?? {},
    removedFixtures: previous.removedFixtures ?? [],
    drawnFixtures: previous.drawnFixtures ?? [],
    pipeEdits: previous.pipeEdits ?? {},
    removedPipes: previous.removedPipes ?? [],
    tankEdits: previous.tankEdits ?? {},
    manholeEdits: previous.manholeEdits ?? {},
    removedManholes: previous.removedManholes ?? [],
    hvacEdits: previous.hvacEdits ?? {},
    removedHvac: previous.removedHvac ?? [],
    drawnDucts: previous.drawnDucts ?? [],
    gasEdits: previous.gasEdits ?? {},
    removedGas: previous.removedGas ?? [],
    fireEdits: previous.fireEdits ?? {},
    removedFire: previous.removedFire ?? [],
    solarEdits: previous.solarEdits ?? {},
    shaftEdits: previous.shaftEdits ?? {},
    removedShafts: previous.removedShafts ?? [],
    drawnShafts: previous.drawnShafts ?? []
  }
}

export function withMep(project) {
  project.mep = deriveMep(project)
  return project
}
