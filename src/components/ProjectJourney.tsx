import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type InputHTMLAttributes, type KeyboardEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  DoorOpen,
  Download,
  Eraser,
  FileText,
  Hand,
  Layers3,
  Minus,
  MousePointer2,
  PanelLeft,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Scissors,
  Undo2,
  PanelTop,
  Upload,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type {
  AreaUnit,
  DesignFloor,
  DesignProject,
  DesignRoom,
  EstimateHighlightTarget,
  EstimateTrade,
  LengthUnit,
  MaterialName,
  OpeningSwing,
  ProjectEstimate,
  RoomType,
  WallOpening
} from '../types'
import FloorPlanEditor, { type EditTool, type Selection } from './FloorPlanEditor'
import ArchitecturePanel from './ArchitecturePanel'
import StructurePanel from './StructurePanel'
import MepPanel from './MepPanel'
import { CollabPanel, DocsPanel, InteropPanel, QaPanel, RenderPanel, UxPanel } from './ProjectToolsPanels'
import {
  MATERIALS,
  PROJECT_TEMPLATES,
  ROOM_FINISH_IDS,
  ROOM_RULES,
  STAGES,
  addAnnotation,
  addFixture,
  addFloor,
  addFurniture,
  addOpening,
  addRoom,
  addWall,
  appendAuditEvent,
  cloneProject,
  computeAreaSummary,
  computeRoof,
  computeRoomAreaBreakdown,
  countStageElements,
  createDefaultProject,
  createProjectFromTemplate,
  createRevision,
  dismissCoachMark,
  estimateProject,
  formatArea,
  formatIssue,
  formatLength,
  formatMoney,
  getPartitionThickness,
  getQuarantinedRecords,
  importProjectDocument,
  isValidProjectDocument,
  loadProjectLibraryDetailed,
  materialsFor,
  moveRoom,
  refreshDerivedProject,
  removeBeam,
  removeColumn,
  removeFloor,
  removeGridLine,
  removeItem,
  removeLintel,
  removeMepElement,
  removePileCap,  removeRetainingWall,
  removeShearWall,
  removeSlab,
  resetRatesToLibrary,
  resizeBuilding,
  saveCamera,
  saveProjectLibrary,
  setBedrooms,
  setFloorHeight,
  setProjectMaterial,
  setRoof,
  setWallCoreMaterial,
  solveWallNetwork,
  splitRoom,
  updateOpening,
  updateRate,
  updateRoom,
  validateDesignIssues,
  validateProject,
  wallAlongStart
} from '../design-model.mjs'

const HouseScene = lazy(() => import('./HouseScene'))

const journeySteps = [
  { id: 'discover', label: 'Brief', title: 'Project brief' },
  { id: 'workspace', label: 'Workspace', title: 'Architectural workspace' },
  { id: 'estimate', label: 'Estimate', title: 'Indicative estimate' },
  { id: 'proposal', label: 'Summary', title: 'Project summary' }
] as const
type JourneyStep = (typeof journeySteps)[number]['id']
type ViewMode = 'plan' | 'model' | 'walk'
type SubmissionState = 'idle' | 'sending' | 'sent' | 'error' | 'demo'
type ProjectAction = (project: DesignProject) => DesignProject

const roomTypes: RoomType[] = ['bedroom', 'living', 'kitchen', 'bathroom', 'hall', 'office', 'storage', 'other']
const tradeLabels: Record<EstimateTrade, string> = {
  substructure: 'Substructure',
  structure: 'Structure',
  masonry: 'Masonry & Partitions',
  openings: 'Openings (Doors & Windows)',
  finishes: 'Finishes',
  roof: 'Roof',
  services: 'Services Allowance'
}
const tradeOrder: EstimateTrade[] = ['substructure', 'structure', 'masonry', 'openings', 'finishes', 'roof', 'services']
const estimateExclusions = [
  'Rates are editable demonstration values in the project currency. They are not approved business rates, supplier prices, or local market data.',
  'Quantities are derived from the modelled rooms, walls, openings, finishes and a single flat roof. Services are not modelled.',
  'Land, ground conditions, design and professional fees, approvals, taxes, and construction contingency require independent review.',
  'This output is a configurable product demonstration, not a budget, tender, or quotation.'
]
const rateLibrary = [
  { id: 'pk-demo-2026', label: 'Pakistan — demo market' },
  { id: 'pk-economy', label: 'Pakistan — economy finishes' },
  { id: 'pk-premium', label: 'Pakistan — premium finishes' }
]

function formatNumber(value: number, digits = 0) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(value)
}

function makeProjectExport(project: DesignProject, estimate: ProjectEstimate) {
  return {
    format: 'rehan-construction-project',
    schemaVersion: project.schemaVersion,
    exportedAt: new Date().toISOString(),
    project,
    estimate,
    estimateExclusions
  }
}

