// Part 2.11 - Beginner-first UX layer: experience modes, glossary, coach marks,
// shortcuts and the command catalogue. Cross-cutting; no engineering maths here.

import { PROJECT_TEMPLATES } from './design-catalog.mjs'

export const UX_MODEL_VERSION = 1
export const EXPERIENCE_MODES = Object.freeze([
  { id: 'simple', label: 'Simple', description: 'Rooms, doors, windows, stairs and basic finishes. Advanced tools are tucked away.' },
  { id: 'standard', label: 'Standard', description: 'Adds structure, MEP, documentation and quality checks.' },
  { id: 'professional', label: 'Professional', description: 'Everything, including layers, schedules, interoperability and collaboration.' }
])
export const UNIT_PREFS = Object.freeze({ length: ['m', 'mm', 'ft-in'], area: ['m2', 'marla', 'kanal'] })

export const GLOSSARY = Object.freeze([
  { term: 'Gross area', category: 'Area', definition: 'The area measured to the outside face of the exterior walls.' },
  { term: 'Net area', category: 'Area', definition: 'The usable area inside the rooms, measured to the finished inner wall faces.' },
  { term: 'Covered area', category: 'Area', definition: 'The roofed area, including walls and covered balconies.' },
  { term: 'Marla / kanal', category: 'Area', definition: 'Local land area units. 1 marla = 25.2929 m² and 1 kanal = 20 marla.' },
  { term: 'Plinth', category: 'Structure', definition: 'The raised base of the house between the ground and the finished floor level.' },
  { term: 'Lintel', category: 'Structure', definition: 'The beam over a door or window that carries the wall above it.' },
  { term: 'DPC', category: 'Structure', definition: 'Damp-proof course: a continuous barrier near plinth level that stops rising damp.' },
  { term: 'Beam', category: 'Structure', definition: 'A horizontal member that carries floors or walls across a span.' },
  { term: 'Column', category: 'Structure', definition: 'A vertical member that carries loads down to the foundation.' },
  { term: 'Load-bearing wall', category: 'Structure', definition: 'A wall that carries floor or roof loads, not just its own weight.' },
  { term: 'Shear wall', category: 'Structure', definition: 'A reinforced concrete wall that resists sideways loads such as wind or earthquakes.' },
  { term: 'SBC', category: 'Structure', definition: 'Safe bearing capacity: the pressure the soil can safely carry, in kPa.' },
  { term: 'Tributary area', category: 'Structure', definition: 'The part of a floor that a column or beam carries.' },
  { term: 'Setback', category: 'Planning', definition: 'The distance between the building and the plot boundary.' },
  { term: 'FAR', category: 'Planning', definition: 'Floor area ratio: total built area divided by plot area.' },
  { term: 'Riser / going', category: 'Stairs', definition: 'Riser is the step height, going is the tread depth.' },
  { term: '2R + G', category: 'Stairs', definition: 'Twice the riser plus the going. Around 600-640 mm is comfortable.' },
  { term: 'Invert level', category: 'MEP', definition: 'The level of the inside bottom of a drain pipe.' },
  { term: 'Fixture unit', category: 'MEP', definition: 'A relative measure of how much water a plumbing fixture uses.' },
  { term: 'DB', category: 'MEP', definition: 'Distribution board: the electrical panel with breakers.' },
  { term: 'kWp', category: 'MEP', definition: 'Kilowatt peak: the rated power of a solar panel array.' },
  { term: 'Shaft / riser', category: 'MEP', definition: 'A vertical opening for pipes, cables or ducts between floors.' },
  { term: 'IFC', category: 'Standards', hint: 'An open BIM file format used to exchange models between tools.' }
])

