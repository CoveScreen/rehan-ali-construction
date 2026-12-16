# Changelog

All notable changes to the Rehan Ali Construction project workspace are recorded here.
The repair programme addressed defects D1–D17 from the supplied register. No product
capability outside what those repairs required was added.

## Unreleased — repair programme (2026-12-15)

### Model and data

- Split the model layer into `design-catalog.mjs`, `design-geometry.mjs`,
  `design-edit.mjs` and `design-report.mjs`; `design-model.mjs` remains the compatibility
  barrel. Schema version is **3**.
- **D1** Layered, model-driven quantities and a reconciled estimate: wall cores and
  finishes, slab/stair-void deduction, roof, substructure, skirting, fixtures, bands for
  door/window rates, cost per m² and per room.
- **D2** Explicit external-envelope / internal-face area convention. The default project
  is a compact **four-room-per-floor** programme chosen because the acceptance figures
  were confirmed as mandatory. It reports GEA 384.000 m², GIA 364.099 m² and NIA
  **353.688 m² at 180 mm** (target 354.2, −0.512) and **318.224 m² at 400 mm** (target
  317.7, +0.524). Hand checks and the proof that one plan cannot hit both figures exactly
  are in `docs/RECONCILIATION.md`. All five typologies still validate with zero issues.
- **D3** Five buildable typologies (standard 12 × 16, 5 marla 6 × 9, 10 marla 8 × 11,
  1 kanal 12 × 18, narrow lot 6 × 14 m), each with a hall, hall doors, ventilation-sized
  windows, an entrance, a stair and an upper-floor void. All validate with zero issues.
- **D4** Hosted openings on exterior walls and partitions, jamb/sill/lintel panels,
  overlap/pier rules, and movement of openings when a room is split.
- **D7** Opening rule validator with plain-language messages and fixes for door/window
  width, height, sill, lintel, pier, perpendicular-wall clearance, overlap and missing
  host. Storey-height changes clamp openings below the lintel.
- **D8** Typed material library with categories, thickness, density, cost rate, colour and
  texture set; element-filtered material options; wall core and room finish changes flow
  into quantities and cost.
- **D9** Currency-aware money/rate formatting, size-banded door/window rates, editable
  rates, three rate libraries and a visible “not modelled” state for allowances.
- **D10** Versioned JSON export/import, v2→v3 migration with a visible upgrade report,
  quarantine of unreadable records, compatibility with the legacy storage key, detailed
  autosave status and plain-language storage/quota errors.
- **D11** Orthogonal wall solver with junction patches and zero overlaps.
- **D12** Six cumulative construction stages with monotonic visibility and model-derived
  element counts (default 0 / 1 / 3 / 9 / 14 / 31 = 58).
- **D13** Room rules, wet-room finish defaults, minimum area, ventilation ratio,
  hall access and fixture counts; wet rooms get tile and fittings.
- **D14** Add floor by template, copy or empty; remove floor; immutable edits and exact
  undo/redo. Empty floors are valid and can receive openings.
- **D15** Model hash ignores timestamps, memoised area summaries, merged scene geometry
  per material/highlight group, device-pixel-ratio cap and a draw-group report.
- **D16** Dimensioned print sheet per storey: net room dimensions/areas, floor level,
  overall external dimensions, north arrow, 1 m scale bar, exclusions and a
  “not a construction drawing” note.
- **D17** Accessibility and touch pass: keyboard room nudging (0.1 m, Shift 0.5 m),
  focusable rooms/openings, ARIA labels, on-screen walk pad and floor controls, room data
  table, reduced-motion support, 40–44 px touch targets. Millimetre display precision
  (m to 3 decimals, mm whole millimetres, ft-in to 1/16 inch) and marla/kanal toggles.

### 3D and walkthrough

- **D5** First-person walkthrough with wall/partition/door collision, slide-along-wall
  behaviour, door open/close, on-screen movement pad, keyboard movement and
  Upstairs/Downstairs driven by stair data. Controls keep their own pointer handling so
  clicking them never gets swallowed by drag-look.
