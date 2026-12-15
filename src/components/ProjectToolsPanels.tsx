import { useMemo, useState, type ReactNode } from 'react'
import type { DesignProject } from '../types'
import {
  CAMERA_PRESETS, DRAWING_STATUSES, EXPERIENCE_MODES, ISSUE_ASSIGNEES, ISSUE_STATUSES,
  JURISDICTION_PRESETS, QA_CATEGORIES, REVIEW_STATES, ROLES, SCALE_PRESETS, SHEET_SIZES,
  SHORTCUTS, addComment, addIssueComment, addRevision, addSection, addSheetAnnotation,
  archToDxf, archToGltfScene, archToIfcHook, archiveProject, areaStatement, assignIssue,
  auditCsv, completeOnboarding, createRevision, diffRevisions, dismissCoachMark,
  exportBackup, importBackup, importReference, markGlossarySeen, mepToDxf, qaIssuesCsv, recordExport,
  removeCamera, removeImport, removeSection, removeSheet, removeSheetAnnotation,
  replyToComment, resetCoachMarks, resolveComment, restoreRevision, restoreSheet,
  saveQaSnapshot, setCollabRole, setCollabSettings, setCoordinateSystem,
  setIssueStatus, setNamingField, setQaCategory, setQaPreset, setRenderSettings,
  setReviewState, setSectionLine, setShortcutsEnabled, setTitleBlock, setUnitPrefs,
  setUxMode, sheetSvg, structToDxf, toObj, toggleQaRule, updateSheet, validateForExport
} from '../design-model.mjs'

export type ToolPanelMode = 'arch' | 'struct' | 'mep' | 'qa' | 'docs' | 'interop' | 'render' | 'collab' | 'ux'

type Props = {
  project: DesignProject
  selection: { kind: string; id: string } | null
  onSelect: (selection: { kind: 'mep'; id: string } | null) => void
  onCommit: (action: (project: DesignProject) => DesignProject, label: string) => void
  onApply: (next: DesignProject, label: string) => void
  onDownload: (filename: string, content: string, mime: string) => void
  onError: (message: string) => void
  onPrint: () => void
  onCapture: () => void
  captureImage: string | null
  onRequestCameraPreset: (presetId: string) => void
  onSaveCamera: () => void
  lastCamera: { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } } | null
}

function fileBase(project: DesignProject) {
  return project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project'
}

function SectionHead({ title, meta }: { title: string; meta?: string }) {
  return <div className="arch-section-head"><strong>{title}</strong>{meta ? <span>{meta}</span> : null}</div>
}

function NumberField({ label, value, onChange, step = 0.01, min, max }: { label: string; value: number | null | undefined; onChange: (value: number) => void; step?: number; min?: number; max?: number }) {
  return <label className="arch-field"><span>{label}</span>
    <input type="number" value={value == null ? '' : value} step={step} min={min} max={max}
      onChange={event => { if (event.target.value === '') return; const next = Number(event.target.value); if (Number.isFinite(next)) onChange(next) }} />
  </label>
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (value: string) => void; options: Array<{ value: string; label: string }> }) {
  return <label className="arch-field"><span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  </label>
}

function TextField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="arch-field"><span>{label}</span><input value={value ?? ''} onChange={event => onChange(event.target.value)} /></label>
}

function Card({ title, meta, children }: { title: string; meta?: string; children: ReactNode }) {
  return <div className="arch-card"><SectionHead title={title} meta={meta} />{children}</div>
}

const statusClass = (status: string) => status === 'PASS' || status === 'OK' ? 'ok' : status === 'FAIL' ? 'fail' : status === 'WARN' ? 'warn' : status === 'SCHEMATIC' ? 'schematic' : 'na'

// ---------------------------------------------------------------------------
// 2.6 Quality
// ---------------------------------------------------------------------------