function ProjectJourney() {
  const [project, setProject] = useState<DesignProject>(() => createDefaultProject())
  const [past, setPast] = useState<DesignProject[]>([])
  const [pastLabels, setPastLabels] = useState<string[]>([])
  const [future, setFuture] = useState<Array<{ project: DesignProject; label: string }>>([])
  const [activeStep, setActiveStep] = useState<JourneyStep>('workspace')
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [selection, setSelection] = useState<Selection>(null)
  const [tool, setTool] = useState<EditTool>('select')
  const [panelMode, setPanelMode] = useState<'arch' | 'struct' | 'mep' | 'qa' | 'docs' | 'interop' | 'render' | 'collab' | 'ux'>('arch')
  const [showAllTools, setShowAllTools] = useState(false)
  const [captureToken, setCaptureToken] = useState(0)
  const [captureImage, setCaptureImage] = useState<string | null>(null)
  const [lastCamera, setLastCamera] = useState<{ position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } | null>(null)
  const [viewRequest, setViewRequest] = useState<{ position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number }; token: number } | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [paletteQuery, setPaletteQuery] = useState('')
  const uxMode = project.ux?.settings?.mode ?? 'simple'
  const [wallKind, setWallKind] = useState<'interior' | 'exterior'>('interior')
  const [furnitureType, setFurnitureType] = useState('bed-double')
  const [fixtureType, setFixtureType] = useState('basin')
  const [viewMode, setViewMode] = useState<ViewMode>('plan')
  const [floorMode, setFloorMode] = useState<'all' | 'selected'>('all')
  const [zoom, setZoom] = useState(1)
  const [playingStage, setPlayingStage] = useState(false)
  const [projectLibrary, setProjectLibrary] = useState<DesignProject[]>([])
  const libraryRef = useRef<DesignProject[]>([])
  const [projectNameDraft, setProjectNameDraft] = useState(project.name)
  const [requester, setRequester] = useState({ name: '', email: '' })
  const [requestNotes, setRequestNotes] = useState('')
  const [requestStatus, setRequestStatus] = useState<SubmissionState>('idle')
  const [requestMessage, setRequestMessage] = useState('')
  const [requestPreview, setRequestPreview] = useState('')
  const [feedback, setFeedback] = useState('')
  const [importReport, setImportReport] = useState<string[]>([])
  const [autosaveStatus, setAutosaveStatus] = useState('')
  const [showPrintSummary, setShowPrintSummary] = useState(false)
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>('m')
  const [areaUnit, setAreaUnit] = useState<AreaUnit>('m2')
  const [selectedEstimateLineId, setSelectedEstimateLineId] = useState<string | null>(null)
  const [lastEstimateDelta, setLastEstimateDelta] = useState(0)
  const [highlightTarget, setHighlightTarget] = useState<EstimateHighlightTarget | null>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const hydratedRef = useRef(false)

  const selectedFloor = project.building.floors.find(floor => floor.id === selectedFloorId) ?? project.building.floors[0]
  const selectedRoom = selection?.kind === 'room'
    ? selectedFloor.rooms.find(room => room.id === selection.id)
    : undefined
  const selectedOpening = selection?.kind === 'opening'
    ? selectedFloor.openings.find(opening => opening.id === selection.id)
    : undefined
  const areaSummary = useMemo(() => computeAreaSummary(project), [project])
  const estimate = useMemo(() => estimateProject(project), [project])
  const designIssues = useMemo(() => validateDesignIssues(project), [project])
  const floorNetwork = useMemo(() => solveWallNetwork(selectedFloor, project.building), [selectedFloor, project.building])
  const roof = useMemo(() => computeRoof(project), [project])
  const selectedEstimateLine = estimate.lines.find(line => line.id === selectedEstimateLineId) ?? null
  const activeStepIndex = journeySteps.findIndex(step => step.id === activeStep)
  const stageSummary = useMemo(() => countStageElements(project), [project])
  const currentStage = STAGES[project.stage] ?? STAGES[0]

  useEffect(() => {
    setSelectedFloorId(current => project.building.floors.some(floor => floor.id === current)
      ? current
      : project.building.floors[0].id)
  }, [project.building.floors])

  useEffect(() => {
    try {
      const loaded = loadProjectLibraryDetailed(window.localStorage)
      setProjectLibrary(loaded.projects)
      libraryRef.current = loaded.projects
      if (loaded.report.length > 0) setImportReport(loaded.report)
      const quarantined = getQuarantinedRecords(window.localStorage)
      if (quarantined.length > 0) {
        setFeedback(`${quarantined.length} saved record${quarantined.length === 1 ? '' : 's'} could not be read and were set aside. Export a fresh backup from the project menu.`)
      }
      if (loaded.migratedFrom === 2) setFeedback('A version 2 saved project was upgraded to version 3. Review the upgrade notes below.')
    } catch (error) {
      setFeedback(`Saved projects could not be loaded: ${error instanceof Error ? error.message : 'browser storage error'}`)
    } finally {
      hydratedRef.current = true
    }
  }, [])

  useEffect(() => {
    if (!hydratedRef.current) return
    const timer = window.setTimeout(() => {
      try {
        const updated = { ...project, updatedAt: new Date().toISOString() }
        const nextLibrary = [...libraryRef.current.filter(item => item.id !== project.id), updated]
        saveProjectLibrary(nextLibrary, window.localStorage)
        libraryRef.current = nextLibrary
        setProjectLibrary(nextLibrary)
        setAutosaveStatus('Saved locally in this browser.')
      } catch (error) {
        setAutosaveStatus(`Autosave failed: ${error instanceof Error ? error.message : 'browser storage error'}`)
      }
    }, 900)
    return () => window.clearTimeout(timer)
  }, [project])

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(open => !open)
        setPaletteQuery('')
      } else if (event.key === 'Escape' && paletteOpen) {
        setPaletteOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paletteOpen])

  const runCommand = (id: string) => {
    setPaletteOpen(false)
    if (id.startsWith('panel-')) {
      const target = id.slice('panel-'.length)
      const modes = ['arch', 'struct', 'mep', 'qa', 'docs', 'interop', 'render', 'collab', 'ux'] as const
      if ((modes as readonly string[]).includes(target)) {
        setPanelMode(target as (typeof modes)[number])
        return
      }
    }
    if (id === 'view-plan') return setViewMode('plan')
    if (id === 'view-3d') return setViewMode('model')
    if (id === 'view-walk') return setViewMode('walk')
    if (id === 'undo') return undo()
    if (id === 'redo') return redo()
    if (id === 'export-json') return exportProject()
    if (id === 'print-set') return window.print()
    if (id === 'save-revision') return commit(current => createRevision(current, 'Revision from the command palette'), 'save a revision')
    setFeedback('That command is not available in this build yet.')
  }

  useEffect(() => {
    if (!playingStage) return
    if (project.stage >= STAGES.length - 1) {
      setPlayingStage(false)
      return
    }
    const timer = window.setTimeout(() => {
      commit(current => ({ ...current, stage: current.stage + 1 }), 'Advance construction stage')
    }, 1400)
    return () => window.clearTimeout(timer)
  }, [playingStage, project.stage])

  useEffect(() => {
    if (!showPrintSummary) return
    const timer = window.setTimeout(() => window.print(), 80)
    const afterPrint = () => setShowPrintSummary(false)
    window.addEventListener('afterprint', afterPrint)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('afterprint', afterPrint)
    }
  }, [showPrintSummary])

  const commit = (action: ProjectAction, label = 'project edit') => {
    try {
      const prevTotal = estimate.total
      const next = action(project)
      refreshDerivedProject(next)
      appendAuditEvent(next, 'edit', label, null, 'UI')
      const errors = validateProject(next)
      if (errors.length > 0) throw new RangeError(formatIssue(errors[0]))
      const nextTotal = estimateProject(next).total
      setLastEstimateDelta(Math.round((nextTotal - prevTotal) * 100) / 100)
      setPast(current => [...current.slice(-49), project])
      setPastLabels(current => [...current.slice(-49), label])
      setFuture([])
      setProject(next)
      setProjectNameDraft(next.name)
      setFeedback('')
      return next
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'This edit could not be applied.')
      return null
    }
  }

  const applyProject = (next: DesignProject, label = 'project edit') => {
    try {
      refreshDerivedProject(next)
      appendAuditEvent(next, 'edit', label, null, 'UI')
      const errors = validateProject(next)
      if (errors.length > 0) throw new RangeError(formatIssue(errors[0]))
      setLastEstimateDelta(Math.round((estimateProject(next).total - estimate.total) * 100) / 100)
      setPast(current => [...current.slice(-49), project])
      setPastLabels(current => [...current.slice(-49), label])
      setFuture([])
      setProject(next)
      setProjectNameDraft(next.name)
      setFeedback('')
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'This edit could not be applied.')
    }
  }

  const undo = () => {
    if (past.length === 0) return
    const target = past[past.length - 1]
    const label = pastLabels[pastLabels.length - 1] ?? 'project edit'
    setLastEstimateDelta(Math.round((estimateProject(target).total - estimate.total) * 100) / 100)
    setFuture([{ project, label }, ...future])
    setProject(target)
    setPast(past.slice(0, -1))
    setPastLabels(pastLabels.slice(0, -1))
    setProjectNameDraft(target.name)
    setFeedback(`Undid: ${label}.`)
  }

  const redo = () => {
    if (future.length === 0) return
    const target = future[0]
    setLastEstimateDelta(Math.round((estimateProject(target.project).total - estimate.total) * 100) / 100)
    setPast([...past, project])
    setPastLabels([...pastLabels, target.label])
    setProject(target.project)
    setFuture(future.slice(1))
    setProjectNameDraft(target.project.name)
    setFeedback(`Redid: ${target.label}.`)
  }

  const saveLibrary = (projects: DesignProject[], message: string) => {
    try {
      saveProjectLibrary(projects)
      setProjectLibrary(projects)
      libraryRef.current = projects
      setFeedback(message)
      return true
    } catch (error) {
      setFeedback(`Project could not be saved: ${error instanceof Error ? error.message : 'browser storage error'}`)
      return false
    }
  }

  const saveCurrentProject = () => {
    const updated = { ...project, updatedAt: new Date().toISOString() }
    const nextLibrary = [...projectLibrary.filter(item => item.id !== project.id), updated]
    if (saveLibrary(nextLibrary, 'Project saved in this browser only.')) {
      setProject(updated)
    }
  }

  const openProject = (id: string) => {
    const opened = projectLibrary.find(item => item.id === id)
    if (!opened) return
    if (!isValidProjectDocument(opened)) {
      setFeedback('This saved project is invalid or from an unsupported version. It was not opened.')
      return
    }
    setProject(opened)
    setProjectNameDraft(opened.name)
    setPast([])
    setFuture([])
    setSelection(null)
    setSelectedFloorId(opened.building.floors[0].id)
    setFeedback(`Opened “${opened.name}” from this browser.`)
  }

  const createProject = () => {
    const next = createDefaultProject()
    setProject(next)
    setProjectNameDraft(next.name)
    setPast([])
    setPastLabels([])
    setFuture([])
    setSelection(null)
    setSelectedFloorId(next.building.floors[0].id)
    setActiveStep('workspace')
    setFeedback('New project created. It is saved in this browser shortly after your first edit.')
  }

  const duplicateProject = () => {
    try {
      const duplicate = cloneProject(project)
      const nextLibrary = [...projectLibrary.filter(item => item.id !== duplicate.id), duplicate]
      if (saveLibrary(nextLibrary, 'A separate project copy was created and saved in this browser.')) {
        setProject(duplicate)
        setProjectNameDraft(duplicate.name)
        setPast([])
        setPastLabels([])
        setFuture([])
        setSelectedFloorId(duplicate.building.floors[0].id)
        setSelection(null)
      }
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'The project could not be duplicated.')
    }
  }

  const resetProject = () => {
    const next = createDefaultProject(project.name)
    next.id = project.id
    commit(() => next, 'reset to the default template')
    setSelection(null)
    setPlayingStage(false)
  }

  const applyTemplate = (templateId: string) => {
    const template = PROJECT_TEMPLATES.find(item => item.id === templateId)
    if (!template) return
    const next = createProjectFromTemplate(template.id, project.name)
    next.id = project.id
    next.currency = project.currency
    next.estimateRates = structuredClone(project.estimateRates)
    next.brief = { ...project.brief }
    next.stage = project.stage
    commit(() => next, `apply the ${template.name} template`)
    setSelection(null)
    setSelectedFloorId(next.building.floors[0].id)
  }

  const importProjectFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const text = await file.text()
      let parsed: unknown
      try {
        parsed = JSON.parse(text)
      } catch {
        setFeedback('That file is not valid JSON. Choose a project file exported from this workspace, or export a fresh copy and try again.')
        return
      }
      const result = importProjectDocument(parsed)
      setImportReport(result.report)
      if (!result.ok || !result.project) {
        setFeedback(result.report[0] ?? 'The project file could not be opened.')
        return
      }
      const imported = result.project
      setProject(imported)
      setProjectNameDraft(imported.name)
      setPast([])
      setPastLabels([])
      setFuture([])
      setSelection(null)
      setSelectedFloorId(imported.building.floors[0].id)
      const nextLibrary = [...projectLibrary.filter(item => item.id !== imported.id), imported]
      saveLibrary(nextLibrary, result.migrated
        ? `Imported and upgraded a version ${result.fromVersion ?? 2} project. Review the conversion notes below.`
        : 'Project imported from a JSON file.')
    } catch (error) {
      setFeedback(`The project file could not be read: ${error instanceof Error ? error.message : 'unknown file error'}`)
    }
  }

  const changeCurrency = (currency: string) => {
    if (!/^[A-Z]{3}$/.test(currency)) {
      setFeedback('Choose a three-letter currency code such as PKR, USD, or GBP.')
      return
    }
    commit(current => ({ ...current, currency }), `change currency to ${currency}`)
  }

  const commitRename = () => {
    const name = projectNameDraft.trim()
    if (!name || name.length > 80) {
      setProjectNameDraft(project.name)
      setFeedback('Project name must contain 1–80 characters.')
      return
    }
    commit(current => ({ ...current, name, updatedAt: new Date().toISOString() }), `rename the project to ${name}`)
  }

  const exportProject = () => {
    try {
      const payload = makeProjectExport(project, estimate)
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      const baseName = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'project'
      anchor.href = url
      anchor.download = `${baseName}-design.json`
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setFeedback('Versioned project and estimate exported as JSON.')
    } catch (error) {
      setFeedback(`Project export failed: ${error instanceof Error ? error.message : 'browser download error'}`)
    }
  }

  const exportBrief = () => {
    const content = [
      project.name,
      `Project intent: ${project.brief.intent}`,
      `Building envelope (external): ${formatLength(project.building.width, lengthUnit)} × ${formatLength(project.building.depth, lengthUnit)}`,
      `Storeys: ${project.building.floors.length}`,
      `Gross external area: ${formatArea(areaSummary.grossExternalArea, areaUnit)}`,
      `Net internal area: ${formatArea(areaSummary.netInternalArea, areaUnit)}`,
      `Covered area: ${formatArea(areaSummary.coveredArea, areaUnit)}`,
      `Sum of room net areas: ${formatArea(areaSummary.roomAreaSum, areaUnit)}`,
      '',
      'Floor schedule (net internal dimensions):',
      ...project.building.floors.flatMap(floor => [
        `${floor.name} (${floor.rooms.length} rooms; ${floor.openings.length} external openings)`,
        ...floor.rooms.map(room => {
          const bd = computeRoomAreaBreakdown(room, floor, project.building)
          return `  - ${room.name}: ${formatLength(bd.internalWidth, lengthUnit)} × ${formatLength(bd.internalDepth, lengthUnit)}; net ${formatArea(bd.netArea, areaUnit)} (wall deduction ${formatArea(bd.wallDeduction, areaUnit)})`
        })
      ]),
      '',
      `Indicative estimate (${project.currency} demonstration rates; not a quote):`,
      ...estimate.lines.map(line => `  - ${line.label}: ${line.quantity.toFixed(1)} ${line.unit} × ${formatMoney(line.rate, project.currency)} = ${formatMoney(line.total, project.currency)}`),
      `Subtotal: ${formatMoney(estimate.subtotal, project.currency)}`,
      `Demonstration allowance (${project.estimateRates.contingencyPercent}%): ${formatMoney(estimate.contingency, project.currency)}`,
      `Total: ${formatMoney(estimate.total, project.currency)}`,
      '',
      'Project notes:',
      project.brief.notes || 'No notes added.',
      '',
      ...estimateExclusions
    ].join('\n')
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}-brief.txt`
    document.body.append(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    setFeedback('Human-readable project brief exported.')
  }

  const addStorey = (mode: 'template' | 'copy' | 'empty') => {
    const next = commit(
      current => addFloor(current, { mode, sourceFloorId: project.building.floors[project.building.floors.length - 1]?.id }),
      mode === 'copy' ? 'add a copy of the top floor' : mode === 'empty' ? 'add an empty floor' : 'add a floor from the template'
    )
    if (next) setSelectedFloorId(next.building.floors[next.building.floors.length - 1].id)
  }

  const removeStorey = () => {
    if (project.building.floors.length <= 1) {
      setFeedback('A project needs at least one floor.')
      return
    }
    const next = commit(current => removeFloor(current, selectedFloor.id), `remove the ${selectedFloor.name} floor`)
    if (next) setSelectedFloorId(next.building.floors[next.building.floors.length - 1].id)
  }

  const editRoom = (room: DesignRoom, changes: Record<string, unknown>) => {
    return commit(current => updateRoom(current, selectedFloor.id, room.id, changes), `edit ${room.name}`) !== null
  }

  const editOpening = (opening: WallOpening, changes: Record<string, unknown>) => {
    return commit(current => updateOpening(current, selectedFloor.id, opening.id, changes), `edit ${opening.kind}`) !== null
  }

  const addSelectedOpening = (kind: 'door' | 'window', hostWallId: string, positionAlongWall: number) => {
    const next = commit(current => {
      const host = current.arch?.walls.find(wall => wall.id === hostWallId)
      const absolute = host ? positionAlongWall + wallAlongStart(host) : positionAlongWall
      return addOpening(current, selectedFloor.id, kind, hostWallId, absolute)
    }, `place a ${kind}`)
    const opening = next?.building.floors.find(floor => floor.id === selectedFloor.id)?.openings.at(-1)
    if (opening) setSelection({ kind: 'opening', id: opening.id })
  }

  const addDraftWall = (points: Array<{ x: number; z: number }>) => {
    commit(current => addWall(current, selectedFloor.id, points, { kind: wallKind }), `draw ${wallKind} wall`)
  }

  const addDraftRoom = (points: Array<{ x: number; z: number }>) => {
    commit(current => addRoom(current, selectedFloor.id, points, { type: 'other' }), 'draw a room')
  }

  const addDraftFurniture = (roomId: string, x: number, z: number) => {
    commit(current => addFurniture(current, roomId, furnitureType, { x, z }), 'place furniture')
  }

  const addDraftFixture = (roomId: string, x: number, z: number) => {
    commit(current => addFixture(current, roomId, fixtureType, { x, z }), 'place a fixture')
  }

  const addDraftDimension = (points: Array<{ x: number; z: number }>) => {
    if (points.length < 2) return
    commit(current => addAnnotation(current, selectedFloor.id, { kind: 'dimension', points: [points[0], points[1]] }), 'add a dimension')
  }

  const downloadFile = (filename: string, content: string, mime: string) => {
    try {
      const blob = new Blob([content], { type: `${mime};charset=utf-8` })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = filename
      document.body.append(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setFeedback(`${filename} exported.`)
    } catch (error) {
      setFeedback(`Export failed: ${error instanceof Error ? error.message : 'browser download error'}`)
    }
  }

  const requestCameraPreset = (presetId: string) => {
    setViewMode('model')
    if (presetId.startsWith('saved:')) {
      const camera = project.render.cameras.find(item => item.id === presetId.slice(6))
      if (camera) setViewRequest({ position: camera.position, target: camera.target, token: Date.now() })
      return
    }
    const preset = project.render.cameraPresets.find(item => item.id === presetId)
    if (preset) setViewRequest({ position: preset.position, target: preset.target, token: Date.now() })
  }

  const saveCurrentCamera = () => {
    if (!lastCamera) return
    commit(current => saveCamera(current, { name: `View ${(current.render.cameras.length ?? 0) + 1}`, position: lastCamera.position, target: lastCamera.target }), 'save the 3D view')
  }

  const handleCapture = (capture: { dataUrl: string; camera: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } }) => {
    setCaptureImage(capture.dataUrl)
    setLastCamera(capture.camera)
    setCaptureToken(0)
  }

  const toggleDoorOpen = (floorId: string, openingId: string) => {
    const floor = project.building.floors.find(f => f.id === floorId)
    const opening = floor?.openings.find(o => o.id === openingId)
    if (!opening || opening.kind !== 'door') return
    commit(current => updateOpening(current, floorId, openingId, { isOpen: !opening.isOpen }), opening.isOpen ? 'close a door' : 'open a door')
  }

  const removeSelection = (target: NonNullable<Selection>) => {
    const structKinds = ['column', 'beam', 'slab', 'grid', 'lintel', 'shearwall', 'retaining', 'pilecap']
    if (target.kind === 'footing') {
      setFeedback('Footings are generated from columns. Resize the footing in the Foundation panel or delete the column.')
      return null
    }
    if (target.kind === 'mep') {
      return commit(current => removeMepElement(current, target.id), 'delete MEP element')
    }
    if (structKinds.includes(target.kind)) {
      const next = commit(current => {
        switch (target.kind) {
          case 'column': return removeColumn(current, target.id)
          case 'beam': return removeBeam(current, target.id)
          case 'slab': return removeSlab(current, target.id)
          case 'grid': return removeGridLine(current, target.id)
          case 'lintel': return removeLintel(current, target.id)
          case 'shearwall': return removeShearWall(current, target.id)
          case 'retaining': return removeRetainingWall(current, target.id)
          case 'pilecap': return removePileCap(current, target.id)
          default: return current
        }
      }, 'delete structural element')
      return next
    }
    return commit(current => removeItem(current, selectedFloor.id, target as { kind: 'room' | 'opening' | 'wall' | 'furniture' | 'fixture' | 'annotation'; id: string }), 'delete selection')
  }

  const deleteSelection = () => {
    if (!selection) return
    const next = removeSelection(selection)
    if (next) setSelection(null)
  }

  const handleRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setRequestStatus('idle')
    setRequestMessage('')
    setRequestPreview('')
    const projectSummary = [
      `Project: ${project.name}`,
      `Intent: ${project.brief.intent}`,
      `Building: ${project.building.width} m × ${project.building.depth} m, ${project.building.floors.length} floors.`,
      `Rooms: ${project.building.floors.map(floor => `${floor.name}: ${floor.rooms.map(room => room.name).join(', ')}`).join('; ')}`,
      `Estimate: ${formatMoney(estimate.total, project.currency)} at demonstration rates; not a quote.`,
      `Project notes: ${project.brief.notes || 'None.'}`,
      `Additional notes: ${requestNotes || 'None.'}`
    ].join('\n')

    if (import.meta.env.DEV) {
      setRequestStatus('demo')
      setRequestMessage('Local prototype only: no email was sent, no request was stored, and nobody at the business received these details.')
      setRequestPreview(projectSummary)
      return
    }

    setRequestStatus('sending')
    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: requester.name, email: requester.email, project: projectSummary, website: '' })
      })
      const result = await response.json().catch(() => null) as { ok?: boolean; error?: string } | null
      if (!response.ok || result?.ok !== true) {
        setRequestStatus('error')
        setRequestMessage(response.status === 503
          ? 'Email delivery is not configured on this server. Your enquiry was not sent.'
          : response.status === 429
            ? 'Too many attempts. Please wait before trying again.'
            : 'The enquiry was not confirmed as sent.')
        return
      }
      setRequestStatus('sent')
      setRequestMessage('The configured email service accepted your enquiry.')
    } catch {
      setRequestStatus('error')
      setRequestMessage('The enquiry service could not be reached. Your enquiry was not confirmed as sent.')
    }
  }

  const setRate = (key: string, value: number) => {
    return commit(current => updateRate(current, key, value), `change the ${key.replace(/\./g, ' ')} rate`) !== null
  }

  const selectedRoomLabel = selectedRoom?.name
  const ariaStep = journeySteps[activeStepIndex]

  return <section className="journey-section" id="journey" aria-labelledby="journey-title">
    <div className="journey-intro">
      <div>
        <p className="eyebrow"><span aria-hidden="true" /> PROJECT WORKSPACE</p>
        <h2 id="journey-title">Make a project brief, <em>not just a picture.</em></h2>
      </div>
      <p>Work in a shared, versioned building model. Edit a schematic plan, inspect generated 3D geometry, and prepare a clearly illustrative estimate and summary.</p>
    </div>

    <nav className="journey-stepper" aria-label="Project workflow">
      {journeySteps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          className={activeStep === step.id ? 'journey-step active' : index < activeStepIndex ? 'journey-step complete' : 'journey-step'}
          aria-current={activeStep === step.id ? 'step' : undefined}
          onClick={() => setActiveStep(step.id)}
        >
          <span className="journey-step-number">{index < activeStepIndex ? <Check size={14} aria-hidden="true" /> : `0${index + 1}`}</span>
          <span>{step.label}</span>
        </button>
      ))}
    </nav>

    <div className="workspace-titlebar">
      <label htmlFor="active-project-name">PROJECT</label>
      <input
        ref={titleRef}
        id="active-project-name"
        value={projectNameDraft}
        maxLength={80}
        onChange={event => setProjectNameDraft(event.target.value)}
        onBlur={commitRename}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === 'Enter') event.currentTarget.blur()
          if (event.key === 'Escape') {
            setProjectNameDraft(project.name)
            event.currentTarget.blur()
          }
        }}
        aria-label="Project name"
      />
      <div className="project-actions">
        <button type="button" className="secondary-button" onClick={createProject}>New</button>
        <button type="button" className="secondary-button" onClick={saveCurrentProject}><Save size={14} aria-hidden="true" /> Save</button>
        <label className="saved-project-select" htmlFor="saved-projects">Open
          <select id="saved-projects" value="" onChange={event => openProject(event.target.value)}>
            <option value="">Saved project…</option>
            {projectLibrary.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <button type="button" className="secondary-button" onClick={duplicateProject}><Copy size={14} aria-hidden="true" /> Duplicate</button>
        <button type="button" className="secondary-button" onClick={resetProject}><RotateCcw size={14} aria-hidden="true" /> Reset</button>
        <button type="button" className="secondary-button" onClick={exportProject}><Download size={14} aria-hidden="true" /> Export JSON</button>
        <button type="button" className="secondary-button" onClick={() => importRef.current?.click()}><Upload size={14} aria-hidden="true" /> Import JSON</button>
        <input ref={importRef} type="file" accept="application/json,.json" className="sr-only" aria-label="Import a project JSON file" onChange={importProjectFile} />
      </div>
    </div>

    <div className="workspace-history" aria-label="Edit history and project status">
      <button type="button" className="toolbar-icon" onClick={undo} disabled={past.length === 0} aria-label="Undo last project edit" title="Undo"><Undo2 size={16} aria-hidden="true" /></button>
      <button type="button" className="toolbar-icon" onClick={redo} disabled={future.length === 0} aria-label="Redo project edit" title="Redo"><Redo2 size={16} aria-hidden="true" /></button>
      <span className="history-hint">{past.length} undoable edit{past.length === 1 ? '' : 's'}{pastLabels.length > 0 ? ` · last: ${pastLabels[pastLabels.length - 1]}` : ''}</span>
      {autosaveStatus && <span className="autosave-status" role="status">{autosaveStatus}</span>}
      <label className="unit-select" htmlFor="length-unit-select">Length
        <select id="length-unit-select" value={lengthUnit} onChange={event => setLengthUnit(event.target.value as LengthUnit)}>
          <option value="m">m</option>
          <option value="mm">mm</option>
          <option value="ft-in">ft-in</option>
        </select>
      </label>
      <label className="unit-select" htmlFor="area-unit-select">Area
        <select id="area-unit-select" value={areaUnit} onChange={event => setAreaUnit(event.target.value as AreaUnit)}>
          <option value="m2">m²</option>
          <option value="marla">marla</option>
          <option value="kanal">kanal</option>
        </select>
      </label>
      <span className="workspace-schema">PROJECT MODEL v{project.schemaVersion}</span>
    </div>

    {feedback && <p className="workspace-feedback" role="status" aria-live="polite">{feedback}</p>}
    {importReport.length > 0 && <div className="import-report" role="region" aria-label="Import and upgrade notes">
      <div><strong>Import / upgrade notes</strong><button type="button" className="text-action" onClick={() => setImportReport([])}>Dismiss</button></div>
      <ul>{importReport.slice(0, 8).map((line, index) => <li key={index}>{line}</li>)}</ul>
      {importReport.length > 8 && <small>And {importReport.length - 8} more notes.</small>}
    </div>}

    {activeStep === 'discover' && <div className="workflow-card discover-card">
      <div className="journey-panel-heading"><span className="tiny-label">STEP 01 / 04</span><h3>{ariaStep.title}</h3></div>
      <div className="step-content">
        <p className="step-lead">Describe the brief before changing the building model. This workspace has no verified service list or business pricing, so it only records your assumptions.</p>
        <div className="journey-fields">
          <label className="journey-field" htmlFor="brief-intent">What are you exploring?
            <select id="brief-intent" value={project.brief.intent} onChange={event => commit(current => ({ ...current, brief: { ...current.brief, intent: event.target.value } }), `change the project intent to ${event.target.value.toLowerCase()}`)}>
              <option>Still exploring</option><option>New space</option><option>Change existing space</option><option>Extension concept</option><option>Interior reconfiguration</option>
            </select>
          </label>
          <label className="journey-field" htmlFor="brief-site">Working project name
            <input id="brief-site" maxLength={80} value={projectNameDraft} onChange={event => setProjectNameDraft(event.target.value)} onBlur={commitRename} />
          </label>
          <label className="journey-field full" htmlFor="brief-notes">Project notes and priorities
            <textarea id="brief-notes" rows={5} maxLength={4000} value={project.brief.notes} onChange={event => commit(current => ({ ...current, brief: { ...current.brief, notes: event.target.value } }), 'edit the project notes')} placeholder="Ideas, current constraints, questions, or design priorities." />
            <span className="field-hint">{project.brief.notes.length} / 4000 characters</span>
          </label>
        </div>
      </div>
      <div className="journey-navigation">
        <span>Brief details are stored only when you save the project locally.</span>
        <button type="button" className="button button-dark" onClick={() => setActiveStep('workspace')}>Open workspace <ArrowRight size={16} aria-hidden="true" /></button>
      </div>
    </div>}

    {activeStep === 'workspace' && <div className="architecture-workspace">
      <aside className="workspace-tools" aria-label="Plan editing tools">
        <div className="workspace-panel-title"><PanelLeft size={15} aria-hidden="true" /><span>TOOLS</span></div>
        <button type="button" className={tool === 'select' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'select'} onClick={() => setTool('select')}><MousePointer2 size={16} aria-hidden="true" /><span>Select / move</span></button>
        <button type="button" className={tool === 'split' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'split'} onClick={() => setTool('split')}><Scissors size={16} aria-hidden="true" /><span>Split room</span></button>
        <button type="button" className={tool === 'wall' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'wall'} onClick={() => setTool('wall')}><Layers3 size={16} aria-hidden="true" /><span>Draw wall</span></button>
        <button type="button" className={tool === 'room' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'room'} onClick={() => setTool('room')}><Plus size={16} aria-hidden="true" /><span>Draw room</span></button>
        <button type="button" className={tool === 'door' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'door'} onClick={() => setTool('door')}><DoorOpen size={16} aria-hidden="true" /><span>Place door</span></button>
        <button type="button" className={tool === 'window' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'window'} onClick={() => setTool('window')}><PanelTop size={16} aria-hidden="true" /><span>Place window</span></button>
        <button type="button" className={tool === 'furniture' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'furniture'} onClick={() => setTool('furniture')}><Copy size={16} aria-hidden="true" /><span>Furniture</span></button>
        <button type="button" className={tool === 'fixture' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'fixture'} onClick={() => setTool('fixture')}><Save size={16} aria-hidden="true" /><span>Fixture</span></button>
        <button type="button" className={tool === 'dimension' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'dimension'} onClick={() => setTool('dimension')}><FileText size={16} aria-hidden="true" /><span>Dimension</span></button>
        <button type="button" className={tool === 'erase' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'erase'} onClick={() => setTool('erase')}><Eraser size={16} aria-hidden="true" /><span>Erase</span></button>
        <button type="button" className={tool === 'pan' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'pan'} onClick={() => setTool('pan')}><Hand size={16} aria-hidden="true" /><span>Pan plan</span></button>
        <div className="tool-hint">{tool === 'split' ? 'Select a room to divide it into two.' : tool === 'door' || tool === 'window' ? 'Click any exterior wall or interior partition to place the opening.' : tool === 'wall' ? 'Click wall corners, then double-click or press Enter. Use the Walls panel to choose interior or exterior.' : tool === 'room' ? 'Click around the space, then double-click or press Enter to close the room.' : tool === 'furniture' || tool === 'fixture' ? 'Pick a type in the Furniture panel, then click inside a room.' : tool === 'dimension' ? 'Click two points to dimension them.' : tool === 'erase' ? 'Click a room, wall, opening or item to delete it.' : tool === 'pan' ? 'Drag the plan surface to pan.' : 'Drag rooms or openings to move them. Select one to inspect it.'}</div>
        <div className="workspace-panel-title floor-list-heading"><Layers3 size={15} aria-hidden="true" /><span>ROOMS · {selectedFloor.name.toUpperCase()}</span></div>
        <div className="room-list" aria-label={`${selectedFloor.name} floor room list`}>
          {selectedFloor.rooms.map(room => {
            const bd = computeRoomAreaBreakdown(room, selectedFloor, project.building)
            return <button
              type="button"
              key={room.id}
              className={selection?.kind === 'room' && selection.id === room.id ? 'room-list-item selected' : 'room-list-item'}
              onClick={() => setSelection({ kind: 'room', id: room.id })}
            ><span>{room.name}</span><small>{formatArea(bd.netArea, areaUnit)}</small></button>
          })}
          {selectedFloor.openings.map(opening => {
            const host = floorNetwork.walls.find(w => w.id === opening.hostWallId)
            const hostLabel = host?.exterior ? `${host.side} ext.` : 'partition'
            return <button
              type="button"
              key={opening.id}
              className={selection?.kind === 'opening' && selection.id === opening.id ? 'room-list-item selected' : 'room-list-item'}
              onClick={() => setSelection({ kind: 'opening', id: opening.id })}
            ><span>{opening.kind === 'door' ? 'Door' : 'Window'} · {hostLabel}</span><small>{formatLength(opening.width, lengthUnit)}</small></button>
          })}
        </div>
        <button type="button" className="text-action floor-count-link" onClick={() => setActiveStep('estimate')}>View project estimate <ArrowRight size={13} aria-hidden="true" /></button>
      </aside>

      <div className="workspace-viewport-column">
        <div className="workspace-viewport-toolbar">
          <div className="floor-tabs" role="group" aria-label="Choose active floor">
            {project.building.floors.map((floor, index) => <button
              type="button"
              key={floor.id}
              className={selectedFloor.id === floor.id ? 'floor-tab active' : 'floor-tab'}
              aria-pressed={selectedFloor.id === floor.id}
              onClick={() => { setSelectedFloorId(floor.id); setSelection(null) }}
            >{index + 1}. {floor.name}</button>)}
            <button type="button" className="floor-tab floor-add" onClick={() => addStorey('template')} disabled={project.building.floors.length >= 4} aria-label="Add a floor from the template"><Plus size={14} aria-hidden="true" /></button>
            <button type="button" className="floor-tab floor-add" onClick={() => addStorey('copy')} disabled={project.building.floors.length >= 4} aria-label="Duplicate the top floor">Copy</button>
            <button type="button" className="floor-tab floor-add" onClick={() => addStorey('empty')} disabled={project.building.floors.length >= 4} aria-label="Add an empty floor">Empty</button>
            <button type="button" className="floor-tab floor-add" onClick={removeStorey} disabled={project.building.floors.length <= 1} aria-label={`Remove the ${selectedFloor.name} floor`}><Minus size={14} aria-hidden="true" /></button>
          </div>
          <div className="viewport-actions">
            <button type="button" className="toolbar-icon" onClick={() => setZoom(value => Math.max(0.6, Math.round((value - 0.1) * 10) / 10))} aria-label="Zoom out"><ZoomOut size={15} aria-hidden="true" /></button>
            <span className="zoom-value">{Math.round(zoom * 100)}%</span>
            <button type="button" className="toolbar-icon" onClick={() => setZoom(value => Math.min(1.6, Math.round((value + 0.1) * 10) / 10))} aria-label="Zoom in"><ZoomIn size={15} aria-hidden="true" /></button>
            <button type="button" className="toolbar-icon" onClick={() => setZoom(1)} aria-label="Reset zoom">100%</button>
          </div>
        </div>

        <div className="view-mode-tabs" role="tablist" aria-label="Design workspace view">
          <button type="button" role="tab" aria-selected={viewMode === 'plan'} onClick={() => setViewMode('plan')}>2D plan editor</button>
          <button type="button" role="tab" aria-selected={viewMode === 'model'} onClick={() => setViewMode('model')}>3D model</button>
          <button type="button" role="tab" aria-selected={viewMode === 'walk'} onClick={() => setViewMode('walk')}>Walkthrough</button>
        </div>

        <div className={`workspace-viewport ${viewMode === 'plan' ? 'plan-mode' : ''}`}>
          {viewMode === 'plan'
            ? <FloorPlanEditor
                project={project}
                floor={selectedFloor}
                selected={selection}
                tool={tool}
                zoom={zoom}
                lengthUnit={lengthUnit}
                areaUnit={areaUnit}
                onSelect={setSelection}
                onMoveRoom={(room, x, z) => commit(current => moveRoom(current, selectedFloor.id, room.id, x, z), `move ${room.name}`)}
                onSplitRoom={room => commit(current => splitRoom(current, selectedFloor.id, room.id), `split ${room.name}`)}
                onAddOpening={addSelectedOpening}
                onMoveOpening={(opening, pos) => editOpening(opening, { positionAlongWall: pos })}
                onZoom={value => setZoom(Math.max(0.6, Math.min(1.6, Math.round(value * 10) / 10)))}
                onAddWall={addDraftWall}
                onAddRoom={addDraftRoom}
                onAddFurniture={addDraftFurniture}
                onAddFixture={addDraftFixture}
                onAddDimension={addDraftDimension}
                onDeleteSelection={nextSelection => {
                  if (!nextSelection) return
                  const next = removeSelection(nextSelection)
                  if (next) setSelection(null)
                }}
                showMep={panelMode === 'mep'}
                referenceLines={panelMode === 'interop' ? project.interop.imports.flatMap(record => record.geometry ?? []) : []}
              />
            : <Suspense fallback={<div className="scene-loading" role="status">Preparing generated building geometry…</div>}>
                <HouseScene project={project} selectedFloorId={selectedFloor.id} floorMode={floorMode} mode={viewMode === 'walk' ? 'walk' : 'orbit'} highlightTarget={highlightTarget} onToggleDoor={toggleDoorOpen} onChangeFloor={id => { setSelectedFloorId(id); setSelection(null) }} captureToken={captureToken} onCapture={handleCapture} viewRequest={viewRequest} onViewApplied={() => setViewRequest(null)} />
              </Suspense>}
        </div>

        {viewMode !== 'plan' && <div className="model-toolbar">
          <label className="compact-select" htmlFor="floor-visibility">3D floors
            <select id="floor-visibility" value={floorMode} onChange={event => setFloorMode(event.target.value as 'all' | 'selected')}>
              <option value="all">Show all floors</option><option value="selected">Isolate selected floor</option>
            </select>
          </label>
          <label className="stage-slider" htmlFor="construction-stage">
            <span>Model stage <b>{currentStage.label}</b> <small>({currentStage.description})</small></span>
            <input id="construction-stage" type="range" min="0" max={STAGES.length - 1} step="1" value={project.stage} onChange={event => commit(current => ({ ...current, stage: Number(event.target.value) }), 'change construction stage')} />
          </label>
          <span className="stage-counts" aria-live="polite">{stageSummary.total} modelled elements across {STAGES.length} stages</span>
          <button type="button" className="toolbar-icon" onClick={() => setPlayingStage(value => !value)} aria-label={playingStage ? 'Pause construction stages' : 'Play construction stages'}>
            {playingStage ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          </button>
          <span className="model-stage-hint">{viewMode === 'walk' ? 'WASD / arrow keys or the on-screen pad · drag to look · walls and partitions block you; open doors let you pass.' : 'Site, foundation, slabs, envelope, partitions and finishes appear by stage.'}</span>
        </div>}

        <div className="viewport-statusbar">
          <span><i aria-hidden="true" /> {viewMode === 'plan' ? 'PLAN EDITOR' : viewMode === 'walk' ? 'FIRST-PERSON WALKTHROUGH' : 'GENERATED 3D'}</span>
          <span>{selectedFloor.name} · {formatLength(project.building.width, lengthUnit)} × {formatLength(project.building.depth, lengthUnit)} ext. · Gross {formatArea(areaSummary.grossExternalArea, areaUnit)} · Net {formatArea(areaSummary.netInternalArea, areaUnit)} · Covered {formatArea(areaSummary.coveredArea, areaUnit)}</span>
          <span>Ext {formatLength(project.building.wallThickness, lengthUnit)} / Part {formatLength(getPartitionThickness(project.building), lengthUnit)}</span>
        </div>
      </div>

      <aside className="workspace-properties" aria-label="Properties and project settings">
        <div className="panel-switch" role="tablist" aria-label="Properties panel">
          {([
            ['arch', 'Arch'], ['struct', 'Struct'], ['mep', 'MEP'], ['qa', 'QA'],
            ['docs', 'Docs'], ['interop', 'Interop'], ['render', '3D'], ['collab', 'Team'], ['ux', 'UX']
          ] as const).filter(([id]) => showAllTools || uxMode !== 'simple' || ['arch', 'struct', 'mep', 'qa'].includes(id)).map(([id, label]) => <button
            key={id}
            type="button"
            role="tab"
            aria-selected={panelMode === id}
            className={panelMode === id ? 'panel-switch-tab active' : 'panel-switch-tab'}
            onClick={() => setPanelMode(id)}
          >{label}</button>)}
          {uxMode === 'simple' && !showAllTools && <button type="button" className="panel-switch-tab panel-switch-more" onClick={() => setShowAllTools(true)}>More</button>}
        </div>
        {panelMode === 'arch' && <ArchitecturePanel
          project={project}
          floor={selectedFloor}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          lengthUnit={lengthUnit}
          areaUnit={areaUnit}
          wallKind={wallKind}
          onWallKindChange={setWallKind}
          furnitureType={furnitureType}
          onFurnitureTypeChange={setFurnitureType}
          fixtureType={fixtureType}
          onFixtureTypeChange={setFixtureType}
        />}
        {panelMode === 'struct' && <StructurePanel
          project={project}
          floor={selectedFloor}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onDownload={downloadFile}
          onError={setFeedback}
        />}
        {panelMode === 'mep' && <MepPanel
          project={project}
          floor={selectedFloor}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onDownload={downloadFile}
          onError={setFeedback}
        />}
        {panelMode === 'qa' && <QaPanel
          project={project}
          selection={selection}
          onSelect={value => setSelection(value as Selection)}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => undefined}
          captureImage={null}
          onRequestCameraPreset={() => undefined}
          onSaveCamera={() => undefined}
          lastCamera={null}
        />}
        {panelMode === 'docs' && <DocsPanel
          project={project}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => undefined}
          captureImage={null}
          onRequestCameraPreset={() => undefined}
          onSaveCamera={() => undefined}
          lastCamera={null}
        />}
        {panelMode === 'interop' && <InteropPanel
          project={project}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => undefined}
          captureImage={null}
          onRequestCameraPreset={() => undefined}
          onSaveCamera={() => undefined}
          lastCamera={null}
        />}
        {panelMode === 'render' && <RenderPanel
          project={project}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => { setViewMode('model'); setCaptureToken(token => token + 1) }}
          captureImage={captureImage}
          onRequestCameraPreset={requestCameraPreset}
          onSaveCamera={saveCurrentCamera}
          lastCamera={lastCamera}
        />}
        {panelMode === 'collab' && <CollabPanel
          project={project}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => undefined}
          captureImage={null}
          onRequestCameraPreset={() => undefined}
          onSaveCamera={() => undefined}
          lastCamera={null}
        />}
        {panelMode === 'ux' && <UxPanel
          project={project}
          selection={selection}
          onSelect={setSelection}
          onCommit={(action, label) => { commit(action, label) }}
          onApply={(next, label) => applyProject(next, label)}
          onDownload={downloadFile}
          onError={setFeedback}
          onPrint={() => window.print()}
          onCapture={() => undefined}
          captureImage={null}
          onRequestCameraPreset={() => undefined}
          onSaveCamera={() => undefined}
          lastCamera={null}
        />}
        {selectedRoom && <RoomProperties room={selectedRoom} floor={selectedFloor} building={project.building} lengthUnit={lengthUnit} areaUnit={areaUnit} onChange={changes => editRoom(selectedRoom, changes)} onSplit={() => commit(current => splitRoom(current, selectedFloor.id, selectedRoom.id), `split ${selectedRoom.name}`)} onDelete={deleteSelection} />}
        {selectedOpening && <OpeningProperties opening={selectedOpening} walls={floorNetwork.walls} lengthUnit={lengthUnit} onChange={changes => editOpening(selectedOpening, changes)} onDelete={deleteSelection} />}
        {!selectedRoom && !selectedOpening && <ProjectProperties
          project={project}
          onResize={(width, depth) => commit(current => resizeBuilding(current, width, depth), 'resize the building') !== null}
          onWallThickness={value => commit(current => ({ ...current, building: { ...current.building, wallThickness: value } }), 'change exterior wall thickness') !== null}
          onPartitionThickness={value => commit(current => ({ ...current, building: { ...current.building, partitionThickness: value } }), 'change partition thickness') !== null}
          onFloorHeight={value => commit(current => setFloorHeight(current, value), 'change storey height') !== null}
          onMaterial={(key, value) => { commit(current => setProjectMaterial(current, key, value), `change the ${key} material`) }}
          onWallCore={(key, value) => { commit(current => setWallCoreMaterial(current, key, value), `change the ${key === 'exteriorCore' ? 'exterior' : 'partition'} wall core`) }}
          onBedrooms={count => { commit(current => setBedrooms(current, count), `rebuild rooms with ${count} bedrooms per floor`) }}
          onApplyTemplate={applyTemplate}
          onRoof={visible => { commit(current => setRoof(current, { visible }), visible ? 'show the roof' : 'hide the roof') }}
          onCurrency={changeCurrency}
          onRateLibrary={libraryId => { commit(current => resetRatesToLibrary(current, libraryId), 'load a rate library') }}
        />}
      </aside>
    </div>}

    {activeStep === 'workspace' && paletteOpen && <div className="palette-backdrop" role="dialog" aria-modal="true" aria-label="Command palette" onClick={() => setPaletteOpen(false)}>
      <div className="palette" onClick={event => event.stopPropagation()}>
        <input autoFocus value={paletteQuery} onChange={event => setPaletteQuery(event.target.value)} placeholder="Type a command…" aria-label="Search commands" />
        <ul>
          {project.ux.commands.filter(command => command.label.toLowerCase().includes(paletteQuery.toLowerCase())).slice(0, 10).map(command => <li key={command.id}>
            <button type="button" onClick={() => runCommand(command.id)}>
              <span>{command.label}</span>
              <small>{command.section}{command.shortcut ? ` · ${command.shortcut}` : ''}</small>
            </button>
          </li>)}
        </ul>
        <p className="arch-hint">Ctrl+K opens this palette. Esc closes it.</p>
      </div>
    </div>}

    {activeStep === 'workspace' && (() => {
      const mark = project.ux.coachMarks.find(item => !item.dismissed)
      if (!mark) return null
      return <div className="coach-tip" role="note">
        <strong>{mark.title}</strong>
        <span>{mark.text}</span>
        <button type="button" onClick={() => commit(current => dismissCoachMark(current, mark.id), 'dismiss the hint')}>Got it</button>
      </div>
    })()}

    {activeStep === 'workspace' && <div className="workspace-footer">
      <span>{selection ? `Selected ${selection.kind}: ${selectedRoomLabel ?? selectedOpening?.kind ?? ''}` : 'No object selected'}</span>
      <span>{selectedFloor.rooms.length} rooms (net sum {formatArea(areaSummary.roomAreaSum, areaUnit)}) · {selectedFloor.openings.length} openings · Est. {formatNumber(estimate.total)}{lastEstimateDelta !== 0 ? ` (${lastEstimateDelta > 0 ? '+' : '−'}${formatNumber(Math.abs(lastEstimateDelta))})` : ''}</span>
      <button type="button" className="button button-dark" onClick={() => setActiveStep('estimate')}>Review estimate <ArrowRight size={15} aria-hidden="true" /></button>
    </div>}

    {activeStep === 'workspace' && designIssues.length > 0 && <div className="validation-panel" role="region" aria-live="polite" aria-label="Buildability and connectivity checks">
      <div className="validation-panel-head">
        <strong>{designIssues.length} buildability check{designIssues.length === 1 ? '' : 's'} to resolve</strong>
        <span>Every room needs an access door on a wall or partition.</span>
      </div>
      <ul>
        {designIssues.slice(0, 6).map((issue, idx) => <li key={`${issue.code}-${issue.elementId}-${idx}`} className={`issue-${issue.severity}`}>
          <b>{issue.message}</b> <span>{issue.fix}</span>
        </li>)}
        {designIssues.length > 6 && <li>And {designIssues.length - 6} more room check{designIssues.length - 6 === 1 ? '' : 's'} on this project.</li>}
      </ul>
    </div>}

    {activeStep === 'estimate' && <div className="workflow-card estimate-workflow">
      <div className="journey-panel-heading"><span className="tiny-label">STEP 03 / 04 · MODEL-DRIVEN QUANTITY SCHEDULE</span><h3>{ariaStep.title}</h3></div>
      <div className="estimate-overview">
        <div>
          <span>{project.currency} DEMONSTRATION TOTAL</span>
          <strong>{formatMoney(estimate.total, project.currency)}</strong>
          <small>{lastEstimateDelta !== 0 ? `Last edit delta: ${lastEstimateDelta > 0 ? '+' : '−'}${formatMoney(Math.abs(lastEstimateDelta), project.currency)} · ` : ''}Not a company price or quotation</small>
        </div>
        <div>
          <span>PROJECT AREAS ({project.building.floors.length} FLOORS)</span>
          <b>Gross {formatArea(areaSummary.grossExternalArea, areaUnit)} · Net {formatArea(areaSummary.netInternalArea, areaUnit)}</b>
          <small>Covered {formatArea(areaSummary.coveredArea, areaUnit)} · Room net sum {formatArea(areaSummary.roomAreaSum, areaUnit)} · Ext. footprint {formatArea(areaSummary.footprintArea, areaUnit)}</small>
          <small>{estimate.costPerSqm ? `${formatMoney(estimate.costPerSqm, project.currency)} per m² of covered area` : 'Cost per m² not available'} · {estimate.costPerRoom ? `${formatMoney(estimate.costPerRoom, project.currency)} per room` : 'No rooms'}</small>
        </div>
      </div>
      <div className="estimate-table-wrap">
        <table className="estimate-table">
          <thead><tr><th>Trade / Element line item</th><th>Element</th><th>Quantity</th><th>Demonstration rate ({project.currency})</th><th>Amount</th><th>Source</th></tr></thead>
          {tradeOrder.map(trade => {
            const tradeLines = estimate.lines.filter(line => line.trade === trade)
            if (tradeLines.length === 0) return null
            return <tbody key={trade}>
              <tr className="trade-group-row"><th colSpan={6} scope="colgroup">{tradeLabels[trade]}</th></tr>
              {tradeLines.map(line => {
                const isSelected = selectedEstimateLineId === line.id
                return <tr
                  key={line.id}
                  className={isSelected ? 'estimate-row selected' : 'estimate-row'}
                  onClick={() => {
                    setSelectedEstimateLineId(current => current === line.id ? null : line.id)
                    setHighlightTarget(current => current === line.highlightTarget ? null : line.highlightTarget)
                  }}
                >
                  <th scope="row">
                    <button type="button" className="estimate-line-trigger" aria-expanded={isSelected}>
                      {line.description}
                    </button>
                  </th>
                  <td><span className="ifc-tag">{line.element}</span></td>
                  <td>{line.source === 'allowance' ? 'not modelled' : `${formatNumber(line.quantity, 2)} ${line.unit}`}</td>
                  <td onClick={event => event.stopPropagation()}>
                    {line.source === 'allowance' || !line.rateKey
                      ? <span className="muted-cell">excluded</span>
                      : <label className="estimate-rate-input"><span className="sr-only">{line.description} demonstration rate</span><NumericField min="0" max="10000000" step="10" value={line.rate} onCommit={value => setRate(line.rateKey!, value)} /> / {line.unit}</label>}
                  </td>
                  <td>{line.source === 'allowance' ? 'not modelled — excluded' : formatMoney(line.amount, project.currency)}</td>
                  <td><span className={`source-badge ${line.source}`}>{line.source}</span></td>
                </tr>
              })}
            </tbody>
          })}
          <tbody>
            <tr><th scope="row" colSpan={4}>Subtotal (reconciled sum of model lines)</th><td>{formatMoney(estimate.subtotal, project.currency)}</td><td /></tr>
            <tr><th scope="row" colSpan={3}><label htmlFor="contingency-rate">Demonstration allowance</label></th><td><NumericField id="contingency-rate" className="contingency-input" min="0" max="50" step="1" value={project.estimateRates.contingencyPercent} onCommit={value => setRate('contingencyPercent', value)} />%</td><td>{formatMoney(estimate.contingency, project.currency)}</td><td /></tr>
          </tbody>
          <tfoot><tr><th scope="row" colSpan={4}>Illustrative total</th><td>{formatMoney(estimate.total, project.currency)}</td><td /></tr></tfoot>
        </table>
      </div>
      {selectedEstimateLine && <div className="estimate-drilldown" role="region" aria-label="BOQ line item drill-down">
        <div className="drilldown-header">
          <div>
            <span className="tiny-label">LINE ITEM DRILL-DOWN · {tradeLabels[selectedEstimateLine.trade].toUpperCase()}</span>
            <h4>{selectedEstimateLine.description}</h4>
            <p>Element: <b>{selectedEstimateLine.element}</b> · Source: <b>{selectedEstimateLine.source}</b> · Reconciled total: <b>{selectedEstimateLine.source === 'allowance' ? 'not modelled — excluded' : `${formatNumber(selectedEstimateLine.quantity, 2)} ${selectedEstimateLine.unit} × ${formatMoney(selectedEstimateLine.rate, project.currency)} = ${formatMoney(selectedEstimateLine.amount, project.currency)}`}</b></p>
          </div>
          {selectedEstimateLine.highlightTarget !== 'none' && <button
            type="button"
            className="secondary-button"
            onClick={() => {
              setHighlightTarget(selectedEstimateLine.highlightTarget)
              setViewMode('model')
              setActiveStep('workspace')
            }}
          >Highlight in 3D workspace</button>}
        </div>
        <div className="drilldown-floors">
          {estimate.quantities.floors.map(fq => <div key={fq.floorId} className="drilldown-floor-card">
            <b>{fq.floorName}</b>
            <span>Ext wall net: {formatArea(fq.exteriorWallNetArea, areaUnit)} ({formatNumber(fq.exteriorWallVolume, 2)} m³)</span>
            <span>Partitions: {formatLength(fq.partitionLength, lengthUnit)} ({formatNumber(fq.partitionVolume, 2)} m³)</span>
            <span>Openings: {fq.doorCount} doors ({formatArea(fq.doorArea, areaUnit)}), {fq.windowCount} windows ({formatArea(fq.windowArea, areaUnit)})</span>
            <span>Slab: {formatArea(fq.slabArea, areaUnit)} ({formatNumber(fq.slabVolume, 2)} m³) · Rooms: {formatArea(fq.roomFloorArea, areaUnit)} · Skirting: {formatLength(fq.skirtingLength, lengthUnit)}</span>
          </div>)}
        </div>
        {selectedEstimateLine.highlightTarget !== 'none' && <div className="drilldown-scene">
          <Suspense fallback={<div className="scene-loading" role="status">Loading 3D highlight preview…</div>}>
            <HouseScene project={project} selectedFloorId={selectedFloor.id} floorMode="all" mode="orbit" highlightTarget={selectedEstimateLine.highlightTarget} />
          </Suspense>
        </div>}
      </div>}
      <div className="assumptions-panel">
        <h4>How to interpret this estimate</h4>
        <ul>{estimateExclusions.map(item => <li key={item}>{item}</li>)}</ul>
      </div>
      <div className="journey-navigation">
        <button type="button" className="secondary-button" onClick={() => setActiveStep('workspace')}><ArrowLeft size={15} aria-hidden="true" /> Back to workspace</button>
        <span>All rates are editable demo values saved with this project.</span>
        <button type="button" className="button button-dark" onClick={() => setActiveStep('proposal')}>Prepare project summary <ArrowRight size={15} aria-hidden="true" /></button>
      </div>
    </div>}

    {activeStep === 'proposal' && <div className="workflow-card summary-workflow">
      <div className="journey-panel-heading"><span className="tiny-label">STEP 04 / 04 · PROJECT SUMMARY</span><h3>{ariaStep.title}</h3></div>
      <div className="summary-content">
        <div className="summary-heading-row"><div><span className="tiny-label">PROJECT</span><h4>{project.name}</h4></div><div className="summary-heading-actions">
          <button type="button" className="secondary-button" onClick={exportProject}><Download size={14} aria-hidden="true" /> Project JSON</button>
          <button type="button" className="secondary-button" onClick={exportBrief}><FileText size={14} aria-hidden="true" /> Brief TXT</button>
          <button type="button" className="secondary-button" onClick={() => setShowPrintSummary(true)}>Print</button>
        </div></div>
        <dl className="summary-grid">
          <div><dt>Project intent</dt><dd>{project.brief.intent}</dd></div>
          <div><dt>Envelope (external face)</dt><dd>{formatLength(project.building.width, lengthUnit)} × {formatLength(project.building.depth, lengthUnit)} · {project.building.floors.length} floors</dd></div>
          <div><dt>Gross external / Covered area</dt><dd>{formatArea(areaSummary.grossExternalArea, areaUnit)} / {formatArea(areaSummary.coveredArea, areaUnit)}</dd></div>
          <div><dt>Net internal / Room sum</dt><dd>{formatArea(areaSummary.netInternalArea, areaUnit)} / {formatArea(areaSummary.roomAreaSum, areaUnit)}</dd></div>
          <div><dt>Rooms and openings</dt><dd>{project.building.floors.reduce((sum, floor) => sum + floor.rooms.length, 0)} rooms · {project.building.floors.reduce((sum, floor) => sum + floor.openings.length, 0)} openings</dd></div>
          <div><dt>Wall thicknesses</dt><dd>Ext {formatLength(project.building.wallThickness, lengthUnit)} · Part {formatLength(getPartitionThickness(project.building), lengthUnit)}</dd></div>
          <div><dt>Roof</dt><dd>{roof.visible ? 'Flat slab with parapet, one roof above the top floor' : 'Roof hidden in the 3D preview'}</dd></div>
          <div><dt>Demonstration estimate</dt><dd>{formatMoney(estimate.total, project.currency)} · not a quote</dd></div>
        </dl>
        <div className="floor-schedule">
          <h4>Room data table (net internal dimensions)</h4>
          <div className="table-scroll">
            <table className="schedule-table">
              <caption>Every room with its net internal width, depth and area</caption>
              <thead><tr><th scope="col">Floor</th><th scope="col">Room</th><th scope="col">Type</th><th scope="col">Net width</th><th scope="col">Net depth</th><th scope="col">Net area</th><th scope="col">Finish</th></tr></thead>
              <tbody>
                {project.building.floors.flatMap(floor => floor.rooms.map(room => {
                  const bd = computeRoomAreaBreakdown(room, floor, project.building)
                  return <tr key={`${floor.id}-${room.id}`}><td>{floor.name}</td><th scope="row">{room.name}</th><td>{room.type}</td><td>{formatLength(bd.internalWidth, lengthUnit)}</td><td>{formatLength(bd.internalDepth, lengthUnit)}</td><td>{formatArea(bd.netArea, areaUnit)}</td><td>{MATERIALS[room.material]?.name ?? room.material}</td></tr>
                }))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="brief-summary"><b>Project notes</b><p>{project.brief.notes || 'No notes added.'}</p></div>
      </div>
      <form className="proposal-form" onSubmit={handleRequest}>
        <h4>Prepare a proposal enquiry</h4>
        <p>The local development form only previews these details. Production delivery requires a verified SMTP sender and recipient.</p>
        <div className="journey-fields">
          <label className="journey-field" htmlFor="requester-name">Your name
            <input id="requester-name" autoComplete="name" required minLength={2} maxLength={100} value={requester.name} onChange={event => setRequester(current => ({ ...current, name: event.target.value }))} />
          </label>
          <label className="journey-field" htmlFor="requester-email">Email address
            <input id="requester-email" type="email" autoComplete="email" required maxLength={254} value={requester.email} onChange={event => setRequester(current => ({ ...current, email: event.target.value }))} />
          </label>
          <label className="journey-field full" htmlFor="requester-notes">Additional context
            <textarea id="requester-notes" rows={3} maxLength={1200} value={requestNotes} onChange={event => setRequestNotes(event.target.value)} />
          </label>
        </div>
        <p id="request-privacy" className="privacy-note">{import.meta.env.DEV
          ? 'Development preview: nothing is emailed, uploaded, or stored by the form. Project saves remain in this browser.'
          : 'This request is only sent if the server has valid SMTP credentials, a verified sender, and an intended recipient. Enquiries are not stored in a database.'}</p>
        <button type="submit" className="button button-dark" disabled={requestStatus === 'sending'}>{requestStatus === 'sending' ? 'Sending…' : import.meta.env.DEV ? 'Preview local enquiry' : 'Send proposal enquiry'} <ArrowRight size={15} aria-hidden="true" /></button>
        <p className={`form-notice ${requestStatus}`} role="status" aria-live="polite">{requestMessage}</p>
        {requestPreview && <pre className="request-preview">{requestPreview}</pre>}
      </form>
      <div className="journey-navigation">
        <button type="button" className="secondary-button" onClick={() => setActiveStep('estimate')}><ArrowLeft size={15} aria-hidden="true" /> Back to estimate</button>
        <button type="button" className="button button-dark" onClick={saveCurrentProject}><Save size={14} aria-hidden="true" /> Save project</button>
      </div>
    </div>}

    <section className={showPrintSummary ? 'project-print-summary active' : 'project-print-summary'} aria-hidden={!showPrintSummary}>
      <p>REHAN ALI CONSTRUCTION · PROJECT DESIGN SUMMARY</p>
      <h1>{project.name}</h1>
      <p>{project.brief.intent}</p>
      <p>{formatLength(project.building.width, lengthUnit)} × {formatLength(project.building.depth, lengthUnit)} ext. · {project.building.floors.length} floors · Gross {formatArea(areaSummary.grossExternalArea, areaUnit)} · Net {formatArea(areaSummary.netInternalArea, areaUnit)} · Covered {formatArea(areaSummary.coveredArea, areaUnit)}</p>
      {project.building.floors.map(floor => <section key={floor.id}>
        <h2>{floor.name} floor · level {formatLength(floor.elevation, lengthUnit)}</h2>
        <PrintPlan floor={floor} project={project} lengthUnit={lengthUnit} areaUnit={areaUnit} />
      </section>)}
      <h2>Indicative estimate · {project.currency} demonstration rates</h2>
      <ul>{estimate.lines.map(line => <li key={line.id}>{line.label}: {line.source === 'allowance' ? 'not modelled — excluded' : formatMoney(line.total, project.currency)}</li>)}</ul>
      <p>Illustrative only; not a construction drawing, verified budget, or quote.</p>
    </section>
  </section>
}

function PrintPlan({ floor, project, lengthUnit, areaUnit }: {
  floor: DesignFloor
  project: DesignProject
  lengthUnit: LengthUnit
  areaUnit: AreaUnit
}) {
  const building = project.building
  const network = solveWallNetwork(floor, building)
  const scale = Math.min(540 / building.width, 360 / building.depth)
  const originX = 70
  const originY = 54
  const planWidth = building.width * scale
  const planDepth = building.depth * scale
  const width = originX + planWidth + 90
  const height = originY + planDepth + 90
  const horizontal = (x1: number, z1: number, x2: number, z2: number) => ({ x1: originX + x1 * scale, y1: originY + z1 * scale, x2: originX + x2 * scale, y2: originY + z2 * scale })
  return <figure className="print-plan">
    <figcaption><b>{floor.name} floor</b> · level {formatLength(floor.elevation, lengthUnit)} · net internal areas only</figcaption>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Dimensioned print plan of the ${floor.name} floor`}>
      <rect x={originX} y={originY} width={planWidth} height={planDepth} className="print-plan-ground" />
      {floor.rooms.map(room => {
        const bd = computeRoomAreaBreakdown(room, floor, building)
        return <g key={room.id}>
          <rect x={originX + bd.internalX * scale} y={originY + bd.internalZ * scale} width={bd.internalWidth * scale} height={bd.internalDepth * scale} className="print-room" />
          <text x={originX + (bd.internalX + bd.internalWidth / 2) * scale} y={originY + (bd.internalZ + bd.internalDepth / 2) * scale} textAnchor="middle" className="print-room-name">{room.name}</text>
          <text x={originX + (bd.internalX + bd.internalWidth / 2) * scale} y={originY + (bd.internalZ + bd.internalDepth / 2) * scale + 12} textAnchor="middle" className="print-room-size">{formatLength(bd.internalWidth, lengthUnit)} × {formatLength(bd.internalDepth, lengthUnit)} · {formatArea(bd.netArea, areaUnit)}</text>
        </g>
      })}
      {network.walls.map(wall => {
        const line = wall.axis === 'horizontal'
          ? horizontal(wall.start, wall.coordinate, wall.end, wall.coordinate)
          : horizontal(wall.coordinate, wall.start, wall.coordinate, wall.end)
        return <line key={wall.id} {...line} className={wall.exterior ? 'print-wall exterior' : 'print-wall'} strokeWidth={Math.max(1.4, (wall.thickness ?? 0.1) * scale)} />
      })}
      <line {...horizontal(0, -0.45, building.width, -0.45)} className="print-dimension-line" />
      <text x={originX + planWidth / 2} y={originY - 18} textAnchor="middle" className="print-dimension">{formatLength(building.width, lengthUnit)} overall (external face)</text>
      <line {...horizontal(-0.45, 0, -0.45, building.depth)} className="print-dimension-line" />
      <text x={originX - 24} y={originY + planDepth / 2} textAnchor="middle" transform={`rotate(-90 ${originX - 24} ${originY + planDepth / 2})`} className="print-dimension">{formatLength(building.depth, lengthUnit)} overall</text>
      <g transform={`translate(${originX + planWidth + 34}, ${originY + 12})`} className="print-north" aria-label="North arrow pointing to the top of the plan">
        <circle cx="0" cy="0" r="15" />
        <path d="M 0 -12 L 5 7 L 0 3 L -5 7 Z" />
        <text x="0" y="-19" textAnchor="middle">N</text>
      </g>
      <g transform={`translate(${originX}, ${originY + planDepth + 24})`} className="print-scale">
        <line x1="0" y1="0" x2={scale} y2="0" />
        <line x1="0" y1="-4" x2="0" y2="4" />
        <line x1={scale} y1="-4" x2={scale} y2="4" />
        <text x={scale / 2} y="14" textAnchor="middle">1 m scale bar</text>
      </g>
      <text x={originX + planWidth / 2} y={height - 10} textAnchor="middle" className="print-plan-note">Schematic print of the editable model · dimensions to internal faces · not a construction drawing</text>
    </svg>
  </figure>
}

