# Common component quality gates

Run gates from the package directory (`packages/components/common`). The root
has no test runner; every package owns its `unit.ts`.

## Component behaviour

```bash
npm run test
```

Covers renderer-neutral components, state fixtures, catalog pages, playground,
examples generation and documentation links. The current baseline is in the
`components/common` README; failures print the suite and assertion.

## Browser visual regression

```bash
npm run test:visual
```

- Renders `docs/catalog-states.html` in Chromium at 1200×900.
- Compares every baseline in `scripts/visual-baseline/` with 0.1% pixel
  tolerance for antialiasing.
- `VISUAL_UPDATE=1 npm run test:visual` refreshes baselines intentionally.
- Hover/active captures are generated only for the `selected` state so
  loading/empty runs cannot overwrite them.
- Chromium may need `LD_LIBRARY_PATH=/tmp/playwright-libs/usr/lib/x86_64-linux-gnu`
  in this workspace; the gate skips only when `VISUAL_REQUIRED=1` is unset.

## Terminal golden

```bash
npm run test:pty
```

Drives a real PTY through the TUI surface and asserts the golden transcript.
DOM and TUI share templates; PTY is the authority for row/column layout.

## Performance and size ratchets

```bash
npm run bench
npm run bench:check
node ../../../scripts/check-source-size.mjs
```

Bench covers proxy/get, computed, v-for, ViewChild/ViewChildren and common
hot paths. Source-size keeps `components/common/**` within 700 lines and
`packages/agents/**` within 600; baselined files may only shrink.

## Documentation generators

```bash
npm run catalog
npm run catalog:states
npm run playground
npm run examples
```

Generated outputs are committed:

- `docs/catalog.html` / `docs/catalog.md`
- `docs/catalog-states.html` + `scripts/catalog-states-baseline.json`
- `docs/playground.html`
- `docs/examples.html`

Changing a fixture requires regenerating the matching page and, when pixels
change, refreshing visual baselines in the same commit.

## Accessibility

- Shared semantic templates keep roles/ARIA in DOM and TUI.
- `docs/examples.html` exposes keyboard and ARIA/surface notes per component.
- Axe checks live in the component tests (`a11y` suites); run the full package
  test before merging UI changes.