export function QaPanel({ project, onSelect, onCommit, onDownload }: Props) {
  const qa = project.qa
  const [filter, setFilter] = useState('open')
  const [selectedRule, setSelectedRule] = useState<string | null>(null)
  const [commentText, setCommentText] = useState('')
  const issues = qa.issues.filter(issue => filter === 'all' ? true : filter === 'open' ? issue.status === 'open' : issue.status === filter)
  const rulesByCategory = QA_CATEGORIES.map(category => ({ category, rules: qa.ruleList.filter(rule => rule.category === category) }))
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  const ruleDetail = selectedRule ? qa.results.filter(result => result.ruleId === selectedRule) : []
  return <section className="architecture-panel" aria-label="Quality and compliance checks">
    <p className="struct-banner" role="note">{qa.disclaimer}</p>
    <div className="qa-score">
      <strong>{qa.summary.score}%</strong>
      <div>
        <span>Quality score</span>
        <small>{qa.summary.pass} pass · {qa.summary.fail} fail · {qa.summary.warn} warn · {qa.summary.notChecked} not checked · {qa.summary.openIssues} open issues</small>
      </div>
    </div>
    <div className="arch-grid-2">
      <SelectField label="Rule preset" value={qa.settings.presetId} onChange={value => change(current => setQaPreset(current, value), 'change the rule preset')} options={JURISDICTION_PRESETS.map(preset => ({ value: preset.id, label: preset.label }))} />
      <SelectField label="Issue filter" value={filter} onChange={setFilter} options={[{ value: 'open', label: 'Open' }, { value: 'all', label: 'All' }, ...ISSUE_STATUSES.filter(status => status !== 'open').map(status => ({ value: status, label: status }))]} />
    </div>
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={() => change(current => saveQaSnapshot(current), 'save a quality snapshot')}>Save snapshot</button>
      <button type="button" className="secondary-button" onClick={() => onDownload(`${fileBase(project)}-issues.csv`, qaIssuesCsv(project), 'text/csv')}>Issues CSV</button>
    </div>
    <SectionHead title="Issue register" meta={`${issues.length} shown`} />
    <ul className="arch-list struct-list-scroll">
      {issues.map(issue => <li key={issue.id} className={`qa-issue ${issue.severity}`}>
        <button type="button" className="arch-row" onClick={() => onSelect(issue.elementIds[0] ? { kind: 'mep', id: issue.elementIds[0] } : null)}>
          <span>{issue.ruleId} · {issue.title}</span>
          <small>{issue.message}</small>
        </button>
        <div className="arch-inline-actions">
          <select aria-label={`Status for ${issue.ruleId}`} value={issue.status} onChange={event => change(current => setIssueStatus(current, issue.fingerprint, event.target.value), 'change the issue status')}>
            {ISSUE_STATUSES.map(status => <option key={status} value={status}>{status}</option>)}
          </select>
          <select aria-label={`Assignee for ${issue.ruleId}`} value={issue.assignee} onChange={event => change(current => assignIssue(current, issue.fingerprint, event.target.value), 'assign the issue')}>
            {ISSUE_ASSIGNEES.map(assignee => <option key={assignee} value={assignee}>{assignee}</option>)}
          </select>
        </div>
        {issue.comments.length > 0 && <small>{issue.comments.map(comment => comment.text).join(' · ')}</small>}
      </li>)}
    </ul>
    {issues.length > 0 && <Card title="Add a comment" meta="to the first issue">
      <div className="arch-inline-actions">
        <input value={commentText} onChange={event => setCommentText(event.target.value)} placeholder="What did you check?" aria-label="Issue comment" />
        <button type="button" className="secondary-button" onClick={() => { change(current => addIssueComment(current, issues[0].fingerprint, commentText), 'comment on the issue'); setCommentText('') }}>Add</button>
      </div>
    </Card>}
    <SectionHead title="Rules" meta={`${qa.ruleList.filter(rule => rule.enabled).length} enabled`} />
    {rulesByCategory.map(group => <details key={group.category} className="qa-rule-group">
      <summary>{group.category} · {group.rules.length} rules</summary>
      {group.rules.map(rule => <div key={rule.id} className="qa-rule">
        <label className="arch-toggle">
          <input type="checkbox" checked={rule.enabled} onChange={event => change(current => toggleQaRule(current, rule.id, event.target.checked), `${event.target.checked ? 'enable' : 'disable'} ${rule.id}`)} />
          <span>{rule.name}</span>
        </label>
        <small>{rule.description} · source: {rule.source}</small>
        <button type="button" className="link-button" onClick={() => setSelectedRule(selectedRule === rule.id ? null : rule.id)}>{selectedRule === rule.id ? 'Hide results' : 'Show results'}</button>
        {selectedRule === rule.id && <ul className="qa-results">{ruleDetail.slice(0, 8).map(result => <li key={result.id}><span className={`mep-status ${statusClass(result.status)}`}>{result.status}</span> {result.message}</li>)}</ul>}
      </div>)}
    </details>)}
    <SectionHead title="Categories" meta="turn off to skip" />
    <div className="arch-toggle-list">
      {QA_CATEGORIES.map(category => <label key={category} className="arch-toggle">
        <input type="checkbox" checked={qa.settings.enabledCategories[category] !== false} onChange={event => change(current => setQaCategory(current, category, event.target.checked), `${event.target.checked ? 'enable' : 'disable'} ${category} checks`)} />
        <span>{category}</span>
      </label>)}
    </div>
    <SectionHead title="Snapshots" meta={`${qa.snapshots.length}`} />
    <ul className="struct-summary">
      {qa.snapshots.slice(-5).map(snapshot => <li key={snapshot.id}><span>{snapshot.at.slice(0, 16).replace('T', ' ')}</span><b>{snapshot.score}% · {snapshot.fail} fail</b></li>)}
    </ul>
  </section>
}

// ---------------------------------------------------------------------------
// 2.7 Documentation
// ---------------------------------------------------------------------------

