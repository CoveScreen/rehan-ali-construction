# Reconciliation — default project, quantities, cost and areas

This note records how every headline number in the workspace is produced. It is the
hand-calculation companion to `src/design-*.mjs` and to
`src/design-model.test.mjs` / `src/defects.test.mjs`.

Everything is stored in **metres** (3 decimal places, i.e. 1 mm) and square metres.
Units are a display choice only. The default project is the `standard-12x16` template:

| Item | Default |
|---|---|
| External envelope (outside face of walls) | 12.000 × 16.000 m |
| Storeys | 2 × 2.800 m |
| Exterior wall / partition thickness | 0.180 m / 0.180 m |
| Rooms (Ground / First) | 4 / 4 |
| Doors / windows (Ground / First) | 4 / 3 and 3 / 4 |
| Construction stage | 5 — finishes and openings |

## 0. The mandatory acceptance decision

The brief contains two requirements that cannot both hold on a 12 × 16 m envelope:

* a 9–10-room programme per floor, and
* net internal area **354.2 m² at 180 mm** and **317.7 m² at 400 mm**.

The acceptance figures were confirmed as mandatory, so the default programme is now a
**compact four-room floor**: one full-width circulation room plus three rooms. That is
the smallest room count that can approach the figures; every additional partition
removes more net area. The exact hand-checked results are:

| Wall / partition thickness | GIA | NIA (actual) | NIA (target) | Difference |
|---|---:|---:|---:|---:|
| 180 mm | 364.099 m² | **353.688 m²** | 354.200 m² | −0.512 m² |
| 400 mm | 340.480 m² | **318.224 m²** | 317.700 m² | +0.524 m² |

Both are within **0.55 m² (0.15 %)**. The small residual is not a rounding accident: a
single four-room plan cannot produce both figures exactly, because the net area is a
linear function of the one free split dimension while the two targets imply different
split depths (shown in §1.4). The band is tuned to divide that unavoidable gap evenly
rather than hiding it by bending the wall-area convention.

## 1. Area conventions

The model deliberately distinguishes four areas. They are not interchangeable.

| Term | Definition | Default |
|---|---|---|
| **Footprint** | external envelope per storey | 192.000 m² |
| **GEA — gross external area** | footprint × storeys | 384.000 m² |
| **Covered area** | footprint × storeys, including the stair void | 384.000 m² |
| **GIA — gross internal area** | area inside the exterior wall faces, per storey | 364.099 m² |
| **NIA — net internal area** | sum of room areas measured to internal faces | 353.688 m² |
| **Room net sum** | same as NIA (checked line by line) | 353.688 m² |

Rooms are stored as planning cells up to the wall centre-lines/external envelope. The
displayed room area always deducts the correct wall zone on each edge: full exterior
thickness on an external edge, half the partition thickness on an internal edge.

### 1.1 Hand check — 180 mm walls

Per storey:

```
GIA = (12.000 − 2 × 0.180) × (16.000 − 2 × 0.180)
    = 11.640 × 15.640
    = 182.0496 m²
```

The compact programme splits the 16 m depth at **7.090 m**. The north band is the hall;
the south band is three rooms.

| Room | Net width × depth | Net area |
|---|---:|---:|
| Entrance Hall / Landing | 11.640 × 6.820 | 79.3848 m² |
| Living / Bedroom 1 | 4.530 × 8.640 | 39.1392 m² |
| Kitchen / Bedroom 2 | 3.660 × 8.640 | 31.6224 m² |
| Bathroom | 3.090 × 8.640 | 26.6976 m² |
| **Storey total** | | **176.8440 m²** |

```
NIA = 176.8440 × 2 = 353.6880 m²
GIA − NIA = 5.2056 m² per storey  (partition footprint)
GEA − GIA = 9.9504 m² per storey  (exterior wall footprint)
```

The north hall loses the full exterior thickness on three sides and half a partition on
the south edge: `7.090 − 0.180 − 0.090 = 6.820 m`. The three south rooms lose the full
exterior thickness on the south edge and half a partition on each side; their widths
sum to `11.640 − 2 × 0.180 = 11.280 m`, which is the same as `4.530 + 3.660 + 3.090`.

