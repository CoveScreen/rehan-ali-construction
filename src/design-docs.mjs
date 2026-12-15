// Part 2.7 - Documentation: drawing views, sheet composition, schedules,
// title block and revisions generated from the model.
// Generated drawings are not construction documents: verify before use.

import { polygonArea, polygonCentroid } from './design-arch.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

export const DOCS_MODEL_VERSION = 1
export const DOCS_DISCLAIMER = 'Generated from model - verify dimensions, levels and notes before construction or use.'
export const DRAWING_STATUSES = Object.freeze(['Preliminary', 'For Review', 'For Construction'])
export const SHEET_SIZES = Object.freeze([
  { id: 'A4', width: 297, height: 210 },
  { id: 'A3', width: 420, height: 297 },
  { id: 'A2', width: 594, height: 420 },
  { id: 'A1', width: 841, height: 594 },
  { id: 'A0', width: 1189, height: 841 }
])
export const SCALE_PRESETS = Object.freeze([25, 50, 100, 200, 500])
export const DIMENSION_STYLES = Object.freeze([
  { id: 'ARCH-100', label: 'Architectural 1:100', arrow: 'tick', textHeight: 2.5, offset: 6, unit: 'mm' },
  { id: 'ARCH-50', label: 'Architectural 1:50', arrow: 'tick', textHeight: 3.0, offset: 8, unit: 'mm' },
  { id: 'ENG-M', label: 'Engineering metres', arrow: 'arrow', textHeight: 2.8, offset: 7, unit: 'm' }
])

const SHEET_TYPES = Object.freeze(['cover', 'plan', 'roof', 'elevation', 'section', 'schedule', 'area', 'qa'])

function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[character]))
}

function mm(value) {
  return Math.round((Number(value) || 0) * 10) / 10
}

export function defaultDocsSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  const print = previous.printSettings ?? {}
  return {
    northAngle: prior.northAngle ?? 0,
    showNorthArrow: prior.showNorthArrow ?? true,
    showScaleBar: prior.showScaleBar ?? true,
    dimensionStyle: prior.dimensionStyle ?? 'ARCH-100',
    cutPlane: prior.cutPlane ?? 1.2,
    includeFurniture: prior.includeFurniture ?? true,
    showGrid: prior.showGrid ?? true,
    print: {
      paper: print.paper ?? 'A3',
      orientation: print.orientation ?? 'landscape',
      lineweight: print.lineweight ?? 'colour',
      selected: print.selected ?? 'all',
      includeSchedules: print.includeSchedules ?? true
    }
  }
}

export function defaultTitleBlock(project) {
  return {
    projectName: project.name,
    projectNumber: project.id.slice(-6).toUpperCase(),
    client: 'Client to be confirmed',
    address: 'Address to be confirmed',
    drawingTitle: 'General arrangement',
    drawingNumber: 'A-000',
    scale: 'As shown',
    date: (project.updatedAt ?? new Date().toISOString()).slice(0, 10),
    drawnBy: 'RAC Workspace',
    checkedBy: '',
    approvedBy: '',
    revision: 'P1',
    status: 'Preliminary',
    company: 'Rehan Ali Construction'
  }
}

function floorRooms(project, floorId) {
  return (project.arch?.rooms ?? []).filter(room => room.floorId === floorId)
}

function floorWalls(project, floorId) {
  return (project.arch?.walls ?? []).filter(wall => wall.floorId === floorId)
}

function floorOpenings(project, floorId) {
  return (project.arch?.openings ?? []).filter(opening => opening.floorId === floorId)
}

// ---------------------------------------------------------------------------
// Area statement
// ---------------------------------------------------------------------------

export function areaStatement(project) {
  const floors = project.building.floors
  const rows = []
  let totalNet = 0
  let totalGross = 0
  for (const floor of floors) {
    const rooms = floorRooms(project, floor.id)
    const net = round3(rooms.reduce((sum, room) => sum + room.netArea, 0))
    const gross = round3(rooms.reduce((sum, room) => sum + polygonArea(room.boundary), 0))
    totalNet += net
    totalGross += gross
    rows.push({ floorId: floor.id, floor: floor.name, rooms: rooms.length, net, gross, circulation: round3(Math.max(0, gross - net)) })
  }
  const footprint = round3(project.building.width * project.building.depth)
  return {
    rows,
    totalNet: round3(totalNet),
    totalGross: round3(totalGross),
    footprint,
    floors: floors.length,
    definitions: {
      gross: 'Measured to the outside face of exterior walls (external envelope).',
      net: 'Measured to finished internal wall faces, excluding stair/shaft holes.',
      covered: 'Roofed area including walls and balconies under a roof.',
      circulation: 'Internal area not occupied by named rooms (halls, walls, services).'
    }
  }
}

// ---------------------------------------------------------------------------
// Schedules
// ---------------------------------------------------------------------------

