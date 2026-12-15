import assert from 'node:assert/strict'
import test from 'node:test'
import {
  COMPATIBILITY_MATRIX, QA_DISCLAIMER, RENDER_DISCLAIMER,
  addComment, addMarkup, addRevision, addSection, appendAuditEvent, areaStatement,
  assignIssue, auditCsv, cameraPresets, createDefaultProject, createRevision,
  deriveQa, detectProjectConflict, diffRevisions, dismissCoachMark, exportBackup,
  glossaryEntry, importBackup, importReference, parseDxfReference, recordExport,
  refreshDerivedProject, removeCamera, removeImport, removeMarkup, removeSheet,
  replyToComment, resetCoachMarks, resizeBuilding, resolveComment, restoreRevision,
  restoreSheet, saveCamera, setCollabRole, setIssueStatus, setNamingField,
  setQaPreset, setRenderSettings, setReviewState, setUnitPrefs, setUxMode, sheetSvg,
  solarPosition, toObj, updateSheet, validateForExport
} from './design-model.mjs'

function fresh() {
  return createDefaultProject()
}

test('QA: the current schema derives rule results, issues and a score', () => {
  const project = fresh()
  assert.equal(project.schemaVersion, 7)
  const qa = project.qa
  assert.ok(qa, 'the default project should carry a QA model')
  assert.equal(qa.disclaimer, QA_DISCLAIMER)
  assert.match(qa.disclaimer, /do not replace authority approval/i)
  assert.ok(qa.ruleList.length >= 30)
  assert.ok(qa.results.length > 0)
  assert.ok(qa.results.every(result => ['PASS', 'FAIL', 'WARN', 'INFO', 'NOT CHECKED'].includes(result.status)))
  assert.ok(qa.summary.score >= 0 && qa.summary.score <= 100)
  assert.ok(qa.issues.every(issue => issue.fingerprint && issue.ruleId))
  assert.ok(qa.ruleList.every(rule => rule.source && rule.name && rule.description))
  const sources = new Set(qa.ruleList.map(rule => rule.source))
  assert.ok(sources.has('common practice') || sources.has('project rule'))
})

test('QA: a tiny room and a narrow door fail their rules with plain-language fixes', () => {
  const project = fresh()
  const broken = structuredClone(project)
  const room = broken.arch.rooms[0]
  room.boundary = [{ x: 0.5, z: 0.5 }, { x: 1.5, z: 0.5 }, { x: 1.5, z: 1.5 }, { x: 0.5, z: 1.5 }]
  room.netArea = 1
  const door = broken.arch.openings.find(opening => opening.kind === 'door')
  door.width = 0.4
  door.clearOpeningWidth = 0.35
  const qa = deriveQa(broken)
  const area = qa.results.find(result => result.ruleId === 'ROOM_MIN_AREA' && result.elementIds.includes(room.id))
  assert.equal(area.status, 'FAIL')
  assert.ok(area.fix)
  const doorResult = qa.results.find(result => result.ruleId === 'DOOR_WIDTH' && result.elementIds.includes(door.id))
  assert.equal(doorResult.status, 'FAIL')
  assert.match(doorResult.message, /mm/)
})

test('QA: issue workflow state survives re-derivation', () => {
  let project = fresh()
  const issue = project.qa.issues[0]
  project = setIssueStatus(project, issue.fingerprint, 'accepted-risk')
  project = assignIssue(project, issue.fingerprint, 'architect')
  const again = deriveQa(project)
  const updated = again.issues.find(item => item.fingerprint === issue.fingerprint)
  assert.equal(updated.status, 'accepted-risk')
  assert.equal(updated.assignee, 'architect')
  assert.match(auditCsv(project), /at,actor,action/)
})

test('QA: preset changes alter the source claim, never a pass', () => {
  let project = fresh()
  project = setQaPreset(project, 'accessible')
  assert.equal(project.qa.settings.presetId, 'accessible')
  assert.equal(project.qa.thresholds.doorEntry, 1.0)
  assert.ok(project.qa.ruleList.length > 0)
  assert.ok(project.qa.results.every(result => !/LDA compliant|approved/i.test(result.message)))
  assert.equal(project.qa.disclaimer.includes('do not replace authority approval'), true)
})

