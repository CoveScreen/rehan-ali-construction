# Gap analysis — Rehan Ali Construction workspace repair

Baseline: working tree already contained uncommitted increments for **D1, D2, D4, D11**
(model layer + unit tests). Everything else in the register is unimplemented. Build and
`npm test` (27 tests) pass at baseline.

## Open question (spec contradiction) — D2 / D3

The brief asks for both:

* ground truth: default project is **12 × 16 m, 2 floors, 9–10 rooms per floor**; and
* D2 acceptance: net internal area **354.2 m² at 180 mm** walls and **317.7 m² at 400 mm**.

Hand calculation: GEA = 12 × 16 × 2 = 384.0 m². Gross internal area is 364.10 m² at
t = 0.18 m and 340.48 m² at t = 0.40 m. With the same thickness t on all walls,
NIA = GIA − t × Σ(partition centre-line length). Hitting both acceptance numbers requires
partition length of ≈ 55 m and ≈ 57 m respectively **across both floors** (≈ 28 m per
floor). A floor tiled by 7+ enclosed rooms requires at least two full-width partitions
plus room dividers; even a minimal 2 × 2 grid (4 rooms) needs 12 + 16 = 28 m per floor,
whereas 9 rooms need ≈ 50–75 m per floor. No rectangular 9–10-room layout on 12 × 16 can
produce 55 m of partition across two floors. The two targets cannot both hold.

Decision taken: the acceptance figures were confirmed as **mandatory**, so the default
programme is reduced to a compact **four-room floor** (one full-width hall plus three
rooms). The explicit area convention is unchanged (rooms are planning cells to the
external face; displayed areas are to internal faces; walls inboard).
`partitionThickness` defaults to the active `wallThickness`, which is the convention the
acceptance numbers assume.

The tuned 7.090 m split reports **353.688 m² at 180 mm** and **318.224 m² at 400 mm** —
within 0.55 m² of both targets. The residual is mathematical, not sloppy rounding: with
hall depth `b`, `NIA(0.18) = 348.5832 + 0.72b` and `NIA(0.40) = 306.8800 + 1.60b`, so the
two targets imply `b = 7.801 m` and `b = 6.763 m` respectively. One plan cannot satisfy
both; 7.090 m divides the unavoidable 1.04 m² gap evenly. The full derivation and hand
checks are in `docs/RECONCILIATION.md`. This deliberately overrides the 9–10-room
programme, which cannot coexist with either acceptance figure.

## Second ambiguity — D3 typologies

"5 marla / 10 marla / 1 kanal / narrow-lot" have no prescribed footprints. Assumed
buildable envelopes inside the existing 6–30 × 6–40 m limits: 6 × 9, 8 × 11, 12 × 18,
6 × 14 m, plus the 12 × 16 m default. No new modelling concepts (marla only as a display
unit).

## Defect map

| # | Status at start | Files / functions touched | Data-model change | Migration | Test |
|---|---|---|---|---|---|
| D1 | partial (model only) | `design-model.mjs` `computeModelQuantities`, `estimateProject`; `ProjectJourney.tsx` estimate step | layered quantities, band rates, currency, cost/m², cost/room | v3 field defaults | split / thickness / door width deltas, reconciliation |
| D2 | partial (model only) | `design-model.mjs` areas; `FloorPlanEditor`, status bars | none | v2 rooms are planning cells → same | GEA/NIA/room-sum; envelope inboard |
| D3 | missing | `design-model.mjs` templates, stairs, voids, validators | `building.stairs[]`, `floor.voids[]`, template ids | v2 keeps rooms, no stairs | zero issues per template, doors from hall, stair links |
| D4 | partial (model only) | solver, `addOpening`, plan editor hover/swing | hosted opening fields (already added) | normalise v2 `side/offset` | partition door, connectivity, walk block |
| D5 | missing (UI) | `canWalkMove`, `roomAt`; `HouseScene` | door `isOpen`; stairs/voids | default doors open | slide/block/pass, floor teleport data |
| D6 | missing | `computeRoof`; `HouseScene` | `building.roof {visible,type}` | add default | single roof, stays with any floor |
| D7 | missing | `openingRuleIssues`, `isValidFloor`, `updateOpening`, editor inline hints | lintel rule | clamp v2 openings with report | one test per rule |
| D8 | missing | material library, `materialsFor`, `setWallCoreMaterial`, layered quantities, selects | `MATERIALS`, `wallAssembly` | map v2 colour keys → library ids | filter, finish delta, core delta |
| D9 | missing | rates schema, `formatMoney`, bands, rate library | `currency`, band rates | derive bands from flat rates | PKR formatting, bands differ, immediate |
| D10 | missing | import/migrate/quarantine, autosave, CRUD | schemaVersion 3 | v2→v3 | round-trip byte-identical, corrupt record visible |
| D11 | partial (model only) | solver joints | none | — | zero-overlap across thicknesses |
| D12 | missing | 6-stage model, `getStageVisibility`, element counts | `stage` 0–5 | v2 stage map | monotonic, counts reconcile |
| D13 | missing | `ROOM_RULES`, room issues, wet defaults, fixtures | room `material` wet default | map room finishes | 2 m² bath fails, windowless bath fails, wet defaults |
| D14 | missing | `addFloor(mode)`, `removeFloor` | empty floors allowed | — | copy 100 %, delete+undo exact |
| D15 | missing | memo by model hash, merged geometry, debounce, draw-call report | none | — | hash stability, budget report; Worker deferred |
| D16 | missing | drawing layer, print sheet, print CSS | display-only | — | room net dims, levels, north arrow, scale |
| D17 | missing | canvas role/label, labels, keyboard plan, data table, reduced motion | display-only | — | static a11y checks |

