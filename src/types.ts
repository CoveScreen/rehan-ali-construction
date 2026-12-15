// Shared TypeScript contracts for the version 3 project model.
// Storage remains in metres; unit selection only changes display.

export type HouseConfig = {
  width: number
  depth: number
  floors: number
  bedrooms: number
  style: 'Modern' | 'Contemporary' | 'Classic'
  exterior: string
  roof: string
  stage: number
  demoRate: number
}

export type ProjectIntent = 'New space' | 'Change existing space' | 'Still exploring'

export type PlanRoom = {
  label: string
  kind: 'bedroom' | 'hall' | 'bathroom' | 'flex' | 'living' | 'kitchen'
  x: number
  y: number
  width: number
  depth: number
}

export type PlanLayout = {
  width: number
  depth: number
  rooms: PlanRoom[]
}

export type Estimate = {
  footprintArea: number
  grossFloorArea: number
  rate: number
  total: number
}

export type ConceptDraft = {
  version: 1
  savedAt: string
  projectName: string
  intent: ProjectIntent
  brief: string
  config: HouseConfig
}

export type RoomType = 'bedroom' | 'living' | 'kitchen' | 'bathroom' | 'hall' | 'office' | 'storage' | 'other'
export type MaterialName = string
export type WallSide = 'north' | 'south' | 'east' | 'west'
export type LengthUnit = 'm' | 'mm' | 'ft-in'
export type AreaUnit = 'm2' | 'marla' | 'kanal'
export type RoofType = 'flat-slab-with-parapet'

export type RoomAreaBreakdown = {
  roomId: string
  internalX: number
  internalZ: number
  internalWidth: number
  internalDepth: number
  netArea: number
  grossZoneArea: number
  wallDeduction: number
  deductions: Record<WallSide, number>
  ifcType: 'IfcSpace'
}

export type FloorAreaSummary = {
  floorId: string
  grossExternalArea: number
  grossInternalArea: number
  coveredArea: number
  netInternalArea: number
  exteriorWallFootprintArea: number
  partitionFootprintArea: number
  voidArea: number
}

export type AreaSummary = {
  footprintArea: number
  grossExternalArea: number
  grossInternalArea: number
  coveredArea: number
  netInternalArea: number
  roomAreaSum: number
  voidArea: number
  floors: FloorAreaSummary[]
}

export type DesignRoom = {
  id: string
  number?: string
  name: string
  type: RoomType
  x: number
  z: number
  width: number
  depth: number
  material: MaterialName
}

export type OpeningSwing = 'left' | 'right' | 'in' | 'out'

export type WallOpening = {
  id: string
  mark?: string
  kind: 'door' | 'window'
  hostWallId: string
  positionAlongWall: number
  side?: WallSide
  offset?: number
  width: number
  height: number
  sill: number
  swing: OpeningSwing
  frame: number
  leaf: number
  isOpen?: boolean
  ifcType?: 'IfcDoor' | 'IfcWindow'
}

export type DesignIssue = {
  code: string
  severity: 'error' | 'warning'
  elementId: string
  message: string
  fix: string
}

export type FloorVoid = {
  id: string
  x: number
  z: number
  width: number
  depth: number
  kind: 'stair' | 'shaft' | 'courtyard'
  ifcType: 'IfcOpeningElement' | 'IfcSpace'
}

export type DesignFloor = {
  id: string
  name: string
  elevation: number
  rooms: DesignRoom[]
  openings: WallOpening[]
  voids: FloorVoid[]
}

export type DesignStair = {
  id: string
  fromFloorId: string
  toFloorId: string
  x: number
  z: number
  width: number
  length: number
  direction: string
  risers: number
  ifcType: 'IfcStair'
}

export type BandRate = { unit: number; area: number }
export type OpeningBands = { small: BandRate; medium: BandRate; large: BandRate }

export type EstimateRates = {
  substructure: number
  slabs: number
  exteriorMasonry: number
  partitionMasonry: number
  roof: number
  externalFinish: number
  internalWallFinish: number
  floorFinish: number
  ceilingFinish: number
  skirting: number
  fixtureUnit: number
  contingencyPercent: number
  doors: OpeningBands
  windows: OpeningBands
}

// ---------------------------------------------------------------------------
// Part 2.2 — Architectural model (schema v4). The legacy `building` remains the
// planning grid; `arch` is the unified architectural projection read by 2D, 3D,
// schedules, finishes and the future DXF/IFC/glTF exporters.
// ---------------------------------------------------------------------------

export type Point2 = { x: number; z: number }
export type Point3 = { x: number; y: number; z: number }

export type ArchLevel = {
  id: string
  name: string
  elevation: number
  floorHeight: number
  planCut: number
  kind: 'storey' | 'mezzanine' | 'sill' | 'parapet' | 'ridge' | 'roof'
  floorId?: string
}

export type WallLayer = {
  id: string
  name: string
  materialId: string
  thickness: number
  structural: boolean
  function: 'finish' | 'structure' | 'membrane' | 'air' | 'insulation'
}

export type ArchWall = {
  id: string
  floorId: string
  levelId: string
  kind: 'exterior' | 'interior' | 'party' | 'curtain' | 'parapet' | 'half-wall'
  points: Point2[]
  arc?: { bulge: number } | null
  thickness: number
  assemblyId: string
  layers: WallLayer[]
  heightMode: 'storey' | 'absolute' | 'to-roof'
  height: number
  baseOffset: number
  topOffset: number
  startCap: 'butt' | 'miter' | 'square'
  endCap: 'butt' | 'miter' | 'square'
  justify: 'left' | 'center' | 'right' | 'face-exterior'
  flipped: boolean
  leanAngle: number
  leanDirection: 'in' | 'out' | 'left' | 'right'
  structural: boolean
  groupId?: string
  joints: string[]
  hostOpeningIds: string[]
  fireRating?: string | null
  acousticRating?: string | null
  origin: 'derived' | 'drawn'
  ifcType: 'IfcWall' | 'IfcWallStandardCase' | 'IfcCurtainWall' | 'IfcRailing'
}