export function DocsPanel({ project, onCommit, onDownload, onPrint, onError }: Props) {
  const docs = project.docs
  const [selectedSheetId, setSelectedSheetId] = useState<string>(docs.sheets[0]?.id ?? '')
  const [revisionCode, setRevisionCode] = useState('P2')
  const [revisionNote, setRevisionNote] = useState('')
  const [annotationText, setAnnotationText] = useState('')
  const sheet = docs.sheets.find(item => item.id === selectedSheetId) ?? docs.sheets[0]
  const svg = useMemo(() => sheet ? sheetSvg(project, sheet) : '', [project, sheet])
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  return <section className="architecture-panel" aria-label="Documentation">
    <p className="struct-banner" role="note">{docs.disclaimer} Automated drawing set only: verify everything before construction.</p>
    <div className="arch-grid-2">
      <TextField label="Project name" value={docs.titleBlock.projectName} onChange={value => change(current => setTitleBlock(current, { projectName: value }), 'edit the title block')} />
      <TextField label="Project number" value={docs.titleBlock.projectNumber} onChange={value => change(current => setTitleBlock(current, { projectNumber: value }), 'edit the title block')} />
      <TextField label="Drawing number" value={docs.titleBlock.drawingNumber} onChange={value => change(current => setTitleBlock(current, { drawingNumber: value }), 'edit the title block')} />
      <TextField label="Scale" value={docs.titleBlock.scale} onChange={value => change(current => setTitleBlock(current, { scale: value }), 'edit the title block')} />
      <TextField label="Drawn by" value={docs.titleBlock.drawnBy} onChange={value => change(current => setTitleBlock(current, { drawnBy: value }), 'edit the title block')} />
      <TextField label="Checked by" value={docs.titleBlock.checkedBy} onChange={value => change(current => setTitleBlock(current, { checkedBy: value }), 'edit the title block')} />
    </div>
    <SelectField label="Drawing status" value={docs.titleBlock.status} onChange={value => change(current => setTitleBlock(current, { status: value }), 'change the drawing status')} options={DRAWING_STATUSES.map(status => ({ value: status, label: status }))} />
    <SectionHead title="Sheet set" meta={`${docs.sheets.length} sheets`} />
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={onPrint}>Print / PDF preview</button>
      <button type="button" className="secondary-button" onClick={() => onDownload(`${fileBase(project)}-sheet-index.csv`, ['Number,Title,Type,Scale,Status', ...docs.sheets.map(item => [item.number, `"${item.title}"`, item.type, item.scale, item.status].join(','))].join('\n'), 'text/csv')}>Sheet index CSV</button>
    </div>
    <ul className="arch-list struct-list-scroll">
      {docs.sheets.map(item => <li key={item.id}>
        <button type="button" className={sheet?.id === item.id ? 'arch-row selected' : 'arch-row'} onClick={() => setSelectedSheetId(item.id)}>
          <span>{item.number} · {item.title}</span>
          <small>{item.size} {item.orientation} · {item.scale} · rev {item.revision} · {item.status}</small>
        </button>
      </li>)}
    </ul>
    {sheet && <Card title={`Sheet ${sheet.number}`} meta={sheet.type}>
      <div className="arch-grid-2">
        <SelectField label="Sheet size" value={sheet.size} onChange={value => change(current => updateSheet(current, sheet.id, { size: value }), 'change the sheet size')} options={SHEET_SIZES.map(size => ({ value: size.id, label: size.id }))} />
        <SelectField label="Scale" value={sheet.scale === '-' ? '-' : sheet.scale} onChange={value => change(current => updateSheet(current, sheet.id, { scale: value }), 'change the sheet scale')} options={[{ value: '-', label: 'As needed' }, ...SCALE_PRESETS.map(scale => ({ value: `1:${scale}`, label: `1:${scale}` }))]} />
      </div>
      <SelectField label="Sheet status" value={sheet.status} onChange={value => change(current => updateSheet(current, sheet.id, { status: value }), 'change the sheet status')} options={DRAWING_STATUSES.map(status => ({ value: status, label: status }))} />
      <div className="arch-button-row">
        <button type="button" className="danger-button" onClick={() => change(current => removeSheet(current, sheet.id), 'remove the sheet')}>Remove sheet</button>
      </div>
      <div className="doc-preview" dangerouslySetInnerHTML={{ __html: svg }} />
    </Card>}
    {docs.removedSheets.length > 0 && <Card title="Removed sheets" meta={`${docs.removedSheets.length}`}>
      {docs.removedSheets.map(id => <div key={id} className="arch-button-row"><span className="arch-hint">{id}</span><button type="button" className="secondary-button" onClick={() => change(current => restoreSheet(current, id), 'restore the sheet')}>Restore</button></div>)}
    </Card>}
    <SectionHead title="Section line" meta="A-A" />
    <div className="arch-grid-2">
      <NumberField label="Start x (m)" value={docs.sectionLine.x1} onChange={value => change(current => setSectionLine(current, { ...docs.sectionLine, x1: value }), 'move the section line')} />
      <NumberField label="Start z (m)" value={docs.sectionLine.z1} onChange={value => change(current => setSectionLine(current, { ...docs.sectionLine, z1: value, z2: value }), 'move the section line')} />
    </div>
    <SectionHead title="Annotations" meta={`${docs.annotations.length}`} />
    <div className="arch-inline-actions">
      <input value={annotationText} onChange={event => setAnnotationText(event.target.value)} placeholder="Note text on the selected sheet" aria-label="Sheet note" />
      <button type="button" className="secondary-button" onClick={() => { change(current => addSheetAnnotation(current, sheet?.id ?? '', { text: annotationText }), 'add a sheet note'); setAnnotationText('') }}>Add</button>
    </div>
    <ul className="arch-list">
      {docs.annotations.map(annotation => <li key={annotation.id} className="arch-card compact">
        <strong>{annotation.text}</strong><small>{docs.sheets.find(item => item.id === annotation.sheetId)?.number ?? annotation.sheetId}</small>
        <button type="button" className="danger-button" onClick={() => change(current => removeSheetAnnotation(current, annotation.id), 'remove the sheet note')}>Delete</button>
      </li>)}
    </ul>
    <SectionHead title="Revisions" meta={`${docs.revisions.length}`} />
    <ul className="arch-list">
      {docs.revisions.map(revision => <li key={revision.id} className="arch-card compact">
        <strong>{revision.code} · {revision.date}</strong>
        <small>{revision.description} · {revision.by} · {revision.status}</small>
      </li>)}
    </ul>
    <Card title="Add a revision">
      <div className="arch-grid-2">
        <TextField label="Code" value={revisionCode} onChange={setRevisionCode} />
        <TextField label="Description" value={revisionNote} onChange={setRevisionNote} />
      </div>
      <button type="button" className="secondary-button" onClick={() => { try { change(current => addRevision(current, { code: revisionCode, description: revisionNote }), 'add a revision'); setRevisionNote('') } catch (error) { onError(error instanceof Error ? error.message : 'Could not add the revision.') } }}>Add revision</button>
    </Card>
    <SectionHead title="Area statement" meta={`${areaStatement(project).totalNet} m² net`} />
    <ul className="struct-summary">
      {areaStatement(project).rows.map(row => <li key={row.floorId}><span>{row.floor}</span><b>{row.net} m² net · {row.gross} m² gross</b></li>)}
    </ul>
    <p className="arch-hint">{Object.entries(areaStatement(project).definitions).map(([key, value]) => `${key}: ${value}`).join(' ')}</p>
    <div className="doc-print-area" aria-hidden="true">
      {docs.sheets.map(item => <div key={item.id} className="doc-print-sheet" dangerouslySetInnerHTML={{ __html: sheetSvg(project, item) }} />)}
    </div>
  </section>
}

