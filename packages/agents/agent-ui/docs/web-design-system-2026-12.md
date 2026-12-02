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
| `--agent-web-focus` | keyboard focus rings (per-theme override, defaults to accent) |
| `--agent-web-danger` | error text, destructive actions and error cards |

`prefers-reduced-motion` disables animations and transitions globally. The
theme test resolves every theme block and checks danger/muted/focus contrast
against the panel and hover backgrounds (4.5:1 text, 3:1 focus).

## Session routes

The browser shell is a real router app: `AgentWebShellComponent` renders
`<router-outlet>`, and every page is a lazy `loadComponent` route:

| Route | Page |
| --- | --- |
| `/`, `/home` | lightweight home catalog (no console graph) |
| `/settings` | console page that opens the settings surface |
| `/teams` | read-only cross-session message list (shared teams service) |
| `/server/:projectId/session/:sessionId` | console session page |

`projectId` is a URL-safe base64 segment (no padding), mirroring opencode's
`/server/:serverKey/session/:id`. Shared services own the data and wiring:
`AgentWebSessionCatalogService` lists/creates sessions and builds routes;
`AgentWebConsoleHostService` mounts/disposes the console once per routed page.
Inactive console tabs still keep their own transcript, scroll and draft
snapshots inside the mounted console.

The gateway answers `/home`, `/settings` and session deep links with
`index.html`, so refresh/share works without server-side routes.
`web/index.html` uses `<base href="/">` so shell assets stay absolute below a
deep path.

## Turn semantics
`renderAgentConsoleMessageItems` assigns:

- `turnIndex` — 1-based turn, incremented by each user prompt;
- `turnStart` — true on that prompt;
- `turnDurationMs` — total turn duration on the final answer.

Reasoning is persisted on the assistant message (`metadata.reasoningContent`).
The loader rebuilds the collapsed `Thought` event from that field on resume, so
a reloaded session keeps its reasoning disclosure without duplicating a
persisted reasoning event.

The shared message templates expose them as `data-turn-index`,
`data-turn-start` and `data-turn-duration`. The web skin draws the separator and
the entrance animation from those attributes; the TUI template output is
byte-compatible because the attributes are inert there.

## Activity rows and composer

- `tool` / `command` / `thought` blocks are flat activity rows with a left
  status rail; mono is reserved for the body text.
- The composer is a docked raised surface with a focus ring; the meta rail is
  emitted as `.input-meta-item` spans (separator spans stay plain text in the
  TUI) and becomes chips in the browser. Chips carry only their value, so a
  badge chip never starts with a stray separator.
- The browser measures the visible composer panel into
  `--agent-web-footer-height`; composer menus and dialogs anchor to that
  variable. Suggestions/select menus stay overlays above the dock and use the
  composer width, so a long menu never shrinks the transcript.
- Pending attachments render as removable chips inside the dock. The browser
  sets `state.attachAction` to a native file picker that feeds the same intake
  as drops and pastes; `components/console` hides `.input-attachments` for the
  TUI, which keeps its compact attachment count in the meta rail.
- Tool/command event rows are click targets: the browser opens the timeline
  event inspector with the raw tool payload (`session.tool_payload`), metadata
  and key bindings. The detail window is sized from the viewport instead of the
  terminal's six-line default, and Escape closes it without requiring composer
  focus.
- While a turn is running, the browser exposes an explicit `Stop` control wired
  to `state.interruptAction` / `sessionService.cancelTurn`. It does not change
  Enter queueing or the opt-in steer mode. Removing a chip or stopping restores
  composer focus so typing can continue.
- Code blocks keep the shared syntax tokens with a sticky table header and an
  uppercase language bar; dialogs share the popover shadow/radius.
- Code copy reports success only after the clipboard write resolves, and the
  `Wrap`/`Unwrap` toggle exposes `aria-pressed`. Wrapping overrides the
  per-token `white-space: pre` rule so long identifiers break instead of being
  clipped. Async clipboard feedback never revives a destroyed message.

## Verification

- `packages/agents/agent-ui`: full suite.
- `packages/components/console`, `packages/components/html`: full suites.
- `npm run build:web` (size baseline refreshed for the added semantics).
- `node scripts/check-source-size.mjs`, `git diff --check`.
