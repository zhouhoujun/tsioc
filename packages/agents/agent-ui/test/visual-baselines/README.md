# Web visual baselines

First confirmed PNG set for `scripts/web-smoke.mjs` (`SMOKE_BASELINE_DIR`).

These images were captured on:

- Linux x86_64
- Google Chrome 147.0.7727.101 (headless)
- viewports 320×568, 390×844, 768×1024, 1024×768 and 1440×900
- the isolated gateway fixtures used by the W5 parity run (`/tmp/opencode/w5`):
  `ws1` (`feat/parity`, 3 user changes), `ws2` (`main`) and non-Git `ws3`

## Run the comparison

Start the gateway fixture, then:

```bash
cd packages/agents/agent-ui
TSDI_WEB_URL=http://127.0.0.1:3999 npm run smoke:web:baseline
```

Or let the self-contained gate create deterministic fixtures and a fresh
gateway for you (recommended, including CI):

```bash
npm run smoke:web:gate
```

The gate recreates `/tmp/tsdi-web-gate` (or `TSDI_WEB_GATE_DIR`) on every run;
the stable path matters because the project details screenshots include the
workspace paths. Run it sequentially.

Pixel comparison ignores ±2 per-channel antialiasing noise before applying the
20-pixel budget.

## Refresh intentionally

```bash
TSDI_WEB_URL=http://127.0.0.1:3999 SMOKE_UPDATE_BASELINES=1 npm run smoke:web:baseline
```

## Stability requirements

- Use a **fresh gateway process per smoke run**. The gateway rate-limits `/rpc`
  (600 requests / 60 s by default); consecutive runs against the same process
  will return HTTP 429 and the settings mount/screenshots will differ.
- Keep the fixture sessions and Git state identical. `workspace.info` excludes
  `.tsdi-agent/` from the changed-file counter, but user files must not change.
- Run only one smoke comparison per gateway start in CI, or raise
  `rateLimitMax` for the smoke gateway.
- Do not compare across Chrome versions, operating systems or font sets without
  refreshing the baselines; the comparator uses a 20-pixel budget.
