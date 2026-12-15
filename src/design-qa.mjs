// Part 2.6 - Compliance and quality: a rule engine over the model.
// Automated model checking only: not statutory approval, not legal compliance.

import { ROOM_RULES } from './design-catalog.mjs'
import { pointInPolygon, polygonArea, polygonCentroid, polygonIsWatertight } from './design-arch.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000
const round1 = value => Math.round((Number(value) || 0) * 10) / 10

export const QA_MODEL_VERSION = 1
export const QA_DISCLAIMER = 'Automated checks help catch issues - they do not replace authority approval or professional review.'
export const QA_STATUSES = Object.freeze(['PASS', 'FAIL', 'WARN', 'INFO', 'NOT CHECKED'])
export const ISSUE_STATUSES = Object.freeze(['open', 'in-review', 'resolved', 'accepted-risk', 'false-positive'])
export const ISSUE_ASSIGNEES = Object.freeze(['unassigned', 'architect', 'structural engineer', 'MEP engineer', 'contractor', 'client'])
export const QA_CATEGORIES = Object.freeze(['rooms', 'doors', 'stairs', 'egress', 'accessibility', 'fire', 'wet-areas', 'drawing-quality', 'model-quality'])

export const JURISDICTION_PRESETS = Object.freeze([
  {
    id: 'common-practice',
    label: 'Common practice (verify with the authority)',
    source: 'common practice',
    note: 'Typical residential dimensions. Confirm every limit with the local authority before relying on it.',
    thresholds: {
      habitableHeight: 2.4, wetHeight: 2.1, corridorHeight: 2.1,
      ventHabitable: 0.1, ventWet: 0.05,
      doorEntry: 0.9, doorBedroom: 0.8, doorBathroom: 0.7, doorOther: 0.75, doorHeight: 2.0,
      stairWidth: 0.9, stairRiserMax: 0.19, stairGoingMin: 0.25, stairRuleMin: 0.6, stairRuleMax: 0.64,
      headroom: 2.0, maxRisers: 18, handrailMin: 0.9, handrailMax: 1.1,
      rampSlope: 1 / 12, wcTurning: 1.5, maxTravel: 30, deadEnd: 6
    }
  },
  {
    id: 'pk-residential',
    label: 'Pakistan residential practice (verify with LDA / CDA / KDA)',
    source: 'selected by-law preset',
    note: 'Residential practice values. Bye-laws differ by city; the app does not claim LDA compliance.',
    thresholds: {
      habitableHeight: 2.4, wetHeight: 2.1, corridorHeight: 2.1,
      ventHabitable: 0.1, ventWet: 0.05,
      doorEntry: 0.9, doorBedroom: 0.8, doorBathroom: 0.7, doorOther: 0.75, doorHeight: 2.0,
      stairWidth: 0.9, stairRiserMax: 0.19, stairGoingMin: 0.25, stairRuleMin: 0.6, stairRuleMax: 0.64,
      headroom: 2.0, maxRisers: 18, handrailMin: 0.9, handrailMax: 1.1,
      rampSlope: 1 / 12, wcTurning: 1.5, maxTravel: 30, deadEnd: 6
    }
  },
  {
    id: 'accessible',
    label: 'Accessibility-focused',
    source: 'selected by-law preset',
    note: 'Accessibility values for step-free design. Verify against the applicable accessibility standard.',
    thresholds: {
      habitableHeight: 2.5, wetHeight: 2.2, corridorHeight: 2.2,
      ventHabitable: 0.12, ventWet: 0.06,
      doorEntry: 1.0, doorBedroom: 0.9, doorBathroom: 0.85, doorOther: 0.9, doorHeight: 2.1,
      stairWidth: 1.1, stairRiserMax: 0.18, stairGoingMin: 0.28, stairRuleMin: 0.6, stairRuleMax: 0.64,
      headroom: 2.1, maxRisers: 16, handrailMin: 0.9, handrailMax: 1.0,
      rampSlope: 1 / 12, wcTurning: 1.5, maxTravel: 25, deadEnd: 4
    }
  }
])

