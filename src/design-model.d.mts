import type {
  AreaSummary,
  AreaUnit,
  ArchModel,
  DesignFloor,
  DesignIssue,
  DesignProject,
  DesignRoom,
  EstimateLine,
  EstimateRates,
  FloorAreaSummary,
  LengthUnit,
  MepModel,
  MigrationResult,
  ModelQuantities,
  DocsModel,
  InteropModel,
  QaModel,
  RenderModel,
  CollabModel,
  UxModel,
  Point2,
  ProjectEstimate,
  ProjectTemplate,
  RoomAreaBreakdown,
  RoomType,
  StageDefinition,
  StructModel,
  WalkMoveResult,
  WallNetwork,
  WallOpening,
  WallSegment
} from './types'

export const LEGACY_V2_STORAGE_KEY: string
export const LEGACY_V5_STORAGE_KEY: string
export const ARCH_MODEL_VERSION: number
export const WALL_KINDS: readonly string[]
export const DOOR_TYPES: Array<{ id: string; name: string; panels: number; minWidth: number; maxWidth: number; height: number; fire: string | null }>
export const WINDOW_TYPES: Array<{ id: string; name: string; minWidth: number; maxWidth: number; maxHeight: number; openable: number; glazing: string | null }>
export const FIXTURE_LIBRARY: Record<string, { name: string; width: number; depth: number; height: number; clearance: number; wetWall: boolean }>
export const FURNITURE_LIBRARY: Record<string, { name: string; category: string; width: number; depth: number; height: number; layer: string }>
export const DRAFT_LAYERS: Array<{ id: string; name: string; colour: string; lineWeight: number; default: boolean }>
export const DIM_STYLES: Record<string, { name: string; arrow: string; textHeight: number; offset: number; decimals: number; unit: string }>
export const SNAP_MODES: readonly string[]
export const ROOF_TYPES: readonly string[]
export const ROOM_TYPE_DEFAULTS: Record<string, { type: string; label: string; wet: boolean; occupancy: string; floorFinish: string; ceilingFinish: string; wallFinish: string; skirting: string }>
export const DEFAULT_ASSEMBLIES: Array<{ id: string; name: string; layers: Array<{ id: string; name: string; materialId: string; thickness: number; structural: boolean; function: string }> }>

export function polygonArea(points?: Point2[]): number
export function polygonPerimeter(points?: Point2[]): number
export function polygonCentroid(points?: Point2[]): Point2
export function pointInPolygon(point: Point2, points?: Point2[]): boolean
export function polygonIsWatertight(points?: Point2[], tolerance?: number): boolean
export function offsetPolygon(points: Point2[], distance: number): Point2[]
export function transformPoints(points: Point2[], options?: { rotate?: number; mirror?: boolean; dx?: number; dz?: number }): Point2[]
export function wallAssemblyFor(kind: string, thickness: number, materialId?: string): { id: string; name: string; layers: ArchModel['walls'][number]['layers'] }
export function assemblyThickness(layers: ArchModel['walls'][number]['layers']): number
export function wallLength(wall: Pick<ArchModel['walls'][number], 'points'>): number
export function wallAlongStart(wall: Pick<ArchModel['walls'][number], 'points'>): number
export function wallSegments(wall: ArchModel['walls'][number]): Array<{ index: number; a: Point2; b: Point2; length: number; start: number; quad: Point2[] }>
export function wallAtPosition(wall: ArchModel['walls'][number], position: number): { x: number; z: number; angle: number; segment: unknown }
export function buildWallGraph(walls?: ArchModel['walls']): { joints: Array<{ id: string; x: number; z: number; walls: string[]; type: string }> }
export function roomGrossBoundary(room: DesignRoom, building: DesignProject['building']): Point2[]
export function roomNetBoundary(room: DesignRoom, floor: DesignFloor, building: DesignProject['building']): Point2[]
export function openingTypeFor(kind: 'door' | 'window', width: number, height: number, exterior?: boolean): string
export function stairCalculation(floorToFloor: number, going?: number): { risers: number; riserHeight: number; treads: number; going: number; run: number; rule: number; ruleOk: boolean; note: string }
export function deriveLevels(building: DesignProject['building']): ArchModel['levels']
export function deriveArch(project: DesignProject): ArchModel
export function withArch<T extends DesignProject>(project: T): T
export function hashArchSource(project: DesignProject): string