export function scheduleDefinitions(project) {
  const schedules = []
  const arch = project.arch
  schedules.push({
    id: 'sch-doors', name: 'Door schedule',
    columns: ['Mark', 'Type', 'Width mm', 'Height mm', 'Host', 'Floor'],
    rows: (arch?.openings ?? []).filter(opening => opening.kind === 'door').map(opening => [opening.mark, opening.doorType ?? 'door', Math.round(opening.width * 1000), Math.round(opening.height * 1000), opening.hostWallId, project.building.floors.find(floor => floor.id === opening.floorId)?.name ?? '-'])
  })
  schedules.push({
    id: 'sch-windows', name: 'Window schedule',
    columns: ['Mark', 'Type', 'Width mm', 'Height mm', 'Sill mm', 'Floor'],
    rows: (arch?.openings ?? []).filter(opening => opening.kind === 'window').map(opening => [opening.mark, opening.windowType ?? 'window', Math.round(opening.width * 1000), Math.round(opening.height * 1000), Math.round(opening.sill * 1000), project.building.floors.find(floor => floor.id === opening.floorId)?.name ?? '-'])
  })
  schedules.push({
    id: 'sch-rooms', name: 'Room schedule',
    columns: ['No.', 'Name', 'Type', 'Area m2', 'Floor'],
    rows: (arch?.rooms ?? []).map(room => [room.number ?? '', room.name, room.type, room.netArea, project.building.floors.find(floor => floor.id === room.floorId)?.name ?? '-'])
  })
  schedules.push({
    id: 'sch-finishes', name: 'Finish schedule',
    columns: ['Surface', 'Material', 'Area m2'],
    rows: (arch?.finishes ?? []).slice(0, 60).map(finish => [`${finish.kind}${finish.side ? ` ${finish.side}` : ''}`, finish.materialId, finish.area])
  })
  if (project.struct) {
    schedules.push({
      id: 'sch-columns', name: 'Column schedule',
      columns: ['Mark', 'Size mm', 'Grid', 'Status'],
      rows: project.struct.columns.map(column => [column.mark, `${Math.round(column.width * 1000)}x${Math.round(column.depth * 1000)}`, `${column.gridX ?? '-'}-${column.gridZ ?? '-'}`, column.status ?? '-'])
    })
    schedules.push({
      id: 'sch-footings', name: 'Footing schedule',
      columns: ['Mark', 'Size mm', 'Thk mm', 'SBC', 'Status'],
      rows: project.struct.footings.map(footing => [footing.mark, `${Math.round(footing.length * 1000)}x${Math.round(footing.width * 1000)}`, Math.round(footing.thickness * 1000), footing.sbc ?? 'n/p', footing.status])
    })
  }
  if (project.mep) {
    schedules.push({
      id: 'sch-electrical', name: 'Electrical points',
      columns: ['Mark', 'Type', 'Room', 'Watts'],
      rows: project.mep.electrical.devices.slice(0, 80).map(device => [device.mark, device.label, arch?.rooms.find(room => room.id === device.roomId)?.name ?? '-', device.watts])
    })
    schedules.push({
      id: 'sch-plumbing', name: 'Plumbing fixtures',
      columns: ['Mark', 'Type', 'Units'],
      rows: project.mep.plumbing.fixtures.map(fixture => [fixture.mark, fixture.label, fixture.fixtureUnits])
    })
  }
  return schedules
}

// ---------------------------------------------------------------------------
// SVG drawing helpers
// ---------------------------------------------------------------------------

function text(x, y, value, size = 2.5, anchor = 'start', weight = 400, colour = '#222') {
  return `<text x="${mm(x)}" y="${mm(y)}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}" fill="${colour}" font-family="Arial, sans-serif">${escapeXml(value)}</text>`
}

function line(x1, y1, x2, y2, { width = 0.18, colour = '#222', dash = null } = {}) {
  return `<line x1="${mm(x1)}" y1="${mm(y1)}" x2="${mm(x2)}" y2="${mm(y2)}" stroke="${colour}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
}

function rect(x, y, width, height, { fill = 'none', stroke = '#222', strokeWidth = 0.18, dash = null } = {}) {
  return `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(width)}" height="${mm(height)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"${dash ? ` stroke-dasharray="${dash}"` : ''} />`
}

function circle(cx, cy, radius, { fill = 'none', stroke = '#222', strokeWidth = 0.15 } = {}) {
  return `<circle cx="${mm(cx)}" cy="${mm(cy)}" r="${mm(radius)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`
}

function polygon(points, { fill = 'none', stroke = '#222', strokeWidth = 0.18 } = {}) {
  return `<polygon points="${points.map(point => `${mm(point.x)},${mm(point.y)}`).join(' ')}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" />`
}

function arrowNorth(x, y, angle = 0) {
  return `<g transform="translate(${mm(x)} ${mm(y)}) rotate(${angle})">
    <circle cx="0" cy="0" r="5" fill="none" stroke="#222" stroke-width="0.2" />
    <polygon points="0,-6 1.6,3 0,1.4 -1.6,3" fill="#222" />
    <text x="0" y="-7.4" font-size="2.4" text-anchor="middle" font-family="Arial, sans-serif">N</text>
  </g>`
}