test('Docs: sheets, schedules and area statement are generated from the model', () => {
  const project = fresh()
  const docs = project.docs
  assert.ok(docs)
  assert.match(docs.disclaimer, /verify dimensions/i)
  assert.ok(docs.sheets.length >= 6)
  assert.ok(docs.sheets.some(sheet => sheet.type === 'plan'))
  assert.ok(docs.sheets.some(sheet => sheet.type === 'elevation'))
  assert.ok(docs.sheets.some(sheet => sheet.type === 'section'))
  assert.ok(docs.schedules.some(schedule => schedule.id === 'sch-doors'))
  assert.ok(docs.schedules.some(schedule => schedule.id === 'sch-rooms'))
  const statement = areaStatement(project)
  assert.ok(statement.totalNet > 0)
  assert.ok(statement.footprint > 0)
  assert.equal(statement.rows.length, project.building.floors.length)
  assert.match(statement.definitions.net, /internal wall faces/i)
  const svg = sheetSvg(project, docs.sheets.find(sheet => sheet.type === 'plan'))
  assert.match(svg, /^<svg/)
  assert.match(svg, /NOT A STAMPED|Generated from model/i)
  assert.match(svg, /DWG/)
})

test('Docs: sheets and revisions can be edited without losing data', () => {
  let project = fresh()
  const sheet = project.docs.sheets.find(item => item.type === 'plan')
  project = updateSheet(project, sheet.id, { scale: '1:50', status: 'For Review' })
  assert.equal(project.docs.sheets.find(item => item.id === sheet.id).scale, '1:50')
  assert.equal(project.docs.sheets.find(item => item.id === sheet.id).status, 'For Review')
  project = removeSheet(project, sheet.id)
  assert.ok(!project.docs.sheets.some(item => item.id === sheet.id))
  project = restoreSheet(project, sheet.id)
  assert.ok(project.docs.sheets.some(item => item.id === sheet.id))
  project = addRevision(project, { code: 'P2', description: 'Client comments addressed' })
  assert.equal(project.docs.titleBlock.revision, 'P2')
  assert.equal(project.docs.revisions.at(-1).code, 'P2')
  assert.throws(() => addRevision(project, { code: 'P3', description: 'x' }), /Describe/)
})

test('Interop: naming, layers, classification and metadata are populated', () => {
  const project = fresh()
  const interop = project.interop
  assert.ok(interop)
  assert.match(interop.naming.example, /RAC/)
  assert.ok(interop.layers.some(layer => layer.id === 'A-WALL-EXT'))
  assert.ok(interop.layers.some(layer => layer.id === 'S-BEAM'))
  assert.ok(interop.layers.some(layer => layer.id === 'M-ELEC'))
  assert.ok(interop.mappings.some(mapping => mapping.ifcClass.includes('IfcWall')))
  assert.ok(interop.mappings.some(mapping => mapping.ifcClass.includes('IfcPipeSegment')))
  assert.equal(interop.metadataTemplate.units, 'metres (SI)')
  assert.equal(interop.metadataTemplate.tolerance, 0.001)
  assert.ok(COMPATIBILITY_MATRIX.some(item => item.format === 'DXF' && item.status === 'native'))
  assert.ok(COMPATIBILITY_MATRIX.some(item => item.format === 'DWG' && item.status === 'not-supported'))
  assert.ok(COMPATIBILITY_MATRIX.some(item => item.format === 'IFC' && item.status === 'hook'))
  assert.ok(Array.isArray(validateForExport(project)))
})

test('Interop: OBJ export writes real vertices and faces', () => {
  const project = fresh()
  const obj = toObj(project)
  assert.ok(obj.startsWith('#'))
  assert.match(obj, /\nv -?\d/)
  assert.match(obj, /\nf \d+ \d+ \d+/)
  assert.match(obj, /Column_C-01/)
  assert.match(obj, /units: metres/)
})