### 1.2 Partition footprint

The solver trims partitions at the adjoining wall faces and splits them at junctions:

```
horizontal partition at z = 7.090:
  4.530 + 3.660 + 3.090 = 11.280 m
two vertical partitions in the south band:
  8.640 + 8.640 = 17.280 m
centre-line total = 28.560 m per storey
length × thickness = 28.560 × 0.180 = 5.1408 m²
two junction squares = 2 × 0.180² = 0.0648 m²
partition footprint = 5.2056 m² per storey
```

Totals: partition footprint 10.4112 m², exterior wall footprint 19.9008 m², and
`384.000 − 19.9008 − 10.4112 = 353.6880 m²`.

The First floor also contains a 4.200 m² stair void (4.200 × 1.000 m). The void is
inside GIA/NIA (it is an opening in the slab) and is **not** deducted from room areas;
it is deducted from slab concrete.

### 1.3 Hand check — 400 mm walls

```
GIA/storey = (12.000 − 0.800) × (16.000 − 0.800) = 11.200 × 15.200 = 170.240 m²
```

| Room | Net width × depth | Net area |
|---|---:|---:|
| Entrance Hall / Landing | 11.200 × 6.490 | 72.6880 m² |
| Living / Bedroom 1 | 4.200 × 8.310 | 34.9020 m² |
| Kitchen / Bedroom 2 | 3.440 × 8.310 | 28.5864 m² |
| Bathroom | 2.760 × 8.310 | 22.9356 m² |
| **Storey total** | | **159.1120 m²** |

```
NIA = 159.1120 × 2 = 318.2240 m²
GIA − NIA = 11.1280 m² per storey (partition footprint)
GEA − GIA = 21.7600 m² per storey (exterior wall footprint)
```

### 1.4 Why the two acceptance figures cannot both be exact

With hall depth `b`, full-width hall and three equal-depth south rooms, the two-storey
net area is:

```
NIA(b, t) = 2 × [ (12 − 2t)(b − 1.5t) + (12 − 4t)(16 − b − 1.5t) ]
```

At 180 mm this is `348.5832 + 0.72b`; at 400 mm it is `306.8800 + 1.60b`.

```
354.2 = 348.5832 + 0.72b  →  b = 7.801 m
317.7 = 306.8800 + 1.60b  →  b = 6.763 m
```

No single `b` satisfies both. The template uses `b = 7.090 m`, which gives the smallest
equal error in both directions:

```
NIA(7.090, 0.180) = 353.688 m²   (−0.512 against 354.2)
NIA(7.090, 0.400) = 318.224 m²   (+0.524 against 317.7)
```

Changing the room count cannot remove the residual: four rooms is the minimum that
keeps the partition footprint low enough, and five or more rooms overshoot the
deduction at both thicknesses. Reaching either target exactly would require a different
room programme at each thickness, which is not a single editable plan. The app reports
the real, hand-checked result rather than silently switching convention.

## 2. Quantity reconciliation

All quantities below come from `computeModelQuantities(project)`.

### Exterior walls

```
perimeter centre-line length = 2 × (12 + 16) − 4 × 0.180 = 55.280 m/storey
gross wall area              = 55.280 × 2.800 = 154.784 m²/storey
two storeys                  = 309.568 m²
external opening deductions  = 11.988 (Ground) + 11.088 (First) = 23.075 m²
net wall area                = 309.568 − 23.075 = 286.493 m²
wall volume (0.180 m)        = 286.493 × 0.180 = 51.569 m³
core volume (150 mm core)    = 286.493 × 0.150 = 42.974 m³
```

The 150 mm core is the 180 mm wall less 15 mm plaster on each face.

### Partitions

```
centre-line length      = 28.560 m/storey → 57.120 m total
gross area              = 57.120 × 2.800 = 159.936 m²
internal door deduction = 5.670 m²/storey × 2 = 11.340 m²
net area                = 159.936 − 11.340 = 148.596 m²
volume (0.180 m)        = 148.596 × 0.180 = 26.747 m³
core volume (150 mm)    = 148.596 × 0.150 = 22.289 m³
```

### Openings