function scaleBar(x, y, scale, widthMm = 50) {
  const metres = widthMm / (1000 / scale)
  const steps = 5
  let out = ''
  for (let index = 0; index < steps; index += 1) {
    out += rect(x + (widthMm / steps) * index, y, widthMm / steps, 1.6, { fill: index % 2 === 0 ? '#222' : '#fff', strokeWidth: 0.12 })
  }
  out += text(x, y + 5, '0', 2, 'start')
  out += text(x + widthMm, y + 5, `${Math.round(metres * 10) / 10} m`, 2, 'middle')
  return out
}

function fitScale(project, widthMm, heightMm) {
  const width = project.building.width
  const depth = project.building.depth
  for (const scale of SCALE_PRESETS) {
    const mmPerM = 1000 / scale
    if (width * mmPerM <= widthMm && depth * mmPerM <= heightMm) return scale
  }
  return SCALE_PRESETS[SCALE_PRESETS.length - 1]
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function planView(project, floor, { x, y, width, height, scale }) {
  const mmPerM = 1000 / scale
  const originX = x + (width - project.building.width * mmPerM) / 2
  const originY = y + (height - project.building.depth * mmPerM) / 2
  const px = value => originX + value * mmPerM
  const py = value => originY + value * mmPerM
  let out = ''
  out += rect(px(0), py(0), project.building.width * mmPerM, project.building.depth * mmPerM, { fill: '#fbfaf6' })
  for (const room of floorRooms(project, floor.id)) {
    const points = room.boundary.map(point => ({ x: px(point.x), y: py(point.z) }))
    out += polygon(points, { fill: '#f1f0e9', stroke: '#8a857a', strokeWidth: 0.1 })
    const centre = polygonCentroid(room.boundary)
    out += text(px(centre.x), py(centre.z), room.name, 2.2, 'middle', 700)
    out += text(px(centre.x), py(centre.z) + 3, `${room.netArea.toFixed(1)} m²`, 1.9, 'middle', 400, '#555')
  }
  for (const wall of floorWalls(project, floor.id)) {
    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const a = wall.points[index]
      const b = wall.points[index + 1]
      out += line(px(a.x), py(a.z), px(b.x), py(b.z), { width: Math.max(0.25, wall.thickness * mmPerM), colour: wall.kind === 'exterior' ? '#2e352f' : '#7a8078' })
    }
  }
  for (const opening of floorOpenings(project, floor.id)) {
    const host = project.arch.walls.find(wall => wall.id === opening.hostWallId)
    if (!host) continue
    let remaining = Math.max(0, opening.positionAlongWall)
    let point = host.points[0]
    let angle = 0
    for (let index = 0; index < host.points.length - 1; index += 1) {
      const a = host.points[index]
      const b = host.points[index + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z)
      if (remaining <= length || index === host.points.length - 2) {
        const t = Math.min(1, remaining / length)
        point = { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
        angle = Math.atan2(b.z - a.z, b.x - a.x)
        break
      }
      remaining -= length
    }
    const half = (opening.width / 2) * mmPerM
    const dx = Math.cos(angle) * half
    const dy = Math.sin(angle) * half
    out += line(px(point.x) - dx, py(point.z) - dy, px(point.x) + dx, py(point.z) + dy, { width: 0.5, colour: opening.kind === 'door' ? '#8a5f2f' : '#4f7da8' })
    out += text(px(point.x), py(point.z) - 1.6, opening.mark, 1.8, 'middle', 400, '#444')
  }
  if (project.struct?.grids?.length && project.docs?.settings?.showGrid !== false) {
    for (const grid of project.struct.grids) {
      const a = grid.direction === 'z' ? { x: grid.offset, z: grid.start } : { x: grid.start, z: grid.offset }
      const b = grid.direction === 'z' ? { x: grid.offset, z: grid.end } : { x: grid.end, z: grid.offset }
      out += line(px(a.x), py(a.z), px(b.x), py(b.z), { width: 0.1, colour: '#b9b5a6', dash: '2 1.2' })
      const end = { x: px(b.x), y: py(b.z) }
      out += circle(end.x, end.y, 2.6, { fill: '#fff' })
      out += text(end.x, end.y + 0.9, grid.label, 2, 'middle', 700)
    }
  }
  out += text(px(project.building.width / 2), py(project.building.depth) + 10, `${project.building.width.toFixed(2)} m`, 2.2, 'middle')
  out += text(px(0) - 10, py(project.building.depth / 2), `${project.building.depth.toFixed(2)} m`, 2.2, 'middle').replace('<text', '<text transform="rotate(-90 ' + mm(px(0) - 10) + ' ' + mm(py(project.building.depth / 2)) + ')"')
  out += text(px(0), py(0) - 5, `${floor.name} plan · 1:${scale}`, 2.6, 'start', 700)
  return out
}

function roofView(project, { x, y, width, height, scale }) {
  const mmPerM = 1000 / scale
  const originX = x + (width - project.building.width * mmPerM) / 2
  const originY = y + (height - project.building.depth * mmPerM) / 2
  let out = ''
  out += rect(originX, originY, project.building.width * mmPerM, project.building.depth * mmPerM, { fill: '#f4f2ea' })
  const roof = project.arch?.roofs?.[0]
  if (roof) {
    for (const plane of roof.planes) {
      out += polygon(plane.points.map(point => ({ x: originX + point.x * mmPerM, y: originY + point.z * mmPerM })), { fill: '#eceae0', stroke: '#6a675c', strokeWidth: 0.12 })
    }
    for (const ridge of roof.ridges ?? []) out += line(originX + ridge[0].x * mmPerM, originY + ridge[0].z * mmPerM, originX + ridge[1].x * mmPerM, originY + ridge[1].z * mmPerM, { width: 0.3 })
    for (const hip of roof.hips ?? []) out += line(originX + hip[0].x * mmPerM, originY + hip[0].z * mmPerM, originX + hip[1].x * mmPerM, originY + hip[1].z * mmPerM, { width: 0.22, dash: '1.5 1' })
  }
  out += text(originX, originY - 5, `Roof plan · ${roof?.type ?? 'flat'} · 1:${scale}`, 2.6, 'start', 700)
  return out
}

function elevationView(project, side, { x, y, width, height, scale }) {
  const mmPerM = 1000 / scale
  const span = side === 'north' || side === 'south' ? project.building.width : project.building.depth
  const originX = x + (width - span * mmPerM) / 2
  const baseY = y + height - 14
  const top = project.building.floors.length * project.building.floorHeight
  const roofHeight = project.arch?.roofs?.[0]?.eaveHeight ?? top
  const parapet = project.arch?.roofs?.[0]?.parapetHeight ?? 0.6
  let out = ''
  out += line(originX - 6, baseY, originX + span * mmPerM + 6, baseY, { width: 0.4 })
  out += rect(originX, baseY - (roofHeight + parapet) * mmPerM, span * mmPerM, (roofHeight + parapet) * mmPerM, { fill: '#faf9f4' })
  for (const floor of project.building.floors) {
    const floorY = baseY - (floor.elevation + project.building.floorHeight) * mmPerM
    out += line(originX, floorY, originX + span * mmPerM, floorY, { width: 0.12, dash: '2 1.4', colour: '#8a857a' })
  }
  out += line(originX, baseY - roofHeight * mmPerM, originX + span * mmPerM, baseY - roofHeight * mmPerM, { width: 0.3 })
  const wallId = side === 'north' ? 'exterior-north' : side === 'south' ? 'exterior-south' : side === 'east' ? 'exterior-east' : 'exterior-west'
  const openings = (project.arch?.openings ?? []).filter(opening => opening.hostWallId === wallId)
  for (const opening of openings) {
    const position = opening.positionAlongWall * mmPerM
    const floorId = opening.floorId
    const floor = project.building.floors.find(item => item.id === floorId)
    const elevation = floor?.elevation ?? 0
    const widthMm = opening.width * mmPerM
    const heightMm = opening.height * mmPerM
    const startY = baseY - (elevation + opening.sill + opening.height) * mmPerM
    out += rect(originX + position - widthMm / 2, startY, widthMm, heightMm, { fill: opening.kind === 'door' ? '#e8e2d3' : '#dbe7ea', stroke: '#5b665d', strokeWidth: 0.15 })
    out += text(originX + position, startY - 1, opening.mark, 1.6, 'middle', 400, '#555')
  }
  out += text(originX, baseY - (roofHeight + parapet) * mmPerM - 5, `${side.charAt(0).toUpperCase()}${side.slice(1)} elevation · 1:${scale}`, 2.6, 'start', 700)
  return out
}

function sectionView(project, sectionLine, { x, y, width, height, scale }) {
  const mmPerM = 1000 / scale
  const span = project.building.width
  const originX = x + (width - span * mmPerM) / 2
  const baseY = y + height - 14
  const top = project.building.floors[project.building.floors.length - 1].elevation + project.building.floorHeight
  const parapet = project.arch?.roofs?.[0]?.parapetHeight ?? 0.6
  let out = ''
  out += line(originX - 6, baseY, originX + span * mmPerM + 6, baseY, { width: 0.4 })
  out += line(originX, baseY - (top + parapet) * mmPerM, originX + span * mmPerM, baseY - (top + parapet) * mmPerM, { width: 0.5 })
  out += line(originX, baseY, originX, baseY - (top + parapet) * mmPerM, { width: 0.5 })
  out += line(originX + span * mmPerM, baseY, originX + span * mmPerM, baseY - (top + parapet) * mmPerM, { width: 0.5 })
  for (const floor of project.building.floors) {
    const slab = project.struct?.slabs.find(item => item.floorId === floor.id)
    const thickness = (slab?.thickness ?? 0.15) * mmPerM
    const floorY = baseY - floor.elevation * mmPerM
    out += rect(originX, floorY, span * mmPerM, Math.max(1.2, thickness), { fill: '#d9d5c8', strokeWidth: 0.12 })
    out += line(originX - 3, floorY, originX + span * mmPerM + 3, floorY, { width: 0.1, dash: '1.4 1.2', colour: '#8a857a' })
    out += text(originX + span * mmPerM + 4, floorY + 0.8, `L ${floor.elevation.toFixed(2)}`, 1.8, 'start', 400, '#555')
  }
  const roofSlabY = baseY - top * mmPerM
  out += rect(originX, roofSlabY, span * mmPerM, 1.8, { fill: '#d9d5c8', strokeWidth: 0.12 })
  for (const wall of project.arch?.walls ?? []) {
    if (wall.kind !== 'interior') continue
    for (let index = 0; index < wall.points.length - 1; index += 1) {
      const a = wall.points[index]
      const b = wall.points[index + 1]
      const crosses = (a.z - sectionLine.z) * (b.z - sectionLine.z) <= 0 && Math.abs(b.z - a.z) > 0.001
      const near = Math.abs((a.z + b.z) / 2 - sectionLine.z) < 0.25
      if (!crosses && !near) continue
      const cutX = crosses ? a.x + (b.x - a.x) * ((sectionLine.z - a.z) / (b.z - a.z)) : (a.x + b.x) / 2
      const floor = project.building.floors.find(item => item.id === wall.floorId)
      const base = (floor?.elevation ?? 0) * mmPerM
      out += rect(originX + cutX * mmPerM - (wall.thickness * mmPerM) / 2, baseY - base - project.building.floorHeight * mmPerM, wall.thickness * mmPerM, project.building.floorHeight * mmPerM, { fill: 'url(#cutHatch)', strokeWidth: 0.12 })
    }
  }
  out += text(originX, baseY - (top + parapet) * mmPerM - 5, `Section A-A at z = ${sectionLine.z} m · 1:${scale}`, 2.6, 'start', 700)
  return `<defs><pattern id="cutHatch" width="1.6" height="1.6" patternTransform="rotate(45)" patternUnits="userSpaceOnUse"><line x1="0" y1="0" x2="0" y2="1.6" stroke="#555" stroke-width="0.25" /></pattern></defs>` + out
}

// ---------------------------------------------------------------------------
// Sheet composition
// ---------------------------------------------------------------------------

function titleBlockSvg(project, sheet, titleBlock, width, height) {
  const boxW = 150
  const boxH = 34
  const x = width - 10 - boxW
  const y = height - 10 - boxH
  let out = rect(x, y, boxW, boxH, { strokeWidth: 0.3 })
  out += line(x, y + 8, x + boxW, y + 8, { width: 0.2 })
  out += line(x, y + 20, x + boxW, y + 20, { width: 0.2 })
  out += line(x + 100, y + 8, x + 100, y + boxH, { width: 0.2 })
  out += line(x + 100, y + 26, x + boxW, y + 26, { width: 0.2 })
  out += text(x + 2, y + 5.6, titleBlock.company, 3, 'start', 800)
  out += text(x + 2, y + 14, (titleBlock.projectName || project.name).toUpperCase(), 2.8, 'start', 700)
  out += text(x + 2, y + 18, sheet.title, 2.2, 'start', 400)
  out += text(x + 2, y + 25, `Status: ${sheet.status}`, 1.9, 'start', 700, '#7a3a26')
  out += text(x + 2, y + 31, `Scale ${sheet.scale} · ${titleBlock.date}`, 1.8, 'start')
  out += text(x + 102, y + 14, `DWG ${sheet.number}`, 2.6, 'start', 700)
  out += text(x + 102, y + 18, `Rev ${sheet.revision}`, 1.9, 'start')
  out += text(x + 102, y + 25, `Drawn ${titleBlock.drawnBy || '-'}`, 1.7, 'start')
  out += text(x + 102, y + 31, `Chk ${titleBlock.checkedBy || '-'}  Appr ${titleBlock.approvedBy || '-'}`, 1.7, 'start')
  out += text(x + 2, y + boxH + 4, 'Generated from model - verify dimensions, levels and notes before use. Not a stamped document.', 1.6, 'start', 400, '#7a3a26')
  return out
}

function tableSvg(rows, columns, x, y, width, { rowHeight = 5, fontSize = 1.9, title = null } = {}) {
  if (!rows) return ''
  let out = ''
  let cursor = y
  if (title) { out += text(x, cursor, title, 2.6, 'start', 700); cursor += 4 }
  const colWidth = width / Math.max(1, columns.length)
  out += rect(x, cursor, width, rowHeight, { fill: '#e9e7df', strokeWidth: 0.15 })
  columns.forEach((column, index) => { out += text(x + index * colWidth + 1, cursor + 3.4, column, fontSize, 'start', 700) })
  cursor += rowHeight
  for (const row of rows.slice(0, 40)) {
    out += rect(x, cursor, width, rowHeight, { stroke: '#b8b4a8', strokeWidth: 0.08 })
    row.forEach((cell, index) => { out += text(x + index * colWidth + 1, cursor + 3.4, String(cell), fontSize, 'start') })
    cursor += rowHeight
  }
  if (rows.length > 40) out += text(x + 1, cursor + 3, `... ${rows.length - 40} more rows`, fontSize, 'start', 400, '#666')
  return out
}

export function sheetSvg(project, sheet) {
  const docs = project.docs
  const size = SHEET_SIZES.find(item => item.id === sheet.size) ?? SHEET_SIZES[1]
  const width = sheet.orientation === 'portrait' ? size.height : size.width
  const height = sheet.orientation === 'portrait' ? size.width : size.height
  const frame = 8
  const viewport = { x: frame + 20, y: frame + 26, width: width - 2 * frame - 40, height: height - 2 * frame - 80 }
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}mm" height="${height}mm" role="img" aria-label="${escapeXml(sheet.title)}">`
  out += `<rect width="${width}" height="${height}" fill="#ffffff" />`
  out += rect(frame, frame, width - 2 * frame, height - 2 * frame, { strokeWidth: 0.35 })
  out += text(width / 2, frame + 14, `${(docs?.titleBlock?.projectName ?? project.name).toUpperCase()} · ${sheet.title.toUpperCase()}`, 4, 'middle', 800)
  out += text(width / 2, frame + 20, docs?.titleBlock?.address ?? '', 2, 'middle', 400, '#555')
  if (sheet.type === 'plan' || sheet.type === 'roof') {
    const floor = project.building.floors.find(item => item.id === sheet.floorId) ?? project.building.floors[0]
    const scale = sheet.scale || `1:${fitScale(project, viewport.width, viewport.height)}`
    const scaleValue = Number(String(scale).replace('1:', '')) || 100
    out += sheet.type === 'plan'
      ? planView(project, floor, { ...viewport, scale: scaleValue })
      : roofView(project, { ...viewport, scale: scaleValue })
    if (docs?.settings?.showScaleBar !== false) out += scaleBar(viewport.x + 4, viewport.y + viewport.height - 22, scaleValue, 50)
    if (docs?.settings?.showNorthArrow !== false) out += arrowNorth(viewport.x + viewport.width - 10, viewport.y + 10, docs?.settings?.northAngle ?? 0)
  }
  if (sheet.type === 'elevation') {
    const scale = Number(String(sheet.scale).replace('1:', '')) || 100
    const quarter = viewport.height / 2 - 10
    const half = viewport.width / 2 - 6
    out += elevationView(project, 'south', { x: viewport.x, y: viewport.y, width: half, height: quarter, scale })
    out += elevationView(project, 'north', { x: viewport.x + half + 8, y: viewport.y, width: half, height: quarter, scale })
    out += elevationView(project, 'west', { x: viewport.x, y: viewport.y + quarter + 10, width: half, height: quarter, scale })
    out += elevationView(project, 'east', { x: viewport.x + half + 8, y: viewport.y + quarter + 10, width: half, height: quarter, scale })
  }
  if (sheet.type === 'section') {
    const scale = Number(String(sheet.scale).replace('1:', '')) || 100
    out += sectionView(project, docs?.sectionLine ?? { z: project.building.depth / 2 }, { ...viewport, scale })
    if (docs?.settings?.showNorthArrow !== false) out += arrowNorth(viewport.x + viewport.width - 10, viewport.y + 10, docs?.settings?.northAngle ?? 0)
  }
  if (sheet.type === 'schedule') {
    const schedule = (docs?.schedules ?? []).find(item => item.id === sheet.scheduleId) ?? (docs?.schedules ?? [])[0]
    if (schedule) out += tableSvg(schedule.rows, schedule.columns, viewport.x + 4, viewport.y + 4, viewport.width - 8, { title: schedule.name })
  }
  if (sheet.type === 'area') {
    const statement = docs?.areaStatement
    if (statement) {
      let cursor = viewport.y + 6
      out += text(viewport.x + 4, cursor, 'Area statement', 3, 'start', 700)
      cursor += 8
      out += tableSvg(statement.rows.map(row => [row.floor, row.rooms, row.net.toFixed(2), row.gross.toFixed(2), row.circulation.toFixed(2)]), ['Floor', 'Rooms', 'Net m²', 'Gross m²', 'Circulation m²'], viewport.x + 4, cursor, viewport.width - 8)
      cursor += 12 * 6 + 8
      out += text(viewport.x + 4, cursor, `Total net ${statement.totalNet} m² · Total gross ${statement.totalGross} m² · Footprint ${statement.footprint} m² · ${statement.floors} floors`, 2.2, 'start', 700)
      cursor += 6
      for (const [key, value] of Object.entries(statement.definitions)) {
        out += text(viewport.x + 4, cursor, `${key}: ${value}`, 1.8, 'start', 400, '#555')
        cursor += 3.4
      }
    }
  }
  if (sheet.type === 'qa') {
    const issues = project.qa?.issues ?? []
    out += tableSvg(issues.map(issue => [issue.ruleId, issue.severity, issue.status, issue.message]), ['Rule', 'Sev.', 'Status', 'Message'], viewport.x + 4, viewport.y + 6, viewport.width - 8, { title: 'Quality issue register (automated checks, not approval)' })
    out += text(viewport.x + 4, viewport.y + viewport.height - 4, project.qa?.disclaimer ?? '', 1.8, 'start', 400, '#7a3a26')
  }
  if (sheet.type === 'cover') {
    let cursor = viewport.y + 12
    out += text(viewport.x + 4, cursor, docs?.titleBlock?.projectName ?? project.name, 7, 'start', 800); cursor += 12
    out += text(viewport.x + 4, cursor, docs?.titleBlock?.address ?? '', 3, 'start'); cursor += 10
    out += text(viewport.x + 4, cursor, `Sheet set · ${docs?.sheets?.length ?? 1} sheets · generated from the model`, 2.6, 'start', 400, '#555'); cursor += 12
    out += text(viewport.x + 4, cursor, 'Sheet index', 3, 'start', 700); cursor += 6
    for (const item of docs?.sheets ?? []) {
      out += text(viewport.x + 6, cursor, `${item.number}  ${item.title}`, 2.2, 'start')
      cursor += 4.2
    }
    cursor += 6
    out += text(viewport.x + 4, cursor, 'Notes', 2.6, 'start', 700); cursor += 5
    const notes = [
      'Generated from the model - verify dimensions, levels and notes before construction or use.',
      'Not a stamped document. Signature fields are intentionally blank.',
      'Status: Preliminary unless marked otherwise.',
      'Dimensions in millimetres unless noted; levels in metres from project datum 0.000.'
    ]
    for (const note of notes) { out += text(viewport.x + 6, cursor, note, 2, 'start'); cursor += 4 }
  }
  for (const annotation of (project.docs?.annotations ?? []).filter(item => item.sheetId === sheet.id)) {
    out += text(viewport.x + annotation.x, viewport.y + annotation.y, annotation.text, 2.2)
  }
  out += titleBlockSvg(project, sheet, docs?.titleBlock ?? defaultTitleBlock(project), width, height)
  out += '</svg>'
  return out
}

