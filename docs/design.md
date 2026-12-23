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
- G-code generated directly for a **MASSO** CNC controller (`.nc`) or a **Felder Hammer HNC** with an Eding CNC control
  (one `.cnc` file per tool, in a `.zip`; iteration 21), for a two-sided machining job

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
    export/    dxf.ts, stl.ts, zip.ts
    cam/       job, operations, toolpath IR, MASSO and Hammer HNC post-processors, G-code simulator (§8.1)
  config/      CAM configuration: fixture, stock, material (cam.json) and strategy (cam-strategy.json)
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
                                                              └──► Hammer post ──► .cnc per tool ──► .zip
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
  - **Fret hover** (iteration 13): each fret has an invisible zone reaching halfway to its neighbours. Hovering a fret,
    or focusing it with the keyboard (named "Fret n"), highlights it. A card next to it then shows the distance from
    the nut, the distance from the previous fret, the board width, the radius and the crown thickness
    (`fretMeasures`). In the right half of the view the card opens to the left.
- **3D view** (`ui/View3D.tsx`, iteration 3):
  - Uses React Three Fiber and drei. It is **lazy-loaded** (`React.lazy`), so three.js (≈ 260 kB gzip) is only downloaded when the "3D view" tab is opened.
  - The scene uses the board coordinates directly, with `camera.up = +Z`. The camera starts in a three-quarter view
    from the bass side at the body end, so the nut lies in the far right corner, as in the CAM view (iteration 20;
    before, the view looked from the treble side at the nut). The lights turn with it.
  - Smooth shading on the radius and hard edges at slots and sides come from `toCreasedNormals` (30°).
  - Orbit controls, an axis gizmo (X red, Y green, Z blue) and optional outer strings.
  - A **reset view** button (a house icon) in the top-right corner puts the camera back to its start position and
    target (iteration 20). The CAM scene has the same button (§8.9); both use `ui/ViewReset.tsx`.
  - If WebGL is missing, the view shows a message instead; an error boundary catches rendering errors.
  - `preserveDrawingBuffer` is on, so the E2E test (and later an image export) can read the pixels.
- **Testing the 3D view:**
  - jsdom has no WebGL, so `src/test/setup.ts` replaces `View3D` with a stub in unit and component tests.
  - Playwright tests the real rendering in headless Chromium (SwiftShader WebGL). The container exposes `data-ready` and `data-triangles`, and the test checks that enough canvas pixels have the wood colour.
- **Dimensions tab** (`ui/Dimensions.tsx`, iteration 12): board length, fret count, max. crown thickness, the nut / 12th / end stations, and a fret table with the measures of `core/geometry/measures.ts` (`fretMeasures`): distance from the nut and from the previous fret, board width, slot length, radius and crown thickness.

### 3.2 UI layout (decided 2026-12-11)

The layout was chosen from three rendered mockups (variant C, "compact grid").

- **Scrolling** (iteration 20): wider than 900 px, the app fills the window (`100dvh`); the parameter panel and the
  views scroll on their own, so scrolling the parameters keeps the views in place. Narrower, the page scrolls as a
  whole.
