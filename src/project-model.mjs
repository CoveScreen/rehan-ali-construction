const styles = new Set(['Modern', 'Contemporary', 'Classic'])
const intents = new Set(['New space', 'Change existing space', 'Still exploring'])
const minimumDemoRate = 500
const maximumDemoRate = 5000

export const initialHouseConfig = Object.freeze({
  width: 12,
  depth: 16,
  floors: 2,
  bedrooms: 4,
  style: 'Modern',
  exterior: '#d5d1c5',
  roof: '#3e4943',
  stage: 4,
  demoRate: 1500
})

export function calculateEstimate(config) {
  if (!isValidHouseConfig(config)) {
    throw new RangeError('Estimate requires a valid concept configuration.')
  }
  const footprintArea = config.width * config.depth
  const grossFloorArea = footprintArea * config.floors
  return {
    footprintArea,
    grossFloorArea,
    rate: config.demoRate,
    total: grossFloorArea * config.demoRate
  }
}

export function createPlanLayout(config) {
  if (!isValidHouseConfig(config)) {
    throw new RangeError('Layout requires a valid concept configuration.')
  }

  const privateWidth = config.width * 0.6
  const sharedWidth = config.width - privateWidth
  const bedroomRows = Math.ceil(config.bedrooms / 2)
  const bedroomDepth = Math.min(config.depth * 0.62, (config.bedrooms * 14) / privateWidth)
  const bedroomRoomDepth = bedroomDepth / bedroomRows
  const bedroomRoomWidth = privateWidth / 2
  const rooms = []

  for (let index = 0; index < config.bedrooms; index += 1) {
    const row = Math.floor(index / 2)
    const column = index % 2
    rooms.push({
      label: `Bedroom ${index + 1}`,
      kind: 'bedroom',
      x: column * bedroomRoomWidth,
      y: row * bedroomRoomDepth,
      width: bedroomRoomWidth,
      depth: bedroomRoomDepth
    })
  }

  if (config.bedrooms % 2 === 1) {
    rooms.push({
      label: 'Shared area',
      kind: 'flex',
      x: bedroomRoomWidth,
      y: (bedroomRows - 1) * bedroomRoomDepth,
      width: bedroomRoomWidth,
      depth: bedroomRoomDepth
    })
  }

  const serviceDepth = config.depth - bedroomDepth
  const serviceRoomDepth = serviceDepth * 0.28
  rooms.push(
    {
      label: 'Bathroom',
      kind: 'bathroom',
      x: 0,
      y: bedroomDepth,
      width: privateWidth / 2,
      depth: serviceRoomDepth
    },
    {
      label: 'Flex',
      kind: 'flex',
      x: privateWidth / 2,
      y: bedroomDepth,
      width: privateWidth / 2,
      depth: serviceRoomDepth
    },
    {
      label: 'Hall',
      kind: 'hall',
      x: 0,
      y: bedroomDepth + serviceRoomDepth,
      width: privateWidth,
      depth: serviceDepth - serviceRoomDepth
    },
    {
      label: 'Living',
      kind: 'living',
      x: privateWidth,
      y: 0,
      width: sharedWidth,
      depth: config.depth * 0.58
    },
    {
      label: 'Kitchen',
      kind: 'kitchen',
      x: privateWidth,
      y: config.depth * 0.58,
      width: sharedWidth,
      depth: config.depth * 0.42
    }
  )

  return { width: config.width, depth: config.depth, rooms }
}

export function isValidConceptDraft(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return value.version === 1 &&
    typeof value.savedAt === 'string' &&
    Number.isFinite(Date.parse(value.savedAt)) &&
    typeof value.projectName === 'string' &&
    value.projectName.trim().length > 0 &&
    value.projectName.length <= 80 &&
    intents.has(value.intent) &&
    typeof value.brief === 'string' &&
    value.brief.length <= 2000 &&
    isValidHouseConfig(value.config)
}

function isValidHouseConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Number.isInteger(value.width) && value.width >= 8 && value.width <= 20 &&
    Number.isInteger(value.depth) && value.depth >= 10 && value.depth <= 25 &&
    Number.isInteger(value.floors) && value.floors >= 1 && value.floors <= 3 &&
    Number.isInteger(value.bedrooms) && value.bedrooms >= 2 && value.bedrooms <= 6 &&
    styles.has(value.style) &&
    typeof value.exterior === 'string' && /^#[\da-f]{6}$/i.test(value.exterior) &&
    typeof value.roof === 'string' && /^#[\da-f]{6}$/i.test(value.roof) &&
    Number.isInteger(value.stage) && value.stage >= 0 && value.stage <= 4 &&
    Number.isInteger(value.demoRate) && value.demoRate >= minimumDemoRate && value.demoRate <= maximumDemoRate
}
