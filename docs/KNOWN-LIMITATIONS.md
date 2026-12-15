# Known limitations and extension points

This document is deliberately explicit. The workspace is a **concept and brief tool**,
not a design office, a structural engineer, a quantity surveyor, an IFC authoring tool or
a collaboration platform. Everything below is outside the acceptance scope of the repair
programme and is listed so future work can extend the model without reversing these
decisions.

## 1. Site and planning

**Not modelled**

- Plot boundaries, road access, setbacks, easements, orientation or sun path.
- Topography, levels, retaining walls, drainage and flood risk.
- Zoning, FAR/FSI, coverage, height limits or local by-law checks.
- Neighbouring buildings, overshadowing or privacy.
- Landscape, boundary walls, gates and external works.

**Extension point**

- Add a `site` object to the project document and a `site` panel beside the building
  envelope. Keep the same validator shape (`{code, severity, elementId, message, fix}`)
  and add a `SITE_*` rule family. Do not silently infer setbacks.
- The plan editor already draws an external envelope; a future plot layer should be a
  separate, non-editable overlay so room coordinates remain unchanged.

## 2. Structure

**Not modelled**

- Structural analysis or design of foundations, columns, beams, slabs, lintels or
  retaining walls.
- Reinforcement schedules, bar bending, concrete grade selection or connection design.
- Wind/seismic loading, deflection, stability or disproportionate collapse.
- Geotechnical investigation and bearing capacity.
- Provisional sums for abnormal ground or temporary works.

**What exists**

- Volume and area take-off from the architectural model (substructure pad, slabs,
  walls, roof) with a fixed foundation and slab thickness.
- No claim that the result is a structural design.

**Extension point**

- Keep `computeModelQuantities` as the single take-off surface. Add a structural module
  that consumes the same element IDs (`IfcSlab`, `IfcWall`, `IfcColumn`, …) and returns
  a separate `structural` result object rather than changing area conventions.
- Add explicit `structure.assumptions` to the project so a future engineer can review
  spans, loads and material grades instead of relying on implicit defaults.

## 3. MEP and building services

**Not modelled**

- Electrical, lighting, water supply, drainage, gas, HVAC, fire detection, fire fighting,
  solar, lifts or smart-building systems.
- Service risers, plant rooms, ceiling voids, duct sizes, pipe runs or equipment schedules.
- Utility availability, connection fees or authority approvals.

**What exists**

- A single `services-allowance` line marked **not modelled — excluded** with a zero
  amount. It is intentionally not a zero-cost estimate.

**Extension point**

- Add service zones/risers as non-room elements with their own IFC types. Keep the
  estimate line source as `allowance` until quantities and rates are verified; never
  turn an unmodelled system into a priced line without a visible assumption.
- A future MEP module should add a separate trade group and explicit exclusions rather
  than inflating the architectural rates.

## 4. IFC and interoperability

**What exists**

- Stable element names are carried on the model objects: `IfcSpace`, `IfcWall`,
  `IfcSlab`, `IfcDoor`, `IfcWindow`, `IfcStair`, `IfcOpeningElement`, `IfcRoof`.
- The estimate table shows the element tag for each line.

**Not implemented**

- IFC export (STEP/IFC4), property sets, classification systems, GUID persistence across
  edits, material layers, quantities in IFC, or round-tripping with Revit/ArchiCAD.
- Import of IFC or DWG files.

**Extension point**

- Keep the `ifcType` field and the stable `id` on rooms/openings/floors/stairs. Before
  adding export, add a mapping table from internal fields to IFC property sets and decide
  how GUIDs survive split/move operations. Do not claim IFC compliance from names alone.

## 5. Drawings and documentation

**What exists**

- A schematic 2D plan editor.
- A print sheet with one plan per storey, net room dimensions/areas, floor level,
  overall external dimensions, a north arrow pointing to the top of the plan, a 1 m scale
  bar and a “not a construction drawing” note.

**Not implemented**

- Sections, elevations, site plans, roof plans, reflected ceiling plans, stair sections,
  door/window schedules as drawings, detail drawings or revision clouds.
- Dimension chains, grid lines, levels other than storey levels, room tags with finishes,
  or title blocks with a real project/office identity.
- PDF/DWG export, plot scales, paper sizes or sheet sets.
- Building code or accessibility compliance drawings.