- **Parameter panel:**
  - **Standard and advanced parameters** (iteration 18, mockup variant A; decided 2026-12-15): a plain "Advanced
    parameters" switch (no frame) at the top of the panel. Off (the default), the panel shows only:
    - the template select;
    - scale length and number of frets;
    - the two widths of the selected "Width from" mode (widths at the nut and the 12th fret, or the string spreads at
      the nut and the saddle), in a section titled "Width";
    - Radius & thickness;
    - Side dots (iteration 24; in the advanced view after Fret slots): the switch "Side dots" with its help, and
      while on a note "9 dots at 8 frets on the bass edge. Place and size them in the Side dots tab; they are drilled
      in a setup of their own, with the board on its edge (T4, 1.00 mm)." and a count of the dots with problems.
      Switching it on the first time fills the standard pattern.

    On, it adds the extra length, the "Width from" select with all string fields and the edge distances (the section
    becomes "Width & strings"), and the sections Fret slots (with fretless), Nut & zero fret, Material & blank and
    Index pins (iteration 19).
    A hidden parameter with a validation error is shown anyway, with its section. Hidden values keep their values.
    The switch is a view preference (`state/panelStore.ts`, localStorage `fretboard-designer.panel`).

  - **Typography** (iteration 18): section titles 0.88rem in medium weight, field labels 0.66rem in a soft grey,
    values 0.9rem, units and summaries in a lighter grey; 0.65rem between the fields of a section.
  - Each section is a collapsible card (`ui/Section.tsx`, native `<details>/<summary>`). Its open state is remembered
    per section in `localStorage` (`fretboard-designer.section.<id>`).
  - Defaults: all sections open, except **Fret slots**, **Side dots**, **Material & blank** (§8.11) and **Index pins**
    (§8.12), which show a summary instead (e.g. `0.6 × 2.5 mm`, "Fretless", "9 dots" or "Off", "Ebony · 9 mm",
    "Default · 4 pins · 3.5 mm").
  - A section with a validation error is kept open and cannot be closed until the error is fixed.
  - **Framed fields** (`NumberField`, `CheckboxField`):
    - The small label and the borderless input form one framed unit. A click anywhere in the frame focuses the input.
    - The frame shows focus and errors (red frame, message below).
    - The unit (mm / in) sits inside the frame on the right and is not editable, so all values align on the right.
    - Checkboxes are framed rows with a switch on the right (still native checkboxes).
  - **Parameter help** (iteration 14, mockup variant B; decided 2026-12-12):
    - Every field (the numbers, the switches, and the instrument, fixture and material selects) has a small ⓘ button
      next to its label (`ui/help/HelpButton.tsx`), named "Help: <label>".
    - Hovering it for 0.3 s or focusing it with the keyboard shows a card; clicking pins the card until Esc, a second
      click or a click elsewhere. Esc returns the focus to the button. This works on touch devices, and no card pops up
      while typing in a field.
    - The card (`role="tooltip"`, rendered into `<body>`) sits to the right of the button, or to its left if there is
      no room, and stays on screen. It shows the label, an illustration and a short text (`help.text.<topic>`).
    - **Illustrations** (`ui/help/illustrations.tsx`, one per topic in `ui/help/topics.ts`): realistic SVG drawings
      (300 × 150), drawn for this app as React components. The style: ebony with wood grain, end-grain cut faces,
      nickel-silver frets, a bone nut, steel and bronze strings, soft shadows. The explained dimension is orange; the
      labels inside the drawings are translated (`help.ill.<key>`). The building blocks (board in top view, cross
      section, slot section, dimensions, shared gradients and filters) are in `ui/help/parts.tsx`.
    - A switch whose two states both need explaining gets a second picture below the first (`SECOND_DRAWINGS`,
      2026-12-17): "Flat (no radius)" shows the flat board ("flat, no radius") and the radiused one ("radiused" /
      "mit Wölbung"); its text explains on and off.
    - A click on the ⓘ neither focuses the number input nor toggles a switch.
  - **Scale & frets** (iteration 22, mockup P1; decided 2026-12-23): a "Multiscale" switch always at the top of the
    section. Off: "Scale length" | "Number of frets"; on: "Scale bass" | "Scale treble", "Perpendicular fret" |
    "Number of frets" (§6.10). Switching on gives the treble scale the scale length and keeps the bass scale's
    difference to it (1″ by default); switching off gives the scale length the treble scale, so off and on again
    restores the values.
  - **Width & strings** (iteration 15): the section starts with a "Width from" select (Fixed widths | String spacing,
    §6.2). Fixed widths shows the widths at the nut and the 12th fret; string spacing shows the spreads at the nut
    and the saddle, the string count, the distribution, the string set and one gauge field per string. The edge
    distances belong to both modes and come last.
  - **Nut & zero fret** (iteration 16, collapsed by default): switches for the zero fret and the nut slot, each with
    its sizes below it when on (nut slot: width, depth, extension before it; §6.11). The zero-fret slot depth shows the fret slot depth until a depth of its own is entered; a fretless board
    shows no zero fret.
  - **Index pins** (iteration 19, mockup variant B; decided 2026-12-17; `ui/PinSection.tsx`): the last section,
    advanced only, collapsed with a summary. It has:
    - a framed select "Mode" with Keine | Standard | Bundpaare | Frei | Raster (None | Default | Fret pairs | Free |
      Grid); until iteration 23 it was a segmented control, which had no room for a fifth mode;
    - the hole depth (not for None); for Free also the number of pins (1–8);
    - for Fret pairs, two groups "Pair 1/2" with "Between fret [a] and [b]" and "Distance from centerline";
    - for Free, a compact table `# | from the nut | from the centerline (+ treble)` with one row per pin;
    - a grey note on the mode (None: "the backside is only faced"; Default: the fixture's pins; own pins: "you drill
      the matching holes into the fixture yourself: Export → Fixture pin holes (DXF)");
    - the slot warnings of §8.12 in amber below the note.
    - On a multiscale board (iteration 22) Fret pairs and Free are disabled and the note says that they are not
      available with fanned frets yet; switching multiscale on moves those modes to Default (§8.12). Grid stays
      available (iteration 23).
    - Grid (iteration 23): the hole depth and a note "Pick the holes in the Fixture tab: 4 of 2–8 pins, Ø 3.00 mm,
      drilled with T3"; the problems of the picked points (count, edge wall, overlap) are listed below it, as
      "Pin n: …".

    Errors appear at their field (the depth, the pair or the table row); the section then opens.

  - **Two-column grid:** related values are paired (scale length | frets, width at nut | 12th fret, the two edge
    distances, radius at nut | 12th fret, slot width | depth). Long or unpaired fields span both columns.
- **Header:**
  - The display unit and the language are dropdowns (`ui/MenuButton.tsx`): a button showing the current choice (the
    unit name, or the flag), named e.g. "Units: mm" / "Sprache: Deutsch", that opens a menu of `menuitemradio`
    items.
  - Keyboard: ↓ / Enter / Space open the menu, arrows and Home / End move, Esc closes and returns focus; it also
    closes on an outside click.
  - **Share** is an icon button (named "Copy share link") with a short toast ("Link copied", 2 s; errors 5 s).
- **View tabs** (iteration 12): Top view, 3D view, Dimensions, (Fixture,) (Side dots,) CAM. Below the views: the
  profiles only, and none below the Fixture, Side dots and CAM tabs (iteration 18).
  - **Fixture tab** (iteration 23, mockup variant A "Measures", decided 2026-12-23; `ui/FixtureView2D.tsx`): only in
    the Grid pin mode; leaving Grid hides the tab and shows the top view. It shows the fixture plate from above with
    its grid holes as faint dots, the board as it lies for the frontside (nut on the left, treble at the top, slots
    and centreline), and a head line "4 of 2–8 pins · Ø 3.00 mm · T3 · click the grid points on the wood" with a
    "Clear" link on the right.
    - Only the points on the wood that keep the edge wall (§8.12) get a ring; hovering one highlights it, a click
      picks or drops it (also with Enter / Space; buttons with `aria-pressed`). At 8 pins the free rings are no
      longer offered.
    - Picked pins are dark dots with a white halo. Each pin has a label on the wood with its distance from the
      centreline, and below the plate a row of distances from the nut (one per distance), with hairline extension
      lines; the unit is shown once at the end of that row. Both labels stand vertically, reading upward, so pins one
      grid step apart along the board do not overlap (decided 2026-12-23).
  - **Side dots tab** (German "Dots", like the panel section and the switch; renamed from "Seitenpunkte" on
    2026-12-23) (iteration 24, mockup variant A "Overview + detail", decided 2026-12-23; `ui/SideDotsView.tsx`):
    only while the side dots are on; switching them off hides the tab and shows the top view. A head line "9 dots at
    8 frets · bass edge, seen from the player, slightly from above · click a fret to edit its dots" with a "Standard
    pattern" link on the right, then two frames:
    - **Overview:** the whole bass edge, seen from the player and tilted by 24°, so the top face with the frets shows
      foreshortened above the edge; the fret slots as notches in the edge, the dots as light ellipses, the fret
      numbers below (12 bold). A dash-dot centre line along the edge at half the thickness, where centred dots sit,
      in the style of the top view's centreline (in the detail too; added 2026-12-23). The detail also draws a
      vertical one across the edge, midway between the two frets. Each fret space is a button (`aria-pressed`, Enter / Space) that selects its fret; the
      selected space is lighter. Fret 12 is selected first (or the first fret with dots).
    - **Detail:** the selected fret space magnified, with the measures in the house style: hairline segments below
      for fret → dot, dot → dot and dot → fret (only those the alignment defines), the unit once; each dot's height
      on the wood as white hairlines with a 70 % white label (from the glue face, or from the top face for "from
      front").
    - **Editor** beside the detail (22 rem): "Fret 12 · between fret 11 and 12"; Dots (None, 1–4; None removes the
      fret), Spacing (greyed out below 2 dots), Alignment (Centred, Left, Right) and "From fret n" (greyed out while
      centred; "From nut" at fret 1); then a table with one row per dot: Ø, Position (Centred, From bottom, From
      front), Distance (greyed out with the centre as a placeholder while centred) and Depth (empty = the default
      2.5 mm, shown as a placeholder). Four rows are always reserved so the layout does not move. Problems mark the
      field and are listed below the table ("Dot 2: …").
  - **Display panel** (iteration 15, `ui/DisplayPanel.tsx`): to the right of the top view, in the same frame. Since
    iteration 18 it is a card like the parameter sections ("Display"): switches for Strings, Centreline and Fret
    numbers, then under "Measures" the switches Overview, Distance to nut and Fret spacing, and the hint that they
    also apply to the DXF export. Settings stored before iteration 18 had one "Measures" switch; it applies to all
    three groups. The DXF writes the reference layers (STRINGS, CENTERLINE, LABELS, DIMENSIONS) only
    for the elements switched on; the board, slots and pins are always included. The 3D view's "Show strings"
    follows the same switch. The settings are a view preference (`state/displayStore.ts`, localStorage
    `fretboard-designer.display`), not part of the design or the share link. Below 900 px the panel moves under the
    view.
  - The strings are drawn at their real diameter (at least 0.35 mm).
  - **Bottom side** (iteration 19, mockup V1; decided 2026-12-17; `ui/BottomView2D.tsx`): a second drawing below the
    top view, separated by a hairline, at the same scale and horizontal position. It shows the glue face seen from
    below: the nut stays on the left and the treble side is at the bottom (BASS top right, TREBLE bottom right). The
    caption reads "BOTTOM SIDE · SEEN FROM BELOW". The pins are white circles at their real diameter:
    - the distance from the nut is a row below the board, with a dashed hairline from each pin;
    - the distance from the centerline is on the wood, on a 70 % white label to the right of the pin;
    - hovering a pin emphasises its labels; the unit is shown once, bottom right;
    - with no pins the row says "No index pins: the backside is only faced".
  - **Measures in the top view** (iteration 18, refined from mockup M1 on 2026-12-15): quiet and reduced.
    - One grey (`#8e8e93`) for the measures, a lighter grey for the fret numbers, the side labels and the unit;
      hairlines instead of dimension arrows; no colour coding. The unit appears once, bottom right; the labels are
      numbers only (0.1 mm or 0.001 in, `formatMeasure`).
    - The labels have a fixed size on screen (9 px, fret numbers 8 px), whatever the board length or the window
      width: the view measures its width (`ResizeObserver`) and sizes the margins and fonts in pixels.
    - **Overview:** the board length as a hairline with a gap for the number, below the board; the widths at the head
      end and the board end beside the board; the width at the 12th fret on the wood, along the fret, with white
      arrows to both edges and a label on a 70 % white background.
    - **Head end** (iteration 20, mockup B; part of the overview): with a zero fret or a nut slot, a magnified detail
      (at most 7 px per mm, ending before the first fret's measure) in the free corner above the head end. It shows
      the wood, the nut slot and the zero fret, with a dimension chain above: wood before the nut slot (only when
      there is any) | nut slot width | zero fret to nut. A dashed hairline links it to the board. Labels that do not
      fit their segment alternate with a row above; the zero fret's label is emphasised when the zero fret is hovered.
    - **Distance to nut:** upright above the treble edge at each fret. **Fret spacing:** a row below the fret numbers,
      each value between its two frets.
    - **Fanned board** (iteration 22, mockup M-E1 after variants M-A to M-E2; decided 2026-12-23): both edges get both
      rows, measured along that edge (along Y) from where the nut meets it. Hairline ticks at the fret ends run through
      both rows; between them the fret spacing beside the edge and, further out, the distance to the nut (upright).
      "Distance to nut" and "Fret spacing" switch their rows on both sides. The fret numbers stand at the bass fret
      ends. A dashed grey line outside the board with a larger "⊥ 7" (14 px, medium weight) marks the perpendicular
      fret while a fret measure is on. The rows are spaced generously and the reserved space grows (96 px above the
      board, the board length 106 px below it, 124 px to the bottom border; refined on 2026-12-23). Hovering or
      focusing "⊥ 7" shows the help card of "Perpendicular fret" with its illustration at once, without the 0.3 s
      delay of the ⓘ buttons and with the normal pointer (`useHelpCard`, the hook behind the ⓘ buttons; 2026-12-23).
      Slots are drawn as parallelograms, the hover zones as strips between the slanted half-way lines; the fret card
      and the Dimensions table show "From nut" and "From previous fret" per edge (treble, bass), and the Dimensions
      overview lists both scales and the perpendicular fret.
    - The space for every measure is always reserved, so the board does not move when measures are switched.
    - Hovering a fret highlights it and shows its labels dark and bold (and the fret card, iteration 13).
    - The 12th fret's number is bold (iteration 20).
    - The treble and bass labels sit small, in capitals, at the board end.
  - The tabs are plain text on one line (as in the mockups); the selected tab is bold and underlined in the accent
    colour. The top view, Dimensions and CAM hang from that line without a top border; the 3D view keeps its frame
    because the "Show outer strings" checkbox sits above the canvas.
- **Header** (iteration 12, mockup variant A): a light **Export ▾** button (`ui/ExportMenu.tsx`) before the unit,
  language and share buttons. Its menu (shared behaviour in `ui/useMenu.ts`) has:
  - the export unit as a segmented `menuitemradio` pair at the top. It follows the display unit until it is changed in
    the menu, and resets when the display unit changes. Choosing it keeps the menu open.
  - below it, the **machine** (iteration 21, mockup variant A): a second segmented row "Machine" with MASSO and Hammer
    HNC (MASSO by default, kept while the page is open). The G-code group title ("G-code (Hammer HNC)"), the extensions
    (`.nc` or `.zip`), the tooltips and the safety note follow it.
  - the groups CAD (DXF – top view, STL – 3D mesh), G-code (backside, frontside) and Design (Preset (JSON),
    §5), each item with its file extension and its description as a tooltip;
  - a short safety note (setup notes in the file, secure the board, air cut; for the Hammer HNC also: one `.cnc` file
    per tool, in a `.zip`).
  - A G-code export that fails keeps the menu open and lists the CAM issues in it. While the design is invalid, the
    button is disabled.
- **Template select** (iteration 18): the preset select is labelled "Fretboard type" / "Griffbrett-Vorlage", in a
  section "Template" / "Vorlage", so it does not suggest that you pick an instrument.
- **Reset** (variant C): below the preset select, "● Modified from preset" and a link-style "Reset" button (named
  "Reset to preset").
- **Footer** (variant B): "Made with 🤎 by die-fraeserei.de" on the left, followed by "· Inspired by String Pluckery's
  Fretboard Designer" (DE "Inspiriert vom Fretboard Designer von String Pluckery"), linked to
  https://lab.stringpluckery.com/ (added 2026-12-23); the GitHub link and the app version (`package.json`, injected by
  Vite as `__APP_VERSION__`) on the right.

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

| Parameter                         | Nylon guitar           | Steel-string guitar | Electric bass (34")      |
| --------------------------------- | ---------------------- | ------------------- | ------------------------ |
| Scale length                      | 650                    | 645                 | 864                      |
| Number of frets                   | 19                     | 20                  | 20                       |
| Width at nut                      | 52                     | 44                  | 41.3                     |
| Width at 12th fret                | 62                     | 54                  | 55                       |
| Edge → bass string                | 4.5\*                  | 4.5\*               | 4.5\*                    |
| Edge → treble string              | 4.5\*                  | 4.5\*               | 4.5\*                    |
| Radius at nut                     | flat                   | 406.5               | 241.3 (9.5")             |
| Radius at 12th fret               | flat                   | 406.5               | 241.3 (9.5")             |
| Thickness (at the edges, see 6.4) | 5                      | 5                   | 5                        |
| Fret slot width                   | 0.6                    | 0.6\*               | 0.6                      |
| Fret slot depth                   | 2.5                    | 2.5                 | 2.5                      |
| Blind binding                     | off\*                  | off\*               | off                      |
| Blind binding width               | 2.0\*                  | 2.0\*               | 2.0                      |
| Extra length after last fret      | 15                     | 15                  | 15                       |
| Fretless / optional fret lines    | off\* / off\*          | off\* / off\*       | off / off                |
| Fret line width / depth           | 0.6\* / 1.0\*          | 0.6\* / 1.0\*       | 0.6 / 1.0                |
| Width from                        | widths                 | widths              | widths                   |
| Strings / distribution            | 6 / equal              | 6 / equal           | 4 / equal                |
| String set (gauges, §6.3)         | normal tension (28–43) | Light (12–53)       | 4-string medium (45–105) |
| Zero fret / nut slot (§6.11)      | off / off              | off / off           | off / off                |
| Multiscale (§6.10)                | off                    | off                 | off                      |

All values are in mm. Values marked `*` were not given in the requirements; they are proposed defaults. The bass preset
is a Precision-style 34" board, chosen by the author on 2026-12-10. At about 607 mm it is longer than the current
fixture allows (494.5 mm from the nut), so its G-code reports `boardExceedsFixture`; fixtures for longer boards are part
of iteration 11.

**Multiscale preset** (iteration 22, decided 2026-12-23): "Steel-string guitar, multiscale" (`steel-multiscale`, after
the steel preset): the steel preset with a 26.5″ bass scale (673.1 mm), a 25.5″ treble scale (647.7 mm) and fret 7
perpendicular. The other presets carry the multiscale parameters switched off, with a treble scale equal to the scale
length and a bass scale 1″ longer.

**Side dots** (iteration 24): `sideDots` (switch, off in every preset) and `sideDotFrets`, a list of
`{fret, align, offset, spacing, dots: [{diameter, position, distance, depth}]}` (§6.13). Both are design parameters:
in the presets (off, empty), the saved design and the share link. Data from before iteration 24 is completed with
`false` and `[]`, so the format version stays 1. The defaults for new dots come from `src/config/side-dots.json`.

Selecting a preset overwrites all geometry parameters with its defaults; after that, each value can be edited freely.
Material & blank (§8.11) are not part of a preset and stay as they are.

**Preset files** (iteration 13, decided 2026-12-12):

- Each preset is a JSON file `src/config/presets/<id>.json`:
  `{ "version": 1, "id": "<id>", "label": { "de": "…", "en": "…" }, "params": { … } }`.
  - `params` holds all fretboard parameters except `instrumentType`, which is the preset id.
  - The labels are shown in the instrument dropdown. A missing language falls back to the other one.
- `src/config/presets.json` (`{ "version": 1, "presets": ["nylon", "steel", "bass"] }`) lists the presets to load and
  their order. The first one is the default. Files that are not listed are not loaded.
- `core/presets.ts` (`loadPresets`) validates everything when the app starts. Any of the following stops the app with
  an error that names the file:
  - a listed preset without a file;
  - a malformed file (unknown keys, missing values, wrong id);
  - geometry that `validateParams` rejects.

  The app then shows a page with the message instead of the app (`ui/StartupError.tsx`; `main.tsx` imports the app
  dynamically so it can catch the error). When a listed file is missing but another file carries that id, the message
  names it and the rename that fixes it.

- **Format versions** (iteration 18, decided 2026-12-15: rules only, no migration code yet). Preset files,
  `presets.json`, the saved design (localStorage) and the share link each carry `version: 1` (the link: `v`).
  - A **new optional parameter** does not change the version: data without it is completed with a default
    (`completeParams` / `completeStoredParams`, as for the strings of iteration 15 and the zero fret of iteration 16).
    The default must keep the board as it was (e.g. a switch defaults to off).
  - A **renamed, removed or re-interpreted parameter**, or a changed unit or meaning, raises the version of all four
    formats together. That change then adds a migration from the old version (one step per version), used by all four
    readers, so old preset files, saved designs and links keep working.
  - Until then a reader accepts only the versions it knows; anything else is rejected (a preset file stops the app
    with an error naming it; saved data and links are ignored).
- **Download as preset:** "Export → Design → Preset (JSON)" asks for a name and downloads the current geometry as
  `<id>.json` in the same format.
  - The id is derived from the name: lowercase, umlauts transliterated, other characters → `-`.
  - The name becomes the label in both languages.
  - The dialog warns when the id is an existing preset.
  - To add the preset to the app, put the file into `src/config/presets/` and add its id to `presets.json`.

## 6. Geometry

### 6.1 Fret positions

12-TET: `y_n = L − L / 2^(n/12)`, where `L` is the scale length and n = 1…N.

Each fret is stored as a **line segment** (two endpoints) and as a line `y(x) = y + slope · x` across the board: `y` is
where it crosses the centreline, `slope` = dy/dx, 0 on a single-scale board. Fanned frets (multiscale) are described
in §6.10.

### 6.2 Outline / width

The width tapers linearly through `(0, W_nut)` and `(L/2, W_12)`. It is extrapolated up to the board end
`y_end = y_N + extraLength`. The half-width is `hw(y) = W(y)/2`.

**Width modes** (iteration 15, decided 2026-12-12). `widthMode` selects how the width is defined; the panel shows only
the fields of the selected mode:

- `width` (default, all presets): the widths `W_nut` and `W_12`, as above.
- `strings`: the spread of the outer strings (centre to centre) at the nut, `S_nut` (`stringSpreadAtNut`), and at the
  saddle, i.e. at y = L, `S_saddle` (`stringSpreadAtSaddle`), plus the edge distances `e_b + e_t`. The widths follow:
  `W_nut = S_nut + e_b + e_t` and `W_12 = (S_nut + S_saddle)/2 + e_b + e_t` (`geometry/widths.ts`,
  `widthsFromSpreads`).
- `computeFretboard` validates and builds the geometry with the resolved widths (`resolveWidths`); its result carries
  them, so views, exports and CAM see the actual board. In `strings` mode the stored `widthAtNut` / `widthAt12` are
  not used, and validation reports width problems on the spreads (`widthAtNut` → `stringSpreadAtNut`,
  `widthAt12` → `stringSpreadAtSaddle`).
- Switching the mode keeps the board: `spreadsFromWidths` gives `S_nut = W_nut − e_b − e_t` and
  `S_saddle = 2·W_12 − W_nut − e_b − e_t` (the width extrapolated to y = L); switching back takes the widths from the
  spreads. Values are rounded to 1e-6 mm, so converting back and forth is exact.
- Data from before has no width mode: it is `width`, and the spreads follow from the widths.

### 6.3 Strings

The edge-to-string distances (bass and treble) are constant along the length, so the outer strings run parallel to the
board edges. They are used for the preview and for validation, e.g. to check that the strings lie on the board.

**All strings** (iteration 15, decided 2026-12-12):

- Parameters: `stringCount` (4–8), `stringSpacing` (`equal` | `compensated`, "Distribution" in the UI) and
  `stringGauges`, the diameters in mm from string 1 (the highest, treble side) to the lowest, the order on string
  packs. They are entered in the `strings` width mode (§6.2); in the `width` mode they are hidden, and the strings
  are drawn with the values from the preset (or the last ones entered).
- The inner strings lie between the outer strings (`geometry/strings.ts`, `stringCentres`), at the nut and at the board
  end, and run straight between them:
  - `equal`: equal centre-to-centre distances;
  - `compensated`: equal gaps between the string surfaces, so thick strings get more room.
- Validation: the count is a whole number in 4–8 (`stringCountRange`), there is one positive gauge per string
  (`gaugeCountMismatch`, `mustBePositive`), and neighbouring strings do not touch at either end (`stringsTooTight`).
- **String sets** (`src/config/string-sets.json`, loaded and validated at start by `config/stringSets.ts`): common sets
  for classical, steel-string and electric guitars and electric basses, with an id, a category, labels in de/en and the
  gauges in the file's unit (inches, as on string packs; converted to mm). The panel offers the sets with the current
  string count; choosing one fills the gauge fields, which can then be changed (the select then shows "Custom gauges").
  Changing the string count takes the first set with that many strings.
- Designs, share links and preset files from before iteration 15 have no string parameters. They are completed when
  read (`storedParamsSchema`, `completeStoredParams`): from the design's preset if it still exists, else six strings,
  equal spacing and the first 6-string set.
- Strings affect only the views and the DXF (STRINGS layer), not the STL or CAM.
- 12-string guitars (courses) are postponed (backlog).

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
- With a **zero fret** (§6.11) the slots start with the zero-fret slot: fret 0 at y = 0, same width, its own depth if
  set.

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
  At the body end the radius is extrapolated beyond the 12th fret, so the message there says so (2026-12-17): it names
  the radius at the board end (`radiusTooSmallAtEnd`), or says that it would shrink to zero (`radiusZeroAtEnd`, e.g.
  400 mm at the nut and 80 mm at the 12th fret). At the head end the plain message applies.
- The edge thickness `T` lies between `minThickness` (3.5 mm) and `maxThickness` (20 mm) from
  `src/config/limits.json` (`thicknessRange`, iteration 20).
- Slot depth, or fret line depth on fretless boards with lines, must be less than the edge thickness `T`.
- Blind binding width must be positive and smaller than the narrowest half width.
- Slots (fret slots, or fret lines on fretless boards) must not overlap: their width must be smaller than the smallest fret spacing, which is between the last two frets.
- The extra length after the last fret must be more than half the slot width, so the last slot ends inside the board. A fretless board without lines has no minimum.
- **Multiscale** (iteration 22, §6.10), only when switched on: both scales positive, the bass scale at least as long as
  the treble scale (`bassScaleShorter`), the perpendicular fret a whole number from 0 to the fret count
  (`perpendicularFretRange`), and no fret steeper than `maxFanAngle` (45°, `limits.json`) against the perpendicular
  (`fanTooSteep`, checked at the nut and the last fret, where the fan is largest). The hidden single scale length is
  not checked then; the smallest fret spacing is taken on the treble scale, and the narrowest width and the radius at
  the board's outermost corners.
- **Zero fret and nut slot** (iteration 16, §6.11), only when switched on:
  - the distance from the zero fret to the nut must be at least `minZeroFretNutDistance` from
    `src/config/limits.json` (2.5 mm), so the wood between them does not break when the fret is hammered in, and
    more than half the slot width (`zeroFretTooClose`); its own slot depth must be positive and less than `T`;
  - the extension before the nut slot must not be negative;
  - the nut slot must be at least as wide as the cutter of the nut slot operation (2 mm, `nutSlotTooNarrow`; taken
    from `cam-strategy.json`);
  - the nut slot depth must be more than the crown rise at the nut face, so the flat bottom reaches both edges
    (`nutSlotTooShallow`), and less than the crown thickness there.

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
- **Blind holes** (iteration 19, `MeshOptions.holes`: the index pin holes, §8.12): each hole gets a square patch of
  the grid, `r + 1 mm` around its centre, with rows and columns added at its edges. The patch's bottom face is an
  annulus between the patch boundary and the hole's mouth, a 32-gon; the two loops are zipped by always taking the
  shorter diagonal. Then come the wall (32 quads) and the floor (a fan). Holes outside the board, on another hole's
  patch or on the board boundary are skipped; a hole is never deeper than the cavity above it allows. The faces of
  the walls and floors are also returned as `holeIndices`, which the 3D view draws again in a transparent blue.
- **Blind slot ends** lie on the column `u = xMax / hw_narrow`. They are exact at the slot's narrower edge and at most a few µm further out at the wider edge, so the binding is never thinner than configured. Columns closer than `1e-5` in `u` are merged to avoid sliver triangles.
- **Tests** (`core/mesh/analysis.ts`):
  - Every undirected edge is shared by exactly 2 triangles and no directed edge is used twice (closed and consistently oriented).
  - The Euler characteristic is `V − E + F = 2`.
  - There are no degenerate triangles.
  - The bounds are right, and slot bottoms lie exactly `depth` below the surface.
  - The mesh volume (divergence theorem) matches the **analytic volume** (`core/geometry/volume.ts`: the exact section area of the circular arc, integrated with Simpson's rule, minus `depth × slot footprint`). It matches to 1e-6 for flat boards and 1e-3 for radiused boards (chord error). A convergence test checks that the error shrinks as the resolution grows.
  - All of this also runs as a property test over random valid parameter sets.
  - With pin holes (iteration 19), every variant stays closed and oriented with `V − E + F = 2`, and the volume drops
    by exactly the volume of the 32-gon prisms.
  - **Side dot holes** (iteration 24): blind holes in the bass wall, built like the glue-face holes (an annulus zip
    between the polygon and a rectangular patch of the wall, extra rows through the patch). A dot that would touch a
    slot, the board ends or another dot's patch is left out of the mesh (the validation reports such dots anyway).
    Tests: closed and oriented for the variants, fanned and with a zero fret and nut slot; on the flat nylon board the
    volume drops by exactly the prisms.

### 6.10 Fanned frets (multiscale, iteration 22)

Decided on 2026-12-23 after analysing the author's Fusion model and other designs (§12.1, iteration 22). Parameters:
`multiscale` (switch), `scaleBass`, `scaleTreble` and `perpendicularFret` (0 … N, default 7); optional, so the format
version stays 1. Off, or with equal scales, the board is exactly today's (all slopes 0). Code: `core/geometry/fan.ts`.

- **Symmetric model:** the outline keeps the linear half width `hw(y)` (§6.2); the outer strings are the edges offset
  by the edge distances (§6.3). Each outer string has its own scale `L`, measured along Y; with `f(n) = 1 − 2^(−n/12)`
  fret n lies at `nut + f(n) · L` on it. The perpendicular fret `k` has the same Y on both strings, so the treble
  nut lies `f(k) · (L_b − L_t)` further along than the bass nut (26.5″/25.5″: 8.45 mm).
- **Fret n** is the straight line through its points on the two outer strings, extended to the edges (blind slots stop
  `bindingWidth` inside the edge at their narrower side). Every line across the board is written `y(x) = y + slope · x`
  (`CrossLine`); fret n is `fretLine(p, n)`, the nut fret 0, the saddle `n = ∞`.
- **Y = 0** where the nut line crosses the centreline, so the fixture's nut point and the CAM origin keep their meaning.
  The taper and the compound radius reference the 12th fret where it crosses the centreline (`twelfthFretY`). That
  point depends on the taper itself, so `scaleLayout` solves both by a short fixed-point iteration (cached for the last
  parameter values). The radius stations stay perpendicular to the centreline, so `z(x, y)` (§6.4) is unchanged.
- **Ends:** the head end is parallel to the nut, the body end parallel to the last fret, `extraLength` after it on the
  centreline (`startLine`, `endLine`). The outline stays a quadrilateral with its corners on the edges.
  `geometry.start` / `end` / `length` are the board's extreme Y (its outermost corners); `boardStart` / `boardEnd`
  stay the centreline crossings.
- **Head end:** the zero fret is the nut line; the nut slot walls are parallel to it. The zero fret to nut distance, the
  nut slot width and the extension are measured across the nut, so along the centreline they grow by
  `headStretch = √(1 + slope²)`; the head-end detail of the top view shows them across the nut.
- **Strings:** the outer strings run from the head end to the body end; the inner strings divide both slanted ends
  like the centres divide X. Straight frets are exact 12-TET for the inner strings with equal spacing.
- **Widths in string mode:** the spreads at the nut and the saddle are taken on the centreline (the saddle at twice the
  12th fret crossing), like the widths.
- **Measures along the edges** (`edgeFretMarks`, `geometry.edgeMarks`): per edge the nut and fret ends with the
  distance to the nut and to the previous fret, along Y (the top view, the fret card, the Dimensions table, the DXF).
- **Slots:** `Slot` has a `slope`; `slotY`, `slotHalfSpanY` (the half width along Y, `width/2 · √(1 + slope²)`) and
  `slotCorners` (a parallelogram with ends parallel to Y) serve the views, the mesh, the DXF, the pin checks and CAM.
- **Mesh** (§6.9): the grid rows are lines across the board (slot sides, nut slot walls, the slanted ends; rows between
  two breaks interpolate crossing and slope, so they never cross). Columns run from the bass edge (u = −1) to the
  treble edge (u = +1) along each row; on a perpendicular row this is the old `x = u · hw`.

### 6.11 Zero fret and nut slot (iteration 16)

Decided by the author on 2026-12-15. Both are independent switches; together they are the common electric zero-fret
layout.

- **y = 0 stays the scale origin**: the zero fret, or without one the nut's front face. The frets do not move. A zero fret
  or a nut slot extends the board **before** y = 0 (`boardStart(p)` ≤ 0, `geometry.start`); the outline, radius,
  strings and crown are extrapolated there like at the other end. `geometry.length` is the total length
  `end − start`.
- **Zero fret** (`zeroFret`, ignored on fretless boards): a fret slot at y = 0 with the fret slot width
  (`slots()` fret 0). Its depth is `zeroFretSlotDepth`, or the fret slot depth when that is `null`, the default. The
  field "Zero-fret slot depth" shows the fret slot depth (and follows it) until a depth of its own is entered. `zeroFretNutDistance` (UI: "Distance to nut", default 3) is the distance from the zero-fret centre to the
  nut's front face, at least `minZeroFretNutDistance` (2.5, `src/config/limits.json`; decided on 2026-12-15).
  Without a nut slot the nut stands against the head end, so the board starts that distance before the zero fret.
- **Nut slot** (`nutSlot`): a slot across the full width near the head end, open at both edges, with a **flat
  bottom**. Its wall towards the body is the nut's front face.
  - `nutSlotExtension` (default 0, added on 2026-12-15) leaves wood before the slot, towards the head. At 0 the slot
    is open at the head end (a rebate); otherwise it has a second wall there (`headWall`) and the nut sits in a groove.
  - Width along the neck `nutSlotWidth` (default 4.8 ≈ 3/16"), depth `nutSlotDepth` (default 3) below the **crown at
    the front face**, so the bottom is at `crownThickness(y_face) − depth` (`geometry/nut.ts`).
  - The front face is at y = 0 without a zero fret, and at `−zeroFretNutDistance` with one. The slot reaches
    `nutSlotWidth` before the face, and the board starts `nutSlotExtension` before the slot.
- The mesh (STL, 3D view) cuts the nut slot as a cavity with a flat bottom; the volume subtracts it exactly.
- Top view: the zero fret is labelled "0". Hovering it (from the nut to halfway to fret 1) shows its slot depth and the
  distance to the nut: to the nut's front face with a nut slot, otherwise to the head end of the board, where the nut
  stands.
- Data from before has neither (`completeParams`).

### 6.12 Profiles (cross-sections)

`core/geometry/section.ts` computes the board profile (without slots) at a position y. The UI shows the profiles at the
nut, the 12th fret and the board end at true scale, all with the same scale (`ui/CrossSections.tsx`). Since iteration
18 (mockup P1) they are drawn in the style of the top view's measures, in one white panel with hairlines between the
three: the station name small in capitals; the radius above the crown ("R 406.5", or "flat"); the crown thickness on
the wood with arrows and a light label; the edge thickness beside the board; the width as a hairline with a gap below.
The unit appears once. At true scale the crown of a 406.5 mm radius is only about 0.6 mm high; an exaggerated crown
(mockup P2) was not chosen. Since iteration 20 the station names are black (the measures stay grey), and below 640 px
the three profiles stack; each profile measures its own width.

### 6.13 Side dots (iteration 24)

Position dots in the bass edge, decided on 2026-12-23 (`core/sideDots.ts`).

- **Where:** in the bass edge only. Positions are distances along the straight bass edge from where the nut line
  meets it (`bassEdge`, `fretAlongEdge`), so they are right on tapered and fanned boards; heights are measured from
  the glue face.
- **Per fret** (`SideDotFret`): 1–4 dots (`MAX_SIDE_DOTS_PER_FRET`), a centre-to-centre `spacing` and an alignment:
  `center` (the group centred between fret n−1 and n), `left` (the first dot `offset` after fret n−1, or the nut) or
  `right` (the last dot `offset` before fret n). Frets beyond the fret count are kept but ignored.
- **Per dot** (`SideDot`): the diameter, the height (`center` = half the thickness, `bottom` = `distance` from the
  glue face, `front` = `distance` from the top face; a new position keeps the dot where it is) and an optional depth
  (`null` = the default).
- **Config** `src/config/side-dots.json` (zod, `config/sideDots.ts`): `diameter` 2, `depth` 2.5, `spacing` 4,
  `offset` 4 and the standard `pattern` (one dot at 3, 5, 7, 9, 15, 17, 19, 21, two at 12 and 24), filled for the
  frets the board has (`standardSideDots`).
- **Validation** (`validateSideDots`, separate from the params like the pins: it blocks only the side-dot G-code and
  shows at the fields in the tab and as a count in the panel): a whole fret from 1, once; spacing and diameter > 0,
  offset and distance ≥ 0; a diameter of at least the tool (1 mm, `sideDotTooSmall`); `minSideDotEdgeWall` (0.5 mm,
  `limits.json`) of wood to the top and the glue face, to the fret slots and between the dots; a depth from
  `minSideDotDepth` (1 mm, `limits.json`) to half the board width at the dot.
- **Geometry and exports:** `FretboardGeometry.sideDots` (`placedSideDots`) gives each dot's board position, inward
  direction, height, diameter and depth. The mesh (§6.9), the STL and the DXF (`SIDE_DOTS`, §7.1) show them.

## 7. Exports

All exports are generated in the browser on click, from the same validated geometry as the views. Each export uses its own unit (mm or inch). It starts as the display unit but can be changed in the Export menu (§3.2). Coordinates are board coordinates (§4.2): the origin is on the centerline at the nut, X is the width and Y the length. The DXF and the later G-code share this origin.

File names look like `fretboard-<type>-<scale><unit>.<ext>`, e.g. `fretboard-steel-645mm.dxf`. The Hammer HNC
G-code of a side is `fretboard-<type>-<scale><unit>-<side>-hammer.zip` (iteration 21, §8.13).

### 7.1 DXF (2D top view)

- Written by our own minimal writer, `core/export/dxfWriter.ts`, as **AutoCAD R12 (AC1009)** ASCII. This is the most widely supported DXF flavour (Fusion 360, LibreCAD, Inkscape, laser and CNC software). It needs no dependency and is easy to test.
- Entities: `LINE`, `POLYLINE` (closed via flag 70 = 1), `CIRCLE` and `TEXT`.
- Header: `$ACADVER`, `$INSUNITS` (4 = mm, 1 = inch), `$MEASUREMENT` and `$EXTMIN`/`$EXTMAX`. There is a layer table with colours and a `STANDARD` text style. `$INSUNITS` is formally an R2000 variable; R12 readers ignore it, and most modern importers use it.

| Layer              | Content                                                                                                                                                                                            | Colour (ACI) |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `OUTLINE`          | closed board outline                                                                                                                                                                               | 7            |
| `SLOTS`            | closed rectangle per slot (fret slots or fret lines, incl. blind binding)                                                                                                                          | 1 (red)      |
| `NUT_SLOT`         | the nut slot as a closed outline (iteration 16, §6.11)                                                                                                                                             | 30           |
| `SLOT_CENTERLINES` | one line per slot along its centre (e.g. for a slot cut with a single pass)                                                                                                                        | 6            |
| `FRET_POSITIONS`   | fret lines on a plain fretless board (reference only)                                                                                                                                              | 3            |
| `CENTERLINE`       | board centerline                                                                                                                                                                                   | 5            |
| `STRINGS`          | all strings (iteration 15)                                                                                                                                                                         | 8            |
| `LABELS`           | fret numbers next to the bass edge                                                                                                                                                                 | 2            |
| `DIMENSIONS`       | the switched-on measures (iteration 18): board length and the widths at the nut, the 12th fret and the board end; the distance of each fret to the nut (treble side); the fret spacing (bass side) | 3            |
| `PINS`             | the index pin holes of the selected mode (§8.12; none for "No index pins"), e.g. to drill matching holes in the neck                                                                               | 4            |
| `SIDE_DOTS`        | the side dots (iteration 24, §6.13) while they are on: a rectangle per dot, Ø wide along the bass edge and its depth inward, in the top view                                                       | 140          |

On a fanned board (iteration 22) the slots are parallelograms along their slanted centre lines, the nut slot follows
the nut, and `DIMENSIONS` holds both measures on both edges, along that edge (§6.10).

The `PINS` layer is the pin pattern for the neck: the holes are in the glue face, relative to the nut and centerline,
seen from the top (iteration 19: the pins of the selected mode).

**Fixture pin holes** (iteration 19, `fixturePinsToDxf`, export menu item "Fixture pin holes (DXF)", only for fret
pairs and free positions): the holes the user drills into the fixture, in fixture coordinates (frontside, after the
flip), so asymmetric patterns line up. Layers `FIXTURE` (the plate outline), `PIN_HOLES` (a circle per hole),
`CENTERLINE` (the board centerline and a cross at the nut point) and `LABELS` (`X… Y…` per hole, in the export
unit).

**Drilling jig** (iteration 23, `jigToDxf`, export menu item "Drilling jig (DXF)", for every pin mode with holes):
the glue-up jig of §8.14 in jig coordinates (origin at the nut on the centreline, X = board x, Y = −board y, so the
body end lies toward −Y). Layers `JIG_OUTLINE` (the board outline from the nut to the board end, closed) and
`JIG_HOLES` (a circle per pin hole, at the pin diameter).

**Checked in Fusion 360** (2026-12-10). The DXF and STL files of the nylon and steel presets, plus a 630 mm scale variant, were imported into a fresh design and measured. Nut width, board length and widths match the app exactly, the 12th-fret slot centre lies at exactly `L/2` (325.000 / 322.500 / 315.000 mm), and the slot edges are at ±0.3 mm. The STL mesh bounding box and thickness (e.g. 6.0417 mm crown at the board end, steel preset) match too.

Fusion's DXF import creates one sketch per layer but **ignores `TEXT` entities**, even with the `STANDARD` text style table we write, so the `LABELS` layer only shows up in other programs (LibreCAD, Inkscape, VCarve, …). This doesn't affect any geometry.

### 7.2 STL (3D)

- Binary STL written from the same closed mesh as the 3D view (§6.9). It includes the radius, the slot cavities and
  (iteration 19) the index pin holes of the selected mode.
- Normals are computed per triangle from the (outward) winding. The header names the file and the unit, since STL itself has no unit.

### 7.3 Tests

- The DXF is parsed back with `dxf-parser`, a dev-only independent parser. The tests check the code/value pair structure, `EOF`, header units, the layer table, the outline vertices, slot rectangles (including blind binding), labels, fretless fret positions and the inch scaling.
- The STL is parsed back with three.js `STLLoader`. The tests check the byte layout, triangle count, that the volume equals the mesh volume, that normals agree with the winding, and the inch scaling.
- Playwright downloads both files in the real browser and parses them.

### 7.4 STEP

Deferred. It would most likely use OpenCASCADE (replicad / opencascade.js) compiled to WebAssembly and loaded only when needed, because the download is 10–30 MB.

## 8. CAM / G-code for MASSO and the Hammer HNC

### 8.1 Pipeline (iteration 5)

```
params + geometry ──► core/cam/job.ts ──► ops/*.ts ──► CamProgram (toolpath IR) ──► post/masso.ts ──► .nc
       config/cam.json, config/cam-strategy.json ──┘                       │           sim/gcode.ts ◄──┘ (tests)
                                                                           └──► post/hammer.ts ──► .cnc per tool (§8.13)
```

| Module                      | Role                                                                                                                                                                                               |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config/cam.json`, `cam.ts` | Fixture, WCS, stock and material (§8.3); `boardToMachine` maps board to machine coordinates.                                                                                                       |
| `config/cam-strategy.json`  | Tools and operations (§8.4–8.5), validated by `camStrategy.ts`.                                                                                                                                    |
| `core/cam/toolpath.ts`      | The **IR**: a `CamProgram` has sections (one per operation, with tool and spindle speed); a section is a list of moves (`rapid`, `feed`, `comment`) in **machine WCS coordinates, mm and mm/min**. |
| `core/cam/job.ts`           | Builds a program for the design: picks the operation from the strategy, runs the CAM checks (`CamIssue`) and calls the operation.                                                                  |
| `core/cam/ops/fretSlots.ts` | Operation F2 (below). `ops/frontside.ts`: F1b and F3–F6 (§8.10); `ops/common.ts`: safe heights and depth levels.                                                                                   |
| `core/cam/facing.ts`        | Backside facing levels (§8.6).                                                                                                                                                                     |
| `core/cam/ops/backside.ts`  | Operations B1–B3 (below).                                                                                                                                                                          |
| `core/cam/polygon.ts`       | Polygon helpers: orientation, perimeter, outward offset with mitred corners, distance and containment (tests).                                                                                     |
| `core/cam/post/masso.ts`    | IR → G-code for MASSO, in mm (`G21`) or inch (`G20`).                                                                                                                                              |
| `core/cam/post/hammer.ts`   | IR → G-code for the Felder Hammer HNC (Eding CNC), one file per tool (§8.13, iteration 21).                                                                                                        |
| `core/export/zip.ts`        | Stored (uncompressed) ZIP writer for the Hammer files of a side (iteration 21).                                                                                                                    |
| `core/cam/sim/gcode.ts`     | Interprets the emitted G-code subset into line segments (also `%`, `N` numbers and `G43` of the Hammer post); used by the tests and the toolpath view (iteration 7).                               |

Arcs (`G2/G3`) are not part of the IR yet; no operation needs them so far.

**CAM checks** (reported in the Export menu and the CAM tab instead of generating code):

| Code                  | When                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------ |
| `toolWiderThanSlot`   | The slot tool is wider than the slot.                                                |
| `slotDeeperThanFlute` | The slot is deeper than the slot tool's flute length.                                |
| `boardExceedsFixture` | The board is longer than the distance from the nut to the fixture edge, or too wide. |
| `blankTooThin`        | The blank is thinner than crown + backside allowance (§8.6).                         |
| `pinOutsideBoard`     | An index pin hole (with its radius) does not fit inside the board outline.           |
| `pinHoleTooDeep`      | The pin hole depth is at least the edge thickness.                                   |

**MASSO post.** The output follows the structure of the Fusion `masso.cps` post the author uses:

- header comments: program number, program comment, one tool line per section (`T18 D=0.6 CR=0 - ZMIN=… - flat end mill`);
- `G90 G94 G17`, then `G21` or `G20`;
- per section: comment, `M5` (except the first), safe retract `G28 G91 Z0.` + `G90`, `T… M6`, `S… M3`, work offset
  (`G54`);
- modal `G0`/`G1`; unchanged axis words and feeds are suppressed;
- end: `M5`, `G28 G91 Z0.`, `G90`, `G28 G91 X0. Y0.`, `G90`, `M30`.
- Numbers: 3 decimals in mm and 4 in inch, trailing zeros removed, integers keep the point (`75.`); feeds are whole
  mm/min or 0.1 in/min. Tool length compensation (`G43`) is not output, as in the Fusion post.

Only `G0 G1 G17 G20 G21 G28 G54–G59 G90 G91 G94 M3 M5 M6 M30` are emitted (`ALLOWED_CODES`).

**Fret slots (F2).** For every slot, in fret order:

1. Each slot starts at the end nearer to the previous one. A slot wider than the tool gets several lateral passes, at
   most half the tool diameter apart; each pass is cut over the full depth.
2. Along the slot the tool centre runs from `xMin + r` to `xMax − r` for blind slots, and from `xMin − (r + 1)` to
   `xMax + (r + 1)` for through slots, so the slot exits the edges cleanly.
3. The path is sampled so the chord error against the radius stays below the strategy tolerance (at most 5 mm apart);
   for through slots the board edges are sample points.
4. Depth is cut in `n` equal levels, `n` chosen so that each level is at most `min(stepdown, ramp.maxStepdown)` and its
   ramp fits into the slot length.
5. **Profile ramp:** within a level the depth below the surface grows by at most `tan(ramp angle)` per unit of path
   length, then stays constant; levels alternate direction. A final pass at full depth in the opposite direction removes
   the last ramp. The ramp angle is measured relative to the radiused surface.
6. The depth is always measured from the local surface at the pass position, so the slot bottom follows the radius
   (§6.5, §8.6).
7. Entry: rapid to the retract height (stock top + 1), rapid over the start, rapid down to 0.5 above the surface, plunge
   with the plunge feed onto the surface (no cut), then ramp. Between slots the tool retracts to the retract height;
   the stock top is the front stock thickness, crown + backside allowance.

**Backside (B1–B3).** The blank lies on the fixture with the glue face up; Z is measured from the fixture top. The
board is mirrored in X (§8.3). One program contains all three operations; the tool is changed only when it differs from
the previous operation (as in the Fusion post), so B2 and B3 share T1.

- **B1 facing:** the blank is assumed to be the board's bounding box plus `stock.sideOffset` on every side. Passes run
  along Y and alternate direction (zigzag); their X positions are evenly spaced from one stock edge to the other with at
  most `stepover` between them. Each pass starts and ends `extension + r` beyond the stock, so plunges to a level and
  stepovers happen outside the stock (no lead arcs needed). The Z levels come from `planBacksideFacing` (§8.6).
- **B2 index pins:** plain plunges at the plunge feed to `depthInBoard` below the faced glue face, with rapid retracts
  to the feed height (no canned drilling cycle, to keep the G-code subset small). Holes are drilled from the nut end.
- **B3 rough contour:** the mirrored outline offset by the radial stock to leave plus the tool radius, with mitred
  corners (never closer than the offset). Climb milling with an M3 spindle on an outside contour runs **clockwise**. The
  tool plunges onto the faced glue face at the start, ramps down along the contour (at most the ramp angle and at most
  `ramp.maxStepdown` per lap) to the fixture top, then makes one full lap at the bottom.
- The programs carry the **setup instructions** as comments (blank orientation, minimum blank size, WCS, faced
  thickness, and the flip to the frontside).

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

`src/config/cam.json` holds the work coordinate system, the **fixtures** and **materials** to choose from, and the
defaults of the job parameters (§8.11). All values are in mm. Fixture coordinates are **machine WCS** coordinates. The operations themselves are defined in
`src/config/cam-strategy.json` (§8.4–8.5).

`src/config/cam.ts` validates the file with zod at load time (unique ids, defaults that reference existing entries,
finishing ≤ max stepdown). `buildCamConfig` combines the selected fixture and material with the job values into the
`CamConfig` the operations use. It also provides two helpers:

- `boardToMachine` maps board coordinates to machine coordinates.
- `indexPinsOnBoard` reports the pin positions relative to the nut.

Each entry of `fixtures[]` has an `id` and the keys below (shown for the guitar fixture, `fixtures[0]`); each entry of
`materials[]` has an `id` and its facing stepdowns.

| Key                                   | Value                            | Meaning                                                                                                                                                                                                                                      |
| ------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `version`                             | `2`                              | Schema version of the file (2: fixture and material lists).                                                                                                                                                                                  |
| `units`                               | `mm`                             | Unit of all values in this file. The G-code output unit is chosen separately.                                                                                                                                                                |
| `wcs.workOffset`                      | `G54`                            | Work offset used in both setups. Fusion WCS offset 0 equals G54.                                                                                                                                                                             |
| `wcs.programNumber`                   | `1001`                           | Program number (`O1001`), as in Fusion.                                                                                                                                                                                                      |
| `machine.rapidFeedrate`               | `5000`                           | Rapid traverse rate in mm/min, only used for the time estimates and the playback in the CAM tab (§8.9). 5000 is the `highFeedrate` of the Fusion MASSO post; set it to the machine's real rapid rate.                                        |
| `machine.maxCuttingFeedrate`          | `4000`                           | Highest cutting feed in mm/min (iteration 17). Feeds above it are capped in both programs, with a note in the header. Must not exceed `rapidFeedrate`.                                                                                       |
| `fixture.id`, `fixture.name`          | `guitar`, `Fretboard_Fixture v1` | Id (stored in the job) and name, as in Fusion. The name appears in the CAM tab and the G-code notes.                                                                                                                                         |
| `fixture.sizeX/Y/Z`                   | `150 / 534.51 / 20`              | Fixture plate size. **Workpiece zero** is the corner of the fixture top at X 0, Y 0, which is the bass-side, body-end corner. Z 0 is the fixture top, which is also the glue face in the frontside setup.                                    |
| `fixture.nut.x`, `fixture.nut.y`      | `75.0`, `494.51`                 | **Distance from workpiece zero to the nut-side end of the board, on the centerline.** The board centerline is at X = 75.0. Since iteration 16 this is the scale origin (y = 0); a zero fret or nut slot extends the board beyond it (§6.11). |
| `fixture.boardDirection`              | `-Y`                             | Going from the nut toward the body is machine −Y. So `Y_machine = nut.y − y_board`.                                                                                                                                                          |
| `fixture.trebleSide`                  | `+X`                             | In the frontside setup the treble edge is at +X ("Contour Right"). So `X_machine = nut.x + x_board`.                                                                                                                                         |
| `fixture.indexPins.diameter`          | `6`                              | Diameter of the pins and holes. The holes are drilled with T1, the 6 mm flat end mill.                                                                                                                                                       |
| `fixture.indexPins.depthInBoard`      | `3.5`                            | Default depth of the blind pin holes in the glue face (iteration 19: editable per job, §8.12). The fixture holes go all the way through (20 mm).                                                                                             |
| `fixture.indexPins.positions[]`       | see file                         | Pin centres in machine coordinates (frontside). Relative to the nut they are at (±13.0, 13.65) and (±15.859, 356.518). They are symmetric about the centerline, so the holes still line up after the flip.                                   |
| `fixture.pinGrid.pitch`               | `10`                             | Grid of holes in the fixture plate for the Grid pin mode (iteration 23, §8.12): pitch in X and Y, centred on the plate with a hole at the centre (X 5 … 145, Y 7.255 … 527.255).                                                             |
| `fixture.pinGrid.pinDiameter`         | `3`                              | Diameter of the grid pins and their holes.                                                                                                                                                                                                   |
| `fixture.pinGrid.toolNumber/Diameter` | `3`, `3`                         | Tool that cuts the grid pin holes (T3, the 3 mm flat end mill at 16000 rpm). Checked at startup against the tool table: it must exist, have this diameter and be no wider than the pin. Narrower tools bore the hole helically.              |
| `fixture.pinGrid.helix`               | `0.5`, `600`                     | `stepdown` per turn and `feed` (mm/min) of the helical bore.                                                                                                                                                                                 |
| `fixture.pinGrid.defaultPoints`       | `(±1, 21), (±1, −12)`            | Grid points (column, row from the plate centre) of a new design: board (±10, 17.255) and (±10, 347.255).                                                                                                                                     |
| `sideDots.helix`                      | `0.2`, `300`                     | `stepdown` per turn and `feed` (mm/min) of the helical bore for side dots wider than the 1 mm tool (iteration 24, §8.15).                                                                                                                    |
| `jig.thickness`                       | `5`                              | Plywood thickness of the glue-up drilling jig (iteration 23, §8.14): the depth of the jig program.                                                                                                                                           |
| `stock.sideOffset`                    | `10`                             | The blank extends this far beyond the board's bounding box on every side (as the stock of the Fusion backside setup). Used for the facing area and the minimum blank size in the setup notes.                                                |
| `materials[]`                         | see below                        | `ebony` 1 / 0.5, `rosewood` 1 / 0.5, `maple` 1.5 / 0.5: `facingMaxStepdown` / `facingFinishingStepdown` (mm). The names are translated (`materials.<id>`).                                                                                   |
| `jobDefaults`                         | see below                        | `fixture: guitar`, `material: ebony`, `blankThickness: 9`, `backsideAllowance: 1`: the job parameters of a new design (§8.11).                                                                                                               |

The pins belong to the **fixture**, not to the design, so their machine positions never change. Depending on the scale
length, a pin can end up under a fret slot. This is accepted and **not validated** (decision 9 in §8.6).

Coordinate mapping, in board coordinates (§4.2: x from the centerline with + toward the treble side, y from the nut,
z from the glue face):

| Side  | X_machine   | Y_machine   | Z_machine            |
| ----- | ----------- | ----------- | -------------------- |
| front | `nut.x + x` | `nut.y − y` | `z`                  |
| back  | `nut.x − x` | `nut.y − y` | `stockThickness − z` |

In the backside model in Fusion the board appears 0.086 mm off in X (centre at 74.914). The fixture pin holes are exactly
symmetric about X 75.0, so this was treated as a modelling artefact and 75.0 is used.

<!-- generated from src/config/cam-strategy.json by `npm run docs:cam`; do not edit -->

### 8.4 Tools

| T#  | Description     | Type          | Ø   | Flutes | Flute length | RPM   |
| --- | --------------- | ------------- | --- | ------ | ------------ | ----- |
| 22  | 25mm Planfräser | face mill     | 25  | 3      | 12           | 16000 |
| 1   | 6 mm flat       | flat end mill | 6   | 2      | 18           | 24000 |
| 3   | 3mm flat end    | flat end mill | 3   | 2      | 18           | 16000 |
| 4   | 1mm flat end    | flat end mill | 1   | 2      | 4            | 24000 |
| 9   | 8mm ball end    | ball end mill | 8   | 2      | 18           | 24000 |
| 18  | 0.6mm flat end  | flat end mill | 0.6 | 2      | 3            | 24000 |
| 14  | 2mm flat end    | flat end mill | 2   | 2      | 6            | 24000 |

Diameters and lengths are in mm. All tools turn clockwise.

### 8.5 Operations

Operations run in the order listed, setup by setup. Lengths are in mm, feeds in mm/min. To change the strategy, edit
`src/config/cam-strategy.json` and run `npm run docs:cam`. A unit test fails if this section and the JSON file
differ, and the schema rejects stock to leave on operations that are not marked as roughing (§8.6).

| #   | Setup               | Operation         | Strategy                        | T#  | RPM   | Feed cut / plunge / ramp      | What it does                                                                                                                                               | Depth (top → bottom)                                       | Stepdown                                     | Stepover                     | Entry / leads                                                       | Leave (radial / axial) |
| --- | ------------------- | ----------------- | ------------------------------- | --- | ----- | ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------- | ---------------------------- | ------------------------------------------------------------------- | ---------------------- |
| B1  | Fretboard Backside  | Planer            | face                            | 22  | 16000 | 2000 / 333 / 1500; entry 1000 | Faces the glue side flat across the whole stock, down to the facing target (§8.6).                                                                         | stock top → facing target (§8.6)                           | ≤ 1 + finishing 0.5 (`material` in cam.json) | 15, passes along Y, zigzag   | lead arcs; extended 10 at both ends                                 | 0 / 0                  |
| B2  | Fretboard Backside  | Index Pins        | drill                           | 1   | 24000 | – / 1000 / –                  | Drills the index pin holes with a plain drilling cycle (tool Ø = pin Ø); a smaller tool bores them helically. Grid pins use the tool of `pinGrid` (§8.12). | hole top → pin hole depth (`indexPins.depthInBoard`)       | one level                                    | –                            | –                                                                   | 0 / 0                  |
| B3  | Fretboard Backside  | Rough Contour     | 2D contour (roughing)           | 1   | 24000 | 2000 / 500 / 2000             | Roughs the board outline (mirrored for the back side) with radial stock left for the frontside contours.                                                   | stock top → fixture top (Z 0)                              | one level                                    | –                            | profile ramp 2°, ≤ 3 per ramp                                       | 3 / 0                  |
| F1a | Fretboard Frontside | Face Front        | face (flat boards only)         | 22  | 16000 | 2000 / 333 / 1500; entry 1000 | Flat boards: faces the playing surface down to the edge thickness, removing the backside allowance.                                                        | stock top → surface                                        | ≤ 0.5, even levels                           | 15, passes along Y, zigzag   | lead arcs; extended 10 at both ends                                 | 0 / 0                  |
| F1b | Fretboard Frontside | Fretboard Radius  | parallel (radiused boards only) | 9   | 24000 | 2000 / 500 / 1000             | Radiused boards: machines the radius (or compound radius) with parallel passes, removing the backside allowance.                                           | stock top → surface                                        | one level                                    | 0.75, passes along Y, zigzag | lead arcs R 0.8; tool centre within the outline + 1.5               | 0 / 0                  |
| F2  | Fretboard Frontside | Fret Slots        | slot                            | 18  | 24000 | 1000 / 333 / 1000             | Cuts the fret slots at constant depth below the radiused surface; blind slots stop at the binding.                                                         | surface → slot depth below the surface                     | ≤ 0.5                                        | –                            | profile ramp 2°, ≤ 0.75 per ramp; retract 1; feed height 0.5        | 0 / 0                  |
| F7  | Fretboard Frontside | Nut Slot          | 2D pocket                       | 14  | 24000 | 800 / 250 / –                 | Clears the nut slot at the head end (only boards with a nut slot): zigzag passes across the board, the last one along the nut's front face.                | surface → nut slot bottom (flat)                           | ≤ 2 + finishing 0.5                          | 1, passes along X, zigzag    | plunges outside the part; extended 5 at both ends                   | 0 / 0                  |
| F3  | Fretboard Frontside | Contour Soundhole | 2D contour                      | 1   | 24000 | 1000 / 1500 / –               | Cuts the body end of the board as an open contour.                                                                                                         | stock top → fixture top (Z 0) − 0.1                        | ≤ 3, even levels                             | 2 × 0.6 finishing            | lead arcs R 0.6; plunges outside the part; extended 10 at both ends | 0 / 0                  |
| F4  | Fretboard Frontside | Contour Saddle    | 2D contour                      | 1   | 24000 | 1000 / 1500 / –               | Cuts the nut end of the board as an open contour.                                                                                                          | stock top → fixture top (Z 0) − 0.1                        | ≤ 3, even levels                             | 2 × 0.6 finishing            | lead arcs R 0.6; plunges outside the part; extended 10 at both ends | 0 / 0                  |
| F5  | Fretboard Frontside | Contour Right     | 2D contour                      | 1   | 24000 | 1000 / 1500 / –               | Cuts the treble edge (+X) as an open contour.                                                                                                              | stock top → fixture top (Z 0) − 0.1                        | ≤ 3, even levels                             | 2 × 0.6 finishing            | lead arcs R 0.6; plunges outside the part; extended 5 at both ends  | 0 / 0                  |
| F6  | Fretboard Frontside | Contour Left      | 2D contour                      | 1   | 24000 | 1000 / 1500 / –               | Cuts the bass edge (−X) as an open contour.                                                                                                                | stock top → fixture top (Z 0) − 0.1                        | ≤ 3, even levels                             | 2 × 0.6 finishing            | lead arcs R 0.6; plunges outside the part; extended 5 at both ends  | 0 / 0                  |
| S1  | Side Dots           | Side Dots         | drill                           | 4   | 24000 | – / 200 / –                   | Drills the side dot holes into the bass edge (board on its edge, §8.15); dots wider than the tool are bored helically.                                     | stock top → depth of each dot below the bass edge          | one level                                    | –                            | –                                                                   | 0 / 0                  |
| J1  | Drilling Jig        | Jig Holes         | drill                           | 1   | 24000 | – / 600 / –                   | Drills the index pin holes through the jig, like B2 (Grid pins with the tool of `pinGrid`).                                                                | stock top → jig bottom (`jig.thickness` in cam.json) − 0.3 | one level                                    | –                            | –                                                                   | 0 / 0                  |
| J2  | Drilling Jig        | Jig Outline       | 2D contour                      | 1   | 24000 | 1500 / 500 / –                | Cuts the jig outline (the board from the nut to the body end) through, leaving holding tabs.                                                               | stock top → jig bottom (`jig.thickness` in cam.json) − 0.3 | ≤ 2.5, even levels                           | –                            | 4 tabs 6 wide, 1.5 high                                             | 0 / 0                  |

Defaults for all operations:

| Setting      | Value                                                    |
| ------------ | -------------------------------------------------------- |
| Clearance    | 10 above the retract height                              |
| Retract      | 5 above the stock top, unless the operation overrides it |
| Feed height  | 5 above the top, unless the operation overrides it       |
| Tolerance    | 0.01                                                     |
| Compensation | in the computer, climb milling                           |
| Coolant      | off                                                      |

<!-- end of generated CAM strategy -->

### 8.6 App strategy (decisions)

The strategy in §8.4–8.5 (`src/config/cam-strategy.json`) follows the Fusion reference workflow (§8.2), with these
decisions applied where they differ from the measured values. The author made them on 2026-12-10.

1. **No stock to leave.** Every final operation cuts to size, so stock to leave is 0, radially and axially. Leaving stock
   in a final operation, such as the 0.5 in the reference inlay pocket, is treated as an error. The only intentional
   allowances are the backside facing allowance and the rough contour, because both are roughing steps.
2. **Backside facing (B1)** depends on the stock and is computed by `planBacksideFacing` in `src/core/cam/facing.ts`:
   - Target thickness after the backside = crown thickness `T + max s(y)` + `stock.backsideAllowance` (1 mm). The
     frontside surfacing (F1a/F1b, §8.10) removes the allowance.
   - Removal = `stock.blankThickness` − target. A blank that is too thin is an error (`blankTooThin`).
   - The removal is split into equal roughing levels of at most `material.facingMaxStepdown` (1 mm), followed by one
     finishing level of `material.facingFinishingStepdown` (0.5 mm). If the removal is no more than the finishing
     stepdown, only the finishing pass runs.
   - Z levels are measured from the fixture top, with the blank lying glue face up.
   - Example: a 9 mm blank and a 6.35 crown give a 7.35 target and 1.65 removal, so the levels are 8.425, 7.85 and 7.35.
3. **Rough contour (B3)** follows the board's **outer contour** offset by its radial stock to leave (3 mm), not a
   rectangle. On the backside the outline is mirrored in X (§8.3). It cuts down to the fixture top.
4. **Fret slots (F2)** keep a **constant depth below the radiused surface**. The slot bottom follows the radius, as in
   §6.5, so it is not flat like in the reference.
5. **Inlays are ignored.** The reference "Inlay Pocket" operation (T14, 2 mm flat end) and the patch body that covers
   the pocket in the Fusion model are not part of the strategy for now. The board is machined along its outer contours
   only. The frontside contours are therefore numbered F3–F6 here; in Fusion they follow the inlay pocket.
6. The board is **not** thicknessed separately. F1 surfaces it directly from the stock left by the backside: the face mill
   (F1a) on flat boards, the ball end mill (F1b) on radiused ones (§8.10).
7. The outline is cut as **four open contours** (body end, nut end, treble edge, bass edge), without tabs. The pins and
   the fixture hold the board.
8. **Pin holes** are blind holes in the glue face, 3.5 mm deep. They do not go through the board.
9. **Pins vs. fret slots are not validated.** The pins are static, so depending on the scale length they will intersect
   fret slots anyway. The app does not check this.
10. **Other deviations from the measured values:**
    - The fret slot levels (F2) start at the local surface instead of the stock top, so there are no passes in the air.
    - The F1 boundary offset is 0, where the reference had 0.1 from its stock to leave.
    - B1 uses a ramp feed of 1500 and B2 a plunge feed of 1000, as edited by the author.
    - The frontside contours (F3–F6) use a 3 mm stepdown and cut to 0.1 mm below the fixture top
      (`depth.bottomOffset`), where the reference used 2 mm to the fixture top.

### 8.7 Open questions (to settle before implementing the CAM code)

1. **Mirrored board frame** (to be discussed later): The board frame in §4.2 (+x treble, +y toward the body, +z up) is left-handed when seen
   from the playing surface. DXF and STL therefore show the board as seen from the back. This is harmless while the
   board is symmetric, but it matters for asymmetric features such as inlays and side dots. The machine mapping above
   already produces the correct, non-mirrored board.

### 8.8 Verification

`core/cam/job.test.ts` posts the program, interprets the G-code with `sim/gcode.ts` and checks these invariants for both
presets, blind binding, fretless fret lines, slots wider than the tool and 25 random valid boards per run
(fast-check):

- the G-code parses, ends with `M30` and only contains whitelisted codes;
- rapid XY moves happen only at or above the retract height, and rapid Z moves end at least the feed height above the
  local surface;
- every cut runs with the spindle on and the right tool;
- no cut goes below the slot bottom (constant depth below the surface) or below the fixture top;
- blind slots end inside the binding, through slots run out past the edges by at most `r + 1`;
- ramps are not steeper than the ramp angle (relative to the surface), and plunges never enter material;
- along every slot the final depth is reached everywhere (within the chord tolerance).

`core/cam/backside.test.ts` does the same for the backside program (both presets and random boards):

- facing levels are exactly the planned levels; plunges and stepovers lie outside the stock; the passes reach both
  stock edges with at most `stepover` between them;
- one plunge per index pin at the mirrored position, to the pin hole depth;
- the rough contour never comes closer to the mirrored board than stock to leave + tool radius, never ramps steeper than
  the ramp angle, does not plunge into the stock, and its last lap at the fixture top covers the full perimeter;
- rapid XY moves only at or above the retract height of the current stock top, nothing below the fixture top.

Comparisons allow for the 0.001 mm rounding of the G-code. Golden files (`core/cam/__golden__/steel-frontside.nc`,
`steel-backside.nc`) catch unintended changes in the output; update them with `npx vitest run -u` after an intended
change, and review the diff.

### 8.9 Toolpath visualization (iteration 7)

The **CAM** tab (next to Top view and 3D view) previews the programs of one setup at a time: **Backside (B1–B3)** or
**Frontside (F1–F7)**.

- **Source:** `core/cam/preview.ts` posts the program **in mm** with the MASSO post and interprets it with the G-code
  simulator, so the preview shows exactly what the machine receives (rounding included). Moves to and from machine home
  (`G28`) are not drawn. Segments are assigned to operations by the section comments the post writes
  (`(<id> <name>)`).
- **Scene** (`ui/CamScene.tsx`, three.js, lazy-loaded like the 3D view), in machine coordinates with Z up:
  - the fixture plate (top at Z 0) and the WCS axes at X0 Y0 Z0 (X red, Y green, Z blue);
  - the board, semi-transparent, placed as in the setup: frontside as `boardToMachine` (§8.3); backside mirrored and
    upside down, with its glue face at the faced thickness; on the backside also the blank (stock rectangle × blank
    thickness);
  - toolpaths coloured per operation, cuts solid and rapids dashed; the tool as a cylinder of its diameter at the
    current position;
  - a **reset view** button in the top-right corner of the scene (iteration 20), as in the 3D view (§3.1).
- **Layout** (`ui/CamPanel.tsx`, redesigned in iteration 12, mockup variant 2): three columns.
  - **Browser** on the left, like the browser in Fusion: a tree with the setups as level-1 nodes. A radio button
    selects the setup shown (one at a time); a twisty expands or collapses it. The operations are its children, with
    a colour swatch, a checkbox to show or hide their toolpaths (named `id name – T# Ø`) and the tool number. Only the
    operations of the selected setup can be toggled. The operations of the other setup are listed from its program
    without posting it.
  - **Scene** in the middle, with the work offset and the fixture in the top-left corner and a flat **playback bar**
    centred at the bottom: to start, step back, play / pause, step forward, to end, a scrubber, the elapsed / total
    time with the current line, the current feed (`F … mm/min` or `Rapid …`) and the speed factor.
  - **Playback (iteration 17)** runs over the machining time: every segment takes its length / feed (rapids at
    `machine.rapidFeedrate`), and playback advances that time × the speed factor (1×, 2×, 5×, 10×, 25×, 50×, 100×,
    250×, 500×; default 25×). The tool moves smoothly along the segment in progress, which is drawn up to the tool.
    The scrubber is over time; the step buttons go from segment end to segment end. `preview.ts` gives every segment
    its `seconds` and cumulative `end`; `playbackAt` finds the segment and the tool position at a time.
  - **Only the selected operations are simulated** (iteration 20): `segmentsOfOperations` keeps the segments of the
    checked operations and recounts `end`, so the total time, the scrubber, stepping and playback skip the cleared
    ones. The G-code listing and the statistics still show the whole program; clicking a line of a cleared operation
    moves to the last simulated segment before it.
  - On the right, the tabs **G-code (mm)** and **Statistics**. The listing highlights the line of the current segment
    and follows playback; clicking a line moves the playback position there.
  - Below 1100 px the three columns stack.
- **Statistics** per operation: cutting and rapid length and estimated time, with the tool, spindle speed and Z range in
  a line below; plus the
  total time and the number of tool changes. Times are cut length / feed plus rapid length / `machine.rapidFeedrate`,
  without acceleration and tool change times, so they are lower bounds. The feeds are those of the posted program,
  so capped at `machine.maxCuttingFeedrate` (§8.3).
- When the program cannot be generated, the CAM issues (§8.1) are shown instead.
- No material removal simulation (decided 2026-12-10); it can be added later as a heightfield.

Tests: `core/cam/preview.test.ts` (posted G-code, operation assignment, stats, time estimate), `ui/CamPanel.test.tsx`
(setup switch, browser tree, toggles, time scrubber, stepping, to end, playback at 1× / 10× / 500× with fake timers, feed readout, listing clicks, G-code / statistics tabs, issues; the scene is stubbed) and
`tests/e2e/cam.spec.ts` (real WebGL scene: drawn segment count follows the scrubber and listing clicks, both setups).

### 8.10 Frontside program (iteration 8)

One program `buildFrontsideProgram` (`core/cam/job.ts`) with all frontside operations in this order (decided by the
author on 2026-12-10):

**Fanned boards** (iteration 22): the fret slot passes (F2) follow each slot's slanted centre line, with the lateral
offsets across the slot and the run-out and ramp lengths along it; the nut slot passes (F7) run parallel to the nut,
their stepover and the wall offsets measured across it; the edge contours (F3–F6) follow the outline's corners as
before, so the slanted ends need no change; F1b clamps Y to the board's outermost corners. The fixture checks use
`geometry.start` / `end`, the outermost corners (§6.10).

1. **Surfacing**, chosen by the board (`when` in the strategy):
   - **F1a, flat boards:** the 25 mm face mill faces the front stock to the edge thickness T in equal levels of at most
     0.5 mm (`depth.stepdown`, `even`) with a 15 mm stepover. It reuses the B1 facing pattern (zigzag along Y, plunges
     and stepovers outside the stock), over the bounding box of the front stock.
   - **F1b, radiused boards:** the 8 mm ball end mill makes parallel passes along Y (zigzag), 0.75 mm apart, in one
     pass over the full depth. The tool tip height is an exact drop-cutter on the radius: the ball centre lies on the
     cylinder of radius R(y) + r, so the tip is `axis(y) + √((R + r)² − x²) − r`. Contacts along Y are ignored; the
     surface changes too slowly along Y for them to matter (< 0.001 mm). Each pass is sampled every 2 mm and simplified
     to a chord tolerance of `tolerance / 4`.
   - F1b continues the radius **beyond the board edges** instead of stopping at T. A flat band at T would form a
     concave corner at the edge that the ball cannot reach, leaving up to 0.03 mm on the edge. With the radius
     continued, the edge gets the normal scallop (0.018 mm). The waste beside the board ends up slightly below T, which
     is harmless: the through-slot run-outs only meet less material, and F3–F6 remove the waste.
   - **Boundary:** the ball centre stays within the board outline offset by `boundaryOffset` (1.5 mm, set by the
     author on 2026-12-10). Passes are clipped to this boundary, so they follow the taper, and are linked along it
     (zigzag). The links are sampled with the exact tip height like the passes; on the tapered sides they run diagonally
     for a long way, close to the edge. Passes that touch the boundary only at a corner are skipped.
   - **Entry:** there is still stock everywhere inside the boundary, so the tool enters with **one plunge** at the
     plunge feed at the start of the first pass, at the body-end corner on the bass side (about 2.1 mm deep on the steel
     preset). After that it only moves sideways.
   - The through-slot run-outs (r + 1 = 1.3 mm beyond the edge) stay inside the area surfaced by the ball.
2. **F2 fret slots**, unchanged (§8.1). On a fretless board the slots are the fret lines; without fret lines F2 is
   skipped and the rest of the program still runs. After F1 the surface is at its final height, so the slot entry ("plunge onto the
   surface") no longer meets the 1 mm backside allowance. The zero-fret slot (§6.11) is one more slot, at its own
   depth; the flute length check uses the deepest slot.
3. **F7 nut slot** (iteration 16, only boards with a nut slot; decided by the author on 2026-12-15). It runs after F2
   and before the contours, so its passes exit into waste that F3–F6 cut away, not across a finished edge. The id F7
   keeps the existing ids (and the golden files) unchanged.
   - Tool **T14, 2 mm flat end mill**. Flute length, rpm and feeds (6 mm, 24000 rpm, 800 / 250 mm/min) are assumed
     values, to be checked against the reference document in Fusion.
   - Depth from the highest crown over the slot down to the flat bottom: levels of **2 mm**, then a **0.5 mm finishing
     step** (`depth.stepdown`, `depth.finishingStepdown`; `levelsWithFinish`).
   - Per level, zigzag passes **along X** (across the board), 1 mm apart, from the head side to the last pass one tool
     radius before the nut face, which leaves the wall. An open slot starts with the tool centre on the board end;
     with an extension before the slot, the first pass is one tool radius after the head-side wall. The passes reach `extension`
     (5) + r beyond the widest edge, so each level plunges outside the front stock and the steps between passes are in
     the air.
   - A nut slot narrower than the tool is a parameter error (§6.6); a depth beyond the flute length is
     `slotDeeperThanFlute`.
4. **F3–F6 outline contours** (body end, nut, treble edge, bass edge) with the 6 mm flat end mill, each edge as an
   **open contour**:
   - The edge is extended by `extension` at both ends (10 at the ends, 5 at the sides) and run in the **climb
     direction**: clockwise around the board, seen from above. The tool stays on the outside at the tool radius.
   - Depth runs from the stock top to the fixture top plus `depth.bottomOffset` (−0.1, so the cut goes 0.1 mm into the
     fixture), in equal levels of at most 3 mm.
   - **Finishing stepovers** (2 × 0.6): the depth levels run `count × stepover` (1.2 mm) outside the final path. Then
     one pass at full depth per stepover steps in to the final path (0.6, then 0).
   - Every pass retracts, rapids back to its start and plunges **outside the part**. F3 and F4 plunge beyond the side
     edges, outside the rough stock (board + 3 mm). F5 and F6 plunge beyond the board ends, which F3 and F4 have already
     cut away. This is why the ends are cut first.
   - Lead arcs (`leadRadius`) are not output, because the IR has no arcs. Since every pass starts in the air, beyond the
     extension, a straight lead-in is sufficient.
5. The contours cut through the board. The program notes say to secure it with the index pins and double-sided tape
   before running them.

The **front stock** (`frontStockOutline`) is the board outline offset by the radial stock that B3 leaves (3 mm, mitred
corners), from Z 0 to crown + backside allowance. If B3 is disabled, it is the blank rectangle. The CAM tab shows it as a
translucent solid.

Tests (`core/cam/frontside.test.ts`, on the posted G-code):

- the operations are selected and ordered correctly for flat and radiused boards; the program uses only allowed codes,
  cuts only with the spindle on, and makes XY rapids only above the stock;
- F1a: levels of at most 0.5 mm ending at T, and the face mill sweeps the whole front stock;
- F1b, checked by brute force: the drop-cutter rests on the surface without gouging. On the steel preset and a
  184 → 305 mm compound radius, a 41 × 31 grid over the board finds no gouge beyond rounding (0.004) and no material
  above the scallop height (0.022). The tool centre stays within the outline + `boundaryOffset`, the passes reach the
  boundary on both sides, and the only plunge is the entry;
- F3–F6, on both presets and 15 random boards: the cuts never come closer to the board than the tool radius; the
  levels are at most 3 mm and end at −0.1; the plunges stay outside the material; the final pass is exactly at the tool
  radius; each edge runs in the climb direction and covers the edge plus its extension. Only the contours go below
  Z 0.

`job.test.ts` checks the fret slot invariants on the F2 section alone. The golden file is
`core/cam/__golden__/steel-frontside.nc`. `nutSlot.test.ts` checks F7: order, tool, levels (≤ 2 mm, 0.5 mm finishing
step to the bottom), passes from the head end to one radius before the nut face, plunges outside the stock, the
zero-fret slot depth in F2, and the flute length and fixture checks.

### 8.11 Material & blank parameters (iteration 11)

The job parameters (`core/jobParams.ts`, `JobParams`) are edited in the parameter panel in the collapsible section
**Material & blank**, which is closed by default and summarises e.g. "Ebony · 9 mm". The section and its defaults were
decided by the author on 2026-12-11.

| Field                     | Default | Meaning                                                                                                 |
| ------------------------- | ------- | ------------------------------------------------------------------------------------------------------- |
| `fixture`                 | guitar  | Fixture from `cam.json`; its name is shown in the CAM tab and written as `FIXTURE:` into both programs. |
| `material`                | ebony   | Material from `cam.json`; choosing one sets its facing stepdowns, which stay editable.                  |
| `blankThickness`          | 9       | Blank thickness before machining.                                                                       |
| `backsideAllowance`       | 1       | Stock left above the crown after the backside, removed by the frontside surfacing.                      |
| `facingMaxStepdown`       | 1       | Max. depth per facing pass (B1).                                                                        |
| `facingFinishingStepdown` | 0.5     | Depth of the final facing pass (B1).                                                                    |

- The parameters are part of the design: stored in `localStorage` and in the share link (optional `job` in the
  format-1 payload, so older links and stored designs get the defaults). Unknown fixture or material ids fall back to
  the defaults. Choosing a preset does not change them.
- `camConfigFor(job)` builds the `CamConfig`; the G-code buttons, the CAM tab and the DXF pin layer use it.
- **Validation** (`validateJob`), shown at the fields; a section with an error opens:
  - blank thickness, facing and finishing stepdowns > 0; allowance ≥ 0;
  - finishing stepdown ≤ facing stepdown (`finishingExceedsMax`);
  - blank thickness ≥ max. crown thickness + allowance (`blankTooThin`, needs a valid board).
- Invalid values (except a too-thin blank) block the G-code with the CAM issue `invalidJob`. A too-thin blank is
  reported by the backside program as `blankTooThin` (§8.1), so the frontside program can still be previewed.
- **Fixtures for longer boards:** `cam.json` holds a list; for now it contains only the guitar fixture. A bass fixture
  is added as a new entry once its measurements are known. Until then the bass preset reports `boardExceedsFixture`.

### 8.12 Index pins (iteration 19)

The index pins register the board on the fixture after the flip. Since iteration 19 they are job settings
(`core/pins.ts`, `PinSettings` in `JobParams`): stored and shared with the design like the material, not in presets,
without a new parameter format version (`sanitizeJob` fills missing settings from the fixture). Decided by the author
on 2026-12-17.

| Field          | Default                          | Meaning                                                                      |
| -------------- | -------------------------------- | ---------------------------------------------------------------------------- |
| `pinMode`      | `default`                        | `none`, `default` (the fixture's pins), `pairs` (fret pairs), `free`, `grid` |
| `pinDepth`     | `fixture.indexPins.depthInBoard` | Depth of the holes in the glue face, 1.5 mm … edge thickness − 1.5 mm        |
| `pinPairs`     | frets 0 & 1 at 10, 11 & 12 at 12 | Two pairs: frets `fretA`, `fretB` and the distance from the centerline       |
| `pinPositions` | the fixture's pins (0.01 mm)     | 1–8 pins: `y` from the nut, `x` from the centerline (+ treble)               |
| `pinGrid`      | `fixture.pinGrid.defaultPoints`  | 2–8 grid points `{col, row}`, counted from the plate centre (iteration 23)   |

- **Positions** (`boardPins`): Default uses the fixture's pins. Each fret pair gives two pins midway between its two
  frets (fret 0 = the nut, y = 0), at ± the distance. Free pins are taken as entered. The diameter stays the
  fixture's (6 mm, tool T1).
- **Grid** (iteration 23, decided 2026-12-23): the fixture plate has a grid of holes (`fixture.pinGrid`, §8.3), and
  the user picks 2–8 of them in the Fixture tab (§3.2). A point `{col, row}` lies at machine
  `(sizeX/2 + col·pitch, sizeY/2 + row·pitch)` on the frontside; `gridToBoard` turns that into board coordinates
  (rounded to 1 µm). The pins are `pinGrid.pinDiameter` (3 mm) and cut with `pinGrid.toolNumber` (T3, 16000 rpm),
  which replaces B2's tool. Points are stored as indices, so they reproduce exactly; `sanitizeJob` drops points off
  the grid and duplicates. Validation adds the count (`pinGridCount`) and checks each pin's edge wall and gap like
  free pins (field `pin<i>`).
- **Hole cutting** (`ops/holes.ts`, iteration 23): a tool as wide as the pin plunges straight down, as before; a
  narrower tool bores helically (counter-clockwise, climb milling, ≤ `helix.stepdown` per turn at `helix.feed`,
  segments from the strategy tolerance), with a full circle at the bottom and a move back to the centre before the
  retract. A tool wider than the pin is a config error at startup (`checkPinGridTools`) and, for the fixture pins, a
  CAM issue (`toolWiderThanPin`).
- **Fanned boards** (iteration 22, decided 2026-12-23): only None, Default and (since iteration 23) Grid;
  `effectivePinMode` uses the fixture's pins for fret pairs and free positions (also for loaded designs and links),
  and the panel disables both. Better index pin positions for multiscale boards come later.
- **No index pins:** the backside program only faces (B1); B2 and B3 are left out, and its notes say so. The frontside
  program is unchanged, but its setup note says that the board is not registered by pins. This also covers vacuum
  clamping: the fixture's markers centre the blank, the vacuum holds it, and the contours cut through without tabs
  (the planned vacuum iteration was dropped on 2026-12-23).
- **Own pins** (pairs, free): the frontside notes list the holes the fixture needs (`CUSTOM INDEX PINS: … at X… Y…`),
  and the export menu offers the fixture hole pattern (§7.1). The backside drills the holes mirrored, so after the
  flip they line up with the fixture holes, also for asymmetric patterns. In the Grid mode the frontside notes name
  the grid holes to put the pins in (`GRID INDEX PINS: 3 mm pins in the fixture's grid holes at X… Y…`).
- **CAM scene** (iteration 23): in the Grid mode the fixture shows its grid holes as faint circles.
- **Validation** (`validatePins`, shown at the fields; the CAM issue `invalidPins` blocks the G-code):
  - the depth range (`pinDepthRange`, limits `minPinDepth` and `minPinWoodAbove`);
  - whole frets from 0 to the fret count, two different frets, a distance ≥ 0 (`pinFretRange`, `pinFretsEqual`,
    `mustNotBeNegative`);
  - each hole at least `minPinEdgeWall` (1 mm) inside the board (`pinOutsideBoard`);
  - holes at least `minPinGap` (1 mm) apart (`pinsOverlap`).
- **Warning only** (decided 2026-12-17): a hole under a fret slot that leaves less than `minPinSlotWood` (0.5 mm) of
  wood between the slot bottom and the hole (`pinSlotWarnings`). The G-code is still produced; the panel shows the
  warning and the frontside program gets a `WARNING:` note. The default pins of the steel preset lie under slot 14,
  which cuts 0.5 mm into them.
- **3D view and STL:** the holes are part of the mesh (§6.9); the 3D view draws their walls and floors again in a
  transparent blue (unlit, 70 %), like Fusion's highlight of a hole. A soft light from below shows the glue face.
- The limits are in `src/config/limits.json` (`minPinDepth`, `minPinWoodAbove`, `minPinEdgeWall`, `minPinGap`,
  `minPinSlotWood`).

### 8.13 Hammer HNC post (iteration 21)

`core/cam/post/hammer.ts` writes G-code for a **Felder Hammer HNC** with its Eding CNC control. It reproduces the
output of the Fusion post **"Felder Hammer HNC"** (`felder hammer hnc.cps`, rev 44253 of 2026-12-02, which includes
Fusion's generic "eding mill" post) with its default properties. The reference files are in `samples/hammer/`: the
author's Fusion setups "Fretboard Backside" and "Fretboard Frontside" (§8.2), posted with that post on 2026-12-22, one
file per tool. The toolpaths come from the same IR as the MASSO post; fixture, work offset, tools and spindle speeds
are the same (`cam.json`, `cam-strategy.json`), so only the syntax differs. A test checks that both posts cut exactly
the same path.

**Files.** One file per tool: consecutive sections with the same tool (`splitByTool`). The files of a side are
numbered in machining order and bundled in one `.zip` (`core/export/zip.ts`, stored entries): side 1 = backside,
2 = frontside, 3 = the drilling jig (iteration 23, `3-1-fretboard-drilling-jig-…`), 4 = the side dots (iteration 24,
`4-1-fretboard-side-dots-1mm-flat-end-mill.cnc`), e.g.
`1-1-fretboard-backside-25mm-face-mill.cnc`, `1-2-fretboard-backside-6mm-flat-end-mill.cnc`,
`2-1-…-8mm-ball-end-mill.cnc`, `2-2-…-0-6mm-flat-end-mill.cnc`, `2-3-…-6mm-flat-end-mill.cnc` (steel preset). The
samples have a fourth frontside file for an inlay pocket (T14), which the app does not cut (iteration 25).

**Format** (as in the samples):

```
%
(1-1-fretboard-backside-25mm-face-mill)     program name = file name without extension
(Fretboard Designer - steel 645mm - Fretboard Backside)
(T22 D=25 CR=0 - ZMIN=7.042 - face mill)    the file's tool; CR = radius for ball end mills
N10 G90 G94
N15 G17
N20 G21                                     G20 for inch
(-Attention- Property Safe Retracts is set to Clearance Height.)
(Ensure the clearance height will clear the part and or fixtures.)
(Raise the Z-axis to a safe height before starting the program.)
(setup notes, §8.1)

(B1 Planer)
N25 T22 M6
N30 S16000 M3
N35 G17 G90 G94
N40 G54
N45 G0 G43 Z22.042                          tool length compensation with the first Z move, no H word
N50 X… Y…                                   modal G0/G1, unchanged words suppressed
…
N… M5
N… M30
%
```

- **Sequence numbers** `N10`, step 5, on every block (not on comments or blank lines), restarting in each file.
- **Numbers** in Fusion's format: 3 decimals in mm and 4 in inch, trailing zeros and the point trimmed (`75`, `0.5`,
  `Z0`); feeds with up to 1 decimal in mm/min (`F333.3`) and 2 in in/min; S as an integer. Words separated by spaces.
- **Safe retracts** "Clearance Height" (the post's default): no `G28` or `G53`. Every operation starts with a rapid
  straight up to its clearance height and ends there (`ops/common.ts`), and the post refuses a section that does not
  start with a Z-only rapid. Unlike Fusion, which moves in X/Y first and then lowers Z with `G43`, our first move is
  `G0 G43 Z<clearance>`, then X/Y. The operator raises Z before starting each file, as the warning says.
- **Comments:** the post keeps only letters, digits and ` . , = _ - :` in a comment of at most 80 characters. Before
  that filter we write out umlauts, `Ø`, `×`, `°` and brackets (`ä` → `ae`, `(a)` → `- a`), and long notes are
  wrapped onto several comment lines instead of being cut off.
- **Not taken over from the samples:** the "Fusion for Personal Use" comments and the rapids that this licence turns
  into `G1` moves at cutting feed; the arcs (`G2`/`G3`) and the drilling cycle (`G98 G81 … G80`) for the pin holes,
  since our IR has neither (the pin holes stay plain `G1` plunges, decided on 2026-12-22).
- Emitted codes: `G0 G1 G17 G20 G21 G43 G54–G59 G90 G94 M3 M5 M6 M30` (`HAMMER_ALLOWED_CODES`).

The CAM tab's G-code listing (§8.9) stays the MASSO program; the toolpaths are the same.

### 8.14 Glue-up drilling jig (iteration 23)

A plywood template to drill holes in the neck and the soundboard that match the index pin holes in the glue face, so
dowels align the fretboard while it is glued. Decided on 2026-12-23. `core/cam/jig.ts` builds it from the board
geometry and the pins of the selected mode; it is offered in the Export menu for every mode with holes (Default, Fret
pairs, Free, Grid) as a DXF (§7.1) and as a program "Drilling jig (J1–J2)" (MASSO `.nc`, Hammer `.zip` with file
number 3).

- **Shape:** the exact board outline from the nut line to the board end (`jigOutline`, clipped at `nutLine`, so a
  zero fret or a nut slot extension adds nothing). The holes are at the pins' board coordinates, at the pin diameter;
  the jig lies on the neck like the board, this side up.
- **Setup:** `jig.thickness` (5 mm) plywood fixed on the spoilboard. G54: X0 Y0 at the nut on the centreline, Z0 on
  the plywood top; the body end toward −Y, the treble side toward +X. Both operations cut 0.3 mm into the
  spoilboard. No marks for the centreline or the nut.
- **J1 Jig Holes:** the pin holes through the plywood with the pin tool (T1 for the fixture pins, T3 for the grid),
  drilled or bored helically as in B2 (§8.12).
- **J2 Jig Outline:** a clockwise 2D contour with T1 outside the outline, in even levels of ≤ 2.5 mm, with 4 holding
  tabs 6 mm wide and 1.5 mm high (`tabs` in the strategy; on the levels below the tab top the tool lifts over them).
  The user cuts the jig free afterwards.
- **Checks:** a pin before the nut cannot be on the jig (`pinOutsideJig`). Notes: plywood size, G54, spoilboard
  depth, holes, use and tabs.

### 8.15 Side-dot program (iteration 24)

The side dots (§6.13) are drilled in a setup of their own, after the frontside, with the finished board on its edge.
Decided on 2026-12-23; `core/cam/sideDots.ts`, setup `side` "Side Dots" in `cam-strategy.json` with operation S1. It
is offered in the Export menu as "Side dots (S1)" while there are dots (MASSO `.nc`, Hammer `.zip` with file number 4).

- **Setup:** the board on its treble edge in a vise, the bass edge up and level, so every dot has the same Z depth
  along the edge; the top face against the fixed jaw. G54: X0 on the top face (+X toward the glue face), Y0 at the
  nut line on the bass edge (the body toward −Y), Z0 on the bass edge. A dot lies at X = thickness − height,
  Y = −(distance along the edge).
- **S1 Side Dots:** T4, a new 1 mm flat end mill (2 flutes, 24000 rpm). Dots of 1 mm are drilled (plunge 200 mm/min);
  wider dots are bored helically with `sideDots.helix` (0.2 mm per turn, 300 mm/min), as the grid pin holes (§8.12).
  The dots are grouped by diameter and depth.
- **Checks:** no dots (`noSideDots`) or dots that fail the validation (`invalidSideDots`) block the program. Notes:
  setup, G54 and the dot count with sizes and depths.

## 9. Internationalisation

- All UI text goes through i18next keys; English (`en.json`) is the source of truth.
- Other locales may be partial and fall back to English.
- German (`de.json`) is complete (iteration 10). Unit tests require that German has exactly the English keys and keeps
  the `{{placeholders}}` of each English text.
- Terminology: Sattel (nut), Mensur (scale length), Bundschlitz (fret slot), Diskant/Bass (treble/bass side),
  Rückseite/Vorderseite (backside/frontside), Aufspannung (setup). Operation names (`B1 Planer`, …) come from
  `cam-strategy.json` and are not translated.
- **German is the default language** (decided 2026-12-11); English is used only when stored. `index.html` declares
  `lang="de"`, and the active language is set as `<html lang>`.
- The language is chosen in the header with a **flag dropdown** (§3.2; inline SVG flags, since emoji flags do not
  render on Windows): the German flag for German (first), the UK flag for English. The choice is stored in
  `localStorage`.
- The Playwright specs are written against the English texts, so `playwright.config.ts` starts them with English
  stored; `tests/e2e/i18n.spec.ts` checks the German default with empty storage.
- Numbers are shown with a decimal point in every language; input fields accept a point or a comma.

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
npm run docs:cam                   # regenerate §8.4–8.5 from src/config/cam-strategy.json
npm run lint && npm run typecheck && npm run format:check
npm run build && npm run preview
```

## 12. Iterations

| #   | Scope                                                                                                                                         | Status |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 0   | Scaffold: Vite/React/TS, lint/format, Vitest, RTL, Playwright, i18n skeleton, CI/Pages, docs                                                  | done   |
| 1   | Geometry core: params, presets, units, frets, outline, strings, radius, slots, binding                                                        | done   |
| 2   | Parameter UI + 2D SVG top view, unit toggle, persistence, shareable URL                                                                       | done   |
| 3   | 3D preview (mesh, watertight/volume tests), cross-sections                                                                                    | done   |
| 4   | DXF + STL export                                                                                                                              | done   |
| 5   | CAM foundation (machine/tools/job, IR, MASSO post, simulator) + fret slots                                                                    | done   |
| 6   | Back setup: facing + index pin holes; flip workflow; pin pattern export for neck                                                              | done   |
| 7   | Toolpath visualization: CAM tab with fixture, board, toolpaths, playback, G-code listing and statistics                                       | done   |
| 8   | Frontside program: surfacing (face mill / ball end radius), fret slots, outline contours                                                      | done   |
| 9   | Radius surfacing: merged into iteration 8                                                                                                     | done   |
| 10  | Fretless + fret lines, German translation, bass preset                                                                                        | done   |
| 11  | Material & stock parameters in the UI (blank thickness, material, facing stepdowns) and fixtures for longer boards (bass)                     | done   |
| 12  | UI polish I: Dimensions tab, Export dropdown in the header, reset button, footer, CAM tab redesign (mockups first)                            | done   |
| 13  | Presets as JSON files with a preset config, download current parameters as preset, fret hover measures                                        | done   |
| 14  | Parameter help: tooltips with an SVG illustration per parameter                                                                               | done   |
| 15  | Strings: string count, spacing engine, 12-string                                                                                              | done   |
| 16  | Zero fret and nut slot for electric boards                                                                                                    | done   |
| 17  | CAM: simulation at real feedrate, configurable max feedrates                                                                                  | done   |
| 18  | UI polish II: radius in the profiles, top-view measures, Display panel style, standard and advanced parameters, preset wording and versioning | done   |
| 19  | Index pins: none, default, pairs at frets, free positions; pin depth; bottom view and 3D holes                                                | done   |
| 20  | UI polish III: head-end detail, profile names, 12th fret, scrolling, phone profiles, thickness range, 3D orientation, reset view, simulation  | done   |
| 21  | Hammer HNC post (Eding CNC): one .cnc file per tool in a .zip, machine choice in the Export menu                                              | done   |
| 22  | Fanned frets (multiscale)                                                                                                                     | done   |
| 23  | Grid-based index pins: 10 × 10 mm fixture grid, "Fixture" tab to pick holes; glue-up drilling jig (DXF, G-code)                               | done   |
| 24  | Side dots in the bass edge: Side dots tab, holes in 3D/STL/DXF, a side-dot G-code setup (board on its edge)                                   | done   |
| 25  | Dot inlays and complex inlay positioning                                                                                                      | next   |
| 26  | Fixtures from a file                                                                                                                          | open   |
| 27  | 12-string and other course instruments: strings per course, gap within a course                                                               | open   |
| 28  | Jigs: table-saw slot template, bridge pin drilling jig                                                                                        | open   |
| 29  | Fusion plugin: build the board in Fusion from an exported parameter file                                                                      | open   |
| 30  | STEP export                                                                                                                                   | open   |
| 31  | Binding options: none, blind, standard binding                                                                                                | open   |

### 12.1 Backlog

The author's backlog, refined into iterations 12–21 on 2026-12-11 and into iterations 18–27 on 2026-12-15; iteration 19
(index pins) was inserted on 2026-12-17, iteration 21 (Hammer HNC post) on 2026-12-22, moving the later iterations up by
one; on 2026-12-23 fanned frets moved ahead to iteration 22 (vacuum clamping, side dots and inlays became 23–25);
iteration 23 (grid-based index pins) was inserted on 2026-12-23 after fanned frets, moving the later iterations up by
one; on 2026-12-23 the vacuum clamping iteration (then 24) was dropped, since the "None" pin mode already covers it,
moving the later iterations down by one. Each entry lists the decisions so far and the questions to settle when its
iteration starts.

#### Iteration 12: UI polish I

Done; see §3.2 and §8.9. Chosen from the mockups on 2026-12-11: Export variant A, reset variant C, footer variant B,
CAM layout variant 2. The app version is 0.12.0 (shown in the footer).

- **Dimensions tab:** "Dimensions" moves from below the views into a view tab. Tab order: Top view, 3D view,
  Dimensions, CAM. The area below the views then shows the profiles only.
- **Export dropdown in the header:** the export section is replaced by a light "Export ▾" text button (download icon)
  before the unit, language and share buttons. Its menu has a segmented export-unit switch at the top (default: the
  display unit), then the groups CAD (DXF – top view, STL – 3D mesh) and G-code (MASSO) (backside B1–B3, frontside
  F1–F6), each item with its file extension.
- **Reset button:** when the parameters differ from the preset, a quiet line below the preset select shows "● Modified
  from preset" on the left and a link-style "Reset" button on the right.
- **Footer:** a light line below the page: "Made with 🤎 by die-fraeserei.de" (linked) on the left, a GitHub link and
  the app version on the right.
- **CAM tab redesign:**
  - A browser on the left of the CAM window, like the browser in Fusion. It is a tree: the setups are level-1 nodes
    selected with radio buttons (only one setup visible at a time); their operations are child nodes with
    checkboxes.
  - The playback controls are flat buttons (in the style of the parameter fields), centred at the bottom of the CAM
    window.
  - The statistics and the G-code listing go into a third column on the right, with the tabs "G-code | Statistics".
  - The fixture name and the work offset are shown in the top-left corner of the scene.

#### Iteration 13: presets and fret hover measures

Done; see §5 (preset files, download as preset) and §3.1 (fret hover). Decided on 2026-12-12:

- Preset files hold the geometry only.
- The labels are in the preset files.
- The download sits in the Export menu, with a name dialog.
- The fret measures appear as a tooltip on hover and on keyboard focus.

#### Iteration 14: parameter help

Done; see §3.2 (parameter help). Decided on 2026-12-12 from rendered mockups:

- The help opens from an ⓘ button next to each label (variant B), not by hovering the field.
- The illustrations are realistic rather than schematic, confirmed with four samples before drawing all of them.
- Every parameter gets help: the geometry and Material & blank (26 topics).

#### Iteration 15: strings and spacing

Done; see §6.3 (strings, string sets), §3.2 (display panel) and §7.1 (DXF layers). Decided on 2026-12-12:

- The strings are an alternative way to define the board width: "Width from" selects fixed widths (default) or the
  string spacing (spreads at the nut and the saddle plus the edge distances); only the fields of the selected mode are
  shown (§6.2).
- Both distributions, selectable: equal centre-to-centre and compensated for the gauges.
- Gauges: one field per string, filled from string sets in a config file and editable.
- The strings appear in the top view, the 3D view and the DXF. A display panel next to the top view switches strings,
  centreline, fret numbers and measures; the DXF contains what is switched on.
- 12-string (courses) is postponed to the backlog.

#### Iteration 16: zero fret and nut slot

Done; see §6.11 (geometry), §6.6 (validation), §7.1 (`NUT_SLOT` layer) and §8.10 (F7). Decided on 2026-12-15:

- Zero fret and nut slot are independent switches in a new section "Nut & zero fret".
- Zero fret: the fret slot width; the depth defaults to the fret slot depth and can be set on its own. CAM cuts it in
  F2 at that depth. Its distance to the nut is a parameter, at least 2.5 mm (`src/config/limits.json`).
- Nut slot: a slot across the full width with a flat bottom (width along the neck and depth below the crown), with an
  optional extension (wood) before it towards the head; without one it is open at the head end.
- CAM: a new frontside operation F7 with a 2 mm flat end mill (T14), 2 mm stepdowns and a 0.5 mm finishing step. A nut
  slot narrower than 2 mm is an error.
- The fixture's `nut` point stays the scale origin; the head end extends beyond it, into the room at the fixture end
  (`boardExceedsFixtureHead` if it does not fit).

#### Iteration 17: CAM simulation and feedrates

Done; see §8.9 (playback) and §8.3 (`machine.maxCuttingFeedrate`). Decisions (2026-12-15):

- **Time-based playback:** the scrubber runs over the machining time. The tool moves along each segment at its feed
  (rapids at `machine.rapidFeedrate`), times a speed factor (1× … 500×, default 25×).
- **Machine limit only:** `cam.json` gets the machine's maximum cutting feed. Faster feeds are capped in the program
  (with a header note), so the G-code, the statistics and the playback agree. No per-tool limits and no feed override.
- **Config files only:** the limits are not editable in the UI.

#### Iteration 18: UI polish II

Done; see §3.2 (parameter panel, display panel, measures, template select), §6.12 (profiles), §5 (format versions)
and §7.1 (`DIMENSIONS`). Decided on 2026-12-15 from rendered mockups, refined in several rounds:

- **Standard and advanced parameters:** variant A, one "Advanced parameters" switch at the top, without a frame and
  without a hint line. The fret slots (with fretless) are advanced.
- **Typography:** smaller and lighter section titles and labels, more space between the fields.
- **Top-view measures:** variant M1 with three switches (overview, distance to nut, fret spacing), refined: one quiet
  grey, small type, hairlines, the unit once, the width at the 12th fret on the wood with arrows, the space always
  reserved, the hovered fret emphasised.
- **Display panel:** a card like the parameter sections.
- **Profiles:** variant P1 (true scale) in the style of the top view; no profiles below the CAM tab.
- **Template select:** "Fretboard type" / "Griffbrett-Vorlage".
- **Versioning:** the rules are documented; no migration code until a format actually changes.

#### Iteration 19: index pins

Done; see §8.12 (modes, validation, CAM), §3.2 (the Index pins section and the bottom side), §6.9 (holes in the mesh)
and §7.1/§7.2 (`PINS`, fixture pin holes, STL). Added by the author on 2026-12-17, between iterations 18 and 19 (the
later iterations moved up by one); it took over the custom pin positions from iteration 25 and the backside of the
vacuum variant (iteration 21; numbers as of 2026-12-17, after iteration 20 was inserted). Decided on 2026-12-17:

- **Fret pairs:** each pair's two pins sit midway between its two frets, at ± the pair's distance from the centerline.
- **Fixture holes:** drawing only: a DXF of the holes in fixture coordinates; the user drills them. Asymmetric
  patterns are allowed.
- **Storage:** job settings, like fixture and material (design and share link, not presets; no format version).
- **No index pins:** the backside only faces; the frontside program stays as it is, with a note.
- **Panel:** mockup variant B: segments for the mode, the free pins as a compact table.
- **Bottom side:** mockup V1: stacked below the top view at the same scale, seen from below.
- **Pin under a fret slot:** warning only; the G-code is still produced.
- **STL:** includes the pin holes, like the 3D view.

#### Iteration 20: UI polish III

Done; see §3.2 (layout, top-view measures, profiles) and §6.6 (thickness range). Added by the author on 2026-12-17
before the vacuum clamping (the later iterations moved up by one), from the Backlog list. Decided on 2026-12-17:

- **Head-end measures:** mockup variant B, a magnified detail in the free corner above the head end with a dimension
  chain (wood before the nut slot | nut slot | zero fret to nut), linked to the board by a dashed hairline. It
  replaces the zero-fret note. ("Blind slot" in the to-do meant the zero fret.)
- **Profile names** ("Nut", "12th fret", "Board end") in black; the measures stay grey.
- **12th fret number** in bold.
- **Scrolling:** on screens wider than 900 px the app fills the window; the parameter panel and the views scroll on
  their own.
- **Phones:** the three profiles stack below 640 px.
- **Edge thickness:** 3.5 … 20 mm, configurable in `limits.json` (`minThickness`, `maxThickness`).

Follow-up on 2026-12-19, from the Backlog list (before iteration 21):

- **3D view orientation:** turned by 180° about Z, so the nut lies in the far right corner as in the CAM view.
- **Reset view** button in the 3D view and the CAM scene (top-right corner, house icon).
- **CAM simulation:** only the checked operations are simulated (time, scrubber, stepping, playback).

#### Iteration 21: Hammer HNC post

Done; see §8.13, §3.2 and §7. Added on 2026-12-17 as a question ("can the app write G-code for a Hammer HNC?") and
inserted before vacuum clamping on 2026-12-22. Decided on 2026-12-22:

- The post follows the Fusion post "Felder Hammer HNC" (rev 44253), checked against the author's setups posted with it
  into `samples/hammer/`, with the post's default properties (sequence numbers, safe retracts at the clearance height).
- **One `.cnc` file per tool**, as in the samples; the files of a side are downloaded as one `.zip`.
- The machine is chosen in the **Export menu**: a "Machine" row (MASSO | Hammer HNC) under the export unit (mockup
  variant A, of: A row under the unit, B switch in the G-code group header, C one G-code group per machine).
- Index pin holes stay plain `G1` plunges (no `G81` drilling cycle); the IR is unchanged.
- The CAM tab keeps showing the MASSO program.

#### Iteration 22: fanned frets (multiscale)

Done; see §6.10, §3.2, §5, §6.6, §7.1, §8 and §8.12. Moved ahead of vacuum clamping, side dots and inlays on
2026-12-23. Decided on 2026-12-23, in addition to decisions 1–4 below:

- The proposed geometry below is implemented as proposed (scale along Y, straight frets through the outer strings'
  fret points, Y = 0 on the nut line, perpendicular radius stations).
- **Limits:** bass scale ≥ treble scale; no fret steeper than 45° (`maxFanAngle` in `limits.json`).
- **Nut slot and zero fret** parallel to the nut; head-end distances measured across the nut.
- **Index pins:** only the fixture's pins (or none) on a multiscale board; pin positions for fanned boards come later.
- **Preset:** "Steel-string guitar, multiscale", 26.5″/25.5″, fret 7, 20 frets, widths as the steel preset.
- **UI:** the Multiscale switch at the top of "Scale & frets" (mockup P1, of P1 switch / P2 segmented control); the
  top-view measures M-E1 (both measures on both edges, spacing beside the edge), chosen from M-A (per side), M-B (on the
  centreline), M-C (per side with extras), M-D1/M-D2 (ticks at the fret ends) and M-E2 (the rows swapped); the
  perpendicular fret marked with a dashed hairline. The Distance to nut and Fret spacing toggles stay as they are.
- **CAM:** fret slot passes follow the slanted lines (lateral offsets across the slot, run-out and ramp along it); the
  nut slot passes run parallel to the nut; the outline contours need no change (they follow the outline's corners);
  the fixture length check uses the board's outermost corners. File names and program comments carry both scales
  (`…-673.1-647.7mm…`).

**How the author's Fusion model builds a multiscale board.** Read via the Fusion API on 2026-12-23 from the document
**"Hals 46mm" (v32)**, component `Fretboard`: sketches `Fretboard_Outline`, `Frets`, `Fret_Slot_Overhang`, planes
`Nut_Radius_Plane` and `Heel_Radius_Plane`.

| Parameter               | Value     | Meaning                                                                                 |
| ----------------------- | --------- | --------------------------------------------------------------------------------------- |
| `Low_Scale`             | 25.5"     | scale of the lowest (bass) string                                                       |
| `High_Scale`            | 25.5"     | scale of the highest (treble) string; equal to `Low_Scale`, so this board is not fanned |
| `Vertical_Fret`         | 7         | the fret that is perpendicular to the centreline                                        |
| `String_Spacing_Nut`    | 0.324875" | centre-to-centre spacing at the nut; the outer spread is it × (`String_Count` − 1)      |
| `String_Spacing_Bridge` | 0.46"     | the same at the bridge                                                                  |
| `Edge_Gap`              | 0.1"      | outer string centre to the board edge, one value for both sides                         |
| `Fret_Count`            | 20        | number of frets                                                                         |
| `Fret_Tang_Width`       | 0.023"    | slot width                                                                              |
| `Fret_Slot_Overhang`    | −1/16"    | negative: blind slots that stop this far inside the edge; positive: through slots       |
| `Nut_Thickness`         | 0.25"     | nut, from the nut line towards the headstock                                            |

- Only the **two outer strings** are modelled. Each is a straight segment whose length is its scale, measured along the
  string. Their nut ends are `String_Spacing_Nut · 5` apart and their bridge ends `String_Spacing_Bridge · 5`, both
  measured perpendicular to the centreline and centred on it (midpoint constraints).
- The points of `Vertical_Fret` on the two strings lie on one line perpendicular to the centreline; this fixes how far
  the strings are shifted against each other.
- **Fret n** is the straight line from fret n on the low string to fret n on the high string, each at
  `L − L / 2^(n/12)` along its string. The nut is the fret-0 line and the board end the line of fret `Fret_Count + 1`
  minus the tang width, so both slant when the scales differ.
- The **edges** are offset `Edge_Gap` from the outer strings, perpendicular to them; blind slots stop 1/16" inside the
  edges (`Fret_Slot_Overhang`).
- The **radius** is lofted between two planes perpendicular to the centreline, at the head end of the nut and at the
  board end. Their offsets are fixed numbers (12.92691 in and −6.89791 in), not driven by the parameters, so they have
  to be moved by hand for other scales.
- With two different scales the two strings taper over different lengths, so the board becomes slightly asymmetric:
  for 27"/25.5" with fret 7 perpendicular, the half-widths differ by 0.17 mm 450 mm from the nut, and at R 406 the
  edge thickness by about 0.02 mm.

**Other designs** (web research, 2026-12-23):

- [FretFind2D](https://github.com/acspike/FretFind2D) (browser tool, widely used by luthiers): the board is a set of 2D
  line segments. Inputs: one scale, the first and last string's scales, or one scale per string ("experimental"); a
  "perpendicular distance" ratio from 0 (straight nut) over 0.5 (12th fret) to 1 (straight bridge); the string spread at
  nut and bridge; equal or proportional (gauge-based) spacing; the overhang (string centre to edge) in four modes
  (equal, nut and bridge, first and last, all four); equal temperament or Scala tunings. Each fret is computed along
  each string and kept as one short segment per string, clipped at the midlines between neighbouring strings.
- [Fretboard calculator on Hackaday](https://hackaday.io/project/204425-fretboard-calculator) (Python, CLI): bass and
  treble scale, interpolated across the strings linearly or exponentially (a "gamma" that favours bass or treble),
  a neutral fret, a datum rotation about it, per-gap spacing lists; writes CAD files and slot offsets.
- [Wikipedia: Multi-scale fingerboard](https://en.wikipedia.org/wiki/Multi-scale_fingerboard): Edgren's patent (1900),
  Ralph Novak's "Multiple Scale Fretboard" patent (1989, Novax), the name "Multiscale" from Ormsby. Claimed benefits:
  more even string tension (tighter bass, looser treble), ergonomics, clearer harmonics.

**Pros and cons of the models:**

| Model                 | Pros                                                                                                                                            | Cons                                                                                                                                                            |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fusion "Hals 46mm"    | few parameters; spreads exact at the real nut and bridge points; scale measured along the string; straight frets                                | slightly asymmetric board (left and right half-widths needed everywhere); one edge gap for both sides; radius planes not parametric; inner strings not modelled |
| FretFind2D            | most general: any perpendicular position, per-string scales, four overhang modes, other tunings; frets exact for any spacing                    | many inputs; frets kinked into one piece per string, which a straight slot cutter cannot follow; 2D only, no radius, thickness or CAM                           |
| Hackaday calculator   | scale interpolation per string (linear or exponential); slot offsets for CAM                                                                    | non-linear interpolation gives frets that are not straight; command line only; outline only as a tapered quadrilateral                                          |
| **Chosen** (this app) | symmetric outline: radius, profiles, mesh and most of CAM stay as they are; existing designs unchanged; straight frets, exact for equal spacing | spread at the slanted nut ends off by up to ~0.1 mm; scale measured along Y, not along the string (≤ 0.06 mm); perpendicular fret only on a whole fret          |

**Fanned frets in general.** Pros: more even tension and a tighter low end on long bass strings without lengthening
the treble side; the fan follows the angle of the fretting hand at both ends of the neck; often claimed better
intonation and harmonics. Cons: harder fretwork (each fret is set at an angle), nut and bridge at an angle (individual
saddles, a slanted nut slot), chords high up the neck feel unusual with a large fan, capos must follow the angle, and
CNC slots and contours run at an angle.

**Size of the fan** (spreads 41.26 → 58.42 mm as in "Hals 46mm", fret 7 perpendicular unless noted):

| Scales (bass / treble) | Nut: stagger, angle | Board end at the bridge: stagger, angle |
| ---------------------- | ------------------- | --------------------------------------- |
| 26.5" / 25.5"          | 8.5 mm, 11.6°       | 17.0 mm, 16.2°                          |
| 27" / 25.5"            | 12.7 mm, 17.1°      | 25.4 mm, 23.5°                          |
| 26.5" / 25.5", fret 0  | 0 (straight nut)    | 25.4 mm, 23.5°                          |
| 26.5" / 25.5", fret 12 | 12.7 mm, 17.1°      | 12.7 mm, 12.3°                          |
| 37" / 34" (bass)       | 25.3 mm, 31.6°      | 50.9 mm, 41.7°                          |

**Inner strings.** A straight fret through the fret points of the two outer strings is exact 12-TET for every inner
string when each string divides the nut and the bridge line in the same ratio, i.e. with equal spacing
(`stringSpacing` = `equal`): fret n of string i is then the same weighted mean of the outer strings' fret points.
With `compensated` spacing the ratio differs slightly between nut and bridge, so the inner strings deviate a little;
FretFind2D avoids that with kinked frets, which we do not want for slotting.

**Decisions (2026-12-23):**

1. **Symmetric model.** The outline stays symmetric about the centreline, with today's linear half-width `hw(y)`, and
   the outer strings stay the edges offset by `e_b` and `e_t` (§6.2, §6.3). Only the Y positions of the nut, the frets
   and the bridge on each outer string change. Widths and spreads are measured where the nut, fret 12 and the saddle
   line cross the centreline. Compared with "Hals 46mm" the spread at the slanted nut ends is off by at most ~0.1 mm
   (27"/25.5": 0.08 mm; 37"/34": 0.11 mm), and in return the surface, profiles, mesh and CAM need no left/right
   half-widths.
2. **Perpendicular fret as a whole fret number**, 0 … N (0 = straight nut), default 7, as `Vertical_Fret`.
3. **Board end parallel to the last fret**, as in the Fusion model; the extra length is measured on the centreline.
   The head end follows the nut.
4. **UI:** a "Multiscale" switch; when on, "Scale length" splits into "Scale bass" and "Scale treble", plus
   "Perpendicular fret". Off is today's board. The new parameters are optional with defaults that keep the board as it
   is, so the format version stays 1 (§5).

**Proposed geometry** (implemented, §6.10):

- `L_b`, `L_t`: scales of the bass and treble outer string; `f_n = 1 − 2^(−n/12)`; `k`: the perpendicular fret.
- On each outer string the nut is at `y_0` and fret n at `y_0 + f_n · L`, measured along Y as today (the projection;
  it differs from the length along the string by ≤ 0.06 mm at the bridge and keeps a board with `L_b = L_t` identical
  to today's). The perpendicular fret fixes the stagger: `y_0,b + f_k · L_b = y_0,t + f_k · L_t`.
- **Y = 0 where the nut line crosses the centreline**, so the fixture's nut point and the CAM origin keep their meaning.
- Fret n is the straight line through the fret points of the two outer strings, extended to the edges (through slots)
  or stopped by the blind binding. Its fan angle is `atan((y_n,t − y_n,b) / (x_t − x_b))`.
- Radius stations stay perpendicular to the centreline: `R_nut` at y = 0, `R_12` where fret 12 crosses the
  centreline; the surface `z(x, y)` (§6.4) is unchanged.

#### Iteration 23: grid-based index pins

Done; see §8.12 (Grid mode, hole cutting), §3.2 (mode select, Fixture tab), §8.3 (`pinGrid`, `jig`), §8.14 (drilling
jig), §7.1 (jig DXF) and §8.13 (jig file). Added by the author on 2026-12-23, after fanned frets, from the Backlog
list; the glue-up drilling jig was added while planning. Decided on 2026-12-23:

- a new pin mode **Grid**; the mode control became a select (mockup "A select instead");
- the grid: 10 mm, centred on the fixture with a hole at the centre (columns at X 5 … 145, one on the centreline);
- 2–8 grid pins, 3 mm, cut with a new tool T3 (3 mm flat end mill, 16000 rpm); tool = pin: plain drilling, tool <
  pin: helical bore (0.5 mm per turn, 600 mm/min), tool > pin: config error;
- the **Fixture** tab after Dimensions, shown only in the Grid mode (so picking a point never has to switch the
  mode); mockup variant **A (Measures)**;
- Grid is available on fanned boards; the CAM scene shows faint grid holes in the Grid mode;
- the drilling jig: DXF and `.nc`, the exact board width from the nut to the board end, for every pin mode with pins,
  5 mm plywood (`jig.thickness`), held on the spoilboard with zero at the nut on the centreline and Z0 on the
  plywood top, 4 tabs, no marks.

Later: the real fixture plate with pre-drilled grid holes; "fixtures from a file" (iteration 26) should describe its
grid.

#### Iteration 24: side dots

Done; see §6.13 (positions, config, validation), §3.2 (panel section, Side dots tab), §5 (parameters), §6.9 (mesh),
§7.1 (`SIDE_DOTS`), §8.3 (`sideDots.helix`), §8.15 (side-dot program) and §8.13 (file 4). Decided on 2026-12-23:

- a switch "Side dots" in the parameter panel, after Fret slots, in the standard view;
- a **Side dots** tab, only while they are on, after Dimensions (and Fixture); mockup variant **A (Overview +
  detail)**: the bass edge seen from the player, tilted, with fret numbers; a magnified detail with measures and the
  fields of the selected fret;
- 1–4 dots per fret, a spacing, the alignment centred, left or right with a distance from the fret;
- in the bass edge only; diameter, height (centre, from bottom, from front) and depth per dot; the default depth
  2.5 mm (`side-dots.json`), at least 1 mm (`minSideDotDepth`), 0.5 mm of wood to the faces, frets and other dots
  (`minSideDotEdgeWall`);
- part of the design (params, presets, share link); holes in 3D, STL and the DXF; the standard pattern when switched
  on;
- the program: the board on its treble edge in a vise, the bass edge up and level, top face against the fixed jaw,
  zero at the nut; a 1 mm flat end mill (T4), drilled for 1 mm dots, helically bored for larger ones.

#### Iteration 25: inlays

- **Dot inlays** in the playing surface, including pocket CAM.
- **Complex inlay positioning.**
- Open: layout presets (single / double dots, positions), dot diameter and depth, the tool, and the operation order
  relative to the slots.

#### Iteration 26: fixtures from a file

- Several fixtures, each rendered properly in the CAM view, managed from a file.
- Custom positions for the index pins moved to iteration 19 (2026-12-17).
- Open: where the fixtures come from (a config file in the repo, or a file the user imports and exports in the UI);
  the fixture file format; how a fixture's pin holes relate to the pin modes of iteration 19 and to the fixture grid
  of iteration 23 (a plate with pre-drilled grid holes should match that grid).

#### Iteration 27: 12-string and course instruments

- Strings per course and a gap within a course (postponed in iteration 15), through the string spacing, the top view,
  the 3D view and the DXF.
- Open: which instruments and course layouts (12-string guitar with octave strings, mandolin, bass with courses); how
  the gauges per course are set (string sets); whether the gap is measured centre-to-centre or edge-to-edge; how the
  compensated distribution treats a course.

#### Iteration 28: jigs

- A slot template for a table-saw slot jig.
- A drilling jig for bridge pins.
- The drilling jig for the index pins (glue-up of the board on the neck and the top) moved to iteration 23 on
  2026-12-23.
- Open: the jig material and thickness; what the slot template references (nut end, centreline); the bridge pin
  layout (string spacing at the saddle, pin diameter); where the programs appear in the Export menu.

#### Iteration 29: Fusion plugin

- A Fusion add-in that builds the board in Fusion from an exported parameter file (the preset JSON), parametrically:
  user parameters, sketch, bodies, slots. Fusion's `.f3d` format cannot be written directly.
- Split from the STEP export on 2026-12-15.
- Open: whether the add-in replaces the downloadable Fusion Python script planned on 2026-12-11 or both are offered;
  the user parameters; how the add-in is distributed and installed; how it follows changes to the preset format
  (versioning in iteration 18).

#### Iteration 30: STEP export

- First an exact B-rep writer of our own (planes and the conical compound-radius surface, slots as cuts). If the
  results are not convincing, fall back to opencascade.js (LGPL-2.1), loaded only after the user ticks an
  "acknowledge" checkbox before the download. The project's own code can stay MIT-licensed; the OCCT WASM must stay a
  separate, replaceable file shipped with the LGPL text, its copyright notice and a link to its source.
- Open: the scope (slots, binding, fret lines).

#### Iteration 31: binding options

- Scope: introduce a **standard binding** (strips glued to the long edges) next to the existing blind binding. The
  blind binding switch moves out of "Fret slots" into a section of its own, "Binding" (advanced, collapsed by
  default), with the choices "No binding", "Blind binding" and "Standard binding"; the standard binding gets a width
  parameter. Added on 2026-12-15; a first implementation was reverted because these points need more thought.
- Open:
  - **Widths:** do the board widths include the binding (the wood is machined narrower by twice the binding width), or
    is the binding added outside them (the finished board is wider)? This decides the outline, CAM, STL, the measures
    and which edge the string distances refer to.
  - **Thickness:** is the edge thickness `T` measured at the wood edge or at the outer edge of the binding? Is the
    binding scraped flush with the radius?
  - **Slots:** do the fret slots run through the wood up to the binding?
  - **Width fields:** one shared "Width" for blind and standard binding, or one per type?
  - **Views and exports:** is the binding shown in the 3D view and the STL, or only in the top view, the profiles and
    the DXF (e.g. a layer of its own)?
  - **Format version:** replacing `blindBinding` with a binding type raises the format version (§5) of preset files,
    saved designs and share links, with a migration 1 → 2.
  - **Presets:** should the Martin D-28 preset get a standard binding, and would its widths change?
  - **UI:** the section and how the binding is drawn go into mockups first.
- **CAM order with a standard binding** (author's note, 2026-12-15): the order of the CNC operations (§8) has to be
  revisited. Proposed order:
  1. Backside: face milling, index pin holes and the contour, without the binding.
  2. Glue the binding strips on (off the machine).
  3. Backside: face milling again, with the binding glued on.
  4. Flip the board and machine the frontside with the binding on.
  5. Frontside: skip the long-edge contours; cut only the contours at the sound-hole end and the nut end.

#### Not scheduled

- **Wood textures:** realistic wood textures for the 3D model of the board.

## Backlog

- [x] grid-based index pin positioning
- [ ] when hovering over the index pins in the bottom view, there should be a tooltip with explanation and measures (e.g. depth)
- [ ] allow for providing fretboard thickness in the middle of the FB for radiused boards
- [ ] Fix problems with blank sizes and index pins (9mm target)
- [x] Change orientation of fretboard in 3D View: nut in far right corner (same as CAM view)
- [x] Add a "reset view" button in CAM view
- [x] Add a "reset view" button in 3D view
- [x] Fix CAM simulation to only simulation selected operations
- [x] Use black color for Profile headers "Nut", "12th fret", "Board end"
- [x] Scroll only the parameters panel, not the center view
- [x] Thickness at edge should be validated for a 3.5 to 20mm range
- [x] visualize index pins in 3D view
- [ ] add instructions to 3D view
- [x] show distance for blind slots in top view
- [x] make 12th fret number bold in top view
- [x] display of profiles in mobile view
- [ ] introduce a pricing model
- [ ] allow to change between constant edge height and constant crown height
- [ ] improve CAM strategy for final contour: do "both ways" by going from left side to right side
- [ ] add a "left-handed" switch for multi-scale
- [ ] fix

  ```
  [WebServer] [plugin builtin:vite-reporter]
  [WebServer] (!) Some chunks are larger than 1100 kB after minification. Consider:
  [WebServer] - Using dynamic import() to code-split the application
  [WebServer] - Use build.rolldownOptions.output.codeSplitting to improve chunking: https://rolldown.rs/reference/OutputOptions.codeSplitting
  [WebServer] - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.
  ```
