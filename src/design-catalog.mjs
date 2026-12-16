// Static construction catalogue: materials, rates, room rules, stages, typologies.
// Pure data and formatting only — no geometry imports.

export const DESIGN_SCHEMA_VERSION = 7
export const STORAGE_KEY = 'rehan-construction-projects-v7'
export const LEGACY_STORAGE_KEY = 'rehan-construction-projects-v6'
export const LEGACY_V2_STORAGE_KEY = 'rehan-construction-projects-v5'
export const LEGACY_V3_STORAGE_KEY = 'rehan-construction-projects-v4'
export const LEGACY_V4_STORAGE_KEY = 'rehan-construction-projects-v3'
export const LEGACY_V5_STORAGE_KEY = 'rehan-construction-projects-v2'
export const REJECTED_KEY = 'rehan-construction-projects-rejected-v7'
export const MAX_RATE = 10_000_000

export const SQ_M_PER_MARLA = 25.2929
export const MARLAS_PER_KANAL = 20

export const LIMITS = Object.freeze({
  minWidth: 6, maxWidth: 30,
  minDepth: 6, maxDepth: 40,
  minFloorHeight: 2, maxFloorHeight: 5,
  minWallThickness: 0.08, maxWallThickness: 0.4,
  minPartitionThickness: 0.08, maxPartitionThickness: 0.4,
  maxFloors: 4, maxRoomsPerFloor: 40, minRoomSize: 0.8,
  minPier: 0.2, lintel: 0.2, minLintel: 0.15,
  slabThickness: 0.18, foundationThickness: 0.09,
  roofThickness: 0.24, roofOverhang: 0.35, parapetHeight: 0.6,
  stairRun: 4.2, stairWidth: 1.0, hallDepth: 2.2,
  minRate: 0, maxRate: MAX_RATE,
  epsilon: 0.001
})

// ---------------------------------------------------------------------------
// Material library (D8). Every material carries real properties; nothing is a
// bare colour. costRate is supply cost per m³ (masonry/concrete), per m²
// (finish/flooring/roofing/glazing) or per item (frames).
// ---------------------------------------------------------------------------

export const MATERIAL_CATEGORIES = Object.freeze(['masonry', 'concrete', 'finish', 'glazing', 'roofing', 'flooring'])

export const MATERIALS = Object.freeze({
  brick: { id: 'brick', name: 'Brick masonry', category: 'masonry', appliesTo: ['exterior-wall-core', 'partition-core', 'exterior-finish', 'roof-parapet'], thickness: 0.18, density: 1800, costRate: 900, colour: '#a76e54', textureSet: 'running-bond' },
  block: { id: 'block', name: 'Concrete block', category: 'masonry', appliesTo: ['exterior-wall-core', 'partition-core', 'exterior-finish'], thickness: 0.15, density: 1400, costRate: 650, colour: '#b9b7ae', textureSet: 'blockwork' },
  concrete: { id: 'concrete', name: 'Reinforced concrete', category: 'concrete', appliesTo: ['exterior-wall-core', 'partition-core', 'exterior-finish', 'floor-structure', 'roof', 'floor-finish'], thickness: 0.2, density: 2400, costRate: 1150, colour: '#a8aaa4', textureSet: 'board-formed' },
  plaster: { id: 'plaster', name: 'Cement plaster', category: 'finish', appliesTo: ['exterior-finish', 'interior-finish', 'ceiling'], thickness: 0.015, density: 1600, costRate: 60, colour: '#d8d3c7', textureSet: 'float-finish' },
  gypsum: { id: 'gypsum', name: 'Gypsum plaster', category: 'finish', appliesTo: ['interior-finish', 'ceiling'], thickness: 0.012, density: 800, costRate: 45, colour: '#e6e3da', textureSet: 'skim-coat' },
  tile: { id: 'tile', name: 'Ceramic tile', category: 'finish', appliesTo: ['interior-finish', 'floor-finish', 'ceiling'], thickness: 0.01, density: 2000, costRate: 130, colour: '#dfe9e7', textureSet: 'glazed-grid', wetArea: true, uValue: undefined },
  timber: { id: 'timber', name: 'Timber strip flooring', category: 'flooring', appliesTo: ['floor-finish', 'door-leaf'], thickness: 0.02, density: 650, costRate: 180, colour: '#b58c5a', textureSet: 'plank' },
  marble: { id: 'marble', name: 'Marble slab', category: 'flooring', appliesTo: ['floor-finish'], thickness: 0.02, density: 2700, costRate: 320, colour: '#dedbd2', textureSet: 'polished-marble' },
  terrazzo: { id: 'terrazzo', name: 'Terrazzo screed', category: 'flooring', appliesTo: ['floor-finish'], thickness: 0.02, density: 2300, costRate: 140, colour: '#d9d6cb', textureSet: 'terrazzo' },
  glass: { id: 'glass', name: 'Double glazing', category: 'glazing', appliesTo: ['window-glazing', 'partition-glazing'], thickness: 0.008, density: 2500, costRate: 260, colour: '#8faeb3', textureSet: 'glazing', uValue: 2.8 },
  aluminium: { id: 'aluminium', name: 'Aluminium frame', category: 'glazing', appliesTo: ['window-frame'], thickness: 0.05, density: 2700, costRate: 190, colour: '#8f9497', textureSet: 'anodised', uValue: 4.5 },
  slate: { id: 'slate', name: 'Slate roofing', category: 'roofing', appliesTo: ['roof'], thickness: 0.02, density: 2800, costRate: 210, colour: '#3e4943', textureSet: 'slate-course' }
})