- **D6** A single roof above the top floor regardless of the selected storey; flat slab +
  parapet; roof visibility toggle.
- **D14/D15 UI** Stage slider and playback, draw-group hint, floor isolation, merged
  geometry, lazy-loaded scene.

### User interface

- Project toolbar: new, save, open, duplicate, reset, export/import JSON, undo/redo with
  action labels, autosave status, schema badge, unit toggles.
- Brief step: intent and notes, both undoable.
- Workspace: tool feedback for select/split/door/window/pan, room and opening lists,
  property panels, floor tabs with add/remove modes, validation panel, estimate footer.
- Estimate step: grouped trades, reconciled table, editable demonstration rates, line
  drill-down, highlight-in-3D, cost indicators, explicit exclusions.
- Summary/print: data table, print plans, brief export.
- Responsive and print CSS, reduced-motion rules, mobile touch sizing.

### Tests

- `npm test` — **44 passing** unit/regression tests in
  `src/design-model.test.mjs` and `src/defects.test.mjs`, covering D1–D17, area and
  estimate reconciliation, migration/quarantine, stage counts, templates, materials,
  rates, walk collision, opening rules, undo/redo and accessibility source checks.
- `npm run test:e2e` — **5 passing Playwright tests** (`e2e/workspace.spec.ts`):
  create/rename plus empty storey + undo, split room + undo, place door on an empty
  storey, walkthrough pad/floor controls, and export → reset → import round-trip.
- `npx tsc --noEmit` and `npm run build` pass.

### Documentation

- `docs/GAP-ANALYSIS.md` — baseline gap analysis, defect map, D2 contradiction and D3
  typology assumptions.
- `docs/RECONCILIATION.md` — hand calculations for areas, quantities, estimate, stages,
  templates and units.
- `docs/KNOWN-LIMITATIONS.md` — explicit exclusions and extension points for site,
  structure, MEP, IFC, drawings, collaboration, geometry, estimating and performance.

### Deviations and resolved decisions

- **D2 acceptance figures are implemented within 0.55 m².** The default programme is now
  four rooms per floor (8 rooms total) to meet the mandatory acceptance figures. 354.2 m²
  at 180 mm and 317.7 m² at 400 mm cannot both be exact for one plan; the template reports
  353.688 and 318.224 with the algebra in `docs/RECONCILIATION.md`. This deliberately
  replaces the original 9–10-room-per-floor programme.
- **D3 footprints are assumptions** for the marla/kanal/narrow-lot templates.
- **Performance budgets** (≤100 draw calls, ≥50 fps on a mid-range Android, first 3D frame
  <1.5 s) are implemented as design targets; device-lab measurements are still required.
- **IFC** is naming-only; export is out of scope.

## Part 2, section 2.2 - Architectural modelling (2026-12-15)

Schema is now **version 4** (`rehan-construction-projects-v4`). Version 3 and version 2
documents still load; a v3 project is upgraded by deriving the architectural model without
changing the plan. Version 4 adds `project.arch`, the single derived projection used by the
plan, the 3D scene, schedules, checks and exporter hooks.

### Model

- New collections: `levels`, `walls`, `rooms`, `openings`, `stairs`, `ramps`, `slabs`,
  `roofs`, `fixtures`, `furniture`, `railings`, `voids`, `assemblies`, `materials`,
  `finishes`, `annotations`, `schedules`, `markCounters`, draft settings and edit/removal
  lists. Stable IFC names are carried on every element (`IfcWall`, `IfcSpace`,
  `IfcOpeningElement`, `IfcStairFlight`, `IfcSlab`, `IfcRoof`, ...).
- Walls: polylines, arcs and slanted walls, layered assemblies, L/T/X wall-graph joints,
  non-rectangular footprints, chamfers and fillets (300 mm minimum remaining segment),
  multi-storey stack groups and removal that persists across re-derivation.
