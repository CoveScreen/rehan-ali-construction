import { useState, type ReactNode } from 'react'
import type { DesignFloor, DesignProject } from '../types'
import {
  CLIMATE_PRESETS, DRAINAGE_TYPES, GAS_TYPES, LIVE_LOAD_PRESETS, PLUMBING_FIXTURE_TYPES,
  SEISMIC_ZONES, SHAFT_TYPES, STRUCT_DISCLAIMER, VOLTAGE_PRESETS, WATER_SUPPLY_TYPES,
  addDuct, addElectricalDevice, addShaft, cutShaftOpenings, mepScheduleCsv, mepSchedules,
  mepSummary, mepToDxf, mepToGltfScene, mepToIfcHook, removeElectricalDevice, removeFireDevice,
  removeGasAppliance, removeHvacUnit, removeManhole, removePipe, removePlumbingFixture,
  removeShaft, resetMepEdits, setMepSettings, toggleMepSystem, updateCircuit,
  updateElectricalDevice, updateGasAppliance, updateHvacUnit, updateManhole, updatePanel,
  updatePipe, updatePlumbingFixture, updateShaft, updateSolar, updateTank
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
  { id: 'electrical', label: 'Electrical' },
  { id: 'lighting', label: 'Lighting' },
  { id: 'water', label: 'Water' },
  { id: 'drainage', label: 'Drainage' },
  { id: 'hvac', label: 'HVAC' },
  { id: 'gas', label: 'Gas' },
  { id: 'fire', label: 'Fire' },
  { id: 'solar', label: 'Solar' },
  { id: 'shafts', label: 'Shafts' },
  { id: 'schedules', label: 'Schedules' },
  { id: 'export', label: 'Export' }
] as const

type TabId = (typeof tabs)[number]['id']

const TARGET_LUX: Record<string, number> = {
  living: 150, kitchen: 300, bedroom: 100, bathroom: 200, hall: 100, office: 300, storage: 50, other: 100
}

function fileBase(project: DesignProject) {
  return project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project'
}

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
    <input type="number" value={value == null ? '' : value} step={step} min={min} max={max}
      onChange={event => {
        if (event.target.value === '') return
        const next = Number(event.target.value)
        if (Number.isFinite(next)) onChange(next)
      }} />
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
  return <div className="arch-card"><SectionHead title={title} meta={meta} />{children}</div>
}

function StatusTag({ status }: { status?: string }) {
  const value = status ?? 'NOT CHECKED'
  const kind = value === 'OK' || value === 'PASS' ? 'ok' : value === 'WARN' ? 'warn' : value === 'FAIL' ? 'fail' : value === 'SCHEMATIC' ? 'schematic' : 'na'
  return <span className={`mep-status ${kind}`}>{value}</span>
}