export type ArchSpace = {
  id: string
  number: string
  name: string
  type: string
  floorId: string
  levelId: string
  boundary: Point2[]
  holes: Point2[][]
  boundaryWalls: string[]
  netArea: number
  holeArea?: number
  grossArea: number
  perimeter: number
  centroid: Point2
  ceilingHeight: number
  falseCeiling: number
  occupancy: string
  wet: boolean
  floorFinish: string
  ceilingFinish: string
  wallFinish: string
  skirtingFinish: string
  origin: 'derived' | 'drawn'
  ifcType: 'IfcSpace'
  predefinedType?: string
  areaBasis?: string
  edgeBulges?: number[]
}

export type ArchOpening = {
  id: string
  mark: string
  kind: 'door' | 'window'
  hostWallId: string
  floorId: string
  levelId: string
  positionAlongWall: number
  width: number
  height: number
  sill: number
  head: number
  doorType?: string
  windowType?: string
  swingAngle: number
  hand: 'LH' | 'RH' | 'LHR' | 'RHR'
  panelCount: number
  frame: number
  leaf: number
  glazing?: string | null
  openableRatio: number
  ventilationArea: number
  clearOpeningWidth: number
  fireRating?: string | null
  acousticRating?: string | null
  isOpen: boolean
  origin: 'derived' | 'drawn'
  missingHost?: boolean
  ifcType: 'IfcDoor' | 'IfcWindow'
}

export type ArchFlight = {
  id: string
  startRiser: number
  endRiser: number
  direction: string
  length: number
  width: number
  landingAfter: boolean
  ifcType: 'IfcStairFlight'
}

