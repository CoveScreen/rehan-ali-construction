// Compatibility barrel: the model is split into catalog, geometry, edit and report.
// Components and tests keep importing from './design-model.mjs'.

export {
  DESIGN_SCHEMA_VERSION, STORAGE_KEY, LEGACY_STORAGE_KEY, LEGACY_V2_STORAGE_KEY, LEGACY_V3_STORAGE_KEY, LEGACY_V4_STORAGE_KEY, LEGACY_V5_STORAGE_KEY, REJECTED_KEY, MAX_RATE,
  SQ_M_PER_MARLA, MARLAS_PER_KANAL, LIMITS, MATERIAL_CATEGORIES, MATERIALS,
  ELEMENT_MATERIAL_OPTIONS, ROOM_FINISH_IDS, getMaterial, materialsFor,
  isMaterialAllowed, getMaterialColor, getRoomColor, ROOM_RULES, ROOM_TYPES,
  STAGES, PROJECT_TEMPLATES, DEFAULT_TEMPLATE_ID, BASE_RATES, DEFAULT_BAND_RATES,
  RATE_KEYS, RATE_LIBRARY, cloneBandRates, getDefaultRates, getEffectiveRates,
  openingBand, formatMoney, formatRate, roundTo10mm, formatLength, formatArea
} from './design-catalog.mjs'

export {
  ARCH_MODEL_VERSION, WALL_KINDS, DOOR_TYPES, WINDOW_TYPES, FIXTURE_LIBRARY,
  FURNITURE_LIBRARY, DRAFT_LAYERS, DIM_STYLES, SNAP_MODES, ROOF_TYPES,
  ROOM_TYPE_DEFAULTS, DEFAULT_ASSEMBLIES, polygonArea, polygonPerimeter,
  polygonCentroid, pointInPolygon, polygonIsWatertight, offsetPolygon,
  transformPoints, wallAssemblyFor, assemblyThickness, wallLength, wallAlongStart, wallSegments,
  wallAtPosition, buildWallGraph, roomGrossBoundary, roomNetBoundary,
  openingTypeFor, stairCalculation, deriveLevels, deriveArch, withArch,
  hashArchSource
} from './design-arch.mjs'

export {
  addWall, addArcWall, updateWall, removeWall, setWallGroup, chamferWall,
  filletWall, offsetWall, mirrorWalls, copyWalls, rotateWalls, addRoom,
  updateRoom as updateArchRoom, moveRoom as moveArchRoom, resizeRoom,
  removeRoom as removeArchRoom, roomTypeDefaults, splitRoomPolygon, mergeRooms,
  addHostedOpening, updateHostedOpening, removeHostedOpening, addStair,
  updateStair, removeStair, addRamp, updateRamp, removeRamp, addLift, removeLift,
  setRoof as setArchRoof, addRoofOpening, removeRoofOpening, addFixture,
  moveFixture, removeFixture, addFurniture, updateFurniture, moveFurniture,
  removeFurniture, setFinish, applyFinishToRoom, addAnnotation, updateAnnotation,
  removeAnnotation, updateDraft, setScheduleVisible, setRoomNumber
} from './design-arch-edit.mjs'

export {
  archIssues, archSchedules, scheduleCsv, finishScheduleCsv, updateScheduleCell,
  archAreaSummary, archQuantityTakeoff, archToDxf, archToIfcHook, archToGltfScene,
  estimatedArchTriangles, exportHookSummary
} from './design-arch-report.mjs'

export {
  STRUCT_MODEL_VERSION, STRUCT_DISCLAIMER, CHECK_STATUSES, COLUMN_SHAPES, BEAM_TYPES,
  SLAB_TYPES, FOOTING_TYPES, RETAINING_TYPES, DPC_MATERIALS, STRUCT_LAYERS,
  CONCRETE_GRADES, STEEL_GRADES, MASONRY_GRADES, BAR_SIZES, SHAPE_CODES,
  LIVE_LOAD_PRESETS, DEAD_LOAD_DEFAULTS, SEISMIC_ZONES, STRUCTURE_TYPES,
  LOAD_COMBINATIONS, COVER_BY_ELEMENT, STRUCT_CHECK_LIMITS, gridLabel,
  rebarUnitWeight, rebarWeight, ceilTo, axisPositions, defaultGridLines,
  seismicParameters, windPressure, columnCapacityProxy, beamDepthLimit, slabRule,
  defaultStructSettings, structLevels, hashStructureSource, deriveStructure,
  withStructure, retainingWallCheck
} from './design-struct.mjs'

