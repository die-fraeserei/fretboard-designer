# Fretboard Designer: Design & Architecture

This is the living design document. Every iteration updates it. Decisions are recorded here together with their
rationale.

## 1. Goal

Fretboard Designer is a browser application for designing fretboards. It targets nylon-string and steel-string guitars
first, and later basses and any other instrument that is fretted, or fretless in the sense of "originally fretted, frets
removed". It provides:

- parameter entry with per-type presets; every value stays editable
- switchable units (mm / inch)
- a UI in English, prepared for German and other languages
- a 2D and 3D preview
- exports to CAD formats: DXF, STL (and STEP later)
- G-code (`.nc`) generated directly for a **MASSO** CNC controller, for a two-sided machining job

## 2. Tech stack

| Concern       | Choice                                               | Why                                                                     |
| ------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| UI            | React + TypeScript (strict)                          | Requested; strict TS catches unit and geometry mix-ups early            |
| Build         | Vite                                                 | Requested; fast; simple static output for GitHub Pages                  |
| State         | zustand                                              | Small, no boilerplate; easy to persist to localStorage / URL            |
| i18n          | i18next + react-i18next                              | De-facto standard; JSON locale files; fallback to English               |
| 3D            | three.js via @react-three/fiber + drei (iteration 3) | Declarative 3D in React; three's ecosystem                              |
| Validation    | zod (iteration 1)                                    | One schema for types, defaults, URL/localStorage parsing and validation |
| Unit tests    | Vitest + React Testing Library + jsdom               | Native to Vite                                                          |
| E2E tests     | Playwright (Chromium)                                | Real browser incl. WebGL, file downloads, screenshots                   |
| Lint / format | ESLint (typescript-eslint, react-hooks) + Prettier   |                                                                         |
| CI / hosting  | GitHub Actions → GitHub Pages                        | Requested                                                               |

## 3. Architecture

```
src/
  core/        pure TypeScript: no React, no three.js; fully unit tested
    params.ts  FretboardParams type + schema + cross-field validation
    presets.ts instrument types (nylon, steel, …): a registry of default parameter sets
    units.ts   mm <-> inch, formatting
    geometry/  frets, outline, strings, surface (radius), slots
    mesh/      triangle mesh of the board (shared by the 3D view and STL export)
    export/    dxf.ts, stl.ts
    cam/       tools, job/setups, operations, toolpath IR, MASSO post-processor, G-code simulator
  state/       zustand store (params, unit, language, CAM job settings), persistence
  i18n/        i18next setup, locales/*.json
  ui/          React components
tests/e2e/     Playwright specs
```

**Key principle: the UI never computes geometry.** Data flows in one direction:

```
params ──► core/geometry ──► 2D SVG view
                        ├──► core/mesh ──► 3D view / STL
                        ├──► core/export/dxf
                        └──► core/cam ops ──► toolpath IR ──► MASSO post ──► .nc
```

As a result, almost all correctness can be verified with fast unit tests without a browser.

### 3.1 UI and state (iteration 2)

- **State** lives in one zustand store, `state/designStore.ts`. It holds `params` (always mm) and `unit` (display unit only). It is persisted to `localStorage` under `fretboard-designer.design`, and data loaded from storage is validated with the zod schema. Invalid stored data is discarded.
- **Shareable URL:** the URL hash always contains the current design as `#design=<base64url(JSON)>`, with a format version (`core/share.ts`). The address bar is therefore always a share link; "Copy share link" copies it. On startup, a valid design in the URL wins over `localStorage`.
- **Language** is persisted separately (`fretboard-designer.language`) and also sets `<html lang>`.
- **Number inputs** (`ui/NumberField.tsx`):
  - Values are shown in the display unit, with up to 3 decimals for mm and 4 for inches, without trailing zeros.
  - While a field has focus, the raw text is kept, so partial input like `6.` is not reformatted. Every parseable keystroke updates the model (live preview). On blur the field shows the formatted value.
  - A **decimal comma** is accepted as well as a point.
  - Non-numeric text shows "Please enter a number." and leaves the model unchanged.
- **Validation messages** appear at the field (`aria-invalid` and `aria-describedby`). The main area lists all issues instead of the drawing. Interpolated lengths are shown in the display unit.
- **Radius:** a single "Flat (no radius)" checkbox switches both ends together, so the invalid mixed state can't be selected in the UI. Switching to radiused uses 406.4 mm (16″), or keeps existing values.
- **Conditional fields:**
  - The binding width is shown only with blind binding.
  - On fretless boards the slot width and depth are hidden. Fret line width and depth appear once fret lines are enabled.
- **Presets:** choosing a preset replaces all parameters. If the values differ from the preset, the panel shows "Modified from preset" with a reset button.
- **2D top view** (`ui/TopView2D.tsx`, SVG):
  - It is drawn directly in board millimetres via the group transform `matrix(0,-1,1,0,0,0)`: board Y maps to screen right (nut on the left) and board X maps to screen up (treble on top). This is the board seen from above (+Z).
  - It shows the outline, centerline, slots as rectangles (with blind-binding ends visible), outer strings, fret numbers, overall length and the widths at nut and end.
  - On a plain fretless board, dashed lines show the fret positions.