// ---------------------------------------------------------------------------
// 2.8 Interoperability
// ---------------------------------------------------------------------------

export function InteropPanel({ project, onCommit, onDownload, onError }: Props) {
  const interop = project.interop
  const [dxfName, setDxfName] = useState('reference.dxf')
  const [lat, setLat] = useState(interop.settings.latitude ?? '')
  const [lon, setLon] = useState(interop.settings.longitude ?? '')
  const [north, setNorth] = useState(interop.settings.trueNorth)
  const validation = validateForExport(project)
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  const exportAndRecord = (format: string, filename: string, content: string, mime: string, elements: number) => {
    onDownload(filename, content, mime)
    change(current => recordExport(current, { format, elementCount: elements, mappedPercent: 100, warnings: [], filename }), `record the ${format} export`)
  }
  return <section className="architecture-panel" aria-label="Interoperability and standards">
    <p className="struct-banner" role="note">Exchange-ready exports and hooks. No Revit or AutoCAD parity is claimed - see the compatibility matrix.</p>
    <SectionHead title="File naming" meta="ISO 19650-friendly" />
    <p className="arch-hint">{interop.naming.example}</p>
    <div className="arch-grid-2">
      {interop.naming.fields.map(field => <TextField key={field.key} label={field.label} value={field.value} onChange={value => change(current => setNamingField(current, field.key, value), 'edit the naming field')} />)}
    </div>
    <SectionHead title="Coordinate system" meta="project origin 0,0,0" />
    <div className="arch-grid-2">
      <NumberField label="True north (°)" value={north} step={1} onChange={setNorth} />
      <NumberField label="Latitude" value={lat === '' ? null : Number(lat)} step={0.01} onChange={value => setLat(value)} />
      <NumberField label="Longitude" value={lon === '' ? null : Number(lon)} step={0.01} onChange={value => setLon(value)} />
    </div>
    <button type="button" className="secondary-button" onClick={() => change(current => setCoordinateSystem(current, { trueNorth: north, latitude: lat === '' ? null : Number(lat), longitude: lon === '' ? null : Number(lon) }), 'set the coordinate system')}>Apply coordinates</button>
    <p className="arch-hint">{interop.coordinateSystem.note}</p>
    <SectionHead title="Export" meta="records are saved in the project" />
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('DXF', `${fileBase(project)}-architecture.dxf`, archToDxf(project), 'application/dxf', project.arch.walls.length)}>Arch DXF</button>
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('DXF', `${fileBase(project)}-structure.dxf`, structToDxf(project), 'application/dxf', project.struct.columns.length)}>Struct DXF</button>
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('DXF', `${fileBase(project)}-mep.dxf`, mepToDxf(project), 'application/dxf', project.mep.electrical.devices.length)}>MEP DXF</button>
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('IFC', `${fileBase(project)}.ifc`, archToIfcHook(project), 'application/x-step', project.arch.walls.length + project.arch.rooms.length)}>IFC hook</button>
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('glTF', `${fileBase(project)}.gltf.json`, JSON.stringify(archToGltfScene(project), null, 2), 'application/json', project.arch.walls.length)}>glTF hook</button>
      <button type="button" className="secondary-button" onClick={() => exportAndRecord('OBJ', `${fileBase(project)}.obj`, toObj(project), 'text/plain', project.struct.columns.length + project.struct.beams.length)}>OBJ</button>
    </div>
    <ul className="struct-summary">
      {interop.exports.slice(-5).reverse().map(record => <li key={record.id}><span>{record.format} · {record.date.slice(0, 16).replace('T', ' ')}</span><b>{record.elements} elements</b></li>)}
    </ul>
    <SectionHead title="Import as reference" meta="non-destructive" />
    <div className="arch-grid-2">
      <TextField label="Name" value={dxfName} onChange={setDxfName} />
      <label className="arch-field"><span>DXF file</span>
        <input type="file" accept=".dxf,text/plain" onChange={async event => {
          const file = event.target.files?.[0]
          if (!file) return
          try {
            const text = await file.text()
            onCommit(current => importReference(current, { kind: 'dxf', name: file.name, text }), 'import a DXF reference')
          } catch (error) { onError(error instanceof Error ? error.message : 'The DXF file could not be read.') }
        }} />
      </label>
    </div>
    <p className="arch-hint">Imported geometry is reference-only and drawn on the plan while this panel is open. It is never converted to native elements silently.</p>
    <ul className="arch-list">
      {interop.imports.map(record => <li key={record.id} className="arch-card compact">
        <strong>{record.name} · {record.kind.toUpperCase()}</strong>
        <small>{record.date.slice(0, 16).replace('T', ' ')} · scale {record.scale} · {record.count ?? 0} entities{record.truncated ? ' (truncated)' : ''} · reference only</small>
        <button type="button" className="danger-button" onClick={() => change(current => removeImport(current, record.id), 'remove the import')}>Remove</button>
      </li>)}
    </ul>
    <SectionHead title="Validation" meta={`${validation.length} notes`} />
    <ul className="arch-issues">
      {validation.map((item, index) => <li key={index} className={`arch-issue ${item.severity === 'error' ? 'error' : ''}`}><strong>{item.code}</strong><span>{item.message}</span></li>)}
    </ul>
    <SectionHead title="Compatibility matrix" meta="honest, per format" />
    <div className="table-scroll"><table className="schedule-table arch-schedule">
      <thead><tr><th>Format</th><th>Direction</th><th>Status</th><th>Notes</th></tr></thead>
      <tbody>{interop.compatibility.map(item => <tr key={`${item.format}-${item.direction}`}>
        <td>{item.format}</td><td>{item.direction}</td><td><span className={`mep-status ${item.status === 'native' ? 'ok' : item.status === 'hook' || item.status === 'reference' ? 'schematic' : 'na'}`}>{item.status}</span></td>
        <td>{item.note}</td>
      </tr>)}</tbody>
    </table></div>
    <SectionHead title="Classification mapping" meta={`${interop.mappings.length} types`} />
    <div className="table-scroll"><table className="schedule-table arch-schedule">
      <thead><tr><th>Element</th><th>IFC class</th><th>Count</th></tr></thead>
      <tbody>{interop.mappings.slice(0, 20).map(mapping => <tr key={mapping.id}><td>{mapping.elementType}</td><td>{mapping.ifcClass}</td><td>{mapping.count}</td></tr>)}</tbody>
    </table></div>
    <SectionHead title="Layers" meta={`${interop.layers.length} layers`} />
    <p className="arch-hint">{interop.layers.slice(0, 18).map(layer => layer.id).join(', ')} ...</p>
  </section>
}