**Extension point**

- The print components are pure SVG functions fed by the model. Add new sheet types as
  new render functions that accept the same project/floor data; keep the disclaimer and
  the “illustrative only” language.
- If real drawings are added later, separate “concept” and “issued” outputs explicitly.

## 6. Collaboration, accounts and persistence

**What exists**

- Local browser storage (`rehan-construction-projects-v3`), autosave, project library,
  duplication, JSON export/import, v2→v3 migration, quarantine of unreadable records and
  human-readable storage errors.
- A project-request form that prepares a message/preview for the practice.

**Not implemented**

- User accounts, authentication, server-side storage, cloud sync, sharing links, roles,
  comments, notifications, presence, audit trail or real-time editing.
- Conflict resolution between two tabs/devices. The last autosave in a browser wins.
- Email delivery in this deployment; the request preview is client-side.

**Extension point**

- `loadProjectLibraryDetailed` / `saveProjectLibrary` are the storage boundary. A future
  backend can implement the same read/write contract with revision numbers and explicit
  conflict reports. Do not add a silent “merge” that discards a user’s edits.
- Keep the local-first path working when the backend is unavailable.

## 7. Geometry and editing

**Not modelled**

- Curved walls, non-orthogonal grids, irregular polygons, split-level floors, mezzanines,
  basements, cantilevers or sloped roofs (only a flat slab + parapet).
- Multi-flight/curved stairs, lifts, ramps, headroom checks or stair guard details.
- Structural openings, shafts, chimneys, skylights or curtain walls.
- True wall joins at arbitrary angles; the solver handles orthogonal walls and junction
  patches.
- Room merging/auto-layout optimisation. Rooms are axis-aligned rectangles; a split makes
  two rectangles.

**Extension point**

- The wall network is solved in `design-geometry.mjs`; extend it with new wall topology
  types rather than adding special cases in React components. Keep area conventions
  explicit when adding polygons.
- Add new room rules in `ROOM_RULES` and new material ids in `MATERIALS`; the validators,
  estimate bands and selects pick them up automatically.

## 8. Estimate and commercial data

**What exists**

- Model-driven quantities, demonstration rates, size-banded door/window rates, three
  rate libraries, editable rates, currency label, contingency, cost per m² and per room,
  and a drill-down for each line.

**Not modelled**

- Real supplier quotes, labour productivity, overheads, profit, taxes, duties, transport,
  wastage, escalation, financing or cash flow.
- Reinforcement, formwork, scaffolding, temporary works, site establishment, permits,
  professional fees or authority charges.
- Region/city price indices or date-effective rate libraries.
- Currency conversion. Changing the currency label does not convert amounts.

**Extension point**

- Rates live in `RATE_LIBRARY` / project `estimateRates`. A future pricing service should
  replace the rate source but preserve the line schema, the `source` badge (`model` /
  `allowance`) and the reconciliation test.
- Add a `priceDate`, `region` and `tax` block explicitly; do not bury these inside a
  single rate.

## 9. Performance budgets

**Implemented**

- Static scene geometry is merged per material/highlight group (`mergeGeometries`) to keep
  draw batches low; the scene hint reports the number of draw groups.
- The 3D view is lazy-loaded, uses `useMemo` keyed by a model hash that ignores timestamps,
  and caps device pixel ratio at 1.5.
- Autosave is debounced (~900 ms) and the plan avoids unnecessary re-computation by
  memoising area summaries by model hash.

**Not yet measured**

- The ≤100 draw calls and ≥50 fps on a mid-range Android budget are **design targets**, not
  certified measurements on a device lab. The draw-group count is visible in the scene
  hint; frame timing needs Chrome tracing or a real device.
- First 3D frame <1.5 s depends on the network/chunk cache and the device GPU. The chunk is
  lazy-loaded; no numeric guarantee is claimed in this build.

**Extension point**

- Add a performance harness that records draw calls, frame time and first-frame latency on
  a named device profile. Do not claim budgets in UI copy until measured.

## 10. Accessibility and touch

**Implemented**

- Keyboard room nudging (0.1 m, Shift 0.5 m), focusable plan/rooms/openings, ARIA labels,
  screen-reader status messages, on-screen walk pad and floor controls, data table for
  rooms, reduced-motion support, and 40–44 px touch targets.

