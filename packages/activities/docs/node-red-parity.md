# Node-RED parity

This document records how the visual workflow engine maps onto Node-RED's node
set and configuration model, what is intentionally different, and what is a
deliberate non-goal. It is the reference for future parity work; the code lives
in `src/visual/node-registry.ts` (definitions), `src/visual/workflow-runtime.ts`
(execution) and `src/visual/components/` (editor).

## Runtime model

| Topic | Node-RED | This engine |
| --- | --- | --- |
| Execution | Message-level: a node runs once per message and may `send` many messages on many ports | DAG run: a node runs once per execution and returns one result |
| Sequences | `msg.parts` streams a message per item | `split` returns the array; `map`/`filter`/`sort`/`join`/`batch` process it |
| Replay | Not built in | Immutable execution plan + snapshots (`WorkflowExecutionSnapshot`) with deterministic replay/resume |
| Status | `node.status({fill, shape, text})` pushed live | `ActivityResult.status = { text, level, key?, params?, shape?, fill? }`, snapshotted with the run and painted as a dot/ring |
| Live flow | Animated wires and debug sidebar messages | Canvas wires animate traversed/active messages with compact payload badges; the bottom **Data flow** tab lists each wire's source → target, payload/topic, count and status; server runs stream live snapshots over SSE `/api/executions/stream` |
| Context | `node`/`flow`/`global` stores (pluggable) | `flow`/`global`/`env` plus **node-local** `node` state (`node.get/set/has`, typed source `node`, expression scope `node`); persists per workflow + node in the service, cleared by `clearNodeRuntimeState` |
| Credentials | Separate `flows_cred.json`; `node.credentials` | `{{credential:name}}` references resolved by the host; writes migrate inline values into the store |
| Node definition | Definition + runtime + editor hooks in one file | Central registry (fields/ports/palette) + per-type runtime handlers (`registerWorkflowNodeHandler`) + plugin `execute` |

Consequences that are deliberate:

- A node cannot emit N messages to the same branch in one run; `function` with
  more than one output can route one message per port, and arrays plus the
  array nodes (or `loop`/`subprocess`) cover repeated sub-workflows.
- Payload mutation flows through the `ActivityContext` (`msg`, `flow`,
  `global`, `env`, `payload`), not through a chain of cloned messages.

## Node matrix

Legend: `+` is a superset of the Node-RED option set, `=` is equivalent,
`~` is a different shape with the same intent, `-` is not supported.

### Common