- Rooms: polygon boundaries, curved edges, the full room-type catalogue with defaults and
  net areas measured to finished wall faces. Stair and shaft holes are stored separately
  (`holeArea`/`holes`) so the D2 acceptance figures stay intact.
- Openings: exactly one host wall, all wall layers cut, jambs/sill/threshold/lintel,
  door and window catalogues, stable `D-01`/`W-01` marks that never reuse a gap, live
  schedules, and warnings (never crashes) when a host wall is removed.
- Stairs, ramps and lifts: riser/going calculators with the 2R+G check, flights, landings,
  stringers, handrails, a floor opening with a 50 mm margin, plan cut conventions and
  schematic-only labels. Ramps warn below 1:12; lifts are schematic shafts.
- Roofs: flat, slope-to-drain, gable, hip, shed, gambrel and mansard; per-side overhangs,
  parapets, fascia/soffit, layered build-up, drainage markers, schematic trusses and
  roof-hosted openings.
- Finishes are per surface (room floor, ceiling, wall face A/B, exterior face, skirting,
  soffit, roof top) with a CSV schedule - never one colour per room.
- Furniture, fixtures and annotations are model entities with stable IDs and a triangle
  budget below 50k for the default scheme.

### Plan, 3D and panels

- `FloorPlanEditor` draws arch walls, polygon rooms with holes, openings with marks,
  stairs, furniture, fixtures and dimensions; it supports snap modes, ortho/polar locks,
  click/window selection and wall/room/dimension/erase tools.
- `HouseScene` renders arch room floor plates (with holes), sloped roof planes and
  parapets, furniture and fixtures alongside the existing wall/opening geometry.
- New `ArchitecturePanel` with eleven sections: walls, rooms, doors & windows, stairs &
  lifts, roof, finishes, furniture, levels, drafting, checks and export. Editing a
  schedule cell edits the element; DXF, IFC and glTF hooks plus CSV schedules download
  from the panel.

### Export hooks

- `archToDxf` writes a real R12 ASCII drawing on the `A-WALL-EXT` ... `A-DIMS` layers.
- `archToIfcHook` writes an IFC4 STEP hook with `IfcWall`, `IfcSpace`, `IfcDoor`,
  `IfcWindow`, `IfcStair`, `IfcStairFlight`, `IfcOpeningElement`, `IfcSlab` and
  `IfcRoof`. It is a hook, not a certified IFC file.
- `archToGltfScene` returns a glTF 2.0 scene graph and material table. No binary buffer is
  written; it is a hook for a certified glTF/Blender exporter.

### Verification

- `npm test` - **63 passing** tests: the original 44 plus 19 architectural tests in
  `src/arch.test.mjs` (collections and IFC names, wall joins, polygon helpers, arcs,
  chamfer/fillet minima, room areas, stable marks, relative/absolute opening positions,
  stair 2R+G, ramps/lifts, roof planes, per-surface finishes, live schedules, lost hosts,
  DXF/IFC/glTF hooks, triangle budget, v3->v4 migration and deterministic derivation).
- `npx tsc --noEmit` and `npm run build` pass.
- `npm run test:e2e` - **5 passing** Playwright tests, updated for arch wall selectors and
  the v4 import note.

### Caveats

- Geometry, roofs, trusses, stairs, ramps, lifts and drainage are **schematic**; nothing in
  2.2 is engineered or a compliance certificate.
- IFC and glTF outputs are hooks. Only the DXF file is a complete drawing.
- Section 2.2 is scope-locked: structure, MEP sizing, site/plot modelling, cost libraries
  and full compliance are outside this release.

## Part 2, section 2.3 - Structure (2026-12-16)

Schema is now **version 5** (`rehan-construction-projects-v5`). Version 4, 3 and 2
documents still load; a v4 project is upgraded by deriving the structural model without
changing the plan. `project.struct` is the single structural projection used by the plan,
3D scene, schedules, checks, quantities and export hooks.

### Model