export const SHORTCUTS = Object.freeze([
  { keys: 'V', action: 'select', label: 'Select / move tool', active: true },
  { keys: 'W', action: 'wall', label: 'Draw wall tool', active: true },
  { keys: 'R', action: 'room', label: 'Draw room tool', active: true },
  { keys: 'D', action: 'door', label: 'Place door tool', active: true },
  { keys: 'N', action: 'window', label: 'Place window tool', active: true },
  { keys: 'E', action: 'erase', label: 'Erase tool', active: true },
  { keys: 'Esc', action: 'cancel', label: 'Cancel the current draft or selection', active: true },
  { keys: 'Enter', action: 'finish', label: 'Finish a draft polyline', active: true },
  { keys: 'Ctrl + Z', action: 'undo', label: 'Undo', active: true },
  { keys: 'Ctrl + Y', action: 'redo', label: 'Redo', active: true },
  { keys: 'Delete', action: 'delete', label: 'Delete the selection', active: true },
  { keys: 'Ctrl + K', action: 'palette', label: 'Open the command palette', active: true },
  { keys: 'Shift', action: 'ortho', label: 'Hold while drawing for ortho lock', active: true },
  { keys: 'M / CO / RO', action: 'move-copy-rotate', label: 'Move, copy, rotate (professional drafting)', active: false },
  { keys: 'Z', action: 'zoom', label: 'Zoom tool', active: false }
])

export const COACH_MARKS = Object.freeze([
  { id: 'welcome', title: 'Start with the plan', text: 'Pick a room or a tool on the left. The plan, 3D and schedules all read the same model.' },
  { id: 'panels', title: 'Switch panels', text: 'Architecture, Structure, MEP and the quality checks live in the right-hand column. Use More tools for documentation and collaboration.' },
  { id: 'plan-tools', title: 'Draw, then finish', text: 'For walls and rooms, click the corners then double-click or press Enter to close the shape.' },
  { id: '3d-view', title: 'Orbit the model', text: 'Drag in the 3D view to orbit and scroll to zoom. Walkthrough mode lets you move inside.' },
  { id: 'export', title: 'Export when ready', text: 'JSON backs up the project; DXF, IFC and glTF are available from the Architecture, Structure and MEP panels.' }
])

export const COMMANDS = Object.freeze([
  { id: 'panel-arch', label: 'Open Architecture panel', section: 'Panels', shortcut: null },
  { id: 'panel-struct', label: 'Open Structure panel', section: 'Panels', shortcut: null },
  { id: 'panel-mep', label: 'Open MEP panel', section: 'Panels', shortcut: null },
  { id: 'panel-qa', label: 'Open Quality checks', section: 'Panels', shortcut: null },
  { id: 'panel-docs', label: 'Open Documentation', section: 'Panels', shortcut: null },
  { id: 'panel-interop', label: 'Open Interoperability', section: 'Panels', shortcut: null },
  { id: 'panel-render', label: 'Open 3D and rendering settings', section: 'Panels', shortcut: null },
  { id: 'panel-collab', label: 'Open Collaboration', section: 'Panels', shortcut: null },
  { id: 'panel-ux', label: 'Open Experience settings', section: 'Panels', shortcut: null },
  { id: 'view-plan', label: 'Show the 2D plan', section: 'Views', shortcut: null },
  { id: 'view-3d', label: 'Show the 3D view', section: 'Views', shortcut: null },
  { id: 'view-walk', label: 'Start the walkthrough', section: 'Views', shortcut: null },
  { id: 'undo', label: 'Undo the last edit', section: 'Edit', shortcut: 'Ctrl+Z' },
  { id: 'redo', label: 'Redo', section: 'Edit', shortcut: 'Ctrl+Y' },
  { id: 'export-json', label: 'Export the project as JSON', section: 'File', shortcut: null },
  { id: 'print-set', label: 'Print the drawing set', section: 'File', shortcut: null },
  { id: 'save-revision', label: 'Save a project revision', section: 'File', shortcut: null }
])

export function defaultUxSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  return {
    mode: prior.mode ?? 'simple',
    onboardingComplete: prior.onboardingComplete ?? false,
    dismissedCoachMarks: prior.dismissedCoachMarks ?? [],
    shortcutsEnabled: prior.shortcutsEnabled ?? true,
    glossarySeen: prior.glossarySeen ?? [],
    unitPrefs: { length: prior.unitPrefs?.length ?? 'm', area: prior.unitPrefs?.area ?? 'm2' },
    recentProjects: prior.recentProjects ?? [],
    wizardIntent: prior.wizardIntent ?? null,
    wizardStep: prior.wizardStep ?? 0,
    wizardAnswers: prior.wizardAnswers ?? {},
    paletteQuery: ''
  }
}

