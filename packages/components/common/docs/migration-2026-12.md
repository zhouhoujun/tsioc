# Migration notes: component professionalization (2026-12)

This page collects the additive changes made while aligning the common widgets
with MUI / Ant Design / Radix-level contracts. Existing hosts keep working; the
notes below show the new switches and where old assumptions changed.

## Styles and tokens

- Every component skin lives in a `*.styles.ts` file and is registered in
  `src/style-manifest.ts`. Static pages, screenshots and offline docs use
  `COMMON_WIDGET_CSS`; do not hand-assemble `*_CSS` lists.
- New control tokens are available at the document root:
  `--ui-control-height`, `--ui-control-pad-x/y`, `--ui-control-radius`,
  `--ui-control-affix-size`, `--ui-touch-target`, `--ui-bp-sm/md/lg`.
- Clear/remove affixes consume `--ui-control-affix-size`; coarse pointers use
  `--ui-touch-target` (24px) automatically.
- Critical spacing/borders use logical properties (`margin-inline-start`,
  `border-inline-end`). Prefer logical properties in new skins.
- Motion still comes from `--ui-motion-*` / `--ui-ease`; reduced-motion is part
  of `UI_MOTION_CSS`. Do not add per-component timers for animation.

## Selection family

- `Select`, `SelectTrigger`, `Autocomplete`, `TreeSelect` and `Cascader` share
  `SelectionCore`, chips, overflow and keyboard handling.
- Multi-select chips support `maxTagCount`, `+N` overflow, remove labels and
  readonly/disabled states. `readonly` keeps values visible but closes panels
  and removes the remove affordances.
- `invalid` (or `ariaInvalid` on Autocomplete) adds the danger border and
  `aria-invalid`; it does not replace host validation messages.
- Async sources keep the last query for retry; loading/error/empty are separate
  states instead of being folded into the option list.

## Form fields

- `TextField` and `ui-field-group` expose the full anatomy: label, prefix,
  control, suffix, clear/reveal, count, pending, hint and error.
- `readonly` is visual + behavioral (`aria-readonly`, no clear); `disabled`
  hides clear and disables the native control.
- `FieldComponent` wires `for`/`aria-describedby`/`aria-invalid`/`aria-required`
  when content is projected; hosts do not need manual ids for the common case.

## Feedback and overlays

- Toast stack now has a shared skin (`toast-stack.styles.ts`). Hidden stacks use
  `[hidden] { display: none; }`; do not rely on the browser default once a
  `display` rule targets the stack.
- Toast cards use `--ui-card-bg`/`--ui-border`/`--ui-radius`/`--ui-elevation-2`
  and keep the tone edge on the inline-start side for RTL.
- Dialog/Drawer/Popover/Tooltip keep their existing overlay policy; backdrop and
  reduced-motion rules are shared through `overlay-backdrop.ts`.

## Documentation commands

```text
npm run catalog          # docs/catalog.html + catalog.md
npm run catalog:states   # docs/catalog-states.html + structural baseline
npm run playground       # docs/playground.html (DOM + TUI, deep links)
npm run examples         # docs/examples.html (state tabs, keyboard/a11y)
npm run test:visual      # Playwright DOM baselines
npm run test:pty         # terminal golden
```

## Compatibility checklist

- Do not delete or downgrade an existing prop when adding a visual state.
- Keep DOM and TUI semantics identical; platform differences belong in skins.
- Add a state fixture + visual/PTY coverage before changing a state contract.
- Run `components/common`, `components/console`, `components/html`, visual,
  PTY, bench and `check-source-size.mjs` for shared changes.
