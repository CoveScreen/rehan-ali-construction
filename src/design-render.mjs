// Part 2.9 - 3D and rendering: PBR material table, environment, sun position,
// lights, camera presets and saved views, sections, measurements, entourage.
// Visualisation settings only; no photometric certification.

import { MATERIALS } from './design-catalog.mjs'

const round3 = value => Math.round((Number(value) || 0) * 1000) / 1000
const round2 = value => Math.round((Number(value) || 0) * 100) / 100
const toRad = degrees => (degrees * Math.PI) / 180

export const RENDER_MODEL_VERSION = 1
export const RENDER_DISCLAIMER = 'Visualisation for communication - not a material or product guarantee.'
export const RENDER_PRESETS = Object.freeze([
  { id: 'draft', label: 'Draft', shadows: false, exposure: 1.1, environmentId: 'studio', lod: 'simple' },
  { id: 'fast', label: 'Fast', shadows: true, exposure: 1.0, environmentId: 'outdoor-day', lod: 'medium' },
  { id: 'presentation', label: 'Presentation', shadows: true, exposure: 0.95, environmentId: 'outdoor-warm', lod: 'full' }
])
export const ENVIRONMENTS = Object.freeze([
  { id: 'outdoor-day', label: 'Outdoor day', intensity: 1.0, background: '#e9e8e2' },
  { id: 'outdoor-warm', label: 'Outdoor warm', intensity: 0.9, background: '#efe4d6' },
  { id: 'indoor', label: 'Indoor', intensity: 0.6, background: '#f1efe8' },
  { id: 'studio', label: 'Studio', intensity: 1.2, background: '#e4e2db' }
])
export const CAMERA_PRESETS = Object.freeze([
  { id: 'perspective', label: 'Perspective' },
  { id: 'top', label: 'Top (orthographic)' },
  { id: 'isometric', label: 'Isometric' },
  { id: 'south', label: 'South elevation' },
  { id: 'north', label: 'North elevation' },
  { id: 'east', label: 'East elevation' },
  { id: 'west', label: 'West elevation' },
  { id: 'street', label: 'Street / site' }
])
export const MEASUREMENT_UNITS = Object.freeze(['m', 'mm', 'ft-in'])
export const TONE_MAPPINGS = Object.freeze(['ACES', 'Neutral', 'Linear'])
export const RESOLUTIONS = Object.freeze([
  { id: '1080p', label: '1080p', width: 1920, height: 1080 },
  { id: '4k', label: '4K', width: 3840, height: 2160 },
  { id: 'square', label: 'Square 1080', width: 1080, height: 1080 },
  { id: 'mobile', label: 'Mobile 1080 x 1920', width: 1080, height: 1920 }
])

export function defaultRenderSettings(previous = {}) {
  const prior = previous.settings ?? previous ?? {}
  const sun = prior.sun ?? {}
  return {
    preset: prior.preset ?? 'fast',
    environmentId: prior.environmentId ?? 'outdoor-day',
    exposure: prior.exposure ?? 1,
    toneMapping: prior.toneMapping ?? 'ACES',
    shadows: prior.shadows ?? true,
    transparentBackground: prior.transparentBackground ?? false,
    resolution: prior.resolution ?? '1080p',
    width: prior.width ?? 1920,
    height: prior.height ?? 1080,
    lod: prior.lod ?? 'medium',
    showEntourage: prior.showEntourage ?? true,
    showLights: prior.showLights ?? true,
    showMeasurements: prior.showMeasurements ?? true,
    sun: {
      date: sun.date ?? '2026-06-21',
      time: sun.time ?? '12:00',
      latitude: sun.latitude ?? 31.55,
      longitude: sun.longitude ?? 74.34,
      manual: sun.manual ?? false,
      azimuth: sun.azimuth ?? null,
      altitude: sun.altitude ?? null
    },
    cameraPreset: prior.cameraPreset ?? 'perspective'
  }
}

// Approximate solar position (NOAA-style declination and hour angle).
// Ignores the equation of time and time zone, so it is a design aid only.
export function solarPosition({ latitude, longitude, date, time = '12:00' }) {
  const lat = Number(latitude)
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) return { available: false, reason: 'Latitude must be between -90 and 90 degrees.', altitude: null, azimuth: null }
  const parsed = new Date(`${date}T${time}:00`)
  const valid = !Number.isNaN(parsed.getTime())
  const when = valid ? parsed : new Date('2026-06-21T12:00:00')
  const start = new Date(when.getFullYear(), 0, 0)
  const dayOfYear = Math.floor((when - start) / 86400000)
  const declination = 23.44 * Math.sin(toRad((360 / 365) * (dayOfYear - 81)))
  const hours = when.getHours() + when.getMinutes() / 60
  const hourAngle = 15 * (hours - 12)
  const phi = toRad(lat)
  const delta = toRad(declination)
  const H = toRad(hourAngle)
  const sinAltitude = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H)
  const altitude = Math.asin(Math.max(-1, Math.min(1, sinAltitude))) * 180 / Math.PI
  const azimuth = (Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(phi) - Math.tan(delta) * Math.cos(phi)) * 180 / Math.PI + 180 + 360) % 360
  return {
    available: true,
    declination: round2(declination),
    hourAngle: round2(hourAngle),
    altitude: round2(altitude),
    azimuth: round2(azimuth),
    formula: 'delta = 23.44 sin(360/365 (n - 81)); alt = asin(sin phi sin delta + cos phi cos delta cos H); az from atan2',
    note: 'Approximate solar position: no equation of time, no time zone, no refraction.'
  }
}