**Known gaps**

- The SVG plan is not a fully keyboard-complete CAD editor; fine positioning still assumes
  a pointer for openings.
- Drag-look in the walkthrough is pointer-first; keyboard movement is available, but
  screen-reader users cannot inspect 3D geometry visually.
- Colour is supplemented by labels, but a formal WCAG 2.2 AA audit has not been run.

**Extension point**

- Add keyboard placement/move for openings and a numeric position dialog; test with
  VoiceOver/NVDA and a touch device. Keep the plain-language error and “not modelled”
  language when adding controls.

## 11. Known specification deviations

1. **D2 acceptance numbers.** 354.2 m² NIA at 180 mm and 317.7 m² at 400 mm were
   confirmed as mandatory. The compact four-room default reports **353.688 m²** and
   **318.224 m²**, within 0.55 m² (0.15 %) of both. The two figures cannot both be exact
   for one plan: the targets imply hall depths of 7.801 m and 6.763 m respectively; the
   model uses 7.090 m so the residual is split evenly. This replaces the original
   9–10-room-per-floor programme with 8 rooms total. Full algebra in
   `docs/RECONCILIATION.md`.
2. **D3 typology footprints.** 5 marla = 6 × 9 m, 10 marla = 8 × 11 m, 1 kanal = 12 × 18 m,
   narrow lot = 6 × 14 m. The brief does not prescribe plot dimensions; these are buildable
   assumptions inside the 6–30 × 6–40 m limits.
3. **First-frame/fps budgets.** Implemented as targets, not certified device measurements;
   see §9.
4. **IFC and glTF.** The IFC4 STEP and glTF 2.0 outputs are exporter hooks carrying names, element types and geometry. They are not certified files; the DXF export is a real R12 ASCII drawing.
5. **Units.** Metres to 3 decimals, mm as whole millimetres, ft-in to the nearest 1/16 inch.
   Spinner steps remain practical (0.05–0.1 m) but typed values keep millimetre precision.

## 12. Architectural modelling (section 2.2)

Section 2.2 is a working architectural modeller, not an engineering or compliance tool.

### 12.1 What is schematic

- **Roofs.** Planes, ridges, hips, valleys, trusses, gutters, downpipes and drains are
  diagram markers. No member sizing, fixing, flashing, waterproofing or drainage design is
  performed. `trusses` is a spacing/notes record only.
- **Stairs, ramps and lifts.** Risers, goings, flights, landings, stringers, handrails and
  shaft walls are conceptual. The 2R+G check is a comfort guide; structure, headroom,
  guarding loads and lift engineering are not designed. Every such element carries the
  "Schematic only - not engineered" note in its `notes` array and in the UI.
- **Walls.** Layer assemblies carry thickness and material only. No structural capacity,
  fire spread, acoustic calculation or lateral stability is checked. Fire and acoustic
  ratings are labels such as "60 min (schematic)".
- **Openings.** Jambs, sills, thresholds and lintels are geometry placeholders. No lintel
  sizing, weather sealing or glazing specification is produced.
- **Finishes.** Per-surface materials and areas are quantities for the estimate, not a
  specification or a wet-area waterproofing design.

### 12.2 Geometry limits

- Plan boundaries are simple polygons with optional holes. Boolean operations are limited
  to split/merge, chamfer, fillet and offset; there is no general polygon clipper.
- Arc walls are stored as a bulge with a tessellated polyline; very tight arcs can exceed
  the 100 mm minimum segment rule and are rejected with a plain-language message.
- Fillets need at least a 150 mm radius and must leave 300 mm of each adjacent segment.
- Room net area is measured to finished wall faces. Stair/shaft holes are stored in
  `holeArea`/`holes` and are deliberately **not** subtracted from `netArea`, so the D2
  acceptance figures stay valid. The area panel states this basis.
- Hosted openings keep their mark when a wall is deleted; the opening becomes a warning
  (`OPENING_HOST`) with `missingHost: true` rather than crashing.

### 12.3 Interoperability

- `archToDxf` is a complete R12 ASCII drawing on the `A-WALL-EXT` ... `A-DIMS` layers.
- `archToIfcHook` and `archToGltfScene` are hooks. They do not write binary IFC/glTF
  buffers, do not validate against a schema and are not a substitute for a certified
  exporter. Blender/CAD import still needs a real exporter.