export const RULE_DEFINITIONS = Object.freeze([
  { id: 'ROOM_MIN_AREA', category: 'rooms', name: 'Room minimum area', description: 'Each room should meet the guidance area for its type.', appliesTo: 'room', severity: 'error', source: 'common practice' },
  { id: 'ROOM_MIN_DIMENSION', category: 'rooms', name: 'Room minimum width', description: 'A room should be at least the guidance width in both directions.', appliesTo: 'room', severity: 'warn', source: 'common practice' },
  { id: 'ROOM_CEILING_HEIGHT', category: 'rooms', name: 'Ceiling height', description: 'Habitable rooms need enough clear height; bathrooms and kitchens need less.', appliesTo: 'room', severity: 'error', source: 'selected by-law preset' },
  { id: 'ROOM_VENTILATION', category: 'rooms', name: 'Openable window ratio', description: 'Openable window area should be a share of the floor area.', appliesTo: 'room', severity: 'error', source: 'selected by-law preset' },
  { id: 'ROOM_NATURAL_LIGHT', category: 'rooms', name: 'Natural light proxy', description: 'Window area compared with floor area (a proxy, not a daylight calculation).', appliesTo: 'room', severity: 'info', source: 'common practice' },
  { id: 'ROOM_UNASSIGNED_TYPE', category: 'rooms', name: 'Room type confirmed', description: 'Rooms left as "flexible space" should be confirmed.', appliesTo: 'room', severity: 'info', source: 'project rule' },
  { id: 'ROOM_UNNAMED', category: 'rooms', name: 'Room named', description: 'Give every room a name.', appliesTo: 'room', severity: 'warn', source: 'project rule' },
  { id: 'ROOM_WATERTIGHT', category: 'rooms', name: 'Room boundary closed', description: 'A room boundary must be a closed polygon.', appliesTo: 'room', severity: 'error', source: 'project rule' },
  { id: 'ROOM_DUPLICATE', category: 'rooms', name: 'No duplicate rooms', description: 'Two rooms at the same place with the same area are probably duplicates.', appliesTo: 'room', severity: 'warn', source: 'project rule' },
  { id: 'ROOM_OUTSIDE', category: 'rooms', name: 'Room inside the footprint', description: 'Rooms must stay inside the building outline.', appliesTo: 'room', severity: 'error', source: 'project rule' },
  { id: 'ROOM_MISSING_LEVEL', category: 'rooms', name: 'Room has a level', description: 'Every room belongs to an existing floor.', appliesTo: 'room', severity: 'error', source: 'project rule' },
  { id: 'DOOR_WIDTH', category: 'doors', name: 'Door clear width', description: 'Doors need enough clear width for their use.', appliesTo: 'door', severity: 'error', source: 'selected by-law preset' },
  { id: 'DOOR_HEIGHT', category: 'doors', name: 'Door height', description: 'Door height should be at least the preset minimum.', appliesTo: 'door', severity: 'warn', source: 'selected by-law preset' },
  { id: 'DOOR_ORPHAN', category: 'doors', name: 'Door has a host wall', description: 'Every door and window needs a wall.', appliesTo: 'door', severity: 'error', source: 'project rule' },
  { id: 'STAIR_RISER_2RG', category: 'stairs', name: 'Stair 2R + G comfort', description: 'Two risers plus one going should sit in the comfort band.', appliesTo: 'stair', severity: 'warn', source: 'selected by-law preset' },
  { id: 'STAIR_MAX_RISERS', category: 'stairs', name: 'Maximum risers per flight', description: 'Long flights need a landing.', appliesTo: 'stair', severity: 'warn', source: 'selected by-law preset' },
  { id: 'STAIR_HEADROOM', category: 'stairs', name: 'Stair headroom', description: 'At least 2.0 m clear headroom over the stair.', appliesTo: 'stair', severity: 'error', source: 'selected by-law preset' },
  { id: 'STAIR_WIDTH', category: 'stairs', name: 'Stair width', description: 'Stairs should be at least the preset width.', appliesTo: 'stair', severity: 'warn', source: 'selected by-law preset' },
  { id: 'EGRESS_EXIT', category: 'egress', name: 'Exit from every floor', description: 'Every occupied floor needs a door to outside or an identified exit.', appliesTo: 'level', severity: 'error', source: 'common practice' },
  { id: 'EGRESS_TRAVEL', category: 'egress', name: 'Travel distance', description: 'Schematic distance from the farthest room to the nearest exit.', appliesTo: 'level', severity: 'warn', source: 'common practice' },
  { id: 'ACCESS_RAMP_SLOPE', category: 'accessibility', name: 'Ramp slope', description: 'Accessible ramps should not be steeper than 1:12.', appliesTo: 'project', severity: 'warn', source: 'selected by-law preset' },
  { id: 'ACCESS_STEP_FREE', category: 'accessibility', name: 'Step-free route', description: 'A step-free route needs a ramp or a lift for upper floors.', appliesTo: 'project', severity: 'info', source: 'project rule' },
  { id: 'ACCESS_WC_TURNING', category: 'accessibility', name: 'WC turning space', description: 'A wheelchair needs about 1500 mm to turn in a WC.', appliesTo: 'room', severity: 'warn', source: 'selected by-law preset' },
  { id: 'FIRE_SMOKE_DETECTOR', category: 'fire', name: 'Smoke detection per floor', description: 'Each floor should have smoke or heat detection.', appliesTo: 'level', severity: 'warn', source: 'common practice' },
  { id: 'FIRE_GAS_DETECTOR', category: 'fire', name: 'Gas / CO detection', description: 'Gas appliances should have a CO detector nearby.', appliesTo: 'project', severity: 'warn', source: 'common practice' },
  { id: 'WET_FLOOR_DRAIN', category: 'wet-areas', name: 'Wet area floor drain', description: 'Bathrooms, kitchens, laundry and balconies need a floor drain.', appliesTo: 'room', severity: 'warn', source: 'common practice' },
  { id: 'WET_WATERPROOFING', category: 'wet-areas', name: 'Waterproofing and tiled finish', description: 'Wet rooms need a waterproofing flag and water-resistant finishes.', appliesTo: 'room', severity: 'warn', source: 'common practice' },
  { id: 'WET_SOCKET_SHOWER', category: 'wet-areas', name: 'No socket in the shower zone', description: 'Electrical sockets must stay clear of showers.', appliesTo: 'project', severity: 'error', source: 'project rule' },
  { id: 'CLASH_COORDINATION', category: 'model-quality', name: 'Service coordination', description: 'Hard clashes between services and structure.', appliesTo: 'project', severity: 'error', source: 'project rule' },
  { id: 'QA_DUPLICATE_ID', category: 'model-quality', name: 'Unique element IDs', description: 'Every element needs a unique ID.', appliesTo: 'project', severity: 'error', source: 'project rule' },
  { id: 'QA_INVALID_NUMBER', category: 'model-quality', name: 'Valid numbers', description: 'No NaN or infinite dimensions.', appliesTo: 'project', severity: 'error', source: 'project rule' },
  { id: 'QA_UNASSIGNED_AREA', category: 'model-quality', name: 'Unassigned floor area', description: 'Floor area not covered by rooms or walls.', appliesTo: 'level', severity: 'info', source: 'project rule' },
  { id: 'QA_TITLE_BLOCK', category: 'drawing-quality', name: 'Title block complete', description: 'Project name, drawing number, scale and date must be filled.', appliesTo: 'project', severity: 'warn', source: 'project rule' },
  { id: 'QA_NORTH_ARROW', category: 'drawing-quality', name: 'North arrow shown', description: 'Plans should show a north arrow.', appliesTo: 'project', severity: 'info', source: 'project rule' }
])

