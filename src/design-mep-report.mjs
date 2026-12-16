// MEP schedules, quantities, and DXF / IFC / glTF export hooks.
// DXF is a real R12 ASCII drawing; IFC and glTF are hooks, not certified files.

import { MEP_DISCLAIMER, MEP_LAYERS } from './design-mep.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000
const round2 = value => Math.round((Number(value) || 0) * 100) / 100

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csv(rows) {
  return rows.map(row => row.map(csvCell).join(',')).join('\n')
}

function planLength(points) {
  let total = 0
  for (let index = 0; index < points.length - 1; index += 1) {
    total += Math.hypot(points[index + 1].x - points[index].x, points[index + 1].z - points[index].z)
  }
  return round3(total)
}

function length3D(points) {
  let total = 0
  for (let index = 0; index < points.length - 1; index += 1) {
    total += Math.hypot(
      points[index + 1].x - points[index].x,
      (points[index + 1].y ?? 0) - (points[index].y ?? 0),
      points[index + 1].z - points[index].z
    )
  }
  return round3(total)
}

function statusCounts(checks) {
  const counts = { ok: 0, warn: 0, fail: 0, notChecked: 0, schematic: 0 }
  for (const item of checks) {
    if (item.status === 'OK') counts.ok += 1
    else if (item.status === 'WARN') counts.warn += 1
    else if (item.status === 'FAIL') counts.fail += 1
    else if (item.status === 'SCHEMATIC') counts.schematic += 1
    else counts.notChecked += 1
  }
  return counts
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

export function mepSchedules(project) {
  const mep = project.mep
  if (!mep) return {}
  const floorName = id => project.building.floors.find(floor => floor.id === id)?.name ?? '-'
  const roomName = id => project.arch?.rooms.find(room => room.id === id)?.name ?? '-'
  return {
    electricalDevices: mep.electrical.devices.map(device => ({
      mark: device.mark, type: device.label, room: roomName(device.roomId), floor: floorName(device.floorId),
      height: device.mountingHeight, watts: device.watts, circuit: device.circuitId ?? '-', ip: device.ipRating ?? '-'
    })),
    circuits: mep.electrical.circuits.map(circuit => ({
      name: circuit.name, type: circuit.type, breaker: circuit.breaker, wire: circuit.wire,
      connected: circuit.connectedLoad, demand: circuit.demandLoad, diversified: circuit.diversifiedLoad,
      current: circuit.current, points: circuit.deviceIds.length
    })),
    panels: mep.electrical.panels.map(panel => ({
      name: panel.name, main: panel.mainBreaker, incoming: panel.incomingWire, phases: panel.phases,
      circuits: mep.electrical.circuits.filter(circuit => circuit.panelId === panel.id).length
    })),
    lighting: mep.electrical.devices.filter(device => device.type === 'light').map(device => ({
      mark: device.mark, room: roomName(device.roomId), watts: device.watts, height: device.mountingHeight
    })),
    plumbingFixtures: mep.plumbing.fixtures.map(fixture => ({
      mark: fixture.mark, type: fixture.label, room: roomName(fixture.roomId),
      units: fixture.fixtureUnits, hotCold: fixture.hotCold, size: fixture.supplySize
    })),
    pipes: mep.plumbing.pipes.map(pipe => ({
      mark: pipe.mark, system: pipe.system, diameter: pipe.diameter, material: pipe.material,
      length: length3D(pipe.points), slope: pipe.slopePercent ?? '-'
    })),
    valves: mep.plumbing.valves.map(valve => ({ id: valve.id, type: valve.type, size: valve.size, isolation: valve.isolation, nonReturn: valve.nonReturn })),
    manholes: mep.plumbing.manholes.map(manhole => ({ mark: manhole.mark, size: manhole.size, invertIn: manhole.invertIn, invertOut: manhole.invertOut, depth: manhole.depth })),
    hvac: mep.hvac.equipment.map(unit => ({ mark: unit.mark, type: unit.type, room: roomName(unit.roomId), btu: unit.capacityBtu, tons: unit.tons })),
    gas: mep.gas.appliances.map(appliance => ({ mark: appliance.mark, type: appliance.label, kw: appliance.loadKw, mj: appliance.loadMj })),
    solar: mep.solar.pvArrays.map(array => ({ mark: array.mark, panels: array.panels, kwp: array.kwp, tilt: array.tilt, azimuth: array.azimuth, yieldDay: array.yieldKwhDay })),
    fire: mep.fire.devices.map(device => ({ mark: device.mark, type: device.type, room: roomName(device.roomId), radius: device.coverageRadius })),
    shafts: mep.shafts.map(shaft => ({ mark: shaft.mark, type: shaft.type, size: `${Math.round(shaft.width * 1000)}x${Math.round(shaft.depth * 1000)}`, x: shaft.x, z: shaft.z, floors: shaft.floorsServed.length }))
  }
}

export function mepScheduleCsv(project, kind) {
  const schedules = mepSchedules(project)
  const rows = schedules[kind]
  if (!rows) throw new RangeError(`Unknown MEP schedule "${kind}".`)
  if (rows.length === 0) return 'No MEP elements of this type.'
  const headers = Object.keys(rows[0])
  return csv([headers, ...rows.map(row => headers.map(header => row[header]))])
}

// ---------------------------------------------------------------------------
// Quantities
// ---------------------------------------------------------------------------

export function mepQuantityTakeoff(project) {
  const mep = project.mep
  if (!mep) return null
  const settings = mep.settings
  const points = {}
  for (const device of mep.electrical.devices) points[device.type] = (points[device.type] ?? 0) + 1
  const cableByType = {}
  let conduitM = 0
  for (const route of mep.electrical.routes) {
    const spurM = (route.deviceCount ?? 0) * 3
    const cable = round3((length3D(route.points) + spurM) * (1 + settings.cableWastagePercent / 100))
    cableByType[route.type] = round3((cableByType[route.type] ?? 0) + cable)
    conduitM = round3(conduitM + length3D(route.points) + spurM)
  }
  const pipeBySystem = {}
  for (const pipe of mep.plumbing.pipes) {
    const key = `${pipe.system}-${pipe.diameter}`
    pipeBySystem[key] = round3((pipeBySystem[key] ?? 0) + length3D(pipe.points) * (1 + settings.wastagePercent / 100))
  }
  let ductLength = 0
  let ductArea = 0
  for (const duct of mep.hvac.ducts) {
    const length = planLength(duct.points)
    ductLength = round3(ductLength + length)
    ductArea = round3(ductArea + length * 2 * ((duct.width ?? 0.4) + (duct.height ?? 0.25)))
  }
  const gasLength = round3(mep.gas.pipes.reduce((sum, pipe) => sum + length3D(pipe.points), 0) * (1 + settings.wastagePercent / 100))
  return {
    disclaimer: MEP_DISCLAIMER,
    points,
    pointTotal: Object.values(points).reduce((sum, value) => sum + value, 0),
    plumbingFixtures: mep.plumbing.fixtures.length,
    cableByType,
    cableTotal: round3(Object.values(cableByType).reduce((sum, value) => sum + value, 0)),
    conduitM,
    pipeBySystem,
    pipeTotal: round3(Object.values(pipeBySystem).reduce((sum, value) => sum + value, 0)),
    ductLength,
    ductArea,
    gasLength,
    tankLitres: mep.plumbing.tanks.reduce((sum, tank) => sum + tank.capacityL, 0),
    solarKwp: mep.solar.pvArrays[0]?.kwp ?? 0,
    manholes: mep.plumbing.manholes.length,
    valves: mep.plumbing.valves.length,
    shafts: mep.shafts.length,
    wastagePercent: settings.wastagePercent
  }
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export function mepSummary(project) {
  const mep = project.mep
  if (!mep) return null
  const counts = statusCounts(mep.checks)
  return {
    disclaimer: MEP_DISCLAIMER,
    settings: mep.settings,
    counts: {
      electricalDevices: mep.electrical.devices.length,
      circuits: mep.electrical.circuits.length,
      panels: mep.electrical.panels.length,
      plumbingFixtures: mep.plumbing.fixtures.length,
      pipes: mep.plumbing.pipes.length,
      tanks: mep.plumbing.tanks.length,
      manholes: mep.plumbing.manholes.length,
      hvac: mep.hvac.equipment.length,
      gasAppliances: mep.gas.appliances.length,
      fireDevices: mep.fire.devices.length,
      solarPanels: mep.solar.pvArrays[0]?.panels ?? 0,
      shafts: mep.shafts.length,
      clashes: mep.clashes.length
    },
    checks: counts,
    quantities: mepQuantityTakeoff(project)
  }
}

// ---------------------------------------------------------------------------
// DXF
// ---------------------------------------------------------------------------

const pair = (code, value) => `${code}\n${value}\n`
const line = (layer, a, b) => pair(0, 'LINE') + pair(8, layer) + pair(10, a.x) + pair(20, a.z) + pair(11, b.x) + pair(21, b.z)
const circle = (layer, centre, radius) => pair(0, 'CIRCLE') + pair(8, layer) + pair(10, centre.x) + pair(20, centre.z) + pair(40, radius)
const text = (layer, point, height, value) => pair(0, 'TEXT') + pair(8, layer) + pair(10, point.x) + pair(20, point.z) + pair(40, height) + pair(1, value)
const rect = (layer, x, z, width, depth) => {
  const a = { x, z }
  const b = { x: x + width, z }
  const c = { x: x + width, z: z + depth }
  const d = { x, z: z + depth }
  return line(layer, a, b) + line(layer, b, c) + line(layer, c, d) + line(layer, d, a)
}

function polyline(layer, points) {
  let out = ''
  for (let index = 0; index < points.length - 1; index += 1) out += line(layer, points[index], points[index + 1])
  return out
}

export function mepToDxf(project) {
  const mep = project.mep
  if (!mep) throw new RangeError('This project has no MEP model.')
  let out = pair(0, 'SECTION') + pair(2, 'HEADER') +
    pair(9, '$ACADVER') + pair(1, 'AC1009') +
    pair(9, '$INSUNITS') + pair(70, 6) +
    pair(0, 'ENDSEC')
  out += pair(0, 'SECTION') + pair(2, 'TABLES') + pair(0, 'TABLE') + pair(2, 'LAYER') + pair(70, MEP_LAYERS.length)
  const colours = { 'M-ELEC': 5, 'M-LITE': 2, 'M-PLMB-W': 5, 'M-PLMB-D': 8, 'M-HVAC': 3, 'M-GAS': 2, 'M-FIRE': 1, 'M-SOLAR': 6 }
  for (const layer of MEP_LAYERS) out += pair(0, 'LAYER') + pair(2, layer.id) + pair(70, 0) + pair(62, colours[layer.id] ?? 7) + pair(6, 'CONTINUOUS')
  out += pair(0, 'ENDTAB') + pair(0, 'ENDSEC')
  out += pair(0, 'SECTION') + pair(2, 'ENTITIES')

  for (const device of mep.electrical.devices) {
    const layer = ['light', 'fan', 'exhaust'].includes(device.type) ? 'M-LITE' : 'M-ELEC'
    const point = { x: device.x, z: device.z }
    if (device.type === 'light') {
      out += circle(layer, point, 0.12)
      out += line(layer, { x: point.x - 0.12, z: point.z }, { x: point.x + 0.12, z: point.z })
      out += line(layer, { x: point.x, z: point.z - 0.12 }, { x: point.x, z: point.z + 0.12 })
    } else if (device.type === 'fan' || device.type === 'exhaust') {
      out += circle(layer, point, 0.15)
      out += line(layer, { x: point.x - 0.12, z: point.z - 0.12 }, { x: point.x + 0.12, z: point.z + 0.12 })
      out += line(layer, { x: point.x - 0.12, z: point.z + 0.12 }, { x: point.x + 0.12, z: point.z - 0.12 })
    } else if (device.type === 'switch') {
      out += rect(layer, point.x - 0.08, point.z - 0.08, 0.16, 0.16)
      out += circle(layer, point, 0.03)
    } else if (device.type === 'ac') {
      out += rect(layer, point.x - 0.25, point.z - 0.1, 0.5, 0.2)
      out += text(layer, point, 0.1, 'AC')
    } else if (device.type === 'db' || device.type === 'meter') {
      out += rect(layer, point.x - 0.2, point.z - 0.1, 0.4, 0.2)
      out += text(layer, point, 0.1, device.type === 'db' ? 'DB' : 'M')
    } else {
      out += circle(layer, point, 0.08)
      out += line(layer, { x: point.x - 0.08, z: point.z }, { x: point.x + 0.08, z: point.z })
    }
    out += text('M-ELEC', { x: point.x + 0.15, z: point.z + 0.15 }, 0.09, device.mark ?? '')
  }
  for (const route of mep.electrical.routes) {
    const layer = route.type === 'lighting' ? 'M-LITE' : 'M-ELEC'
    for (let index = 0; index < route.points.length - 1; index += 1) {
      out += line(layer, route.points[index], route.points[index + 1])
    }
    out += text(layer, route.points[0], 0.09, `${route.conduitSize} mm conduit`)
  }
  for (const fixture of mep.plumbing.fixtures) {
    out += circle('M-PLMB-W', { x: fixture.x, z: fixture.z }, 0.15)
    out += text('M-PLMB-W', { x: fixture.x + 0.2, z: fixture.z }, 0.1, fixture.mark ?? fixture.type)
  }
  for (const pipe of mep.plumbing.pipes) {
    const layer = pipe.system === 'cold' || pipe.system === 'hot' ? 'M-PLMB-W' : 'M-PLMB-D'
    out += polyline(layer, pipe.points)
    if (pipe.points.length > 1) out += text(layer, pipe.points[0], 0.09, `${pipe.diameter}`)
  }
  for (const tank of mep.plumbing.tanks) {
    out += rect('M-PLMB-W', tank.x - tank.width / 2, tank.z - tank.depth / 2, tank.width, tank.depth)
    out += text('M-PLMB-W', { x: tank.x, z: tank.z }, 0.12, `${tank.mark ?? tank.id} ${tank.capacityL} L`)
  }
  for (const manhole of mep.plumbing.manholes) {
    out += rect('M-PLMB-D', manhole.x - manhole.size / 2, manhole.z - manhole.size / 2, manhole.size, manhole.size)
    out += text('M-PLMB-D', { x: manhole.x, z: manhole.z }, 0.1, manhole.mark)
  }
  for (const unit of mep.hvac.equipment) {
    out += rect('M-HVAC', unit.x - 0.3, unit.z - 0.15, 0.6, 0.3)
    out += text('M-HVAC', { x: unit.x, z: unit.z }, 0.1, unit.mark ?? unit.type)
  }
  for (const duct of mep.hvac.ducts) {
    out += polyline('M-HVAC', duct.points)
  }
  for (const pipe of mep.gas.pipes) out += polyline('M-GAS', pipe.points)
  if (mep.gas.cylinder) {
    out += circle('M-GAS', mep.gas.cylinder, 0.2)
    out += text('M-GAS', mep.gas.cylinder, 0.1, 'LPG')
  }
  for (const device of mep.fire.devices) {
    out += circle('M-FIRE', { x: device.x, z: device.z }, device.type === 'panel' ? 0.2 : 0.1)
    out += text('M-FIRE', { x: device.x + 0.15, z: device.z }, 0.09, device.mark ?? device.type)
  }
  const array = mep.solar.pvArrays[0]
  if (array) {
    const panelW = 1.13
    const panelD = 2.28
    const cols = Math.max(1, Math.round(Math.sqrt(array.panels)))
    for (let index = 0; index < array.panels; index += 1) {
      const cx = array.x + (index % cols) * (panelW + 0.1) - (cols * (panelW + 0.1)) / 2
      const cz = array.z + Math.floor(index / cols) * (panelD + 0.1)
      out += rect('M-SOLAR', cx, cz, panelW, panelD)
    }
    out += text('M-SOLAR', { x: array.x, z: array.z - 0.6 }, 0.14, `PV ${array.kwp} kWp`)
  }
  for (const shaft of mep.shafts) {
    out += rect('M-ELEC', shaft.x - shaft.width / 2, shaft.z - shaft.depth / 2, shaft.width, shaft.depth)
    out += line('M-ELEC', { x: shaft.x - shaft.width / 2, z: shaft.z - shaft.depth / 2 }, { x: shaft.x + shaft.width / 2, z: shaft.z + shaft.depth / 2 })
    out += text('M-ELEC', { x: shaft.x, z: shaft.z }, 0.09, shaft.mark ?? 'SH')
  }
  out += text('M-ELEC', { x: 0, z: -1.6 }, 0.3, 'PRELIMINARY MEP PLAN - NOT FOR CONSTRUCTION')
  out += text('M-ELEC', { x: 0, z: -2.0 }, 0.18, 'Licensed MEP engineer review required. Symbols and routes are schematic.')
  out += pair(0, 'ENDSEC') + pair(0, 'EOF')
  return out
}

// ---------------------------------------------------------------------------
// IFC and glTF hooks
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

export function mepToIfcHook(project) {
  const mep = project.mep
  if (!mep) throw new RangeError('This project has no MEP model.')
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
  const storeyIds = mep.levels.map(level => entity('IFCBUILDINGSTOREY', `${stepText(globalId(level.id))},$,'${stepText(level.name)}',$,$,$,$,$,$,.ELEMENT.,${Number(level.elevation).toFixed(3)}`))
  const contained = []
  for (const device of mep.electrical.devices) {
    contained.push(entity(device.ifcType.toUpperCase(), `${stepText(globalId(device.id))},$,'${stepText(device.mark ?? device.type)}',${stepText('Preliminary MEP device - not for construction')},$,$,$,$,$`))
  }
  for (const panel of mep.electrical.panels) contained.push(entity('IFCELECTRICDISTRIBUTIONBOARD', `${stepText(globalId(panel.id))},$,'${stepText(panel.name)}',${stepText('Preliminary distribution board')},$,$,$,$,$`))
  for (const circuit of mep.electrical.circuits) contained.push(entity('IFCELECTRICALCIRCUIT', `${stepText(globalId(circuit.id))},$,'${stepText(circuit.name)}',${stepText('Preliminary circuit')},$,$,$,$,$`))
  for (const fixture of mep.plumbing.fixtures) contained.push(entity('IFCSANITARYTERMINAL', `${stepText(globalId(fixture.id))},$,'${stepText(fixture.mark ?? fixture.type)}',${stepText('Preliminary sanitary fixture')},$,$,$,$,$,.NOTDEFINED.`))
  for (const pipe of mep.plumbing.pipes) contained.push(entity('IFCPIPESEGMENT', `${stepText(globalId(pipe.id))},$,'${stepText(pipe.mark ?? pipe.system)}',${stepText('Preliminary pipe')},$,$,$,$,$,.NOTDEFINED.,${Number(pipe.diameter) / 1000}`))
  for (const tank of mep.plumbing.tanks) contained.push(entity('IFCTANK', `${stepText(globalId(tank.id))},$,'${stepText(tank.mark ?? tank.type)}',${stepText('Preliminary tank')},$,$,$,$,$,.NOTDEFINED.`))
  contained.push(entity('IFCPUMP', `${stepText(globalId(mep.plumbing.pump.id))},$,'Booster pump',${stepText('Preliminary pump')},$,$,$,$,$,.NOTDEFINED.`))
  for (const valve of mep.plumbing.valves) contained.push(entity('IFCVALVE', `${stepText(globalId(valve.id))},$,'${stepText(valve.type)}',${stepText('Preliminary valve')},$,$,$,$,$,.NOTDEFINED.`))
  for (const manhole of mep.plumbing.manholes) contained.push(entity('IFCDISTRIBUTIONCHAMBERELEMENT', `${stepText(globalId(manhole.id))},$,'${stepText(manhole.mark)}',${stepText('Preliminary manhole')},$,$,$,$,$,.NOTDEFINED.`))
  for (const unit of mep.hvac.equipment) contained.push(entity(unit.ifcType.toUpperCase(), `${stepText(globalId(unit.id))},$,'${stepText(unit.mark ?? unit.type)}',${stepText('Preliminary HVAC unit')},$,$,$,$,$`))
  for (const duct of mep.hvac.ducts) contained.push(entity('IFCDUCTSEGMENT', `${stepText(globalId(duct.id))},$,'${stepText(duct.mark ?? 'Duct')}',${stepText('Preliminary duct')},$,$,$,$,$,.NOTDEFINED.`))
  for (const appliance of mep.gas.appliances) contained.push(entity(appliance.ifcType.toUpperCase(), `${stepText(globalId(appliance.id))},$,'${stepText(appliance.mark ?? appliance.type)}',${stepText('Preliminary gas appliance')},$,$,$,$,$`))
  for (const device of mep.fire.devices) contained.push(entity(device.ifcType.toUpperCase(), `${stepText(globalId(device.id))},$,'${stepText(device.mark ?? device.type)}',${stepText('Preliminary fire device')},$,$,$,$,$`))
  for (const array of mep.solar.pvArrays) contained.push(entity('IFCSOLARDEVICE', `${stepText(globalId(array.id))},$,'${stepText(array.mark ?? 'PV array')}',${stepText('Preliminary PV array')},$,$,$,$,$,.NOTDEFINED.`))
  for (const inverter of mep.solar.inverters) contained.push(entity('IFCELECTRICGENERATOR', `${stepText(globalId(inverter.id))},$,'Inverter',${stepText('Preliminary inverter')},$,$,$,$,$,.NOTDEFINED.`))
  for (const shaft of mep.shafts) contained.push(entity('IFCSPACE', `${stepText(globalId(shaft.id))},$,'${stepText(shaft.mark ?? 'Shaft')}',${stepText('Service shaft')},$,$,$,$,$,.ELEMENT.,.INTERNAL.,$`))
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-site'))},$,$,$,#${projectId},(#${siteId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-building'))},$,$,$,#${siteId},(#${buildingId})`)
  entity('IFCRELAGGREGATES', `${stepText(globalId('rel-storeys'))},$,$,$,#${buildingId},(${storeyIds.map(value => `#${value}`).join(',')})`)
  if (contained.length) entity('IFCRELCONTAINEDINSPATIALSTRUCTURE', `${stepText(globalId('rel-contained'))},$,$,$,(${contained.map(value => `#${value}`).join(',')}),#${storeyIds[0] ?? buildingId}`)
  return [
    'ISO-10303-21;',
    'HEADER;',
    "FILE_DESCRIPTION(('ViewDefinition [CoordinationView]'),'2;1');",
    `FILE_NAME('${project.name.replace(/'/g, "''")}.ifc','${new Date().toISOString()}',('Rehan Ali Construction'),('Rehan Ali Construction'),'OpenCode 2.4 MEP hook','OpenCode','');`,
    "FILE_SCHEMA(('IFC4'));",
    'ENDSEC;',
    'DATA;',
    '/* MEP hook: IfcLightFixture, IfcOutlet, IfcSwitchingDevice, IfcFan, IfcElectricDistributionBoard, IfcElectricalCircuit, IfcSanitaryTerminal, IfcPipeSegment, IfcTank, IfcPump, IfcValve, IfcDistributionChamberElement, IfcUnitaryEquipment, IfcCondenser, IfcDuctSegment, IfcBurner, IfcSpaceHeater, IfcSensor, IfcAlarm, IfcFireSuppressionTerminal, IfcSolarDevice, IfcElectricGenerator, IfcSpace (shaft). Preliminary only - not a certified IFC file. */',
    ...lines,
    'ENDSEC;',
    'END-ISO-10303-21;'
  ].join('\n')
}

export function mepToGltfScene(project) {
  const mep = project.mep
  if (!mep) throw new RangeError('This project has no MEP model.')
  const nodes = []
  const materials = [
    { id: 'pipe-cold', name: 'Cold water', colour: '#4f7da8', roughness: 0.5, metalness: 0.1 },
    { id: 'pipe-hot', name: 'Hot water', colour: '#b5563f', roughness: 0.5, metalness: 0.1 },
    { id: 'pipe-drain', name: 'Drainage', colour: '#5b5f56', roughness: 0.8, metalness: 0 },
    { id: 'pipe-gas', name: 'Gas', colour: '#c9a44f', roughness: 0.6, metalness: 0 },
    { id: 'duct', name: 'Duct', colour: '#9aa8a5', roughness: 0.7, metalness: 0.2 },
    { id: 'equipment', name: 'Equipment', colour: '#d8d5cc', roughness: 0.6, metalness: 0.1 }
  ]
  const pushNode = (id, name, kind, translation, extras = {}) => nodes.push({
    id: `node-${id}`, name, kind, translation,
    mesh: { primitive: kind, material: extras.materialId ?? 'equipment' },
    extras
  })
  for (const device of mep.electrical.devices) {
    pushNode(device.id, device.mark ?? device.type, 'box', { x: device.x, y: device.elevation, z: device.z }, {
      ifcType: device.ifcType, size: { x: 0.12, y: 0.12, z: 0.12 }, circuit: device.circuitId
    })
  }
  for (const pipe of mep.plumbing.pipes) {
    const materialId = pipe.system === 'cold' ? 'pipe-cold' : pipe.system === 'hot' ? 'pipe-hot' : 'pipe-drain'
    for (let index = 0; index < pipe.points.length - 1; index += 1) {
      const a = pipe.points[index]
      const b = pipe.points[index + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 0.01) continue
      pushNode(`${pipe.id}-${index}`, pipe.mark ?? pipe.system, 'box', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, {
        ifcType: 'IfcPipeSegment', materialId, size: { x: length, y: pipe.diameter / 1000, z: pipe.diameter / 1000 },
        rotation: Math.atan2(b.z - a.z, b.x - a.x)
      })
    }
  }
  for (const appliance of mep.gas.pipes) {
    for (let index = 0; index < appliance.points.length - 1; index += 1) {
      const a = appliance.points[index]
      const b = appliance.points[index + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (length < 0.01) continue
      pushNode(`${appliance.id}-${index}`, 'Gas pipe', 'box', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2 }, {
        ifcType: 'IfcPipeSegment', materialId: 'pipe-gas', size: { x: length, y: 0.015, z: 0.015 },
        rotation: Math.atan2(b.z - a.z, b.x - a.x)
      })
    }
  }
  for (const duct of mep.hvac.ducts) {
    const a = duct.points[0]
    const b = duct.points[duct.points.length - 1]
    pushNode(duct.id, duct.mark ?? 'Duct', 'box', { x: (a.x + b.x) / 2, y: a.y, z: (a.z + b.z) / 2 }, {
      ifcType: duct.ifcType, materialId: 'duct', size: { x: Math.hypot(b.x - a.x, b.z - a.z), y: duct.height ?? 0.25, z: duct.width ?? 0.4 },
      rotation: Math.atan2(b.z - a.z, b.x - a.x)
    })
  }
  for (const unit of mep.hvac.equipment) {
    pushNode(unit.id, unit.mark ?? unit.type, 'box', { x: unit.x, y: unit.elevation, z: unit.z }, {
      ifcType: unit.ifcType, materialId: 'equipment', size: { x: 0.9, y: 0.3, z: 0.25 }, btu: unit.capacityBtu
    })
  }
  const tank = mep.plumbing.tanks[0]
  if (tank) pushNode(tank.id, tank.mark ?? 'Overhead tank', 'box', { x: tank.x, y: tank.elevation, z: tank.z }, {
    ifcType: tank.ifcType, materialId: 'equipment', size: { x: tank.width, y: tank.height, z: tank.depth }, litres: tank.capacityL
  })
  for (const array of mep.solar.pvArrays) {
    pushNode(array.id, array.mark ?? 'PV array', 'box', { x: array.x, y: array.elevation, z: array.z }, {
      ifcType: array.ifcType, materialId: 'equipment', size: { x: Math.sqrt(array.area), y: 0.05, z: Math.sqrt(array.area) }, kwp: array.kwp
    })
  }
  return {
    asset: { version: '2.0', generator: 'Rehan Ali Construction 2.4 MEP hook', copyright: MEP_DISCLAIMER },
    scene: 0,
    scenes: [{ name: 'MEP', nodes: nodes.map(node => node.id) }],
    nodes,
    materials,
    extensionsUsed: [],
    extras: {
      disclaimer: MEP_DISCLAIMER,
      counts: {
        electrical: mep.electrical.devices.length,
        plumbingFixtures: mep.plumbing.fixtures.length,
        pipes: mep.plumbing.pipes.length,
        hvac: mep.hvac.equipment.length,
        gas: mep.gas.appliances.length,
        fire: mep.fire.devices.length,
        solar: mep.solar.pvArrays.length
      }
    }
  }
}

export function estimatedMepTriangles(mep) {
  if (!mep) return 0
  const boxes = mep.electrical.devices.length +
    mep.plumbing.pipes.reduce((sum, pipe) => sum + Math.max(1, pipe.points.length - 1), 0) +
    mep.gas.pipes.reduce((sum, pipe) => sum + Math.max(1, pipe.points.length - 1), 0) +
    mep.hvac.equipment.length + mep.plumbing.tanks.length + mep.solar.pvArrays.length
  return boxes * 12
}

export { round2 }