export function sunDirection(project, settings) {
  const sun = settings.sun
  const position = sun.manual && sun.azimuth != null && sun.altitude != null
    ? { altitude: Number(sun.altitude), azimuth: Number(sun.azimuth), available: true, manual: true }
    : { ...solarPosition({ latitude: sun.latitude, longitude: sun.longitude, date: sun.date, time: sun.time }), manual: false }
  const radius = Math.max(project.building.width, project.building.depth) * 2
  const altitude = toRad(Math.max(8, sun.altitude ?? position.altitude ?? 45))
  const azimuth = toRad(position.azimuth ?? 180)
  return {
    ...position,
    vector: {
      x: round3(Math.sin(azimuth) * Math.cos(altitude) * radius),
      y: round3(Math.sin(altitude) * radius),
      z: round3(-Math.cos(azimuth) * Math.cos(altitude) * radius)
    }
  }
}

export function cameraPresets(project) {
  const width = project.building.width
  const depth = project.building.depth
  const top = project.building.floors[project.building.floors.length - 1].elevation + project.building.floorHeight
  const centre = { x: width / 2, y: top / 2, z: depth / 2 }
  const span = Math.max(width, depth, top)
  return [
    { id: 'perspective', position: { x: width * 1.2, y: top + span * 0.35, z: depth * 1.4 }, target: centre, orthographic: false },
    { id: 'top', position: { x: width / 2, y: top + span * 1.5, z: depth / 2 }, target: centre, orthographic: true },
    { id: 'isometric', position: { x: width + span * 0.5, y: top + span * 0.5, z: depth + span * 0.5 }, target: centre, orthographic: false },
    { id: 'south', position: { x: width / 2, y: top / 2, z: depth + span * 1.3 }, target: centre, orthographic: true },
    { id: 'north', position: { x: width / 2, y: top / 2, z: -span * 1.3 }, target: centre, orthographic: true },
    { id: 'east', position: { x: width + span * 1.3, y: top / 2, z: depth / 2 }, target: centre, orthographic: true },
    { id: 'west', position: { x: -span * 1.3, y: top / 2, z: depth / 2 }, target: centre, orthographic: true },
    { id: 'street', position: { x: width / 2, y: 1.7, z: depth + span * 0.9 }, target: { x: width / 2, y: 2.4, z: depth / 2 }, orthographic: false }
  ]
}

export function materialTable(project) {
  const table = []
  for (const material of Object.values(MATERIALS)) {
    const glass = material.category === 'glazing'
    table.push({
      id: material.id,
      name: material.name,
      category: material.category,
      baseColor: material.colour,
      roughness: glass ? 0.08 : material.category === 'masonry' ? 0.92 : material.category === 'concrete' ? 0.85 : 0.6,
      metalness: material.id === 'aluminium' ? 0.9 : 0,
      opacity: glass ? 0.35 : 1,
      emissive: material.id === 'glass' ? '#101820' : '#000000',
      textureScale: 1,
      source: 'library preset'
    })
  }
  table.push({ id: 'paint-white', name: 'White paint', category: 'finish', baseColor: '#f2f0ea', roughness: 0.7, metalness: 0, opacity: 1, emissive: '#000000', textureScale: 1, source: 'library preset' })
  table.push({ id: 'paint-warm', name: 'Warm paint', category: 'finish', baseColor: '#e8dfce', roughness: 0.75, metalness: 0, opacity: 1, emissive: '#000000', textureScale: 1, source: 'library preset' })
  void project
  return table
}

export function deriveRender(project) {
  const previous = project.render ?? {}
  const settings = defaultRenderSettings(previous)
  const environments = ENVIRONMENTS.map(environment => ({ ...environment }))
  const lights = (project.mep?.electrical?.devices ?? [])
    .filter(device => ['light', 'fan'].includes(device.type))
    .map(device => ({
      id: `light-${device.id}`, type: 'point', x: device.x, y: device.elevation, z: device.z,
      intensity: round2(Math.max(0.2, (device.watts || 18) / 20)), colourTemperature: device.type === 'light' ? 3000 : 4000,
      group: device.type, deviceId: device.id
    }))
  const entourage = settings.showEntourage ? [
    { id: 'ent-tree-1', type: 'tree', x: -2.5, z: -1.5, rotation: 0, height: 3.2 },
    { id: 'ent-tree-2', type: 'tree', x: round3(project.building.width + 2.5), z: -1.5, rotation: 0, height: 3.6 },
    { id: 'ent-tree-3', type: 'tree', x: -2.5, z: round3(project.building.depth + 1.5), rotation: 0, height: 3.0 },
    { id: 'ent-tree-4', type: 'shrub', x: round3(project.building.width + 1.6), z: round3(project.building.depth + 1.2), rotation: 0, height: 1.2 },
    { id: 'ent-car-1', type: 'car', x: round3(project.building.width / 2 - 1.2), z: round3(project.building.depth + 3.2), rotation: 90, height: 1.4 },
    { id: 'ent-person-1', type: 'person', x: 1.2, z: round3(project.building.depth + 1.4), rotation: 0, height: 1.7 }
  ] : []
  const sun = settings.sun
  return {
    version: RENDER_MODEL_VERSION,
    disclaimer: RENDER_DISCLAIMER,
    materials: materialTable(project),
    environments,
    lights,
    cameras: previous.cameras ?? [],
    sections: previous.sections ?? [],
    measurements: previous.measurements ?? [],
    entourage,
    settings,
    sun: sunDirection(project, settings),
    presets: RENDER_PRESETS,
    cameraPresets: cameraPresets(project)
  }
}