export function deriveDocs(project) {
  const previous = project.docs ?? {}
  const settings = defaultDocsSettings(previous)
  const titleBlock = { ...defaultTitleBlock(project), ...(previous.titleBlock ?? {}) }
  titleBlock.projectName = previous.titleBlock?.projectName ?? project.name
  const revisions = previous.revisions ?? [{ id: 'rev-1', code: 'P1', date: (project.updatedAt ?? '').slice(0, 10), description: 'Preliminary issue', by: 'RAC Workspace', status: 'Preliminary' }]
  const sheetEdits = previous.sheetEdits ?? {}
  const removedSheets = new Set(previous.removedSheets ?? [])
  const floors = project.building.floors
  const definitions = []
  definitions.push({ id: 'sheet-cover', number: '000', title: 'Cover and sheet index', type: 'cover', floorId: null, scheduleId: null, order: 0 })
  floors.forEach((floor, index) => definitions.push({ id: `sheet-plan-${floor.id}`, number: `1${String(index + 1).padStart(2, '0')}`, title: `${floor.name} floor plan`, type: 'plan', floorId: floor.id, scheduleId: null, order: 100 + index }))
  definitions.push({ id: 'sheet-roof', number: '199', title: 'Roof plan', type: 'roof', floorId: floors[floors.length - 1]?.id ?? null, scheduleId: null, order: 199 })
  definitions.push({ id: 'sheet-elevations', number: '201', title: 'Elevations N / S / E / W', type: 'elevation', floorId: null, scheduleId: null, order: 200 })
  definitions.push({ id: 'sheet-section', number: '301', title: 'Section A-A', type: 'section', floorId: null, scheduleId: null, order: 300 })
  const schedules = scheduleDefinitions(project)
  schedules.forEach((schedule, index) => definitions.push({ id: `sheet-${schedule.id}`, number: `4${String(index + 1).padStart(2, '0')}`, title: schedule.name, type: 'schedule', floorId: null, scheduleId: schedule.id, order: 400 + index }))
  definitions.push({ id: 'sheet-area', number: '501', title: 'Area statement', type: 'area', floorId: null, scheduleId: null, order: 500 })
  definitions.push({ id: 'sheet-qa', number: '601', title: 'Quality issue register', type: 'qa', floorId: null, scheduleId: null, order: 600 })
  const sheets = definitions
    .filter(definition => !removedSheets.has(definition.id))
    .map(definition => {
      const edit = sheetEdits[definition.id] ?? {}
      return {
        ...definition,
        size: edit.size ?? settings.print.paper,
        orientation: edit.orientation ?? settings.print.orientation,
        scale: edit.scale ?? (definition.type === 'plan' || definition.type === 'roof' || definition.type === 'elevation' || definition.type === 'section' ? `1:${fitScale(project, 300, 180)}` : '-'),
        revision: edit.revision ?? revisions[revisions.length - 1]?.code ?? 'P1',
        status: edit.status ?? titleBlock.status,
        notes: edit.notes ?? [],
        enabled: edit.enabled ?? true
      }
    })
    .sort((a, b) => a.order - b.order)
  return {
    version: DOCS_MODEL_VERSION,
    disclaimer: DOCS_DISCLAIMER,
    titleBlock,
    sheets,
    views: sheets.map(sheet => ({ id: `view-${sheet.id}`, sheetId: sheet.id, type: sheet.type, floorId: sheet.floorId, scale: sheet.scale, cutPlane: settings.cutPlane })),
    dimensions: previous.dimensions ?? [],
    annotations: previous.annotations ?? [],
    schedules,
    areaStatement: areaStatement(project),
    revisions,
    printSettings: settings.print,
    settings,
    sectionLine: previous.sectionLine ?? { x1: 0, z1: round3(project.building.depth / 2), x2: round3(project.building.width), z2: round3(project.building.depth / 2) },
    removedSheets: previous.removedSheets ?? [],
    sheetEdits
  }
}