- Furniture and fixtures are boxes; revit-family-level content is out of scope.

### 12.4 Out of scope for 2.2

Structural design, MEP sizing, site/plot modelling (section 2.1), cost libraries
(section 2.5), a full compliance engine, collaboration, and certified DWG/IFC/glTF export.
The checks panel reports model rules only and says so.

### 12.5 Performance

The 2D/3D budgets (60 fps plan for four floors/40 rooms, at least 50 fps 3D on a mid-range
Android at 1080 x 1920, first 3D frame under 1.5 s after chunk load) remain design targets.
Merged geometry, room plates and roof faces are built for them, but device-lab profiling
is still required. Furniture adds fewer than 50k triangles; the default arch scheme
estimates well under that.

## 13. Structural modelling (section 2.3)

Section 2.3 is a preliminary structural modeller for planning and communication. It is
**not** a substitute for a licensed structural engineer's design, analysis, detailing or
stamped drawings.

### 13.1 What is preliminary

- Loads are a simplified tributary-area take-down, not finite-element analysis. There is
  no moment distribution, frame analysis, drift check or dynamic analysis.
- Column capacity is a gross-section axial proxy with an assumed 1% reinforcement. Beam
  and slab checks are span/depth thumb rules. Footing checks only compare bearing pressure
  with the SBC you enter.
- Retaining-wall checks are a simplified Rankine estimate (overturning, sliding, bearing)
  with assumed backfill density. Geotechnical investigation and design are required.
- Reinforcement is a schematic starter set (main bars, ties, stirrups, mesh). It is not
  designed to code and no anchorage, development length, lap or seismic detailing is
  verified. The BBS is a quantity aid only.
- Lintels, DPC, plinth beams and grade beams are rule-based representations; they do not
  reflect a specific engineer's detailing.
- Seismic coefficients are UBC-style presets (Z, I, C, R). They must be confirmed against
  BCP:SP-2007 and the local authority. City names are labels and do not set the zone.

### 13.2 Missing inputs are never invented

- SBC, seismic zone, wind speed, groundwater depth and the angle of friction are used only
  when provided. Otherwise the dependent check is `NOT CHECKED` and the panel says so.
- Without SBC the footing size is a placeholder and a blocking advisory is shown.
- Grade level is an assumed -0.450 m datum offset unless changed.

### 13.3 Geometry and modelling limits

- The structural grid is orthogonal in the UI (radial grid is data-ready only).
- Slab panels are the full storey footprint with stair/shaft holes; they are not subdivided
  by every beam for analysis.
- Footings are isolated pad footings only in the derived model. Combined, strip, raft and
  pile caps are schematic selections or drawn records without design.
- Shear walls are drawn elements; they do not replace architectural walls automatically.
- Openings are coordinated with lintels at the architectural opening positions; no full
  clash detection is performed.
- Section-cut and explode in 3D are viewing aids; no deflected-shape illustration is drawn.
- Separate 2D section sheets (footing, plinth/DPC, beam-slab, retaining wall) and a printable structural sheet/title block are not produced; the DXF plan and 3D views are the 2D/3D output.

### 13.4 Interoperability

`structToDxf` is a real R12 ASCII drawing. `structToIfcHook` and `structToGltfScene` are
hooks with IFC class names and geometry, not certified files and not validated against a
schema. Blender/CAD import still needs a certified exporter.

### 13.5 Performance

The 3D budget (at least 50 fps for a 4-storey, 30-column frame on a mid-range Android) and
the 2D 60 fps budget remain design targets. Geometry is merged per material/highlight
group, but device-lab profiling is still required. Furniture and structural boxes are
low-poly; the structural scene for the default scheme is a few thousand triangles.

## 14. MEP (section 2.4)

Section 2.4 is preliminary/schematic MEP layout and quantity estimation, not engineered
services design. A licensed MEP engineer must design, specify and certify every system.

### 14.1 What is schematic

- Device counts follow room-type templates and positions are not set out. A real layout
  depends on furniture, doors, user heights and the client's brief.
- Circuits, breakers and wire sizes are suggestions from connected load. Fault level,
  protection coordination, earthing design and cable derating are not calculated.
  Voltage drop is optional and uses a simplified single-phase formula.
