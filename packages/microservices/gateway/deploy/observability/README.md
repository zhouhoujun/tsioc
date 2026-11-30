# Gateway observability assets

- `prometheus-rules.yaml` — config NACK, workspace quota and 5xx alerts.
- `grafana-dashboard.json` — requests/errors by workspace, quota rejections,
  config apply/NACK.

Metrics exported by the gateway:

| Metric | Labels |
|---|---|
| `gateway_requests_total` | route, service, method, status, transport, workspace, cache/outcome/... |
| `gateway_request_duration_ms` | same as requests |
| `gateway_workspace_quota_total` | workspace, reason (`rate_limit` / `max_routes`) |
| `gateway_config_apply_total` | result (`ok` / `error`), source |
| `gateway_config_nack_total` | source |
| `gateway_config_ack_total` | status |

Import the dashboard into Grafana and load the rules into Prometheus
(`rule_files`).
