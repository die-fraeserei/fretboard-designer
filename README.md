# Fretboard Designer

A browser app for designing fretboards for guitars, basses and other fretted (or fretless) instruments. It offers a 3D
preview, DXF/STL export and G-code for MASSO CNC controllers.

See [docs/design.md](docs/design.md) for architecture, conventions and the iteration plan.

Build with 💜 by [Die Fräserei](https://die-fraeserei.de).

## Development

```sh
npm install
npx playwright install chromium
npm run dev        # http://localhost:5173/fretboard-designer/
npm test           # unit + component tests
npm run test:e2e   # end-to-end tests (production build)
```

### Pre-commit hooks

The Git hooks use [prek](https://prek.j178.dev) (a drop-in replacement for pre-commit) and are configured in
`.pre-commit-config.yaml`:

```sh
brew install prek   # or: uv tool install prek
prek install        # once per clone
prek run --all-files
```

## References

- https://fretboard-designer.mathesonmd.workers.dev/
- https://lab.stringpluckery.com/fretboard
- https://www.projectguitar.com/fretfind2d/