function NumericField({ value, onCommit, ...inputProps }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'onBlur'> & {
  value: number
  onCommit: (value: number) => boolean
}) {
  const [draft, setDraft] = useState(String(value))

  useEffect(() => {
    setDraft(String(value))
  }, [value])

  const commitDraft = () => {
    const parsed = Number(draft)
    if (!draft.trim() || !Number.isFinite(parsed)) {
      setDraft(String(value))
      return
    }
    if (parsed === value) {
      setDraft(String(value))
      return
    }
    if (!onCommit(parsed)) setDraft(String(value))
  }

  return <input
    {...inputProps}
    type="number"
    value={draft}
    onChange={event => setDraft(event.currentTarget.value)}
    onBlur={commitDraft}
    onKeyDown={event => {
      if (event.key === 'Enter') event.currentTarget.blur()
    }}
  />
}

function RoomProperties({ room, floor, building, lengthUnit, areaUnit, onChange, onSplit, onDelete }: {
  room: DesignRoom
  floor: DesignFloor
  building: DesignProject['building']
  lengthUnit: LengthUnit
  areaUnit: AreaUnit
  onChange: (changes: Record<string, unknown>) => boolean
  onSplit: () => void
  onDelete: () => void
}) {
  const [showBreakdown, setShowBreakdown] = useState(false)
  const bd = computeRoomAreaBreakdown(room, floor, building)
  return <div className="properties-content">
    <div className="workspace-panel-title"><MousePointer2 size={15} aria-hidden="true" /><span>ROOM PROPERTIES</span></div>
    <p className="property-selected">{room.name}</p>
    <label className="property-field">Room name
      <input maxLength={60} value={room.name} onChange={event => onChange({ name: event.target.value })} />
    </label>
    <label className="property-field">Room type
      <select value={room.type} onChange={event => onChange({ type: event.target.value as RoomType })}>{roomTypes.map(type => <option key={type} value={type}>{type[0].toUpperCase() + type.slice(1)}</option>)}</select>
    </label>
    <div className="property-dimensions">
      <label className="property-field">Grid X (m)<NumericField min="0" step="0.1" value={Number(room.x.toFixed(2))} onCommit={value => onChange({ x: value })} /></label>
      <label className="property-field">Grid Z (m)<NumericField min="0" step="0.1" value={Number(room.z.toFixed(2))} onCommit={value => onChange({ z: value })} /></label>
      <label className="property-field">Span W (m)<NumericField min="0.8" step="0.1" value={Number(room.width.toFixed(2))} onCommit={value => onChange({ width: value })} /></label>
      <label className="property-field">Span D (m)<NumericField min="0.8" step="0.1" value={Number(room.depth.toFixed(2))} onCommit={value => onChange({ depth: value })} /></label>
    </div>
    <div className="property-area">
      <span>Net area ({formatLength(bd.internalWidth, lengthUnit)} × {formatLength(bd.internalDepth, lengthUnit)})</span>
      <b>{formatArea(bd.netArea, areaUnit)}</b>
    </div>
    <button
      type="button"
      className="secondary-button property-wide"
      aria-expanded={showBreakdown}
      onClick={() => setShowBreakdown(open => !open)}
    >
      {showBreakdown ? 'Hide area breakdown' : 'Area breakdown (wall deductions)'}
    </button>
    {showBreakdown && <div className="area-breakdown-popover" role="region" aria-label="Room area breakdown">
      <div><span>Internal faces</span><b>{formatLength(bd.internalWidth, lengthUnit)} × {formatLength(bd.internalDepth, lengthUnit)}</b></div>
      <div><span>Net internal area</span><b>{formatArea(bd.netArea, areaUnit)}</b></div>
      <div><span>Wall deduction total</span><b>−{formatArea(bd.wallDeduction, areaUnit)}</b></div>
      <small>Edge deductions — N: {formatLength(bd.deductions.north, lengthUnit)}, S: {formatLength(bd.deductions.south, lengthUnit)}, W: {formatLength(bd.deductions.west, lengthUnit)}, E: {formatLength(bd.deductions.east, lengthUnit)}.</small>
    </div>}
    <div className="room-rule-card">
      <span><b>{ROOM_RULES[room.type].label}</b> rule check</span>
      <span>Minimum {ROOM_RULES[room.type].minArea} m² net, narrowest side {ROOM_RULES[room.type].minDimension} m.</span>
      <span>{ROOM_RULES[room.type].ventilationRatio > 0 ? `Needs ${Math.round(ROOM_RULES[room.type].ventilationRatio * 100)}% of the net floor area as openable window.` : 'No minimum window area for this room type.'}</span>
      {ROOM_RULES[room.type].wet && <span>Wet room: tile flooring is selected by default and sanitary fixtures are counted in the estimate.</span>}
      <span>{ROOM_RULES[room.type].adjacency}</span>
    </div>
    <label className="property-field">Room finish
      <select value={room.material} onChange={event => onChange({ material: event.target.value as MaterialName })}>{ROOM_FINISH_IDS.map((material: string) => <option key={material} value={material}>{MATERIALS[material]?.name ?? material}</option>)}</select>
    </label>
    <button type="button" className="secondary-button property-wide" onClick={onSplit}><Scissors size={14} aria-hidden="true" /> Split selected room</button>
    <button type="button" className="danger-action property-wide" onClick={onDelete}><Eraser size={14} aria-hidden="true" /> Remove / merge room</button>
    <p className="field-hint">Removal works only when a rectangular neighbour can merge without leaving an unassigned area.</p>
  </div>
}