export const ELEMENT_MATERIAL_OPTIONS = Object.freeze({
  'exterior-wall-core': ['brick', 'block', 'concrete'],
  'partition-core': ['brick', 'block', 'concrete'],
  'exterior-finish': ['plaster', 'brick', 'concrete', 'slate'],
  'interior-finish': ['plaster', 'gypsum', 'tile', 'brick'],
  'roof': ['slate', 'concrete', 'brick'],
  'roof-parapet': ['brick', 'concrete'],
  'floor-structure': ['concrete'],
  'floor-finish': ['timber', 'tile', 'marble', 'terrazzo', 'concrete'],
  'window-glazing': ['glass'],
  'window-frame': ['aluminium', 'timber'],
  'partition-glazing': ['glass'],
  'door-leaf': ['timber', 'glass'],
  'ceiling': ['plaster', 'gypsum', 'tile']
})

export const ROOM_FINISH_IDS = ELEMENT_MATERIAL_OPTIONS['floor-finish']

export function getMaterial(id) {
  return MATERIALS[id] ?? null
}

export function materialsFor(element) {
  return (ELEMENT_MATERIAL_OPTIONS[element] ?? []).map(id => MATERIALS[id]).filter(Boolean)
}

export function isMaterialAllowed(id, element) {
  return (ELEMENT_MATERIAL_OPTIONS[element] ?? []).includes(id)
}

export function getMaterialColor(name) {
  const material = MATERIALS[name]
  return material ? material.colour : '#d8d3c7'
}

const roomColors = Object.freeze({
  bedroom: '#e8e4d9', living: '#e0e6dd', kitchen: '#ebe2d3', bathroom: '#dfe9e7',
  hall: '#edece5', office: '#e4e6ed', storage: '#e9e1dc', other: '#e9e9df'
})

export function getRoomColor(type) {
  return roomColors[type] ?? roomColors.other
}

// ---------------------------------------------------------------------------
// Room rules (D13). Every type is documented; validation reads this table.
// ---------------------------------------------------------------------------

export const ROOM_RULES = Object.freeze({
  bedroom: { label: 'Bedroom', minArea: 6, minDimension: 2.2, ventilationRatio: 0.1, ventilationSeverity: 'error', wet: false, fixtures: [], adjacency: 'Accessed from circulation (hall or landing), not through another room.' },
  living: { label: 'Living / dining', minArea: 8, minDimension: 2.2, ventilationRatio: 0.1, ventilationSeverity: 'error', wet: false, fixtures: [], adjacency: 'Kitchen should be next to a living or dining space.' },
  kitchen: { label: 'Kitchen', minArea: 5, minDimension: 1.5, ventilationRatio: 0.1, ventilationSeverity: 'error', wet: true, fixtures: ['sink', 'cooktop', 'extract'], adjacency: 'Must not open directly into a bathroom; should be beside dining.' },
  bathroom: { label: 'Bathroom', minArea: 2.5, minDimension: 1.1, ventilationRatio: 0.1, ventilationSeverity: 'error', wet: true, fixtures: ['wc', 'basin', 'shower'], adjacency: 'Must not open directly into a kitchen.' },
  hall: { label: 'Hall / circulation', minArea: 2, minDimension: 0.9, ventilationRatio: 0, ventilationSeverity: 'none', wet: false, fixtures: [], adjacency: 'Connects every room by a door.' },
  office: { label: 'Office / study', minArea: 5, minDimension: 2, ventilationRatio: 0.1, ventilationSeverity: 'error', wet: false, fixtures: [], adjacency: 'Accessed from circulation.' },
  storage: { label: 'Storage', minArea: 1.5, minDimension: 0.9, ventilationRatio: 0, ventilationSeverity: 'none', wet: false, fixtures: [], adjacency: 'Accessed from circulation.' },
  other: { label: 'Flexible space', minArea: 1, minDimension: 0.8, ventilationRatio: 0, ventilationSeverity: 'none', wet: false, fixtures: [], adjacency: 'No special requirement.' }
})