export {
  setStructSettings, applySimpleBrief, acceptStructDisclaimer, applyAutoGrid,
  addGridLine, updateGridLine, removeGridLine, addColumn, updateColumn,
  removeColumn, addBeam, updateBeam, removeBeam, updateSlab, removeSlab,
  addShearWall, updateShearWall, removeShearWall, updateFooting, addPileCap,
  updatePileCap, removePileCap, addRetainingWall, updateRetainingWall,
  removeRetainingWall, updateLintel, removeLintel, restoreLintel,
  updateDpcSettings, removeDpcRun, restoreDpcRun, addLoadCombination,
  removeLoadCombination, resetStructureEdits
} from './design-struct-edit.mjs'

export {
  structSchedules, structScheduleCsv, structQuantityTakeoff, barBendingSchedule,
  bbsCsv, structSummary, structToDxf, structToIfcHook, structToGltfScene,
  estimatedStructTriangles
} from './design-struct-report.mjs'

export {
  MEP_MODEL_VERSION, MEP_DISCLAIMER, MEP_STATUSES, MEP_LAYERS, VOLTAGE_PRESETS,
  WATER_SUPPLY_TYPES, DRAINAGE_TYPES, GAS_TYPES, CLIMATE_PRESETS, ELECTRICAL_DEVICE_TYPES,
  CIRCUIT_TYPES, STANDARD_BREAKERS, WIRE_BY_BREAKER, PLUMBING_FIXTURE_TYPES, PIPE_DIAMETERS,
  DRAIN_SLOPE_PRESETS, HVAC_UNIT_TYPES, GAS_APPLIANCE_TYPES, FIRE_DEVICE_TYPES, SHAFT_TYPES,
  defaultMepSettings, mepLevels, suggestBreaker, lightingLux, solarYield, tankCapacityLitres,
  hashMepSource, deriveMep, withMep
} from './design-mep.mjs'

export {
  setMepSettings, toggleMepSystem, addElectricalDevice, updateElectricalDevice,
  removeElectricalDevice, updateCircuit, updatePanel, updatePlumbingFixture,
  removePlumbingFixture, updatePipe, removePipe, updateTank, updateManhole,
  removeManhole, updateHvacUnit, removeHvacUnit, addDuct, removeDuct,
  updateGasAppliance, removeGasAppliance, removeFireDevice, updateSolar,
  addShaft, updateShaft, removeShaft, cutShaftOpenings, removeMepElement,
  resetMepEdits
} from './design-mep-edit.mjs'

export {
  mepSchedules, mepScheduleCsv, mepQuantityTakeoff, mepSummary, mepToDxf,
  mepToIfcHook, mepToGltfScene, estimatedMepTriangles
} from './design-mep-report.mjs'

export {
  QA_MODEL_VERSION, QA_DISCLAIMER, QA_STATUSES, ISSUE_STATUSES, ISSUE_ASSIGNEES,
  QA_CATEGORIES, JURISDICTION_PRESETS, RULE_DEFINITIONS, defaultQaSettings,
  qaThresholds, deriveQa, withQa, setQaPreset, toggleQaRule, setQaCategory,
  setQaThreshold, setIssueStatus, assignIssue, addIssueComment, saveQaSnapshot,
  qaIssuesCsv
} from './design-qa.mjs'