function OpeningProperties({ opening, walls, lengthUnit, onChange, onDelete }: {
  opening: WallOpening
  walls: ReturnType<typeof solveWallNetwork>['walls']
  lengthUnit: LengthUnit
  onChange: (changes: Record<string, unknown>) => boolean
  onDelete: () => void
}) {
  const hostWall = walls.find(w => w.id === opening.hostWallId)
  const describeWall = (wall: (typeof walls)[number]) => wall.exterior
    ? `Exterior ${wall.side} wall (${formatLength(wall.end - wall.start, lengthUnit)})`
    : `Interior ${wall.axis === 'horizontal' ? 'horizontal' : 'vertical'} partition @ ${formatLength(wall.coordinate, lengthUnit)} (${formatLength(wall.start, lengthUnit)}–${formatLength(wall.end, lengthUnit)})`
  return <div className="properties-content">
    <div className="workspace-panel-title"><DoorOpen size={15} aria-hidden="true" /><span>OPENING PROPERTIES</span></div>
    <p className="property-selected">{opening.kind[0].toUpperCase() + opening.kind.slice(1)} · {hostWall?.exterior ? `${hostWall.side} exterior` : 'interior partition'}</p>
    <label className="property-field">Host wall
      <select value={opening.hostWallId} onChange={event => onChange({ hostWallId: event.target.value })}>
        {walls.map(wall => <option key={wall.id} value={wall.id}>{describeWall(wall)}</option>)}
      </select>
    </label>
    <div className="property-dimensions">
      <label className="property-field">Along wall (m)<NumericField min="0" step="0.05" value={Number(opening.positionAlongWall.toFixed(2))} onCommit={value => onChange({ positionAlongWall: value })} /></label>
      <label className="property-field">Width (m)<NumericField min="0.3" step="0.05" value={Number(opening.width.toFixed(2))} onCommit={value => onChange({ width: value })} /></label>
      <label className="property-field">Height (m)<NumericField min="0.4" step="0.05" value={Number(opening.height.toFixed(2))} onCommit={value => onChange({ height: value })} /></label>
      <label className="property-field">Sill (m)<NumericField min="0" step="0.05" value={Number(opening.sill.toFixed(2))} onCommit={value => onChange({ sill: value })} /></label>
    </div>
    {opening.kind === 'door' && <>
      <label className="property-field">Door swing
        <select value={opening.swing} onChange={event => onChange({ swing: event.target.value as OpeningSwing })}>
          <option value="in">Swing inward</option>
          <option value="out">Swing outward</option>
          <option value="left">Hinge left</option>
          <option value="right">Hinge right</option>
        </select>
      </label>
      <button type="button" className="secondary-button property-wide" onClick={() => onChange({ isOpen: !opening.isOpen })}>
        {opening.isOpen ? 'Close door (walkthrough blocked)' : 'Open door (walkthrough passable)'}
      </button>
    </>}
    <button type="button" className="danger-action property-wide" onClick={onDelete}><Eraser size={14} aria-hidden="true" /> Delete opening</button>
    <p className="field-hint">Openings cut jambs, sill, and lintel bands into both exterior walls and interior partitions.</p>
  </div>
}