## Order of work

D2 → D1 → D11 → D4 → D7 → D3 → D6 → D5 → D8 → D9 → D10 → D12 → D13 → D14 → D15 → D16 → D17.

## Repair completion

All seventeen defects are implemented in the working tree. Every defect has a
failing-then-passing regression test in `src/defects.test.mjs` or
`src/design-model.test.mjs`.

| Defect | Final status | Evidence |
|---|---|---|
| D1 | complete | layered quantities, reconciled estimate, cost/m² and cost/room; estimate delta tests |
| D2 | complete within 0.55 m² | compact four-room default; NIA 353.688 @ 180 mm and 318.224 @ 400 mm against targets 354.2/317.7; algebra in RECONCILIATION.md |
| D3 | complete with assumed footprints | five templates, zero design issues, stairs/voids/hall doors |
| D4 | complete | hosted openings on exterior walls and partitions; connectivity validator |
| D5 | complete | walkthrough collision, slide, doors, on-screen pad, Upstairs/Downstairs |
| D6 | complete | one roof above the top floor independent of selection |
| D7 | complete | one regression test per opening rule |
| D8 | complete | typed material library, element-filtered options, quantity/cost flow |
| D9 | complete | currency formatting, banded rates, editable rates, three libraries |
| D10 | complete | v4 schema, v2/v3 migration report, quarantine, export/import round-trip |
| D11 | complete | orthogonal wall solver, junction patches, zero overlap |
| D12 | complete | six cumulative stages, monotonic visibility, reconciled counts |
| D13 | complete | room rules, wet defaults, minimum area, ventilation, hall access |
| D14 | complete | add floor by template/copy/empty, remove floor, exact undo |
| D15 | complete as design target | model hash, memoised areas, merged geometry, draw-group hint; device fps still needs profiling |
| D16 | complete | dimensioned per-storey print sheet with north arrow and scale bar |
| D17 | complete | keyboard nudge, ARIA, touch targets, reduced motion, mm/marla units |

### Verification

```powershell
npm test          # 63 passing (44 repair + 19 architectural)
npx tsc --noEmit  # clean
npm run build     # production build succeeds
npm run test:e2e  # 5 passing (create, split, door, walkthrough, export/import)
```

Residual items are recorded in `docs/KNOWN-LIMITATIONS.md`: the ±0.55 m² D2 residual
and the 8-room total that replaces the 9–10-room-per-floor programme, the D3 footprint
assumptions, and the performance budgets that need a device lab.

## Part 2, section 2.2 - architectural modelling

Every 2.2 sub-module is implemented on the v4 architectural model (`project.arch`). The
legacy `building` plan remains the planning grid; arch edits re-derive from it.