| Node-RED | Type here | Notes |
| --- | --- | --- |
| inject | `inject` | `~` payload types JSON/string/number/boolean/timestamp/env/**expression**, arbitrary properties that target the message, flow or global scope (each value can be a typed value or expression), topic, manual/interval/cron/event trigger, start delay and repeat count |
| debug | `debug` | `+` value path, complete message, level, console mirror, **Show in node status** (`tostatus`) |
| complete | `complete` | `~` multi-select `scope` picker of node ids/types instead of Node-RED's node list |
| catch | `catch` | `~` same multi-select scope picker; `msg.error` carries message + `{id,name,type}` source, plus `context.errorSource`/`failedNodeId` |
| status | `status` | `~` reacts to workflow status events; `msg.status` carries workflow state + source node identity, and status lines are also painted on nodes |
| link in/out/call/return | `link` | `=` mode + comma-separated names + call timeout |
| comment | `comment` | `=` |
| junction | `junction` | `=` |

### Function

| Node-RED | Type here | Notes |
| --- | --- | --- |
| function | `function` | `~` sandboxed JS with `msg`/`flow`/`global`/`env`/`context` plus Node-RED-style `node.status()`, `node.info/warn/debug/error()`, `node.id`/`node.name`, `node.send(msg)` (last send forwarded), `flow.get/set` / `global.get/set`, `env.get/has` and `node.get/set/has` (node-local state that persists per workflow + node and is cleared by `clearNodeRuntimeState`). Set **Outputs** > 1 and return an array of messages to route one message per output port; each wire gets its own branch-local message while `flow`/`global` stay shared |
| switch | `switch`, `router` | `+` one output per rule (**dynamic ports**, no eight-output limit), all rule operators, check-all fan-out, `else`, output labels summarize the rule; compare values may be typed values or JSONata |
| change | `change` | `+` set/delete/append/move/search-and-replace; values from literal, `msg`/`flow`/`global`/`env` or a **JSONata expression** |
| range | `scale` | `~` maps a value between ranges with **clamp / scale / wrap / drop** (legacy `clamp: false` still scales; drop stops the branch). The `range` type here is a sequence generator |
| template | `template` | `+` mustache sections or plain text; output text/JSON/YAML |
| delay | `delay` | `+` fixed/random/rate modes, `msg.delay` override, rate queue/drop |
| trigger | `trigger` | `~` first + optional second message, per-emit delay, new-message mode |
| exec | `command` | `~` host command/action name through the command allowlist policy |
| rbe | `rbe` | `~` value/change/deadband and ignore-first over **array items** |

### Network

| Node-RED | Type here | Notes |
| --- | --- | --- |
| http in / response | `http-in`, `http-response` | `=` method/path matching, request metadata, response status/headers/body; CORS, uploads, query/policy on the inbound endpoint |
| http request | `http-request` | `+` shared `http` endpoint (base URL, headers, query, redirect/error policy, basic/bearer/API-key auth), retry, timeout, response type, **`paytoqs`**, ignore errors; URL/body accept `{{expr: ...}}` |
| mqtt in/out | `mqtt-in`, `mqtt-out` | `+` shared `mqtt` broker config node, QoS 0-2, retain, keepalive, clean session, will + birth, client id, TLS profile |
| tcp in/out | `tcp-in`, `tcp-out` | `+` shared `tcp` endpoint (host/port/TLS), **line framing** (separator with `\n`/`\r\n`/`\t`, trailing fragment flushed on close, one reply per framed message without closing the socket), topic |
| udp in/out | `udp-in`, `udp-out` | `+` shared `udp` endpoint incl. broadcast, reply, topic |
| websocket in/out | `websocket-in`, `websocket-out` | `+` shared listener/client config nodes, path, subprotocol, headers, broadcast to connected clients |
| tls | `tls` | `=` reusable CA/cert/key/servername/verify profile; secrets can be credentials |
| http proxy | `-` | Not supported; hosts that need it configure the runtime fetch/agent |
| watch | `watch` | `+` recursive, debounce, event filter |
| file in/out | `file-in`, `file-out` | `+` encoding, JSON parse, delete-after-read, append, mkdir, newline |

### Sequence / parser / storage

| Node-RED | Type here | Notes |
| --- | --- | --- |
| split | `split` | `~` array or delimiter text → `items` array |
| join | `join` | `~` joins **parallel branch results**: array, **joined text** (`joiner`), merged object, keyed object, first N, timeout |
| sort | `sort` | `+` single path or **multi-key** (`keys: [{ path, order, numeric }]`), numeric/lexical |
| batch | `batch` | `+` size + **overlap** chunking |
| csv | `csv` | `+` parse/stringify, separator presets (comma/tab/space/semicolon/custom, legacy delimiter), header row (both directions), column projection, numeric parsing, optional omission of empty cells |
| json | `json` | `+` parse/stringify/pretty with a configurable field |
| xml | `xml` | `+` attributes/text toggles, pretty print, optional XML declaration when stringifying |
| html | `html` | `~` text/links/attribute extraction (no scraping selectors) |
| yaml | `yaml` | `+` parse/stringify |
| subflow | `subprocess`, `loop` | `~` stored workflow picker (library-backed) with `Workflow source` = stored/context/inline, `inputs`/`outputs` path mapping, optional instance `env` overrides in the inspector, child tabs with a breadcrumb back to the parent (see the README's *Sub-workflow ports* section); the picker and node menu can create and bind a child document, and the picker opens the referenced workflow; ids missing from the loaded library are reported inline, a workflow cannot reference itself (excluded from the picker and rejected by validation), and direct execution also stops indirect cycles/depth via the runtime definition chain; documents saved before the mode picker keep auto-detecting the value shape; there is no subflow canvas with generated in/out nodes |
| tail | `tail` | `+` line splitting, initial file content, workspace-root sandbox |

### Nodes without a Node-RED counterpart

`parallel`, `join` (branch barrier), `loop`, `trycatch` (error-port guard),
`sequence`, `assign`, `transform`, `statistics`, `merge`, `event-emit`,
`event-wait`, `range` (sequence generator), `custom` (plugin-provided).

## Configuration features

| Feature | Where |
| --- | --- |
| Field schema (label/hint/unit/group/visibility/validation rules) | `WorkflowConfigField` in `types.ts`, rendered by `@tsdi/components/ui/dynamic-form` on DOM and TUI |
| Typed values | `literal`/`number`/`boolean`/`JSON`/`regex`/`expression`/`msg`/`flow`/`global`/`env`/`node`; stored as `{ type, value }` objects (legacy prefixes still resolve) |
| Expressions | JSONata via the optional `jsonata` package, loaded on demand; typed values, Change rules, inject payload and `{{expr: ...}}` markers in URL/body/assign/log/event/http-response; the editor completes static scope names/JSONata functions plus paths observed in the last run (`payload.*`, `variables.*`, ...) |
| Cross-field validation | `WorkflowConfigField.validate(value, { values, field })` |
| Inline validation | Inspector issues for the selected node (required, references, stored workflow ids once the library is loaded, typed literals, expressions, credential names) come from the same `validateWorkflowConfigs` pass used on run/publish, with `nodeId` scoping so unrelated nodes never add noise |
| Structural validation | `WorkflowNodeDefinition.validateConfig(config)` (for example switch rules/else placement) |
| Dynamic outputs | `WorkflowNodeDefinition.outputsFor(config)` (switch/router one port per rule) |
| Environment variables | Flow env in **Settings**, group env in the group dialog and node env overrides on `loop`/`subprocess` (`config.env`), with name/duplicate validation; `${NAME}` interpolation resolves against the merged scope and precedence is host/options → context → `global-config` (`scope: "env"`) → flow → group → node; subflow instance overrides replace/append child definition env |
| Shared endpoints | Config nodes (`mqtt`, `tls`, `http`, `tcp`, `udp`, `websocket`, ...) with reference pickers and missing-reference validation |
| Credentials | `secret` fields, `{{credential:name}}`, publish-time validation against the host store, write-time migration of inline values |
| Node status | `ActivityResult.status` painted on the canvas + inspector, translated by `key`/`params`; `node.status({fill, shape, text})` maps Node-RED fills to semantic levels and renders dot/ring indicators |
| Node activation | `disabled` nodes keep their wiring but are skipped |
| Node execution | Built-in families live in per-type handlers (`control-handlers`, `handlers/data|flow|action|parsers|network|subflow`); the runtime switch only handles `custom` and unknown plugin types |
| Performance harness | `bench/index.ts` measures registry lookups, palette, canvas rebuild/incremental, inspector, config validation, typed values and execution; `npm run bench` reports, `npm run bench:check` enforces generous calibration-scaled budgets |

## Deliberate non-goals

- **`msg.parts` streaming.** Multi-message per-node execution conflicts with the
  deterministic per-node result and snapshot/resume model. Arrays plus the
  sequence nodes are the supported equivalent.
- **Node-RED `send`/`receive` runtime API for code nodes.** Plugins extend the
  engine through `WorkflowPlugin.execute`/`onStart`-style hooks and the core
  interceptor chain instead.
- **Editor subflow canvas.** `subprocess`/`loop` cover reuse without a second
  document canvas.
- **HTTP proxy support.** Deployments that need a proxy configure the host
  `fetch` implementation.

## Known gaps worth revisiting

- CSV `multi` (one message per row) is the streaming non-goal in another shape.
- Binary payloads are base64 strings (`file-in`/`file-out` honour `encoding`);
  there is intentionally no `Buffer` type in the renderer-neutral runtime.
- Expression completion includes paths from the last run's node results, and
  the editor can evaluate a draft against that data. Flow/env stay empty in the preview (service state is not in the snapshot);
  the service global context is included, and there is no live message to
  inspect before a run.
- Data flow badges/list describe the last message carried per wire in the run
  snapshot (source result payload); continuous multi-message streaming
  (`msg.parts`) remains a non-goal as described above.