const RULE_BY_ID = new Map(RULE_DEFINITIONS.map(rule => [rule.id, rule]))

export function defaultQaSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    presetId: prior.presetId ?? 'common-practice',
    enabledCategories: { ...Object.fromEntries(QA_CATEGORIES.map(category => [category, true])), ...(prior.enabledCategories ?? {}) },
    autoRun: prior.autoRun ?? true,
    showResolved: prior.showResolved ?? false,
    customThresholds: prior.customThresholds ?? {}
  }
}

export function qaThresholds(settings = {}) {
  const preset = JURISDICTION_PRESETS.find(item => item.id === settings.presetId) ?? JURISDICTION_PRESETS[0]
  return { ...preset.thresholds, ...(settings.customThresholds ?? {}) }
}

function floorOf(project, floorId) {
  return project.building.floors.find(floor => floor.id === floorId) ?? null
}

function roomBounds(room) {
  const xs = room.boundary.map(point => point.x)
  const zs = room.boundary.map(point => point.z)
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs), width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...zs) - Math.min(...zs) }
}

function windowAreaForRoom(project, room) {
  const bounds = roomBounds(room)
  const expand = 0.4
  let area = 0
  for (const opening of project.arch?.openings ?? []) {
    if (opening.kind !== 'window' || opening.floorId !== room.floorId) continue
    const host = project.arch.walls.find(wall => wall.id === opening.hostWallId)
    if (!host) continue
    const point = wallPoint(host, opening.positionAlongWall)
    if (point.x >= bounds.minX - expand && point.x <= bounds.maxX + expand && point.z >= bounds.minZ - expand && point.z <= bounds.maxZ + expand) {
      area += opening.width * opening.height
    }
  }
  return round3(area)
}

function wallPoint(wall, position) {
  const points = wall.points ?? []
  let remaining = Math.max(0, position)
  for (let index = 0; index < points.length - 1; index += 1) {
    const a = points[index]
    const b = points[index + 1]
    const length = Math.hypot(b.x - a.x, b.z - a.z)
    if (length < 0.001) continue
    if (remaining <= length || index === points.length - 2) {
      const t = Math.min(1, remaining / length)
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }
    }
    remaining -= length
  }
  return points[0] ?? { x: 0, z: 0 }
}

function result(ruleId, status, { value = null, threshold = null, message, fix = null, elementIds = [], location = null } = {}) {
  const rule = RULE_BY_ID.get(ruleId) ?? { category: 'model-quality', severity: 'info', source: 'project rule' }
  return {
    id: `result-${ruleId}-${elementIds.join('-') || 'project'}`, ruleId,
    category: rule.category, severity: rule.severity, source: rule.source,
    status, value, threshold, message, fix, elementIds, location, name: rule.name
  }
}