- New `StructuralModel`: `grids` (IfcGridAxis), `levels` (storey + foundation levels),
  `materials` (concrete/steel/masonry grades), `columns` (IfcColumn), `beams` (IfcBeam),
  `slabs` (IfcSlab), `walls` (IfcWall), `footings` (IfcFooting), `pileCaps` (IfcFooting +
  IfcPile), `retainingWalls` (IfcWall), `lintels` (IfcBeam), `dpc` (IfcCovering),
  `rebarSets` (IfcReinforcingBar/IfcReinforcingMesh), `loadCases`, `loadCombos`,
  `analysisResults`, `checks`, `advisories` and `assumptions`.
- Orthogonal grid with lettered/numbered lines, bubbles, extents and spacing presets;
  auto-grid from the footprint with a 4.5 m max-span rule; grid edits and removals persist.
- Levels: footing bottom/top, grade (NGL), plinth/DPC, every storey FFL, roof and parapet.
  Datum is project 0.000; grade is an assumed -0.450 m unless set.
- Columns at grid intersections (all/perimeter/corners), with tributary area, axial load
  take-down, gross-section capacity proxy and utilisation. Drawn columns are supported.
- Beams at every storey ceiling, plus plinth ring beams and perimeter grade beams.
  Span/depth limit per type (simple 16, continuous 21, cantilever 8), long-span and
  cantilever warnings.
- Slabs per level (one-way/two-way classification by aspect ratio, thumb-rule thickness,
  stair/shaft holes), shear walls, DPC ring, auto lintels over every architectural
  opening, and isolated footings sized from P/SBC when SBC is provided.
- Loads: dead (self-weight, finishes, services, partitions), live presets, roof live,
  optional seismic (Z I C / R) and wind (q = 0.613 V^2) with every coefficient shown, and
  selectable load combinations. Column take-down and base shear are displayed.
- Rebar is a schematic starter set only (4 main bars + ties in columns, top/bottom bars and
  stirrups in beams, mesh in slabs and footings), with a BBS using d^2/162 kg/m.

### Rules and checks

- Every check carries a status (`PASS / WARN / FAIL / NOT CHECKED`), formula, inputs and a
  plain-language fix.
- Blocking advisories (red): load-bearing masonry over two storeys, 180 mm load-bearing
  walls, long load-bearing spans, missing SBC, no columns, and any failed check.
- SBC, seismic zone and wind speed are never silently defaulted: without them the
  dependent check is `NOT CHECKED` and the panel says so.

### Plan, 3D and panels

- The plan draws grid bubbles, columns (with marks), beams, footing outlines, slab
  boundaries, lintels and shear walls on top of the architectural plan.
- The 3D scene renders structural columns, beams, slab soffits, footings (when underground
  view is on), shear walls, lintels and DPC with colour modes by type, material,
  utilisation or floor, an explode offset and a section-cut filter.
- New `StructurePanel` with twelve sections: Setup, Grid & levels, Columns, Beams, Slabs,
  Foundation, Walls & DPC, Lintels, Loads, Checks, Schedules and Export. The workspace
  properties column switches between Architecture and Structure.

### Export hooks

- `structToDxf` writes an R12 ASCII drawing on `S-GRID`, `S-COL`, `S-BEAM`, `S-SLAB`,
  `S-WALL`, `S-FOOT`, `S-REBAR`, `S-DIMS` and `S-ANNO`, with a "PRELIMINARY - NOT FOR
  CONSTRUCTION" title.
- `structToIfcHook` writes an IFC4 STEP hook with IfcGrid/IfcGridAxis, IfcColumn, IfcBeam,
  IfcSlab, IfcWall, IfcFooting, IfcPile, IfcCovering, IfcReinforcingBar and
  IfcReinforcingMesh. Not a certified IFC file.
- `structToGltfScene` returns a named glTF 2.0 scene graph and material table; no binary
  buffer is written.

### Verification