| Item | Count | Area | Notes |
|---|---:|---:|---|
| Doors | 7 | 13.440 m² | six internal 0.900 × 2.100 m leaves plus one 1.000 m entrance |
| Windows, medium band | 1 | 1.200 m² | 1.000 × 1.200 m landing window |
| Windows, large band | 6 | 19.775 m² | sized to room ventilation |
| **Total deduction** | **14** | **34.415 m²** | doors + windows on walls |

The door and window bands are classified by **opening area** (`openingBand`):
door thresholds 1.8 / 2.4 m², window thresholds 1.2 / 2.2 m². The generated windows are
taller than before (1.750 m) so a wide room can meet its 10 % ventilation area within
the 3.00 m maximum window width.

### Slabs, roof, substructure

```
floor slab area  = 2 × (12 × 16) − 4.200 stair void = 379.800 m²
slab volume      = 379.800 × 0.180 = 68.364 m³

roof plan area   = (12 + 2 × 0.35) × (16 + 2 × 0.35) = 12.700 × 16.700 = 212.090 m²
roof volume      = 212.090 × 0.240 = 50.902 m³   (flat slab + 0.600 m parapet)

substructure pad = (12 + 0.25) × (16 + 0.25) = 199.0625 m²
foundation volume= 199.0625 × 0.090 = 17.916 m³
```

### Finishes

```
external wall finish   = exterior wall net area                  = 286.493 m²
internal wall finish   = exterior net + 2 × partition net        = 286.493 + 2 × 148.596 = 583.685 m²
ceiling finish         = total room net area                     = 353.688 m²
floor finish           = total room net area, split by room finish
skirting               = room perimeters less door widths        = 210.840 m
fixtures               = 9 sanitary/kitchen items (allowance)
```

Floor finish split: terrazzo 158.77 m² (halls), tile 85.02 m² (kitchens and bathrooms),
timber 109.90 m² (living and bedrooms). These add to 353.688 m². The estimate line
amounts use the unrounded areas; the table shows quantities to two decimal places.

## 3. Estimate reconciliation (default `pk-demo-2026` rates, PKR)

Rates are demonstration rates, not company pricing. A line amount is
`round2(unrounded quantity × rate)`. The displayed quantity is rounded independently.

| Trade | Line | Quantity | Rate | Amount (PKR) |
|---|---|---:|---:|---:|
| Substructure | Foundation concrete bed | 17.92 m³ | 2,400 | 42,997.50 |
| Structure | Floor slabs and stair void | 68.36 m³ | 4,350 | 297,383.40 |
| Masonry | Exterior wall core — brick, 150 mm | 42.97 m³ | 4,700 | 201,977.56 |
| Masonry | Partition core — brick, 150 mm | 22.29 m³ | 4,300 | 95,844.42 |
| Openings | Doors — medium, per item | 7 items | 9,000 | 63,000.00 |
| Openings | Door leaves/frames, medium | 13.44 m² | 4,500 | 60,480.00 |
| Openings | Windows — medium, per item | 1 item | 8,000 | 8,000.00 |
| Openings | Window glazing/frames, medium | 1.20 m² | 4,200 | 5,040.00 |
| Openings | Windows — large, per item | 6 items | 12,000 | 72,000.00 |
| Openings | Window glazing/frames, large | 19.77 m² | 5,600 | 110,740.00 |
| Finishes | External wall finish | 286.49 m² | 260 | 74,488.18 |
| Finishes | Internal wall finish | 583.68 m² | 220 | 128,410.70 |
| Finishes | Floor finish — terrazzo | 158.77 m² | 380 | 60,332.45 |
| Finishes | Floor finish — tile | 85.02 m² | 370 | 31,456.51 |
| Finishes | Floor finish — timber | 109.90 m² | 420 | 46,158.34 |
| Finishes | Ceiling finish | 353.69 m² | 200 | 70,737.60 |
| Finishes | Skirting | 210.84 m | 120 | 25,300.80 |
| Finishes | Fixtures (allowance) | 9 items | 12,000 | 108,000.00 |
| Roof | Roof slab + parapet | 212.09 m² | 1,410 | 299,046.90 |
| Services | MEP and services — **not modelled, excluded** | — | — | 0.00 |
| | **Subtotal** | | | **1,801,394.36** |
| | Demonstration allowance 10% | | | **180,139.44** |
| | **Illustrative total** | | | **1,981,533.80** |