function ProjectProperties({ project, onResize, onWallThickness, onPartitionThickness, onFloorHeight, onMaterial, onWallCore, onBedrooms, onApplyTemplate, onRoof, onCurrency, onRateLibrary }: {
  project: DesignProject
  onResize: (width: number, depth: number) => boolean
  onWallThickness: (value: number) => boolean
  onPartitionThickness: (value: number) => boolean
  onFloorHeight: (value: number) => boolean
  onMaterial: (key: 'exterior' | 'interior' | 'roof' | 'floor', value: MaterialName) => void
  onWallCore: (key: 'exteriorCore' | 'interiorCore', value: MaterialName) => void
  onBedrooms: (count: number) => void
  onApplyTemplate: (templateId: string) => void
  onRoof: (visible: boolean) => void
  onCurrency: (currency: string) => void
  onRateLibrary: (libraryId: string) => void
}) {
  const bedroomCount = project.building.floors[0].rooms.filter(room => room.type === 'bedroom').length
  const roof = project.building.roof ?? { visible: true, type: 'flat-slab-with-parapet' as const }
  return <div className="properties-content">
    <div className="workspace-panel-title"><Layers3 size={15} aria-hidden="true" /><span>BUILDING PROPERTIES</span></div>
    <p className="property-selected">Project envelope (external faces)</p>
    <label className="property-field">Building template
      <select value={project.templateId ?? ''} onChange={event => { if (event.target.value) onApplyTemplate(event.target.value) }}>
        <option value="">Choose a template…</option>
        {PROJECT_TEMPLATES.map(template => <option key={template.id} value={template.id}>{template.name}</option>)}
      </select>
    </label>
    <p className="field-hint">Applying a template rebuilds the rooms, doors, windows and stairs. Undo restores the previous plan.</p>
    <div className="property-dimensions">
      <label className="property-field">Ext. width (m)<NumericField min="6" max="30" step="0.5" value={project.building.width} onCommit={value => onResize(value, project.building.depth)} /></label>
      <label className="property-field">Ext. depth (m)<NumericField min="6" max="40" step="0.5" value={project.building.depth} onCommit={value => onResize(project.building.width, value)} /></label>
      <label className="property-field">Floor height (m)<NumericField min="2" max="5" step="0.1" value={project.building.floorHeight} onCommit={onFloorHeight} /></label>
      <label className="property-field">Ext. wall (m)<NumericField min="0.08" max="0.4" step="0.01" value={project.building.wallThickness} onCommit={onWallThickness} /></label>
      <label className="property-field">Partition (m)<NumericField min="0.08" max="0.4" step="0.005" value={getPartitionThickness(project.building)} onCommit={onPartitionThickness} /></label>
    </div>
    <label className="property-field">Rebuild rooms with bedrooms per floor
      <select value={bedroomCount} onChange={event => onBedrooms(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count}</option>)}</select>
    </label>
    <p className="field-hint">Changing this preset rebuilds the room layout on every floor. A floor cannot hold more bedrooms than it has non-wet rooms.</p>
    <label className="property-field property-checkbox">
      <input type="checkbox" checked={Boolean(roof.visible)} onChange={event => onRoof(event.target.checked)} />
      Show the single flat roof with parapet
    </label>
    <p className="field-hint">One roof sits above the top floor. Select any floor to inspect it; it no longer moves with the active floor.</p>
    <p className="property-group-heading">Wall build-up</p>
    <label className="property-field">Exterior wall core
      <select value={project.wallAssembly?.exteriorCore ?? 'brick'} onChange={event => onWallCore('exteriorCore', event.target.value)}>{materialsFor('exterior-wall-core').map(material => <option key={material.id} value={material.id}>{material.name} ({Math.round(material.thickness * 1000)} mm)</option>)}</select>
    </label>
    <label className="property-field">Partition core
      <select value={project.wallAssembly?.interiorCore ?? 'brick'} onChange={event => onWallCore('interiorCore', event.target.value)}>{materialsFor('partition-core').map(material => <option key={material.id} value={material.id}>{material.name} ({Math.round(material.thickness * 1000)} mm)</option>)}</select>
    </label>
    <p className="property-group-heading">Material assignments</p>
    {([
      ['exterior', 'Exterior finish', 'exterior-finish'],
      ['interior', 'Interior finish', 'interior-finish'],
      ['roof', 'Roof covering', 'roof'],
      ['floor', 'Floor structure', 'floor-structure']
    ] as const).map(([key, label, element]) => <label className="property-field" key={key}>{label}
      <select value={project.materials[key]} onChange={event => onMaterial(key, event.target.value)}>{materialsFor(element).map(material => <option key={material.id} value={material.id}>{material.name}</option>)}</select>
    </label>)}
    <p className="property-group-heading">Estimate settings</p>
    <label className="property-field">Currency
      <select value={project.currency} onChange={event => onCurrency(event.target.value)}>{['PKR', 'USD', 'GBP', 'AED'].map(code => <option key={code} value={code}>{code}</option>)}</select>
    </label>
    <label className="property-field">Rate library
      <select value="" onChange={event => { if (event.target.value) onRateLibrary(event.target.value) }}>
        <option value="">Load demonstration rates…</option>
        {rateLibrary.map(library => <option key={library.id} value={library.id}>{library.label}</option>)}
      </select>
    </label>
    <p className="field-hint">Rates are editable demonstrations, not company prices. Material changes update the layered quantities and cost per m³ or m².</p>
  </div>
}

export default ProjectJourney