test('Interop: a DXF reference is parsed, stored and removable', () => {
  const dxf = ['0', 'SECTION', '2', 'ENTITIES', '0', 'LINE', '8', 'WALLS', '10', '0.0', '20', '0.0', '11', '4.0', '21', '0.0', '0', 'LINE', '8', 'WALLS', '10', '4.0', '20', '0.0', '11', '4.0', '21', '3.0', '0', 'ENDSEC', '0', 'EOF'].join('\n')
  const parsed = parseDxfReference(dxf)
  assert.equal(parsed.count, 2)
  assert.deepEqual(parsed.layers, ['WALLS'])
  assert.equal(parsed.lines[0].x2, 4)
  const project = importReference(fresh(), { kind: 'dxf', name: 'client-plan.dxf', text: dxf })
  const record = project.interop.imports.at(-1)
  assert.equal(record.name, 'client-plan.dxf')
  assert.equal(record.status, 'reference')
  assert.equal(record.geometry.length, 2)
  const removed = removeImport(project, record.id)
  assert.ok(!removed.interop.imports.some(item => item.id === record.id))
})

test('Interop: export records and naming fields persist', () => {
  let project = fresh()
  project = recordExport(project, { format: 'DXF', elementCount: 42, mappedPercent: 100 })
  assert.equal(project.interop.exports.at(-1).format, 'DXF')
  assert.equal(project.interop.exports.at(-1).elements, 42)
  project = setNamingField(project, 'originator', 'ABC')
  assert.equal(project.interop.naming.fields.find(field => field.key === 'originator').value, 'ABC')
  assert.match(project.interop.naming.example, /ABC/)
})

test('Render: solar position is a real approximation with a stated limitation', () => {
  const equator = solarPosition({ latitude: 0, date: '2026-03-20', time: '12:00' })
  assert.equal(equator.available, true)
  assert.ok(Math.abs(equator.altitude - 90) < 2, `equator equinox noon altitude should be near 90, got ${equator.altitude}`)
  const lahore = solarPosition({ latitude: 31.55, date: '2026-06-21', time: '12:00' })
  assert.ok(lahore.altitude > 75 && lahore.altitude < 86, `Lahore June noon altitude, got ${lahore.altitude}`)
  assert.match(lahore.formula, /declination|delta/i)
  assert.match(lahore.note, /equation of time/i)
  const invalid = solarPosition({ latitude: 100, date: '2026-06-21' })
  assert.equal(invalid.available, false)
})

test('Render: settings, presets, sections, cameras and measurements are editable', () => {
  let project = fresh()
  const render = project.render
  assert.equal(render.disclaimer, RENDER_DISCLAIMER)
  assert.ok(render.materials.length >= 10)
  assert.ok(render.materials.some(material => material.id === 'glass' && material.opacity < 1))
  assert.ok(render.environments.length >= 3)
  assert.ok(render.lights.length > 0)
  assert.ok(render.entourage.length > 0)
  assert.ok(cameraPresets(project).some(preset => preset.id === 'top'))
  assert.ok(cameraPresets(project).some(preset => preset.id === 'south'))
  project = setRenderSettings(project, { resolution: '4k', exposure: 1.2 })
  assert.equal(project.render.settings.width, 3840)
  assert.equal(project.render.settings.exposure, 1.2)
  project = addSection(project, { axis: 'z', position: 5 })
  assert.equal(project.render.sections.length, 1)
  project = saveCamera(project, { name: 'Front view', position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 1, z: 0 } })
  assert.equal(project.render.cameras.at(-1).name, 'Front view')
  project = removeCamera(project, project.render.cameras.at(-1).id)
  assert.equal(project.render.cameras.length, 0)
  assert.throws(() => setRenderSettings(project, { sun: { latitude: 200 } }), /Latitude/)
})

test('Collab: revisions snapshot and restore the project', () => {
  let project = fresh()
  const originalWidth = project.building.width
  project = createRevision(project, 'Before widening the plot')
  assert.equal(project.collab.revisions.length, 1)
  assert.ok(project.collab.revisions[0].snapshot)
  project = resizeBuilding(project, originalWidth + 2, project.building.depth)
  assert.notEqual(project.building.width, originalWidth)
  const revisionId = project.collab.revisions[0].id
  project = restoreRevision(project, revisionId)
  assert.equal(project.building.width, originalWidth)
  assert.ok(project.collab.revisions.some(revision => /Restored from/.test(revision.note)))
  const diff = diffRevisions(project, revisionId)
  assert.ok(Array.isArray(diff))
  assert.throws(() => createRevision(project, 'x'), /Describe/)
})