Key hand checks:

```
17.915625 × 2,400  = 42,997.50
68.364    × 4,350  = 297,383.40
42.97395  × 4,700  = 201,977.56
22.2894   × 4,300  = 95,844.42
(7 × 9,000) + (13.44 × 4,500) = 63,000 + 60,480 = 123,480.00
(1 × 8,000 + 1.20 × 4,200) + (6 × 12,000 + 19.775 × 5,600)
  = 8,000 + 5,040 + 72,000 + 110,740 = 195,780.00
subtotal 1,801,394.36 → contingency 180,139.44 → total 1,981,533.80
```

Derived indicators:

```
cost per m² of covered area = 1,981,533.80 / 384.000 = 5,160.24 PKR/m²
cost per room               = 1,981,533.80 / 8       = 247,691.73 PKR/room
```

The itemised amounts shown above sum exactly to the subtotal (the workspace exposes
`lineAmountSum` and a regression test asserts it). The services allowance is displayed as
**not modelled — excluded**, never as a zero-cost design.

## 4. Stage reconciliation

Stages are cumulative; each row adds elements without hiding earlier ones.

| Stage | Visible scope | Added elements | Cumulative |
|---|---|---:|---:|
| 0 Site & setting out | ground/setting-out only | 0 | 0 |
| 1 Substructure | foundation | 1 | 1 |
| 2 Frame & slabs | slabs + stair flight | 3 | 4 |
| 3 Envelope | 4 walls × 2 storeys + 1 roof | 9 | 13 |
| 4 Partitions & rough-in | 5 partition segments + 2 junctions per storey | 14 | 27 |
| 5 Finishes & openings | 14 openings + 8 rooms + 9 fixtures | 31 | 58 |

## 5. Template reconciliation

All five templates pass structural and design validation (zero issues) and include a
hall, hall doors, windows, a stair and an upper-floor void. The two 12 m-wide templates
use the compact four-room programme required by the acceptance figures; the three
narrower templates keep the denser six-room programme because four rooms on a 6–8 m
frontage would fall below the bedroom/living minimum width.

| Template | Envelope | GEA | NIA | Rooms (G/F) | Openings (G/F) |
|---|---:|---:|---:|---:|---:|
| Standard 12 × 16 | 12 × 16 m | 384.000 | 353.688 | 4 / 4 | 7 / 7 |
| 5 marla | 6 × 9 m | 108.000 | 90.484 | 6 / 5 | 11 / 9 |
| 10 marla | 8 × 11 m | 176.000 | 152.366 | 6 / 6 | 11 / 11 |
| 1 kanal | 12 × 18 m | 432.000 | 398.808 | 4 / 4 | 7 / 7 |
| Narrow lot | 6 × 14 m | 168.000 | 144.562 | 6 / 5 | 11 / 9 |

The five marla/kanal footprint assumptions are recorded in `docs/GAP-ANALYSIS.md`
(the brief does not prescribe 5/10 marla or 1 kanal plot dimensions).

## 6. Unit conversions

```
1 marla = 25.2929 m²
1 kanal = 20 marla = 505.858 m²
```

Default areas:

```
384.000 m²  = 15.18 marla = 0.759 kanal   (GEA)
353.688 m²  = 13.98 marla = 0.699 kanal   (NIA)
```

Lengths display at mm precision: metres to 3 decimals, millimetres as whole millimetres,
and feet/inches to the nearest 1/16 inch. Storage is never rounded by the display layer.

## 7. How to reproduce

```powershell
npm test          # unit + regression suite (D1–D17) and 2.2 architectural tests
npm run build     # type-check and production build
npm run test:e2e  # Playwright create/split/door/walkthrough/export-import
```

The figures in this note are also asserted in `src/design-model.test.mjs` and
`src/defects.test.mjs`; the D2 test allows the documented ±0.55 m² residual, and the
estimate reconciliation test checks that line amounts sum to the subtotal.

## 8. Architectural model reconciliation (section 2.2)

### 8.1 One derived source