| Sub-module | Where it lives | Status |
|---|---|---|
| 2.2.1 Walls | `design-arch.mjs`, `design-arch-edit.mjs` | polyline/arc/slanted walls, assemblies, L/T/X joins, chamfer/fillet, stack groups |
| 2.2.2 Rooms and spaces | `design-arch.mjs` (rooms), edit API | polygons, full type catalogue, rectangle/polygon/detect/split/merge, net area basis |
| 2.2.3 Wings, outdoor and voids | `design-arch.mjs` (`deriveVoids`) | courtyards, stair/shaft voids, `IfcOpeningElement`/`IfcSpace` |
| 2.2.4 Hosted openings | `design-arch.mjs` (openings), edit API | one host, layer cutting, stable `D-01`/`W-01` marks, live schedules |
| 2.2.5 Stairs, ramps, lifts | `design-arch.mjs` (stairs), edit API | 2R+G, flights/landings, 50 mm opening margin, schematic labels |
| 2.2.6 Roofs | `design-arch.mjs` (`roofPlanes`) | flat/slope/gable/hip/shed/gambrel/mansard, overhangs, parapets, drainage markers |
| 2.2.7 Wet areas and fixtures | `design-arch.mjs` (`deriveFixtures`) | wet-room defaults, wall-mounted sanitary terminals |
| 2.2.8 Furniture and entourage | `design-arch.mjs` (`deriveFurniture`) | stable IDs, triangle budget, rotation |
| 2.2.9 Surface finishes | `design-arch.mjs` (`deriveFinishes`) | per-surface finishes with CSV schedule |
| 2.2.10 Levels and slabs | `levels`, `slabs` derivations | storeys, plan cut, slab holes, stair voids |
| 2.2.11 2D drafting | `FloorPlanEditor.tsx`, `updateDraft` | wall/room/dimension/erase tools, snaps, ortho/polar, layers, dimension styles |

Delivered around the model: `ArchitecturePanel` (11 sections), arch 2D plan, arch 3D
plates/roofs/furniture, DXF drawing and IFC/glTF hooks. None of this is engineered design
or a compliance certificate; see `docs/KNOWN-LIMITATIONS.md`.

### Verification

`npm test` reports **63 passing** tests (19 architectural tests in `src/arch.test.mjs`),
`npx tsc --noEmit` is clean, `npm run build` succeeds and `npm run test:e2e` reports
5 passing.

## Part 2, section 2.3 - Structure

All 2.3 sub-modules are implemented on `project.struct` (schema v5). The structural model
is derived from the plan and the structural edits, and every element carries an IFC class
name.

| Sub-module | Where it lives | Status |
|---|---|---|
| 2.3.1 Grid, levels, coordinates | `design-struct.mjs` (`defaultGridLines`, `structLevels`), edit API | orthogonal grid with bubbles and extents, auto-grid max-span rule, foundation + storey levels |
| 2.3.2 Columns | `deriveColumns`, `updateColumn` | rect/square/circular + data-only L/T/plus, grid hosting, offsets, size suggestion, axial proxy, slenderness/missing-support checks |
| 2.3.3 Beams | `deriveBeams`, `updateBeam` | primary/secondary/tie/plinth/grade/ring/cantilever/hidden, span/depth limits, long-span and cantilever checks |
| 2.3.4 Shear walls | `deriveShearWalls`, `addShearWall` | drawn RCC shear walls, thickness/aspect/opening warnings |
| 2.3.5 Lintels, sills, bands | `deriveLintels`, `updateLintel` | auto lintel per opening, bearing/depth rules, missing-lintel blocking check |
| 2.3.6 Plinth, grade, tie, DPC | `deriveBeams` (plinth/grade), `deriveDpc` | plinth ring, grade ring, DPC runs with continuity and below-NGL warnings |
| 2.3.7 Footings, pile caps | `deriveFootings`, `derivePileCaps` | isolated footing P/SBC sizing with bearing status; schematic pile caps |
| 2.3.8 Retaining walls | `retainingWallCheck`, `addRetainingWall` | Rankine FOS overturning/sliding and bearing vs SBC, "not checked" without soil inputs |
| 2.3.9 Slab systems | `deriveStructSlabs`, `updateSlab` | one-way/two-way classification, thumb-rule thickness, holes, slab types catalogue |
| 2.3.10 Sizing, load path, loads | take-down in `deriveStructure`, `seismicParameters`, `windPressure`, combinations | tributary-area take-down, column capacity proxy, base shear, load combination table |
| 2.3.11 Concrete, steel, BBS | `starterRebarSets`, `barBendingSchedule`, `structQuantityTakeoff` | material grades, covers, schematic rebar sets, BBS with d^2/162, concrete/formwork quantities |
| 2.3.12 2D drawings and schedules | `structToDxf`, `structSchedules` | foundation/framing plan content on S-* layers, column/beam/footing/slab/lintel schedules |
| 2.3.13 3D structural view | `HouseScene.tsx`, `StructurePanel.tsx` | columns/beams/slabs/walls/footings/lintels/DPC, colour modes, explode, section cut, underground toggle |