- `npm test` - **80 passing** (63 before + 17 structural tests in `src/structure.test.mjs`).
- `npx tsc --noEmit` and `npm run build` pass.
- `npm run test:e2e` - **7 passing**, including a Structure panel test (tabs, SBC entry,
  check summary, export hooks).

### Caveats

- Everything structural here is **preliminary and schematic**: no finite-element analysis,
  no code-compliant design, no stamped drawings. The UI shows
  "Preliminary only - structural engineer review required before construction." on every
  structural screen.
- Retaining-wall, footing, column and beam checks are rule-based thumb rules with stated
  assumptions, not verified calculations.

## Part 2, section 2.4 - MEP (2026-12-16)

Schema is now **version 6** (`rehan-construction-projects-v6`). Version 5, 4, 3 and 2
documents still load; older documents are upgraded by deriving the architectural,
structural and MEP models without changing the plan. `project.mep` is the single MEP
projection used by the plan, 3D scene, schedules, quantities, checks and export hooks.

### Model

- New `MepModel`: `settings` (voltage/frequency, water supply, drainage, gas, climate,
  occupants, storage, solar fraction, per-system toggles), `levels` (invert, slab soffit,
  ceiling voids, roof tank, solar, plinth), `electrical` (devices, circuits, panels,
  routes), `plumbing` (fixtures, pipes, valves, tanks, manholes, drains, septic, treatment,
  pump, stack, heater, sewer connection), `hvac` (equipment, ducts, diffusers, sleeves,
  ventilation), `gas` (appliances, pipes, valves, cylinder), `fire` (devices,
  extinguishers), `solar` (PV arrays, inverters, solar thermal), `shafts`, `clashes`,
  `checks` and `assumptions`.
- IFC names are stored on every element: `IfcLightFixture`, `IfcOutlet`,
  `IfcSwitchingDevice`, `IfcFan`, `IfcElectricDistributionBoard`, `IfcElectricalCircuit`,
  `IfcSanitaryTerminal`, `IfcPipeSegment`, `IfcValve`, `IfcTank`, `IfcPump`,
  `IfcDistributionChamberElement`, `IfcWasteTerminal`, `IfcUnitaryEquipment`,
  `IfcCondenser`, `IfcDuctSegment`, `IfcAirTerminal`, `IfcBurner`, `IfcSpaceHeater`,
  `IfcSensor`, `IfcAlarm`, `IfcFireSuppressionTerminal`, `IfcSolarDevice`,
  `IfcElectricGenerator`, `IfcSpace` (shafts).

### Rules and calculations

- Electrical points follow room-type templates (lights, fans, exhaust, sockets,
  switches, AC isolators) with mounting heights. Circuits per floor compute connected,
  demand (`connected x demand factor`) and diversified load (`demand x diversity`), and
  suggest a breaker (`I = P/V`, 1.25 factor) and wire size. The panel main is checked
  against the diversified total. Optional voltage drop uses
  `Vdrop = 2 L I rho / A` with copper rho = 0.0175 ohm mm2/m.
- Lighting estimate: `lux = lumens x count x CU(0.6) x MF(0.8) / area` at 100 lm/W LED,
  compared with editable room targets.
- Water supply: fixtures from the architectural wet areas plus kitchen sink, washing and
  hose bibb; fixture units; overhead tank `persons x 135 L/day x storage days`;
  underground tank; booster pump; isolation and non-return valves.
- Drainage: soil/waste/vent pipes with preset slopes (100 mm 1:67, 75 mm 1:40), stack,
  vent, floor drains, inspection chambers, sewer connection, and a schematic septic tank
  with soakaway when selected.
- HVAC: split indoor/outdoor units per cooled room, capacity `area x climate factor`
  (rough BTU rule), refrigerant and condensate lines, wall sleeves with firestop flags,
  exhaust ventilation presets, and optional ceiling ducts.
- Gas: LPG cylinder or natural gas, regulator, hob/oven/geyser loads (kW and MJ/h), pipe
  route and appliance shutoff valves. The cylinder location is checked against the
  building footprint.