export function deriveQa(project) {
  const previous = project.qa ?? {}
  const settings = defaultQaSettings(previous)
  const thresholds = qaThresholds(settings)
  const ruleEdits = previous.ruleEdits ?? {}
  const results = []
  const rooms = project.arch?.rooms ?? []
  const floors = project.building.floors
  const openings = project.arch?.openings ?? []
  const stairs = project.arch?.stairs ?? []
  const ramps = project.arch?.ramps ?? []
  const lifts = project.arch?.lifts ?? []
  const mep = project.mep
  const enabled = ruleId => {
    const rule = RULE_BY_ID.get(ruleId)
    if (!rule) return true
    if (settings.enabledCategories[rule.category] === false) return false
    return ruleEdits[ruleId]?.enabled !== false
  }
  const push = (ruleId, status, options) => { if (enabled(ruleId)) results.push(result(ruleId, status, options)) }

  // Rooms
  for (const room of rooms) {
    const rule = ROOM_RULES[room.type] ?? ROOM_RULES.other
    const bounds = roomBounds(room)
    const area = round3(room.netArea)
    const ids = [room.id]
    const location = polygonCentroid(room.boundary)
    push('ROOM_MIN_AREA', area >= rule.minArea ? 'PASS' : 'FAIL', {
      value: area, threshold: rule.minArea, elementIds: ids, location,
      message: area >= rule.minArea ? `${room.name}: ${area} m² meets the ${rule.minArea} m² guidance.` : `${room.name} is ${area} m²; ${rule.label.toLowerCase()} guidance starts at ${rule.minArea} m².`,
      fix: 'Enlarge the room or choose a different room type.'
    })
    const minSide = round3(Math.min(bounds.width, bounds.depth))
    push('ROOM_MIN_DIMENSION', minSide >= rule.minDimension ? 'PASS' : 'WARN', {
      value: minSide, threshold: rule.minDimension, elementIds: ids, location,
      message: minSide >= rule.minDimension ? `${room.name}: ${minSide} m minimum width.` : `${room.name} is only ${minSide} m wide; guidance is ${rule.minDimension} m.`,
      fix: 'Widen the room or change its type.'
    })
    const slab = project.struct?.slabs.find(item => item.floorId === room.floorId)
    const clearHeight = slab ? round3(project.building.floorHeight - slab.thickness) : null
    const required = room.wet ? thresholds.wetHeight : thresholds.habitableHeight
    if (clearHeight == null) {
      push('ROOM_CEILING_HEIGHT', 'NOT CHECKED', { elementIds: ids, location, message: `${room.name}: no slab to measure clear height.`, threshold: required })
    } else {
      push('ROOM_CEILING_HEIGHT', clearHeight >= required ? 'PASS' : 'FAIL', {
        value: clearHeight, threshold: required, elementIds: ids, location,
        message: clearHeight >= required ? `${room.name}: ${clearHeight} m clear height.` : `${room.name} has ${clearHeight} m clear height; ${required} m is expected.`,
        fix: 'Raise the storey height or lower the floor build-up.'
      })
    }
    const windows = windowAreaForRoom(project, room)
    const ratioRequired = room.wet ? thresholds.ventWet : thresholds.ventHabitable
    const ratio = area > 0 ? round3(windows / area) : 0
    push('ROOM_VENTILATION', ratio >= ratioRequired ? 'PASS' : 'FAIL', {
      value: ratio, threshold: ratioRequired, elementIds: ids, location,
      message: ratio >= ratioRequired ? `${room.name}: ${round1(ratio * 100)}% window ratio.` : `${room.name} has ${round1(ratio * 100)}% window area; ${round1(ratioRequired * 100)}% is expected${windows === 0 ? ' (no window found)' : ''}.`,
      fix: 'Add or widen an openable window on this room.'
    })
    push('ROOM_NATURAL_LIGHT', windows / Math.max(0.1, area) >= 0.125 ? 'PASS' : 'INFO', {
      value: windows, threshold: round3(area * 0.125), elementIds: ids, location,
      message: `${room.name}: ${windows} m² window against a ${round3(area * 0.125)} m² daylight proxy.`,
      fix: 'Add a window or a borrowed light if the room feels dark.'
    })
    if (room.type === 'other') push('ROOM_UNASSIGNED_TYPE', 'INFO', { elementIds: ids, location, message: `${room.name} is still a flexible space. Confirm what it is.`, fix: 'Set the room type in the Rooms panel.' })
    if (!room.name || !String(room.name).trim()) push('ROOM_UNNAMED', 'WARN', { elementIds: ids, location, message: 'A room has no name.', fix: 'Name the room.' })
    push('ROOM_WATERTIGHT', polygonIsWatertight(room.boundary) ? 'PASS' : 'FAIL', { elementIds: ids, location, message: polygonIsWatertight(room.boundary) ? `${room.name}: boundary closed.` : `${room.name}: boundary is not closed.`, fix: 'Close the room polygon or redraw it.' })
    if (!floorOf(project, room.floorId)) push('ROOM_MISSING_LEVEL', 'FAIL', { elementIds: ids, message: `${room.name} is not on an existing floor.`, fix: 'Move it to an existing floor.' })
    if (room.boundary.some(point => point.x < -0.001 || point.z < -0.001 || point.x > project.building.width + 0.001 || point.z > project.building.depth + 0.001)) {
      push('ROOM_OUTSIDE', 'FAIL', { elementIds: ids, location, message: `${room.name} extends outside the building footprint.`, fix: 'Move the room inside the outline.' })
    }
    if (room.wet && room.type === 'bathroom') {
      const wc = (mep?.plumbing.fixtures ?? []).some(fixture => fixture.roomId === room.id && fixture.type === 'wc')
      if (wc) {
        const side = round3(Math.min(bounds.width, bounds.depth))
        push('ACCESS_WC_TURNING', side >= thresholds.wcTurning ? 'PASS' : 'WARN', { value: side, threshold: thresholds.wcTurning, elementIds: ids, location, message: side >= thresholds.wcTurning ? `${room.name}: ${side} m turning space.` : `${room.name} is ${side} m wide; 1500 mm is recommended for a WC.`, fix: 'Widen the bathroom or rearrange the fittings.' })
      }
    }
    const drain = (mep?.plumbing.drains ?? []).find(item => item.roomId === room.id)
    if (room.wet) {
      push('WET_FLOOR_DRAIN', drain ? 'PASS' : 'WARN', { elementIds: ids, location, message: drain ? `${room.name}: floor drain present.` : `${room.name} has no floor drain.`, fix: 'Add a floor drain in the MEP panel.' })
      const tiled = (project.arch?.finishes ?? []).some(finish => finish.roomId === room.id && finish.kind === 'wall-face' && finish.finishId === 'tile')
      push('WET_WATERPROOFING', tiled ? 'PASS' : 'WARN', { elementIds: ids, location, message: tiled ? `${room.name}: tiled wall finish.` : `${room.name} has no water-resistant wall finish.`, fix: 'Apply a tiled or waterproof finish.' })
    }
  }
  const seen = new Map()
  for (const room of rooms) {
    const centre = polygonCentroid(room.boundary)
    const key = `${room.floorId}:${Math.round(centre.x * 2)}-${Math.round(centre.z * 2)}`
    const prior = seen.get(key)
    if (prior && Math.abs(prior.netArea - room.netArea) < 0.5) {
      push('ROOM_DUPLICATE', 'WARN', { elementIds: [prior.id, room.id], location: centre, message: `${prior.name} and ${room.name} overlap or duplicate each other on the same floor.`, fix: 'Delete one of the rooms.' })
    } else {
      seen.set(key, room)
    }
  }

  // Doors
  for (const opening of openings) {
    const host = project.arch.walls.find(wall => wall.id === opening.hostWallId)
    if (!host) {
      push('DOOR_ORPHAN', 'FAIL', { elementIds: [opening.id], message: `${opening.mark} has no host wall.`, fix: 'Move it to a wall or delete it.' })
      continue
    }
    if (opening.kind !== 'door') continue
    const roomsOnFloor = rooms.filter(room => room.floorId === opening.floorId)
    const point = wallPoint(host, opening.positionAlongWall)
    const room = roomsOnFloor.find(item => pointInPolygon(point, item.boundary))
    const exterior = host.kind === 'exterior'
    const required = exterior ? thresholds.doorEntry : room?.type === 'bathroom' ? thresholds.doorBathroom : room?.type === 'bedroom' ? thresholds.doorBedroom : thresholds.doorOther
    const width = round3(opening.clearOpeningWidth ?? opening.width)
    push('DOOR_WIDTH', width >= required - 0.001 ? 'PASS' : 'FAIL', {
      value: width, threshold: required, elementIds: [opening.id], location: point,
      message: width >= required ? `${opening.mark}: ${Math.round(width * 1000)} mm clear width.` : `${opening.mark} is ${Math.round(width * 1000)} mm clear; ${Math.round(required * 1000)} mm is expected${exterior ? ' for the entry' : ''}.`,
      fix: 'Use a wider door leaf or a different door type.'
    })
    push('DOOR_HEIGHT', opening.height >= thresholds.doorHeight ? 'PASS' : 'WARN', {
      value: opening.height, threshold: thresholds.doorHeight, elementIds: [opening.id], location: point,
      message: opening.height >= thresholds.doorHeight ? `${opening.mark}: ${Math.round(opening.height * 1000)} mm high.` : `${opening.mark} is only ${Math.round(opening.height * 1000)} mm high.`,
      fix: 'Raise the opening if the lintel allows.'
    })
  }

  // Stairs
  const slabThickness = project.struct?.slabs[0]?.thickness ?? 0.15
  for (const stair of stairs) {
    const rule = round3(2 * stair.riserHeight + stair.going)
    push('STAIR_RISER_2RG', rule >= thresholds.stairRuleMin && rule <= thresholds.stairRuleMax ? 'PASS' : 'WARN', {
      value: rule, threshold: `${thresholds.stairRuleMin}-${thresholds.stairRuleMax}`, elementIds: [stair.id],
      message: `2R+G = ${rule} m (${Math.round(stair.riserHeight * 1000)} mm rise, ${Math.round(stair.going * 1000)} mm going).`,
      fix: 'Adjust the riser or going to land in the comfort band.'
    })
    const maxFlightRisers = Math.max(...(stair.flights ?? []).map(flight => flight.endRiser - flight.startRiser + 1), 0)
    push('STAIR_MAX_RISERS', maxFlightRisers <= thresholds.maxRisers ? 'PASS' : 'WARN', {
      value: maxFlightRisers, threshold: thresholds.maxRisers, elementIds: [stair.id],
      message: `Longest flight has ${maxFlightRisers} risers (limit ${thresholds.maxRisers}).`,
      fix: 'Add a landing or split the flight.'
    })
    const headroom = round3(project.building.floorHeight - slabThickness - 0.15)
    push('STAIR_HEADROOM', headroom >= thresholds.headroom ? 'PASS' : 'FAIL', {
      value: headroom, threshold: thresholds.headroom, elementIds: [stair.id],
      message: `Estimated headroom ${headroom} m under the slab.`,
      fix: 'Increase the storey height or move the stair opening.'
    })
    push('STAIR_WIDTH', stair.width >= thresholds.stairWidth ? 'PASS' : 'WARN', {
      value: stair.width, threshold: thresholds.stairWidth, elementIds: [stair.id],
      message: `Stair width ${stair.width} m (preset ${thresholds.stairWidth} m).`,
      fix: 'Widen the stair if the space allows.'
    })
  }

  // Egress: an exterior door, or a stair route to a floor that has one.
  const exteriorDoors = openings.filter(opening => {
    if (opening.kind !== 'door') return false
    const host = project.arch.walls.find(wall => wall.id === opening.hostWallId)
    return host?.kind === 'exterior'
  })
  const exteriorDoorFloors = new Set(exteriorDoors.map(opening => opening.floorId))
  const stairFloors = new Set(project.arch?.stairs?.flatMap(stair => [stair.fromFloorId, stair.toFloorId]) ?? [])
  const groundHasExit = floors.some(floor => floor.elevation === Math.min(...floors.map(item => item.elevation)) && exteriorDoorFloors.has(floor.id))
  for (const floor of floors) {
    const floorRooms = rooms.filter(room => room.floorId === floor.id)
    if (floorRooms.length === 0) continue
    const exits = exteriorDoors.filter(opening => opening.floorId === floor.id)
    const viaStair = exits.length === 0 && stairFloors.has(floor.id) && groundHasExit
    push('EGRESS_EXIT', exits.length > 0 || viaStair ? 'PASS' : 'FAIL', {
      value: exits.length, threshold: 1, elementIds: exits.length ? exits.map(opening => opening.id) : floorRooms.map(room => room.id),
      message: exits.length > 0 ? `${floor.name}: ${exits.length} exterior door${exits.length === 1 ? '' : 's'}.`
        : viaStair ? `${floor.name} exits through the stair to the ground floor (verify the stair is a protected route).`
          : `${floor.name} has rooms but no door to the outside and no stair route to an exit.`,
      fix: 'Add an exterior door or a stair to a floor with an exit.'
    })
    if (exits.length > 0) {
      let farthest = 0
      for (const room of floorRooms) {
        const centre = polygonCentroid(room.boundary)
        const nearest = Math.min(...exits.map(opening => {
          const host = project.arch.walls.find(wall => wall.id === opening.hostWallId)
          const point = host ? wallPoint(host, opening.positionAlongWall) : { x: 0, z: 0 }
          return Math.hypot(point.x - centre.x, point.z - centre.z)
        }))
        farthest = Math.max(farthest, nearest)
      }
      push('EGRESS_TRAVEL', farthest <= thresholds.maxTravel ? 'PASS' : 'WARN', {
        value: round1(farthest), threshold: thresholds.maxTravel, elementIds: [floor.id],
        message: farthest <= thresholds.maxTravel ? `${floor.name}: farthest schematic travel ${round1(farthest)} m.` : `${floor.name}: schematic travel ${round1(farthest)} m exceeds ${thresholds.maxTravel} m.`,
        fix: 'Add an exit or shorten the route. This is a straight-line proxy, not a walked path.'
      })
    }
  }

  // Accessibility
  for (const ramp of ramps) {
    const slope = ramp.run > 0 ? ramp.rise / ramp.run : 1
    push('ACCESS_RAMP_SLOPE', slope <= thresholds.rampSlope + 0.0001 ? 'PASS' : 'WARN', {
      value: round3(1 / Math.max(slope, 0.0001)), threshold: round3(1 / thresholds.rampSlope), elementIds: [ramp.id],
      message: `Ramp slope 1:${round1(1 / Math.max(slope, 0.0001))} (maximum 1:${Math.round(1 / thresholds.rampSlope)}).`,
      fix: 'Lengthen the ramp or add a landing.'
    })
  }
  if (floors.length > 1 && ramps.length === 0 && lifts.length === 0) {
    push('ACCESS_STEP_FREE', 'INFO', { elementIds: [], message: 'No step-free route to the upper floors (no ramp or lift).', fix: 'Add a ramp or a lift if step-free access is needed.' })
  }

  // Fire
  for (const floor of floors) {
    const detectors = (mep?.fire.devices ?? []).filter(device => device.floorId === floor.id && ['smoke', 'heat'].includes(device.type))
    push('FIRE_SMOKE_DETECTOR', detectors.length > 0 ? 'PASS' : 'WARN', {
      value: detectors.length, threshold: 1, elementIds: [floor.id],
      message: detectors.length > 0 ? `${floor.name}: ${detectors.length} smoke/heat detector${detectors.length === 1 ? '' : 's'}.` : `${floor.name} has no smoke or heat detector.`,
      fix: 'Add detection in the MEP panel.'
    })
  }
  const hasGas = (mep?.gas.appliances ?? []).length > 0
  const hasCo = (mep?.fire.devices ?? []).some(device => device.type === 'co')
  if (hasGas) push('FIRE_GAS_DETECTOR', hasCo ? 'PASS' : 'WARN', { elementIds: [], message: hasCo ? 'CO detection present.' : 'Gas appliances without a CO detector.', fix: 'Add a CO detector near the appliance.' })

  // Wet areas: socket in the shower zone
  const shower = (project.arch?.fixtures ?? []).find(fixture => fixture.type === 'shower')
  if (shower) {
    for (const device of mep?.electrical.devices ?? []) {
      if (!device.type.startsWith('socket')) continue
      const distance = Math.hypot(device.x - shower.x, device.z - shower.z)
      if (distance < 0.6) push('WET_SOCKET_SHOWER', 'FAIL', { value: round3(distance), threshold: 0.6, elementIds: [device.id, shower.id], location: { x: device.x, z: device.z }, message: `Socket ${device.mark} is ${round3(distance)} m from the shower.`, fix: 'Move the socket at least 600 mm away.' })
    }
  }

  // Coordination
  const hardClashes = (mep?.clashes ?? []).filter(clash => clash.severity === 'error')
  const softClashes = (mep?.clashes ?? []).filter(clash => clash.severity !== 'error')
  push('CLASH_COORDINATION', hardClashes.length === 0 ? (softClashes.length === 0 ? 'PASS' : 'INFO') : 'FAIL', {
    value: hardClashes.length, threshold: 0, elementIds: hardClashes.slice(0, 8).flatMap(clash => [clash.aId, clash.bId]),
    message: hardClashes.length > 0 ? `${hardClashes.length} hard clashes and ${softClashes.length} clearance warnings.` : `${softClashes.length} clearance warnings, no hard clashes.`,
    fix: 'Move the services or provide designed sleeves or openings.'
  })

  // Model quality
  const ids = []
  const collectIds = (list, floorScoped = false) => { for (const item of list ?? []) if (item?.id) ids.push(floorScoped && item.floorId ? `${item.floorId}:${item.id}` : item.id) }
  collectIds(project.arch?.walls, true); collectIds(project.arch?.rooms, true); collectIds(project.arch?.openings, true); collectIds(project.arch?.fixtures, true); collectIds(project.arch?.furniture, true)
  collectIds(project.struct?.columns); collectIds(project.struct?.beams); collectIds(project.struct?.slabs); collectIds(project.struct?.footings); collectIds(project.struct?.lintels)
  collectIds(project.mep?.electrical.devices); collectIds(project.mep?.plumbing.fixtures); collectIds(project.mep?.plumbing.pipes); collectIds(project.mep?.hvac.equipment); collectIds(project.mep?.shafts)
  const duplicateIds = [...new Set(ids.filter((id, index) => ids.indexOf(id) !== index))].map(key => key.split(':').pop())
  push('QA_DUPLICATE_ID', duplicateIds.length === 0 ? 'PASS' : 'FAIL', {
    value: duplicateIds.length, threshold: 0, elementIds: duplicateIds.slice(0, 8),
    message: duplicateIds.length === 0 ? 'All element IDs are unique.' : `Duplicate IDs: ${duplicateIds.slice(0, 5).join(', ')}.`,
    fix: 'Re-create the duplicated elements.'
  })
  const numericSets = [
    ...(project.arch?.walls ?? []).flatMap(wall => wall.points ?? []),
    ...(project.arch?.rooms ?? []).flatMap(room => room.boundary ?? []),
    ...(project.struct?.columns ?? []).map(column => ({ x: column.x, z: column.z })),
    ...(project.mep?.electrical.devices ?? []).map(device => ({ x: device.x, z: device.z }))
  ]
  const invalid = numericSets.filter(point => !Number.isFinite(point.x) || !Number.isFinite(point.z)).length
  push('QA_INVALID_NUMBER', invalid === 0 ? 'PASS' : 'FAIL', {
    value: invalid, threshold: 0, message: invalid === 0 ? 'All coordinates are finite.' : `${invalid} coordinates are NaN or infinite.`, fix: 'Delete or re-create the affected elements.'
  })
  for (const floor of floors) {
    const floorRooms = rooms.filter(room => room.floorId === floor.id)
    if (floorRooms.length === 0) continue
    const roomArea = floorRooms.reduce((sum, room) => sum + polygonArea(room.boundary), 0)
    const footprint = project.building.width * project.building.depth
    const unassigned = round3(footprint - roomArea)
    const share = footprint > 0 ? unassigned / footprint : 0
    if (share > 0.35) push('QA_UNASSIGNED_AREA', 'INFO', {
      value: unassigned, threshold: round3(footprint * 0.35), elementIds: [floor.id],
      message: `${floor.name}: ${unassigned} m² (${Math.round(share * 100)}%) not covered by rooms.`,
      fix: 'Add rooms for circulation or storage, or confirm the leftover area.'
    })
  }

  // Drawing quality
  const titleBlock = project.docs?.titleBlock ?? {}
  const missingTitle = ['projectName', 'drawingNumber', 'scale', 'date'].filter(field => !String(titleBlock[field] ?? '').trim())
  push('QA_TITLE_BLOCK', missingTitle.length === 0 ? 'PASS' : 'WARN', {
    value: missingTitle.length, threshold: 0, elementIds: missingTitle,
    message: missingTitle.length === 0 ? 'Title block fields are complete.' : `Title block missing: ${missingTitle.join(', ')}.`,
    fix: 'Fill the title block in the Documentation panel.'
  })
  push('QA_NORTH_ARROW', project.docs?.settings?.showNorthArrow !== false ? 'PASS' : 'INFO', {
    message: project.docs?.settings?.showNorthArrow !== false ? 'North arrow is shown.' : 'North arrow is turned off.',
    fix: 'Turn the north arrow on for printed plans.'
  })

  // Issues with persisted workflow state
  const issueStates = previous.issueStates ?? {}
  const issues = results.filter(item => ['FAIL', 'WARN', 'NOT CHECKED'].includes(item.status)).map(item => {
    const fingerprint = `${item.ruleId}:${item.elementIds.join(',') || 'project'}`
    const state = issueStates[fingerprint] ?? {}
    return {
      id: `issue-${fingerprint}`,
      fingerprint,
      ruleId: item.ruleId,
      severity: item.severity,
      status: state.status ?? 'open',
      assignee: state.assignee ?? 'unassigned',
      title: item.name,
      message: item.message,
      fix: item.fix,
      elementIds: item.elementIds,
      location: item.location,
      dueDate: state.dueDate ?? null,
      comments: state.comments ?? [],
      resolvedAt: state.resolvedAt ?? null
    }
  }).sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || ['error', 'warning', 'info'].indexOf(a.severity) - ['error', 'warning', 'info'].indexOf(b.severity))

  const counts = { pass: 0, fail: 0, warn: 0, info: 0, notChecked: 0 }
  for (const item of results) {
    if (item.status === 'PASS') counts.pass += 1
    else if (item.status === 'FAIL') counts.fail += 1
    else if (item.status === 'WARN') counts.warn += 1
    else if (item.status === 'INFO') counts.info += 1
    else counts.notChecked += 1
  }
  const checkable = counts.pass + counts.fail + counts.warn
  const score = checkable > 0 ? Math.round((counts.pass / checkable) * 100) : 0
  const byCategory = {}
  for (const category of QA_CATEGORIES) {
    const items = results.filter(item => item.category === category)
    byCategory[category] = {
      total: items.length,
      pass: items.filter(item => item.status === 'PASS').length,
      fail: items.filter(item => item.status === 'FAIL').length,
      warn: items.filter(item => item.status === 'WARN').length,
      notChecked: items.filter(item => item.status === 'NOT CHECKED').length
    }
  }
  const ruleList = RULE_DEFINITIONS.map(rule => ({
    ...rule,
    enabled: settings.enabledCategories[rule.category] !== false && ruleEdits[rule.id]?.enabled !== false,
    threshold: thresholds[rule.id] ?? null,
    custom: Boolean(ruleEdits[rule.id])
  }))
  return {
    version: QA_MODEL_VERSION,
    disclaimer: QA_DISCLAIMER,
    settings, thresholds, ruleList, results, issues,
    summary: { total: results.length, ...counts, score, byCategory, openIssues: issues.filter(issue => issue.status === 'open').length },
    snapshots: previous.snapshots ?? [],
    issueStates,
    ruleEdits
  }
}

