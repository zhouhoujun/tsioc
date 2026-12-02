# Web console design system (2026-12)

The browser console keeps the shared transcript model and terminal geometry but
renders with a web reading face, turn rhythm and a docked composer. TUI output
is unchanged: every new attribute is presentational metadata that
`components/console` ignores.

## Tokens

`web/console.css` owns the browser skin. The `:root` block defines spacing,
radius, shadow, motion and reading width tokens; `--agent-web-*` paint tokens
are still mirrored per theme from `html[data-agent-theme]` by
`web-console/theme-sync.ts` (root `data-theme`, document theme, mobile
`theme-color`, `color-scheme`).

| Token | Use |
| --- | --- |
| `--agent-web-read` | prose/prompt measure (~74ch) |
| `--agent-web-turn-gap` | vertical gap between conversation turns |
| `--agent-web-radius-{sm,md,lg}` | activity rows, cards, dock |
| `--agent-web-shadow-{dock,pop}` | composer dock, menus/dialogs |
| `--agent-web-ease` | hover/focus transitions |

`prefers-reduced-motion` disables animations and transitions globally.

## Turn semantics

`renderAgentConsoleMessageItems` assigns:

- `turnIndex` — 1-based turn, incremented by each user prompt;
- `turnStart` — true on that prompt;
- `turnDurationMs` — total turn duration on the final answer.

The shared message templates expose them as `data-turn-index`,
`data-turn-start` and `data-turn-duration`. The web skin draws the separator and
the entrance animation from those attributes; the TUI template output is
byte-compatible because the attributes are inert there.

## Activity rows and composer

- `tool` / `command` / `thought` blocks are flat activity rows with a left
  status rail; mono is reserved for the body text.
- The composer is a docked raised surface with a focus ring; the meta rail is
  emitted as `.input-meta-item` spans (separator spans stay plain text in the
  TUI) and becomes chips in the browser.
- Code blocks keep the shared syntax tokens with a sticky table header and an
  uppercase language bar; dialogs share the popover shadow/radius.

## Verification

- `packages/agents/agent-ui`: full suite.
- `packages/components/console`, `packages/components/html`: full suites.
- `npm run build:web` (size baseline refreshed for the added semantics).
- `node scripts/check-source-size.mjs`, `git diff --check`.