- Fire: smoke/heat/CO detectors, panel, bell, extinguisher and sand bucket with 6 m
  schematic coverage checks.
- Solar: PV array sized from a solar fraction of the connected load, tilt/azimuth,
  inverter and DC isolator, `kWh/day = kWp x peak sun hours x 0.8`, plus solar hot water.
- Water treatment: filtration, UV and RO points.
- Shafts: plumbing and electrical risers, alignment and building-footprint checks, and an
  explicit "cut slab openings" edit that adds shaft voids to the served floors.
- Coordination: hard clashes and clearance warnings between shafts/risers/pipes/ducts,
  columns, beams and footings, plus gas/electrical proximity and manhole/footing checks.

### Plan, 3D and panels

- The plan draws MEP symbols (lights, fans, switches, sockets, AC, DB), colour-coded pipes
  (cold, hot, drain, vent, gas, refrigerant, condensate), fixtures, tanks, manholes, HVAC
  units, fire devices, shafts, the LPG cylinder and the PV array when the MEP panel is
  active.
- The 3D scene renders MEP devices, pipes, tanks, HVAC units, shafts and the PV array,
  respecting the per-system toggles.
- New `MepPanel` with twelve sections (Setup, Electrical, Lighting, Water, Drainage, HVAC,
  Gas, Fire, Solar, Shafts, Schedules, Export) and a persistent
  "Preliminary MEP layout - licensed MEP engineer review required before construction."
  banner. The workspace properties column now switches between Architecture, Structure
  and MEP.

### Export hooks

- `mepToDxf` writes an R12 ASCII drawing on `M-ELEC`, `M-LITE`, `M-PLMB-W`, `M-PLMB-D`,
  `M-HVAC`, `M-GAS`, `M-FIRE` and `M-SOLAR` with symbols, pipe sizes and a
  "PRELIMINARY MEP PLAN - NOT FOR CONSTRUCTION" title.
- `mepToIfcHook` writes an IFC4 STEP hook with MEP classes. Not a certified IFC file.
- `mepToGltfScene` returns a named glTF 2.0 scene graph and material table.

### Verification

- `npm test` - **93 passing** (80 before + 13 MEP tests in `src/mep.test.mjs`).
- `npx tsc --noEmit` and `npm run build` pass.
- `npm run test:e2e` - **8 passing**, including a MEP panel test.

### Caveats

- Every MEP output is preliminary and schematic. Circuits, pipe sizes, duct sizes, tank
  capacities and HVAC capacities are estimates from presets and thumb rules, not
  engineered designs. Electrical, plumbing, gas and fire work must be installed and tested
  by licensed trades.

## Part 2, sections 2.6-2.11 - Quality, documentation, interoperability, 3D, collaboration, beginner UX (2026-12-16)

Schema is now **version 7** (`rehan-construction-projects-v7`). Version 6, 5, 4, 3 and 2
documents still load. Every derived model is produced by one pipeline
(`refreshDerivedProject`): architecture, structure, MEP, documentation, quality,
interoperability, 3D, collaboration and experience.

### 2.6 Compliance and quality