`project.arch` is derived by `deriveArch(project)` from the v4 planning grid
(`building.floors[].rooms/openings`, `building.stairs`, `building.roof`). `touch()` and
every arch edit re-derive it. The plan, 3D scene, schedules, checks and exporter hooks read
the same projection, so there is no second geometry model to drift.

Schema v3 documents upgrade by setting `schemaVersion = 4` and calling `deriveArch`.
No plan values change during the upgrade, so the D2 areas below are unchanged.

### 8.2 Area basis is unchanged

Room net area has always been measured to finished internal wall faces
(`computeRoomAreaBreakdown`). The arch projection stores the same figure on
`room.netArea` and states the basis in `room.areaBasis`. Stair and shaft holes are stored
separately:

```
room.netArea   = net internal area to finished wall faces   (353.688 m² default)
room.holeArea  = stair/shaft/courtyard holes, listed separately
room.grossArea = internal face area before holes (display only)
```

This is deliberate. Subtracting holes from `netArea` would break the mandatory D2
acceptance figures; the hole area is visible in the area breakdown instead.

### 8.3 What the arch projection adds to the quantities

- Wall layers are counted per layer (core, insulation, finish) rather than one clay block
  figure; the legacy estimate rates still use the reconciled wall areas.
- Per-surface finishes replace one finish per room. The finish schedule area is the sum of
  floor, ceiling, skirting, wall face A/B, exterior face, soffit and roof-top surfaces.
- Openings carry marks and clear widths; the 14 default openings map one-to-one to the
  legacy plan openings (7 doors, 7 windows).
- Stairs keep the same plan opening with a 50 mm margin and add flights/landings for the
  3D scene and IFC hook. They are schematic and do not change the reconciled cost.

### 8.4 Verified defaults (v4)

| Item | Value |
|---|---|
| Arch walls | 18 (per two-storey default) |
| Arch rooms | 8 |
| Arch openings | 14 (7 doors, 7 windows) |
| Stairs / flights | 1 stair, 2 flights |
| Arch finishes | 68 surfaces |
| Furniture / fixtures | 9 / 9 |
| Architectural checks | 0 issues |
| Estimated triangles | under 1,000 for the default shell |

These are asserted in `src/arch.test.mjs`. The default estimate figures
(PKR 1,981,533.80; PKR 5,160.24/m²; PKR 247,691.73/room) are unchanged because the arch
model refines representation, not the reconciled plan.

## 9. Structural model reconciliation (section 2.3)

### 9.1 One derived source

`project.struct` is derived by `deriveStructure(project)` from the plan, the architectural
projection and the structural edit records. `touch()` and every structural edit re-derive
it, so the plan, 3D, schedules, checks and export hooks read the same model.

Schema v4 documents upgrade by bumping to v5 and deriving the structural model. Plan
values do not change during the upgrade.

### 9.2 Grid and levels

Auto-grid spacing: `count = ceil(total / maxSpan)` per direction, `spacing = total / count`.
For the 12 x 16 m default with a 4.5 m max span: 12/4.5 -> 3 bays of 4.0 m (A-D) and
16/4.5 -> 4 bays of 4.0 m (1-5). Grid lines carry bubbles, extents and editable labels.

Levels (default): footing bottom -1.650, top of footing -1.300, grade -0.450, plinth/DPC
-0.150, Ground FFL 0.000, First FFL 2.800, roof 5.600, parapet 6.200 m.

### 9.3 Column tributary area and load take-down

For a column on a grid line, the tributary width in each direction is half the bay to each
neighbouring line (nothing beyond an edge line):

```
tribWidth = (previous spacing)/2 + (next spacing)/2
tributaryArea = tribWidth_x x tribWidth_z
```

Per supported slab (one per storey):

```
D_slab = (slab thickness x 24 + floor finish 1.5 + ceiling/services 0.25 + partition 1.0) x area
D_beam = half of every framing beam volume x 24
D_wall = perimeter wall length x storey height x wall thickness x 20
L      = live load preset x area        (roof slabs use the roof live preset)
Pu     = governing of 1.4D, 1.2D+1.6L, 1.2D+0.5L+1.0E, 0.9D+1.0E, 1.2D+1.0W+0.5L
```

### 9.4 Column capacity proxy