export function withDocs(project) {
  project.docs = deriveDocs(project)
  return project
}

// Edits ---------------------------------------------------------------------

function finish(project) {
  project.updatedAt = new Date().toISOString()
  project.docs = deriveDocs(project)
  return project
}

export function setTitleBlock(project, changes) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  if (changes.status && !DRAWING_STATUSES.includes(changes.status)) throw new RangeError('Choose a drawing status from the list.')
  next.docs.titleBlock = { ...next.docs.titleBlock, ...changes }
  return finish(next)
}

export function addRevision(project, { code, description, by = 'RAC Workspace', status = 'Preliminary' }) {
  const trimmed = String(description ?? '').trim()
  if (!code) throw new RangeError('Give the revision a code, e.g. P2 or C1.')
  if (trimmed.length < 3) throw new RangeError('Describe the revision before adding it.')
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  next.docs.revisions = [...(next.docs.revisions ?? []), { id: `rev-${Date.now().toString(36)}`, code, date: new Date().toISOString().slice(0, 10), description: trimmed, by, status }]
  next.docs.titleBlock = { ...next.docs.titleBlock, revision: code }
  return finish(next)
}

export function updateSheet(project, id, changes) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  if (!next.docs.sheets.some(sheet => sheet.id === id)) throw new RangeError('That sheet no longer exists.')
  if (changes.scale && changes.scale !== '-' && !/^1:\d+$/.test(String(changes.scale))) throw new RangeError('Scale must look like 1:100.')
  if (changes.status && !DRAWING_STATUSES.includes(changes.status)) throw new RangeError('Choose a drawing status from the list.')
  next.docs.sheetEdits = { ...(next.docs.sheetEdits ?? {}), [id]: { ...(next.docs.sheetEdits?.[id] ?? {}), ...changes } }
  return finish(next)
}

