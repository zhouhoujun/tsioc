# packaged @tsdi/agent-cli

This directory is published to `npm`. The source lives in the
[main repo](https://github.com/zhouhoujun/tsioc).

`@tsdi/agent-cli` provides the command-line entrypoint for `@tsdi/agent`. It exposes one-shot commands, the stdio RPC bridge used by Agent UI, and a thin `chat` launcher that boots Agent UI TUI without owning TUI state in CLI.

## Recommended usage: fast model + strong model

The main goal of `@tsdi/agent-cli` is to establish a practical day-to-day model split:

- `fast`: for normal chat, tool calls, lightweight code edits, and quick feedback
- `strong`: for complex reasoning, long-context analysis, difficult debugging, and high-stakes generation

Recommended default pairing:

- `fast` -> `deepseek-v4-flash`
- `strong` -> `deepseek-v4-pro`

Benefits:

- normal requests stay fast by default
- complex tasks can route to the stronger model through agent configuration
- the setup stays easy to migrate later to OpenAI or custom compatible providers

## Install

```shell
npm install @tsdi/agent-cli
```

## Start

```shell
tsdi-agent
```

Running `tsdi-agent` with no arguments defaults to:

```shell
tsdi-agent chat
```

### Faster startup (pre-bundled CLI)

A warm start still loads ~2,100 modules (`typeorm`, `rxjs`, `highlight.js`, and
the workspace sources), which dominates startup. Build the bundle once and the
CLI loads a single pre-compiled file instead:

```shell
npm run bundle     # run in the @tsdi/agent-cli package directory
```

Measured on the same machine: first TUI paint ~2.0s → ~0.8s, `--version`
3.2–5.7s → 1.7–2.2s. The bundle is used only while every source file it was
built from is unchanged; editing a source makes the CLI fall back to the
TypeScript sources automatically, so stale code never runs.

- `TSDI_AGENT_BUNDLE=0` — always run from sources
- `TSDI_AGENT_BUNDLE=1` — require the bundle (fails with a hint when stale)
- `TSDI_AGENT_BUNDLE_LOG=1` — print which path was chosen

## Remote approvals (third-party)

Approvals live in the process that runs the turn. To approve from another
system (CI, an ops bot, a separate terminal), run the agent behind a gateway
and use one of:

```shell
# list / approve / reject over the gateway REST API
tsdi-agent approval list --gateway-url http://127.0.0.1:3100 --token "$TOKEN"
tsdi-agent approval approve <requestId> --gateway-url http://127.0.0.1:3100 --token "$TOKEN"
tsdi-agent approval reject <requestId> --gateway-url http://127.0.0.1:3100 --token "$TOKEN"
```

- **Approver tokens** (`GatewayConfig.approvers`, or
  `TSDI_AGENT_APPROVER_TOKENS="ci=token1,ops=token2"`) can list and resolve
  approvals for any session without owning it. They cannot read transcripts or
  run turns.
- **TUI-hosted sessions**: `tsdi-agent chat --gateway-port 3200 --gateway-token <token>`
  serves `GET /api/approvals` and `POST /api/approvals/:id/approve|reject` on
  loopback. That operator token acts as an approver, so the same CLI can resolve
  the TUI's pending requests from another process.
- Requests time out after 15s (`--timeout <ms>` or
  `TSDI_AGENT_APPROVAL_TIMEOUT_MS`); a silent endpoint or a closed port reports
  the URL and how to fix it instead of hanging.

- **Webhook push** (`TSDI_AGENT_APPROVAL_WEBHOOK` +
  `TSDI_AGENT_APPROVAL_WEBHOOK_SECRET`) POSTs each pending request as JSON with
  `X-Tsdi-Timestamp` and `X-Tsdi-Signature: sha256=HMAC(secret, "<ts>.<body>")`.
  Delivery failures never block the tool call.

## Web console (`serve`, `attach`, `/pair`)

`tsdi-agent serve` starts the gateway and the browser console without a TUI:

```shell
tsdi-agent serve --workspace /path/to/repo --host 127.0.0.1 --port 3100
```

- The static page is unauthenticated; `/rpc` and the pairing endpoints require
  the bearer token (`--token <token>`; a non-loopback bind without one generates
  a random token and prints it).
- The banner prints a one-time pairing link (5 minutes, single use). Open
  `http://<host>:<port>/?pair=<code>` on the device you want to pair. With
  `--host 0.0.0.0` the LAN link is listed too, and the terminal QR encodes the
  LAN link (not loopback) so a phone does not open its own address.
- In the browser, the header switches and creates sessions (title + relative
  age, newest first) and refreshes when the tab regains focus, so sessions
  created or renamed in a terminal appear without a reload.
- `/pair` (`/web`) prints a fresh one-time link and QR in the TUI; the local web
  console listens on `http://127.0.0.1:3100` by default so bookmarks and the
  browser's stored token survive restarts (`--web-port <port>` overrides it,
  `0` uses an ephemeral port). In the browser `/pair` creates a new link for
  another device.