- Pipe sizes are suggestions from fixture units, not hydraulic calculations. There is no
  pump curve, residual pressure or simultaneous-demand analysis.
- Drain slopes are presets. Invert levels and manhole depths are schematic and must be
  surveyed.
- HVAC capacities use a rough BTU-per-area rule. No heat load, duct pressure loss or
  equipment selection is performed.
- Gas loads are typical appliance inputs. No pipe sizing, pressure drop or ventilation
  design is performed.
- Fire detection uses a 6 m schematic coverage radius. It is not a fire-alarm design and
  does not satisfy any code.
- Solar yield is `kWp x peak sun hours x 0.8`. Inverter matching, protection, net metering
  and structural mounting are not designed.
- Water treatment is a point list, not a process design.
- Clash detection compares simplified solids and segments. It is not a full BIM clash
  matrix.

### 14.2 Missing inputs are never invented

No soil bearing, seismic zone, wind speed or gas detector is assumed for a passing check.
Where an input is missing the check is `NOT CHECKED`, `WARN` or `SCHEMATIC` and the panel
says which input is needed. Earthing, for example, is `NOT CHECKED` until an earthing point
exists.

### 14.3 Modelling limits

- Pipes and ducts are centreline polylines. There are no fittings, supports, insulation
  thickness or gradients beyond the stored slope.
- Shaft openings are cut only through the explicit "Cut slab openings" edit.
- Riser alignment is checked in plan; there is no automatic re-routing.
- MEP is derived from the architectural and structural projections. Changing rooms or
  walls re-derives devices and fixtures, so marks can be kept but positions can move.
- Septic design requires site, soil and percolation tests, which are not part of the app.

### 14.4 Interoperability

`mepToDxf` is a real R12 ASCII drawing. `mepToIfcHook` and `mepToGltfScene` are hooks with
IFC class names and geometry, not certified files and not validated against a schema.

### 14.5 Performance

The 3D budget (at least 50 fps for a 2-storey house with schematic MEP on a mid-range
Android) remains a design target. MEP 3D geometry is merged with the rest of the scene,
but device-lab profiling is still required.

## 15. Quality, documentation, interoperability, 3D, collaboration and UX (sections 2.6-2.11)

### 15.1 Compliance and quality (2.6)

Automated model checking only - not statutory approval. The 34 rules use common-practice
thresholds from editable presets; they do not implement a full building code. Egress
travel is a straight-line proxy, ventilation uses window area attributed by proximity,
and accessibility checks are simplified. Presets must be verified with the local
authority.

### 15.2 Documentation (2.7)

Sheets are generated from the model with simple SVG projection. Sections and elevations
are simplified; they do not show every construction layer, hatch or detail. The print
output is browser print to PDF, not a CAD plotter. Signature fields are intentionally
blank. No approval, stamp or credential is generated.

### 15.3 Interoperability (2.8)

DXF export is R12 ASCII (no associative dimensions, hatches, blocks or paper space). IFC
and glTF remain hooks, not certified files. DWG, USDZ and FBX are not supported. DXF
import reads LINE entities only and stores them as reference geometry. No Revit or
AutoCAD parity is claimed.

### 15.4 3D and rendering (2.9)

Real-time WebGL only: no offline path tracer, no photometric certification. Solar
position is approximate (no equation of time, time zone or refraction). Entourage is
low-poly proxy geometry. Measurement is saved data; point picking in 3D is not a full
survey tool. Capture is a PNG of the canvas with `preserveDrawingBuffer`.

### 15.5 Collaboration (2.10)

Local-first only: there is no backend, no real multi-user sync and no server-side
permission enforcement. Roles gate the UI locally. Revisions keep full snapshots (limited
to three by default) so local storage can fill quickly; the app reports quota errors.
Comments, markups and audit entries are stored in the project JSON. Conflict detection
offers options but performs no automatic merge.

### 15.5 Beginner UX (2.11)

The glossary and coach marks are content, not a measured usability study. The command
palette covers the commands listed in the catalogue; several drafting shortcuts are marked
"planned". Unit preferences are stored in the model, while some toolbar unit controls
remain session-level. Template previews read the template catalogue; starting a template
still uses the existing project templates.
