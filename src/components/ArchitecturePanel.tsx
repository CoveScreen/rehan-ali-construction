import { useState, type ReactNode } from 'react'
import type { AreaUnit, DesignFloor, DesignProject, LengthUnit } from '../types'
import {
  DIM_STYLES,
  DOOR_TYPES,
  DRAFT_LAYERS,
  FIXTURE_LIBRARY,
  FURNITURE_LIBRARY,
  MATERIALS,
  ROOF_TYPES,
  ROOM_RULES,
  SNAP_MODES,
  WINDOW_TYPES,
  addLift,
  addRamp,
  addRoofOpening,
  addStair,
  applyFinishToRoom,
  archIssues,
  archToDxf,
  archToGltfScene,
  archToIfcHook,
  estimatedArchTriangles,
  exportHookSummary,
  finishScheduleCsv,
  mergeRooms,
  removeArchRoom,
  removeFixture,
  removeFurniture,
  removeHostedOpening,
  removeLift,
  removeRamp,
  removeRoofOpening,
  removeStair,
  scheduleCsv,
  setArchRoof,
  splitRoomPolygon,
  updateArchRoom,
  updateDraft,
  updateFurniture,
  updateScheduleCell,
  updateStair,
  updateWall,
  formatArea,
  formatLength,
  wallLength
} from '../design-model.mjs'
import type { Selection } from './FloorPlanEditor'

type Props = {
  project: DesignProject
  floor: DesignFloor
  selection: Selection
  onSelect: (selection: Selection) => void
  onCommit: (action: (project: DesignProject) => DesignProject, label: string) => void
  onApply: (next: DesignProject, label: string) => void
  onDownload: (filename: string, content: string, mime: string) => void
  onError: (message: string) => void
  lengthUnit: LengthUnit
  areaUnit: AreaUnit
  wallKind: 'interior' | 'exterior'
  onWallKindChange: (kind: 'interior' | 'exterior') => void
  furnitureType: string
  onFurnitureTypeChange: (type: string) => void
  fixtureType: string
  onFixtureTypeChange: (type: string) => void
}

const tabs = [
  { id: 'walls', label: 'Walls' },
  { id: 'rooms', label: 'Rooms' },
  { id: 'openings', label: 'Doors & windows' },
  { id: 'stairs', label: 'Stairs & lifts' },
  { id: 'roof', label: 'Roof' },
  { id: 'finishes', label: 'Finishes' },
  { id: 'furniture', label: 'Furniture' },
  { id: 'levels', label: 'Levels' },
  { id: 'draft', label: 'Drafting' },
  { id: 'checks', label: 'Checks' },
  { id: 'export', label: 'Export' }
] as const

type TabId = (typeof tabs)[number]['id']

function fileBase(project: DesignProject) {
  return project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project'
}

function wallHeading(wall: { id: string; kind: string; leanAngle?: number; groupId?: string }) {
  if (wall.kind === 'exterior') {
    const side = wall.id.startsWith('exterior-') ? wall.id.slice('exterior-'.length) : ''
    return side ? `${side.charAt(0).toUpperCase()}${side.slice(1)} exterior wall` : 'Exterior wall'
  }
  const label = wall.kind === 'interior' ? 'Interior partition' : `${wall.kind.charAt(0).toUpperCase()}${wall.kind.slice(1)} wall`
  if (wall.groupId) return `${label} · stacked`
  if (wall.leanAngle) return `${label} · slanted`
  return label
}

function NumberField({ label, value, onChange, step = 0.01, min, max }: {
  label: string
  value: number
  onChange: (value: number) => void
  step?: number
  min?: number
  max?: number
}) {
  return <label className="arch-field">
    <span>{label}</span>
    <input
      type="number"
      value={Number.isFinite(value) ? value : 0}
      step={step}
      min={min}
      max={max}
      onChange={event => {
        const next = Number(event.target.value)
        if (Number.isFinite(next)) onChange(next)
      }}
    />
  </label>
}

