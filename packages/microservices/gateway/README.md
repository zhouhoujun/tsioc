# @tsdi/gateway

Microservice API gateway for @tsdi/microservices with route forwarding, discovery, and rate limiting.

## Install

```bash
npm i @tsdi/gateway
```

## Use

API gateway with compiled route matching, rule engine, auth/API key/HMAC, rate
limiting, retries/failover, response cache/etag/compression, aggregation,
webhook dispatch and SLO diagnostics. Wire it with `useGateway(...)`; runtime
state is exposed through `GatewayRuntime`, and the admin API lives in
`@tsdi/microservice-admin`.

The package entry point (`src/index.ts`) re-exports the public classes, decorators
and helpers described above.

## Durable config

`GatewayOptions.configStore` selects a versioned snapshot backend:

```ts
import { FileGatewayConfigStore, createRedisGatewayConfigStore } from '@tsdi/gateway';

useGateway({
    routes,
    // single node:
    configStore: new FileGatewayConfigStore('/var/lib/tsdi/gateway-config.json')
    // multiple replicas:
    // configStore: createRedisGatewayConfigStore('redis://127.0.0.1:6379')
});
```

Admin writes go through `GatewayConfigService.applyPersistent()`: the snapshot
is saved with an optimistic version guard before the live table swaps. Watchers
reload newer Redis snapshots, so replicas converge without a restart.

Cache misses for the same key are single-flight coalesced, and route config
changes only purge caches for the changed/removed route paths. Global option or
rule changes still invalidate all derived state.

## Workspaces and secret refs

Routes/rules can carry `workspace`; requests select it with
`x-tsdi-workspace` (configurable via `workspaceHeader`). Workspace-specific
routes outrank global routes for the same path.

```ts
useGateway({
    routes: [{ path: '/api', service: 'svc', workspace: 'team-a' }],
    workspaceHeader: 'x-tsdi-workspace',
    // vault: references are resolved at route-table compile time
    secretResolver: ref => vault.read(ref)
});
```

Secret fields accept `env:NAME`, `file:/path` and `vault:path`. References stay
visible in admin responses (they are references, not plaintext); plaintext
values are still redacted.

```ts
// Import the public API from the package entry point.
import * as api from '@tsdi/gateway';
```

## Tests

```bash
npm test
```

Run from `packages/microservices/gateway` so the shared `tsconfig` paths resolve.


## Related

- Runnable examples: `packages/microservices/examples` in the repository.
- Improvement plan and operational notes: `packages/microservices/IMPROVEMENT-PLAN.md`,
  `packages/microservices/OPTIMIZATION.md`.