export const ROOM_TYPES = Object.freeze(Object.keys(ROOM_RULES))

// ---------------------------------------------------------------------------
// Construction stages (D12). Stage 0 is site/setting-out only.
// ---------------------------------------------------------------------------

export const STAGES = Object.freeze([
  { id: 0, key: 'site', label: 'Site & setting out', description: 'Ground, survey and setting-out marks only.' },
  { id: 1, key: 'substructure', label: 'Substructure', description: 'Foundation pad and plinth.' },
  { id: 2, key: 'frame', label: 'Frame & slabs', description: 'Floor slabs and stair flights.' },
  { id: 3, key: 'envelope', label: 'Envelope', description: 'Exterior walls and roof.' },
  { id: 4, key: 'partitions', label: 'Partitions & rough-in', description: 'Interior partitions, junctions and door openings.' },
  { id: 5, key: 'finishes', label: 'Finishes & openings', description: 'Doors, windows, floor and wall finishes.' }
])

// ---------------------------------------------------------------------------
// Typologies (D3). Envelopes are external faces, metres.
// ---------------------------------------------------------------------------

export const PROJECT_TEMPLATES = Object.freeze([
  { id: 'standard-12x16', name: '12 × 16 m · 2 storeys (default)', width: 12, depth: 16, floors: 2, floorHeight: 2.8, wallThickness: 0.18, bedrooms: 5 },
  { id: '5-marla', name: '5 marla · 6 × 9 m · 2 storeys', width: 6, depth: 9, floors: 2, floorHeight: 2.8, wallThickness: 0.18, bedrooms: 4 },
  { id: '10-marla', name: '10 marla · 8 × 11 m · 2 storeys', width: 8, depth: 11, floors: 2, floorHeight: 2.8, wallThickness: 0.18, bedrooms: 5 },
  { id: '1-kanal', name: '1 kanal · 12 × 18 m · 2 storeys', width: 12, depth: 18, floors: 2, floorHeight: 3.0, wallThickness: 0.18, bedrooms: 5 },
  { id: 'narrow-lot', name: 'Narrow lot · 6 × 14 m · 2 storeys', width: 6, depth: 14, floors: 2, floorHeight: 2.8, wallThickness: 0.18, bedrooms: 4 }
])

export const DEFAULT_TEMPLATE_ID = 'standard-12x16'

// ---------------------------------------------------------------------------
// Rates (D9). PKR by default, decimals allowed, ceiling 10,000,000.
// Bands are by opening area: door small < 1.8, medium < 2.4, large ≥ 2.4 m²;
// window small < 1.2, medium < 2.2, large ≥ 2.2 m².
// ---------------------------------------------------------------------------

export const BASE_RATES = Object.freeze({
  substructure: 2400, slabs: 3200, exteriorMasonry: 3800, partitionMasonry: 3400,
  roof: 1200, externalFinish: 200, internalWallFinish: 160, floorFinish: 240,
  ceilingFinish: 140, skirting: 120, fixtureUnit: 12000, contingencyPercent: 10
})

export const DEFAULT_BAND_RATES = Object.freeze({
  doors: {
    small: { unit: 6500, area: 3200 },
    medium: { unit: 9000, area: 4500 },
    large: { unit: 14000, area: 6200 }
  },
  windows: {
    small: { unit: 5500, area: 3000 },
    medium: { unit: 8000, area: 4200 },
    large: { unit: 12000, area: 5600 }
  }
})

export const RATE_KEYS = Object.freeze([...Object.keys(BASE_RATES), 'contingencyPercent'])