The UI shows "Preliminary only - structural engineer review required before construction."
on every structural screen. No output is labelled final, safe or code-compliant.

### Verification

`npm test` reports **80 passing** (17 structural tests in `src/structure.test.mjs`),
`npx tsc --noEmit` is clean, `npm run build` succeeds and `npm run test:e2e` reports
7 passing.

## Part 2, section 2.4 - MEP

All 2.4 sub-modules are implemented on `project.mep` (schema v6), derived from the plan,
the architectural model and the structural model.

| Sub-module | Where it lives | Status |
|---|---|---|
| 2.4.1 MEP settings and levels | `design-mep.mjs` (`defaultMepSettings`, `mepLevels`), `design-mep-edit.mjs` | voltage/water/drainage/gas/climate presets, system toggles, service levels |
| 2.4.2 Electrical | `deriveElectrical`, `updateCircuit`, `updatePanel` | hosted devices, circuits with load/demand/diversity, breakers/wire, panel schedule, home-run routes, optional voltage drop |
| 2.4.3 Plumbing water supply | `derivePlumbing` | fixtures with fixture units, cold/hot routes, tanks, pump, valves |
| 2.4.4 Drainage, vent, septic | `derivePlumbing` | soil/waste/vent pipes, slopes, stack, manholes, floor drains, septic/soakaway, sewer connection |
| 2.4.5 HVAC | `deriveHvac`, `addDuct` | split units, capacity rule, refrigerant and condensate lines, sleeves, ducts, ventilation |
| 2.4.6 Gas | `deriveGas`, `updateGasAppliance` | LPG/natural, cylinder, regulator, appliance loads, pipe route, valves, location check |
| 2.4.7 Solar, fire, water treatment | `deriveSolar`, `deriveFire`, `derivePlumbing` | PV array/inverter/thermal with yield estimate, detectors/panel/bell/extinguishers, filtration/UV/RO |
| 2.4.8 Shafts and coordination | `deriveShafts`, `detectClashes`, `cutShaftOpenings` | riser shafts, footprint and column checks, hard/soft clashes, explicit slab opening edit |
| 2.4.9 2D, 3D, schedules, quantities | `MepPanel.tsx`, `FloorPlanEditor.tsx`, `HouseScene.tsx`, `design-mep-report.mjs` | M-* DXF layers, 3D services, 13 schedules, counts and cable/pipe/duct quantities |

The UI shows "Preliminary MEP layout - licensed MEP engineer review required before
construction." on every MEP screen and in every export.

### Verification

`npm test` reports **93 passing** (13 MEP tests in `src/mep.test.mjs`),
`npx tsc --noEmit` is clean, `npm run build` succeeds and `npm run test:e2e` reports
8 passing.

## Part 2, sections 2.6-2.11

Implemented on schema v7 (`project.qa`, `project.docs`, `project.interop`,
`project.render`, `project.collab`, `project.ux`) through one derivation pipeline.

| Section | Where it lives | Status |
|---|---|---|
| 2.6 Compliance and quality | `design-qa.mjs`, `QaPanel` | 34-rule engine, presets, issue register, score, snapshots, CSV |
| 2.7 Documentation | `design-docs.mjs`, `DocsPanel` | 16-sheet set (plans, roof, elevations, section, schedules, area, QA register), title block, revisions, print CSS |
| 2.8 Interoperability | `design-interop.mjs`, `InteropPanel` | ISO naming, layer and IFC maps, CRS, DXF reference import, OBJ export, export records, compatibility matrix |
| 2.9 3D and rendering | `design-render.mjs`, `RenderPanel`, `HouseScene` bridge | PBR materials, sun position, camera presets, saved views, PNG capture, sections, entourage |
| 2.10 Collaboration and data integrity | `design-collab.mjs`, `CollabPanel` | revisions with restore/diff, comments, markups, roles, audit, backup round-trip, trash, conflicts |
| 2.11 Beginner-first UX | `design-ux.mjs`, `UxPanel`, workspace | modes with progressive disclosure, glossary, shortcuts, coach marks, command palette, templates |

### Verification

`npm test` reports **109 passing**, `npx tsc --noEmit` is clean, `npm run build` succeeds
and `npm run test:e2e` reports 9 passing.
