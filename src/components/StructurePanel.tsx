import { useState, type ReactNode } from 'react'
import type { DesignFloor, DesignProject } from '../types'
import {
  BEAM_TYPES, COLUMN_SHAPES, CONCRETE_GRADES, LIVE_LOAD_PRESETS,
  SEISMIC_ZONES, SLAB_TYPES, STEEL_GRADES, STRUCTURE_TYPES, STRUCT_DISCLAIMER,
  addColumn, addGridLine, addLoadCombination, addPileCap, addRetainingWall,
  addShearWall, applyAutoGrid, applySimpleBrief, bbsCsv, removeBeam, removeColumn,
  removeDpcRun, removeGridLine, removeLintel, removeLoadCombination, removePileCap,
  removeRetainingWall, removeShearWall, removeSlab, resetStructureEdits, restoreLintel,
  setStructSettings, structScheduleCsv, structSummary, structToDxf, structToGltfScene,
  structToIfcHook, updateBeam, updateColumn, updateDpcSettings, updateFooting,
  updateGridLine, updateLintel, updatePileCap, updateRetainingWall, updateShearWall,
  updateSlab
} from '../design-model.mjs'
import type { Selection } from './FloorPlanEditor'

type Props = {
  project: DesignProject
  floor: DesignFloor
  selection: Selection
  onSelect: (selection: Selection) => void
  onCommit: (action: (project: DesignProject) => DesignProject, label: string) => void
  onDownload: (filename: string, content: string, mime: string) => void
  onError: (message: string) => void
}

const tabs = [
  { id: 'setup', label: 'Setup' },
  { id: 'grid', label: 'Grid & levels' },
  { id: 'columns', label: 'Columns' },
  { id: 'beams', label: 'Beams' },
  { id: 'slabs', label: 'Slabs' },
  { id: 'foundation', label: 'Foundation' },
  { id: 'walls', label: 'Walls & DPC' },
  { id: 'lintels', label: 'Lintels' },
  { id: 'loads', label: 'Loads' },
  { id: 'checks', label: 'Checks' },
  { id: 'schedules', label: 'Schedules' },
  { id: 'export', label: 'Export' }
] as const

type TabId = (typeof tabs)[number]['id']

function fileBase(project: DesignProject) {
  return project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project'
}

const round3 = (value: number) => Math.round(value * 1000) / 1000

function NumberField({ label, value, onChange, step = 0.01, min, max }: {
  label: string
  value: number | null | undefined
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
}) {
  return <label className="arch-field">
    <span>{label}</span>
    <input
      type="number"
      value={value == null ? '' : value}
      step={step}
      min={min}
      max={max}
      onChange={event => {
        if (event.target.value === '') return
        const next = Number(event.target.value)
        if (Number.isFinite(next)) onChange(next)
      }}
    />
  </label>
}

function SelectField({ label, value, onChange, options }: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}) {
  return <label className="arch-field">
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>
}

function SectionHead({ title, meta }: { title: string; meta?: string }) {
  return <div className="arch-section-head"><strong>{title}</strong>{meta ? <span>{meta}</span> : null}</div>
}