test('Collab: comments, markups, roles, audit and backup round-trip', () => {
  let project = fresh()
  project = addComment(project, { text: 'Check the stair headroom' })
  const comment = project.collab.comments.at(-1)
  assert.equal(comment.status, 'open')
  project = replyToComment(project, comment.id, 'Agreed, will check')
  assert.equal(project.collab.comments.at(-1).replies.length, 1)
  project = resolveComment(project, comment.id)
  assert.equal(project.collab.comments.at(-1).status, 'resolved')
  project = addMarkup(project, { tool: 'rectangle', points: [{ x: 1, z: 1 }, { x: 3, z: 2 }] })
  const markup = project.collab.markups.at(-1)
  project = removeMarkup(project, markup.id)
  assert.equal(project.collab.markups.length, 0)
  project = setCollabRole(project, 'Architect')
  assert.equal(project.collab.settings.currentRole, 'Architect')
  project = setReviewState(project, 'In Review')
  assert.equal(project.collab.settings.reviewState, 'In Review')
  assert.ok(project.collab.permissionMatrix.Architect.editModel)
  assert.equal(project.collab.permissionMatrix.Viewer.editModel, false)
  project = appendAuditEvent(project, 'edit', 'Changed a room')
  assert.ok(project.collab.auditLog.some(event => event.summary === 'Changed a room'))
  const backup = exportBackup(project)
  assert.match(backup, /rehan-construction-backup/)
  const restored = importBackup(backup)
  assert.equal(restored.id, project.id)
  assert.ok(restored.collab.auditLog.some(event => event.action === 'backup.import'))
  assert.equal(detectProjectConflict(project, project), null)
  const changed = structuredClone(project)
  changed.updatedAt = new Date(Date.now() + 5000).toISOString()
  const conflict = detectProjectConflict(project, changed)
  assert.equal(conflict.type, 'same-project-different-content')
})

test('UX: modes, glossary, shortcuts, coach marks and templates are available', () => {
  let project = fresh()
  const ux = project.ux
  assert.ok(ux)
  assert.equal(ux.mode, 'simple')
  assert.ok(ux.modes.length === 3)
  assert.ok(ux.glossary.length >= 15)
  assert.ok(ux.glossary.some(entry => entry.term === 'FAR'))
  assert.ok(ux.shortcuts.some(shortcut => shortcut.keys === 'Ctrl + Z' && shortcut.active))
  assert.ok(ux.coachMarks.length >= 4)
  assert.ok(ux.templates.length >= 3)
  assert.ok(ux.commands.length >= 10)
  project = setUxMode(project, 'professional')
  assert.equal(project.ux.mode, 'professional')
  const mark = project.ux.coachMarks[0]
  project = dismissCoachMark(project, mark.id)
  assert.equal(project.ux.coachMarks.find(item => item.id === mark.id).dismissed, true)
  project = resetCoachMarks(project)
  assert.equal(project.ux.coachMarks.find(item => item.id === mark.id).dismissed, false)
  assert.throws(() => setUnitPrefs(project, { length: 'yards' }), /length/)
  assert.ok(glossaryEntry('far'))
})

test('Pipeline: refreshing derived models keeps every layer in sync after an edit', () => {
  let project = fresh()
  const oldWidth = project.building.width
  project = resizeBuilding(project, oldWidth + 3, project.building.depth)
  project = refreshDerivedProject(project)
  assert.equal(project.building.width, oldWidth + 3)
  assert.ok(project.arch)
  assert.ok(project.struct)
  assert.ok(project.mep)
  assert.ok(project.docs)
  assert.ok(project.qa)
  assert.ok(project.interop)
  assert.ok(project.render)
  assert.ok(project.collab)
  assert.ok(project.ux)
  assert.equal(project.docs.titleBlock.projectName, project.name)
  assert.ok(project.qa.results.length > 0)
  assert.ok(project.mep.electrical.devices.length > 0)
})