export function addWall(project: DesignProject, floorId: string, points: Point2[], options?: Record<string, unknown>): DesignProject
export function addArcWall(project: DesignProject, floorId: string, start: Point2, end: Point2, bulge: number, options?: Record<string, unknown>): DesignProject
export function updateWall(project: DesignProject, wallId: string, changes: Record<string, unknown>): DesignProject
export function removeWall(project: DesignProject, wallId: string): DesignProject
export function setWallGroup(project: DesignProject, wallIds: string[], groupId: string): DesignProject
export function chamferWall(project: DesignProject, wallId: string, cornerIndex: number, distance?: number): DesignProject
export function filletWall(project: DesignProject, wallId: string, cornerIndex: number, radius?: number): DesignProject
export function offsetWall(project: DesignProject, wallId: string, distance: number): DesignProject
export function mirrorWalls(project: DesignProject, wallIds: string[], axis?: 'x' | 'z'): DesignProject
export function copyWalls(project: DesignProject, wallIds: string[], dx?: number, dz?: number, floorId?: string | null): DesignProject
export function rotateWalls(project: DesignProject, wallIds: string[], degrees: number, center?: Point2 | null): DesignProject
export function addRoom(project: DesignProject, floorId: string, boundary: Point2[], options?: Record<string, unknown>): DesignProject
export function updateArchRoom(project: DesignProject, roomId: string, changes: Record<string, unknown>): DesignProject
export function moveArchRoom(project: DesignProject, roomId: string, x: number, z: number): DesignProject
export function resizeRoom(project: DesignProject, roomId: string, width: number, depth: number): DesignProject
export function removeArchRoom(project: DesignProject, roomId: string): DesignProject
export function roomTypeDefaults(type: string): Record<string, unknown>
export function splitRoomPolygon(project: DesignProject, roomId: string, axis?: 'x' | 'z', value?: number | null): DesignProject
export function mergeRooms(project: DesignProject, roomIds: string[], name?: string | null): DesignProject
export function addHostedOpening(project: DesignProject, floorId: string, hostWallId: string, kind: 'door' | 'window', positionAlongWall: number, options?: Record<string, unknown>): DesignProject
export function updateHostedOpening(project: DesignProject, openingId: string, changes: Record<string, unknown>): DesignProject
export function removeHostedOpening(project: DesignProject, openingId: string): DesignProject
export function addStair(project: DesignProject, fromFloorId: string, toFloorId: string, options?: Record<string, unknown>): DesignProject
export function updateStair(project: DesignProject, stairId: string, changes: Record<string, unknown>): DesignProject
export function removeStair(project: DesignProject, stairId: string): DesignProject
export function addRamp(project: DesignProject, fromFloorId: string, toFloorId: string, options?: Record<string, unknown>): DesignProject
export function updateRamp(project: DesignProject, rampId: string, changes: Record<string, unknown>): DesignProject
export function removeRamp(project: DesignProject, rampId: string): DesignProject
export function addLift(project: DesignProject, floorId: string, options?: Record<string, unknown>): DesignProject
export function removeLift(project: DesignProject, liftId: string): DesignProject
export function setArchRoof(project: DesignProject, changes: Record<string, unknown>): DesignProject
export function addRoofOpening(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function removeRoofOpening(project: DesignProject, openingId: string): DesignProject
export function addFixture(project: DesignProject, roomId: string, type: string, options?: Record<string, unknown>): DesignProject
export function moveFixture(project: DesignProject, fixtureId: string, x: number, z: number): DesignProject
export function removeFixture(project: DesignProject, fixtureId: string): DesignProject
export function addFurniture(project: DesignProject, roomId: string, type: string, options?: Record<string, unknown>): DesignProject
export function updateFurniture(project: DesignProject, furnitureId: string, changes: Record<string, unknown>): DesignProject
export function moveFurniture(project: DesignProject, furnitureId: string, x: number, z: number, rotation?: number | null): DesignProject
export function removeFurniture(project: DesignProject, furnitureId: string): DesignProject
export function setFinish(project: DesignProject, surfaceId: string, materialId: string): DesignProject
export function applyFinishToRoom(project: DesignProject, roomId: string, kind: string, materialId: string): DesignProject
export function addAnnotation(project: DesignProject, floorId: string, annotation: Record<string, unknown>): DesignProject
export function updateAnnotation(project: DesignProject, annotationId: string, changes: Record<string, unknown>): DesignProject
export function removeAnnotation(project: DesignProject, annotationId: string): DesignProject
export function updateDraft(project: DesignProject, changes: Record<string, unknown>): DesignProject
export function setScheduleVisible(project: DesignProject, kind: string, visible: boolean): DesignProject
export function setRoomNumber(project: DesignProject, roomId: string, number: string): DesignProject

export function archIssues(project: DesignProject): DesignIssue[]
export function archSchedules(project: DesignProject): Record<string, Array<Record<string, unknown>>>
export function scheduleCsv(project: DesignProject, kind: string): string
export function finishScheduleCsv(project: DesignProject): string
export function updateScheduleCell(project: DesignProject, kind: string, id: string, field: string, value: unknown, operations?: unknown): Promise<DesignProject>
export function archAreaSummary(architecture: ArchModel): { netInternalArea: number; grossInternalArea: number; roomCount: number; floors: Array<{ floorId: string; netInternalArea: number; grossInternalArea: number; roomCount: number }>; basis: string }
export function archQuantityTakeoff(architecture: ArchModel): Record<string, number>
export function archToDxf(project: DesignProject): string
export function archToIfcHook(project: DesignProject): string
export function archToGltfScene(project: DesignProject): Record<string, unknown>
export function estimatedArchTriangles(architecture: ArchModel): number
export function exportHookSummary(project: DesignProject): {
  dxf: { ready: boolean; layers: string[]; note: string }
  ifc: { ready: boolean; note: string; elementCount: number }
  gltf: { ready: boolean; note: string; triangles: number }
  finishesCsv: { ready: boolean; note: string }
}

// --- Part 2.3: structure ---------------------------------------------------

export const STRUCT_MODEL_VERSION: number
export const STRUCT_DISCLAIMER: string
export const CHECK_STATUSES: readonly string[]
export const COLUMN_SHAPES: ReadonlyArray<{ id: string; label: string; required: boolean }>
export const BEAM_TYPES: ReadonlyArray<{ id: string; label: string; limit: number }>
export const SLAB_TYPES: ReadonlyArray<{ id: string; label: string; rule: string; divisor: number; min: number }>
export const FOOTING_TYPES: ReadonlyArray<{ id: string; label: string; ifcType: string }>
export const RETAINING_TYPES: ReadonlyArray<{ id: string; label: string }>
export const DPC_MATERIALS: ReadonlyArray<{ id: string; label: string }>
export const STRUCT_LAYERS: ReadonlyArray<{ id: string; name: string }>
export const CONCRETE_GRADES: ReadonlyArray<{ id: string; label: string; fck: number; psi: number; use: string }>
export const STEEL_GRADES: ReadonlyArray<{ id: string; label: string; fy: number }>
export const MASONRY_GRADES: ReadonlyArray<{ id: string; label: string; f: number | null; note: string }>
export const BAR_SIZES: ReadonlyArray<{ id: string; metric: string; diameter: number; area: number }>
export const SHAPE_CODES: ReadonlyArray<{ id: string; label: string; bends: number }>
export const LIVE_LOAD_PRESETS: Record<string, { id: string; label: string; value: number }>
export const DEAD_LOAD_DEFAULTS: Record<string, number>
export const SEISMIC_ZONES: ReadonlyArray<{ id: string; label: string; z: number | null }>
export const STRUCTURE_TYPES: Record<string, { id: string; label: string; R: number }>
export const LOAD_COMBINATIONS: ReadonlyArray<{ id: string; name: string; factors: Record<string, number> }>
export const COVER_BY_ELEMENT: Record<string, number>
export const STRUCT_CHECK_LIMITS: Record<string, number>

export function gridLabel(index: number): string
export function rebarUnitWeight(diameter: number): number
export function rebarWeight(diameter: number, length: number, count?: number): number
export function ceilTo(value: number, increment: number): number
export function axisPositions(total: number, maxSpan: number): number[]
export function defaultGridLines(building: DesignProject['building'], maxSpan?: number): StructModel['grids']
export function seismicParameters(settings?: Partial<StructModel['settings']>): { available: boolean; reason?: string; Z: number | null; I: number; C: number; R: number; Cs: number | null; formula: string; note?: string }
export function windPressure(settings?: Partial<StructModel['settings']>): { available: boolean; reason?: string; q: number | null; formula: string; speed?: number; note?: string }
export function columnCapacityProxy(input: { width?: number; depth?: number; fck?: number; fy?: number; steelRatio?: number }): { Ag: number; As: number; phiPn: number; steelRatio: number; formula: string }
export function beamDepthLimit(type: string): number
export function slabRule(type: string): { id: string; label: string; rule: string; divisor: number; min: number }
export function defaultStructSettings(previous?: Partial<StructModel> | Partial<StructModel['settings']>): StructModel['settings']
export function structLevels(project: DesignProject, settings?: Partial<StructModel['settings']>): StructModel['levels']
export function hashStructureSource(project: DesignProject): string
export function deriveStructure(project: DesignProject): StructModel
export function withStructure<T extends DesignProject>(project: T): T
export function retainingWallCheck(wall: Partial<StructModel['retainingWalls'][number]>, settings?: Partial<StructModel['settings']>): { status: string; message: string; formula: string; inputs: Record<string, unknown>; fosOverturning: number | null; fosSliding: number | null; qMax: number | null }

export function setStructSettings(project: DesignProject, changes?: Record<string, unknown>): DesignProject
export function applySimpleBrief(project: DesignProject, answers?: Record<string, unknown>): DesignProject
export function acceptStructDisclaimer(project: DesignProject): DesignProject
export function applyAutoGrid(project: DesignProject, maxSpan?: number): DesignProject
export function addGridLine(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateGridLine(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeGridLine(project: DesignProject, id: string): DesignProject
export function addColumn(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateColumn(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeColumn(project: DesignProject, id: string): DesignProject
export function addBeam(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateBeam(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeBeam(project: DesignProject, id: string): DesignProject
export function updateSlab(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeSlab(project: DesignProject, id: string): DesignProject
export function addShearWall(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateShearWall(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeShearWall(project: DesignProject, id: string): DesignProject
export function updateFooting(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function addPileCap(project: DesignProject, columnId: string, options?: Record<string, unknown>): DesignProject
export function updatePileCap(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removePileCap(project: DesignProject, id: string): DesignProject
export function addRetainingWall(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateRetainingWall(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeRetainingWall(project: DesignProject, id: string): DesignProject
export function updateLintel(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeLintel(project: DesignProject, id: string): DesignProject
export function restoreLintel(project: DesignProject, id: string): DesignProject
export function updateDpcSettings(project: DesignProject, changes?: Record<string, unknown>): DesignProject
export function removeDpcRun(project: DesignProject, id: string): DesignProject
export function restoreDpcRun(project: DesignProject, id: string): DesignProject
export function addLoadCombination(project: DesignProject, combination?: Record<string, unknown>): DesignProject
export function removeLoadCombination(project: DesignProject, id: string): DesignProject
export function resetStructureEdits(project: DesignProject): DesignProject

export function structSchedules(project: DesignProject): Record<string, Array<Record<string, unknown>>>
export function structScheduleCsv(project: DesignProject, kind: string): string
export function structQuantityTakeoff(project: DesignProject): { concrete: number; steel: number; formwork: number; byType: Record<string, Record<string, number>> }
export function barBendingSchedule(project: DesignProject): { rows: Array<Record<string, unknown>>; totals: { count: number; weight: number }; formula?: string }
export function bbsCsv(project: DesignProject): string
export function structSummary(project: DesignProject): {
  disclaimer: string
  elements: Record<string, number>
  checks: { pass: number; warn: number; fail: number; notChecked: number }
  advisories: StructModel['advisories']
  quantities: { concrete: number; steel: number; formwork: number }
  loads: { dead: number; live: number; seismic: number; wind: number }
} | null
export function structToDxf(project: DesignProject): string
export function structToIfcHook(project: DesignProject): string
export function structToGltfScene(project: DesignProject): Record<string, unknown>
export function estimatedStructTriangles(model: StructModel | undefined): number

// --- Part 2.4: MEP ---------------------------------------------------------

export const MEP_MODEL_VERSION: number
export const MEP_DISCLAIMER: string
export const MEP_STATUSES: readonly string[]
export const MEP_LAYERS: ReadonlyArray<{ id: string; name: string }>
export const VOLTAGE_PRESETS: ReadonlyArray<{ id: string; label: string; voltage: number; frequency: number }>
export const WATER_SUPPLY_TYPES: ReadonlyArray<{ id: string; label: string }>
export const DRAINAGE_TYPES: ReadonlyArray<{ id: string; label: string }>
export const GAS_TYPES: ReadonlyArray<{ id: string; label: string }>
export const CLIMATE_PRESETS: ReadonlyArray<{ id: string; label: string; peakSunHours: number; acFactorBtuPerM2: number; ventilationAch: number }>
export const ELECTRICAL_DEVICE_TYPES: ReadonlyArray<{ id: string; label: string; prefix: string; watts: number; height: number; ifcType: string; symbol: string }>
export const CIRCUIT_TYPES: ReadonlyArray<{ id: string; label: string; demandFactor: number; diversityFactor: number }>
export const STANDARD_BREAKERS: readonly number[]
export const WIRE_BY_BREAKER: Record<number, number>
export const PLUMBING_FIXTURE_TYPES: ReadonlyArray<{ id: string; label: string; prefix: string; units: number; hotCold: string; outletHeight: number; pipeSize: number; ifcType: string }>
export const PIPE_DIAMETERS: readonly number[]
export const DRAIN_SLOPE_PRESETS: Record<string, { diameter: number; slopePercent: number; label: string }>
export const HVAC_UNIT_TYPES: ReadonlyArray<{ id: string; label: string; prefix: string; ifcType: string }>
export const GAS_APPLIANCE_TYPES: ReadonlyArray<{ id: string; label: string; loadKw: number; ifcType: string }>
export const FIRE_DEVICE_TYPES: ReadonlyArray<{ id: string; label: string; prefix: string; ifcType: string }>
export const SHAFT_TYPES: ReadonlyArray<{ id: string; label: string; prefix: string }>

export function defaultMepSettings(previous?: Partial<MepModel> | Partial<MepModel['settings']>): MepModel['settings']
export function mepLevels(project: DesignProject, settings?: Partial<MepModel['settings']>): MepModel['levels']
export function suggestBreaker(loadW: number, voltage?: number, factor?: number): { current: number; design: number; breaker: number; wire: number; formula: string }
export function lightingLux(input: { lumens: number; count: number; area: number; cu?: number; mf?: number }): number | null
export function solarYield(input: { kwp: number; peakSunHours?: number; derate?: number }): number
export function tankCapacityLitres(input: { persons: number; litresPerPersonDay?: number; storageDays?: number }): number
export function hashMepSource(project: DesignProject): string
export function deriveMep(project: DesignProject): MepModel
export function withMep<T extends DesignProject>(project: T): T

export function setMepSettings(project: DesignProject, changes?: Record<string, unknown>): DesignProject
export function toggleMepSystem(project: DesignProject, system: string, enabled: boolean): DesignProject
export function addElectricalDevice(project: DesignProject, type: string, options?: Record<string, unknown>): DesignProject
export function updateElectricalDevice(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeElectricalDevice(project: DesignProject, id: string): DesignProject
export function updateCircuit(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function updatePanel(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function updatePlumbingFixture(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removePlumbingFixture(project: DesignProject, id: string): DesignProject
export function updatePipe(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removePipe(project: DesignProject, id: string): DesignProject
export function updateTank(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function updateManhole(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeManhole(project: DesignProject, id: string): DesignProject
export function updateHvacUnit(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeHvacUnit(project: DesignProject, id: string): DesignProject
export function addDuct(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function removeDuct(project: DesignProject, id: string): DesignProject
export function updateGasAppliance(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeGasAppliance(project: DesignProject, id: string): DesignProject
export function removeFireDevice(project: DesignProject, id: string): DesignProject
export function updateSolar(project: DesignProject, changes?: Record<string, unknown>): DesignProject
export function addShaft(project: DesignProject, options?: Record<string, unknown>): DesignProject
export function updateShaft(project: DesignProject, id: string, changes?: Record<string, unknown>): DesignProject
export function removeShaft(project: DesignProject, id: string): DesignProject
export function cutShaftOpenings(project: DesignProject): DesignProject
export function removeMepElement(project: DesignProject, id: string): DesignProject
export function resetMepEdits(project: DesignProject): DesignProject

export function mepSchedules(project: DesignProject): Record<string, Array<Record<string, unknown>>>
export function mepScheduleCsv(project: DesignProject, kind: string): string
export function mepQuantityTakeoff(project: DesignProject): {
  disclaimer: string
  points: Record<string, number>
  pointTotal: number
  plumbingFixtures: number
  cableByType: Record<string, number>
  cableTotal: number
  conduitM: number
  pipeBySystem: Record<string, number>
  pipeTotal: number
  ductLength: number
  ductArea: number
  gasLength: number
  tankLitres: number
  solarKwp: number
  manholes: number
  valves: number
  shafts: number
  wastagePercent: number
} | null
export function mepSummary(project: DesignProject): {
  disclaimer: string
  settings: MepModel['settings']
  counts: Record<string, number>
  checks: { ok: number; warn: number; fail: number; notChecked: number; schematic: number }
  quantities: ReturnType<typeof mepQuantityTakeoff>
} | null
export function mepToDxf(project: DesignProject): string
export function mepToIfcHook(project: DesignProject): string
export function mepToGltfScene(project: DesignProject): Record<string, unknown>
export function estimatedMepTriangles(model: MepModel | undefined): number

// --- Part 2.6-2.11: quality, documentation, interoperability, render, collaboration, experience ---

export function refreshDerivedProject<T extends DesignProject>(project: T): T

export const QA_MODEL_VERSION: number
export const QA_DISCLAIMER: string
export const QA_STATUSES: readonly string[]
export const ISSUE_STATUSES: readonly string[]
export const ISSUE_ASSIGNEES: readonly string[]
export const QA_CATEGORIES: readonly string[]
export const JURISDICTION_PRESETS: ReadonlyArray<{ id: string; label: string; source: string; note: string; thresholds: Record<string, number> }>
export const RULE_DEFINITIONS: ReadonlyArray<{ id: string; category: string; name: string; description: string; appliesTo: string; severity: string; source: string }>
export function defaultQaSettings(previous?: Partial<QaModel> | Partial<QaModel['settings']>): QaModel['settings']
export function qaThresholds(settings?: Partial<QaModel['settings']>): Record<string, number>
export function deriveQa(project: DesignProject): QaModel
export function withQa<T extends DesignProject>(project: T): T
export function setQaPreset(project: DesignProject, presetId: string): DesignProject
export function toggleQaRule(project: DesignProject, ruleId: string, enabled: boolean): DesignProject
export function setQaCategory(project: DesignProject, category: string, enabled: boolean): DesignProject
export function setQaThreshold(project: DesignProject, key: string, value: number): DesignProject
export function setIssueStatus(project: DesignProject, fingerprint: string, status: string): DesignProject
export function assignIssue(project: DesignProject, fingerprint: string, assignee: string): DesignProject
export function addIssueComment(project: DesignProject, fingerprint: string, text: string): DesignProject
export function saveQaSnapshot(project: DesignProject): DesignProject
export function qaIssuesCsv(project: DesignProject): string

export const DOCS_MODEL_VERSION: number
export const DOCS_DISCLAIMER: string
export const DRAWING_STATUSES: readonly string[]
export const SHEET_SIZES: ReadonlyArray<{ id: string; width: number; height: number }>
export const SCALE_PRESETS: readonly number[]
export const DIMENSION_STYLES: ReadonlyArray<{ id: string; label: string; arrow: string; textHeight: number; offset: number; unit: string }>
export function defaultDocsSettings(previous?: Partial<DocsModel>): DocsModel['settings']
export function defaultTitleBlock(project: DesignProject): DocsModel['titleBlock']
export function areaStatement(project: DesignProject): DocsModel['areaStatement']
export function scheduleDefinitions(project: DesignProject): DocsModel['schedules']
export function sheetSvg(project: DesignProject, sheet: DocsModel['sheets'][number]): string
export function deriveDocs(project: DesignProject): DocsModel
export function withDocs<T extends DesignProject>(project: T): T
export function setTitleBlock(project: DesignProject, changes: Partial<DocsModel['titleBlock']>): DesignProject
export function addRevision(project: DesignProject, revision: { code: string; description: string; by?: string; status?: string }): DesignProject
export function updateSheet(project: DesignProject, id: string, changes: Partial<DocsModel['sheets'][number]>): DesignProject
export function removeSheet(project: DesignProject, id: string): DesignProject
export function restoreSheet(project: DesignProject, id: string): DesignProject
export function setDocsSettings(project: DesignProject, changes: Record<string, unknown>): DesignProject
export function setSectionLine(project: DesignProject, line: { x1: number; z1: number; x2: number; z2: number }): DesignProject
export function addSheetAnnotation(project: DesignProject, sheetId: string, annotation: { text: string; x?: number; y?: number }): DesignProject
export function removeSheetAnnotation(project: DesignProject, id: string): DesignProject

export const INTEROP_MODEL_VERSION: number
export const MODEL_TOLERANCE: number
export const UNIT_PRECISION: Record<string, number>
export const LINE_WEIGHTS: readonly number[]
export const NAMING_FIELDS: ReadonlyArray<{ key: string; label: string; value: string }>
export const COMPATIBILITY_MATRIX: ReadonlyArray<{ format: string; direction: string; status: string; supported: string[]; partial: string[]; notSupported: string[]; note: string }>
export function defaultInteropSettings(previous?: Partial<InteropModel>): InteropModel['settings']
export function formatExportName(project: DesignProject, settings: InteropModel['settings'], options?: Record<string, string>): string
export function deriveInterop(project: DesignProject): InteropModel
export function exportMetadata(project: DesignProject, format?: string): Record<string, unknown>
export function validateForExport(project: DesignProject): Array<{ code: string; severity: string; message: string }>
export function toObj(project: DesignProject): string
export function parseDxfReference(text: string): { lines: Array<{ layer: string; x1: number; z1: number; x2: number; z2: number }>; count: number; layers: string[]; truncated: boolean }
export function importReference(project: DesignProject, options: { kind: string; name: string; text?: string; scale?: number; note?: string }): DesignProject
export function removeImport(project: DesignProject, id: string): DesignProject
export function recordExport(project: DesignProject, options: { format: string; elementCount?: number; mappedPercent?: number; warnings?: string[]; filename?: string | null }): DesignProject
export function setNamingField(project: DesignProject, key: string, value: string): DesignProject
export function setNamingTemplate(project: DesignProject, template: string): DesignProject
export function setCoordinateSystem(project: DesignProject, changes: Record<string, unknown>): DesignProject

export const RENDER_MODEL_VERSION: number
export const RENDER_DISCLAIMER: string
export const RENDER_PRESETS: ReadonlyArray<{ id: string; label: string; shadows: boolean; exposure: number; environmentId: string; lod: string }>
export const ENVIRONMENTS: ReadonlyArray<{ id: string; label: string; intensity: number; background: string }>
export const CAMERA_PRESETS: ReadonlyArray<{ id: string; label: string }>
export const MEASUREMENT_UNITS: readonly string[]
export const TONE_MAPPINGS: readonly string[]
export const RESOLUTIONS: ReadonlyArray<{ id: string; label: string; width: number; height: number }>
export function defaultRenderSettings(previous?: Partial<RenderModel>): RenderModel['settings']
export function solarPosition(input: { latitude: number; longitude?: number; date: string; time?: string }): { available: boolean; reason?: string; declination?: number; hourAngle?: number; altitude: number | null; azimuth: number | null; formula?: string; note?: string }
export function sunDirection(project: DesignProject, settings: RenderModel['settings']): RenderModel['sun']
export function cameraPresets(project: DesignProject): RenderModel['cameraPresets']
export function materialTable(project: DesignProject): RenderModel['materials']
export function deriveRender(project: DesignProject): RenderModel
export function withRender<T extends DesignProject>(project: T): T
export function setRenderSettings(project: DesignProject, changes: Record<string, unknown>): DesignProject
export function saveCamera(project: DesignProject, camera: { name: string; position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } }): DesignProject
export function removeCamera(project: DesignProject, id: string): DesignProject
export function addSection(project: DesignProject, section?: { axis?: 'x' | 'y' | 'z'; position?: number; flipped?: boolean }): DesignProject
export function removeSection(project: DesignProject, id: string): DesignProject
export function addMeasurement(project: DesignProject, measurement: { kind?: string; points: Array<{ x: number; y: number; z: number }>; value?: number | null }): DesignProject
export function removeMeasurement(project: DesignProject, id: string): DesignProject
export function distance3d(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number

export const COLLAB_MODEL_VERSION: number
export const COLLAB_DISCLAIMER: string
export const ROLES: readonly string[]
export const PERMISSIONS: readonly string[]
export const PERMISSION_MATRIX: Record<string, Record<string, boolean>>
export const REVIEW_STATES: readonly string[]
export const COMMENT_STATUSES: readonly string[]
export const MARKUP_TOOLS: readonly string[]
export function defaultCollabSettings(previous?: Partial<CollabModel>): CollabModel['settings']
export function deriveCollab(project: DesignProject): CollabModel
export function withCollab<T extends DesignProject>(project: T): T
export function appendAuditEvent(project: DesignProject, action: string, summary: string, entityId?: string | null, source?: string): DesignProject
export function auditCsv(project: DesignProject): string
export function createRevision(project: DesignProject, note: string, options?: { author?: string }): DesignProject
export function restoreRevision(project: DesignProject, revisionId: string): DesignProject
export function diffRevisions(project: DesignProject, revisionA: string, revisionB?: string): Array<{ key: string; from: number; to: number; change: number }>
export function addComment(project: DesignProject, comment: { elementId?: string | null; text: string; role?: string | null; point?: { x: number; z: number } | null; sheetId?: string | null }): DesignProject
export function resolveComment(project: DesignProject, id: string): DesignProject
export function replyToComment(project: DesignProject, id: string, text: string): DesignProject
export function addMarkup(project: DesignProject, markup: { viewId?: string; tool?: string; points: Array<{ x: number; z: number }>; text?: string; colour?: string }): DesignProject
export function removeMarkup(project: DesignProject, id: string): DesignProject
export function setCollabRole(project: DesignProject, role: string): DesignProject
export function setReviewState(project: DesignProject, state: string): DesignProject
export function setCollabSettings(project: DesignProject, changes: Record<string, unknown>): DesignProject
export function exportBackup(project: DesignProject): string
export function importBackup(backupText: string): DesignProject
export function archiveProject(project: DesignProject): DesignProject
export function restoreArchivedProject(project: DesignProject): DesignProject
export function moveProjectToTrash(project: DesignProject): DesignProject
export function detectProjectConflict(localProject: DesignProject, incomingProject: DesignProject | null): Record<string, unknown> | null

export const UX_MODEL_VERSION: number
export const EXPERIENCE_MODES: ReadonlyArray<{ id: string; label: string; description: string }>
export const UNIT_PREFS: { length: readonly string[]; area: readonly string[] }
export const GLOSSARY: ReadonlyArray<{ term: string; category: string; definition?: string; hint?: string }>
export const SHORTCUTS: ReadonlyArray<{ keys: string; action: string; label: string; active: boolean }>
export const COACH_MARKS: ReadonlyArray<{ id: string; title: string; text: string }>
export const COMMANDS: ReadonlyArray<{ id: string; label: string; section: string; shortcut: string | null }>
export function defaultUxSettings(previous?: Partial<UxModel>): UxModel['settings']
export function deriveUx(project: DesignProject): UxModel
export function withUx<T extends DesignProject>(project: T): T
export function setUxMode(project: DesignProject, mode: string): DesignProject
export function completeOnboarding(project: DesignProject, answers?: Record<string, unknown>): DesignProject
export function dismissCoachMark(project: DesignProject, id: string): DesignProject
export function resetCoachMarks(project: DesignProject): DesignProject
export function setShortcutsEnabled(project: DesignProject, enabled: boolean): DesignProject
export function setUnitPrefs(project: DesignProject, changes: { length?: string; area?: string }): DesignProject
export function markGlossarySeen(project: DesignProject, term: string): DesignProject
export function recordRecentProject(project: DesignProject, id: string): DesignProject
export function setWizardStep(project: DesignProject, step: number, answers?: Record<string, unknown>): DesignProject
export function glossaryEntry(term: string): { term: string; category: string; definition?: string; hint?: string } | null

export const DESIGN_SCHEMA_VERSION: number
export const STORAGE_KEY: string
export const LEGACY_STORAGE_KEY: string
export const REJECTED_KEY: string
export const MAX_RATE: number
export const SQ_M_PER_MARLA: number
export const MARLAS_PER_KANAL: number
export const LIMITS: Record<string, number>
export const MATERIAL_CATEGORIES: readonly string[]
export const MATERIALS: Record<string, {
  id: string; name: string; category: string; appliesTo: string[]; thickness: number;
  density: number; costRate: number; colour: string; textureSet: string
}>
export const ELEMENT_MATERIAL_OPTIONS: Record<string, string[]>
export const ROOM_FINISH_IDS: string[]
export function getMaterial(id: string): (typeof MATERIALS)[string] | null
export function materialsFor(element: string): Array<(typeof MATERIALS)[string]>
export function isMaterialAllowed(id: string, element: string): boolean
export function getMaterialColor(name: string): string
export function getRoomColor(type: string): string
export const ROOM_RULES: Record<RoomType, {
  label: string; minArea: number; minDimension: number; ventilationRatio: number;
  ventilationSeverity: 'error' | 'warning' | 'none'; wet: boolean; fixtures: string[]; adjacency: string
}>
export const ROOM_TYPES: RoomType[]
export const STAGES: StageDefinition[]
export const PROJECT_TEMPLATES: ProjectTemplate[]
export const DEFAULT_TEMPLATE_ID: string
export const BASE_RATES: Record<string, number>
export const DEFAULT_BAND_RATES: Record<'doors' | 'windows', Record<'small' | 'medium' | 'large', { unit: number; area: number }>>
export const RATE_KEYS: string[]
export const RATE_LIBRARY: Array<{ id: string; name: string; currency: string; rates: Record<string, unknown> }>
export function cloneBandRates(source?: unknown): Record<'doors' | 'windows', Record<'small' | 'medium' | 'large', { unit: number; area: number }>>
export function getDefaultRates(): EstimateRates
export function getEffectiveRates(estimateRates?: Record<string, unknown>): EstimateRates
export function openingBand(kind: 'door' | 'window', width: number, height: number): 'small' | 'medium' | 'large'
export function formatMoney(amount: number, currency?: string, digits?: number): string
export function formatRate(amount: number, currency?: string): string
export function roundTo10mm(metres: number): number
export function formatLength(metres: number, unit?: LengthUnit): string
export function formatArea(sqMetres: number, unit?: AreaUnit): string

export function getExteriorWallThickness(building: DesignProject['building']): number
export function getPartitionThickness(building: DesignProject['building']): number
export function makeId(prefix: string): string
export function normalizeOpening(opening: WallOpening, building: DesignProject['building']): WallOpening
export function solveWallNetwork(floor: DesignFloor, building: DesignProject['building']): WallNetwork
export function deriveWallSegments(floor: DesignFloor, building: DesignProject['building']): WallSegment[]
export function computeRoomAreaBreakdown(room: DesignRoom, floor: DesignFloor, building: DesignProject['building']): RoomAreaBreakdown
export function computeFloorAreaSummary(floor: DesignFloor, building: DesignProject['building']): FloorAreaSummary
export function computeAreaSummary(project: DesignProject): AreaSummary
export function computeRoof(project: DesignProject): {
  id: string; type: string; visible: boolean; elevation: number; thickness: number; overhang: number;
  parapetHeight: number; width: number; depth: number; x: number; z: number; ifcType: 'IfcRoof'
}
export function openingRuleIssues(opening: WallOpening, wall: WallSegment | undefined, floor: DesignFloor, building: DesignProject['building'], network?: WallNetwork, allOpenings?: WallOpening[], skipId?: string): DesignIssue[]
export function computeWallPanels(wall: WallSegment, openings: WallOpening[], floorHeight: number): Array<{ start: number; end: number; lower: number; upper: number; isLintel: boolean; openingId: string | null }>
export function roomsBorderingWallOpening(floor: DesignFloor, wall: WallSegment, opening: WallOpening, building: DesignProject['building']): DesignRoom[]
export function windowAreaForRoom(room: DesignRoom, floor: DesignFloor, network: WallNetwork, building: DesignProject['building']): number
export function canWalkMove(project: DesignProject, floor: DesignFloor, fromX: number, fromZ: number, toX: number, toZ: number, eyeY?: number, radius?: number): WalkMoveResult
export function roomAt(floor: DesignFloor, x: number, z: number): DesignRoom | null
export function getFloorSpawn(project: DesignProject, floor: DesignFloor): { x: number; z: number; eyeY: number }
export function getStairs(project: DesignProject): DesignProject['building']['stairs']
export function stairForFloor(project: DesignProject, floorId: string): DesignProject['building']['stairs'][number] | null
export function hashModel(project: DesignProject): string

export function touch<T extends DesignProject>(project: T): T
export function createProjectFromTemplate(templateId?: string, name?: string): DesignProject
export function createDefaultProject(name?: string): DesignProject
export function cloneProject(project: DesignProject, name?: string): DesignProject
export function resizeBuilding(project: DesignProject, width: number, depth: number): DesignProject
export function setFloorCount(project: DesignProject, count: number): DesignProject
export function setFloorHeight(project: DesignProject, height: number): DesignProject
export function splitRoom(project: DesignProject, floorId: string, roomId: string): DesignProject
export function applyRoomTypeDefaults(room: DesignRoom, type: RoomType): Record<string, unknown>
export function updateRoom(project: DesignProject, floorId: string, roomId: string, changes: Record<string, unknown>): DesignProject
export function removeRoom(project: DesignProject, floorId: string, roomId: string): DesignProject
export function moveRoom(project: DesignProject, floorId: string, roomId: string, x: number, z: number): DesignProject
export function addOpening(project: DesignProject, floorId: string, kind: 'door' | 'window', hostWallIdOrSide: string, positionAlongWall: number): DesignProject
export function updateOpening(project: DesignProject, floorId: string, openingId: string, changes: Record<string, unknown>): DesignProject
export function removeItem(project: DesignProject, floorId: string, selected: { kind: 'room' | 'opening' | 'wall' | 'furniture' | 'fixture' | 'annotation'; id: string } | null): DesignProject
export function setBedrooms(project: DesignProject, count: number): DesignProject
export function addFloor(project: DesignProject, options?: { mode?: 'copy' | 'template' | 'empty'; sourceFloorId?: string }): DesignProject
export function removeFloor(project: DesignProject, floorId: string): DesignProject
export function setRoof(project: DesignProject, changes: { visible?: boolean; type?: string }): DesignProject
export function setWallCoreMaterial(project: DesignProject, key: 'exteriorCore' | 'interiorCore', materialId: string): DesignProject
export function setProjectMaterial(project: DesignProject, key: 'exterior' | 'interior' | 'roof' | 'floor', materialId: string): DesignProject
export function updateRate(project: DesignProject, path: string, value: number): DesignProject
export function resetRatesToLibrary(project: DesignProject, libraryId: string): DesignProject
export function importRates(project: DesignProject, payload: unknown): DesignProject
export function rateFor(project: DesignProject, opening: WallOpening): { unit: number; area: number }

export function formatIssue(item: DesignIssue): string
export function floorValidityIssues(floor: DesignFloor, building: DesignProject['building']): DesignIssue[]
export function validateProject(project: unknown): DesignIssue[]
export function isValidProjectDocument(project: unknown): boolean
export function validateDesignIssues(project: DesignProject): DesignIssue[]
export function computeModelQuantities(project: DesignProject): ModelQuantities
export function estimateProject(project: DesignProject): ProjectEstimate
export function getStageVisibility(stage: number): Record<string, boolean>
export function countStageElements(project: DesignProject): { stages: StageDefinition[]; total: number }
export function exportProjectDocument(project: DesignProject, estimate?: ProjectEstimate): Record<string, unknown>
export function migrateProjectDocument(input: unknown): MigrationResult
export function importProjectDocument(input: unknown): MigrationResult
export function describeStorageError(error: unknown): string
export function saveProjectLibrary(projects: DesignProject[], storage?: Storage): void
export function getQuarantinedRecords(storage?: Storage): Array<{ record: unknown; reason: string; at: string }>
export function clearQuarantinedRecords(storage?: Storage): void
export function loadProjectLibraryDetailed(storage?: Storage): {
  projects: DesignProject[]
  rejected: Array<{ record: unknown; reason: string }>
  report: string[]
  migratedFrom: number | null
  source: string | null
}
export function loadProjectLibrary(storage?: Storage): DesignProject[]