// ---------------------------------------------------------------------------
// 2.9 3D and rendering
// ---------------------------------------------------------------------------

export function RenderPanel({ project, onCommit, onDownload, onCapture, captureImage, onRequestCameraPreset, onSaveCamera, lastCamera }: Props) {
  const render = project.render
  const settings = render.settings
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  return <section className="architecture-panel" aria-label="3D and rendering">
    <p className="struct-banner" role="note">{render.disclaimer}</p>
    <SectionGrid project={project} />
    <SectionHead title="Render settings" meta={settings.preset} />
    <SelectField label="Preset" value={settings.preset} onChange={value => change(current => setRenderSettings(current, { preset: value }), 'change the render preset')} options={render.presets.map(preset => ({ value: preset.id, label: preset.label }))} />
    <div className="arch-grid-2">
      <SelectField label="Environment" value={settings.environmentId} onChange={value => change(current => setRenderSettings(current, { environmentId: value }), 'change the environment')} options={render.environments.map(environment => ({ value: environment.id, label: environment.label }))} />
      <SelectField label="Resolution" value={settings.resolution} onChange={value => change(current => setRenderSettings(current, { resolution: value }), 'change the resolution')} options={[{ value: '1080p', label: '1080p' }, { value: '4k', label: '4K' }, { value: 'square', label: 'Square' }, { value: 'mobile', label: 'Mobile' }]} />
      <NumberField label="Exposure" value={settings.exposure} min={0.2} max={4} step={0.05} onChange={value => change(current => setRenderSettings(current, { exposure: value }), 'change the exposure')} />
      <SelectField label="Tone mapping" value={settings.toneMapping} onChange={value => change(current => setRenderSettings(current, { toneMapping: value }), 'change the tone mapping')} options={['ACES', 'Neutral', 'Linear'].map(value => ({ value, label: value }))} />
    </div>
    <div className="arch-toggle-list">
      <label className="arch-toggle"><input type="checkbox" checked={settings.shadows} onChange={event => change(current => setRenderSettings(current, { shadows: event.target.checked }), 'toggle shadows')} /><span>Shadows</span></label>
      <label className="arch-toggle"><input type="checkbox" checked={settings.showEntourage} onChange={event => change(current => setRenderSettings(current, { showEntourage: event.target.checked }), 'toggle entourage')} /><span>Entourage</span></label>
      <label className="arch-toggle"><input type="checkbox" checked={settings.showLights} onChange={event => change(current => setRenderSettings(current, { showLights: event.target.checked }), 'toggle lights')} /><span>Artificial lights</span></label>
      <label className="arch-toggle"><input type="checkbox" checked={settings.showMeasurements} onChange={event => change(current => setRenderSettings(current, { showMeasurements: event.target.checked }), 'toggle measurements')} /><span>Measurements</span></label>
    </div>
    <SectionHead title="Sun and sky" meta={`alt ${render.sun.altitude ?? '-'}° · az ${render.sun.azimuth ?? '-'}°`} />
    <div className="arch-grid-2">
      <label className="arch-field"><span>Date</span><input type="date" value={settings.sun.date} onChange={event => change(current => setRenderSettings(current, { sun: { date: event.target.value } }), 'change the sun date')} /></label>
      <label className="arch-field"><span>Time</span><input type="time" value={settings.sun.time} onChange={event => change(current => setRenderSettings(current, { sun: { time: event.target.value } }), 'change the sun time')} /></label>
      <NumberField label="Latitude" value={settings.sun.latitude} min={-90} max={90} step={0.05} onChange={value => change(current => setRenderSettings(current, { sun: { latitude: value } }), 'change the latitude')} />
      <NumberField label="Longitude" value={settings.sun.longitude} min={-180} max={180} step={0.05} onChange={value => change(current => setRenderSettings(current, { sun: { longitude: value } }), 'change the longitude')} />
    </div>
    <p className="arch-hint">{render.sun.formula ? `${render.sun.formula} ${render.sun.note ?? ''}` : 'Sun position is approximate and for visualisation only.'}</p>
    <SectionHead title="Camera presets" meta="3D view" />
    <div className="arch-button-row">
      {CAMERA_PRESETS.map(preset => <button key={preset.id} type="button" className="secondary-button" onClick={() => onRequestCameraPreset(preset.id)}>{preset.label}</button>)}
    </div>
    <SectionHead title="Saved views" meta={`${render.cameras.length}`} />
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={onSaveCamera} disabled={!lastCamera}>Save the current view</button>
      <button type="button" className="secondary-button" onClick={onCapture}>Capture a 3D image</button>
    </div>
    {captureImage && <div className="render-capture">
      <img src={captureImage} alt="Captured 3D view" />
      <button type="button" className="secondary-button" onClick={() => onDownload(`${fileBase(project)}-view.png`, captureImage, 'image/png')}>Download PNG</button>
    </div>}
    <ul className="arch-list">
      {render.cameras.map(camera => <li key={camera.id} className="arch-card compact">
        <strong>{camera.name}</strong>
        <small>({camera.position.x}, {camera.position.y}, {camera.position.z})</small>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => onRequestCameraPreset(`saved:${camera.id}`)}>Apply</button>
          <button type="button" className="danger-button" onClick={() => change(current => removeCamera(current, camera.id), 'remove the saved view')}>Delete</button>
        </div>
      </li>)}
    </ul>
    <SectionHead title="Sections" meta={`${render.sections.length}`} />
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={() => change(current => addSection(current, { axis: 'x', position: project.building.width / 2 }), 'add an X section')}>Add X section</button>
      <button type="button" className="secondary-button" onClick={() => change(current => addSection(current, { axis: 'z', position: project.building.depth / 2 }), 'add a Z section')}>Add Z section</button>
    </div>
    <ul className="arch-list">
      {render.sections.map(section => <li key={section.id} className="arch-card compact">
        <strong>{section.axis.toUpperCase()} = {section.position} m</strong>
        <button type="button" className="danger-button" onClick={() => change(current => removeSection(current, section.id), 'remove the section')}>Remove</button>
      </li>)}
    </ul>
    <SectionHead title="Measurements" meta={`${render.measurements.length}`} />
    <ul className="struct-summary">
      {render.measurements.map(item => <li key={item.id}><span>{item.kind}</span><b>{item.value ?? '-'} {item.unit}</b></li>)}
    </ul>
    <p className="arch-hint">Measurements are saved as annotations. Pick points in the 3D view with an engineer's scale and record them here.</p>
    <SectionHead title="Material table" meta={`${render.materials.length}`} />
    <div className="table-scroll"><table className="schedule-table arch-schedule">
      <thead><tr><th>Material</th><th>Category</th><th>Colour</th><th>Rough</th><th>Opacity</th></tr></thead>
      <tbody>{render.materials.map(material => <tr key={material.id}><td>{material.name}</td><td>{material.category}</td><td>{material.baseColor}</td><td>{material.roughness}</td><td>{material.opacity}</td></tr>)}</tbody>
    </table></div>
  </section>
}