export {
  DOCS_MODEL_VERSION, DOCS_DISCLAIMER, DRAWING_STATUSES, SHEET_SIZES, SCALE_PRESETS,
  DIMENSION_STYLES, defaultDocsSettings, defaultTitleBlock, areaStatement,
  scheduleDefinitions, sheetSvg, deriveDocs, withDocs, setTitleBlock, addRevision,
  updateSheet, removeSheet, restoreSheet, setDocsSettings, setSectionLine,
  addSheetAnnotation, removeSheetAnnotation
} from './design-docs.mjs'

export {
  INTEROP_MODEL_VERSION, MODEL_TOLERANCE, UNIT_PRECISION, LINE_WEIGHTS,
  NAMING_FIELDS, COMPATIBILITY_MATRIX, defaultInteropSettings, formatExportName,
  deriveInterop, exportMetadata, validateForExport, toObj, parseDxfReference,
  importReference, removeImport, recordExport, setNamingField, setNamingTemplate,
  setCoordinateSystem
} from './design-interop.mjs'

export {
  RENDER_MODEL_VERSION, RENDER_DISCLAIMER, RENDER_PRESETS, ENVIRONMENTS,
  CAMERA_PRESETS, MEASUREMENT_UNITS, TONE_MAPPINGS, RESOLUTIONS,
  defaultRenderSettings, solarPosition, sunDirection, cameraPresets,
  materialTable, deriveRender, withRender, setRenderSettings, saveCamera,
  removeCamera, addSection, removeSection, addMeasurement, removeMeasurement,
  distance3d
} from './design-render.mjs'

export {
  COLLAB_MODEL_VERSION, COLLAB_DISCLAIMER, ROLES, PERMISSIONS, PERMISSION_MATRIX,
  REVIEW_STATES, COMMENT_STATUSES, MARKUP_TOOLS, defaultCollabSettings,
  deriveCollab, withCollab, appendAuditEvent, auditCsv, createRevision,
  restoreRevision, diffRevisions, addComment, resolveComment, replyToComment,
  addMarkup, removeMarkup, setCollabRole, setReviewState, setCollabSettings,
  exportBackup, importBackup, archiveProject, restoreArchivedProject,
  moveProjectToTrash, detectProjectConflict
} from './design-collab.mjs'

export {
  UX_MODEL_VERSION, EXPERIENCE_MODES, UNIT_PREFS, GLOSSARY, SHORTCUTS, COACH_MARKS,
  COMMANDS, defaultUxSettings, deriveUx, withUx, setUxMode, completeOnboarding,
  dismissCoachMark, resetCoachMarks, setShortcutsEnabled, setUnitPrefs,
  markGlossarySeen, recordRecentProject, setWizardStep, glossaryEntry
} from './design-ux.mjs'

export { refreshDerivedProject } from './design-derive.mjs'

export {
  getExteriorWallThickness, getPartitionThickness, makeId, normalizeOpening,
  solveWallNetwork, deriveWallSegments, computeRoomAreaBreakdown,
  computeFloorAreaSummary, computeAreaSummary, computeRoof, openingRuleIssues,
  computeWallPanels, roomsBorderingWallOpening, windowAreaForRoom, canWalkMove,
  roomAt, getFloorSpawn, getStairs, stairForFloor, hashModel
} from './design-geometry.mjs'

export {
  touch, createProjectFromTemplate, createDefaultProject, cloneProject,
  resizeBuilding, setFloorCount, setFloorHeight, splitRoom, applyRoomTypeDefaults,
  updateRoom, removeRoom, moveRoom, addOpening, updateOpening, removeItem,
  setBedrooms, addFloor, removeFloor, setRoof, setWallCoreMaterial,
  setProjectMaterial, updateRate, resetRatesToLibrary, importRates, rateFor
} from './design-edit.mjs'

export {
  formatIssue, floorValidityIssues, validateProject, isValidProjectDocument,
  validateDesignIssues, computeModelQuantities, estimateProject,
  getStageVisibility, countStageElements, exportProjectDocument,
  migrateProjectDocument, importProjectDocument, describeStorageError,
  saveProjectLibrary, getQuarantinedRecords, clearQuarantinedRecords,
  loadProjectLibraryDetailed, loadProjectLibrary
} from './design-report.mjs'