- `tsdi-agent attach <url> --token <token>` joins the same gateway from a
  terminal, needs no local TUI, and uses an isolated local database so it never
  shares the `serve` process's database.
- `/permissions level`, `/personality` and `/memories on|off` persist to the
  workspace `settings.json`. Attach and the browser write through the gateway,
  so the setting survives restarts and is shared by the web console; yolo stays
  a per-client approval behavior.
- `--mdns` advertises the gateway; `tsdi-agent attach --mdns` discovers it.
- The web console is a PWA: the shell (including `header.js`) is precached,
  assets are network-first with an offline fallback, and a new build refreshes
  the cached shell. `/diff` and `/review` ignore the agent's `.tsdi-agent/`
  state.
- `--static <dir>` serves a custom web directory instead of the bundled UI.

## Model setup

The CLI reads the default workspace config before executing commands:

- If a provider / model is already configured, commands use it directly.
- If a matching provider API key environment variable is available, it is resolved automatically.
- TUI interaction is owned by Agent UI instead of CLI-side state handling.

First-run setup supports four provider types:

1. `deepseek`
2. `openai`
3. custom OpenAI-compatible
4. custom Anthropic-compatible

### Default DeepSeek models

- `deepseek-v4-flash`
- `deepseek-v4-pro`

For most CLI workflows, it is best to think of them as:

- `deepseek-v4-flash`: the default fast model
- `deepseek-v4-pro`: the default strong model

### Default API key environment variables

- `deepseek` -> `DEEPSEEK_API_KEY`
- `openai` -> `OPENAI_API_KEY`
- `openai-compatible` -> `OPENAI_API_KEY`
- `anthropic` -> `ANTHROPIC_API_KEY`

## Default config files

The CLI writes configuration to:

- `~/.tsdi-agent/settings.json`

Recommended full adaptive `settings.json` example:

```json
{
  "session": "default",
  "workspace": "workspace",
  "model": {
    "defaultProfile": "fast",
    "profiles": {
      "fast": {
        "provider": "deepseek",
        "model": "deepseek-v4-flash",
        "baseUrl": "https://api.deepseek.com",
        "apiKeyEnv": "DEEPSEEK_API_KEY",
        "timeoutMs": 120000
      },
      "strong": {
        "provider": "deepseek",
        "model": "deepseek-v4-pro",
        "baseUrl": "https://api.deepseek.com",
        "apiKeyEnv": "DEEPSEEK_API_KEY",
        "timeoutMs": 120000
      }
    },
    "complexityRouting": {
      "simple": "fast",
      "moderate": "fast",
      "complex": "strong"
    }
  },
  "tools": {
    "root": "tools",
    "values": [
      "filesystem",
      "http_fetch"
    ],
    "defaultEnabled": true
  },
  "skills": {
    "roots": [
      "skills",
      "custom-skills"
    ]
  },
  "channels": {
    "values": [
      "local"
    ],
    "defaultEnabled": true
  },
  "ssh": {
    "hosts": {
      "web": {
        "host": "example.com",
        "username": "root",
        "auth": { "type": "key", "keyPath": "~/.ssh/id_ed25519" }
      }
    },
    "allowlist": ["web"]
  }
}
```

Field notes:

- `session`: default session id
- `workspace`: default workspace directory, relative to `~/.tsdi-agent`
- `model.defaultProfile`: default model profile
- `model.profiles.fast`: fast model config
- `model.profiles.strong`: strong model config
- `model.complexityRouting`: automatic routing between `fast` and `strong`
- `tools.root`: tools root directory, relative to `workspace`
- `tools.values`: default enabled tool groups or tool names
- `tools.defaultEnabled`: whether the default tool preset is enabled
- `skills.roots`: skill directories, relative to `workspace`
- `channels.values`: default channel list
- `channels.defaultEnabled`: whether the default channel preset is enabled
- `ssh.hosts`: named SSH hosts used by the `/ssh` command family and the `ssh_*` tools
- `ssh.allowlist`: optional host ids / `host:port` / hostnames permitted for SSH connections; empty means all configured hosts are allowed