export const RATE_LIBRARY = Object.freeze([
  { id: 'pk-demo-2026', name: 'Pakistan — demo market', currency: 'PKR', rates: { ...BASE_RATES, doors: DEFAULT_BAND_RATES.doors, windows: DEFAULT_BAND_RATES.windows } },
  { id: 'pk-economy', name: 'Pakistan — economy finishes', currency: 'PKR', rates: { ...BASE_RATES, externalFinish: 130, internalWallFinish: 100, floorFinish: 150, ceilingFinish: 90, skirting: 70, doors: { small: { unit: 4500, area: 2200 }, medium: { unit: 6500, area: 3000 }, large: { unit: 9500, area: 4200 } }, windows: { small: { unit: 3800, area: 2000 }, medium: { unit: 5600, area: 2800 }, large: { unit: 8500, area: 3600 } } } },
  { id: 'pk-premium', name: 'Pakistan — premium finishes', currency: 'PKR', rates: { ...BASE_RATES, exteriorMasonry: 5200, partitionMasonry: 4600, externalFinish: 380, internalWallFinish: 300, floorFinish: 520, ceilingFinish: 260, skirting: 220, doors: { small: { unit: 11000, area: 5600 }, medium: { unit: 16500, area: 8200 }, large: { unit: 26000, area: 12000 } }, windows: { small: { unit: 9500, area: 5200 }, medium: { unit: 14000, area: 7600 }, large: { unit: 22000, area: 10500 } } } }
])

export function cloneBandRates(source = DEFAULT_BAND_RATES) {
  return {
    doors: { small: { ...source.doors.small }, medium: { ...source.doors.medium }, large: { ...source.doors.large } },
    windows: { small: { ...source.windows.small }, medium: { ...source.windows.medium }, large: { ...source.windows.large } }
  }
}

export function getDefaultRates() {
  return { ...BASE_RATES, ...cloneBandRates() }
}

const isRate = value => Number.isFinite(value) && value >= 0 && value <= MAX_RATE

export function getEffectiveRates(estimateRates = {}) {
  const rates = { ...BASE_RATES, contingencyPercent: 10, ...cloneBandRates() }
  for (const key of Object.keys(BASE_RATES)) {
    if (isRate(estimateRates[key])) rates[key] = estimateRates[key]
  }
  if (Number.isFinite(estimateRates.contingencyPercent) && estimateRates.contingencyPercent >= 0 && estimateRates.contingencyPercent <= 50) {
    rates.contingencyPercent = estimateRates.contingencyPercent
  }
  for (const kind of ['doors', 'windows']) {
    for (const band of ['small', 'medium', 'large']) {
      const supplied = estimateRates?.[kind]?.[band]
      if (supplied && isRate(supplied.unit) && isRate(supplied.area)) rates[kind][band] = { unit: supplied.unit, area: supplied.area }
    }
  }
  return rates
}

export function openingBand(kind, width, height) {
  const area = width * height
  if (kind === 'door') return area < 1.8 ? 'small' : area < 2.4 ? 'medium' : 'large'
  return area < 1.2 ? 'small' : area < 2.2 ? 'medium' : 'large'
}

export function formatMoney(amount, currency = 'PKR', digits = 0) {
  if (!Number.isFinite(amount)) return 'not modelled'
  return `${currency} ${new Intl.NumberFormat('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount)}`
}

export function formatRate(amount, currency = 'PKR') {
  return formatMoney(amount, currency, 2)
}

// ---------------------------------------------------------------------------
// Units & precision (cross-cutting). Storage stays in metres and is never
// rounded for display only. Lengths show millimetre precision when the mm
// unit is selected; ft-in rounds to the nearest 1/16 inch.
// ---------------------------------------------------------------------------

function gcd(a, b) {
  return b === 0 ? a : gcd(b, a % b)
}

export function roundTo10mm(metres) {
  return Math.round(metres * 100) / 100
}

export function formatLength(metres, unit = 'm') {
  if (!Number.isFinite(metres)) return 'not modelled'
  if (unit === 'mm') return `${Math.round(metres * 1000)} mm`
  if (unit === 'ft-in') {
    const sixteenths = Math.round(Math.abs(metres) * 39.37007874 * 16)
    const feet = Math.floor(sixteenths / 192)
    const remainder = sixteenths % 192
    const inches = Math.floor(remainder / 16)
    const fraction = remainder % 16
    let inchLabel = `${inches}`
    if (fraction > 0) {
      const divisor = gcd(fraction, 16)
      inchLabel += ` ${fraction / divisor}/${16 / divisor}`
    }
    return `${metres < 0 ? '-' : ''}${feet}'-${inchLabel}"`
  }
  return `${(Math.round(metres * 1000) / 1000).toFixed(3).replace(/\.?0+$/, '')} m`
}

export function formatArea(sqMetres, unit = 'm2') {
  if (!Number.isFinite(sqMetres)) return 'not modelled'
  if (unit === 'marla') return `${(sqMetres / SQ_M_PER_MARLA).toFixed(2)} marla`
  if (unit === 'kanal') return `${(sqMetres / (SQ_M_PER_MARLA * MARLAS_PER_KANAL)).toFixed(3)} kanal`
  return `${sqMetres.toFixed(1)} m²`
}