export function withQa(project) {
  project.qa = deriveQa(project)
  return project
}

// Edits ---------------------------------------------------------------------

function finish(project) {
  project.updatedAt = new Date().toISOString()
  project.qa = deriveQa(project)
  return project
}

export function setQaPreset(project, presetId) {
  if (!JURISDICTION_PRESETS.some(preset => preset.id === presetId)) throw new RangeError('Choose a rule preset from the list.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  next.qa.settings = { ...defaultQaSettings(next.qa), presetId }
  return finish(next)
}

export function toggleQaRule(project, ruleId, enabled) {
  if (!RULE_BY_ID.has(ruleId)) throw new RangeError('That rule does not exist.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  next.qa.ruleEdits = { ...(next.qa.ruleEdits ?? {}), [ruleId]: { ...(next.qa.ruleEdits?.[ruleId] ?? {}), enabled: Boolean(enabled) } }
  return finish(next)
}

export function setQaCategory(project, category, enabled) {
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  const settings = defaultQaSettings(next.qa)
  next.qa.settings = { ...settings, enabledCategories: { ...settings.enabledCategories, [category]: Boolean(enabled) } }
  return finish(next)
}

export function setQaThreshold(project, key, value) {
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) throw new RangeError('Thresholds must be zero or a positive number.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  const settings = defaultQaSettings(next.qa)
  next.qa.settings = { ...settings, customThresholds: { ...settings.customThresholds, [key]: number } }
  return finish(next)
}

export function setIssueStatus(project, fingerprint, status) {
  if (!ISSUE_STATUSES.includes(status)) throw new RangeError('Choose an issue status from the list.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  const state = next.qa.issueStates?.[fingerprint] ?? {}
  next.qa.issueStates = {
    ...(next.qa.issueStates ?? {}),
    [fingerprint]: { ...state, status, resolvedAt: status === 'resolved' ? new Date().toISOString() : null }
  }
  return finish(next)
}

export function assignIssue(project, fingerprint, assignee) {
  if (!ISSUE_ASSIGNEES.includes(assignee)) throw new RangeError('Choose an assignee role from the list.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  next.qa.issueStates = { ...(next.qa.issueStates ?? {}), [fingerprint]: { ...(next.qa.issueStates?.[fingerprint] ?? {}), assignee } }
  return finish(next)
}

export function addIssueComment(project, fingerprint, text) {
  const message = String(text ?? '').trim()
  if (message.length < 2) throw new RangeError('Write a comment before adding it.')
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  const state = next.qa.issueStates?.[fingerprint] ?? {}
  next.qa.issueStates = {
    ...(next.qa.issueStates ?? {}),
    [fingerprint]: { ...state, comments: [...(state.comments ?? []), { id: `comment-${Date.now().toString(36)}`, text: message, at: new Date().toISOString() }] }
  }
  return finish(next)
}

export function saveQaSnapshot(project) {
  const next = structuredClone(project)
  next.qa = next.qa ?? deriveQa(next)
  const summary = next.qa.summary
  next.qa.snapshots = [...(next.qa.snapshots ?? []), {
    id: `snapshot-${Date.now().toString(36)}`,
    at: new Date().toISOString(),
    score: summary.score,
    pass: summary.pass, fail: summary.fail, warn: summary.warn, notChecked: summary.notChecked
  }].slice(-20)
  return finish(next)
}

export function qaIssuesCsv(project) {
  const issues = project.qa?.issues ?? []
  const headers = ['id', 'rule', 'severity', 'status', 'assignee', 'title', 'elements']
  const rows = issues.map(issue => [issue.id, issue.ruleId, issue.severity, issue.status, issue.assignee, issue.message.replace(/"/g, '""'), issue.elementIds.join(' ')])
  return [headers.join(','), ...rows.map(row => row.map(value => /[",\n]/.test(String(value)) ? `"${value}"` : value).join(','))].join('\n')
}
