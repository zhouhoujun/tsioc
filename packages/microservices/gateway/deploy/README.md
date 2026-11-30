# Gateway deployment artifacts

This directory contains deployment-oriented manifests, not a second runtime:

- `crds/gatewayconfig-crd.yaml` — `GatewayConfig` CRD (`gateway.tsdi.io/v1alpha1`).
- `examples/gatewayconfig.yaml` — example CR.
- `helm/tsdi-gateway` — generic Helm chart for a gateway image that runs
  `@tsdi/gateway` and exposes the admin/control-plane endpoints.

## Control-plane model

The gateway exposes a lightweight **snapshot control plane** through
`GatewayControlPlaneController`:

```text
GET /v1/gateway/config/snapshot
GET /v1/gateway/config/status
```

It returns the same versioned JSON snapshot used by the durable config store
(version/hash/options), supports long-poll watch (`?version=N&timeoutMs=`), and
exposes replica ACKs/NACKs plus recent config events. This is intentionally not Envoy's
protobuf xDS protocol; an external operator/CI can watch a `GatewayConfig` CR,
write the snapshot through the admin config API, and rely on Redis pub/sub for
replica convergence.

Declare the controller in the gateway module:

```ts
@Module({ declarations: [GatewayControlPlaneController], ... })
export class AppModule {}
```

Set `controlPlane.token` to require `Authorization: Bearer <token>`.

## Optional operator CronJob

The chart can deploy the sample sync controller as a CronJob (poll) or a
long-running Deployment (`operator.mode=deployment`, kubectl watch loop):

```bash
helm upgrade --install edge ./helm/tsdi-gateway \
  --set operator.enabled=true \
  --set operator.adminUrl=http://edge-tsdi-gateway:8080 \
  --set operator.tokenSecret=edge-admin-token
# or watch mode:
helm upgrade --install edge ./helm/tsdi-gateway \
  --set operator.enabled=true \
  --set operator.mode=deployment \
  --set operator.adminUrl=http://edge-tsdi-gateway:8080 \
  --set operator.tokenSecret=edge-admin-token
```

The image must include `node`, `kubectl` and
`deploy/operator/sync-gateway-config.mjs`. RBAC only grants get/list/watch on
`gatewayconfigs`; the admin API token controls writes.

## Helm quick start

The chart expects an image that runs a gateway application (it does not ship a
compiled image). Configure `image.repository/tag`, `stateFile`, and optionally
`bootstrapRoutes`; mount the PVC for durable config/tokens/audit.

```bash
helm install edge ./helm/tsdi-gateway \
  --set image.repository=ghcr.io/your-org/tsdi-gateway \
  --set image.tag=latest \
  --set persistence.enabled=true
```

Two replicas share one PVC only for demonstration; production multi-replica
deployments should use `RedisGatewayConfigStore`/`RedisGatewayStateStore`
(`stateStore`) instead of a ReadWriteOnce PVC.

## Sample CR sync controller

`operator/sync-gateway-config.mjs` is a minimal external controller: it lists
`GatewayConfig` CRs with `kubectl`, then POSTs them to
`/api/gateway-admin/config/apply` with the current version guard.

```bash
GATEWAY_ADMIN_URL=http://gateway-admin:4318 \
GATEWAY_ADMIN_TOKEN=gwa_xxx \
GATEWAY_CONFIG_NAMESPACE=default \
node deploy/operator/sync-gateway-config.mjs --once
# or watch mode (kubectl watch + debounce)
node deploy/operator/sync-gateway-config.mjs --watch
```

Use a scoped PAT with `config:apply` (and `config:read` for status). Replace the
polling loop with a Kubernetes watch/informer for production.

## CRD -> snapshot flow (external controller)

1. Watch `GatewayConfig` resources.
2. Validate/merge `spec.routes/rules/options`.
3. `POST /api/gateway-admin/config/apply` (admin API) or write the config store
   directly.
4. Check `GET /v1/gateway/config/status` for replica ACKs.
5. Roll back with `POST /api/gateway-admin/config/rollback`.