The `ssh` section maps to `@tsdi/agent-ssh` options:

```json
{
  "ssh": {
    "hosts": {
      "web": {
        "host": "example.com",
        "port": 22,
        "username": "root",
        "auth": { "type": "key", "keyPath": "~/.ssh/id_ed25519" },
        "knownHosts": "accept-new"
      },
      "db": {
        "host": "db.internal",
        "port": 2222,
        "auth": { "type": "password", "passwordEnv": "DB_SSH_PASSWORD" }
      }
    },
    "allowlist": ["web", "db.internal:2222"]
  }
}
```

- `auth.type` supports `key` (default `~/.ssh/id_ed25519` / `id_rsa`), `password` (or `passwordEnv`), and `agent`.
- `knownHosts` per host: `strict` (verify against `~/.ssh/known_hosts`), `accept-new` (default), or `off`.
- In the console, `/ssh` lists hosts and connection status, `/ssh connect <host>` / `/ssh disconnect <host>` manage connections, and `/ssh forward <host> <destAddr> <destPort>` verifies a forwarding channel.

Multi-provider `fast / strong` adaptive configuration example:

```json
{
  "session": "default",
  "workspace": "workspace",
  "model": {
    "defaultProfile": "fast",
    "profiles": {
      "fast": {
        "provider": "deepseek",
        "model": "deepseek-v4-flash",
        "baseUrl": "https://api.deepseek.com",
        "apiKeyEnv": "DEEPSEEK_API_KEY",
        "timeoutMs": 120000
      },
      "strong": {
        "provider": "openai",
        "model": "gpt-4.1",
        "baseUrl": "https://api.openai.com",
        "apiKeyEnv": "OPENAI_API_KEY",
        "timeoutMs": 120000
      },
      "analysis": {
        "provider": "anthropic",
        "model": "claude-sonnet-4-20250514",
        "baseUrl": "https://api.anthropic.com",
        "apiKeyEnv": "ANTHROPIC_API_KEY",
        "timeoutMs": 120000
      }
    },
    "complexityRouting": {
      "simple": "fast",
      "moderate": "fast",
      "complex": "strong"
    },
    "routes": [
      {
        "name": "analysis-route",
        "profile": "analysis",
        "when": {
          "containsAny": [
            "design",
            "architecture",
            "analysis",
            "review"
          ]
        }
      }
    ]
  },
  "tools": {
    "root": "tools",
    "values": [
      "filesystem",
      "http_fetch"
    ],
    "defaultEnabled": true
  },
  "skills": {
    "roots": [
      "skills",
      "custom-skills"
    ]
  },
  "channels": {
    "values": [
      "local"
    ],
    "defaultEnabled": true
  }
}
```

Behavior of this example:

- defaults to `fast -> deepseek-v4-flash`
- keeps normal tasks on the fast model
- automatically switches high-complexity work to `strong -> gpt-4.1`
- prioritizes `analysis -> claude-sonnet-4-20250514` when the input contains keywords such as `design`, `architecture`, `analysis`, or `review`

## Common commands

- `tsdi-agent run "your prompt"`: execute a single prompt; `--continue` resumes the workspace's last session, `--file <path>` attaches files (repeatable), `--auto` approves non-denied tools, `--archived` keeps CI runs out of session lists, `--agent <name>` selects the archetype, and `--defer-tool-schemas` trims unactivated deferred tool schemas (use `/tools budget` to measure; `tool_search` returns the full schema)
- `tsdi-agent chat`: start Agent UI in TUI mode
- `tsdi-agent serve [--host <host>] [--port <port>] [--token <token>] [--mdns]`: run the headless gateway + web console
- `tsdi-agent attach <url> --token <token> [--mdns]`: join a remote gateway from the terminal
- `tsdi-agent tools list`: inspect resolved tool configuration
- `tsdi-agent doctor [--json]`: inspect local config, workspace, provider, hooks, skills, and MCP readiness
- `tsdi-agent completion [bash|zsh|fish]`: print a shell completion script
- `tsdi-agent update [--manager <name>] [--target <tag>] [--check] [--registry <url>] [--yes]`: print or run the package-manager command used to update `@tsdi/agent-cli`, optionally checking the latest registry version first
- `tsdi-agent plugin list|add <id>|remove <id>|enable <id>|disable <id>|check`: manage the workspace `.tsdi-agent/plugins.json` manifests (`add --entry <module>` also loads the plugin module at startup; `check` loads entries and reports tools/hooks/errors)
- `tsdi-agent rpc-stdio`: expose the agent through JSON-RPC 2.0 JSONL over stdio for Agent UI or other clients