function SelectField({ label, value, onChange, options, children }: {
  label: string
  value: string
  onChange: (value: string) => void
  options?: Array<{ value: string; label: string }>
  children?: ReactNode
}) {
  return <label className="arch-field">
    <span>{label}</span>
    <select value={value} onChange={event => onChange(event.target.value)}>
      {options ? options.map(option => <option key={option.value} value={option.value}>{option.label}</option>) : children}
    </select>
  </label>
}

export default function ArchitecturePanel({
  project,
  floor,
  selection,
  onSelect,
  onCommit,
  onApply,
  onDownload,
  onError,
  lengthUnit,
  areaUnit,
  wallKind,
  onWallKindChange,
  furnitureType,
  onFurnitureTypeChange,
  fixtureType,
  onFixtureTypeChange
}: Props) {
  const [tab, setTab] = useState<TabId>('walls')
  const arch = project.arch
  if (!arch) return null
  const base = fileBase(project)
  const floorWalls = arch.walls.filter(wall => wall.floorId === floor.id)
  const floorRooms = arch.rooms.filter(room => room.floorId === floor.id)
  const floorOpenings = arch.openings.filter(opening => opening.floorId === floor.id)
  const selectedWall = selection?.kind === 'wall' ? arch.walls.find(wall => wall.id === selection.id) : undefined
  const selectedRoom = selection?.kind === 'room' ? arch.rooms.find(room => room.id === selection.id) : undefined
  const selectedOpening = selection?.kind === 'opening' ? arch.openings.find(opening => opening.id === selection.id) : undefined
  const floorIndex = project.building.floors.findIndex(item => item.id === floor.id)
  const nextFloor = project.building.floors[floorIndex + 1]
  const roof = arch.roofs?.[0]
  const issues = archIssues(project)
  const hooks = exportHookSummary(project)

  const editSchedule = async (kind: string, id: string, field: string, value: string | number) => {
    try {
      const next = await updateScheduleCell(project, kind, id, field, value)
      onApply(next, `edit ${kind} ${field}`)
    } catch (error) {
      onError(error instanceof Error ? error.message : 'That schedule edit could not be applied.')
    }
  }

  return <section className="architecture-panel" aria-label="Architectural model panels">
    <div className="arch-tabs" role="tablist" aria-label="Architectural model sections">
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
      {tab === 'walls' && <>
        <div className="arch-section-head"><strong>Walls on {floor.name}</strong><span>{floorWalls.length} walls</span></div>
        <SelectField
          label="New wall type"
          value={wallKind}
          onChange={value => onWallKindChange(value === 'exterior' ? 'exterior' : 'interior')}
          options={[{ value: 'interior', label: 'Interior partition' }, { value: 'exterior', label: 'Exterior wall' }]}
        />
        <p className="arch-hint">Choose the Wall tool, click corners, then double-click or press Enter. Snap and ortho lock keep corners clean. Walls join with L, T or X junctions automatically.</p>
        <ul className="arch-list">
          {floorWalls.map(wall => <li key={wall.id}>
            <button type="button" className={selection?.kind === 'wall' && selection.id === wall.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'wall', id: wall.id })}>
              <span>{wallHeading(wall)}</span>
              <small>{formatLength(wallLength(wall), lengthUnit)} · {Math.round(wall.thickness * 1000)} mm</small>
            </button>
          </li>)}
        </ul>
        {selectedWall && <div className="arch-card">
          <div className="arch-section-head"><strong>Selected wall</strong><span>{selectedWall.origin === 'drawn' ? 'drawn' : 'from plan'}</span></div>
          <NumberField label="Thickness (m)" value={selectedWall.thickness} min={0.075} max={0.5} onChange={value => onCommit(current => updateWall(current, selectedWall.id, { thickness: value }), 'change wall thickness')} />
          <NumberField label="Height (m)" value={selectedWall.height} min={0.4} max={8} onChange={value => onCommit(current => updateWall(current, selectedWall.id, { height: value }), 'change wall height')} />
          <SelectField label="Wall type" value={selectedWall.kind} onChange={value => onCommit(current => updateWall(current, selectedWall.id, { kind: value }), 'change wall type')} options={[
            { value: 'exterior', label: 'Exterior' }, { value: 'interior', label: 'Interior' },
            { value: 'party', label: 'Party wall' }, { value: 'curtain', label: 'Curtain wall' },
            { value: 'parapet', label: 'Parapet' }, { value: 'half-wall', label: 'Half wall' }
          ]} />
          <label className="arch-field">
            <span>Stack group (same walls above)</span>
            <input value={selectedWall.groupId ?? ''} placeholder="optional group" onChange={event => onCommit(current => updateWall(current, selectedWall.id, { groupId: event.target.value || undefined }), 'group wall across storeys')} />
          </label>
          <p className="arch-hint">Walls with the same group stack across floors. Slanted walls use a lean angle; they are schematic until engineered.</p>
        </div>}
      </>}

      {tab === 'rooms' && <>
        <div className="arch-section-head"><strong>Spaces on {floor.name}</strong><span>{floorRooms.length} rooms</span></div>
        <p className="arch-hint">Areas are measured to finished wall faces. The plan label shows the same net figure used in schedules and the estimate.</p>
        <ul className="arch-list">
          {floorRooms.map(room => <li key={room.id}>
            <button type="button" className={selection?.kind === 'room' && selection.id === room.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'room', id: room.id })}>
              <span>{room.number ? `${room.number} · ` : ''}{room.name}</span>
              <small>{formatArea(room.netArea, areaUnit)} net · {room.type}</small>
            </button>
          </li>)}
        </ul>
        {selectedRoom && <div className="arch-card">
          <div className="arch-section-head"><strong>Selected space</strong><span>{formatArea(selectedRoom.netArea, areaUnit)}</span></div>
          <label className="arch-field"><span>Name</span><input value={selectedRoom.name} onChange={event => onCommit(current => updateArchRoom(current, selectedRoom.id, { name: event.target.value }), `rename ${selectedRoom.name}`)} /></label>
          <label className="arch-field"><span>Room number</span><input value={selectedRoom.number ?? ''} onChange={event => onCommit(current => updateArchRoom(current, selectedRoom.id, { number: event.target.value }), 'change room number')} /></label>
          <SelectField label="Room type" value={selectedRoom.type} onChange={value => onCommit(current => updateArchRoom(current, selectedRoom.id, { type: value }), 'change room type')} options={Object.entries(ROOM_RULES).map(([id, rule]) => ({ value: id, label: rule.label }))} />
          <NumberField label="False ceiling drop (m)" value={selectedRoom.falseCeiling} min={0} max={1.2} onChange={value => onCommit(current => updateArchRoom(current, selectedRoom.id, { falseCeiling: value }), 'change ceiling height')} />
          <p className="arch-hint">{selectedRoom.areaBasis ?? 'Net internal area to finished wall faces.'}</p>
          <div className="arch-button-row">
            <button type="button" className="secondary-button" onClick={() => onCommit(current => splitRoomPolygon(current, selectedRoom.id, 'x', selectedRoom.centroid.x), `split ${selectedRoom.name}`)}>Split left / right</button>
            <button type="button" className="secondary-button" onClick={() => onCommit(current => splitRoomPolygon(current, selectedRoom.id, 'z', selectedRoom.centroid.z), `split ${selectedRoom.name}`)}>Split top / bottom</button>
            <button type="button" className="secondary-button" disabled={floorRooms.length < 2} onClick={() => {
              const other = floorRooms.find(room => room.id !== selectedRoom.id)
              if (other) onCommit(current => mergeRooms(current, [selectedRoom.id, other.id]), 'merge rooms')
            }}>Merge with first room</button>
            <button type="button" className="danger-button" onClick={() => onCommit(current => removeArchRoom(current, selectedRoom.id), `remove ${selectedRoom.name}`)}>Delete room</button>
          </div>
          <p className="arch-hint">Type: {ROOM_RULES[selectedRoom.type as keyof typeof ROOM_RULES]?.label ?? selectedRoom.type}. Wet rooms carry their fixture defaults and tiled wall guidance.</p>
        </div>}
      </>}

      {tab === 'openings' && <>
        <div className="arch-section-head"><strong>Door schedule</strong><span>{floorOpenings.filter(item => item.kind === 'door').length} doors</span></div>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Doors keep their mark when other openings are deleted.</caption>
          <thead><tr><th>Mark</th><th>Type</th><th>Width</th><th>Height</th><th>Hand</th></tr></thead>
          <tbody>
            {floorOpenings.filter(item => item.kind === 'door').map(opening => <tr key={opening.id} className={selectedOpening?.id === opening.id ? 'selected-row' : ''} onClick={() => onSelect({ kind: 'opening', id: opening.id })}>
              <td><button type="button" className="link-button" onClick={() => onSelect({ kind: 'opening', id: opening.id })}>{opening.mark}</button></td>
              <td><select value={opening.doorType ?? 'single-flush'} onChange={event => editSchedule('doors', opening.id, 'type', event.target.value)}>
                {DOOR_TYPES.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
              </select></td>
              <td><input type="number" step="0.05" value={opening.width} onChange={event => editSchedule('doors', opening.id, 'width', event.target.value)} /></td>
              <td><input type="number" step="0.05" value={opening.height} onChange={event => editSchedule('doors', opening.id, 'height', event.target.value)} /></td>
              <td>{opening.hand}</td>
            </tr>)}
          </tbody>
        </table></div>
        <div className="arch-section-head"><strong>Window schedule</strong><span>{floorOpenings.filter(item => item.kind === 'window').length} windows</span></div>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Editing a cell changes the model and the estimate.</caption>
          <thead><tr><th>Mark</th><th>Type</th><th>Width</th><th>Height</th><th>Sill</th></tr></thead>
          <tbody>
            {floorOpenings.filter(item => item.kind === 'window').map(opening => <tr key={opening.id} className={selectedOpening?.id === opening.id ? 'selected-row' : ''}>
              <td><button type="button" className="link-button" onClick={() => onSelect({ kind: 'opening', id: opening.id })}>{opening.mark}</button></td>
              <td><select value={opening.windowType ?? 'casement'} onChange={event => editSchedule('windows', opening.id, 'type', event.target.value)}>
                {WINDOW_TYPES.map(type => <option key={type.id} value={type.id}>{type.name}</option>)}
              </select></td>
              <td><input type="number" step="0.05" value={opening.width} onChange={event => editSchedule('windows', opening.id, 'width', event.target.value)} /></td>
              <td><input type="number" step="0.05" value={opening.height} onChange={event => editSchedule('windows', opening.id, 'height', event.target.value)} /></td>
              <td><input type="number" step="0.05" value={opening.sill} onChange={event => editSchedule('windows', opening.id, 'sill', event.target.value)} /></td>
            </tr>)}
          </tbody>
        </table></div>
        {selectedOpening && <div className="arch-button-row">
          <span className="arch-hint">Hosted on {selectedOpening.hostWallId}. {arch.walls.some(wall => wall.id === selectedOpening.hostWallId) ? '' : 'The host wall is missing; the mark is kept.'}</span>
          <button type="button" className="danger-button" onClick={() => onCommit(current => removeHostedOpening(current, selectedOpening.id), `remove ${selectedOpening.mark}`)}>Delete {selectedOpening.mark}</button>
        </div>}
      </>}

      {tab === 'stairs' && <>
        <div className="arch-section-head"><strong>Stairs</strong><span>{arch.stairs.length}</span></div>
        {nextFloor && <button type="button" className="secondary-button" onClick={() => onCommit(current => addStair(current, floor.id, nextFloor.id, {}), 'add stair')}>Add stair to {nextFloor.name}</button>}
        <ul className="arch-list">
          {arch.stairs.map(stair => <li key={stair.id} className="arch-card compact">
            <strong>Stair {stair.fromFloorId === floor.id ? 'from this floor' : ''}</strong>
            <small>{stair.risers} risers · {Math.round(stair.riserHeight * 1000)} mm rise · {Math.round(stair.going * 1000)} mm going · 2R+G {Math.round((2 * stair.riserHeight + stair.going) * 1000)} mm</small>
            <small>{stair.notes?.[0] ?? 'Schematic only — not engineered.'}</small>
            <div className="arch-button-row">
              <NumberField label="Going (m)" value={stair.going} min={0.22} max={0.32} onChange={value => onCommit(current => updateStair(current, stair.id, { going: value }), 'change stair going')} />
              <NumberField label="Width (m)" value={stair.width} min={0.8} max={2.4} onChange={value => onCommit(current => updateStair(current, stair.id, { width: value }), 'change stair width')} />
              <button type="button" className="danger-button" onClick={() => onCommit(current => removeStair(current, stair.id), 'remove stair')}>Delete</button>
            </div>
          </li>)}
        </ul>
        <p className="arch-hint">Plan cut convention: treads below 1.0 m are solid, above are dashed. The floor opening keeps a 50 mm margin. Schematic only — not engineered.</p>
        <div className="arch-section-head"><strong>Ramps</strong><span>{arch.ramps.length}</span></div>
        {nextFloor && <button type="button" className="secondary-button" onClick={() => onCommit(current => addRamp(current, floor.id, nextFloor.id, {}), 'add ramp')}>Add 1:12 ramp concept</button>}
        <ul className="arch-list">
          {arch.ramps.map(ramp => <li key={ramp.id} className="arch-card compact">
            <small>1:{Math.round(1 / ramp.slope)} · {formatLength(ramp.run, lengthUnit)} run · {formatLength(ramp.width, lengthUnit)} wide</small>
            <small>{ramp.notes?.[1] ?? 'Schematic only — not engineered.'}</small>
            <button type="button" className="danger-button" onClick={() => onCommit(current => removeRamp(current, ramp.id), 'remove ramp')}>Delete</button>
          </li>)}
        </ul>
        <div className="arch-section-head"><strong>Lifts</strong><span>{arch.lifts.length}</span></div>
        <button type="button" className="secondary-button" onClick={() => onCommit(current => addLift(current, floor.id, {}), 'add lift shaft')}>Add schematic lift shaft</button>
        <ul className="arch-list">
          {arch.lifts.map(lift => <li key={lift.id} className="arch-card compact">
            <small>{formatLength(lift.width, lengthUnit)} × {formatLength(lift.depth, lengthUnit)} shaft · {lift.stops.length} stops</small>
            <small>{lift.notes?.[0]}</small>
            <button type="button" className="danger-button" onClick={() => onCommit(current => removeLift(current, lift.id), 'remove lift')}>Delete</button>
          </li>)}
        </ul>
      </>}

      {tab === 'roof' && roof && <>
        <div className="arch-section-head"><strong>Roof</strong><span>{roof.type}</span></div>
        <SelectField label="Roof type" value={roof.type} onChange={value => onCommit(current => setArchRoof(current, { type: value }), 'change roof type')} options={ROOF_TYPES.map(type => ({ value: type, label: type }))} />
        <NumberField label="Pitch (°)" value={roof.pitch} min={0} max={70} step={1} onChange={value => onCommit(current => setArchRoof(current, { pitch: value }), 'change roof pitch')} />
        <SelectField label="Ridge direction" value={roof.ridgeDirection} onChange={value => onCommit(current => setArchRoof(current, { ridgeDirection: value }), 'change ridge direction')} options={[{ value: 'x', label: 'Along width' }, { value: 'z', label: 'Along depth' }]} />
        <div className="arch-grid-2">
          {(['north', 'south', 'east', 'west'] as const).map(side => <NumberField key={side} label={`${side} overhang`} value={roof.overhang[side] ?? 0.35} min={0} max={1.5} onChange={value => onCommit(current => setArchRoof(current, { overhang: { ...roof.overhang, [side]: value } }), `change ${side} overhang`)} />)}
        </div>
        <NumberField label="Parapet height (m)" value={roof.parapetHeight} min={0} max={1.5} onChange={value => onCommit(current => setArchRoof(current, { parapetHeight: value }), 'change parapet height')} />
        <p className="arch-hint">Roof planes are schematic. Trusses, gutters, downpipes and drains are markers, not engineered details.</p>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => onCommit(current => addRoofOpening(current, { x: current.building.width / 2, z: current.building.depth / 2, kind: 'skylight' }), 'add skylight')}>Add skylight</button>
        </div>
        <ul className="arch-list">
          {(roof.openings ?? []).map(opening => <li key={opening.id} className="arch-card compact">
            <small>{opening.kind} · {formatLength(opening.width, lengthUnit)} × {formatLength(opening.depth, lengthUnit)}</small>
            <button type="button" className="danger-button" onClick={() => onCommit(current => removeRoofOpening(current, opening.id), 'remove roof opening')}>Delete</button>
          </li>)}
        </ul>
        <small className="arch-hint">{roof.planes.length} roof planes · {(roof.drains ?? []).length} drain markers · {(roof.gutters ?? []).length} gutters</small>
      </>}

      {tab === 'finishes' && <>
        <div className="arch-section-head"><strong>Per-surface finishes</strong><span>{arch.finishes.length} surfaces</span></div>
        <p className="arch-hint">Each room floor, ceiling, wall face, skirting, soffit and roof top is finished separately. Finish quantities flow to the estimate and CSV.</p>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Finish schedule by surface</caption>
          <thead><tr><th>Surface</th><th>Room</th><th>Material</th><th>Area</th></tr></thead>
          <tbody>
            {arch.finishes.filter(finish => !finish.roomId || floorRooms.some(room => room.id === finish.roomId)).map(finish => <tr key={finish.id}>
              <td>{finish.kind}{finish.side ? ` · ${finish.side}` : ''}</td>
              <td>{arch.rooms.find(room => room.id === finish.roomId)?.name ?? '—'}</td>
              <td><select value={finish.materialId} onChange={event => editSchedule('finishes', finish.id, 'material', event.target.value)}>
                {Object.values(MATERIALS).filter(material => ['finish', 'flooring', 'roofing'].includes(material.category)).map(material => <option key={material.id} value={material.id}>{material.name}</option>)}
              </select></td>
              <td>{formatArea(finish.area, areaUnit)}</td>
            </tr>)}
          </tbody>
        </table></div>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-finishes.csv`, finishScheduleCsv(project), 'text/csv')}>Download finishes CSV</button>
        </div>
        {selectedRoom && <div className="arch-card">
          <strong>Apply to {selectedRoom.name}</strong>
          <div className="arch-button-row">
            {(['tile', 'timber', 'terrazzo'] as const).map(material => <button key={material} type="button" className="secondary-button" onClick={() => onCommit(current => applyFinishToRoom(current, selectedRoom.id, 'floor', material), `finish ${selectedRoom.name} floor`)}>{material}</button>)}
          </div>
        </div>}
      </>}

      {tab === 'furniture' && <>
        <div className="arch-section-head"><strong>Furniture and fixtures</strong><span>{arch.furniture.length + arch.fixtures.length}</span></div>
        <SelectField label="Furniture for the next click" value={furnitureType} onChange={onFurnitureTypeChange} options={Object.entries(FURNITURE_LIBRARY).map(([id, item]) => ({ value: id, label: item.name }))} />
        <SelectField label="Fixture for the next click" value={fixtureType} onChange={onFixtureTypeChange} options={Object.entries(FIXTURE_LIBRARY).map(([id, item]) => ({ value: id, label: item.name }))} />
        <p className="arch-hint">Choose the Furniture or Fixture tool, then click inside a room. Furniture adds fewer than 50k triangles per item to the scene budget.</p>
        <ul className="arch-list">
          {arch.furniture.filter(item => item.roomId && floorRooms.some(room => room.id === item.roomId)).map(item => <li key={item.id}>
            <button type="button" className={selection?.kind === 'furniture' && selection.id === item.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'furniture', id: item.id })}>
              <span>{FURNITURE_LIBRARY[item.type]?.name ?? item.type}</span>
              <small>{arch.rooms.find(room => room.id === item.roomId)?.name ?? 'Unassigned'} · {formatLength(item.width, lengthUnit)} wide</small>
            </button>
            <div className="arch-inline-actions">
              <NumberField label="Width" value={item.width} min={0.1} max={4} onChange={value => onCommit(current => updateFurniture(current, item.id, { width: value }), 'resize furniture')} />
              <button type="button" className="danger-button" onClick={() => onCommit(current => removeFurniture(current, item.id), 'remove furniture')}>Delete</button>
            </div>
          </li>)}
          {arch.fixtures.filter(item => item.roomId && floorRooms.some(room => room.id === item.roomId)).map(item => <li key={item.id}>
            <button type="button" className={selection?.kind === 'fixture' && selection.id === item.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'fixture', id: item.id })}>
              <span>{FIXTURE_LIBRARY[item.type]?.name ?? item.type}</span>
              <small>{arch.rooms.find(room => room.id === item.roomId)?.name ?? 'Unassigned'} · wet wall</small>
            </button>
            <div className="arch-inline-actions">
              <button type="button" className="danger-button" onClick={() => onCommit(current => removeFixture(current, item.id), 'remove fixture')}>Delete</button>
            </div>
          </li>)}
        </ul>
      </>}

      {tab === 'levels' && <>
        <div className="arch-section-head"><strong>Levels and slabs</strong><span>{arch.levels.length}</span></div>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Storey heights drive walls, stairs and the estimate.</caption>
          <thead><tr><th>Level</th><th>Elevation</th><th>Height</th><th>Plan cut</th></tr></thead>
          <tbody>{arch.levels.map(level => <tr key={level.id}>
            <td>{level.name}</td>
            <td>{formatLength(level.elevation, lengthUnit)}</td>
            <td>{formatLength(level.floorHeight, lengthUnit)}</td>
            <td>{formatLength(level.planCut, lengthUnit)}</td>
          </tr>)}</tbody>
        </table></div>
        <div className="arch-section-head"><strong>Slabs</strong><span>{arch.slabs.length}</span></div>
        <ul className="arch-list">
          {arch.slabs.map(slab => <li key={slab.id} className="arch-card compact">
            <small>{project.building.floors.find(item => item.id === slab.floorId)?.name ?? slab.floorId} · {Math.round(slab.thickness * 1000)} mm · {slab.holes.length} openings</small>
          </li>)}
        </ul>
      </>}

      {tab === 'draft' && <>
        <div className="arch-section-head"><strong>Drawing layers</strong><span>{DRAFT_LAYERS.filter(layer => arch.draft.visibleLayers[layer.id] !== false).length} visible</span></div>
        <div className="arch-toggle-list">
          {DRAFT_LAYERS.map(layer => <label key={layer.id} className="arch-toggle">
            <input type="checkbox" checked={arch.draft.visibleLayers[layer.id] !== false} onChange={event => onCommit(current => updateDraft(current, { visibleLayers: { ...arch.draft.visibleLayers, [layer.id]: event.target.checked } }), `toggle ${layer.id}`)} />
            <span>{layer.id} · {layer.name}</span>
          </label>)}
        </div>
        <SelectField label="Active layer" value={arch.draft.activeLayer} onChange={value => onCommit(current => updateDraft(current, { activeLayer: value }), 'change active layer')} options={DRAFT_LAYERS.map(layer => ({ value: layer.id, label: layer.id }))} />
        <SelectField label="Dimension style" value={arch.draft.dimensionStyle} onChange={value => onCommit(current => updateDraft(current, { dimensionStyle: value }), 'change dimension style')} options={Object.entries(DIM_STYLES).map(([id, style]) => ({ value: id, label: `${id} · ${style.unit}` }))} />
        <div className="arch-section-head"><strong>Snaps</strong><span>{arch.draft.snapModes.length} active</span></div>
        <div className="arch-toggle-list">
          {SNAP_MODES.map(mode => <label key={mode} className="arch-toggle">
            <input type="checkbox" checked={arch.draft.snapModes.includes(mode)} onChange={event => onCommit(current => updateDraft(current, { snapModes: event.target.checked ? [...arch.draft.snapModes, mode] : arch.draft.snapModes.filter(item => item !== mode) }), `toggle ${mode} snap`)} />
            <span>{mode}</span>
          </label>)}
        </div>
        <div className="arch-grid-2">
          <label className="arch-toggle"><input type="checkbox" checked={arch.draft.ortho} onChange={event => onCommit(current => updateDraft(current, { ortho: event.target.checked }), 'toggle ortho lock')} /><span>Ortho lock</span></label>
          <label className="arch-toggle"><input type="checkbox" checked={arch.draft.polar} onChange={event => onCommit(current => updateDraft(current, { polar: event.target.checked }), 'toggle polar lock')} /><span>Polar lock</span></label>
        </div>
        <NumberField label="Grid size (m)" value={arch.draft.gridSize} min={0.05} max={1} onChange={value => onCommit(current => updateDraft(current, { gridSize: value }), 'change grid size')} />
        <p className="arch-hint">Click and window selection, trim, offset, mirror and copy are drafting aids. Snap points include endpoints, midpoints, centres, intersections, perpendicular and nearest.</p>
      </>}

      {tab === 'checks' && <>
        <div className="arch-section-head"><strong>Architectural checks</strong><span>{issues.length} items</span></div>
        <p className="arch-hint">These checks cover walls, rooms, openings, stairs, roof and finishes. They are not a compliance certificate.</p>
        {issues.length === 0 ? <p className="arch-empty">No architectural issues found. Keep checking structure, services and approvals elsewhere.</p> : <ul className="arch-issues">
          {issues.map((issue, index) => <li key={`${issue.code}-${index}`} className={`arch-issue ${issue.severity}`}>
            <strong>{issue.severity === 'error' ? 'Must fix' : 'Check'} · {issue.code}</strong>
            <span>{issue.message}</span>
            <small>{issue.fix}</small>
          </li>)}
        </ul>}
      </>}

      {tab === 'export' && <>
        <div className="arch-section-head"><strong>Export hooks</strong><span>schematic model</span></div>
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-plan.dxf`, archToDxf(project), 'application/dxf')}>DXF drawing</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-model.ifc`, archToIfcHook(project), 'application/x-step')}>IFC hook</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-scene.gltf.json`, JSON.stringify(archToGltfScene(project), null, 2), 'application/json')}>glTF scene hook</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-doors.csv`, scheduleCsv(project, 'doors'), 'text/csv')}>Doors CSV</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-windows.csv`, scheduleCsv(project, 'windows'), 'text/csv')}>Windows CSV</button>
        </div>
        <ul className="arch-list">
          <li className="arch-card compact"><strong>DXF</strong><small>{hooks.dxf.note}</small></li>
          <li className="arch-card compact"><strong>IFC</strong><small>{hooks.ifc.note}</small></li>
          <li className="arch-card compact"><strong>glTF</strong><small>{hooks.gltf.note} Estimated {estimatedArchTriangles(arch)} triangles.</small></li>
          <li className="arch-card compact"><strong>Finishes CSV</strong><small>{hooks.finishesCsv.note}</small></li>
        </ul>
        <small className="arch-hint">DXF is a real R12 ASCII drawing. IFC and glTF are hooks for a certified exporter: they carry names, element types and geometry, not a certified file.</small>
      </>}
    </div>
  </section>
}