- New `project.qa` rule engine with 34 documented rules across rooms, doors, stairs,
  egress, accessibility, fire, wet areas, drawing quality and model quality. Each rule has
  an id, category, plain description, severity, source ("project rule", "common
  practice", "selected by-law preset") and an enable toggle.
- Every result carries a status (`PASS / FAIL / WARN / INFO / NOT CHECKED`), value,
  threshold, message and fix. Missing inputs produce `NOT CHECKED`, never `PASS`.
- Three jurisdiction presets (common practice, Pakistan residential practice,
  accessibility-focused) with editable thresholds. No preset claims statutory approval.
- Issue register with status (`open / in-review / resolved / accepted-risk /
  false-positive`), assignee role, comments and a persisted workflow state per issue
  fingerprint. Quality score, category breakdown, snapshots and CSV export.
- Persistent banner: "Automated checks help catch issues - they do not replace authority
  approval or professional review."

### 2.7 Documentation

- New `project.docs`: title block, sheet set, views, schedules, area statement, revisions,
  print settings and annotations.
- Generated sheet set (16 sheets by default): cover and sheet index, one plan per floor,
  roof plan, four elevations, a section at an editable section line, door/window/room/
  finish schedules plus structural and MEP schedules, an area statement and a quality
  issue register.
- Sheet SVG generation with grid, rooms, walls, openings, dimensions, north arrow, scale
  bar and a title block. Print-ready CSS (A3 landscape) with a "Generated from model"
  disclaimer and blank signature fields.
- Editable title block fields, drawing status, sheet scale/size/status, sheet removal and
  restoration, revision register and sheet notes.

### 2.8 Interoperability and standards

- New `project.interop`: ISO 19650-friendly naming template and fields, layer map
  (A-*, S-*, M-*), IFC classification mapping, coordinate system (origin, base point, true
  north, optional georeference), import and export records and a per-format compatibility
  matrix.
- Honest matrix: DXF native, IFC/glTF hooks, OBJ native, DWG/USDZ/FBX not supported,
  PDF/CSV reference-only.
- DXF reference import parser (LINE entities, capped at 500) drawn on the plan while the
  interoperability panel is open; imports are non-destructive reference records.
- OBJ export with real vertices and faces, export metadata (units, CRS, date, author,
  tolerance) and a pre-export validator.

### 2.9 3D and rendering

- New `project.render`: PBR material table, environment presets, artificial light table
  from the MEP light points, camera presets (top, isometric, elevations, street), saved
  views, section planes, saved measurements and entourage.
- Approximate solar position from latitude, date and time (declination + hour angle,
  documented limitation: no equation of time or time zone). The 3D directional light now
  follows the sun.
- 3D scene bridge: capture the current camera and a PNG of the canvas, apply saved views
  and camera presets, filter the scene by section planes, render entourage proxies.
- Render presets (draft/fast/presentation), exposure, tone mapping, resolution, shadows
  and per-system visibility toggles. Visualisation disclaimer shown in the panel.

### 2.10 Collaboration and data integrity

- New `project.collab`: project metadata, revisions with full snapshots, comments with
  replies and resolution, markups, role assignments with a permission matrix, audit log,
  assets, trash and conflict records.
- Revision create / compare / restore (restore never destroys newer revisions; it records
  "Restored from rN"). Diff by element counts.
- Audit trail appended by every edit, plus CSV export. Backup export/import round-trip.
  Archive and 30-day trash records. Conflict detection never overwrites silently.
- Local-first: cloud sync is explicitly off unless a backend is configured; permissions
  are UX gating locally.

### 2.11 Beginner-first UX

- New `project.ux`: experience modes (Simple / Standard / Professional) with progressive
  disclosure of the properties panels, a 23-term glossary with plain definitions,
  a shortcut cheat sheet (active vs planned marked honestly), five dismissible coach
  marks, a command catalogue and buildable template previews.
- Command palette (Ctrl+K) wired to panel switching, view switching, undo/redo, JSON
  export, print and revision save.
- Coach tip strip in the workspace, unit preferences, onboarding state and recent
  projects stored per project.

### Verification

- `npm test` - **109 passing** (80 before + 16 tests in `src/project-tools.test.mjs` plus
  the MEP suite).
- `npx tsc --noEmit` and `npm run build` pass.
- `npm run test:e2e` - **9 passing**, including a project-tools test that opens every new
  panel.

### Caveats

- The rule engine is automated model checking, not statutory approval. Presets are
  common-practice values to verify with the authority.
- Drawing sheets are generated from the model with simple projection; sections and
  elevations are simplified representations, not construction documents.
- IFC and glTF exports remain hooks; only DXF and OBJ are complete files.
- Capture is a PNG of the WebGL canvas; no offline path tracing is performed.