export function withRender(project) {
  project.render = deriveRender(project)
  return project
}

// Edits ---------------------------------------------------------------------

function finish(project) {
  project.updatedAt = new Date().toISOString()
  project.render = deriveRender(project)
  return project
}

export function setRenderSettings(project, changes = {}) {
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  const settings = defaultRenderSettings(next.render)
  const merged = { ...settings, ...changes, sun: { ...settings.sun, ...(changes.sun ?? {}) } }
  if (changes.preset) {
    const preset = RENDER_PRESETS.find(item => item.id === changes.preset)
    if (!preset) throw new RangeError('Choose a render preset from the list.')
    Object.assign(merged, { shadows: preset.shadows, exposure: preset.exposure, environmentId: preset.environmentId, lod: preset.lod })
  }
  if (changes.resolution) {
    const resolution = RESOLUTIONS.find(item => item.id === changes.resolution)
    if (!resolution) throw new RangeError('Choose a resolution preset.')
    merged.width = resolution.width
    merged.height = resolution.height
  }
  merged.exposure = Math.max(0.2, Math.min(4, Number(merged.exposure) || 1))
  if (merged.sun.latitude != null) {
    const latitude = Number(merged.sun.latitude)
    if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) throw new RangeError('Latitude must be between -90 and 90 degrees.')
    merged.sun.latitude = round3(latitude)
  }
  next.render.settings = merged
  return finish(next)
}

export function saveCamera(project, { name, position, target }) {
  const label = String(name ?? '').trim()
  if (label.length < 2) throw new RangeError('Name the saved view.')
  const point = (value) => value && Number.isFinite(Number(value.x)) && Number.isFinite(Number(value.y)) && Number.isFinite(Number(value.z))
  if (!point(position) || !point(target)) throw new RangeError('The camera has no valid position yet. Capture it from the 3D view.')
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  next.render.cameras = [...(next.render.cameras ?? []).filter(camera => camera.name !== label), {
    id: `camera-${Date.now().toString(36)}`, name: label,
    position: { x: round3(position.x), y: round3(position.y), z: round3(position.z) },
    target: { x: round3(target.x), y: round3(target.y), z: round3(target.z) },
    savedAt: new Date().toISOString()
  }].slice(-12)
  return finish(next)
}

export function removeCamera(project, id) {
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  const before = next.render.cameras?.length ?? 0
  next.render.cameras = (next.render.cameras ?? []).filter(camera => camera.id !== id)
  if (next.render.cameras.length === before) throw new RangeError('That saved view no longer exists.')
  return finish(next)
}

export function addSection(project, { axis = 'x', position = 1, flipped = false } = {}) {
  if (!['x', 'y', 'z'].includes(axis)) throw new RangeError('Choose the X, Y or Z axis.')
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  next.render.sections = [...(next.render.sections ?? []), { id: `section-${Date.now().toString(36)}`, axis, position: round3(position), flipped: Boolean(flipped), enabled: true }].slice(-6)
  return finish(next)
}

export function removeSection(project, id) {
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  next.render.sections = (next.render.sections ?? []).filter(section => section.id !== id)
  return finish(next)
}

export function addMeasurement(project, measurement) {
  const { kind = 'distance', points = [], value = null } = measurement ?? {}
  if (!['distance', 'angle', 'area', 'elevation'].includes(kind)) throw new RangeError('Choose a measurement kind.')
  if (!Array.isArray(points) || points.length < 2) throw new RangeError('A measurement needs at least two points.')
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  next.render.measurements = [...(next.render.measurements ?? []), {
    id: `measure-${Date.now().toString(36)}`, kind,
    points: points.map(point => ({ x: round3(point.x), y: round3(point.y), z: round3(point.z) })),
    value: value == null ? null : round3(value), unit: 'm', saved: true
  }].slice(-20)
  return finish(next)
}

export function removeMeasurement(project, id) {
  const next = structuredClone(project)
  next.render = next.render ?? deriveRender(next)
  next.render.measurements = (next.render.measurements ?? []).filter(item => item.id !== id)
  return finish(next)
}

export function distance3d(a, b) {
  return round3(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))
}
