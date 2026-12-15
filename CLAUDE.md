# Instructions for Claude: Fretboard Designer

A browser app that designs guitar and bass fretboards and produces DXF, STL and MASSO G-code for a two-sided CNC
workflow. Stack: React 19, Vite, TypeScript (strict), zustand, zod 4, i18next (German default, English), Vitest + RTL,
Playwright. Deployed to GitHub Pages under `/fretboard-designer/`.

## Git: the user commits, never Claude

- **Never run `git commit` or `git push`. Never stage files.** Ask before any action that changes the git state.
- At the end of each piece of work, hand off:
  1. run all checks (see "Checks");
  2. summarise what changed, with screenshot paths for UI work;
  3. suggest a commit message in [Conventional Commits](https://www.conventionalcommits.org/) format (see
     `docs/design.md` §11 "Commit conventions"; docs-only commits get `[skip ci]`);
  4. stop and wait.
- The user tests locally, commits and pushes. Once they confirm, check the latest CI runs (`gh run list`,
  `gh run view --log-failed`) and fix failures in the working tree. They commit and push again.
- Leave edits the user made themselves (e.g. new to-dos in `docs/design.md`) untouched.

## `docs/design.md`: the living design document

It is the single source of truth for decisions and their rationale. Read the relevant sections before changing an
area, and update it in the same change as the code.

- **§1–§11** describe the current state: architecture, UI layout (§3.2), conventions (§4), parameters and presets
  (§5), geometry (§6), exports (§7), CAM (§8), i18n (§9), testing (§10), build and CI (§11). Keep them current, and
  name the iteration that introduced or changed a behaviour ("(iteration 18)").
- **§12 Iterations:** the table lists every iteration with its status (`done`, `next`, `open`). Exactly one is `next`.
- **§12.1 Backlog:** one entry per iteration with its scope, the decisions so far and the open questions. When an
  iteration is finished, rewrite its entry as "Done; see §…", listing the decisions with their date, and mark the
  next one as `next` in the table.
- **`## Backlog` at the very end** is the user's raw to-do list. When asked to work on it, read the to-dos, propose how
  to group them into iterations, ask the user (placement, splits, open points), then move them into the table and
  §12.1 and leave the list with only a note where new to-dos go.
- Prose is wrapped by hand at 120 characters (Prettier keeps prose as it is); tables are formatted by Prettier. Run
  `npx prettier --write docs/design.md` after editing. Be careful with scripted find-and-replace: numbers like
  `| 22  |` also occur in other tables (the tools table).

## How an iteration runs

1. Start from the `next` entry in §12.1. Settle its open questions with the user first (AskUserQuestion, with a
   recommended option first). Questions whose answer is visual go into mockups instead.
2. **UI changes: mockups first.** Build a static, clickable HTML page in the session scratchpad that reuses the app's
   CSS (`src/index.css`) and real labels, show 2–3 variants per question, screenshot it with Playwright, and let the
   user choose and refine. Implement only after the user has chosen.
3. Implement, with unit/component tests and Playwright specs for the new behaviour.
4. Update `docs/design.md` (sections and §12), run all checks, take screenshots of the real app, hand off (see Git).

## Design style (the user's taste)

- Elegant and practical, "the way Apple would design it": quiet and uncluttered.
- Measures and annotations: one calm grey, small type, hairlines instead of arrows, no colour coding, the unit shown
  once per drawing, numbers only in the labels. Emphasise details on hover rather than showing everything loudly.
- Labels on the dark wood get a light background (70 % white) and white hairline arrows when they show a dimension.
- Toggling something on or off must not move the rest of the layout: reserve the space.
- Typography: modest section titles (medium weight, not bold), small soft-grey field labels, generous spacing between
  fields.
- New UI follows the existing patterns: collapsible section cards, framed fields, switches on the right.

## Domain conventions

- All internal values are millimetres; conversion only at the UI boundary and in exports.
- Axes: **X = width** (0 on the centreline, + toward the treble side), **Y = length** (0 at the nut, i.e. the scale
  origin, + toward the body), **Z = thickness** (0 at the glue face).
- The thickness parameter is the **edge** thickness; the crown is thicker by the sagitta of the radius.
- In the user's wording, "saddle" can mean the nut (German "Sattel").
- Every user-visible text exists in German and English (`src/i18n/locales/{de,en}.json`). German is the default; the
  tests use English.
- Configuration lives in JSON files under `src/config/`, validated with zod at startup. Values the user only sets in
  config files are documented in `docs/design.md`.

## Checks

Run all of these before every hand-off:

```sh
npm run format:check && npm run lint && npm run typecheck
npx vitest run --silent=false   # also look for warnings (act(), React) in stderr: they are hidden without the flag
npm run build
npx playwright test             # builds and serves on port 4173
```

- The user usually has a dev server running on port 5173 (`npm run dev`). Do not start a second one; use that server
  for screenshots, or the production preview of the Playwright config.
- If Playwright reports a missing browser after an update, run `npx playwright install chromium`.
- Scripts outside the repo cannot import `playwright` by name: import it from
  `node_modules/playwright/index.mjs` by absolute path.

## Dependencies

- Dependabot ignores major TypeScript updates for now (`.github/dependabot.yml`): the TypeScript 7 toolchain is not
  supported by typescript-eslint yet.