function Card({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return <div className="arch-card">
    <SectionHead title={title} meta={meta} />
    {children}
  </div>
}

export default function StructurePanel({
  project, floor, selection, onSelect, onCommit, onDownload, onError
}: Props) {
  const [tab, setTab] = useState<TabId>('setup')
  const struct = project.struct
  if (!struct) return null
  const settings = struct.settings
  const summary = structSummary(project)
  const base = fileBase(project)
  const columnSelected = selection?.kind === 'column' ? struct.columns.find(item => item.id === selection.id) : undefined
  const beamSelected = selection?.kind === 'beam' ? struct.beams.find(item => item.id === selection.id) : undefined
  const gridSelected = selection?.kind === 'grid' ? struct.grids.find(item => item.id === selection.id) : undefined
  const footingSelected = selection?.kind === 'footing' ? struct.footings.find(item => item.id === selection.id) : undefined
  const lintelSelected = selection?.kind === 'lintel' ? struct.lintels.find(item => item.id === selection.id) : undefined
  const wallSelected = selection?.kind === 'shearwall' ? struct.walls.find(item => item.id === selection.id) : undefined
  const retainingSelected = selection?.kind === 'retaining' ? struct.retainingWalls.find(item => item.id === selection.id) : undefined
  const slabSelected = selection?.kind === 'slab' ? struct.slabs.find(item => item.id === selection.id) : undefined
  const change = (action: (project: DesignProject) => DesignProject, label: string) => {
    try { onCommit(action, label) } catch (error) { onError(error instanceof Error ? error.message : 'That edit could not be applied.') }
  }
  const download = (filename: string, content: string, mime: string) => onDownload(filename, content, mime)

  const checkSummary = summary?.checks ?? { pass: 0, warn: 0, fail: 0, notChecked: 0 }
  const checkGroups = new Map<string, typeof struct.checks>()
  for (const item of struct.checks) {
    if (!checkGroups.has(item.code)) checkGroups.set(item.code, [])
    checkGroups.get(item.code)!.push(item)
  }

  return <section className="architecture-panel structure-panel" aria-label="Structural model panels">
    <p className="struct-banner" role="note">{STRUCT_DISCLAIMER}</p>
    <div className="arch-tabs" role="tablist" aria-label="Structural model sections">
      {tabs.map(item => <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={tab === item.id}
        className={tab === item.id ? 'arch-tab active' : 'arch-tab'}
        onClick={() => setTab(item.id)}
      >{item.label}</button>)}
    </div>

    <div className="arch-panel-body">
      {tab === 'setup' && <>
        <SectionHead title="Simple structure" meta={settings.mode === 'simple' ? 'guided' : 'professional'} />
        <p className="arch-hint">Answer a few questions and the workspace proposes a grid, columns, beams, slabs and footings. You can edit everything afterwards.</p>
        <div className="arch-grid-2">
          <label className="arch-field"><span>Storeys (from the plan)</span><input value={String(project.building.floors.length)} readOnly /></label>
          <NumberField label="Typical span (m)" value={settings.simple.typicalSpan ?? settings.maxGridSpan} min={2} max={12} step={0.5} onChange={value => change(current => applySimpleBrief(current, { typicalSpan: value }), 'set the typical span')} />
          <SelectField label="Soil type" value={settings.simple.soilType} onChange={value => change(current => applySimpleBrief(current, { soilType: value }), 'set the soil type')} options={[
            { value: 'unknown', label: 'Unknown / not tested' }, { value: 'sandy', label: 'Sandy' },
            { value: 'silty', label: 'Silty' }, { value: 'clay', label: 'Clay' }, { value: 'rock', label: 'Rock' }
          ]} />
          <SelectField label="Seismic zone" value={settings.seismicZone} onChange={value => change(current => applySimpleBrief(current, { seismicZone: value }), 'set the seismic zone')} options={SEISMIC_ZONES.map(zone => ({ value: zone.id, label: zone.label }))} />
        </div>
        <SelectField label="Construction type" value={settings.constructionType} onChange={value => change(current => applySimpleBrief(current, { constructionType: value }), 'change the construction type')} options={[
          { value: 'rcc-frame', label: 'RCC frame (recommended)' },
          { value: 'mixed', label: 'Mixed frame and walls' },
          { value: 'load-bearing', label: 'Load-bearing masonry' }
        ]} />
        {settings.constructionType === 'load-bearing' && <p className="arch-issue error">Load-bearing masonry is limited in height. The Checks tab blocks it when it is not suitable.</p>}
        <label className="arch-field"><span>City (label only - does not set the zone)</span><input value={settings.simple.city} onChange={event => change(current => applySimpleBrief(current, { city: event.target.value }), 'set the city')} placeholder="e.g. Lahore" /></label>
        <p className="arch-hint">The city is shown on reports. The seismic zone must be confirmed against BCP:SP-2007 or the local authority; it is never inferred here.</p>
        <SelectField label="Column placement" value={settings.columnPlacement} onChange={value => change(current => setStructSettings(current, { columnPlacement: value }), 'change column placement')} options={[
          { value: 'all', label: 'All grid intersections' },
          { value: 'perimeter', label: 'Perimeter only' },
          { value: 'corners', label: 'Corners only (load-bearing)' }
        ]} />
        <button type="button" className="secondary-button" onClick={() => change(current => applyAutoGrid(current, settings.maxGridSpan), 'regenerate the structural grid')}>Propose grid from the plan</button>
        <SectionHead title="3D display" meta="structure layers" />
        <div className="arch-grid-2">
          <SelectField label="Colour mode" value={settings.colourMode} onChange={value => change(current => setStructSettings(current, { colourMode: value }), 'change the 3D colour mode')} options={[
            { value: 'type', label: 'By element type' }, { value: 'material', label: 'By material' },
            { value: 'utilisation', label: 'By utilisation' }, { value: 'floor', label: 'By floor' }
          ]} />
          <NumberField label="Explode (m)" value={settings.exploded} min={0} max={1.5} step={0.1} onChange={value => change(current => setStructSettings(current, { exploded: value }), 'change the explode view')} />
        </div>
        <div className="arch-grid-2">
          <label className="arch-toggle"><input type="checkbox" checked={settings.showUnderground} onChange={event => change(current => setStructSettings(current, { showUnderground: event.target.checked }), 'toggle underground view')} /><span>Show footings underground</span></label>
          <label className="arch-toggle"><input type="checkbox" checked={settings.showGrid} onChange={event => change(current => setStructSettings(current, { showGrid: event.target.checked }), 'toggle the structural grid')} /><span>Show grid</span></label>
          <label className="arch-toggle"><input type="checkbox" checked={settings.showStructure} onChange={event => change(current => setStructSettings(current, { showStructure: event.target.checked }), 'toggle the structure overlay')} /><span>Show structure in plan & 3D</span></label>
        </div>
        <div className="arch-button-row">
          <NumberField label="Section cut z (m)" value={settings.sectionCut} min={0} max={project.building.depth} step={0.5} onChange={value => change(current => setStructSettings(current, { sectionCut: value }), 'set the section cut')} />
          <button type="button" className="secondary-button" onClick={() => change(current => setStructSettings(current, { sectionCut: null }), 'clear the section cut')}>Clear cut</button>
        </div>
        <SectionHead title="Structure summary" meta={`${struct.columns.length} columns`} />
        <ul className="struct-summary">
          <li><span>Concrete</span><b>{summary?.quantities.concrete ?? 0} m³</b></li>
          <li><span>Reinforcement (schematic)</span><b>{summary?.quantities.steel ?? 0} kg</b></li>
          <li><span>Formwork</span><b>{summary?.quantities.formwork ?? 0} m²</b></li>
          <li><span>Checks</span><b>{checkSummary.pass} pass · {checkSummary.warn} warn · {checkSummary.fail} fail · {checkSummary.notChecked} not checked</b></li>
        </ul>
        <button type="button" className="danger-button" onClick={() => change(current => resetStructureEdits(current), 'reset structural edits')}>Reset all structural edits</button>
      </>}

      {tab === 'grid' && <>
        <SectionHead title="Structural grid" meta={`${struct.grids.length} lines`} />
        <div className="arch-grid-2">
          <NumberField label="Max grid span (m)" value={settings.maxGridSpan} min={2} max={12} step={0.5} onChange={value => change(current => applyAutoGrid(current, value), 'change the grid spacing')} />
          <label className="arch-field"><span>Spacing presets</span>
            <select value="" onChange={event => { if (event.target.value) change(current => applyAutoGrid(current, Number(event.target.value)), 'apply a grid preset') }}>
              <option value="">Choose…</option>
              {[3, 3.5, 4, 4.5, 5].map(value => <option key={value} value={value}>{value} m</option>)}
            </select>
          </label>
        </div>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => change(current => addGridLine(current, { axis: 'x', offset: project.building.width / 2 }), 'add a grid line')}>Add x-line</button>
          <button type="button" className="secondary-button" onClick={() => change(current => addGridLine(current, { axis: 'z', offset: project.building.depth / 2 }), 'add a grid line')}>Add z-line</button>
        </div>
        <ul className="arch-list">
          {struct.grids.map(line => <li key={line.id}>
            <button type="button" className={selection?.kind === 'grid' && selection.id === line.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'grid', id: line.id })}>
              <span>{line.label} · {line.axis === 'x' ? 'vertical' : 'horizontal'} line</span>
              <small>{line.offset} m · bubbles {line.bubbleStart ? 'start' : ''} {line.bubbleEnd ? 'end' : ''}</small>
            </button>
          </li>)}
        </ul>
        {gridSelected && <Card title={`Grid ${gridSelected.label}`}>
          <label className="arch-field"><span>Label</span><input value={gridSelected.label} onChange={event => change(current => updateGridLine(current, gridSelected.id, { label: event.target.value }), 'rename the grid line')} /></label>
          <NumberField label="Offset (m)" value={gridSelected.offset} min={-5} max={50} onChange={value => change(current => updateGridLine(current, gridSelected.id, { offset: value }), 'move the grid line')} />
          <div className="arch-grid-2">
            <label className="arch-toggle"><input type="checkbox" checked={gridSelected.bubbleStart} onChange={event => change(current => updateGridLine(current, gridSelected.id, { bubbleStart: event.target.checked }), 'toggle the start bubble')} /><span>Start bubble</span></label>
            <label className="arch-toggle"><input type="checkbox" checked={gridSelected.bubbleEnd} onChange={event => change(current => updateGridLine(current, gridSelected.id, { bubbleEnd: event.target.checked }), 'toggle the end bubble')} /><span>End bubble</span></label>
          </div>
          <button type="button" className="danger-button" onClick={() => change(current => removeGridLine(current, gridSelected.id), 'remove the grid line')}>Delete grid line</button>
        </Card>}
        <SectionHead title="Levels" meta="datum 0.000" />
        <p className="arch-hint">Datum: project 0.000. Grade level is assumed at {settings.ngl} m unless site data provides it. Levels are shared with the architectural storeys.</p>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <thead><tr><th>Level</th><th>Elevation (m)</th><th>Type</th></tr></thead>
          <tbody>{struct.levels.map(level => <tr key={level.id}>
            <td>{level.name}</td><td>{level.elevation}</td><td>{level.kind}</td>
          </tr>)}</tbody>
        </table></div>
      </>}

      {tab === 'columns' && <>
        <SectionHead title={`Columns on ${floor.name}`} meta={`${struct.columns.length} total`} />
        <p className="arch-hint">Column sizes are suggestions from a gross-section axial estimate. The Checks tab shows the utilisation and formula.</p>
        <ul className="arch-list struct-list-scroll">
          {struct.columns.map(column => <li key={column.id}>
            <button type="button" className={selection?.kind === 'column' && selection.id === column.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'column', id: column.id })}>
              <span>{column.mark} · {Math.round(column.width * 1000)}×{Math.round(column.depth * 1000)} mm</span>
              <small>{column.gridX ?? '-'}-{column.gridZ ?? '-'} · {column.status ?? 'NOT CHECKED'} · util {column.utilisation ?? '—'}</small>
            </button>
          </li>)}
        </ul>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => change(current => addColumn(current, { x: project.building.width / 2, z: project.building.depth / 2 }), 'add a column')}>Add a column</button>
        </div>
        {columnSelected && <Card title={`Column ${columnSelected.mark}`} meta={`${columnSelected.status ?? ''}`}>
          <div className="arch-grid-2">
            <NumberField label="Width (m)" value={columnSelected.width} min={0.15} max={1} onChange={value => change(current => updateColumn(current, columnSelected.id, { width: value }), 'change the column width')} />
            <NumberField label="Depth (m)" value={columnSelected.depth} min={0.15} max={1} onChange={value => change(current => updateColumn(current, columnSelected.id, { depth: value }), 'change the column depth')} />
          </div>
          <SelectField label="Shape" value={columnSelected.shape} onChange={value => change(current => updateColumn(current, columnSelected.id, { shape: value }), 'change the column shape')} options={COLUMN_SHAPES.map(shape => ({ value: shape.id, label: shape.label }))} />
          <SelectField label="Concrete grade" value={columnSelected.materialId} onChange={value => change(current => updateColumn(current, columnSelected.id, { materialId: value }), 'change the column concrete grade')} options={CONCRETE_GRADES.map(grade => ({ value: grade.id, label: grade.label }))} />
          <SelectField label="Steel grade" value={columnSelected.steelGradeId} onChange={value => change(current => updateColumn(current, columnSelected.id, { steelGradeId: value }), 'change the column steel grade')} options={STEEL_GRADES.map(grade => ({ value: grade.id, label: grade.label }))} />
          <p className="arch-hint">Pu {columnSelected.axialUltimate ?? '—'} kN · capacity proxy {columnSelected.capacityProxy ?? '—'} kN ({columnSelected.utilisation ?? '—'}×) · tributary {columnSelected.tributaryArea} m²</p>
          <button type="button" className="danger-button" onClick={() => change(current => removeColumn(current, columnSelected.id), 'remove the column')}>Delete column</button>
        </Card>}
        {struct.columns.length === 0 && <p className="arch-empty">No columns on this floor yet.</p>}
      </>}

      {tab === 'beams' && <>
        <SectionHead title="Beams" meta={`${struct.beams.length} beams`} />
        <p className="arch-hint">Span/depth limits: simple beam L/d ≤ 16, continuous ≤ 21, cantilever ≤ 8 (modification factor 1.0).</p>
        <ul className="arch-list struct-list-scroll">
          {struct.beams.map(beam => <li key={beam.id}>
            <button type="button" className={selection?.kind === 'beam' && selection.id === beam.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'beam', id: beam.id })}>
              <span>{beam.mark} · {Math.round(beam.width * 1000)}×{Math.round(beam.depth * 1000)} · {beam.type}</span>
              <small>{beam.length} m · L/d {beam.spanDepthRatio ?? '—'}/{beam.depthLimit ?? '—'} · {beam.status ?? 'NOT CHECKED'}</small>
            </button>
          </li>)}
        </ul>
        {beamSelected && <Card title={`Beam ${beamSelected.mark}`}>
          <div className="arch-grid-2">
            <NumberField label="Width (m)" value={beamSelected.width} min={0.15} max={1} onChange={value => change(current => updateBeam(current, beamSelected.id, { width: value }), 'change the beam width')} />
            <NumberField label="Depth (m)" value={beamSelected.depth} min={0.2} max={2} onChange={value => change(current => updateBeam(current, beamSelected.id, { depth: value }), 'change the beam depth')} />
          </div>
          <SelectField label="Type" value={beamSelected.type} onChange={value => change(current => updateBeam(current, beamSelected.id, { type: value }), 'change the beam type')} options={BEAM_TYPES.map(type => ({ value: type.id, label: type.label }))} />
          <label className="arch-toggle"><input type="checkbox" checked={beamSelected.cantilever} onChange={event => change(current => updateBeam(current, beamSelected.id, { cantilever: event.target.checked }), 'toggle the cantilever')} /><span>Cantilever</span></label>
          <button type="button" className="danger-button" onClick={() => change(current => removeBeam(current, beamSelected.id), 'remove the beam')}>Delete beam</button>
        </Card>}
      </>}

      {tab === 'slabs' && <>
        <SectionHead title="Slabs" meta={`${struct.slabs.length} slabs`} />
        <SelectField label="Default slab system" value={settings.slabType} onChange={value => change(current => setStructSettings(current, { slabType: value }), 'change the slab system')} options={[
          { value: 'beam-and-slab', label: 'Beam-and-slab' },
          { value: 'flat-slab', label: 'Flat slab' },
          { value: 'one-way', label: 'One-way' },
          { value: 'two-way', label: 'Two-way' },
          { value: 'roof', label: 'Roof slab' }
        ]} />
        <ul className="arch-list">
          {struct.slabs.map(slab => <li key={slab.id}>
            <button type="button" className={selection?.kind === 'slab' && selection.id === slab.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'slab', id: slab.id })}>
              <span>{slab.mark} · {slab.type}</span>
              <small>{Math.round(slab.thickness * 1000)} mm · span {slab.governingSpan} m · {slab.status ?? 'NOT CHECKED'}</small>
            </button>
          </li>)}
        </ul>
        {slabSelected && <Card title={`Slab ${slabSelected.mark}`} meta={slabSelected.type}>
          <NumberField label="Thickness (m)" value={slabSelected.thickness} min={0.075} max={0.6} onChange={value => change(current => updateSlab(current, slabSelected.id, { thickness: value }), 'change the slab thickness')} />
          <SelectField label="Slab type" value={slabSelected.type} onChange={value => change(current => updateSlab(current, slabSelected.id, { type: value }), 'change the slab type')} options={SLAB_TYPES.map(type => ({ value: type.id, label: type.label }))} />
          <p className="arch-hint">Thumb rule for {slabSelected.type}: {SLAB_TYPES.find(type => type.id === slabSelected.type)?.rule ?? 'see the slab catalogue'}. Governing span {slabSelected.governingSpan} m.</p>
          <button type="button" className="danger-button" onClick={() => change(current => removeSlab(current, slabSelected.id), 'remove the slab')}>Delete slab</button>
        </Card>}
      </>}

      {tab === 'foundation' && <>
        <SectionHead title="Soil and footings" meta={settings.sbc ? `SBC ${settings.sbc} kPa` : 'SBC not provided'} />
        <div className="arch-grid-2">
          <NumberField label="SBC (kPa)" value={settings.sbc} min={1} max={2000} onChange={value => change(current => setStructSettings(current, { sbc: value }), 'set the soil bearing capacity')} />
          <NumberField label="Footing depth below NGL (m)" value={settings.footingDepth} min={0.4} max={6} onChange={value => change(current => setStructSettings(current, { footingDepth: value }), 'change the footing depth')} />
        </div>
        <p className={settings.sbc ? 'arch-hint' : 'arch-issue error'}>{settings.sbc ? 'Footings are sized as Area = P_service / SBC. Still preliminary.' : 'Soil bearing capacity is not provided. Footing sizes are placeholders only. Enter the SBC from a geotechnical report.'}</p>
        <ul className="arch-list struct-list-scroll">
          {struct.footings.map(footing => <li key={footing.id}>
            <button type="button" className={selection?.kind === 'footing' && selection.id === footing.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'footing', id: footing.id })}>
              <span>{footing.mark} · {Math.round(footing.length * 1000)}×{Math.round(footing.width * 1000)}×{Math.round(footing.thickness * 1000)}</span>
              <small>{footing.columnMark} · P {footing.serviceLoad} kN · q {footing.bearingPressure ?? 'not checked'} · {footing.status}</small>
            </button>
          </li>)}
        </ul>
        {footingSelected && <Card title={`Footing ${footingSelected.mark}`} meta={footingSelected.status}>
          <div className="arch-grid-2">
            <NumberField label="Length (m)" value={footingSelected.length} min={0.3} max={6} onChange={value => change(current => updateFooting(current, footingSelected.id, { length: value }), 'change the footing length')} />
            <NumberField label="Width (m)" value={footingSelected.width} min={0.3} max={6} onChange={value => change(current => updateFooting(current, footingSelected.id, { width: value }), 'change the footing width')} />
          </div>
          <NumberField label="Thickness (m)" value={footingSelected.thickness} min={0.2} max={2} onChange={value => change(current => updateFooting(current, footingSelected.id, { thickness: value }), 'change the footing thickness')} />
          <p className="arch-hint">Required area {footingSelected.requiredArea ?? 'not checked'} m² · provided {footingSelected.providedArea} m² · q {footingSelected.bearingPressure ?? 'not checked'} kPa.</p>
        </Card>}
        <SectionHead title="Retaining walls" meta={`${struct.retainingWalls.length}`} />
        <p className="arch-hint">Retaining walls are geotechnical structures. Enter the angle of friction and SBC to run the Rankine estimate.</p>
        <button type="button" className="secondary-button" onClick={() => change(current => addRetainingWall(current, { start: { x: 0, z: 0 }, end: { x: 6, z: 0 } }), 'add a retaining wall')}>Add a retaining wall</button>
        <ul className="arch-list">
          {struct.retainingWalls.map(wall => <li key={wall.id}>
            <button type="button" className={selection?.kind === 'retaining' && selection.id === wall.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'retaining', id: wall.id })}>
              <span>{wall.mark ?? wall.id} · {wall.type}</span>
              <small>H {wall.height} m · base {wall.baseLength} m · {wall.check?.status ?? 'NOT CHECKED'}</small>
            </button>
          </li>)}
        </ul>
        {retainingSelected && <Card title={`Retaining wall ${retainingSelected.mark ?? retainingSelected.id}`} meta={retainingSelected.check?.status ?? 'NOT CHECKED'}>
          <div className="arch-grid-2">
            <NumberField label="Retained height (m)" value={retainingSelected.height} min={0.5} max={8} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { height: value }), 'change the retained height')} />
            <NumberField label="Base length (m)" value={retainingSelected.baseLength} min={0.8} max={8} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { baseLength: value }), 'change the base length')} />
            <NumberField label="Stem bottom (m)" value={retainingSelected.stemBottom} min={0.1} max={1} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { stemBottom: value }), 'change the stem thickness')} />
            <NumberField label="Toe (m)" value={retainingSelected.toe} min={0} max={3} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { toe: value }), 'change the toe')} />
            <NumberField label="Surcharge (kN/m²)" value={retainingSelected.surcharge} min={0} max={100} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { surcharge: value }), 'change the surcharge')} />
            <NumberField label="Angle of friction (°)" value={retainingSelected.phi} min={0} max={45} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { phi: value }), 'set the angle of friction')} />
            <NumberField label="SBC (kPa)" value={retainingSelected.sbc} min={1} max={2000} onChange={value => change(current => updateRetainingWall(current, retainingSelected.id, { sbc: value }), 'set the retaining wall SBC')} />
          </div>
          {retainingSelected.check && <p className="arch-hint">{retainingSelected.check.message}</p>}
          <button type="button" className="danger-button" onClick={() => change(current => removeRetainingWall(current, retainingSelected.id), 'remove the retaining wall')}>Delete retaining wall</button>
        </Card>}
        <SectionHead title="Pile caps (schematic)" meta={`${struct.pileCaps.length}`} />
        <p className="arch-hint">Pile design is not performed. A cap is checked only against the pile capacity you enter.</p>
        {struct.footings.slice(0, 1).map(footing => <button key={footing.id} type="button" className="secondary-button" onClick={() => change(current => addPileCap(current, footing.columnId, {}), 'add a pile cap')}>Add a 4-pile cap under {footing.columnMark}</button>)}
        <ul className="arch-list">
          {struct.pileCaps.map(cap => <li key={cap.id} className="arch-card compact">
            <strong>{cap.mark ?? cap.id} · {cap.piles} piles × {Math.round(cap.pileDiameter * 1000)} mm</strong>
            <small>capacity {cap.pileCapacity ?? 'not provided'} kN/pile · load {cap.serviceLoad ?? '—'} kN · {cap.status ?? 'NOT CHECKED'}</small>
            <NumberField label="Pile capacity (kN)" value={cap.pileCapacity} min={1} onChange={value => change(current => updatePileCap(current, cap.id, { pileCapacity: value }), 'set the pile capacity')} />
            <button type="button" className="danger-button" onClick={() => change(current => removePileCap(current, cap.id), 'remove the pile cap')}>Delete</button>
          </li>)}
        </ul>
      </>}

      {tab === 'walls' && <>
        <SectionHead title="Shear walls" meta={`${struct.walls.length}`} />
        <p className="arch-hint">Shear walls are RCC walls that resist sideways load. Placement is along a grid or wall line; openings reduce their length.</p>
        <button type="button" className="secondary-button" onClick={() => change(current => addShearWall(current, { start: { x: 0, z: project.building.depth / 2 }, end: { x: 4, z: project.building.depth / 2 }, floorId: floor.id }), 'add a shear wall')}>Add a shear wall on {floor.name}</button>
        <ul className="arch-list">
          {struct.walls.map(wall => <li key={wall.id}>
            <button type="button" className={selection?.kind === 'shearwall' && selection.id === wall.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'shearwall', id: wall.id })}>
              <span>{wall.mark ?? wall.id} · {wall.wallType}</span>
              <small>{wall.length} m × {wall.height} m · {Math.round(wall.thickness * 1000)} mm · {wall.check?.status ?? 'NOT CHECKED'}</small>
            </button>
          </li>)}
        </ul>
        {wallSelected && <Card title={`Shear wall ${wallSelected.mark ?? wallSelected.id}`}>
          <NumberField label="Thickness (m)" value={wallSelected.thickness} min={0.1} max={0.6} onChange={value => change(current => updateShearWall(current, wallSelected.id, { thickness: value }), 'change the shear wall thickness')} />
          <button type="button" className="danger-button" onClick={() => change(current => removeShearWall(current, wallSelected.id), 'remove the shear wall')}>Delete shear wall</button>
        </Card>}
        <SectionHead title="DPC (damp proof course)" meta={`${struct.dpc.length} runs`} />
        <label className="arch-toggle"><input type="checkbox" checked={settings.dpc.enabled} onChange={event => change(current => updateDpcSettings(current, { enabled: event.target.checked }), 'toggle the DPC')} /><span>DPC enabled at plinth level</span></label>
        <div className="arch-grid-2">
          <SelectField label="Material" value={settings.dpc.material} onChange={value => change(current => updateDpcSettings(current, { material: value }), 'change the DPC material')} options={[
            { value: 'bitumen', label: 'Bitumen membrane' }, { value: 'pvc', label: 'PVC membrane' }, { value: 'rich-concrete', label: 'Rich concrete' }
          ]} />
          <NumberField label="Thickness (m)" value={settings.dpc.thickness} min={0.02} max={0.1} step={0.005} onChange={value => change(current => updateDpcSettings(current, { thickness: value }), 'change the DPC thickness')} />
        </div>
        <ul className="arch-list">
          {struct.dpc.map(run => <li key={run.id} className="arch-card compact">
            <strong>{run.name} · {run.length} m</strong>
            <small>{run.materialId} · {Math.round(run.thickness * 1000)} mm at {run.elevation} m</small>
            <button type="button" className="danger-button" onClick={() => change(current => removeDpcRun(current, run.id), 'remove the DPC run')}>Remove run</button>
          </li>)}
        </ul>
      </>}

      {tab === 'lintels' && <>
        <SectionHead title="Lintels over openings" meta={`${struct.lintels.length}`} />
        <p className="arch-hint">Every architectural door and window gets a lintel automatically. Minimum bearing is 150 mm each side. Removing one raises a blocking check.</p>
        <ul className="arch-list struct-list-scroll">
          {struct.lintels.map(lintel => <li key={lintel.id}>
            <button type="button" className={selection?.kind === 'lintel' && selection.id === lintel.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'lintel', id: lintel.id })}>
              <span>{lintel.mark} · span {lintel.clearSpan} m</span>
              <small>bearing {Math.round(lintel.bearing * 1000)} mm · depth {Math.round(lintel.depth * 1000)} mm · {lintel.status}</small>
            </button>
          </li>)}
        </ul>
        {struct.removedLintels.length > 0 && <Card title="Removed lintels" meta={`${struct.removedLintels.length}`}>
          <ul className="arch-list">
            {struct.removedLintels.map(id => <li key={id} className="arch-row">
              <span>{id}</span>
              <button type="button" className="secondary-button" onClick={() => change(current => restoreLintel(current, id), 'restore the lintel')}>Restore</button>
            </li>)}
          </ul>
        </Card>}
        {lintelSelected && <Card title={`Lintel ${lintelSelected.mark}`}>
          <NumberField label="Depth (m)" value={lintelSelected.depth} min={0.1} max={0.6} onChange={value => change(current => updateLintel(current, lintelSelected.id, { depth: value }), 'change the lintel depth')} />
          <NumberField label="Bearing each side (m)" value={lintelSelected.bearing} min={0.05} max={0.5} onChange={value => change(current => updateLintel(current, lintelSelected.id, { bearing: value }), 'change the lintel bearing')} />
          <button type="button" className="danger-button" onClick={() => change(current => removeLintel(current, lintelSelected.id), 'remove the lintel')}>Remove lintel</button>
        </Card>}
      </>}

      {tab === 'loads' && <>
        <SectionHead title="Preliminary loads" meta="tributary areas only" />
        <div className="arch-grid-2">
          <SelectField label="Live load preset" value={settings.livePreset} onChange={value => change(current => setStructSettings(current, { livePreset: value }), 'change the live load')} options={Object.values(LIVE_LOAD_PRESETS).map(preset => ({ value: preset.id, label: `${preset.label} (${preset.value} kN/m²)` }))} />
          <SelectField label="Roof live load" value={settings.roofLivePreset} onChange={value => change(current => setStructSettings(current, { roofLivePreset: value }), 'change the roof live load')} options={[{ value: 'roof-inaccessible', label: 'Roof inaccessible (0.75)' }, { value: 'roof-accessible', label: 'Roof accessible (1.5)' }]} />
          <SelectField label="Seismic zone" value={settings.seismicZone} onChange={value => change(current => setStructSettings(current, { seismicZone: value }), 'change the seismic zone')} options={SEISMIC_ZONES.map(zone => ({ value: zone.id, label: zone.label }))} />
          <NumberField label="Basic wind speed (m/s)" value={settings.windSpeed} min={1} max={80} onChange={value => change(current => setStructSettings(current, { windSpeed: value }), 'set the wind speed')} />
          <SelectField label="Structure type (R)" value={settings.structureType} onChange={value => change(current => setStructSettings(current, { structureType: value }), 'change the structure type')} options={Object.values(STRUCTURE_TYPES).map(type => ({ value: type.id, label: `${type.label} (R = ${type.R})` }))} />
          <NumberField label="Importance factor I" value={settings.importanceFactor} min={0.5} max={2} step={0.05} onChange={value => change(current => setStructSettings(current, { importanceFactor: value }), 'change the importance factor')} />
        </div>
        <SectionHead title="Dead loads (kN/m²)" meta="editable assumptions" />
        <div className="arch-grid-2">
          <NumberField label="Floor finish" value={settings.deadLoads.floorFinish} min={0} max={5} onChange={value => change(current => setStructSettings(current, { deadLoads: { floorFinish: value } }), 'change the floor finish load')} />
          <NumberField label="Ceiling / services" value={settings.deadLoads.ceilingServices} min={0} max={3} onChange={value => change(current => setStructSettings(current, { deadLoads: { ceilingServices: value } }), 'change the services load')} />
          <NumberField label="Partition allowance" value={settings.deadLoads.partitionAllowance} min={0} max={5} onChange={value => change(current => setStructSettings(current, { deadLoads: { partitionAllowance: value } }), 'change the partition allowance')} />
          <NumberField label="Concrete density (kN/m³)" value={settings.deadLoads.concreteDensity} min={18} max={28} onChange={value => change(current => setStructSettings(current, { deadLoads: { concreteDensity: value } }), 'change the concrete density')} />
        </div>
        <SectionHead title="Load combinations" meta={`${struct.loadCombos.length}`} />
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <thead><tr><th>Name</th><th>Factors</th><th></th></tr></thead>
          <tbody>{struct.loadCombos.map(combo => <tr key={combo.id}>
            <td>{combo.name}</td>
            <td>{Object.entries(combo.factors).map(([key, value]) => `${value}${key}`).join(' + ')}</td>
            <td>{combo.custom ? <button type="button" className="link-button" onClick={() => change(current => removeLoadCombination(current, combo.id), 'remove the combination')}>Remove</button> : <small>preset</small>}</td>
          </tr>)}</tbody>
        </table></div>
        <button type="button" className="secondary-button" onClick={() => change(current => addLoadCombination(current, { name: '1.0D + 1.0E', factors: { D: 1, E: 1 } }), 'add a load combination')}>Add a custom combination</button>
        <SectionHead title="Base shear" meta={struct.loadCases.find(item => item.id === 'seismic')?.available ? 'checked' : 'not checked'} />
        <ul className="struct-summary">
          {struct.loadCases.map(load => <li key={load.id}><span>{load.name}</span><b>{load.value} {load.unit}{load.available === false ? ' · not checked' : ''}</b></li>)}
        </ul>
        <SectionHead title="Column load take-down" meta="tributary areas only" />
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <thead><tr><th>Mark</th><th>Area m²</th><th>D kN</th><th>L kN</th><th>E kN</th><th>Pu kN</th><th>Util</th></tr></thead>
          <tbody>{struct.columns.map(column => <tr key={column.id}>
            <td>{column.mark}</td>
            <td>{column.tributaryArea}</td>
            <td>{column.deadLoad}</td>
            <td>{round3((column.liveLoad ?? 0) + (column.roofAdjust ?? 0))}</td>
            <td>{column.seismicForce ?? 'n/c'}</td>
            <td>{column.axialUltimate}</td>
            <td>{column.utilisation ?? 'n/c'}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="arch-hint">This is a simplified tributary-area take-down, not finite-element analysis. Label every number as preliminary when you share it.</p>
      </>}

      {tab === 'checks' && <>
        <SectionHead title="Advisories" meta={`${struct.advisories.length}`} />
        {struct.advisories.length === 0
          ? <p className="arch-empty">No blocking advisories. Checks are still preliminary.</p>
          : <ul className="arch-issues">
            {struct.advisories.map(advisory => <li key={advisory.id} className={`arch-issue ${advisory.severity === 'error' ? 'error' : ''}`}>
              <strong>{advisory.severity === 'error' ? 'Blocking' : advisory.severity === 'warning' ? 'Check' : 'Note'} · {advisory.title}</strong>
              <span>{advisory.message}</span>
            </li>)}
          </ul>}
        <SectionHead title="Check summary" meta={`${struct.checks.length} checks`} />
        <p className="arch-hint">{checkSummary.pass} pass · {checkSummary.warn} warn · {checkSummary.fail} fail · {checkSummary.notChecked} not checked. Every size must be reviewed by a structural engineer.</p>
        <ul className="arch-issues">
          {[...checkGroups.entries()].map(([code, items]) => {
            const counts = { pass: 0, warn: 0, fail: 0, na: 0 }
            for (const item of items) {
              if (item.status === 'PASS') counts.pass += 1
              else if (item.status === 'WARN') counts.warn += 1
              else if (item.status === 'FAIL') counts.fail += 1
              else counts.na += 1
            }
            const worst = items.find(item => item.status === 'FAIL') ?? items.find(item => item.status === 'WARN') ?? items[0]
            return <li key={code} className={`arch-issue ${counts.fail > 0 ? 'error' : ''}`}>
              <strong>{code} · {counts.pass} pass · {counts.warn} warn · {counts.fail} fail · {counts.na} not checked</strong>
              <span>{worst?.message}</span>
              {worst?.formula && <small>{worst.formula}</small>}
              {worst?.fix && <small>{worst.fix}</small>}
            </li>
          })}
        </ul>
      </>}

      {tab === 'schedules' && <>
        <SectionHead title="Schedules and BBS" meta="preliminary" />
        <p className="arch-hint">Schedules are generated from the same structural model as the plan and 3D. The BBS uses schematic starter bars only.</p>
        <div className="arch-button-row">
          {['columns', 'beams', 'slabs', 'footings', 'lintels'].map(kind => <button key={kind} type="button" className="secondary-button" onClick={() => download(`${base}-${kind}.csv`, structScheduleCsv(project, kind), 'text/csv')}>{kind} CSV</button>)}
          <button type="button" className="secondary-button" onClick={() => download(`${base}-bbs.csv`, bbsCsv(project), 'text/csv')}>BBS CSV</button>
        </div>
        <ul className="struct-summary">
          <li><span>Concrete</span><b>{summary?.quantities.concrete} m³</b></li>
          <li><span>Reinforcement</span><b>{summary?.quantities.steel} kg (schematic)</b></li>
          <li><span>Formwork</span><b>{summary?.quantities.formwork} m²</b></li>
          <li><span>Rebar sets</span><b>{struct.rebarSets.length}</b></li>
        </ul>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Column schedule</caption>
          <thead><tr><th>Mark</th><th>Size</th><th>Grid</th><th>Status</th></tr></thead>
          <tbody>{struct.columns.slice(0, 8).map(column => <tr key={column.id}>
            <td>{column.mark}</td><td>{Math.round(column.width * 1000)}×{Math.round(column.depth * 1000)}</td><td>{column.gridX ?? '-'}-{column.gridZ ?? '-'}</td><td>{column.status}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Footing schedule</caption>
          <thead><tr><th>Mark</th><th>Size</th><th>Thk</th><th>Depth</th><th>SBC</th><th>q</th><th>Status</th></tr></thead>
          <tbody>{struct.footings.slice(0, 8).map(footing => <tr key={footing.id}>
            <td>{footing.mark}</td><td>{Math.round(footing.length * 1000)}×{Math.round(footing.width * 1000)}</td>
            <td>{Math.round(footing.thickness * 1000)}</td><td>{footing.depthBelowNgl}</td>
            <td>{footing.sbc ?? 'n/p'}</td><td>{footing.bearingPressure ?? 'n/c'}</td><td>{footing.status}</td>
          </tr>)}</tbody>
        </table></div>
      </>}

      {tab === 'export' && <>
        <SectionHead title="Structural export hooks" meta="schematic model" />
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => download(`${base}-structure.dxf`, structToDxf(project), 'application/dxf')}>Structural DXF</button>
          <button type="button" className="secondary-button" onClick={() => download(`${base}-structure.ifc`, structToIfcHook(project), 'application/x-step')}>IFC hook</button>
          <button type="button" className="secondary-button" onClick={() => download(`${base}-structure.gltf.json`, JSON.stringify(structToGltfScene(project), null, 2), 'application/json')}>glTF scene hook</button>
        </div>
        <ul className="arch-list">
          <li className="arch-card compact"><strong>DXF</strong><small>R12 ASCII drawing on S-GRID, S-COL, S-BEAM, S-SLAB, S-FOOT, S-REBAR, S-DIMS, S-ANNO. Real drawing, preliminary content.</small></li>
          <li className="arch-card compact"><strong>IFC</strong><small>IFC4 STEP hook with IfcGrid, IfcColumn, IfcBeam, IfcSlab, IfcWall, IfcFooting, IfcPile, IfcCovering, IfcReinforcingBar and IfcReinforcingMesh. Not a certified IFC file.</small></li>
          <li className="arch-card compact"><strong>glTF</strong><small>Scene graph and material table ready for Blender/glTF export. Estimated {struct.columns.length * 12 + struct.beams.length * 12} triangles before merge.</small></li>
        </ul>
        <p className="arch-hint">Every export carries the preliminary disclaimer. Nothing here is a construction document.</p>
      </>}
    </div>
  </section>
}