export type ArchStair = {
  id: string
  type: string
  fromFloorId: string
  toFloorId: string
  floorId: string
  floorToFloor: number
  risers: number
  riserHeight: number
  going: number
  width: number
  headroom: number
  flights: ArchFlight[]
  landings: Array<{ id: string; width: number; length: number; x: number; z: number }>
  opening: { boundary: Point2[]; margin: number }
  notes: string[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcStair'
  planCut?: number
  schematic?: boolean
}

export type ArchRamp = {
  id: string
  fromFloorId: string
  toFloorId: string
  rise: number
  run: number
  slope: number
  width: number
  landings: number
  handrails: boolean
  notes: string[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcRamp'
}

export type ArchLift = {
  id: string
  x: number
  z: number
  width: number
  depth: number
  height: number
  stops: string[]
  pitDepth: number
  overhead: number
  notes: string[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcTransportElement'
}

export type ArchSlab = {
  id: string
  floorId: string
  levelId: string
  boundary: Point2[]
  holes: Point2[][]
  thickness: number
  materialId: string
  topOffset: number
  origin: 'derived' | 'drawn'
  ifcType: 'IfcSlab'
}

export type ArchRoofPlane = {
  id: string
  kind: string
  points: Point3[]
  normal: Point3
  area: number
}

export type ArchRoof = {
  id: string
  type: 'flat' | 'flat-slope' | 'gable' | 'hip' | 'shed' | 'gambrel' | 'mansard'
  levelId: string
  footprint: Point2[]
  pitch: number
  ridgeDirection: 'x' | 'z'
  eaveHeight: number
  thickness: number
  overhang: { north: number; south: number; east: number; west: number }
  parapetHeight: number
  parapetThickness: number
  drains: Point2[]
  openings: Array<{ id: string; kind: 'skylight' | 'hatch' | 'flue'; x: number; z: number; width: number; depth: number; curb: number }>
  planes: ArchRoofPlane[]
  ridges: Point3[][]
  hips: Point3[][]
  valleys: Point3[][]
  schematic: boolean
  origin: 'derived' | 'drawn'
  ifcType: 'IfcRoof'
  predefinedType?: string
  gutters?: Array<{ side: string; length: number }>
  downpipes?: Array<{ x: number; z: number; diameter: number }>
  trusses?: { spacing: number; member: string; note: string } | null
}

export type ArchFixture = {
  id: string
  type: string
  roomId: string | null
  wallId: string | null
  x: number
  z: number
  rotation: number
  width: number
  depth: number
  height: number
  clearance: number
  wetWall: boolean
  origin: 'derived' | 'drawn'
  ifcType: 'IfcSanitaryTerminal' | 'IfcFurnishingElement'
}

export type ArchFurniture = {
  id: string
  type: string
  category: string
  roomId: string | null
  x: number
  z: number
  rotation: number
  width: number
  depth: number
  height: number
  layer: string
  locked: boolean
  nonPrinting: boolean
  origin: 'derived' | 'drawn'
  ifcType: 'IfcFurnishingElement'
}

export type ArchRailing = {
  id: string
  levelId: string
  path: Point2[]
  height: number
  type: string
  note?: string
  origin: 'derived' | 'drawn'
  ifcType: 'IfcRailing'
}

export type ArchVoid = {
  id: string
  kind: 'double-height' | 'shaft' | 'courtyard' | 'stair'
  fromLevelId: string
  toLevelId: string
  boundary: Point2[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcOpeningElement' | 'IfcSpace'
}

export type ArchAssembly = {
  id: string
  name: string
  layers: WallLayer[]
}

export type ArchMaterial = {
  id: string
  name: string
  category: string
  colour: string
  textureKey: string
  costRate: number
  uValue?: number
}

export type ArchFinish = {
  id: string
  surfaceId: string
  kind: 'floor' | 'ceiling' | 'wall-face' | 'skirting' | 'soffit' | 'roof-top'
  elementId: string
  roomId?: string | null
  wallId?: string | null
  side?: 'A' | 'B' | 'exterior' | 'interior'
  finishId: string
  materialId: string
  colour: string
  textureKey: string
  area: number
  perimeter: number
}

export type ArchAnnotation = {
  id: string
  kind: 'text' | 'dimension' | 'leader'
  floorId: string
  layer: string
  text: string
  points: Point2[]
  style: string
  offset: number
  rotation: number
  origin: 'drawn'
}

export type ArchDraftSettings = {
  activeLayer: string
  visibleLayers: Record<string, boolean>
  dimensionStyle: string
  snapModes: string[]
  ortho: boolean
  polar: boolean
  polarAngle: number
  gridSize: number
  showGrid: boolean
}

export type ArchSchedules = {
  doors: boolean
  windows: boolean
  finishes: boolean
  rooms: boolean
  walls: boolean
  furniture: boolean
}

export type ArchModel = {
  version: 1
  levels: ArchLevel[]
  walls: ArchWall[]
  rooms: ArchSpace[]
  openings: ArchOpening[]
  stairs: ArchStair[]
  ramps: ArchRamp[]
  lifts: ArchLift[]
  slabs: ArchSlab[]
  roofs: ArchRoof[]
  fixtures: ArchFixture[]
  furniture: ArchFurniture[]
  railings: ArchRailing[]
  voids: ArchVoid[]
  assemblies: ArchAssembly[]
  materials: ArchMaterial[]
  schedules: ArchSchedules
  finishOverrides: Record<string, string>
  wallEdits: Record<string, Partial<ArchWall>>
  spaceEdits: Record<string, Partial<ArchSpace>>
  openingEdits: Record<string, Partial<ArchOpening>>
  stairEdits: Record<string, Partial<ArchStair>>
  removedWalls: string[]
  removedRooms: string[]
  finishes: ArchFinish[]
  annotations: ArchAnnotation[]
  dimensions: ArchAnnotation[]
  draft: ArchDraftSettings
  markCounters: { door: number; window: number; room: number }
  furnitureEdits: Record<string, Partial<ArchFurniture>>
  fixtureEdits: Record<string, Partial<ArchFixture>>
  sourceHash?: string
  roofSettings?: Partial<Pick<ArchRoof, 'type' | 'pitch' | 'ridgeDirection' | 'overhang' | 'parapetHeight' | 'parapetThickness'>>
}

export type StructStatus = 'PASS' | 'WARN' | 'FAIL' | 'NOT CHECKED'

export type StructGridLine = {
  id: string
  axis: 'x' | 'z'
  direction: 'x' | 'z'
  label: string
  offset: number
  start: number
  end: number
  bubbleStart: boolean
  bubbleEnd: boolean
  origin: 'derived' | 'drawn'
  ifcType: 'IfcGridAxis'
}

export type StructLevel = {
  id: string
  name: string
  elevation: number
  kind: 'foundation' | 'grade' | 'plinth' | 'storey' | 'roof' | 'parapet'
  floorId?: string
  index?: number
  floorHeight?: number
  visible: boolean
  ifcType: 'IfcBuildingStorey'
}

export type StructColumn = {
  id: string
  mark: string | null
  shape: 'rect' | 'square' | 'circular' | 'L' | 'T' | 'plus'
  width: number
  depth: number
  diameter: number | null
  rotation: number
  gridX: string | null
  gridZ: string | null
  gridXId: string | null
  gridZId: string | null
  x: number
  z: number
  offsetX: number
  offsetZ: number
  baseLevelId: string
  topLevelId: string
  materialId: string
  steelGradeId: string
  cover: number
  confinementZone: number
  reinforcementPreset: string
  fireRating: string | null
  notes: string[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcColumn'
  floorsSupported: number
  tributaryArea: number
  height: number
  deadLoad?: number
  liveLoad?: number
  roofAdjust?: number
  axialService?: number
  axialUltimate?: number
  capacityProxy?: number
  utilisation?: number
  status?: StructStatus
  slenderness?: number | null
  seismicForce?: number | null
  windForce?: number | null
  combinations?: Array<{ id: string; name: string; value: number }>
  governingCombo?: { id: string; name: string; value: number }
}

export type StructBeam = {
  id: string
  mark: string | null
  type: string
  width: number
  depth: number
  length: number
  startSupportId: string | null
  endSupportId: string | null
  startSupportKind: string
  endSupportKind: string
  startOffset: number
  endOffset: number
  levelId: string
  levelKey: string
  elevation: number
  topOffset: number
  bottomOffset: number
  floorId: string | null
  materialId: string
  steelGradeId: string
  cover: number
  cantilever: boolean
  hidden: boolean
  points: Point2[]
  rotation: number
  notes: string[]
  origin: 'derived' | 'drawn'
  ifcType: 'IfcBeam'
  spanDepthRatio?: number
  depthLimit?: number
  status?: StructStatus
}

export type StructSlab = {
  id: string
  mark: string | null
  type: string
  boundary: Point2[]
  holes: Point2[][]
  thickness: number
  topLevelId: string
  topElevation: number
  materialId: string
  direction: string
  spanX: number
  spanZ: number
  governingSpan: number
  dropPanel: boolean
  columnCapital: boolean
  slope: number
  edgeCondition: string
  floorId: string | null
  kind: 'ground' | 'floor' | 'roof'
  origin: 'derived'
  ifcType: 'IfcSlab'
  spanDepthRatio?: number
  status?: StructStatus
}

export type StructShearWall = {
  id: string
  mark?: string | null
  wallType: string
  thickness: number
  start: Point2
  end: Point2
  baseLevelId: string
  topLevelId: string
  materialId: string
  reinforcementLayers: number
  boundaryElements: boolean
  openings: string[]
  notes: string[]
  origin: 'drawn'
  ifcType: 'IfcWall'
  length: number
  height: number
  check?: { status: StructStatus; message: string }
}

export type StructFooting = {
  id: string
  mark: string | null
  type: string
  columnId: string
  columnMark: string | null
  length: number
  width: number
  thickness: number
  depthBelowNgl: number
  topElevation: number
  bottomElevation: number
  pedestal: { width: number; depth: number; height: number }
  sbc: number | null
  serviceLoad: number
  requiredArea: number | null
  providedArea: number
  bearingPressure: number | null
  status: StructStatus
  concreteGrade: string
  cover: number
  reinforcementPreset: string
  origin: 'derived'
  ifcType: 'IfcFooting'
}

export type StructPileCap = {
  id: string
  mark?: string | null
  columnId: string
  piles: number
  pileDiameter: number
  pileSpacing: number
  pileCapacity: number | null
  length: number
  width: number
  thickness: number
  notes: string[]
  ifcType: 'IfcFooting'
  pileIfcType?: 'IfcPile'
  serviceLoad?: number
  requiredPiles?: number | null
  status?: StructStatus
  schematic?: boolean
}

export type StructRetainingWall = {
  id: string
  mark?: string | null
  type: string
  height: number
  stemTop: number
  stemBottom: number
  baseLength: number
  baseThickness: number
  toe: number
  surcharge: number
  backfillSlope: number
  waterTable: number | null
  phi: number | null
  sbc: number | null
  gamma: number
  length: number
  start: Point2
  end: Point2
  weepHoles: number
  drainLayer: boolean
  notes: string[]
  status?: StructStatus
  check?: { status: StructStatus; message: string; formula: string; inputs: Record<string, unknown>; fosOverturning: number | null; fosSliding: number | null; qMax: number | null }
}

export type StructLintel = {
  id: string
  mark: string | null
  hostOpeningId: string
  hostWallId: string
  kind: string
  materialId: string
  width: number
  depth: number
  bearing: number
  clearSpan: number
  totalLength: number
  topLevel: number
  x: number
  z: number
  rotation: number
  reinforcementPreset: string
  notes: string[]
  origin: 'derived'
  ifcType: 'IfcBeam'
  status?: StructStatus
}

export type StructDpcRun = {
  id: string
  name: string
  start: Point2
  end: Point2
  length: number
  levelId: string
  elevation: number
  materialId: string
  thickness: number
  width: number
  verticalAtJunctions: boolean
  origin: 'derived'
  ifcType: 'IfcCovering'
}

export type StructRebarSet = {
  id: string
  elementId: string
  member: string | null
  barMark: string
  kind: string
  dia: number
  count: number
  spacing: number | null
  shapeCode: string
  cutLength: number
  ifcType: 'IfcReinforcingBar' | 'IfcReinforcingMesh'
  origin: 'schematic'
  note: string
}

export type StructCheck = {
  id: string
  code: string
  elementId: string
  elementType: string
  status: StructStatus
  severity: 'error' | 'warning' | 'info'
  title: string
  message: string
  formula: string | null
  inputs: Record<string, unknown>
  assumption: string | null
  fix: string | null
  ifcType: string | null
}

export type StructAdvisory = {
  id: string
  severity: 'error' | 'warning' | 'info'
  title: string
  message: string
}

export type StructSettings = {
  codePreset: 'BCP-SP-2007' | 'UBC-97' | 'ACI-318' | 'EC2' | 'custom'
  units: 'metric' | 'imperial'
  disclaimerAccepted: boolean
  mode: 'simple' | 'professional'
  constructionType: 'rcc-frame' | 'load-bearing' | 'mixed'
  columnPlacement: 'all' | 'perimeter' | 'corners'
  maxGridSpan: number
  sbc: number | null
  sbcUnit: 'kPa' | 'tsf'
  ngl: number
  footingDepth: number
  footingThickness: number
  groundwaterDepth: number | null
  windSpeed: number | null
  seismicZone: string
  importanceFactor: number
  responseFactor: number
  structureType: string
  livePreset: string
  roofLivePreset: string
  deadLoads: { concreteDensity: number; masonryDensity: number; steelDensity: number; floorFinish: number; ceilingServices: number; partitionAllowance: number }
  slabType: string
  columnMaterial: string
  beamMaterial: string
  slabMaterial: string
  footingMaterial: string
  steelGrade: string
  showGrid: boolean
  showStructure: boolean
  showUnderground: boolean
  rebarView: boolean
  colourMode: string
  exploded: number
  dpc: { enabled: boolean; material: string; thickness: number; verticalAtJunctions: boolean }
  band: { sill: boolean; lintel: boolean }
  sectionCut: number | null
  simple: { soilType: string; city: string; constructionType: string; typicalSpan: number | null; seismicZone: string }
}

export type StructModel = {
  version: 1
  sourceHash: string
  disclaimer: string
  grids: StructGridLine[]
  levels: StructLevel[]
  materials: { concrete: Array<{ id: string; label: string; fck: number; psi: number; use: string }>; steel: Array<{ id: string; label: string; fy: number }>; masonry: Array<{ id: string; label: string; f: number | null; note: string }> }
  columns: StructColumn[]
  beams: StructBeam[]
  slabs: StructSlab[]
  walls: StructShearWall[]
  footings: StructFooting[]
  pileCaps: StructPileCap[]
  retainingWalls: StructRetainingWall[]
  lintels: StructLintel[]
  dpc: StructDpcRun[]
  rebarSets: StructRebarSet[]
  loadCases: Array<{ id: string; name: string; type: string; value: number; unit: string; available?: boolean; ifcType: string }>
  loadCombos: Array<{ id: string; name: string; factors: Record<string, number>; custom?: boolean }>
  analysisResults: Array<Record<string, unknown>>
  checks: StructCheck[]
  advisories: StructAdvisory[]
  settings: StructSettings
  assumptions: string[]
  marks: Record<string, Record<string, string>>
  markCounters: Record<string, number>
  gridSettings: { maxSpan: number }
  gridEdits: Record<string, Partial<StructGridLine>>
  removedGrids: string[]
  drawnGrids: StructGridLine[]
  columnEdits: Record<string, Partial<StructColumn>>
  removedColumns: string[]
  drawnColumns: StructColumn[]
  beamEdits: Record<string, Partial<StructBeam>>
  removedBeams: string[]
  drawnBeams: StructBeam[]
  slabEdits: Record<string, Partial<StructSlab>>
  removedSlabs: string[]
  wallEdits: Record<string, Partial<StructShearWall>>
  removedWalls: string[]
  drawnWalls: StructShearWall[]
  retainingEdits: Record<string, Partial<StructRetainingWall>>
  removedRetainingWalls: string[]
  drawnRetainingWalls: StructRetainingWall[]
  lintelEdits: Record<string, Partial<StructLintel>>
  removedLintels: string[]
  dpcEdits: Record<string, Partial<StructDpcRun>>
  removedDpc: string[]
  footingEdits: Record<string, Partial<StructFooting>>
  customCombos: Array<{ id: string; name: string; factors: Record<string, number>; custom?: boolean }>
}

export type MepStatus = 'OK' | 'WARN' | 'FAIL' | 'NOT CHECKED' | 'SCHEMATIC'

export type MepPoint3 = { x: number; y: number; z: number }

export type MepSettings = {
  units: 'metric' | 'imperial'
  voltagePreset: string
  voltage: number
  frequency: number
  waterSupply: string
  drainage: string
  gasType: string
  climate: string
  persons: number | null
  storageDays: number
  fixtureUnitsPerPerson: number
  septicRetentionDays: number
  peakSunHours: number | null
  solarFraction: number
  hvacSystem: string
  ductedAch: number
  wastagePercent: number
  cableWastagePercent: number
  voltageDropEnabled: boolean
  resistivity: number
  showSymbols: boolean
  showPipes: boolean
  showShafts: boolean
  tankCapacityL?: number
  systems: Record<string, boolean>
}

export type MepDevice = {
  id: string
  mark: string | null
  type: string
  label: string
  roomId: string | null
  floorId: string
  x: number
  z: number
  elevation: number
  mountingHeight: number
  watts: number
  voltage: number
  phase: string
  circuitId: string | null
  ipRating: string | null
  origin: 'derived' | 'drawn'
  ifcType: string
  symbol?: string
}

export type MepCircuit = {
  id: string
  name: string
  type: string
  panelId: string | null
  floorId: string
  breaker: number
  wire: number
  phase: string
  deviceIds: string[]
  connectedLoad: number
  demandFactor: number
  demandLoad: number
  diversityFactor: number
  diversifiedLoad: number
  current: number
  designCurrent: number
  formula: string
  ifcType: 'IfcElectricalCircuit'
}

export type MepPanel = {
  id: string
  mark: string | null
  name: string
  floorId: string
  x: number
  z: number
  elevation: number
  phases: number
  mainBreaker: number
  incomingWire: number
  ifcType: 'IfcElectricDistributionBoard'
}

export type MepRoute = {
  id: string
  circuitId: string
  type: string
  points: MepPoint3[]
  length: number
  deviceCount?: number
  conduitSize: number
  colour: string
  ifcType: string
}

export type MepFixture = {
  id: string
  mark: string | null
  type: string
  label: string
  roomId: string | null
  floorId: string
  x: number
  z: number
  elevation: number
  fixtureUnits: number
  hotCold: string
  flowLpm: number
  supplySize: number
  outletHeight: number
  origin: 'derived' | 'drawn'
  ifcType: string
}

export type MepPipe = {
  id: string
  mark?: string | null
  system: 'cold' | 'hot' | 'soil' | 'waste' | 'vent' | 'rain' | 'gas' | 'refrigerant' | 'condensate'
  diameter: number
  material: string
  points: MepPoint3[]
  slopePercent: number | null
  invertStart: number | null
  invertEnd: number | null
  ifcType: string
}

export type MepValve = {
  id: string
  mark?: string | null
  type: string
  x: number
  z: number
  elevation: number
  size: number
  isolation: boolean
  nonReturn: boolean
  ifcType: 'IfcValve'
}

export type MepTank = {
  id: string
  mark: string | null
  type: string
  capacityL: number
  x: number
  z: number
  elevation: number
  width: number
  depth: number
  height: number
  materialId?: string
  ifcType: 'IfcTank'
}

export type MepManhole = {
  id: string
  mark: string
  size: number
  cover: string
  index: number
  x: number
  z: number
  invertIn: number
  invertOut: number
  depth: number
  ifcType: 'IfcDistributionChamberElement'
}

export type MepDrain = {
  id: string
  roomId: string
  x: number
  z: number
  elevation: number
  diameter: number
  slopePercent: number
  ifcType: 'IfcWasteTerminal'
}

export type MepHvacUnit = {
  id: string
  mark: string | null
  type: string
  roomId: string | null
  floorId: string
  x: number
  z: number
  elevation: number
  capacityBtu: number
  tons: number
  circuitId: string | null
  origin: 'derived' | 'drawn'
  ifcType: string
}

export type MepDuct = {
  id: string
  mark?: string | null
  type: string
  shape: string
  width: number | null
  height: number | null
  diameter: number | null
  cfm: number
  material: string
  insulation: string
  points: MepPoint3[]
  ifcType: 'IfcDuctSegment'
}

export type MepSleeve = {
  id: string
  roomId: string
  diameter: number
  elevation: number
  x: number
  z: number
  firestop: boolean
  ifcType: string
}

export type MepGasAppliance = {
  id: string
  mark: string | null
  type: string
  label: string
  roomId: string
  x: number
  z: number
  elevation: number
  loadKw: number
  loadMj: number
  ifcType: string
  note: string
}

export type MepFireDevice = {
  id: string
  mark: string | null
  type: string
  roomId: string | null
  floorId: string
  x: number
  z: number
  elevation: number
  coverageRadius: number
  origin: 'derived' | 'drawn'
  ifcType: string
}

export type MepPvArray = {
  id: string
  mark: string | null
  panels: number
  wattPerPanel: number
  kwp: number
  area: number
  tilt: number
  azimuth: number
  x: number
  z: number
  elevation: number
  peakSunHours: number
  yieldKwhDay: number
  ifcType: 'IfcSolarDevice'
  formula: string
}

export type MepInverter = {
  id: string
  mark: string | null
  kw: number
  x: number
  z: number
  elevation: number
  dbId: string | null
  ifcType: 'IfcElectricGenerator'
}

export type MepSolarThermal = {
  id: string
  mark: string | null
  type: string
  collectorArea: number
  tankL: number
  x: number
  z: number
  elevation: number
  ifcType: 'IfcSolarDevice'
  note: string
}

export type MepShaft = {
  id: string
  mark: string | null
  type: string
  x: number
  z: number
  width: number
  depth: number
  fromLevelId: string
  toLevelId: string
  floorsServed: string[]
  fireRating: string | null
  accessPanel: boolean
  cutsSlab: boolean
  ifcType: 'IfcSpace'
  origin?: 'drawn'
}

export type MepClash = {
  id: string
  aId: string
  aType: string
  bId: string
  bType: string
  severity: 'error' | 'warning' | 'info'
  point: MepPoint3
  message: string
  suggestion: string
}

export type MepCheck = {
  id: string
  code: string
  status: MepStatus
  title: string
  message: string
  severity: 'error' | 'warning' | 'info'
  formula: string | null
  inputs: Record<string, unknown>
  fix: string | null
  elementId: string | null
}

export type MepModel = {
  version: 1
  sourceHash: string
  disclaimer: string
  settings: MepSettings
  levels: Array<{ id: string; name: string; elevation: number; kind: string; floorId?: string; ifcType: string }>
  electrical: { devices: MepDevice[]; circuits: MepCircuit[]; panels: MepPanel[]; routes: MepRoute[] }
  plumbing: {
    fixtures: MepFixture[]
    pipes: MepPipe[]
    valves: MepValve[]
    tanks: MepTank[]
    manholes: MepManhole[]
    drains: MepDrain[]
    septic: Record<string, unknown> | null
    treatment: Array<Record<string, unknown>>
    pump: Record<string, unknown>
    stack: { x: number; z: number; top: number; invert: number }
    heater: Record<string, unknown>
    sewerConnection: { x: number; z: number; invert: number }
  }
  hvac: { equipment: MepHvacUnit[]; ducts: MepDuct[]; diffusers: Array<Record<string, unknown>>; sleeves: MepSleeve[]; ventilation: Array<Record<string, unknown>> }
  gas: { appliances: MepGasAppliance[]; pipes: MepPipe[]; valves: MepValve[]; cylinder: Record<string, unknown> | null }
  fire: { devices: MepFireDevice[]; extinguishers: MepFireDevice[] }
  solar: { pvArrays: MepPvArray[]; inverters: MepInverter[]; waterHeaters: MepSolarThermal[] }
  shafts: MepShaft[]
  clashes: MepClash[]
  checks: MepCheck[]
  assumptions: string[]
  marks: Record<string, Record<string, string>>
  markCounters: Record<string, number>
  deviceEdits: Record<string, Partial<MepDevice>>
  removedDevices: string[]
  drawnDevices: MepDevice[]
  circuitEdits: Record<string, Partial<MepCircuit>>
  panelEdits: Record<string, Partial<MepPanel>>
  fixtureEdits: Record<string, Partial<MepFixture>>
  removedFixtures: string[]
  drawnFixtures: MepFixture[]
  pipeEdits: Record<string, Partial<MepPipe>>
  removedPipes: string[]
  tankEdits: Record<string, Partial<MepTank>>
  manholeEdits: Record<string, Partial<MepManhole>>
  removedManholes: string[]
  hvacEdits: Record<string, Partial<MepHvacUnit>>
  removedHvac: string[]
  drawnDucts: MepDuct[]
  gasEdits: Record<string, Partial<MepGasAppliance>>
  removedGas: string[]
  fireEdits: Record<string, Partial<MepFireDevice>>
  removedFire: string[]
  solarEdits: Record<string, unknown>
  shaftEdits: Record<string, Partial<MepShaft>>
  removedShafts: string[]
  drawnShafts: MepShaft[]
}

export type QaStatus = 'PASS' | 'FAIL' | 'WARN' | 'INFO' | 'NOT CHECKED'
export type IssueStatus = 'open' | 'in-review' | 'resolved' | 'accepted-risk' | 'false-positive'

export type QaRule = {
  id: string
  category: string
  name: string
  description: string
  appliesTo: string
  severity: 'error' | 'warn' | 'info'
  source: string
  enabled: boolean
  threshold: number | string | null
  custom: boolean
}

export type QaResult = {
  id: string
  ruleId: string
  category: string
  severity: string
  source: string
  status: QaStatus
  value: number | string | null
  threshold: number | string | null
  message: string
  fix: string | null
  elementIds: string[]
  location: Point2 | null
  name: string
}

export type QaIssue = {
  id: string
  fingerprint: string
  ruleId: string
  severity: string
  status: IssueStatus
  assignee: string
  title: string
  message: string
  fix: string | null
  elementIds: string[]
  location: Point2 | null
  dueDate: string | null
  comments: Array<{ id: string; text: string; at: string }>
  resolvedAt: string | null
}

export type QaModel = {
  version: 1
  disclaimer: string
  settings: { presetId: string; enabledCategories: Record<string, boolean>; autoRun: boolean; showResolved: boolean; customThresholds: Record<string, number> }
  thresholds: Record<string, number>
  ruleList: QaRule[]
  results: QaResult[]
  issues: QaIssue[]
  summary: { total: number; pass: number; fail: number; warn: number; info: number; notChecked: number; score: number; byCategory: Record<string, { total: number; pass: number; fail: number; warn: number; notChecked: number }>; openIssues: number }
  snapshots: Array<{ id: string; at: string; score: number; pass: number; fail: number; warn: number; notChecked: number }>
  issueStates: Record<string, { status?: IssueStatus; assignee?: string; comments?: Array<{ id: string; text: string; at: string }>; dueDate?: string | null; resolvedAt?: string | null }>
  ruleEdits: Record<string, { enabled?: boolean }>
}

export type DocsSheet = {
  id: string
  number: string
  title: string
  type: 'cover' | 'plan' | 'roof' | 'elevation' | 'section' | 'schedule' | 'area' | 'qa'
  floorId: string | null
  scheduleId: string | null
  order: number
  size: string
  orientation: 'landscape' | 'portrait'
  scale: string
  revision: string
  status: string
  notes: string[]
  enabled: boolean
}

export type DocsTitleBlock = {
  projectName: string
  projectNumber: string
  client: string
  address: string
  drawingTitle: string
  drawingNumber: string
  scale: string
  date: string
  drawnBy: string
  checkedBy: string
  approvedBy: string
  revision: string
  status: string
  company: string
}

export type DocsModel = {
  version: 1
  disclaimer: string
  titleBlock: DocsTitleBlock
  sheets: DocsSheet[]
  views: Array<{ id: string; sheetId: string; type: string; floorId: string | null; scale: string; cutPlane: number }>
  dimensions: Array<Record<string, unknown>>
  annotations: Array<{ id: string; sheetId: string; text: string; x: number; y: number }>
  schedules: Array<{ id: string; name: string; columns: string[]; rows: Array<Array<string | number>> }>
  areaStatement: { rows: Array<{ floorId: string; floor: string; rooms: number; net: number; gross: number; circulation: number }>; totalNet: number; totalGross: number; footprint: number; floors: number; definitions: Record<string, string> }
  revisions: Array<{ id: string; code: string; date: string; description: string; by: string; status: string }>
  printSettings: { paper: string; orientation: string; lineweight: string; selected: string; includeSchedules: boolean }
  settings: { northAngle: number; showNorthArrow: boolean; showScaleBar: boolean; dimensionStyle: string; cutPlane: number; includeFurniture: boolean; showGrid: boolean; print: DocsModel['printSettings'] }
  sectionLine: { x1: number; z1: number; x2: number; z2: number }
  removedSheets: string[]
  sheetEdits: Record<string, Partial<DocsSheet>>
}

export type InteropImport = {
  id: string
  kind: string
  name: string
  date: string
  scale: number
  crs: string | null
  hash: string
  status: string
  note: string
  count?: number
  layers?: string[]
  truncated?: boolean
  geometry?: Array<{ layer: string; x1: number; z1: number; x2: number; z2: number }> | null
  content?: string
}

export type InteropExport = {
  id: string
  format: string
  date: string
  elements: number
  mappedPercent: number
  warnings: string[]
  filename: string
}

export type InteropModel = {
  version: 1
  settings: { template: string; fields: Record<string, string>; layerStandard: string; unitSystem: string; lengthDisplay: string; areaDisplay: string; tolerance: number; trueNorth: number; latitude: number | null; longitude: number | null; epsg: string | null; classificationSystem: string; showReference: boolean }
  naming: { template: string; fields: Array<{ key: string; label: string; value: string }>; example: string }
  layers: Array<{ id: string; discipline: string; element: string; standard: string; colour: number; lineWeight: number; source: string }>
  classifications: Array<{ elementType: string; ifcClass: string; count: number }>
  mappings: Array<{ id: string; elementType: string; ifcClass: string; count: number }>
  coordinateSystem: { origin: { x: number; y: number; z: number }; surveyPoint: unknown; basePoint: { x: number; y: number; z: number }; trueNorth: number; georeference: { latitude: number | null; longitude: number | null; elevation: number | null; epsg: string | null }; note: string }
  imports: InteropImport[]
  exports: InteropExport[]
  compatibility: Array<{ format: string; direction: string; status: string; supported: string[]; partial: string[]; notSupported: string[]; note: string }>
  metadataTemplate: Record<string, unknown>
}

export type RenderCamera = {
  id: string
  name: string
  position: { x: number; y: number; z: number }
  target: { x: number; y: number; z: number }
  savedAt: string
}

export type RenderSettings = {
  preset: string
  environmentId: string
  exposure: number
  toneMapping: string
  shadows: boolean
  transparentBackground: boolean
  resolution: string
  width: number
  height: number
  lod: string
  showEntourage: boolean
  showLights: boolean
  showMeasurements: boolean
  sun: { date: string; time: string; latitude: number; longitude: number; manual: boolean; azimuth: number | null; altitude: number | null }
  cameraPreset: string
}

export type RenderModel = {
  version: 1
  disclaimer: string
  materials: Array<{ id: string; name: string; category: string; baseColor: string; roughness: number; metalness: number; opacity: number; emissive: string; textureScale: number; source: string }>
  environments: Array<{ id: string; label: string; intensity: number; background: string }>
  lights: Array<{ id: string; type: string; x: number; y: number; z: number; intensity: number; colourTemperature: number; group: string; deviceId: string }>
  cameras: RenderCamera[]
  sections: Array<{ id: string; axis: 'x' | 'y' | 'z'; position: number; flipped: boolean; enabled: boolean }>
  measurements: Array<{ id: string; kind: string; points: Array<{ x: number; y: number; z: number }>; value: number | null; unit: string; saved: boolean }>
  entourage: Array<{ id: string; type: string; x: number; z: number; rotation: number; height: number }>
  settings: RenderSettings
  sun: { available?: boolean; reason?: string; declination?: number; hourAngle?: number; altitude?: number | null; azimuth?: number | null; formula?: string; note?: string; manual?: boolean; vector: { x: number; y: number; z: number } }
  presets: Array<{ id: string; label: string; shadows: boolean; exposure: number; environmentId: string; lod: string }>
  cameraPresets: Array<{ id: string; position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; orthographic: boolean }>
}

export type CollabComment = {
  id: string
  elementId: string | null
  point: Point2 | null
  sheetId: string | null
  author: string
  role: string
  text: string
  status: 'open' | 'resolved'
  createdAt: string
  resolvedAt: string | null
  replies: Array<{ id: string; author: string; text: string; at: string }>
}

export type CollabRevision = {
  id: string
  label: string
  at: string
  author: string
  note: string
  hash: string
  summary: Record<string, number>
  snapshot: string | null
}

export type AuditEvent = {
  id: string
  at: string
  actor: string
  action: string
  entityId: string | null
  summary: string
  source: string
}

export type CollabModel = {
  version: 1
  disclaimer: string
  settings: { currentRole: string; autosaveDebounceMs: number; backendMode: string; localFirst: boolean; reviewState: string; maxRevisions: number; shareLink: string | null }
  projectMeta: { id: string; name: string; number: string; client: string; location: string; createdAt: string; updatedAt: string; schemaVersion: number; appVersion: string; owner: string; status: string }
  revisions: CollabRevision[]
  comments: CollabComment[]
  markups: Array<{ id: string; viewId: string; tool: string; colour: string; points: Point2[]; text: string; createdAt: string; author: string }>
  roles: Array<{ role: string; permissions: Record<string, boolean>; assignedTo: string | null }>
  permissionMatrix: Record<string, Record<string, boolean>>
  auditLog: AuditEvent[]
  assets: Array<{ id: string; name: string; kind: string; hash: string; size: number }>
  trash: Array<{ id: string; name: string; deletedAt: string; restoreUntil: string }>
  conflicts: Array<Record<string, unknown>>
}

export type UxSettings = {
  mode: 'simple' | 'standard' | 'professional'
  onboardingComplete: boolean
  dismissedCoachMarks: string[]
  shortcutsEnabled: boolean
  glossarySeen: string[]
  unitPrefs: { length: string; area: string }
  recentProjects: string[]
  wizardIntent: string | null
  wizardStep: number
  wizardAnswers: Record<string, unknown>
}

export type UxModel = {
  version: 1
  settings: UxSettings
  modes: Array<{ id: string; label: string; description: string }>
  mode: string
  templates: Array<{ id: string; name: string; width: number; depth: number; floors: number; floorHeight: number; wallThickness: number; plotLabel: string; editable: boolean }>
  glossary: Array<{ term: string; category: string; definition?: string; hint?: string; seen: boolean }>
  shortcuts: Array<{ keys: string; action: string; label: string; active: boolean; enabled: boolean }>
  coachMarks: Array<{ id: string; title: string; text: string; dismissed: boolean }>
  commands: Array<{ id: string; label: string; section: string; shortcut: string | null }>
  unitPrefs: { length: string; area: string }
  progressiveDisclosure: Record<string, string[]>
}

export type DesignProject = {
  schemaVersion: 7
  id: string
  name: string
  updatedAt: string
  units: 'm'
  currency: string
  templateId?: string
  arch: ArchModel
  struct: StructModel
  mep: MepModel
  qa: QaModel
  docs: DocsModel
  interop: InteropModel
  render: RenderModel
  collab: CollabModel
  ux: UxModel
  building: {
    width: number
    depth: number
    floorHeight: number
    wallThickness: number
    partitionThickness?: number
    floors: DesignFloor[]
    stairs: DesignStair[]
    roof: { visible: boolean; type: RoofType }
  }
  materials: {
    exterior: MaterialName
    interior: MaterialName
    roof: MaterialName
    floor: MaterialName
  }
  wallAssembly: {
    exteriorCore: MaterialName
    interiorCore: MaterialName
  }
  estimateRates: EstimateRates
  brief: {
    intent: string
    notes: string
  }
  stage: number
}

export type WallSegment = {
  id: string
  axis: 'horizontal' | 'vertical'
  coordinate: number
  start: number
  end: number
  gridStart?: number
  gridEnd?: number
  thickness?: number
  exterior?: boolean
  side?: WallSide
  ifcType?: 'IfcWall'
}

export type WallJunctionPatch = {
  id: string
  x: number
  z: number
  width: number
  depth: number
  area: number
  ifcType: 'IfcWall'
}

export type WallNetwork = {
  walls: WallSegment[]
  junctions: WallJunctionPatch[]
}

export type WalkMoveResult = {
  allowed: boolean
  x: number
  z: number
  blockedBy: string | null
}

export type EstimateTrade =
  | 'substructure'
  | 'structure'
  | 'masonry'
  | 'openings'
  | 'finishes'
  | 'roof'
  | 'services'

export type EstimateHighlightTarget =
  | 'foundation'
  | 'slabs'
  | 'exterior-walls'
  | 'partitions'
  | 'doors'
  | 'windows'
  | 'rooms'
  | 'roof'
  | 'none'

export type EstimateLine = {
  id: string
  trade: EstimateTrade
  description: string
  label: string
  element: string
  quantity: number
  unit: 'm²' | 'm³' | 'm' | 'items' | 'allowance'
  rate: number
  rateKey?: string | null
  amount: number
  total: number
  source: 'model' | 'allowance'
  highlightTarget: EstimateHighlightTarget
}

export type FloorQuantities = {
  floorId: string
  floorName: string
  exteriorWallGrossArea: number
  exteriorWallNetArea: number
  exteriorWallVolume: number
  exteriorCoreVolume: number
  partitionLength: number
  partitionGrossArea: number
  partitionNetArea: number
  partitionVolume: number
  partitionCoreVolume: number
  doorCount: number
  doorArea: number
  doorVolume: number
  windowCount: number
  windowArea: number
  windowVolume: number
  openingAreaDeducted: number
  slabArea: number
  slabVolume: number
  voidArea: number
  roomFloorArea: number
  ceilingArea: number
  skirtingLength: number
  externalFinishArea: number
  internalWallFinishArea: number
  extOpeningArea: number
  intOpeningArea: number
}

export type ModelQuantities = {
  floors: FloorQuantities[]
  totals: Omit<FloorQuantities, 'floorId' | 'floorName'> & {
    substructureArea: number
    substructureVolume: number
    roofArea: number
    roofVolume: number
    roomCount: number
    fixtureCount: number
    extCoreThickness: number
    intCoreThickness: number
  }
}

export type ProjectEstimate = {
  lines: EstimateLine[]
  subtotal: number
  contingency: number
  total: number
  unit: string
  currency: string
  quantities: ModelQuantities
  contingencyPercent: number
  costPerSqm: number | null
  costPerRoom: number | null
  lineAmountSum: number
}

export type StageDefinition = {
  id: number
  key: string
  label: string
  description: string
  count?: number
  cumulative?: number
}

export type ProjectTemplate = {
  id: string
  name: string
  width: number
  depth: number
  floors: number
  floorHeight: number
  wallThickness: number
  bedrooms: number
}

export type MigrationResult = {
  ok: boolean
  project: DesignProject | null
  fromVersion: number | null
  migrated: boolean
  report: string[]
  rejected: Array<{ record: unknown; reason: string }>
}