function SectionGrid({ project }: { project: DesignProject }) {
  return <SectionHead title="Model" meta={`${project.building.floors.length} floors · ${project.arch.rooms.length} rooms`} />
}

// ---------------------------------------------------------------------------
// 2.10 Collaboration
// ---------------------------------------------------------------------------

export function CollabPanel({ project, onCommit, onApply, onDownload, onError }: Props) {
  const collab = project.collab
  const [note, setNote] = useState('')
  const [comment, setComment] = useState('')
  const [reply, setReply] = useState('')
  const [selectedRevision, setSelectedRevision] = useState<string | null>(collab.revisions[collab.revisions.length - 1]?.id ?? null)
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  const diff = selectedRevision ? diffRevisions(project, selectedRevision) : []
  return <section className="architecture-panel" aria-label="Collaboration and data integrity">
    <p className="struct-banner" role="note">{collab.disclaimer}</p>
    <SectionHead title="Project" meta={collab.projectMeta.status} />
    <ul className="struct-summary">
      <li><span>Name</span><b>{collab.projectMeta.name}</b></li>
      <li><span>Number</span><b>{collab.projectMeta.number}</b></li>
      <li><span>Schema</span><b>v{collab.projectMeta.schemaVersion}</b></li>
      <li><span>Updated</span><b>{collab.projectMeta.updatedAt.slice(0, 16).replace('T', ' ')}</b></li>
    </ul>
    <div className="arch-grid-2">
      <SelectField label="Your role (local)" value={collab.settings.currentRole} onChange={value => change(current => setCollabRole(current, value), 'change the role')} options={ROLES.map(role => ({ value: role, label: role }))} />
      <SelectField label="Review state" value={collab.settings.reviewState} onChange={value => change(current => setReviewState(current, value), 'change the review state')} options={REVIEW_STATES.map(state => ({ value: state, label: state }))} />
      <NumberField label="Autosave delay (ms)" value={collab.settings.autosaveDebounceMs} min={100} max={5000} step={100} onChange={value => change(current => setCollabSettings(current, { autosaveDebounceMs: value }), 'change the autosave delay')} />
      <NumberField label="Revisions kept" value={collab.settings.maxRevisions} min={1} max={10} step={1} onChange={value => change(current => setCollabSettings(current, { maxRevisions: value }), 'change the revision limit')} />
    </div>
    <SectionHead title="Revisions" meta={`${collab.revisions.length}`} />
    <div className="arch-inline-actions">
      <input value={note} onChange={event => setNote(event.target.value)} placeholder="What changed?" aria-label="Revision note" />
      <button type="button" className="secondary-button" onClick={() => { try { change(current => createRevision(current, note), 'save a revision'); setNote('') } catch (error) { onError(error instanceof Error ? error.message : 'Could not save the revision.') } }}>Save revision</button>
    </div>
    <ul className="arch-list">
      {collab.revisions.map(revision => <li key={revision.id} className="arch-card compact">
        <strong>{revision.label} · {revision.note}</strong>
        <small>{revision.at.slice(0, 16).replace('T', ' ')} · {revision.author} · {revision.summary.rooms} rooms · hash {revision.hash}</small>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => setSelectedRevision(revision.id)}>Compare</button>
          <button type="button" className="secondary-button" onClick={() => { try { onApply(restoreRevision(project, revision.id), `restore ${revision.label}`) } catch (error) { onError(error instanceof Error ? error.message : 'Could not restore the revision.') } }}>Restore</button>
        </div>
      </li>)}
    </ul>
    {diff.length > 0 && <Card title="Diff against the current model" meta="element counts">
      <ul className="struct-summary">
        {diff.filter(row => row.change !== 0).map(row => <li key={row.key}><span>{row.key}</span><b>{row.from} → {row.to} ({row.change > 0 ? '+' : ''}{row.change})</b></li>)}
      </ul>
    </Card>}
    <SectionHead title="Comments" meta={`${collab.comments.filter(item => item.status === 'open').length} open`} />
    <div className="arch-inline-actions">
      <input value={comment} onChange={event => setComment(event.target.value)} placeholder="Leave a review comment" aria-label="Review comment" />
      <button type="button" className="secondary-button" onClick={() => { try { change(current => addComment(current, { text: comment }), 'add a comment'); setComment('') } catch (error) { onError(error instanceof Error ? error.message : 'Could not add the comment.') } }}>Add</button>
    </div>
    <ul className="arch-list">
      {collab.comments.map(item => <li key={item.id} className="arch-card compact">
        <strong>{item.status === 'open' ? 'Open' : 'Resolved'} · {item.author}</strong>
        <small>{item.text} · {item.createdAt.slice(0, 16).replace('T', ' ')}</small>
        {item.replies.map(replyItem => <small key={replyItem.id}>↳ {replyItem.author}: {replyItem.text}</small>)}
        <div className="arch-inline-actions">
          <button type="button" className="secondary-button" onClick={() => change(current => resolveComment(current, item.id), 'toggle the comment')}>{item.status === 'open' ? 'Resolve' : 'Reopen'}</button>
        </div>
        {item.status === 'open' && <div className="arch-inline-actions">
          <input value={reply} onChange={event => setReply(event.target.value)} placeholder="Reply" aria-label="Comment reply" />
          <button type="button" className="secondary-button" onClick={() => { try { change(current => replyToComment(current, item.id, reply), 'reply to the comment'); setReply('') } catch (error) { onError(error instanceof Error ? error.message : 'Could not reply.') } }}>Reply</button>
        </div>}
      </li>)}
    </ul>
    <SectionHead title="Backup and restore" meta="local-first" />
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={() => onDownload(`${fileBase(project)}-backup.json`, exportBackup(project), 'application/json')}>Export backup</button>
      <label className="secondary-button file-button">Import backup
        <input type="file" accept=".json,application/json" onChange={async event => {
          const file = event.target.files?.[0]
          if (!file) return
          try {
            const next = importBackup(await file.text())
            onApply(next, 'import a backup')
          } catch (error) { onError(error instanceof Error ? error.message : 'The backup could not be imported.') }
        }} />
      </label>
    </div>
    <div className="arch-button-row">
      <button type="button" className="secondary-button" onClick={() => change(current => archiveProject(current), 'archive the project')}>Archive</button>
    </div>
    <SectionHead title="Audit trail" meta={`${collab.auditLog.length} events`} />
    <button type="button" className="secondary-button" onClick={() => onDownload(`${fileBase(project)}-audit.csv`, auditCsv(project), 'text/csv')}>Audit CSV</button>
    <ul className="struct-summary">
      {collab.auditLog.slice(-8).reverse().map(event => <li key={event.id}><span>{event.at.slice(0, 16).replace('T', ' ')} · {event.action}</span><b>{event.summary}</b></li>)}
    </ul>
    <SectionHead title="Permissions" meta="UX gating locally, enforced server-side only with a backend" />
    <div className="table-scroll"><table className="schedule-table arch-schedule">
      <thead><tr><th>Role</th><th>View</th><th>Comment</th><th>Edit</th><th>Rates</th><th>Export</th></tr></thead>
      <tbody>{ROLES.map(role => <tr key={role}><td>{role}</td>{['view', 'comment', 'editModel', 'editRates', 'export'].map(permission => <td key={permission}>{collab.permissionMatrix[role]?.[permission] ? 'Yes' : '-'}</td>)}</tr>)}</tbody>
    </table></div>
  </section>
}