function templatePreviews() {
  return PROJECT_TEMPLATES.map(template => ({
    id: template.id,
    name: template.name,
    width: template.width,
    depth: template.depth,
    floors: template.floors,
    floorHeight: template.floorHeight,
    wallThickness: template.wallThickness,
    plotLabel: `${template.width} x ${template.depth} m`,
    editable: true
  }))
}

export function deriveUx(project) {
  const previous = project.ux ?? {}
  const settings = defaultUxSettings(previous)
  const glossary = GLOSSARY.map(entry => ({ ...entry, seen: (settings.glossarySeen ?? []).includes(entry.term) }))
  return {
    version: UX_MODEL_VERSION,
    settings,
    modes: EXPERIENCE_MODES,
    mode: settings.mode,
    templates: templatePreviews(),
    glossary,
    shortcuts: SHORTCUTS.map(shortcut => ({ ...shortcut, enabled: settings.shortcutsEnabled })),
    coachMarks: COACH_MARKS.map(mark => ({ ...mark, dismissed: (settings.dismissedCoachMarks ?? []).includes(mark.id) })),
    commands: COMMANDS,
    unitPrefs: settings.unitPrefs,
    progressiveDisclosure: {
      simple: ['arch', 'qa'],
      standard: ['arch', 'struct', 'mep', 'qa', 'docs', 'interop', 'render'],
      professional: ['arch', 'struct', 'mep', 'qa', 'docs', 'interop', 'render', 'collab', 'ux']
    }
  }
}

export function withUx(project) {
  project.ux = deriveUx(project)
  return project
}

// Edits ---------------------------------------------------------------------

function finish(project) {
  project.updatedAt = new Date().toISOString()
  project.ux = deriveUx(project)
  return project
}

export function setUxMode(project, mode) {
  if (!EXPERIENCE_MODES.some(item => item.id === mode)) throw new RangeError('Choose Simple, Standard or Professional.')
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  next.ux.settings = { ...defaultUxSettings(next.ux), mode }
  return finish(next)
}

export function completeOnboarding(project, answers = {}) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  next.ux.settings = { ...settings, onboardingComplete: true, wizardAnswers: { ...settings.wizardAnswers, ...answers } }
  return finish(next)
}

export function dismissCoachMark(project, id) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  next.ux.settings = { ...settings, dismissedCoachMarks: [...new Set([...(settings.dismissedCoachMarks ?? []), id])] }
  return finish(next)
}

export function resetCoachMarks(project) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  next.ux.settings = { ...defaultUxSettings(next.ux), dismissedCoachMarks: [] }
  return finish(next)
}

export function setShortcutsEnabled(project, enabled) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  next.ux.settings = { ...defaultUxSettings(next.ux), shortcutsEnabled: Boolean(enabled) }
  return finish(next)
}

export function setUnitPrefs(project, changes) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  const prefs = { ...settings.unitPrefs, ...changes }
  if (!UNIT_PREFS.length.includes(prefs.length)) throw new RangeError('Choose m, mm or ft-in for length.')
  if (!UNIT_PREFS.area.includes(prefs.area)) throw new RangeError('Choose m2, marla or kanal for area.')
  next.ux.settings = { ...settings, unitPrefs: prefs }
  return finish(next)
}

export function markGlossarySeen(project, term) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  next.ux.settings = { ...settings, glossarySeen: [...new Set([...(settings.glossarySeen ?? []), term])] }
  return finish(next)
}

export function recordRecentProject(project, id) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  next.ux.settings = { ...settings, recentProjects: [id, ...(settings.recentProjects ?? []).filter(item => item !== id)].slice(0, 8) }
  return finish(next)
}

export function setWizardStep(project, step, answers = {}) {
  const next = structuredClone(project)
  next.ux = next.ux ?? deriveUx(next)
  const settings = defaultUxSettings(next.ux)
  const value = Number(step)
  if (!Number.isInteger(value) || value < 0 || value > 10) throw new RangeError('Wizard step must be between 0 and 10.')
  next.ux.settings = { ...settings, wizardStep: value, wizardAnswers: { ...settings.wizardAnswers, ...answers } }
  return finish(next)
}

export function glossaryEntry(term) {
  return GLOSSARY.find(entry => entry.term.toLowerCase() === String(term ?? '').toLowerCase()) ?? null
}
