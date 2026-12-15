// Part 2.10 - Collaboration and data integrity: project identity, revisions,
// comments, markups, roles, audit trail, backup and restore.
// Local-first: no cloud sync is implied without a configured backend.

import { DESIGN_SCHEMA_VERSION } from './design-catalog.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000

export const COLLAB_MODEL_VERSION = 1
export const COLLAB_DISCLAIMER = 'Local-first project data. Cloud sync is off unless a backend is configured.'
export const ROLES = Object.freeze(['Owner', 'Architect', 'Engineer', 'Contractor', 'Client', 'Viewer'])
export const PERMISSIONS = Object.freeze(['view', 'comment', 'editModel', 'editRates', 'export', 'manageRevisions', 'manageUsers'])
export const PERMISSION_MATRIX = Object.freeze({
  Owner: { view: true, comment: true, editModel: true, editRates: true, export: true, manageRevisions: true, manageUsers: true },
  Architect: { view: true, comment: true, editModel: true, editRates: false, export: true, manageRevisions: true, manageUsers: false },
  Engineer: { view: true, comment: true, editModel: true, editRates: false, export: true, manageRevisions: true, manageUsers: false },
  Contractor: { view: true, comment: true, editModel: false, editRates: true, export: true, manageRevisions: false, manageUsers: false },
  Client: { view: true, comment: true, editModel: false, editRates: false, export: true, manageRevisions: false, manageUsers: false },
  Viewer: { view: true, comment: false, editModel: false, editRates: false, export: false, manageRevisions: false, manageUsers: false }
})
export const REVIEW_STATES = Object.freeze(['Draft', 'In Review', 'Approved', 'Rejected'])
export const COMMENT_STATUSES = Object.freeze(['open', 'resolved'])
export const MARKUP_TOOLS = Object.freeze(['arrow', 'rectangle', 'cloud', 'pen', 'text'])

export function defaultCollabSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    currentRole: prior.currentRole ?? 'Owner',
    autosaveDebounceMs: prior.autosaveDebounceMs ?? 800,
    backendMode: prior.backendMode ?? 'none',
    localFirst: true,
    reviewState: prior.reviewState ?? 'Draft',
    maxRevisions: prior.maxRevisions ?? 3,
    shareLink: prior.shareLink ?? null
  }
}

function projectMeta(project, previous) {
  return {
    id: project.id,
    name: project.name,
    number: previous.projectMeta?.number ?? project.id.slice(-6).toUpperCase(),
    client: previous.projectMeta?.client ?? 'Client to be confirmed',
    location: previous.projectMeta?.location ?? 'Location to be confirmed',
    createdAt: previous.projectMeta?.createdAt ?? project.updatedAt,
    updatedAt: project.updatedAt,
    schemaVersion: project.schemaVersion ?? DESIGN_SCHEMA_VERSION,
    appVersion: '2.11',
    owner: previous.projectMeta?.owner ?? 'RAC Workspace',
    status: previous.projectMeta?.status ?? 'active'
  }
}

function hashProject(project) {
  const source = JSON.stringify({ building: project.building, name: project.name, arch: project.arch?.markCounters, struct: project.struct?.markCounters, mep: project.mep?.markCounters })
  let hash = 2166136261
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36)
}

function counts(project) {
  return {
    floors: project.building?.floors?.length ?? 0,
    rooms: project.arch?.rooms?.length ?? 0,
    walls: project.arch?.walls?.length ?? 0,
    openings: project.arch?.openings?.length ?? 0,
    columns: project.struct?.columns?.length ?? 0,
    beams: project.struct?.beams?.length ?? 0,
    mepDevices: project.mep?.electrical?.devices?.length ?? 0,
    issues: project.qa?.issues?.length ?? 0
  }
}