- **3D view** (`ui/View3D.tsx`, iteration 3):
  - Uses React Three Fiber and drei. It is **lazy-loaded** (`React.lazy`), so three.js (≈ 260 kB gzip) is only downloaded when the "3D view" tab is opened.
  - The scene uses the board coordinates directly, with `camera.up = +Z`.
  - Smooth shading on the radius and hard edges at slots and sides come from `toCreasedNormals` (30°).
  - Orbit controls, an axis gizmo (X red, Y green, Z blue) and optional outer strings.
  - If WebGL is missing, the view shows a message instead; an error boundary catches rendering errors.
  - `preserveDrawingBuffer` is on, so the E2E test (and later an image export) can read the pixels.
- **Testing the 3D view:**
  - jsdom has no WebGL, so `src/test/setup.ts` replaces `View3D` with a stub in unit and component tests.
  - Playwright tests the real rendering in headless Chromium (SwiftShader WebGL). The container exposes `data-ready` and `data-triangles`, and the test checks that enough canvas pixels have the wood colour.
- **Dimensions panel** (`ui/DerivedInfo.tsx`): board length, fret count, max. crown thickness, the nut / 12th / end stations, and a fret table (distance from nut and from the previous fret, slot length).

## 4. Conventions

### 4.1 Units

- **All internal values are millimetres.** Conversion happens only at the UI boundary and in exports.
- The UI shows 2 decimals for mm and 3 decimals for inches.
- Exports carry their own unit: G-code uses `G21`/`G20`, DXF uses the `$INSUNITS` header.

### 4.2 Coordinate system

This convention is fixed and used everywhere: geometry, the 3D view, DXF/STL and the CAM work coordinate system (WCS).

| Axis  | Meaning              | Origin                    | Positive direction          |
| ----- | -------------------- | ------------------------- | --------------------------- |
| **X** | width                | centerline                | towards the treble side     |
| **Y** | length (along scale) | nut edge of the board     | towards body / soundhole    |
| **Z** | height / thickness   | glue face (back of board) | towards the playing surface |

### 4.3 Terminology

- "Saddle" in the original requirements means the **nut** (German _Sattel_). The UI says "Nut", and the German
  translation will say "Sattel". "Radius at saddle" is therefore the radius at the nut.

## 5. Parameters and presets

| Parameter                         | Nylon guitar  | Steel-string guitar |
| --------------------------------- | ------------- | ------------------- |
| Scale length                      | 650           | 645                 |
| Number of frets                   | 19            | 20                  |
| Width at nut                      | 52            | 44                  |
| Width at 12th fret                | 62            | 54                  |
| Edge → bass string                | 4.5\*         | 4.5\*               |
| Edge → treble string              | 4.5\*         | 4.5\*               |
| Radius at nut                     | flat          | 406.5               |
| Radius at 12th fret               | flat          | 406.5               |
| Thickness (at the edges, see 6.4) | 5             | 5                   |
| Fret slot width                   | 0.6           | 0.6\*               |
| Fret slot depth                   | 2.5           | 2.5                 |
| Blind binding                     | off\*         | off\*               |
| Blind binding width               | 2.0\*         | 2.0\*               |
| Extra length after last fret      | 15            | 15                  |
| Fretless / optional fret lines    | off\* / off\* | off\* / off\*       |
| Fret line width / depth           | 0.6\* / 1.0\* | 0.6\* / 1.0\*       |

All values are in mm. Values marked `*` were not given in the requirements; they are proposed defaults.