export function removeSheet(project, id) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  if (!next.docs.sheets.some(sheet => sheet.id === id)) throw new RangeError('That sheet no longer exists.')
  next.docs.removedSheets = [...new Set([...(next.docs.removedSheets ?? []), id])]
  return finish(next)
}

export function restoreSheet(project, id) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  next.docs.removedSheets = (next.docs.removedSheets ?? []).filter(item => item !== id)
  return finish(next)
}

export function setDocsSettings(project, changes) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  const settings = defaultDocsSettings(next.docs)
  next.docs.titleBlock = next.docs.titleBlock ?? defaultTitleBlock(next)
  next.docs.settings = { ...settings, ...changes, print: { ...settings.print, ...(changes.print ?? {}) } }
  next.docs.printSettings = next.docs.settings.print
  return finish(next)
}

export function setSectionLine(project, { x1, z1, x2, z2 }) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  const values = [x1, z1, x2, z2].map(Number)
  if (values.some(value => !Number.isFinite(value))) throw new RangeError('Section line coordinates must be numbers.')
  next.docs.sectionLine = { x1: round3(values[0]), z1: round3(values[1]), x2: round3(values[2]), z2: round3(values[3]) }
  return finish(next)
}

export function addSheetAnnotation(project, sheetId, { text: note, x = 20, y = 40 }) {
  const message = String(note ?? '').trim()
  if (message.length < 2) throw new RangeError('Write the note text before adding it.')
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  if (!next.docs.sheets.some(sheet => sheet.id === sheetId)) throw new RangeError('Choose an existing sheet.')
  next.docs.annotations = [...(next.docs.annotations ?? []), { id: `ann-${Date.now().toString(36)}`, sheetId, text: message, x: Number(x) || 20, y: Number(y) || 40 }]
  return finish(next)
}

export function removeSheetAnnotation(project, id) {
  const next = structuredClone(project)
  next.docs = next.docs ?? deriveDocs(next)
  const before = next.docs.annotations?.length ?? 0
  next.docs.annotations = (next.docs.annotations ?? []).filter(item => item.id !== id)
  if (next.docs.annotations.length === before) throw new RangeError('That annotation no longer exists.')
  return finish(next)
}