export function deriveCollab(project) {
  const previous = project.collab ?? {}
  const settings = defaultCollabSettings(previous)
  const revisions = (previous.revisions ?? []).slice(-settings.maxRevisions)
  return {
    version: COLLAB_MODEL_VERSION,
    disclaimer: COLLAB_DISCLAIMER,
    settings,
    projectMeta: projectMeta(project, previous),
    revisions,
    comments: previous.comments ?? [],
    markups: previous.markups ?? [],
    roles: ROLES.map(role => ({ role, permissions: PERMISSION_MATRIX[role], assignedTo: previous.roles?.find(item => item.role === role)?.assignedTo ?? null })),
    permissionMatrix: PERMISSION_MATRIX,
    auditLog: (previous.auditLog ?? []).slice(-200),
    assets: previous.assets ?? [],
    trash: previous.trash ?? [],
    conflicts: previous.conflicts ?? []
  }
}

export function withCollab(project) {
  project.collab = deriveCollab(project)
  return project
}

// ---------------------------------------------------------------------------
// Audit
// ---------------------------------------------------------------------------

export function appendAuditEvent(project, action, summary, entityId = null, source = 'UI') {
  if (!project.collab) project.collab = deriveCollab(project)
  project.collab.auditLog = [...(project.collab.auditLog ?? []), {
    id: `audit-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4).toString(36)}`,
    at: new Date().toISOString(),
    actor: project.collab.settings.currentRole,
    action,
    entityId,
    summary: String(summary ?? '').slice(0, 160),
    source
  }].slice(-200)
  return project
}

