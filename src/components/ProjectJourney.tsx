import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type InputHTMLAttributes, type KeyboardEvent } from 'react'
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
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type {
  DesignProject,
  DesignRoom,
  MaterialName,
  ProjectEstimate,
  RoomType,
  WallOpening,
  WallSide
} from '../types'
import FloorPlanEditor, { type EditTool, type Selection } from './FloorPlanEditor'
import {
  addOpening,
  cloneProject,
  createDefaultProject,
  estimateProject,
  isValidProjectDocument,
  loadProjectLibrary,
  moveRoom,
  removeItem,
  resizeBuilding,
  saveProjectLibrary,
  setBedrooms,
  setFloorCount,
  setFloorHeight,
  splitRoom,
  updateOpening,
  updateRoom,
  validateProject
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

const materialNames: MaterialName[] = ['plaster', 'brick', 'timber', 'concrete', 'glass', 'slate']
const roomTypes: RoomType[] = ['bedroom', 'living', 'kitchen', 'bathroom', 'hall', 'office', 'storage', 'other']
const stages = ['Foundation', 'Floor structure', 'Partitions & walls', 'Roof', 'Openings & finishes']
const estimateExclusions = [
  'No currency, approved business rates, supplier prices, or local market data are provided.',
  'The simple quantities are derived from footprint, storey count, perimeter, and modelled openings.',
  'Land, ground conditions, design and professional fees, approvals, services, taxes, and contingencies require independent review.',
  'This output is a configurable product demonstration, not a budget, tender, or quotation.'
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
  const [future, setFuture] = useState<DesignProject[]>([])
  const [activeStep, setActiveStep] = useState<JourneyStep>('workspace')
  const [selectedFloorId, setSelectedFloorId] = useState('')
  const [selection, setSelection] = useState<Selection>(null)
  const [tool, setTool] = useState<EditTool>('select')
  const [viewMode, setViewMode] = useState<ViewMode>('plan')
  const [floorMode, setFloorMode] = useState<'all' | 'selected'>('all')
  const [zoom, setZoom] = useState(1)
  const [playingStage, setPlayingStage] = useState(false)
  const [projectLibrary, setProjectLibrary] = useState<DesignProject[]>([])
  const [projectNameDraft, setProjectNameDraft] = useState(project.name)
  const [requester, setRequester] = useState({ name: '', email: '' })
  const [requestNotes, setRequestNotes] = useState('')
  const [requestStatus, setRequestStatus] = useState<SubmissionState>('idle')
  const [requestMessage, setRequestMessage] = useState('')
  const [requestPreview, setRequestPreview] = useState('')
  const [feedback, setFeedback] = useState('')
  const [showPrintSummary, setShowPrintSummary] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)

  const selectedFloor = project.building.floors.find(floor => floor.id === selectedFloorId) ?? project.building.floors[0]
  const selectedRoom = selection?.kind === 'room'
    ? selectedFloor.rooms.find(room => room.id === selection.id)
    : undefined
  const selectedOpening = selection?.kind === 'opening'
    ? selectedFloor.openings.find(opening => opening.id === selection.id)
    : undefined
  const estimate = useMemo(() => estimateProject(project), [project])
  const activeStepIndex = journeySteps.findIndex(step => step.id === activeStep)

  useEffect(() => {
    setSelectedFloorId(current => project.building.floors.some(floor => floor.id === current)
      ? current
      : project.building.floors[0].id)
  }, [project.building.floors])

  useEffect(() => {
    try {
      setProjectLibrary(loadProjectLibrary(window.localStorage))
    } catch (error) {
      setFeedback(`Saved projects could not be loaded: ${error instanceof Error ? error.message : 'browser storage error'}`)
    }
  }, [])

  useEffect(() => {
    if (!playingStage) return
    if (project.stage >= stages.length - 1) {
      setPlayingStage(false)
      return
    }
    const timer = window.setTimeout(() => {
      commit(current => ({ ...current, stage: current.stage + 1 }))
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

  const commit = (action: ProjectAction) => {
    try {
      const next = action(structuredClone(project))
      const errors = validateProject(next)
      if (errors.length > 0) throw new RangeError(errors.join(' '))
      setPast(current => [...current.slice(-49), project])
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

  const undo = () => {
    if (past.length === 0) return
    setFuture([project, ...future])
    setProject(past[past.length - 1])
    setPast(past.slice(0, -1))
    setProjectNameDraft(past[past.length - 1].name)
    setFeedback('Last project edit undone.')
  }

  const redo = () => {
    if (future.length === 0) return
    setPast([...past, project])
    setProject(future[0])
    setFuture(future.slice(1))
    setProjectNameDraft(future[0].name)
    setFeedback('Project edit restored.')
  }

  const saveLibrary = (projects: DesignProject[], message: string) => {
    try {
      saveProjectLibrary(projects)
      setProjectLibrary(projects)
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
    setFuture([])
    setSelection(null)
    setSelectedFloorId(next.building.floors[0].id)
    setActiveStep('workspace')
    setFeedback('New project created. Save it to keep a local copy.')
  }

  const duplicateProject = () => {
    try {
      const duplicate = cloneProject(project)
      const nextLibrary = [...projectLibrary.filter(item => item.id !== duplicate.id), duplicate]
      if (saveLibrary(nextLibrary, 'A separate project copy was created and saved in this browser.')) {
        setProject(duplicate)
        setProjectNameDraft(duplicate.name)
        setPast([])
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
    commit(() => next)
    setSelection(null)
    setPlayingStage(false)
  }

  const commitRename = () => {
    const name = projectNameDraft.trim()
    if (!name || name.length > 80) {
      setProjectNameDraft(project.name)
      setFeedback('Project name must contain 1–80 characters.')
      return
    }
    commit(current => ({ ...current, name, updatedAt: new Date().toISOString() }))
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
      `Building envelope: ${project.building.width} m × ${project.building.depth} m`,
      `Storeys: ${project.building.floors.length}`,
      `Approximate gross floor area: ${formatNumber(project.building.width * project.building.depth * project.building.floors.length, 1)} m²`,
      '',
      'Floor schedule:',
      ...project.building.floors.flatMap(floor => [
        `${floor.name} (${floor.rooms.length} rooms; ${floor.openings.length} external openings)`,
        ...floor.rooms.map(room => `  - ${room.name}: ${room.width.toFixed(1)} m × ${room.depth.toFixed(1)} m; approx. ${(room.width * room.depth).toFixed(1)} m²`)
      ]),
      '',
      'Indicative estimate (unitless demonstration units; not a quote):',
      ...estimate.lines.map(line => `  - ${line.label}: ${line.quantity.toFixed(1)} ${line.unit} × ${formatNumber(line.rate)} = ${formatNumber(line.total)}`),
      `Subtotal: ${formatNumber(estimate.subtotal)}`,
      `Demonstration allowance (${project.estimateRates.contingencyPercent}%): ${formatNumber(estimate.contingency)}`,
      `Total demo units: ${formatNumber(estimate.total)}`,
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

  const addFloor = () => {
    const next = commit(current => setFloorCount(current, current.building.floors.length + 1))
    if (next) setSelectedFloorId(next.building.floors[next.building.floors.length - 1].id)
  }

  const removeFloor = () => {
    if (project.building.floors.length <= 1) {
      setFeedback('A project needs at least one floor.')
      return
    }
    const next = commit(current => setFloorCount(current, current.building.floors.length - 1))
    if (next) setSelectedFloorId(next.building.floors[next.building.floors.length - 1].id)
  }

  const editRoom = (room: DesignRoom, changes: Record<string, unknown>) => {
    return commit(current => updateRoom(current, selectedFloor.id, room.id, changes)) !== null
  }

  const editOpening = (opening: WallOpening, changes: Record<string, unknown>) => {
    return commit(current => updateOpening(current, selectedFloor.id, opening.id, changes)) !== null
  }

  const addSelectedOpening = (kind: 'door' | 'window', side: WallSide, offset: number) => {
    const next = commit(current => addOpening(current, selectedFloor.id, kind, side, offset))
    const opening = next?.building.floors.find(floor => floor.id === selectedFloor.id)?.openings.at(-1)
    if (opening) setSelection({ kind: 'opening', id: opening.id })
  }

  const deleteSelection = () => {
    if (!selection) return
    const next = commit(current => removeItem(current, selectedFloor.id, selection))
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
      `Estimate: ${formatNumber(estimate.total)} unitless demonstration units; not a quote.`,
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

  const setRate = (key: 'shell' | 'openings' | 'finishes' | 'contingencyPercent', value: number) => {
    return commit(current => ({
      ...current,
      estimateRates: { ...current.estimateRates, [key]: value },
      updatedAt: new Date().toISOString()
    })) !== null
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
        <button type="button" className="secondary-button" onClick={exportProject}><Download size={14} aria-hidden="true" /> JSON</button>
      </div>
    </div>

    <div className="workspace-history" aria-label="Edit history and project status">
      <button type="button" className="toolbar-icon" onClick={undo} disabled={past.length === 0} aria-label="Undo last project edit" title="Undo"><Undo2 size={16} aria-hidden="true" /></button>
      <button type="button" className="toolbar-icon" onClick={redo} disabled={future.length === 0} aria-label="Redo project edit" title="Redo"><Redo2 size={16} aria-hidden="true" /></button>
      <span className="history-hint">{past.length} undoable edit{past.length === 1 ? '' : 's'}</span>
      <span className="workspace-schema">PROJECT MODEL v{project.schemaVersion}</span>
    </div>

    {feedback && <p className="workspace-feedback" role="status" aria-live="polite">{feedback}</p>}

    {activeStep === 'discover' && <div className="workflow-card discover-card">
      <div className="journey-panel-heading"><span className="tiny-label">STEP 01 / 04</span><h3>{ariaStep.title}</h3></div>
      <div className="step-content">
        <p className="step-lead">Describe the brief before changing the building model. This workspace has no verified service list or business pricing, so it only records your assumptions.</p>
        <div className="journey-fields">
          <label className="journey-field" htmlFor="brief-intent">What are you exploring?
            <select id="brief-intent" value={project.brief.intent} onChange={event => commit(current => ({ ...current, brief: { ...current.brief, intent: event.target.value } }))}>
              <option>Still exploring</option><option>New space</option><option>Change existing space</option><option>Extension concept</option><option>Interior reconfiguration</option>
            </select>
          </label>
          <label className="journey-field" htmlFor="brief-site">Working project name
            <input id="brief-site" maxLength={80} value={projectNameDraft} onChange={event => setProjectNameDraft(event.target.value)} onBlur={commitRename} />
          </label>
          <label className="journey-field full" htmlFor="brief-notes">Project notes and priorities
            <textarea id="brief-notes" rows={5} maxLength={4000} value={project.brief.notes} onChange={event => commit(current => ({ ...current, brief: { ...current.brief, notes: event.target.value } }))} placeholder="Ideas, current constraints, questions, or design priorities." />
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
        <button type="button" className={tool === 'door' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'door'} onClick={() => setTool('door')}><DoorOpen size={16} aria-hidden="true" /><span>Place door</span></button>
        <button type="button" className={tool === 'window' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'window'} onClick={() => setTool('window')}><PanelTop size={16} aria-hidden="true" /><span>Place window</span></button>
        <button type="button" className={tool === 'pan' ? 'tool-button active' : 'tool-button'} aria-pressed={tool === 'pan'} onClick={() => setTool('pan')}><Hand size={16} aria-hidden="true" /><span>Pan plan</span></button>
        <div className="tool-hint">{tool === 'split' ? 'Select a room to divide it into two.' : tool === 'door' || tool === 'window' ? 'Click close to an exterior wall to place the opening.' : tool === 'pan' ? 'Drag the plan surface to pan.' : 'Drag rooms to move them. Select one to edit its measurements.'}</div>
        <div className="workspace-panel-title floor-list-heading"><Layers3 size={15} aria-hidden="true" /><span>ROOMS · {selectedFloor.name.toUpperCase()}</span></div>
        <div className="room-list" aria-label={`${selectedFloor.name} floor room list`}>
          {selectedFloor.rooms.map(room => <button
            type="button"
            key={room.id}
            className={selection?.kind === 'room' && selection.id === room.id ? 'room-list-item selected' : 'room-list-item'}
            onClick={() => setSelection({ kind: 'room', id: room.id })}
          ><span>{room.name}</span><small>{(room.width * room.depth).toFixed(1)} m²</small></button>)}
          {selectedFloor.openings.map(opening => <button
            type="button"
            key={opening.id}
            className={selection?.kind === 'opening' && selection.id === opening.id ? 'room-list-item selected' : 'room-list-item'}
            onClick={() => setSelection({ kind: 'opening', id: opening.id })}
          ><span>{opening.kind === 'door' ? 'Door' : 'Window'} · {opening.side}</span><small>{opening.width.toFixed(1)} m</small></button>)}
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
            <button type="button" className="floor-tab floor-add" onClick={addFloor} disabled={project.building.floors.length >= 4} aria-label="Add floor"><Plus size={14} aria-hidden="true" /></button>
            <button type="button" className="floor-tab floor-add" onClick={removeFloor} disabled={project.building.floors.length <= 1} aria-label="Remove top floor"><Minus size={14} aria-hidden="true" /></button>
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
                onSelect={setSelection}
                onMoveRoom={(room, x, z) => commit(current => moveRoom(current, selectedFloor.id, room.id, x, z))}
                onSplitRoom={room => commit(current => splitRoom(current, selectedFloor.id, room.id))}
                onAddOpening={addSelectedOpening}
                onZoom={value => setZoom(Math.max(0.6, Math.min(1.6, Math.round(value * 10) / 10)))}
              />
            : <Suspense fallback={<div className="scene-loading" role="status">Preparing generated building geometry…</div>}>
                <HouseScene project={project} selectedFloorId={selectedFloor.id} floorMode={floorMode} mode={viewMode === 'walk' ? 'walk' : 'orbit'} />
              </Suspense>}
        </div>

        {viewMode !== 'plan' && <div className="model-toolbar">
          <label className="compact-select" htmlFor="floor-visibility">3D floors
            <select id="floor-visibility" value={floorMode} onChange={event => setFloorMode(event.target.value as 'all' | 'selected')}>
              <option value="all">Show all floors</option><option value="selected">Isolate selected floor</option>
            </select>
          </label>
          <label className="stage-slider" htmlFor="construction-stage">
            <span>Model stage <b>{stages[project.stage]}</b></span>
            <input id="construction-stage" type="range" min="0" max="4" step="1" value={project.stage} onChange={event => commit(current => ({ ...current, stage: Number(event.target.value) }))} />
          </label>
          <button type="button" className="toolbar-icon" onClick={() => setPlayingStage(value => !value)} aria-label={playingStage ? 'Pause construction stages' : 'Play construction stages'}>
            {playingStage ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          </button>
          <span className="model-stage-hint">{viewMode === 'walk' ? 'WASD / arrow keys · mouse-look · simple exterior boundary collision; floor changes use tabs. No gravity, stairs, or interior collision.' : 'Walls, slabs, openings, and finishes appear by stage.'}</span>
        </div>}

        <div className="viewport-statusbar">
          <span><i aria-hidden="true" /> {viewMode === 'plan' ? 'PLAN EDITOR' : viewMode === 'walk' ? 'FIRST-PERSON WALKTHROUGH' : 'GENERATED 3D'}</span>
          <span>{selectedFloor.name} · {project.building.width} × {project.building.depth} m · {project.building.wallThickness.toFixed(2)} m walls</span>
          <span>Illustrative</span>
        </div>
      </div>

      <aside className="workspace-properties" aria-label="Properties and project settings">
        {selectedRoom && <RoomProperties room={selectedRoom} onChange={changes => editRoom(selectedRoom, changes)} onSplit={() => commit(current => splitRoom(current, selectedFloor.id, selectedRoom.id))} onDelete={deleteSelection} />}
        {selectedOpening && <OpeningProperties opening={selectedOpening} onChange={changes => editOpening(selectedOpening, changes)} onDelete={deleteSelection} />}
        {!selectedRoom && !selectedOpening && <ProjectProperties
          project={project}
          onResize={(width, depth) => commit(current => resizeBuilding(current, width, depth)) !== null}
          onWallThickness={value => commit(current => ({ ...current, building: { ...current.building, wallThickness: value } })) !== null}
          onFloorHeight={value => commit(current => setFloorHeight(current, value)) !== null}
          onMaterial={(key, value) => commit(current => ({ ...current, materials: { ...current.materials, [key]: value } }))}
          onBedrooms={count => commit(current => setBedrooms(current, count))}
        />}
      </aside>
    </div>}

    {activeStep === 'workspace' && <div className="workspace-footer">
      <span>{selection ? `Selected ${selection.kind}: ${selectedRoomLabel ?? selectedOpening?.kind ?? ''}` : 'No object selected'}</span>
      <span>{selectedFloor.rooms.length} rooms · {selectedFloor.openings.length} exterior openings</span>
      <button type="button" className="button button-dark" onClick={() => setActiveStep('estimate')}>Review estimate <ArrowRight size={15} aria-hidden="true" /></button>
    </div>}

    {activeStep === 'estimate' && <div className="workflow-card estimate-workflow">
      <div className="journey-panel-heading"><span className="tiny-label">STEP 03 / 04 · CONFIGURABLE PLACEHOLDER</span><h3>{ariaStep.title}</h3></div>
      <div className="estimate-overview">
        <div><span>UNITLESS DEMO TOTAL</span><strong>{formatNumber(estimate.total)}</strong><small>Not a company price or quotation</small></div>
        <div><span>FLOOR AREA</span><b>{formatNumber(project.building.width * project.building.depth, 1)} m² footprint</b><small>{formatNumber(project.building.width * project.building.depth * project.building.floors.length, 1)} m² gross across {project.building.floors.length} floors</small></div>
      </div>
      <div className="estimate-table-wrap">
        <table className="estimate-table">
          <thead><tr><th>Indicative line item</th><th>Quantity</th><th>Demo rate</th><th>Illustrative total</th></tr></thead>
          <tbody>{estimate.lines.map(line => <tr key={line.id}>
            <th scope="row">{line.label}</th><td>{formatNumber(line.quantity, 1)} {line.unit}</td>
            <td><label className="estimate-rate-input"><span className="sr-only">{line.label} demonstration rate</span><NumericField min="100" max="10000" step="100" value={project.estimateRates[line.id as 'shell' | 'openings' | 'finishes']} onCommit={value => setRate(line.id as 'shell' | 'openings' | 'finishes', value)} /> units / {line.unit}</label></td>
            <td>{formatNumber(line.total)} units</td>
          </tr>)}
          <tr><th scope="row">Subtotal</th><td /><td /><td>{formatNumber(estimate.subtotal)} units</td></tr>
          <tr><th scope="row"><label htmlFor="contingency-rate">Demonstration allowance</label></th><td /><td><NumericField id="contingency-rate" className="contingency-input" min="0" max="50" step="1" value={project.estimateRates.contingencyPercent} onCommit={value => setRate('contingencyPercent', value)} />%</td><td>{formatNumber(estimate.contingency)} units</td></tr>
          </tbody>
          <tfoot><tr><th scope="row">Illustrative total</th><td /><td /><td>{formatNumber(estimate.total)} unitless demo units</td></tr></tfoot>
        </table>
      </div>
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
          <div><dt>Envelope</dt><dd>{project.building.width} m × {project.building.depth} m · {project.building.floors.length} floors</dd></div>
          <div><dt>Approximate floor area</dt><dd>{formatNumber(project.building.width * project.building.depth * project.building.floors.length, 1)} m²</dd></div>
          <div><dt>Rooms and openings</dt><dd>{project.building.floors.reduce((sum, floor) => sum + floor.rooms.length, 0)} rooms · {project.building.floors.reduce((sum, floor) => sum + floor.openings.length, 0)} exterior openings</dd></div>
          <div><dt>Wall thickness</dt><dd>{project.building.wallThickness.toFixed(2)} m</dd></div>
          <div><dt>Demo estimate</dt><dd>{formatNumber(estimate.total)} unitless demo units · not a quote</dd></div>
        </dl>
        <div className="floor-schedule">
          <h4>Floor schedule</h4>
          {project.building.floors.map(floor => <section key={floor.id}><b>{floor.name}</b><span>{floor.rooms.map(room => room.name).join(' · ')}</span></section>)}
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
      <p>{project.building.width} × {project.building.depth} m · {project.building.floors.length} floors · approx. {formatNumber(project.building.width * project.building.depth * project.building.floors.length, 1)} m² gross floor area</p>
      {project.building.floors.map(floor => <section key={floor.id}><h2>{floor.name}</h2><ul>{floor.rooms.map(room => <li key={room.id}>{room.name}: {room.width.toFixed(1)} × {room.depth.toFixed(1)} m</li>)}</ul></section>)}
      <h2>Indicative estimate · unitless demo units</h2>
      <ul>{estimate.lines.map(line => <li key={line.id}>{line.label}: {formatNumber(line.total)} demo units</li>)}</ul>
      <p>Illustrative only; not a construction drawing, verified budget, or quote.</p>
    </section>
  </section>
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

function RoomProperties({ room, onChange, onSplit, onDelete }: {
  room: DesignRoom
  onChange: (changes: Record<string, unknown>) => boolean
  onSplit: () => void
  onDelete: () => void
}) {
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
      <label className="property-field">X / left (m)<NumericField min="0" step="0.1" value={Number(room.x.toFixed(1))} onCommit={value => onChange({ x: value })} /></label>
      <label className="property-field">Z / top (m)<NumericField min="0" step="0.1" value={Number(room.z.toFixed(1))} onCommit={value => onChange({ z: value })} /></label>
      <label className="property-field">Width (m)<NumericField min="0.8" step="0.1" value={Number(room.width.toFixed(1))} onCommit={value => onChange({ width: value })} /></label>
      <label className="property-field">Depth (m)<NumericField min="0.8" step="0.1" value={Number(room.depth.toFixed(1))} onCommit={value => onChange({ depth: value })} /></label>
    </div>
    <p className="property-area">Approx. area <b>{(room.width * room.depth).toFixed(1)} m²</b></p>
    <label className="property-field">Room finish
      <select value={room.material} onChange={event => onChange({ material: event.target.value as MaterialName })}>{materialNames.map(material => <option key={material} value={material}>{material[0].toUpperCase() + material.slice(1)}</option>)}</select>
    </label>
    <button type="button" className="secondary-button property-wide" onClick={onSplit}><Scissors size={14} aria-hidden="true" /> Split selected room</button>
    <button type="button" className="danger-action property-wide" onClick={onDelete}><Eraser size={14} aria-hidden="true" /> Remove / merge room</button>
    <p className="field-hint">Removal works only when a rectangular neighbour can merge without leaving an unassigned area.</p>
  </div>
}

function OpeningProperties({ opening, onChange, onDelete }: {
  opening: WallOpening
  onChange: (changes: Record<string, unknown>) => boolean
  onDelete: () => void
}) {
  return <div className="properties-content">
    <div className="workspace-panel-title"><DoorOpen size={15} aria-hidden="true" /><span>OPENING PROPERTIES</span></div>
    <p className="property-selected">{opening.kind[0].toUpperCase() + opening.kind.slice(1)} · {opening.side} wall</p>
    <label className="property-field">Exterior wall
      <select value={opening.side} onChange={event => onChange({ side: event.target.value as WallSide })}>
        <option value="north">North</option><option value="south">South</option><option value="east">East</option><option value="west">West</option>
      </select>
    </label>
    <div className="property-dimensions">
      <label className="property-field">Along wall (m)<NumericField min="0" step="0.1" value={Number(opening.offset.toFixed(1))} onCommit={value => onChange({ offset: value })} /></label>
      <label className="property-field">Width (m)<NumericField min="0.3" step="0.1" value={Number(opening.width.toFixed(1))} onCommit={value => onChange({ width: value })} /></label>
      <label className="property-field">Height (m)<NumericField min="0.4" step="0.1" value={Number(opening.height.toFixed(1))} onCommit={value => onChange({ height: value })} /></label>
      <label className="property-field">Sill (m)<NumericField min="0" step="0.1" value={Number(opening.sill.toFixed(1))} onCommit={value => onChange({ sill: value })} /></label>
    </div>
    <button type="button" className="danger-action property-wide" onClick={onDelete}><Eraser size={14} aria-hidden="true" /> Delete opening</button>
    <p className="field-hint">Openings cut actual panels from the exterior wall geometry. Dimensions are concept inputs only.</p>
  </div>
}

function ProjectProperties({ project, onResize, onWallThickness, onFloorHeight, onMaterial, onBedrooms }: {
  project: DesignProject
  onResize: (width: number, depth: number) => boolean
  onWallThickness: (value: number) => boolean
  onFloorHeight: (value: number) => boolean
  onMaterial: (key: 'exterior' | 'interior' | 'roof' | 'floor', value: MaterialName) => void
  onBedrooms: (count: number) => void
}) {
  const bedroomCount = project.building.floors[0].rooms.filter(room => room.type === 'bedroom').length
  return <div className="properties-content">
    <div className="workspace-panel-title"><Layers3 size={15} aria-hidden="true" /><span>BUILDING PROPERTIES</span></div>
    <p className="property-selected">Project envelope</p>
    <div className="property-dimensions">
      <label className="property-field">Width (m)<NumericField min="6" max="30" step="0.5" value={project.building.width} onCommit={value => onResize(value, project.building.depth)} /></label>
      <label className="property-field">Depth (m)<NumericField min="6" max="40" step="0.5" value={project.building.depth} onCommit={value => onResize(project.building.width, value)} /></label>
      <label className="property-field">Floor height (m)<NumericField min="2" max="5" step="0.1" value={project.building.floorHeight} onCommit={onFloorHeight} /></label>
      <label className="property-field">Wall thickness (m)<NumericField min="0.08" max="0.4" step="0.01" value={project.building.wallThickness} onCommit={onWallThickness} /></label>
    </div>
    <label className="property-field">Rebuild rooms with bedrooms per floor
      <select value={bedroomCount} onChange={event => onBedrooms(Number(event.target.value))}>{[2, 3, 4, 5, 6].map(count => <option key={count} value={count}>{count}</option>)}</select>
    </label>
    <p className="field-hint">Changing this preset rebuilds the room layout on every floor.</p>
    <p className="property-group-heading">Material assignments</p>
    {([
      ['exterior', 'Exterior walls'],
      ['interior', 'Interior partitions'],
      ['roof', 'Roof'],
      ['floor', 'Floor structure']
    ] as const).map(([key, label]) => <label className="property-field" key={key}>{label}
      <select value={project.materials[key]} onChange={event => onMaterial(key, event.target.value as MaterialName)}>{materialNames.map(material => <option key={material} value={material}>{material[0].toUpperCase() + material.slice(1)}</option>)}</select>
    </label>)}
    <p className="field-hint">Units are metres. Materials assign simple preview colours, not manufacturer products or specifications.</p>
  </div>
}

export default ProjectJourney