export default function MepPanel({ project, floor, selection, onSelect, onCommit, onDownload, onError }: Props) {
  const [tab, setTab] = useState<TabId>('setup')
  const mep = project.mep
  if (!mep) return null
  const settings = mep.settings
  const summary = mepSummary(project)
  const base = fileBase(project)
  const selectedId = selection?.kind === 'mep' ? selection.id : null
  const selectedDevice = selectedId ? mep.electrical.devices.find(item => item.id === selectedId) : undefined
  const selectedFixture = selectedId ? mep.plumbing.fixtures.find(item => item.id === selectedId) : undefined
  const selectedPipe = selectedId ? mep.plumbing.pipes.find(item => item.id === selectedId) : undefined
  const selectedManhole = selectedId ? mep.plumbing.manholes.find(item => item.id === selectedId) : undefined
  const selectedHvac = selectedId ? mep.hvac.equipment.find(item => item.id === selectedId) : undefined
  const selectedShaft = selectedId ? mep.shafts.find(item => item.id === selectedId) : undefined
  const change = (action: (project: DesignProject) => DesignProject, label: string) => {
    try { onCommit(action, label) } catch (error) { onError(error instanceof Error ? error.message : 'That edit could not be applied.') }
  }
  const counts = summary?.counts ?? {}
  const checkCounts = summary?.checks ?? { ok: 0, warn: 0, fail: 0, notChecked: 0, schematic: 0 }
  const roomName = (id?: string | null) => project.arch.rooms.find(room => room.id === id)?.name ?? '-'
  const roomsOnFloor = project.arch.rooms.filter(room => room.floorId === floor.id)
  const lightsByRoom = project.arch.rooms.map(room => {
    const lights = mep.electrical.devices.filter(device => device.roomId === room.id && ['light', 'fan'].includes(device.type))
    const lumens = lights.reduce((sum, device) => sum + device.watts * 100, 0) // 100 lm/W LED assumption
    const lux = room.netArea > 0 ? Math.round((lumens * 0.6 * 0.8) / room.netArea) : 0
    const target = TARGET_LUX[room.type] ?? 100
    const status = lux >= target ? 'OK' : lux >= target * 0.8 ? 'WARN' : 'FAIL'
    return { room, lights: lights.length, lumens, lux, target, status }
  })

  return <section className="architecture-panel mep-panel" aria-label="MEP model panels">
    <p className="struct-banner mep-banner" role="note">{mep.disclaimer}</p>
    <div className="arch-tabs" role="tablist" aria-label="MEP model sections">
      {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id}
        className={tab === item.id ? 'arch-tab active' : 'arch-tab'} onClick={() => setTab(item.id)}>{item.label}</button>)}
    </div>
    <div className="arch-panel-body">

      {tab === 'setup' && <>
        <SectionHead title="MEP settings" meta={settings.voltagePreset} />
        <div className="arch-grid-2">
          <SelectField label="Voltage / frequency" value={settings.voltagePreset} onChange={value => change(current => setMepSettings(current, { voltagePreset: value }), 'change the voltage preset')} options={VOLTAGE_PRESETS.map(preset => ({ value: preset.id, label: preset.label }))} />
          <SelectField label="Water supply" value={settings.waterSupply} onChange={value => change(current => setMepSettings(current, { waterSupply: value }), 'change the water supply')} options={WATER_SUPPLY_TYPES.map(type => ({ value: type.id, label: type.label }))} />
          <SelectField label="Drainage" value={settings.drainage} onChange={value => change(current => setMepSettings(current, { drainage: value }), 'change the drainage type')} options={DRAINAGE_TYPES.map(type => ({ value: type.id, label: type.label }))} />
          <SelectField label="Gas" value={settings.gasType} onChange={value => change(current => setMepSettings(current, { gasType: value }), 'change the gas type')} options={GAS_TYPES.map(type => ({ value: type.id, label: type.label }))} />
          <SelectField label="Climate (HVAC / solar)" value={settings.climate} onChange={value => change(current => setMepSettings(current, { climate: value }), 'change the climate preset')} options={CLIMATE_PRESETS.map(preset => ({ value: preset.id, label: preset.label }))} />
          <NumberField label="Occupants" value={settings.persons} min={1} max={50} step={1} onChange={value => change(current => setMepSettings(current, { persons: value }), 'change the occupant count')} />
          <NumberField label="Water storage (days)" value={settings.storageDays} min={0.5} max={7} step={0.5} onChange={value => change(current => setMepSettings(current, { storageDays: value }), 'change the water storage')} />
          <NumberField label="Solar fraction" value={settings.solarFraction} min={0} max={1} step={0.05} onChange={value => change(current => setMepSettings(current, { solarFraction: value }), 'change the solar fraction')} />
        </div>
        <SectionHead title="Systems" meta="toggle on/off" />
        <div className="arch-toggle-list">
          {[
            ['electrical', 'Electrical'], ['plumbing', 'Plumbing water'], ['drainage', 'Drainage'],
            ['hvac', 'HVAC'], ['gas', 'Gas'], ['fire', 'Fire detection'], ['solar', 'Solar'],
            ['treatment', 'Water treatment'], ['shafts', 'Service shafts']
          ].map(([id, label]) => <label key={id} className="arch-toggle">
            <input type="checkbox" checked={settings.systems[id] !== false} onChange={event => change(current => toggleMepSystem(current, id, event.target.checked), `${event.target.checked ? 'enable' : 'disable'} ${label}`)} />
            <span>{label}</span>
          </label>)}
        </div>
        <SectionHead title="Preliminary summary" meta="not engineered" />
        <ul className="struct-summary">
          <li><span>Electrical points</span><b>{counts.electricalDevices ?? 0}</b></li>
          <li><span>Circuits / boards</span><b>{counts.circuits ?? 0} / {counts.panels ?? 0}</b></li>
          <li><span>Plumbing fixtures</span><b>{counts.plumbingFixtures ?? 0}</b></li>
          <li><span>Pipes</span><b>{counts.pipes ?? 0}</b></li>
          <li><span>HVAC units</span><b>{counts.hvac ?? 0}</b></li>
          <li><span>Clashes</span><b>{counts.clashes ?? 0}</b></li>
          <li><span>Checks</span><b>{checkCounts.ok} OK · {checkCounts.warn} warn · {checkCounts.fail} fail · {checkCounts.schematic} schematic · {checkCounts.notChecked} not checked</b></li>
        </ul>
        <button type="button" className="danger-button" onClick={() => change(current => resetMepEdits(current), 'reset MEP edits')}>Reset all MEP edits</button>
      </>}

      {tab === 'electrical' && <>
        <SectionHead title="Electrical points" meta={`${mep.electrical.devices.length}`} />
        <button type="button" className="secondary-button" onClick={() => change(current => addElectricalDevice(current, 'light', { x: project.building.width / 2, z: project.building.depth / 2, floorId: floor.id }), 'add a light point')}>Add a light point in {floor.name}</button>
        <ul className="arch-list struct-list-scroll">
          {mep.electrical.devices.map(device => <li key={device.id}>
            <button type="button" className={selectedId === device.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: device.id })}>
              <span>{device.mark} · {device.label}</span>
              <small>{roomName(device.roomId)} · {Math.round(device.mountingHeight * 1000)} mm · {device.watts} W</small>
            </button>
          </li>)}
        </ul>
        {selectedDevice && <Card title={`${selectedDevice.mark} ${selectedDevice.label}`} meta={roomName(selectedDevice.roomId)}>
          <div className="arch-grid-2">
            <NumberField label="Load (W)" value={selectedDevice.watts} min={0} max={20000} onChange={value => change(current => updateElectricalDevice(current, selectedDevice.id, { watts: value }), 'change the device load')} />
            <NumberField label="Mounting height (m)" value={selectedDevice.mountingHeight} min={0.1} max={6} onChange={value => change(current => updateElectricalDevice(current, selectedDevice.id, { mountingHeight: value }), 'change the mounting height')} />
          </div>
          <button type="button" className="danger-button" onClick={() => change(current => removeElectricalDevice(current, selectedDevice.id), 'remove the device')}>Delete device</button>
        </Card>}
        <SectionHead title="Circuits" meta={`${mep.electrical.circuits.length}`} />
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <thead><tr><th>Circuit</th><th>Breaker A</th><th>Wire mm²</th><th>Load W</th><th>I A</th></tr></thead>
          <tbody>{mep.electrical.circuits.map(circuit => <tr key={circuit.id}>
            <td>{circuit.name}</td>
            <td><input type="number" value={circuit.breaker} onChange={event => { const value = Number(event.target.value); if (value > 0) change(current => updateCircuit(current, circuit.id, { breaker: value }), 'change the breaker') }} /></td>
            <td><input type="number" value={circuit.wire} step="0.5" onChange={event => { const value = Number(event.target.value); if (value > 0) change(current => updateCircuit(current, circuit.id, { wire: value }), 'change the wire size') }} /></td>
            <td>{circuit.diversifiedLoad}</td>
            <td>{circuit.current}</td>
          </tr>)}</tbody>
        </table></div>
        <SectionHead title="Distribution boards" meta={`${mep.electrical.panels.length}`} />
        <label className="arch-toggle"><input type="checkbox" checked={settings.voltageDropEnabled} onChange={event => change(current => setMepSettings(current, { voltageDropEnabled: event.target.checked }), event.target.checked ? 'enable the voltage-drop check' : 'disable the voltage-drop check')} /><span>Check voltage drop (copper ρ = {settings.resistivity} Ω·mm²/m)</span></label>
        <ul className="arch-list">
          {mep.electrical.panels.map(panel => <li key={panel.id} className="arch-card compact">
            <strong>{panel.name} · main {panel.mainBreaker} A</strong>
            <NumberField label="Main breaker (A)" value={panel.mainBreaker} min={6} max={400} onChange={value => change(current => updatePanel(current, panel.id, { mainBreaker: value }), 'change the main breaker')} />
          </li>)}
        </ul>
      </>}

      {tab === 'lighting' && <>
        <SectionHead title="Lighting estimate" meta="rough only" />
        <p className="arch-hint">lux = lumens × count × CU (0.6) × MF (0.8) / area. Lumens are estimated at 100 lm/W for LED. This is a rough estimate, not a lighting design.</p>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <thead><tr><th>Room</th><th>Area m²</th><th>Points</th><th>Lux est.</th><th>Target</th><th>Status</th></tr></thead>
          <tbody>{lightsByRoom.map(row => <tr key={row.room.id}>
            <td>{row.room.name}</td><td>{row.room.netArea}</td><td>{row.lights}</td>
            <td>{row.lux}</td><td>{row.target}</td><td><StatusTag status={row.status} /></td>
          </tr>)}</tbody>
        </table></div>
        <SectionHead title="Light points" meta={`${mep.electrical.devices.filter(device => device.type === 'light').length}`} />
        <ul className="arch-list struct-list-scroll">
          {mep.electrical.devices.filter(device => ['light', 'fan', 'exhaust'].includes(device.type)).map(device => <li key={device.id}>
            <button type="button" className={selectedId === device.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: device.id })}>
              <span>{device.mark} · {device.label}</span>
              <small>{roomName(device.roomId)} · {device.watts} W · {Math.round(device.mountingHeight * 1000)} mm</small>
            </button>
          </li>)}
        </ul>
      </>}

      {tab === 'water' && <>
        <SectionHead title="Water fixtures" meta={`${mep.plumbing.fixtures.length}`} />
        <ul className="arch-list struct-list-scroll">
          {mep.plumbing.fixtures.map(fixture => <li key={fixture.id}>
            <button type="button" className={selectedId === fixture.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: fixture.id })}>
              <span>{fixture.mark} · {fixture.label}</span>
              <small>{roomName(fixture.roomId)} · {fixture.fixtureUnits} FU · {fixture.hotCold} · {fixture.supplySize} mm</small>
            </button>
          </li>)}
        </ul>
        {selectedFixture && <Card title={`${selectedFixture.mark} ${selectedFixture.label}`} meta={roomName(selectedFixture.roomId)}>
          <div className="arch-grid-2">
            <NumberField label="Fixture units" value={selectedFixture.fixtureUnits} min={0} max={100} onChange={value => change(current => updatePlumbingFixture(current, selectedFixture.id, { fixtureUnits: value }), 'change the fixture units')} />
            <NumberField label="Supply size (mm)" value={selectedFixture.supplySize} min={15} max={50} step={5} onChange={value => change(current => updatePlumbingFixture(current, selectedFixture.id, { supplySize: value }), 'change the supply size')} />
          </div>
          <button type="button" className="danger-button" onClick={() => change(current => removePlumbingFixture(current, selectedFixture.id), 'remove the fixture')}>Delete fixture</button>
        </Card>}
        <SectionHead title="Tanks" meta={`${mep.plumbing.tanks.length}`} />
        <ul className="arch-list">
          {mep.plumbing.tanks.map(tank => <li key={tank.id} className="arch-card compact">
            <strong>{tank.mark} · {tank.type} · {tank.capacityL} L</strong>
            <small>{tank.width} × {tank.depth} × {tank.height} m at {tank.elevation} m</small>
            <NumberField label="Capacity (L)" value={tank.capacityL} min={100} max={100000} step={50} onChange={value => change(current => updateTank(current, tank.id, { capacityL: value }), 'change the tank capacity')} />
          </li>)}
        </ul>
        <SectionHead title="Supply pipes" meta={`${mep.plumbing.pipes.filter(pipe => pipe.system === 'cold' || pipe.system === 'hot').length}`} />
        <ul className="arch-list struct-list-scroll">
          {mep.plumbing.pipes.filter(pipe => pipe.system === 'cold' || pipe.system === 'hot').map(pipe => <li key={pipe.id}>
            <button type="button" className={selectedId === pipe.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: pipe.id })}>
              <span>{pipe.mark} · {pipe.system} water</span>
              <small>{pipe.diameter} mm · {pipe.material}</small>
            </button>
          </li>)}
        </ul>
        {selectedPipe && <Card title={`${selectedPipe.mark ?? selectedPipe.id}`} meta={selectedPipe.system}>
          <NumberField label="Diameter (mm)" value={selectedPipe.diameter} min={15} max={150} step={5} onChange={value => change(current => updatePipe(current, selectedPipe.id, { diameter: value }), 'change the pipe diameter')} />
          <button type="button" className="danger-button" onClick={() => change(current => removePipe(current, selectedPipe.id), 'remove the pipe')}>Delete pipe</button>
        </Card>}
      </>}

      {tab === 'drainage' && <>
        <SectionHead title="Drain pipes" meta={`${mep.plumbing.pipes.filter(pipe => ['soil', 'waste', 'vent'].includes(pipe.system)).length}`} />
        <p className="arch-hint">Slope presets: 100 mm soil 1:67 (1.5%), 75 mm waste 1:40 (2.5%), 100 mm storm 1:100 (1%). Negative slope is a failure.</p>
        <ul className="arch-list struct-list-scroll">
          {mep.plumbing.pipes.filter(pipe => ['soil', 'waste', 'vent'].includes(pipe.system)).map(pipe => <li key={pipe.id}>
            <button type="button" className={selectedId === pipe.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: pipe.id })}>
              <span>{pipe.mark} · {pipe.system}</span>
              <small>{pipe.diameter} mm · {pipe.slopePercent == null ? 'vertical' : `${pipe.slopePercent}%`}</small>
            </button>
          </li>)}
        </ul>
        {selectedPipe && selectedPipe.system !== 'cold' && selectedPipe.system !== 'hot' && <Card title={`${selectedPipe.mark ?? selectedPipe.id}`} meta={selectedPipe.system}>
          <NumberField label="Diameter (mm)" value={selectedPipe.diameter} min={15} max={150} step={5} onChange={value => change(current => updatePipe(current, selectedPipe.id, { diameter: value }), 'change the pipe diameter')} />
          <NumberField label="Slope (%)" value={selectedPipe.slopePercent} min={0} max={20} step={0.5} onChange={value => change(current => updatePipe(current, selectedPipe.id, { slopePercent: value }), 'change the pipe slope')} />
          <button type="button" className="danger-button" onClick={() => change(current => removePipe(current, selectedPipe.id), 'remove the pipe')}>Delete pipe</button>
        </Card>}
        <SectionHead title="Manholes" meta={`${mep.plumbing.manholes.length}`} />
        <ul className="arch-list">
          {mep.plumbing.manholes.map(manhole => <li key={manhole.id}>
            <button type="button" className={selectedId === manhole.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: manhole.id })}>
              <span>{manhole.mark} · {manhole.size} m</span>
              <small>in {manhole.invertIn} · out {manhole.invertOut} · depth {manhole.depth} m</small>
            </button>
          </li>)}
        </ul>
        {selectedManhole && <Card title={`Manhole ${selectedManhole.mark}`}>
          <div className="arch-grid-2">
            <NumberField label="Invert in (m)" value={selectedManhole.invertIn} step={0.05} onChange={value => change(current => updateManhole(current, selectedManhole.id, { invertIn: value }), 'change the invert level')} />
            <NumberField label="Invert out (m)" value={selectedManhole.invertOut} step={0.05} onChange={value => change(current => updateManhole(current, selectedManhole.id, { invertOut: value }), 'change the invert level')} />
          </div>
          <button type="button" className="danger-button" onClick={() => change(current => removeManhole(current, selectedManhole.id), 'remove the manhole')}>Delete manhole</button>
        </Card>}
        <SectionHead title="Floor drains" meta={`${mep.plumbing.drains.length}`} />
        <ul className="arch-list">
          {mep.plumbing.drains.map(drain => <li key={drain.id} className="arch-card compact"><strong>{roomName(drain.roomId)}</strong><small>{drain.diameter} mm · {drain.slopePercent}% fall to drain</small></li>)}
        </ul>
        {mep.plumbing.septic && <Card title="Septic tank (schematic)" meta="requires soil test">
          <p className="arch-hint">Suggested volume {String(mep.plumbing.septic.volumeL)} L. {String(mep.plumbing.septic.note ?? '')}</p>
        </Card>}
        <SectionHead title="Sewer connection" meta={`invert ${mep.plumbing.sewerConnection.invert} m`} />
        <p className="arch-hint">Connection at x {mep.plumbing.sewerConnection.x}, z {mep.plumbing.sewerConnection.z}. Confirm the municipal invert and line with the authority.</p>
      </>}

      {tab === 'hvac' && <>
        <SectionHead title="HVAC equipment" meta={`${mep.hvac.equipment.length}`} />
        <p className="arch-hint">Split AC capacity uses a rough rule: BTU = room area × climate factor. A heat-load calculation is required.</p>
        <ul className="arch-list struct-list-scroll">
          {mep.hvac.equipment.map(unit => <li key={unit.id}>
            <button type="button" className={selectedId === unit.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: unit.id })}>
              <span>{unit.mark} · {unit.type}</span>
              <small>{roomName(unit.roomId)} · {unit.capacityBtu} BTU · {unit.tons} ton</small>
            </button>
          </li>)}
        </ul>
        {selectedHvac && <Card title={`${selectedHvac.mark} ${selectedHvac.type}`} meta={roomName(selectedHvac.roomId)}>
          <NumberField label="Capacity (BTU/h)" value={selectedHvac.capacityBtu} min={1000} max={200000} step={500} onChange={value => change(current => updateHvacUnit(current, selectedHvac.id, { capacityBtu: value }), 'change the AC capacity')} />
          <button type="button" className="danger-button" onClick={() => change(current => removeHvacUnit(current, selectedHvac.id), 'remove the HVAC unit')}>Delete unit</button>
        </Card>}
        <SectionHead title="Ducts" meta={`${mep.hvac.ducts.length}`} />
        <button type="button" className="secondary-button" onClick={() => change(current => addDuct(current, { start: { x: 0.5, y: 2.6, z: project.building.depth / 2 }, end: { x: 4, y: 2.6, z: project.building.depth / 2 } }), 'add a duct')}>Add a supply duct</button>
        <ul className="arch-list">
          {mep.hvac.ducts.map(duct => <li key={duct.id} className="arch-card compact">
            <strong>{duct.mark ?? duct.id} · {duct.width}×{duct.height} m</strong>
            <small>{duct.cfm} CFM · {duct.material}</small>
          </li>)}
        </ul>
        <SectionHead title="Ventilation" meta="presets" />
        <ul className="arch-list">
          {mep.hvac.ventilation.map(item => <li key={String(item.id)} className="arch-card compact"><strong>{roomName(String(item.roomId))}</strong><small>{String(item.type)} · {String(item.cfm)} CFM · {String(item.note)}</small></li>)}
        </ul>
        <SectionHead title="Sleeves" meta={`${mep.hvac.sleeves.length}`} />
        <ul className="arch-list">
          {mep.hvac.sleeves.map(sleeve => <li key={sleeve.id} className="arch-card compact"><strong>{roomName(sleeve.roomId)}</strong><small>{sleeve.diameter} mm at {sleeve.elevation} m · firestop: {sleeve.firestop ? 'required' : 'no'}</small></li>)}
        </ul>
      </>}

      {tab === 'gas' && <>
        <SectionHead title="Gas appliances" meta={`${mep.gas.appliances.length}`} />
        <p className="arch-hint">Appliances carry typical inputs. Check the nameplate and use a licensed gas fitter.</p>
        <ul className="arch-list">
          {mep.gas.appliances.map(appliance => <li key={appliance.id} className="arch-card compact">
            <strong>{appliance.mark} · {appliance.label}</strong>
            <small>{roomName(appliance.roomId)} · {appliance.loadKw} kW · {appliance.loadMj} MJ/h</small>
            <div className="arch-inline-actions">
              <NumberField label="Input (kW)" value={appliance.loadKw} min={0.1} max={100} step={0.5} onChange={value => change(current => updateGasAppliance(current, appliance.id, { loadKw: value }), 'change the gas load')} />
              <button type="button" className="danger-button" onClick={() => change(current => removeGasAppliance(current, appliance.id), 'remove the gas appliance')}>Delete</button>
            </div>
          </li>)}
        </ul>
        <SectionHead title="Cylinder / supply" meta={settings.gasType} />
        {mep.gas.cylinder ? <p className="arch-hint">
          LPG {String(mep.gas.cylinder.cylinders)} × {String(mep.gas.cylinder.capacityKg)} kg at x {String(mep.gas.cylinder.x)}, z {String(mep.gas.cylinder.z)}
          {mep.gas.cylinder.insideBuilding ? ' · INSIDE THE BUILDING (blocking)' : ' · outside the footprint'}.
        </p> : <p className="arch-hint">Natural gas supply assumed. Confirm the connection with the gas utility.</p>}
      </>}

      {tab === 'fire' && <>
        <SectionHead title="Detection" meta={`${mep.fire.devices.length} devices`} />
        <p className="arch-hint">This is not a fire-alarm design. Coverage uses a 6 m radius schematic circle.</p>
        <ul className="arch-list struct-list-scroll">
          {mep.fire.devices.map(device => <li key={device.id} className="arch-card compact">
            <strong>{device.mark} · {device.type}</strong>
            <small>{roomName(device.roomId)} · radius {device.coverageRadius} m</small>
            <button type="button" className="danger-button" onClick={() => change(current => removeFireDevice(current, device.id), 'remove the fire device')}>Delete</button>
          </li>)}
        </ul>
        <SectionHead title="Extinguishers" meta={`${mep.fire.extinguishers.length}`} />
        <ul className="arch-list">
          {mep.fire.extinguishers.map(item => <li key={item.id} className="arch-card compact"><strong>{item.type}</strong><small>{roomName(item.roomId)}</small></li>)}
        </ul>
      </>}

      {tab === 'solar' && <>
        <SectionHead title="Solar PV" meta={`${mep.solar.pvArrays[0]?.kwp ?? 0} kWp`} />
        {mep.solar.pvArrays.map(array => <Card key={array.id} title={array.mark ?? 'PV array'} meta={`${array.panels} panels`}>
          <div className="arch-grid-2">
            <NumberField label="Tilt (°)" value={array.tilt} min={0} max={60} step={5} onChange={value => change(current => updateSolar(current, { tilt: value }), 'change the panel tilt')} />
            <NumberField label="Azimuth (°)" value={array.azimuth} min={0} max={360} step={15} onChange={value => change(current => updateSolar(current, { azimuth: value }), 'change the azimuth')} />
          </div>
          <p className="arch-hint">{array.formula}: {array.kwp} kWp × {array.peakSunHours} h × 0.8 = {array.yieldKwhDay} kWh/day. Inverter and net metering need an engineer.</p>
        </Card>)}
        <SectionHead title="Inverter" meta={`${mep.solar.inverters[0]?.kw ?? 0} kW`} />
        <p className="arch-hint">Inverter at the main DB. DC isolator at the array and surge protection must be designed by a licensed solar installer.</p>
        <SectionHead title="Solar hot water" meta={`${mep.solar.waterHeaters.length}`} />
        {mep.solar.waterHeaters.map(heater => <Card key={heater.id} title={heater.mark ?? 'Solar hot water'} meta={`${heater.tankL} L`}>
          <div className="arch-grid-2">
            <NumberField label="Collector area (m²)" value={heater.collectorArea} min={1} max={20} onChange={value => change(current => updateSolar(current, { collectorArea: value }), 'change the collector area')} />
            <NumberField label="Tank (L)" value={heater.tankL} min={50} max={1000} step={10} onChange={value => change(current => updateSolar(current, { tankL: value }), 'change the solar tank')} />
          </div>
          <p className="arch-hint">{heater.note}</p>
        </Card>)}
        <SectionHead title="Water treatment" meta={`${mep.plumbing.treatment.length}`} />
        <ul className="arch-list">
          {mep.plumbing.treatment.map(item => <li key={String(item.id)} className="arch-card compact"><strong>{String(item.type)}</strong><small>{String(item.note)}</small></li>)}
        </ul>
      </>}

      {tab === 'shafts' && <>
        <SectionHead title="Service shafts" meta={`${mep.shafts.length}`} />
        <button type="button" className="secondary-button" onClick={() => change(current => addShaft(current, { type: 'combined', x: project.building.width / 2, z: project.building.depth / 2 }), 'add a shaft')}>Add a combined shaft</button>
        <ul className="arch-list">
          {mep.shafts.map(shaft => <li key={shaft.id}>
            <button type="button" className={selectedId === shaft.id ? 'arch-row selected' : 'arch-row'} onClick={() => onSelect({ kind: 'mep', id: shaft.id })}>
              <span>{shaft.mark} · {shaft.type}</span>
              <small>{Math.round(shaft.width * 1000)}×{Math.round(shaft.depth * 1000)} mm at {shaft.x}, {shaft.z} · {shaft.floorsServed.length} floors</small>
            </button>
          </li>)}
        </ul>
        {selectedShaft && <Card title={`Shaft ${selectedShaft.mark}`} meta={selectedShaft.type}>
          <div className="arch-grid-2">
            <NumberField label="Width (m)" value={selectedShaft.width} min={0.2} max={5} onChange={value => change(current => updateShaft(current, selectedShaft.id, { width: value }), 'change the shaft width')} />
            <NumberField label="Depth (m)" value={selectedShaft.depth} min={0.2} max={5} onChange={value => change(current => updateShaft(current, selectedShaft.id, { depth: value }), 'change the shaft depth')} />
          </div>
          <button type="button" className="danger-button" onClick={() => change(current => removeShaft(current, selectedShaft.id), 'remove the shaft')}>Delete shaft</button>
        </Card>}
        <button type="button" className="secondary-button" onClick={() => change(current => cutShaftOpenings(current), 'cut slab openings for shafts')}>Cut slab openings for all shafts</button>
        <p className="arch-hint">This adds a shaft void to every served floor slab. It is an explicit edit and can be undone.</p>
        <SectionHead title="Coordination clashes" meta={`${mep.clashes.length}`} />
        {mep.clashes.length === 0 ? <p className="arch-empty">No clashes detected between services and structure.</p> : <ul className="arch-issues">
          {mep.clashes.slice(0, 40).map(clash => <li key={clash.id} className={`arch-issue ${clash.severity === 'error' ? 'error' : ''}`}>
            <strong>{clash.severity === 'error' ? 'Hard clash' : 'Clearance'} · {clash.aId} ↔ {clash.bId}</strong>
            <span>{clash.message}</span>
            <small>{clash.suggestion} · at ({clash.point.x}, {clash.point.y}, {clash.point.z})</small>
          </li>)}
        </ul>}
      </>}

      {tab === 'schedules' && <>
        <SectionHead title="Schedules" meta="preliminary" />
        <div className="arch-button-row">
          {['electricalDevices', 'circuits', 'panels', 'lighting', 'plumbingFixtures', 'pipes', 'valves', 'manholes', 'hvac', 'gas', 'solar', 'fire', 'shafts'].map(kind => <button key={kind} type="button" className="secondary-button" onClick={() => onDownload(`${base}-${kind}.csv`, mepScheduleCsv(project, kind), 'text/csv')}>{kind} CSV</button>)}
        </div>
        <SectionHead title="Quantities" meta="schematic" />
        <ul className="struct-summary">
          <li><span>Points</span><b>{summary?.quantities?.pointTotal ?? 0}</b></li>
          <li><span>Cable (incl. wastage)</span><b>{summary?.quantities?.cableTotal ?? 0} m</b></li>
          <li><span>Conduit</span><b>{summary?.quantities?.conduitM ?? 0} m</b></li>
          <li><span>Pipes</span><b>{summary?.quantities?.pipeTotal ?? 0} m</b></li>
          <li><span>Ducts</span><b>{summary?.quantities?.ductLength ?? 0} m / {summary?.quantities?.ductArea ?? 0} m²</b></li>
          <li><span>Gas pipe</span><b>{summary?.quantities?.gasLength ?? 0} m</b></li>
          <li><span>Tank capacity</span><b>{summary?.quantities?.tankLitres ?? 0} L</b></li>
          <li><span>Solar</span><b>{summary?.quantities?.solarKwp ?? 0} kWp</b></li>
        </ul>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Panel schedule (first board)</caption>
          <thead><tr><th>Circuit</th><th>Breaker</th><th>Wire</th><th>Load</th></tr></thead>
          <tbody>{mep.electrical.circuits.map(circuit => <tr key={circuit.id}><td>{circuit.name}</td><td>{circuit.breaker} A</td><td>{circuit.wire} mm²</td><td>{circuit.diversifiedLoad} W</td></tr>)}</tbody>
        </table></div>
        <div className="table-scroll"><table className="schedule-table arch-schedule">
          <caption>Plumbing fixtures</caption>
          <thead><tr><th>Mark</th><th>Type</th><th>Room</th><th>FU</th></tr></thead>
          <tbody>{mep.plumbing.fixtures.map(fixture => <tr key={fixture.id}><td>{fixture.mark}</td><td>{fixture.label}</td><td>{roomName(fixture.roomId)}</td><td>{fixture.fixtureUnits}</td></tr>)}</tbody>
        </table></div>
      </>}

      {tab === 'export' && <>
        <SectionHead title="MEP export hooks" meta="schematic model" />
        <div className="arch-button-row">
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-mep.dxf`, mepToDxf(project), 'application/dxf')}>MEP DXF</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-mep.ifc`, mepToIfcHook(project), 'application/x-step')}>IFC hook</button>
          <button type="button" className="secondary-button" onClick={() => onDownload(`${base}-mep.gltf.json`, JSON.stringify(mepToGltfScene(project), null, 2), 'application/json')}>glTF scene hook</button>
        </div>
        <ul className="arch-list">
          <li className="arch-card compact"><strong>DXF</strong><small>R12 ASCII drawing on M-ELEC, M-LITE, M-PLMB-W, M-PLMB-D, M-HVAC, M-GAS, M-FIRE and M-SOLAR.</small></li>
          <li className="arch-card compact"><strong>IFC</strong><small>IFC4 STEP hook with MEP classes (IfcLightFixture, IfcOutlet, IfcSanitaryTerminal, IfcPipeSegment, IfcDuctSegment, IfcTank, IfcPump, IfcValve, IfcAlarm, IfcSolarDevice and more). Not a certified IFC file.</small></li>
          <li className="arch-card compact"><strong>glTF</strong><small>Named scene nodes and material table ready for Blender/glTF export.</small></li>
        </ul>
        <p className="struct-banner" role="note">{STRUCT_DISCLAIMER} Electrical, plumbing, gas and fire systems must be installed and tested by licensed trades.</p>
        <SectionHead title="Room list on this floor" meta={floor.name} />
        <ul className="arch-list">
          {roomsOnFloor.map(room => <li key={room.id} className="arch-card compact"><strong>{room.name}</strong><small>{room.type} · {room.netArea} m²</small></li>)}
        </ul>
        <SectionHead title="Presets" meta="available" />
        <p className="arch-hint">Live loads: {Object.values(LIVE_LOAD_PRESETS).map(preset => `${preset.label} ${preset.value}`).join(', ')} kN/m². Seismic zones: {SEISMIC_ZONES.map(zone => zone.label).join(', ')}. Fixture types: {PLUMBING_FIXTURE_TYPES.length}. Shaft types: {SHAFT_TYPES.map(type => type.label).join(', ')}. Schedules available: {Object.keys(mepSchedules(project)).length}.</p>
        <p className="arch-hint">Drainage type: {settings.drainage}. Gas type: {settings.gasType}. Supply: {settings.waterSupply}.</p>
      </>}
    </div>
  </section>
}