export function auditCsv(project) {
  const rows = project.collab?.auditLog ?? []
  const headers = ['at', 'actor', 'action', 'entityId', 'summary', 'source']
  return [headers.join(','), ...rows.map(row => headers.map(header => `"${String(row[header] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n')
}

// ---------------------------------------------------------------------------
// Revisions
// ---------------------------------------------------------------------------

function snapshotOf(project) {
  const copy = structuredClone(project)
  if (copy.collab) {
    delete copy.collab.revisions
    delete copy.collab.auditLog
    delete copy.collab.comments
    delete copy.collab.markups
  }
  return JSON.stringify(copy)
}

export function createRevision(project, note, { author = null } = {}) {
  const message = String(note ?? '').trim()
  if (message.length < 3) throw new RangeError('Describe the revision before saving it.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const settings = defaultCollabSettings(next.collab)
  const revision = {
    id: `rev-${Date.now().toString(36)}`,
    label: `r${(next.collab.revisions?.length ?? 0) + 1}`,
    at: new Date().toISOString(),
    author: author ?? settings.currentRole,
    note: message,
    hash: hashProject(next),
    summary: counts(next),
    snapshot: snapshotOf(next)
  }
  next.collab.revisions = [...(next.collab.revisions ?? []), revision].slice(-settings.maxRevisions)
  appendAuditEvent(next, 'revision.create', `Created ${revision.label}: ${message}`, revision.id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function restoreRevision(project, revisionId) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const revision = (next.collab.revisions ?? []).find(item => item.id === revisionId)
  if (!revision?.snapshot) throw new RangeError('That revision cannot be restored. It may be a metadata-only entry.')
  let restored
  try { restored = JSON.parse(revision.snapshot) } catch { throw new RangeError('The revision snapshot is unreadable.') }
  const collab = next.collab
  for (const key of ['name', 'building', 'materials', 'wallAssembly', 'estimateRates', 'brief', 'stage', 'templateId', 'arch', 'struct', 'mep', 'docs', 'qa', 'interop', 'render', 'ux']) {
    if (restored[key] !== undefined) next[key] = restored[key]
  }
  next.collab = {
    ...collab,
    revisions: [
      ...(collab.revisions ?? []),
      { id: `rev-restore-${Date.now().toString(36)}`, label: `r${(collab.revisions?.length ?? 0) + 1}`, at: new Date().toISOString(), author: collab.settings.currentRole, note: `Restored from ${revision.label}`, hash: hashProject(next), summary: counts(next), snapshot: null }
    ].slice(-defaultCollabSettings(collab).maxRevisions)
  }
  appendAuditEvent(next, 'revision.restore', `Restored ${revision.label}`, revision.id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function diffRevisions(project, revisionA, revisionB) {
  const a = (project.collab?.revisions ?? []).find(item => item.id === revisionA)
  const b = revisionB ? (project.collab?.revisions ?? []).find(item => item.id === revisionB) : null
  const current = b ? b.summary : counts(project)
  if (!a) throw new RangeError('Choose a revision to compare.')
  const base = a.summary
  const keys = new Set([...Object.keys(base ?? {}), ...Object.keys(current ?? {})])
  return [...keys].map(key => ({ key, from: base[key] ?? 0, to: current[key] ?? 0, change: (current[key] ?? 0) - (base[key] ?? 0) }))
}

// ---------------------------------------------------------------------------
// Comments and markups
// ---------------------------------------------------------------------------

export function addComment(project, { elementId = null, text, role = null, point = null, sheetId = null }) {
  const message = String(text ?? '').trim()
  if (message.length < 2) throw new RangeError('Write a comment before adding it.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.comments = [...(next.collab.comments ?? []), {
    id: `comment-${Date.now().toString(36)}`, elementId, point, sheetId,
    author: next.collab.settings.currentRole, role: role ?? next.collab.settings.currentRole,
    text: message, status: 'open', createdAt: new Date().toISOString(), resolvedAt: null, replies: []
  }]
  appendAuditEvent(next, 'comment.add', message.slice(0, 60), elementId, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function resolveComment(project, id) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const comment = next.collab.comments.find(item => item.id === id)
  if (!comment) throw new RangeError('That comment no longer exists.')
  comment.status = comment.status === 'open' ? 'resolved' : 'open'
  comment.resolvedAt = comment.status === 'resolved' ? new Date().toISOString() : null
  appendAuditEvent(next, 'comment.resolve', `Marked ${comment.status}`, id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function replyToComment(project, id, text) {
  const message = String(text ?? '').trim()
  if (message.length < 2) throw new RangeError('Write a reply before sending it.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const comment = next.collab.comments.find(item => item.id === id)
  if (!comment) throw new RangeError('That comment no longer exists.')
  comment.replies = [...(comment.replies ?? []), { id: `reply-${Date.now().toString(36)}`, author: next.collab.settings.currentRole, text: message, at: new Date().toISOString() }]
  next.collab = deriveCollab(next)
  return next
}

export function addMarkup(project, { viewId = 'plan', tool = 'arrow', points = [], text: note = '', colour = '#b5563f' }) {
  if (!MARKUP_TOOLS.includes(tool)) throw new RangeError('Choose a markup tool.')
  if (!Array.isArray(points) || points.length < 2) throw new RangeError('A markup needs at least two points.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.markups = [...(next.collab.markups ?? []), {
    id: `markup-${Date.now().toString(36)}`, viewId, tool, colour,
    points: points.map(point => ({ x: round3(point.x), z: round3(point.z) })),
    text: String(note ?? ''), createdAt: new Date().toISOString(), author: next.collab.settings.currentRole
  }]
  next.collab = deriveCollab(next)
  return next
}

export function removeMarkup(project, id) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const before = next.collab.markups?.length ?? 0
  next.collab.markups = (next.collab.markups ?? []).filter(item => item.id !== id)
  if (next.collab.markups.length === before) throw new RangeError('That markup no longer exists.')
  next.collab = deriveCollab(next)
  return next
}

// ---------------------------------------------------------------------------
// Roles, review state, settings
// ---------------------------------------------------------------------------

export function setCollabRole(project, role) {
  if (!ROLES.includes(role)) throw new RangeError('Choose a valid role.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.settings = { ...defaultCollabSettings(next.collab), currentRole: role }
  appendAuditEvent(next, 'role.change', `Role set to ${role}`, null, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function setReviewState(project, state) {
  if (!REVIEW_STATES.includes(state)) throw new RangeError('Choose a review state from the list.')
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.settings = { ...defaultCollabSettings(next.collab), reviewState: state }
  appendAuditEvent(next, 'review.state', `Review state set to ${state}`, null, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function setCollabSettings(project, changes) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  const settings = defaultCollabSettings(next.collab)
  const merged = { ...settings, ...changes }
  if (changes.autosaveDebounceMs !== undefined) {
    const value = Number(changes.autosaveDebounceMs)
    if (!Number.isFinite(value) || value < 100 || value > 5000) throw new RangeError('Autosave delay must be between 100 and 5000 ms.')
    merged.autosaveDebounceMs = Math.round(value)
  }
  if (changes.maxRevisions !== undefined) {
    const value = Number(changes.maxRevisions)
    if (!Number.isInteger(value) || value < 1 || value > 10) throw new RangeError('Keep between 1 and 10 revisions.')
    merged.maxRevisions = value
  }
  next.collab.settings = merged
  next.collab = deriveCollab(next)
  return next
}

// ---------------------------------------------------------------------------
// Backup, trash, conflicts
// ---------------------------------------------------------------------------

export function exportBackup(project) {
  const payload = {
    format: 'rehan-construction-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    schemaVersion: project.schemaVersion,
    project: JSON.parse(JSON.stringify({ ...project, collab: { ...project.collab, revisions: (project.collab?.revisions ?? []).map(revision => ({ ...revision, snapshot: null })) } })),
    revisions: (project.collab?.revisions ?? []).map(revision => ({ id: revision.id, label: revision.label, at: revision.at, note: revision.note, summary: revision.summary })),
    assets: project.collab?.assets ?? []
  }
  return JSON.stringify(payload, null, 2)
}

export function importBackup(backupText) {
  let payload
  try { payload = JSON.parse(String(backupText)) } catch { throw new RangeError('The backup file is not valid JSON.') }
  if (payload?.format !== 'rehan-construction-backup' || !payload.project) throw new RangeError('This file is not a project backup.')
  if ((payload.schemaVersion ?? payload.project.schemaVersion) > DESIGN_SCHEMA_VERSION) throw new RangeError('The backup comes from a newer version of the app.')
  const project = payload.project
  project.updatedAt = new Date().toISOString()
  project.collab = project.collab ?? deriveCollab(project)
  appendAuditEvent(project, 'backup.import', `Imported backup from ${payload.exportedAt}`, null, 'import')
  project.collab = deriveCollab(project)
  return project
}

export function archiveProject(project) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.projectMeta = { ...next.collab.projectMeta, status: 'archived' }
  appendAuditEvent(next, 'project.archive', 'Project archived', next.id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function restoreArchivedProject(project) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.projectMeta = { ...next.collab.projectMeta, status: 'active' }
  appendAuditEvent(next, 'project.restore', 'Project restored', next.id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function moveProjectToTrash(project) {
  const next = structuredClone(project)
  next.collab = next.collab ?? deriveCollab(next)
  next.collab.trash = [...(next.collab.trash ?? []), { id: project.id, name: project.name, deletedAt: new Date().toISOString(), restoreUntil: new Date(Date.now() + 30 * 86400000).toISOString() }]
  appendAuditEvent(next, 'project.trash', 'Project moved to trash (30 days)', project.id, 'UI')
  next.collab = deriveCollab(next)
  return next
}

export function detectProjectConflict(localProject, incomingProject) {
  if (!incomingProject) return null
  if (localProject.id !== incomingProject.id) return { type: 'different-project', message: 'The incoming file is a different project.', local: localProject.id, incoming: incomingProject.id }
  if (localProject.updatedAt === incomingProject.updatedAt && hashProject(localProject) === hashProject(incomingProject)) return null
  return {
    type: 'same-project-different-content',
    message: 'The same project was changed in two places. Nothing is overwritten automatically.',
    localUpdatedAt: localProject.updatedAt,
    incomingUpdatedAt: incomingProject.updatedAt,
    options: ['keep local', 'keep incoming copy', 'save incoming as a copy']
  }
}