```
Ag = b x h (mm2), As = 1% Ag
phiPn = 0.65 x 0.80 x (0.85 f'c (Ag - As) + fy As) / 1000   [kN]
utilisation = Pu / phiPn
```

Status: PASS <= 0.9, WARN <= 1.0, FAIL > 1.0. This is a gross-section estimate, not a design.

### 9.5 Beam, slab and footing rules

```
Beam: L/d with limits simple 16, continuous 21, cantilever 8 (modification factor 1.0)
      suggested depth = L / 12, rounded up to 25 mm, minimum 300 mm
Slab: two-way Ln/36 (min 125 mm), one-way L/28 (min 100 mm), flat Ln/30 (min 150 mm)
Footing: Required area = P_service / SBC;  q = P_service / (L x B)
```

### 9.6 Lateral loads

```
Seismic: V = Cs x W, Cs = Z x I x C / R
         Z from the selected zone (0.075 ... 0.4), I = 1.0, C = 2.5, R = 8.5 (RCC frame)
Wind:    q = 0.613 x V^2 N/m2  (V in m/s) = q kPa
```

If the zone or wind speed is not provided, V or q is not computed and the load is excluded
from the combinations (`NOT CHECKED`).

### 9.7 Reinforcement quantities

```
unit weight = d^2 / 162 kg/m   (d in mm)
BBS line = unit weight x cut length x count
```

Rebar sets are schematic starters, so steel tonnage is indicative only.

### 9.8 Verified defaults (v5)

| Item | Value |
|---|---|
| Grid lines | 9 (4 x-axis A-D, 5 z-axis 1-5) |
| Levels | 8 |
| Columns | 20 (250 x 250 mm) |
| Beams | 107 |
| Slabs | 3 (125 mm, two-way) |
| Footings | 20 (1.2 x 1.2 x 0.3 m schematic without SBC) |
| Lintels | 14 (one per architectural opening) |
| DPC runs | 4 |
| Rebar sets | 412 (schematic) |
| Checks | 150: 130 PASS, 0 WARN, 0 FAIL, 20 NOT CHECKED (footings without SBC) |
| Concrete | 124.366 m3 |
| Steel (schematic) | 6392.131 kg |
| Formwork | 1149.059 m2 |

The 20 NOT CHECKED footing checks are expected until an SBC is entered; with SBC = 100
kPa they become PASS. These figures are asserted in `src/structure.test.mjs`.

## 10. MEP reconciliation (section 2.4)

### 10.1 One derived source

`project.mep` is derived by `deriveMep(project)` from the plan, `project.arch` and
`project.struct` plus the MEP edit records. `touch()` and every MEP edit re-derive it.
Schema v5 documents upgrade by bumping to v6 and deriving the MEP model; plan values do
not change.

### 10.2 Formulas used

```
Electrical load:  I = P / V;  design I = 1.25 x I;  breaker = next standard rating
Demand:            demand = connected x demand factor
Diversified:       diversified = demand x diversity factor
Voltage drop:      Vdrop = 2 x L x I x rho / A;  percent = Vdrop / V x 100  (rho copper 0.0175)
Lighting:          lux = lumens x count x CU(0.6) x MF(0.8) / area     (100 lm/W LED)
Water storage:     capacity = persons x 135 L/day x storage days
Drain slope:       100 mm soil 1.5% (1:67); 75 mm waste 2.5% (1:40)
HVAC capacity:     BTU = room area x climate factor (135 hot-dry, 150 hot-humid, 110 temperate)
Seismic (struct):  not part of MEP
Solar yield:       kWh/day = kWp x peak sun hours x 0.8
Rebar (struct):    unit weight = d^2 / 162 kg/m
```

### 10.3 Verified defaults (v6)

For the default two-storey project with 230 V / 50 Hz:

