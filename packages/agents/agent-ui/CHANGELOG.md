# Changelog

## Unreleased

- Web Home now follows the opencode layout: a project column plus a searchable,
  date-grouped session list, with new-session/Teams/Settings actions. A new
  read-only `/teams` route lists cross-session messages through
  `AgentWebTeamsService`; both routes stay outside the console bundle. The
  sidebar Teams action opens the routed page when the shell provides it
  (direct console hosts keep `/msg list`).
- Browser console uses a real routed shell (`<router-outlet>`): `/` and
  `/home` load a lazy home page, `/settings` and
  `/server/:projectId/session/:sessionId` load the console route chunk. Home,
  settings and session read through shared `AgentWebSessionCatalogService` /
  `AgentWebConsoleHostService` services instead of duplicating RPC/console
  wiring. Initial JS drops to ~378 KiB raw / ~106 KiB gzip; the console graph
  is loaded only on session/settings routes.
- Session tabs are real URLs: `/server/:projectId/session/:sessionId` (the
  project segment is URL-safe base64, matching opencode's server key). The
  shared `@tsdi/components/router` matches/navigates; browser history
  replace/push keeps Back/Forward and refresh on the same tab, and the gateway
  serves the SPA shell for deep links.
- Pending approvals are re-seeded from `approval.list` on SSE connect/reconnect,
  so an approval requested before the bridge attached is not lost. The web
  composer no longer receives printable keys while the approval overlay owns
  focus (`a`/`d` can no longer leak into a draft).
- Fixed AOT precompilation flattening element children inside `<pre>` into a
  text node; the browser code block rendered the Markdown code template source
  instead of highlighted code after the web build.
- Resumed sessions restore the reasoning row from `metadata.reasoningContent`
  (and legacy `reasoning_content`), so the Thought disclosure survives reload
  and restart; a persisted reasoning event is not duplicated.
- Clicking a tool/command event row opens the timeline event inspector with its
  raw payload, and the browser sizes the detail window from the viewport instead
  of the terminal's six-line default. Escape closes it even when the composer is
  not focused.
- Failed tool rows now use the danger rail, ✕ and failure text color; the skin
  matched only `data-template-kind="tool"`, while tool errors publish
  `data-template-kind="error"` with `data-semantic-kind="tool"`.
- Markdown table headers now stay sticky while the transcript scrolls: the
  table no longer creates its own horizontal scrollport, and narrow screens
  wrap cells instead of scrolling sideways.
- Web toasts anchor above the measured composer, so attachment chips no longer
  let the toast overlap the input.
- Browser console chrome now measures the visible composer for
  `--agent-web-footer-height`; the `/` suggestions and select menus are
  full-width overlays above the dock instead of in-flow rows that shrank the
  transcript, and the collapsed-sidebar expand button no longer covers the
  first session tab. Meta chips also stop rendering a leading `·` before input
  badges.
- Added a real `search` vector icon so search fields render a magnifier instead
  of the literal word `search` in DOM hosts.
- `/references` lists configured named local/git directories with alias, path, repository/branch, description and `[unavailable]` state.
- `/tools budget` reports the active tool schema count and estimated prompt tokens (4 chars ≈ 1 token), refreshed with the tool catalog so context cost is measurable before changing defaults.
- Session tabs: `alt+1` … `alt+9` jump to the matching visible tab, and `ctrl+alt+left` / `ctrl+alt+right` walk the bounded tab visit history (back truncates the forward branch, matching browser/editor history). Inactive tabs with newer session activity show a `●` unread marker; selecting the tab clears it and first load seeds seen timestamps so a restart does not paint stale dots.
- Review panel: a windowed file strip shows the selected file plus its neighbours and reviewed markers; `m` marks the selected file reviewed and advances to the next file (no wrap from the last), pressing it again clears the marker; `d` re-fetches the same review with the next diff scope (working tree/staged/unstaged/untracked); `F` expands the review page to the measured terminal viewport and closing resets it.
- Added `/check` (read-only LSP diagnostics) and `/format` (LSP `textDocument/formatting`, write or `--check` preview).
- Added `/highlights` release-notes overlay with `highlightsSeenVersion` and a settings opt-out.
- Added `/agents default [name]` and persisted `defaultArchetype` for new sessions.
- Added `/permissions rules` editing and ordered-rule explanation in `/permissions inspect`.
- The permissions settings panel now adds rules through a two-step action/category menu instead of requiring command syntax.
- The `/sessions` dialog groups rows under Today / Yesterday / Previous 7 days / Older headers (headers are skipped by arrow navigation).
- `/sessions --all` widens the picker from the current project to every workspace and labels each row with its project/workspace; a following token is still a search query (`/sessions --all api`). The default stays scoped to the current project, matching `/sessions` (the web sidebar finder already searches all projects).
- Added `/remotes` for read-only session aggregation across gateways configured in the workspace `settings.json` (`remotes`); tokens are request-only and never rendered.
- Added `/export html` for a standalone, escaped transcript artifact (no scripts); gateways still return JSON and the HTML is rendered client-side from the exported messages.
- Added `Ctrl+X Enter` to queue the composer draft at the front of the running turn's queue without interrupting it.
- Added `/delete [sessionId] [confirm]` with a confirmation dialog; deleting the current session switches to the next one and never runs during an active turn.
- Added `/import <path>` (JSON/JSONL exports) backed by `session.import`; imported messages get fresh ids and land in a new session.
- Added `/msg [--wake] <session> <text>` (agent teams v0): append a cross-session message by default, or start a turn in the target with `--wake` (`session.message.send`). Delivered messages render as `↩ <sender> · ` so they never read as the user's own prompt. Messaging is opt-in via the workspace `crossSessionMessages` setting (`/settings → Agents`, default off).
- `/work` now exposes a single `Remote centers (N)` entry when gateways are configured, opening the read-only `/remotes` picker.
- `/msg list` opens a read-only cross-session message snapshot (`session.message.list`), bounded to owned sessions.
- The web sidebar adds a Teams action that opens `/msg list` in the console (read-only).
- `/msg` rejects sending a cross-session message to the current session.
- `/work remote` merges configured gateways into one read-only `gateway → sessions` tree with session snapshots.
- `/work all` merges local delegation rows with remote gateway rows in one tree (local first).
- `/remotes cancel <name> <session>` cancels a remote running turn after confirmation (`run.cancel`).
- `/remotes allow-spawn <name> [off]` + `/remotes spawn <name> <session> <goal>` add explicit opt-in remote worker creation through `tools.invoke`/`spawn_agent`.
- Fixed cross-test/host model leakage: `AgentModule` now injects a per-application clone of the default options, and console/web bootstrap clone mutable model/ui/policy sub-objects before model switches.
- Fixed compiled templates losing `@event` / `:prop` / `*if` framework attributes once the verified template IR cache was warm: event handlers (for example a message row's click-to-expand) could disappear after another view compiled the same template.
- Fixed `/settings` appearing frozen in the TUI: `AgentUiModule` now exports the settings center, routed-token, and message-template components. Mounting the module through `imports` (the CLI path) previously compiled `agent-console-settings-center-panel` as an empty element, so the overlay captured every key without painting anything.
- `/settings` is a real popup now: the terminal center uses the shared `dialog-panel` shell (frame, ✕, centered above the composer) instead of borderless rows in the transcript, and the browser opens the card popup on `/settings` as well as the sidebar gear. The browser popup mounts inside the themed console root, so the active theme, `is-hidden` dismissal and `Esc`/✕ close all behave like the other dialogs.
- Browser `/web` (`/pair`) appends the one-time pairing links to the end of the transcript instead of opening a dialog; the terminal keeps its full-height QR overlay so the code stays scannable.
- Session tabs and the `/settings` dialog section strip now page left/right with `‹`/`›` when their labels do not fit. The terminal windows the labels around the active tab/section (short last pages still page back to a full page); the web strip scrolls natively with the arrows pinned at both ends.
- Fixed TUI text selection drifting when dragging past the viewport edge: the anchor was re-derived from the fixed press screen row while auto-scroll replaced the source rows, so the start moved and longer passages could not be selected/copied. The press row is now captured once for the drag.
- Added an opt-in deterministic random-order test runner (`AGENT_UI_TEST_RANDOM_SEED=<n>`).
- Added `/permissions session [<level>]` (and a matching settings row) for a per-tab security level override; switching tabs re-applies each tab's override or the workspace default without persisting it.
- Added `AGENT_UI_TEST_MEMORY_BUDGET_MB` so a test shard that exceeds its peak-RSS budget fails the run instead of silently swapping.
- Added `/queue manage` interactive reorder/edit/remove panel and `/queue move <n> <m>`.
- Persisted turn undo/redo boundaries, redo payloads and file snapshots (`AgentTurnHistoryEntity`); `/undo` and `/redo` survive restarts.
- Image attachments: the browser transcript renders user message images as thumbnails and opens a full-size viewer (Escape/backdrop/`✕` close, focus restored); the terminal keeps the `[Image: name]` summary. The shared message item carries the image URLs, so no browser-only projection logic is duplicated.
- `/export html` embeds `data:image/*` attachments as inert `<img>` elements (max height, theme-aware border); remote image URLs stay as `[Image: name]` text so a shared artifact cannot become a tracking pixel.
- Web sidebar session rows get a `⋯` action menu: Rename (inline edit, Enter commits / Escape cancels), Pin/Unpin, Archive and Delete.
- Browser attachments: dropping files on the console or pasting a file/screenshot adds it to the pending attachments
  (10 MB per file) and the next prompt, with no gateway upload. The bytes are read locally into the same shape
  `/attach` builds, using one shared extension→media-type table for both hosts; unsupported/oversize files report a
  notice on the footer instead of being dropped silently. Text drags keep their default behaviour.
  `/pin [sessionId]`, `/unpin [sessionId]` and `/archive [sessionId]` now accept a target id, so a row is managed in place
  without switching tabs; bare commands still act on the current session and Delete keeps the `/delete` confirmation dialog.
- Fixed web console startup in browsers (`/web`): boot only `AgentUiModule` plus gateway-only `AgentRuntime`/`AgentScheduler` stubs instead of `AgentModule` (which needs a TypeORM adapter).
- Split browser embedding into `@tsdi/agent-ui/web-console` while preserving `@tsdi/agent-ui/web` compatibility.
- Keep shell/TUI integration in `@tsdi/agent-ui/console` and remove platform component references from shared UI sources.
- Consume renderer-neutral primitives and utilities from `@tsdi/components/common`.
- Blocking menu filters now use fuzzy ranking (opencode-style): `drk` matches `Dark theme`, label hits outrank description hits, and zero matches render an explicit empty state instead of a blank card.
- TUI attention notifications: approvals, pending questions and turn completion emit OSC 9 desktop notifications (`attention.notifications`, `TSDI_AGENT_TUI_NOTIFICATIONS=1`) and an optional terminal bell (`attentionSound`).

All notable changes to this package will be documented in this file.

Format based on [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Added
- v6 gap analysis (G79–G84) identified 2026-08-17 (auto-approve, half-page scroll, which-key enhancements, PDF attachments, JSON export)
- Performance baseline: 2135 tests, 62K LOC, 3.3MB web bundle

### Changed
- Documentation audit completed: README and CHANGELOG coverage across all packages

## [6.0.31] - 2026-08-17

### Added
- P157: GitHub/GitLab external trigger idempotency (source/externalId dedup)
- P156: Hidden automation session role (sessionRole: automation)
- P155: Connector authorization host hook (/apps OAuth boundary)
- P154: Mobile PWA remote console (manifest, service worker, safe-area)
- P153: Layered persistent project memory (G78, namespace isolation, TTL, conflict strategies)
- P152: ACP client adapter (G77, JSONL transport, session lifecycle, streaming updates)
- P151: mDNS service discovery (G76, DNS-SD broadcast, CLI attach --mdns)
- P150: Cloud task execution (G75, headless queue, submit/list/cancel/apply RPC)
- P149: /apps connectors command (G72, GitHub/GitLab/IM catalog, $app insert)
- P148: Plan mode draft nudge (G69, intent heuristic, /plan prompt)
- P147: /approve retry auto-review rejection (G68, rejected_actions + retry RPC)
- P146: /skills /mcp /plugins browse commands (G67)
- P145: /share session sharing (G66, redacted snapshot, token URL, revoke)
- P144: Display toggle cluster (G73+G74, timestamps/tool output/username/timeline)
- P143: Health status popover (G61, Ctrl+X H, gateway/MCP/LSP health)
- P142: Unified settings dialog (G60, General/Keybinds/Providers tabs)
- P141: tui.json enhanced fields (G65, diffStyle/cursor/scrollAcceleration/attention)
- P140: Thinking/reasoning toggle (G62, /thinking + Ctrl+X T)
- P139: Terminal window title (G51, OSC 0 + document.title + action_required prefix)

## [6.0.30] - 2026-08-14

### Added
- P138: Queued slash commands (G71, Tab-queued /cmds drain after turn)
- P137: Which-key overlay (G59, Ctrl+Alt+K toggle, Esc close)
- P136: Model favorites/recent/variant cycle (G57, Ctrl+F/F2/Ctrl+T)
- P135: Message navigation keys (G63, PageUp/PageDown/Home/End/Shift+G)
- P134: Sub-agent thread keyboard navigation (G58, ↓→←↑)
- P133: Context-scoped keymaps (G56, 5 contexts + conflict detection + v2 schema)
- P132: Draft stash (G64, /stash push/pop/rm, .tsdi-agent/stash.json)
- P131: /raw scrollback mode (G52, raw text rendering, ui.rawMode persist)
- P130: Esc,Esc edit previous message + context branch (G55+G70)
- P129: External editor / Ctrl+G (G53, $VISUAL/$EDITOR/vim/nano/code spawn)
- P128: Run-time steer + Tab queue dual mode (G54, Enter=steer, Tab=queue)

## [6.0.20] - 2026-08-12

### Added
- P127: TUI config layer (G50, tui.json schema, merge priority)
- P126: Command cluster (G49, 9 new commands registered)
- P125: Configurable statusline (G48, /statusline set/unset)
- P124: Session lifecycle commands (G47, /resume /archive /fork /side)
- P123: /theme command (G46, 4 themes + Ctrl+X T + persist)
- P122: /diff working tree view (G45, 4 scopes + untracked)
- P121: Esc interrupt + Enter queue (G44, FIFO + count)
- P120: Global keymap system (G43, Ctrl+X leader + Ctrl+P panels)

## [6.0.10] - 2026-08-08

### Added
- P118: Manual /compact (G41)
- P119: ! shell bang prefix (G42)
- P107: Thread sections + paginated history (G24)
- P106: Agent Plugins portable + marketplace (G27)
- P105: Windows native sandbox (G23)
- P103: Reasoning effort passthrough (G32)
- P102: Project trust gate (G31)
- P101: Indexed web search (G30)
- P98: Token budget (G25)
- P95: MCP 2026-07-28 protocol (G28)

## [6.0.0] - 2026-07-20

### Added
- P0–P66: Initial feature set
  - Turn loop (run/streaming), multi-model (Echo/Anthropic/OpenAI/Routed)
  - Context engineering (prompt cache, compaction replay, AGENTS.md chain)
  - Compensation/rollback (LIFO + file snapshots + Git step snapshots)
  - 40+ tool groups (files/git/terminal/browser/lsp/memory/skills/mcp)
  - Audit/stats/compaction-history/turn-diagnostics/delegation
  - Hooks (before/afterTurn, before/afterTool, pre/post-compaction)
  - Gateway (JSON-RPC/HTTP/SSE/NDJSON/WS + OpenAPI 3.1)
  - Console TUI (~20 panels, ~70 commands, vim mode, Ctrl+X leader)

### Changed
- P67: LSP diagnostic feedback loop (edit -> didChange -> diagnostics)
- P68: Compaction replay + media placeholders
- P69: Prompt cache request-side + system prompt segmentation
- P70: Declarative agent archetypes (plan/build/review + tool gating)
- P71: Git step snapshots + revert/unrevert
- P72: AGENTS.md instruction chain upgrade
- P73: Semantic memory retrieval
- P74: Auto title/summary
- P75: Gateway OpenAPI spec
- P76: Model request retry/backoff classification