### References

Give the agent named access to directories outside the workspace:

```json
{ "references": { "docs": { "path": "../product-docs", "description": "Use for product behavior and terminology" } } }
```

`read_file` and `list_dir` accept `ref://docs/api/authentication.md`. References are read-only via this path and still follow `external_directory`/`read` permissions; the alias must not contain `/`, `\`, whitespace, backtick or comma.

Remote repositories use the same aliases: `"effect": "Effect-TS/effect"` or `{ "repository": "gitlab.com/team/sdk", "branch": "main" }`. Checkouts live under `<agent-root>/repos`, are cloned before a turn when missing, and refresh at most once every 24 hours.

### Plugins

Plugins extend tools, hooks and config without changing the agent runtime:

```bash
tsdi-agent plugin add reviewer --entry ./plugins/reviewer.js
tsdi-agent plugin disable reviewer
```

The entry is a workspace-relative path, an absolute path, or a package name (resolved from the workspace first). It exports `tools`, `hooks` and/or `config`:

```js
module.exports = {
  tools: [{ name: 'hello', description: 'Say hello', invoke: async () => 'hi' }],
  hooks: { beforeTool: [{ type: 'function', name: 'audit' }] },
  config: { mode: 'safe' }
};
```

Tools may use `invoke(input, context)` or `execute(input, context)`. Manifests keep name/version/transforms and the `enabled` flag; a module that fails to load stays configured and is reported as `[unavailable]` instead of blocking startup.

### Session warming

Warming keeps a recently active session's provider-side prompt cache alive by sending a periodic no-op request. It is off by default:

```json
{ "warming": true }
```

```json
{ "warming": { "prompt": "Do not perform any work. Reply with exactly: OK", "interval": "5 minutes", "duration": "1 hour" } }
```

`interval` defaults to 4 minutes and `duration` to 30 minutes. Each normal request restarts the window; warming stops when the window ends, waits for a running turn, and never writes the transient message into session history. Warming requests are real provider calls and can consume tokens.

### Global policy

Place deny-only rules in `<agent-root>/policies.json` or `<workspace>/.tsdi-agent/policies.json`:

```json
{ "policies": [{ "action": "shell", "resource": "git push *" }, { "action": "edit", "resource": "**/*.env" }] }
```

Policy rules are applied after project, agent and saved approvals; a matching rule cannot be overridden by an allow. The file accepts an array or `{ "policies": [...] }` / `{ "permissions": [...] }`, and every entry is coerced to `deny`.

## UI integration

- CLI no longer owns TUI state, terminal input state, or UI interaction flow.
- Interactive UI should connect through `tsdi-agent rpc-stdio`.
- `tsdi-agent chat` is only a startup entry that boots Agent UI.
- Agent UI is expected to manage session switching, approvals, input behavior, cursor behavior, and terminal rendering.

## Notes

- custom OpenAI-compatible uses `provider: "openai-compatible"` with a custom `baseUrl`
- custom Anthropic-compatible uses `provider: "anthropic"` with a custom `baseUrl`
- model configuration is read from the `model` section of `settings.json`
- sensitive local actions such as `terminal`, `write_file`, and `delete_file` still require explicit approval at the agent layer

## Adaptive model configuration guidance

If your target behavior is “fast by default, strong when needed”, the recommended flow is:

1. Set `deepseek-v4-flash` as the default model in `settings.json`
2. Set `deepseek-v4-pro` as the `strong` profile in `settings.json`
3. If you want this to become automatic, configure the following in `@tsdi/agent`:
   - a `fast` profile
   - a `strong` profile
   - `complexityRouting.simple/moderate/complex`

In short:

- `agent-cli` is optimized for explicit command execution and RPC exposure
- `@tsdi/agent` is where automatic complexity-based routing is configured