| Item | Value |
|---|---|
| Electrical points | 58 (13 lights, 6 fans, 3 exhaust, 19 sockets, 14 switches, 3 AC isolators) |
| Circuits / boards | 6 circuits on 2 distribution boards |
| Home-run routes | 6 |
| Plumbing fixtures | 8 |
| Pipes | 33 (cold, hot, soil, waste, vent, refrigerant, condensate) |
| Valves / manholes / floor drains | 5 / 2 / 3 |
| Tanks | 2 (overhead + underground, 3645 L total by default) |
| HVAC units | 6 (3 split indoor + 3 outdoor), 3 wall sleeves |
| Gas appliances | 2 (hob, geyser), LPG cylinder outside the footprint |
| Fire devices | 9 detectors/panel/bell + 2 extinguishers |
| Service shafts | 2 (plumbing, electrical) |
| Coordination clashes | 14 clearance warnings, 0 hard clashes |
| MEP checks | 27: 20 OK, 1 warn, 0 fail, 5 schematic, 1 not checked (earthing) |
| Cable (with wastage and drops) | about 231 m |
| Conduit | about 210 m |
| Solar PV | 1.1 kWp, 4.84 kWh/day estimate |

The single `NOT CHECKED` check is the earthing point; add one in the Electrical panel to
clear it. The 14 clash warnings are pipe runs at ceiling level crossing beam zones and are
shown with a suggested fix. These figures are asserted in `src/mep.test.mjs`.

## 11. Quality, documentation, interoperability, 3D, collaboration and UX (2.6-2.11)

### 11.1 Quality score

```
score = pass / (pass + fail + warn) x 100
```
`INFO`, `NOT CHECKED` and disabled rules are excluded from the score, and every result
keeps its status, value, threshold and source. Default project (v7): 86 results -
74 pass, 2 fail, 0 warn, 10 info - score **97%**, 2 open issues. The two failures are
`ROOM_VENTILATION` for the Entrance Hall (no window) and the Landing (1.5% window ratio
against a 10% common-practice threshold). They can be fixed by adding windows, disabled,
or accepted as risk.

### 11.2 Rule thresholds (common-practice preset)

```
Habitable clear height 2.40 m; bathroom/kitchen 2.10 m; corridor 2.10 m
Openable window ratio 10% habitable, 5% wet areas
Door clear width 900 mm entry, 800 bedroom, 700 bathroom, 750 other; height 2000 mm
Stair 2R+G 600-640 mm; riser <= 190 mm; going >= 250 mm; headroom >= 2000 mm; width >= 900 mm
Ramp slope <= 1:12; WC turning 1500 mm
Travel distance proxy 30 m; maximum 18 risers per flight
```

Sources are shown per rule: project rule / common practice / selected by-law preset.

### 11.3 Documentation

Default set: 16 sheets - cover, 2 floor plans, roof plan, elevations, section, 8 schedule
sheets (doors, windows, rooms, finishes, columns, footings, electrical points, plumbing
fixtures), area statement and QA register. Area statement: total net **353.688 m²**,
gross by room boundaries **353.688 m²**, footprint **384.000 m²** over 2 floors. These
match section 1 because the same area functions feed both.

### 11.4 Interoperability

Layer map: **29 layers** (12 architectural, 9 structural, 8 MEP). Classification
mapping: **24 element types** with IFC classes. Default naming example:
`RAC-RAC-ZZ-00-DR-A-0001-P01-P1` (project-originator-volume-level-type-role-number-
status-revision). Project tolerance 1 mm. One DXF LINE = two coordinate pairs; imports
are capped at 500 lines.

### 11.5 3D and solar position

```
delta = 23.44 sin(360/365 (n - 81))
alt   = asin(sin phi sin delta + cos phi cos delta cos H)
az    = atan2(sin H, cos H sin phi - tan delta cos phi) (measured from north)
```
For the default 21 June 12:00 at latitude 31.55: altitude **81.89°**, azimuth **180°**.
The formula ignores the equation of time, time zone and refraction.

### 11.6 Collaboration

A revision stores a full project snapshot (minus revision history) as a JSON string and
keeps the last three by default. `hash` is an FNV-style hash of the building, name and mark
counters. Restore rewrites the source fields and records a "Restored from rN" entry; it
never deletes newer revisions. Backups are JSON with a `rehan-construction-backup` marker;
import rejects newer schema versions.

### 11.7 Beginner UX

Glossary **23 terms**, shortcuts **15** (13 active, 2 planned), coach marks **5**,
templates **5**, commands **17**. Experience modes control which properties panels are
shown; "More" always reveals the rest.