The presets are a **registry**. Adding a type (e.g. a 34" bass) means adding one entry. Selecting a preset overwrites
all parameters with its defaults; after that, each value can be edited freely.

## 6. Geometry

### 6.1 Fret positions

12-TET: `y_n = L − L / 2^(n/12)`, where `L` is the scale length and n = 1…N.

Each fret is stored as a **line segment** (two endpoints), not only as a Y value. This keeps the door open for fanned /
multiscale frets later.

### 6.2 Outline / width

The width tapers linearly through `(0, W_nut)` and `(L/2, W_12)`. It is extrapolated up to the board end
`y_end = y_N + extraLength`. The half-width is `hw(y) = W(y)/2`.

### 6.3 Strings

The edge-to-string distances (bass and treble) are constant along the length, so the outer strings run parallel to the
board edges. They are used for the preview and for validation, e.g. to check that the strings lie on the board.

### 6.4 Radius and thickness

- The radius `R(y)` is interpolated linearly between `R_nut` at `y = 0` and `R_12` at `y = L/2`, and extrapolated
  beyond. This gives a conical compound radius. `flat` means `R = ∞`.
- **Thickness `T` is the edge thickness**: the material left at both edges of the board. It is constant along the whole
  length.
- The sagitta at y is `s(y) = R(y) − √(R(y)² − hw(y)²)`; it is 0 for flat boards.
- The top surface is `z(x, y) = T + s(y) − (R(y) − √(R(y)² − x²))`. This yields `z = T` at the edges (`x = ±hw(y)`) and
  `z = T + s(y)` on the centerline. The crown is therefore thicker than the edges, and it grows towards the body as the
  board widens.
- Example: steel preset at the nut: `s = 406.5 − √(406.5² − 22²) ≈ 0.596 mm`, so the crown is about 5.6 mm.
- The required blank thickness is `T + max s(y)` plus a facing allowance.

### 6.5 Fret slots

- Slots are centered on the fret line, with width `slotWidth`.
- **The depth is measured from the local top surface**, so the slot bottom follows the radius.
- With **blind binding**, a slot spans `|x| ≤ hw_min − bindingWidth`. Here `hw_min` is the smaller half-width at the two
  long sides of the slot (`y_n ± slotWidth/2`), so at least `bindingWidth` of material remains everywhere. Otherwise the
  slot runs through both edges.
- The slot bottom is at `z = surfaceZ(x, y_n) − depth`. At the edges this is `T − depth`, so validation requires
  `depth < T`.

### 6.6 Validation

`core/validation.ts` checks every parameter set before any geometry is derived; `computeFretboard()` returns either the
geometry or a list of issues. Each issue holds a field, a code that maps to the i18n key `validation.<code>`, and
interpolation values in mm. The rules are:

- Lengths must be positive. Edge distances and extra length may be zero but not negative. The fret count must be a whole
  number from 1 to 36.
- The width taper must not reach zero width within the board.
- The outer strings must fit on the board: `edgeBass + edgeTreble` must be smaller than the narrowest width, which is at
  the nut or at the end.
- **Radius:** the nut and 12th-fret radius must both be flat or both be set. A flat-to-radiused transition is not
  supported. The radius must also be larger than the half width along the whole board. `R − hw` is linear in `y`, so
  checking both ends suffices.
- Slot depth, or fret line depth on fretless boards with lines, must be less than the edge thickness `T`.
- Blind binding width must be positive and smaller than the narrowest half width.
- Slots (fret slots, or fret lines on fretless boards) must not overlap: their width must be smaller than the smallest fret spacing, which is between the last two frets.
- The extra length after the last fret must be more than half the slot width, so the last slot ends inside the board. A fretless board without lines has no minimum.

### 6.7 Module layout (iteration 1)

| Module                     | Contents                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------- |
| `core/params.ts`           | `FretboardParams`, zod schema (structure only), validation codes                   |
| `core/presets.ts`          | preset registry, `paramsFromPreset(id, overrides)`                                 |
| `core/validation.ts`       | `validateParams()`                                                                 |
| `core/fretboard.ts`        | `computeFretboard()`: one entry point returning geometry + reference stations      |
| `core/geometry/scale.ts`   | `fretDistance()`                                                                   |
| `core/geometry/frets.ts`   | fret lines                                                                         |
| `core/geometry/outline.ts` | `widthAt()`, `halfWidthAt()`, `boardLength()`, outline polygon (counter-clockwise) |
| `core/geometry/strings.ts` | outer string lines                                                                 |
| `core/geometry/surface.ts` | `radiusAt()`, `sagitta()`, `surfaceZ()`, crown thickness                           |
| `core/geometry/slots.ts`   | fret slots / fret lines, blind binding, `slotBottomZ()`                            |

Property-based tests (`fast-check`) generate realistic random parameter sets (`core/test-utils.ts`). They check
invariants such as edge thickness = T, frets strictly increasing, slots within the board and binding kept.

### 6.8 Fretless

By default a fretless board has no slots. Optionally it gets **fret lines**: shallow engraved or inlay slots of
configurable width and depth at the fret positions.

### 6.9 Triangle mesh (iteration 3)

`core/mesh/fretboardMesh.ts` builds the board as a **closed, consistently oriented triangle mesh**. The same mesh serves the 3D view and, from iteration 4, the STL export.

- **Grid:**
  - **Rows** (Y) lie exactly on every slot edge (`y_n ± w/2`), the nut and the board end. They are subdivided so they are at most 10 mm apart.
  - **Columns** are given as `u ∈ [−1, 1]`, a fraction of the local half width, so the tapered board edges are exact (`u = ±1`). There are 24 uniform segments for the radius, plus the blind slot end columns.
- **Cells:** every grid cell is either solid (top = `surfaceZ`) or part of a slot (top = `surfaceZ − depth`).
- **Vertices:** each grid point has up to three vertices: **T** (top), **B** (slot bottom) and **D** (z = 0).
- **Faces:** top cells, slot bottoms, the bottom face, vertical walls between solid and slot cells (along rows: slot walls; along columns: blind slot ends), and the four side walls. The side walls are triangulated as "ladders" between the vertical T/B/D chains of neighbouring boundary points, so there are no T-junctions.
- Every triangle is oriented by comparing its normal with the known outward direction of its face.
- **Blind slot ends** lie on the column `u = xMax / hw_narrow`. They are exact at the slot's narrower edge and at most a few µm further out at the wider edge, so the binding is never thinner than configured. Columns closer than `1e-5` in `u` are merged to avoid sliver triangles.
- **Tests** (`core/mesh/analysis.ts`):
  - Every undirected edge is shared by exactly 2 triangles and no directed edge is used twice (closed and consistently oriented).
  - The Euler characteristic is `V − E + F = 2`.
  - There are no degenerate triangles.
  - The bounds are right, and slot bottoms lie exactly `depth` below the surface.
  - The mesh volume (divergence theorem) matches the **analytic volume** (`core/geometry/volume.ts`: the exact section area of the circular arc, integrated with Simpson's rule, minus `depth × slot footprint`). It matches to 1e-6 for flat boards and 1e-3 for radiused boards (chord error). A convergence test checks that the error shrinks as the resolution grows.
  - All of this also runs as a property test over random valid parameter sets.

### 6.10 Profiles

`core/geometry/section.ts` computes the board profile (without slots) at a position y. The UI shows the profiles at the nut, the 12th fret and the board end at true scale, all with the same scale. Each shows its crown thickness, width and edge thickness.

## 7. Exports

All exports are generated in the browser on click, from the same validated geometry as the views. Each export uses its own unit (mm or inch). It starts as the display unit but can be changed in the export panel. Coordinates are board coordinates (§4.2): the origin is on the centerline at the nut, X is the width and Y the length. The DXF and the later G-code share this origin.

File names look like `fretboard-<type>-<scale><unit>.<ext>`, e.g. `fretboard-steel-645mm.dxf`.

### 7.1 DXF (2D top view)

- Written by our own minimal writer, `core/export/dxfWriter.ts`, as **AutoCAD R12 (AC1009)** ASCII. This is the most widely supported DXF flavour (Fusion 360, LibreCAD, Inkscape, laser and CNC software). It needs no dependency and is easy to test.
- Entities: `LINE`, `POLYLINE` (closed via flag 70 = 1) and `TEXT`.
- Header: `$ACADVER`, `$INSUNITS` (4 = mm, 1 = inch), `$MEASUREMENT` and `$EXTMIN`/`$EXTMAX`. There is a layer table with colours and a `STANDARD` text style. `$INSUNITS` is formally an R2000 variable; R12 readers ignore it, and most modern importers use it.

| Layer              | Content                                                                     | Colour (ACI) |
| ------------------ | --------------------------------------------------------------------------- | ------------ |
| `OUTLINE`          | closed board outline                                                        | 7            |
| `SLOTS`            | closed rectangle per slot (fret slots or fret lines, incl. blind binding)   | 1 (red)      |
| `SLOT_CENTERLINES` | one line per slot along its centre (e.g. for a slot cut with a single pass) | 6            |
| `FRET_POSITIONS`   | fret lines on a plain fretless board (reference only)                       | 3            |
| `CENTERLINE`       | board centerline                                                            | 5            |
| `STRINGS`          | outer strings                                                               | 8            |
| `LABELS`           | fret numbers next to the bass edge                                          | 2            |

The planned `PINS` layer will be added with the index pins in iteration 6.

**Checked in Fusion 360** (2026-12-10). The DXF and STL files of the nylon and steel presets, plus a 630 mm scale variant, were imported into a fresh design and measured. Nut width, board length and widths match the app exactly, the 12th-fret slot centre lies at exactly `L/2` (325.000 / 322.500 / 315.000 mm), and the slot edges are at ±0.3 mm. The STL mesh bounding box and thickness (e.g. 6.0417 mm crown at the board end, steel preset) match too.

Fusion's DXF import creates one sketch per layer but **ignores `TEXT` entities**, even with the `STANDARD` text style table we write, so the `LABELS` layer only shows up in other programs (LibreCAD, Inkscape, VCarve, …). This doesn't affect any geometry.

### 7.2 STL (3D)

- Binary STL written from the same closed mesh as the 3D view (§6.9). It includes the radius and the slot cavities.
- Normals are computed per triangle from the (outward) winding. The header names the file and the unit, since STL itself has no unit.

### 7.3 Tests

- The DXF is parsed back with `dxf-parser`, a dev-only independent parser. The tests check the code/value pair structure, `EOF`, header units, the layer table, the outline vertices, slot rectangles (including blind binding), labels, fretless fret positions and the inch scaling.
- The STL is parsed back with three.js `STLLoader`. The tests check the byte layout, triangle count, that the volume equals the mesh volume, that normals agree with the winding, and the inch scaling.
- Playwright downloads both files in the real browser and parses them.

### 7.4 STEP

Deferred. It would most likely use OpenCASCADE (replicad / opencascade.js) compiled to WebAssembly and loaded only when needed, because the download is 10–30 MB.

## 8. CAM / G-code for MASSO

### 8.1 Pipeline

Operations produce a **neutral toolpath IR** (tool changes, rapid/linear/arc moves, spindle and comments). A **MASSO
post-processor** turns the IR into G-code. Keeping these separate means the IR can be previewed in 3D and tested
independently of G-code syntax.

The post-processor emits a conservative G-code subset: `G20/G21 G90 G17 G54 G0 G1 G2 G3 M3 S… M5 M6 T… M30`, with
`( … )` comments.

### 8.2 Reference workflow (measured in Fusion)

The CAM strategy is taken from the author's Fusion document **"Hals 46mm" (v32)**, Manufacture setups
**Fretboard Backside** and **Fretboard Frontside**. The other setups in that document are not part of this app. The
generated G-code should reproduce this workflow. Values were read from the operations via the Fusion API on
2026-12-10.

1. **Backside** (glue face up, blank on the fixture):
   1. face the glue side,
   2. drill 4 index pin holes Ø6 × 3.5 mm into the glue face,
   3. cut the blank to a rectangle that is referenced to the pins.
2. **Flip** about the board centerline (X is mirrored, Y is unchanged). Then put the glue face down onto Ø6 dowel pins
   that sit in the fixture holes.
3. **Frontside** (playing surface up):
   1. radius surfacing,
   2. fret slots,
   3. inlay pocket(s),
   4. outline: body end, nut end, treble edge, bass edge, each as an open contour cut through to the fixture top.

The same pin holes register the fretboard on the neck when gluing.

The reference board in that document is defined by these values:

| Parameter      | Value                                                                                    |
| -------------- | ---------------------------------------------------------------------------------------- |
| Scale          | 647.7 mm (25.5")                                                                         |
| Frets          | 18                                                                                       |
| Width          | 46.34 at the nut, 58.38 at the end                                                       |
| Board length   | 454.51 mm                                                                                |
| Extra length   | 35.85 mm                                                                                 |
| Crown          | 6.35 mm, constant                                                                        |
| Edge thickness | 5.47 at the nut, 5.30 at the end                                                         |
| Top surface    | a cone, ≈ R 306 at the nut to ≈ R 406 at the end                                         |
| Slots          | blind, 1.59 mm (1/16") from the edges; slot faces 0.584 wide; **flat** bottom at Z 3.548 |

This differs from the app's model, which keeps the edge thickness constant (§6.4) and makes the slot depth follow the
surface (§6.5). The app keeps its model; see §8.6.

### 8.3 CAM configuration (`src/config/cam.json`)

`src/config/cam.json` holds the fixture and work coordinate system, the stock, the material limits and the strategy
constants. All values are in mm. Fixture coordinates are **machine WCS** coordinates.

`src/config/cam.ts` validates the file with zod at load time. It also provides two helpers:

- `boardToMachine` maps board coordinates to machine coordinates.
- `indexPinsOnBoard` reports the pin positions relative to the nut.

The stock and material values are temporary. They will move to material parameters in the UI (iteration 10, §12).

| Key                                | Value                  | Meaning                                                                                                                                                                                                    |
| ---------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                          | `1`                    | Schema version of the file.                                                                                                                                                                                |
| `units`                            | `mm`                   | Unit of all values in this file. The G-code output unit is chosen separately.                                                                                                                              |
| `wcs.workOffset`                   | `G54`                  | Work offset used in both setups. Fusion WCS offset 0 equals G54.                                                                                                                                           |
| `wcs.programNumber`                | `1001`                 | Program number (`O1001`), as in Fusion.                                                                                                                                                                    |
| `fixture.name`                     | `Fretboard_Fixture v1` | Fixture name, as in Fusion.                                                                                                                                                                                |
| `fixture.sizeX/Y/Z`                | `150 / 534.51 / 20`    | Fixture plate size. **Workpiece zero** is the corner of the fixture top at X 0, Y 0, which is the bass-side, body-end corner. Z 0 is the fixture top, which is also the glue face in the frontside setup.  |
| `fixture.nut.x`, `fixture.nut.y`   | `75.0`, `494.51`       | **Distance from workpiece zero to the nut-side end of the board, on the centerline.** The board centerline is at X = 75.0.                                                                                 |
| `fixture.boardDirection`           | `-Y`                   | Going from the nut toward the body is machine −Y. So `Y_machine = nut.y − y_board`.                                                                                                                        |
| `fixture.trebleSide`               | `+X`                   | In the frontside setup the treble edge is at +X ("Contour Right"). So `X_machine = nut.x + x_board`.                                                                                                       |
| `fixture.indexPins.diameter`       | `6`                    | Diameter of the pins and holes. The holes are drilled with T1, the 6 mm flat end mill.                                                                                                                     |
| `fixture.indexPins.depthInBoard`   | `3.5`                  | Depth of the blind pin holes in the glue face. The fixture holes go all the way through (20 mm).                                                                                                           |
| `fixture.indexPins.positions[]`    | see file               | Pin centres in machine coordinates (frontside). Relative to the nut they are at (±13.0, 13.65) and (±15.859, 356.518). They are symmetric about the centerline, so the holes still line up after the flip. |
| `stock.blankThickness`             | `9`                    | Thickness of the fretboard blank before machining. This is a **placeholder value**; set it to your actual blank thickness.                                                                                 |
| `stock.backsideAllowance`          | `1`                    | Material left above the finished board after the backside. Thickness after the backside = crown thickness (`T + max s`) + allowance. The frontside radius pass removes it.                                 |
| `material.name`                    | `ebony`                | Material the limits below are set for. It is only informational for now.                                                                                                                                   |
| `material.facingMaxStepdown`       | `1`                    | Maximum depth per facing pass. Hard woods such as ebony allow no more than 1 mm.                                                                                                                           |
| `material.facingFinishingStepdown` | `0.5`                  | Depth of the final facing pass. It must not be larger than `facingMaxStepdown`.                                                                                                                            |
| `roughContour.stockToLeave`        | `3`                    | Radial stock left by the backside rough contour around the board outline.                                                                                                                                  |

The pins belong to the **fixture**, not to the design, so their machine positions never change. With other scale lengths
a pin can therefore end up under a fret slot. The app has to validate this (§8.7).

Coordinate mapping, in board coordinates (§4.2: x from the centerline with + toward the treble side, y from the nut,
z from the glue face):

| Side  | X_machine   | Y_machine   | Z_machine            |
| ----- | ----------- | ----------- | -------------------- |
| front | `nut.x + x` | `nut.y − y` | `z`                  |
| back  | `nut.x − x` | `nut.y − y` | `stockThickness − z` |

In the backside model in Fusion the board appears 0.086 mm off in X (centre at 74.914). The fixture pin holes are exactly
symmetric about X 75.0, so this was treated as a modelling artefact and 75.0 is used.

### 8.4 Tools

| T#  | Description      | Type          | Ø (mm) | Flutes | Flute length | RPM    |
| --- | ---------------- | ------------- | ------ | ------ | ------------ | ------ |
| 22  | 25mm Planfräser  | face mill     | 25     | 3      | 12           | 16 000 |
| 1   | 6 mm flat        | flat end mill | 6      | 2      | 18           | 24 000 |
| 9   | 8mm ball end     | ball end mill | 8      | 2      | 18           | 24 000 |
| 18  | (no description) | flat end mill | 0.6    | 2      | 3            | 24 000 |
| 14  | 2mm flat end     | flat end mill | 2      | 2      | 18           | 24 000 |

All tools turn clockwise. No coolant is used.

### 8.5 Operations

Values are in mm and mm/min. "Top" and "Bottom" are Z values in the WCS.

- **Stock top** is at 7.22 in both setups.
- **Leave** is the stock to leave, radial / axial.
- **Passes** gives the number of Z levels, computed as (top − bottom) / stepdown and rounded up.
- This table records the Fusion reference **as measured**. Where the app deviates from it, §8.6 takes precedence.

| #   | Setup | Operation         | Strategy  | T#  | Feed cut / plunge / ramp | What it does                                                                                                              | Depth (top → bottom), passes                                                                 | Stepover                                           | Entry / leads                                                                                         | Leave     |
| --- | ----- | ----------------- | --------- | --- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | --------- |
| B1  | Back  | Planer +1.5mm     | face      | 22  | 2000 / 333 / 1500        | Faces the glue side flat across the whole stock.                                                                          | one level, at 0.5 above the modelled glue face (Z 7.72)                                      | 15 (60 %); passes along Y (pass angle 90°), zigzag | Lead-in and lead-out arcs; passes extend 10 past the stock and 15 beyond its contour; entry feed 1000 | – / 0.1   |
| B2  | Back  | Index Pins        | drill     | 1   | – / 1000 / –             | Drills 4 pin holes Ø6, which is the tool Ø, with a plain drilling cycle.                                                  | from hole top to hole bottom, 3.5 deep, in one plunge                                        | –                                                  | Feed height 5 above the hole top; retract 5 above the stock                                           | –         |
| B3  | Back  | Rough Contour     | contour2d | 1   | 1500 / 1500 / 1500       | Cuts the blank to a rectangle of 80.98 × 474.51 (X 34.51–115.49, Y 30–504.51), referenced to the pins.                    | 7.22 → 0 (fixture top) as **one** level; the 2° profile ramp descends at most 3 per lap      | 2 finishing stepovers of 0.6                       | Profile ramp of 2°; no lead-in                                                                        | 0.1 / 0.1 |
| F1  | Front | Fretboard Radius  | parallel  | 9   | 2000 / 500 / 1000        | Machines the radiused or conical top surface of the board.                                                                | stock top → surface, as one level                                                            | 0.75 (cusp ≈ 0.018); passes along Y, zigzag        | Lead arcs of radius 0.8; silhouette boundary; the tool centre runs 0.1 past it                        | 0.1 / 0.1 |
| F2  | Front | Fret Slots        | slot      | 18  | 1000 / 333 / 1000        | Cuts 18 blind fret slots that end 1.59 before the edges.                                                                  | 7.22 → 3.548, which is a **flat** bottom; levels of 0.5, so 8 levels, about 2 of them in air | – (tool = slot width)                              | Profile ramp of 2°, at most 0.75 per ramp; retract 1, feed height 0.5 above the stock                 | – / 0.1   |
| F3  | Front | Inlay Pocket      | pocket2d  | 14  | 1000 / 333 / 333         | Pocket for the 12th-fret marker: a strip 6.35 wide from the bass edge to the centerline, centred between frets 11 and 12. | 7.22 → 1.5875, even levels of up to 1.5 (4 levels), plus 1 finishing level of 0.2            | up to 1.2 (60 %); 1 finishing stepover of 0.2      | Helix ramp of 2°; lead-in and lead-out arcs                                                           | 0.5 / 0.5 |
| F4  | Front | Contour Soundhole | contour2d | 1   | 1000 / 1500 / –          | Cuts the body end of the board, as an open line extended 10 at both ends.                                                 | 7.22 → 0, even levels of up to 2 (4 levels of 1.81)                                          | 2 finishing stepovers of 0.6                       | Lead arcs of radius 0.6; no ramp, so it plunges outside the part                                      | 0.1 / 0.1 |
| F5  | Front | Contour Saddle    | contour2d | 1   | 1000 / 1500 / –          | Cuts the nut end of the board, extended 10 at both ends.                                                                  | as F4                                                                                        | as F4                                              | as F4                                                                                                 | 0.1 / 0.1 |
| F6  | Front | Contour Right     | contour2d | 1   | 1000 / 1500 / –          | Cuts the treble edge (+X), from the nut to the body end, extended 5 at both ends.                                         | as F4                                                                                        | as F4                                              | as F4                                                                                                 | 0.1 / 0.1 |
| F7  | Front | Contour Left      | contour2d | 1   | 1000 / 1500 / –          | Cuts the bass edge (−X), extended 5 at both ends.                                                                         | as F4                                                                                        | as F4                                              | as F4                                                                                                 | 0.1 / 0.1 |

Settings common to all operations:

| Setting        | Value                                                                         |
| -------------- | ----------------------------------------------------------------------------- |
| Clearance      | 10 above the retract height                                                   |
| Retract        | 5 above the stock top (1 above it for F2)                                     |
| Tolerance      | 0.01 (0.1 for F3)                                                             |
| Compensation   | in the computer, side "left", i.e. climb milling                              |
| Spindle        | is not ramped                                                                 |
| Post processor | the user's `masso.cps` (MASSO, Fusion); safe retracts with G28; no G43 output |

### 8.6 App strategy (decisions)

The app follows the reference workflow (§8.2, §8.5) with these decisions, which **override** the measured values. They
were made by the author on 2026-12-10.

1. **No stock to leave.** Every final operation cuts to size, so stock to leave is 0, radially and axially. Leaving stock
   in a final operation, such as the 0.5 in the reference inlay pocket, is treated as an error. The only intentional
   allowances are the backside facing allowance and the rough contour, because both are roughing steps.
2. **Backside facing (B1)** depends on the stock and is computed by `planBacksideFacing` in `src/core/cam/facing.ts`:
   - Target thickness after the backside = crown thickness `T + max s(y)` + `stock.backsideAllowance` (1 mm). The
     frontside radius pass (F1) removes the allowance.
   - Removal = `stock.blankThickness` − target. A blank that is too thin is an error (`blankTooThin`).
   - The removal is split into equal roughing levels of at most `material.facingMaxStepdown` (1 mm), followed by one
     finishing level of `material.facingFinishingStepdown` (0.5 mm). If the removal is no more than the finishing
     stepdown, only the finishing pass runs.
   - Z levels are measured from the fixture top, with the blank lying glue face up.
   - Example: a 9 mm blank and a 6.35 crown give a 7.35 target and 1.65 removal, so the levels are 8.425, 7.85 and 7.35.
3. **Rough contour (B3)** follows the board's **outer contour** offset by `roughContour.stockToLeave` (3 mm), not a
   rectangle. On the backside the outline is mirrored in X (§8.3). It cuts down to the fixture top.
4. **Fret slots (F2)** keep a **constant depth below the radiused surface**. The slot bottom follows the radius, as in
   §6.5, so it is not flat like in the reference.
5. **Inlays are ignored.** F3 and the patch body (which covers the inlay pocket in the Fusion model) are not part of the
   app's CAM for now. The board is machined along its outer contours only.
6. The board is **not** thicknessed separately. F1 surfaces it directly from the stock left by the backside.
7. The outline is cut as **four open contours** (body end, nut end, treble edge, bass edge), without tabs. The pins and
   the fixture hold the board.
8. **Pin holes** are blind holes in the glue face, 3.5 mm deep. They do not go through the board.

### 8.7 Open questions (to settle before implementing the CAM code)

1. **Pin vs. slot conflict:** The pins near the 14th fret are at y = 356.5, and their holes reach to y = 359.5. They
   overlap the 14th-fret slot on 645 and 647.7 mm scales. With a 6.35 board, 0.05–0.15 mm of material remains between
   the slot and the pin hole. With the app's 5 mm presets the slot would cut **into** the hole. Proposal: a validation
   rule "slot over an index pin", plus a check of `depthInBoard + slotDepth < edge thickness`.
2. **Documentation format:** keep the markdown table (§8.5), or use a machine-readable `cam-strategy` file from which
   the code and this table are generated?
3. **Mirrored board frame:** The board frame in §4.2 (+x treble, +y toward the body, +z up) is left-handed when seen
   from the playing surface. DXF and STL therefore show the board as seen from the back. This is harmless while the
   board is symmetric, but it matters for asymmetric features such as inlays and side dots. The machine mapping above
   already produces the correct, non-mirrored board.

### 8.8 Verification

The generated G-code is parsed and simulated in tests. These invariants are checked:

- no cut below the target depth
- slots end at the blind-binding limit
- rapids only at safe Z
- spindle on before cutting
- only whitelisted codes are used

In addition, golden-file snapshots are kept for each preset.

## 9. Internationalisation

- All UI text goes through i18next keys; English (`en.json`) is the source of truth.
- Other locales may be partial and fall back to English.
- A unit test ensures that no locale contains keys that are missing in English. Once German is complete (iteration 9),
  the test will also require full coverage.

## 10. Testing strategy

| Level      | Tool              | What                                                                                     |
| ---------- | ----------------- | ---------------------------------------------------------------------------------------- |
| Geometry   | Vitest            | Known fret positions, taper, sagitta / edge thickness, slot extents, validation          |
| Properties | Vitest+fast-check | Invariants over random valid params (frets increasing, slots inside the board, …)        |
| Mesh       | Vitest            | Watertight (each edge shared by exactly 2 triangles), orientation, volume vs. analytic   |
| Exports    | Vitest            | DXF parsed back (layers, coordinates, units); STL header / triangle count / normals      |
| CAM        | Vitest            | G-code parsed and simulated; invariants; golden files                                    |
| Components | Vitest + RTL      | Forms, preset switching, unit toggle, language switch                                    |
| End-to-end | Playwright        | Production build under the Pages base path; preview renders; downloads succeed and parse |

## 11. Build, CI and deployment

- `vite.config.ts` sets `base` from `BASE_PATH` (default `/fretboard-designer/`). The deploy workflow sets it to
  `/<repository-name>/`.
- `.github/workflows/ci.yml` runs on pull requests and on pushes to non-main branches: format check, lint, typecheck,
  unit tests and Playwright.
- `.github/workflows/deploy.yml` runs on pushes to `main`. It calls CI, then builds and deploys to GitHub Pages. In the
  repo settings, Pages → Source must be set to **GitHub Actions**.
- Playwright runs against the production build (`vite preview`), so the base path is tested too.
- GitHub Actions are **pinned to full commit SHAs**, with a `# vX.Y.Z` comment, to protect against moved or compromised
  tags.
- `.github/dependabot.yml` updates npm packages and Actions weekly. Its PR titles and commit messages start with
  `chore(deps)`. Minor and patch npm updates are grouped into one PR.
- **Pre-commit hooks** use prek with `.pre-commit-config.yaml`. They run on staged files: builtin hygiene hooks (
  trailing whitespace, end-of-file newline, YAML/JSON syntax, merge-conflict markers, large files), Prettier (
  `--write`), ESLint (`--max-warnings=0`) and `tsc`. The JS tools come from `node_modules`, so hook and CI versions are
  identical. Run `prek install` once per clone.

### Commit conventions

All commits follow **[Conventional Commits](https://www.conventionalcommits.org/)**. This keeps the history readable and
lets us add **[Release Please](https://github.com/googleapis/release-please)** later, which generates versions,
changelogs and GitHub releases from the commit messages.

Format: `<type>(<optional scope>): <description>`, e.g. `feat(geometry): add compound radius`.

| Type       | Use for                                         | Release Please effect   |
| ---------- | ----------------------------------------------- | ----------------------- |
| `feat`     | a new user-visible feature                      | minor version bump      |
| `fix`      | a bug fix                                       | patch version bump      |
| `perf`     | a performance improvement                       | patch, in the changelog |
| `docs`     | documentation only                              | none                    |
| `test`     | adding or changing tests                        | none                    |
| `refactor` | code change without behaviour change            | none                    |
| `build`    | build system, dependencies, tooling (e.g. prek) | none                    |
| `ci`       | GitHub workflows, Dependabot config             | none                    |
| `chore`    | anything else (Dependabot uses `chore(deps)`)   | none                    |

- **Breaking changes:** add `!` after the type or scope (`feat(cam)!: …`), or add a `BREAKING CHANGE:` footer. This
  gives a major bump, or a minor bump while the version is below 1.0.
- **Suggested scopes:** `geometry`, `ui`, `i18n`, `export`, `cam`, `mesh`, `deps`.
- The description is in the imperative and lower case, with no trailing period. Use the body for the why.
- If PRs are squash-merged, the **PR title** becomes the commit message, so it must follow the same format.
- **Later:** add a Release Please workflow (`googleapis/release-please-action`, release type `node`). Optionally enforce
  the format with a `commit-msg` hook in prek and a PR-title check in CI.

### Local commands

```sh
npm install
npx playwright install chromium   # once
npm run dev                        # dev server
npm test                           # unit/component tests
npm run test:e2e                   # Playwright
npm run lint && npm run typecheck && npm run format:check
npm run build && npm run preview
```

## 12. Iterations

| #   | Scope                                                                                                                       | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------- | ------ |
| 0   | Scaffold: Vite/React/TS, lint/format, Vitest, RTL, Playwright, i18n skeleton, CI/Pages, docs                                | done   |
| 1   | Geometry core: params, presets, units, frets, outline, strings, radius, slots, binding                                      | done   |
| 2   | Parameter UI + 2D SVG top view, unit toggle, persistence, shareable URL                                                     | done   |
| 3   | 3D preview (mesh, watertight/volume tests), cross-sections                                                                  | done   |
| 4   | DXF + STL export                                                                                                            | done   |
| 5   | CAM foundation (machine/tools/job, IR, MASSO post, simulator) + fret slots                                                  | next   |
| 6   | Back setup: facing + index pin holes; flip workflow; pin pattern export for neck                                            |        |
| 7   | Front: thicknessing + outline profile                                                                                       |        |
| 8   | Radius surfacing                                                                                                            |        |
| 9   | Fretless + fret lines, German translation, bass preset                                                                      |        |
| 10  | Material & stock parameters in the UI (blank thickness, material, facing stepdowns), replacing `src/config/cam.json` values |        |
| 11  | Backlog: STEP, fanned frets, nut slot, inlays, side dots, zero fret                                                         |        |