// ---------------------------------------------------------------------------
// 2.11 Beginner-first UX
// ---------------------------------------------------------------------------

export function UxPanel({ project, onCommit, onError }: Props) {
  const ux = project.ux
  const [glossaryQuery, setGlossaryQuery] = useState('')
  const [wizardAnswer, setWizardAnswer] = useState('')
  const glossary = ux.glossary.filter(entry => !glossaryQuery || entry.term.toLowerCase().includes(glossaryQuery.toLowerCase()))
  const change = (action: (project: DesignProject) => DesignProject, label: string) => onCommit(action, label)
  return <section className="architecture-panel" aria-label="Beginner-first experience">
    <SectionHead title="Experience mode" meta={ux.mode} />
    <SelectField label="Mode" value={ux.mode} onChange={value => change(current => setUxMode(current, value), 'change the experience mode')} options={EXPERIENCE_MODES.map(mode => ({ value: mode.id, label: mode.label }))} />
    <p className="arch-hint">{EXPERIENCE_MODES.find(mode => mode.id === ux.mode)?.description}</p>
    <div className="arch-toggle-list">
      <label className="arch-toggle"><input type="checkbox" checked={ux.settings.shortcutsEnabled} onChange={event => change(current => setShortcutsEnabled(current, event.target.checked), 'toggle shortcuts')} /><span>Keyboard shortcuts</span></label>
      <label className="arch-toggle"><input type="checkbox" checked={ux.settings.onboardingComplete} onChange={() => change(current => completeOnboarding(current), 'mark onboarding complete')} /><span>Onboarding complete</span></label>
    </div>
    <div className="arch-grid-2">
      <SelectField label="Length unit" value={ux.settings.unitPrefs.length} onChange={value => change(current => setUnitPrefs(current, { length: value }), 'change the length unit')} options={['m', 'mm', 'ft-in'].map(value => ({ value, label: value }))} />
      <SelectField label="Area unit" value={ux.settings.unitPrefs.area} onChange={value => change(current => setUnitPrefs(current, { area: value }), 'change the area unit')} options={['m2', 'marla', 'kanal'].map(value => ({ value, label: value }))} />
    </div>
    <SectionHead title="Guided start" meta={ux.settings.wizardStep > 0 ? `step ${ux.settings.wizardStep}` : 'not started'} />
    <TextField label="What do you want to do?" value={wizardAnswer || String(ux.settings.wizardAnswers.intent ?? '')} onChange={setWizardAnswer} />
    <button type="button" className="secondary-button" onClick={() => { try { change(current => completeOnboarding(current, { intent: wizardAnswer }), 'start the guided brief') } catch (error) { onError(error instanceof Error ? error.message : 'Could not save the answer.') } }}>Save the answer</button>
    <p className="arch-hint">Skipped answers become documented assumptions. The wizard never hides what it assumed.</p>
    <SectionHead title="Buildable templates" meta={`${ux.templates.length}`} />
    <ul className="arch-list struct-list-scroll">
      {ux.templates.map(template => <li key={template.id} className="arch-card compact">
        <strong>{template.name}</strong>
        <small>{template.plotLabel} · {template.floors} floors · {template.floorHeight} m storey · {Math.round(template.wallThickness * 1000)} mm walls · editable after selection</small>
      </li>)}
    </ul>
    <SectionHead title="Glossary" meta={`${ux.glossary.filter(entry => entry.seen).length}/${ux.glossary.length} seen`} />
    <input value={glossaryQuery} onChange={event => setGlossaryQuery(event.target.value)} placeholder="Search a term" aria-label="Search the glossary" />
    <ul className="arch-list struct-list-scroll">
      {glossary.map(entry => <li key={entry.term} className="arch-card compact">
        <strong>{entry.term} · {entry.category}</strong>
        <small>{entry.definition ?? entry.hint}</small>
        <button type="button" className="link-button" onClick={() => change(current => markGlossarySeen(current, entry.term), 'mark the term as read')}>{entry.seen ? 'Seen' : 'Mark as read'}</button>
      </li>)}
    </ul>
    <SectionHead title="Coach marks" meta={`${ux.coachMarks.filter(mark => !mark.dismissed).length} remaining`} />
    <div className="arch-button-row"><button type="button" className="secondary-button" onClick={() => change(current => resetCoachMarks(current), 'reset the coach marks')}>Reset hints</button></div>
    <ul className="arch-list">
      {ux.coachMarks.map(mark => <li key={mark.id} className="arch-card compact">
        <strong>{mark.title}</strong>
        <small>{mark.text}</small>
        <button type="button" className="secondary-button" onClick={() => change(current => dismissCoachMark(current, mark.id), 'dismiss the hint')}>{mark.dismissed ? 'Dismissed' : 'Dismiss'}</button>
      </li>)}
    </ul>
    <SectionHead title="Keyboard shortcuts" meta="cheat sheet" />
    <div className="table-scroll"><table className="schedule-table arch-schedule">
      <thead><tr><th>Keys</th><th>Action</th><th>Status</th></tr></thead>
      <tbody>{SHORTCUTS.map(shortcut => <tr key={shortcut.keys}><td>{shortcut.keys}</td><td>{shortcut.label}</td><td>{shortcut.active ? 'active' : 'planned'}</td></tr>)}</tbody>
    </table></div>
    <SectionHead title="Command catalogue" meta={`${ux.commands.length}`} />
    <p className="arch-hint">These are the commands available to the command palette (Ctrl+K).</p>
    <ul className="arch-list">
      {ux.commands.slice(0, 12).map(command => <li key={command.id} className="arch-card compact"><strong>{command.label}</strong><small>{command.section}{command.shortcut ? ` · ${command.shortcut}` : ''}</small></li>)}
    </ul>
  </section>
}
