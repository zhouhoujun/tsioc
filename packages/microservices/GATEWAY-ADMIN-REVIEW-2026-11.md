# Gateway / Admin 专项复核与优化方案（2026-11-30）

> 复核对象：`packages/microservices/gateway`、`packages/microservices/admin`、`packages/gateway-kit`。
> 方法：源码走查（`src` + `web` + `test`）+ 现有 gateway/admin 测试 + 与主流网关/控制台框架的能力对照。
> 结论只针对**当前代码**；已完成的历史项见 `OPTIMIZATION.md`，全局架构问题见 `ARCHITECTURE-REVIEW-2026-11.md`。

## 0. 结论先行

**Gateway 的功能深度在 Node 生态里已经偏高**：编译路由表、规则引擎、六种负载均衡策略 + zone-aware、canary、重试预算、熔断、自适应舱壁、缓存/ETag/压缩、聚合、webhook、SLO、Redis 共享状态、HTTP/2 上游、WebSocket 隧道、JWT/JWKS、HMAC/API key、admin API/UI 都已具备。当前 `gateway` 165 passing、`admin` 103 passing。

**真正的短板不在"再加一个过滤器"，而在控制面（control plane）**：

1. **动态配置不持久、无多副本一致语义**：`GatewayConfigService` 历史只在内存（20 条），admin 默认规则/审计也在内存；`configSync` 只做"远端 → 本进程"的单向监听，admin 写入不会回写配置源，多副本会各写各的。
2. **缺少资源模型与插件 SPI**：route 直接绑定单个 `targetUrl`/`service`，没有 service/upstream/target/consumer/credential 抽象；所有策略硬编码在 `GatewayRouteOptions` 与 `upstream` 流程里，新增策略必须改核心代码，无法像 Kong/Traefik/Envoy 那样按插件/中间件组合。
3. **Admin 仍是"路由/规则编辑器"而不是"控制台"**：只有 dashboard/routes/rules 三页；无 services/upstreams/consumers/certificates/policies 页面，无实时指标、无 audit UI、无细粒度 RBAC/租户；路由编辑器只覆盖 path/service/target/methods/timeout/SLO/enabled 等基础字段，高级策略只能改 JSON。
4. **若干正确性/安全问题（本轮已修复前 4 项，见 §12）**：空路由表会被静态路由"顶回去"；doctor 用静态路由统计；admin `/state` 会把 `apiKey.keys`/`signature.secret` 原样返回；动态 patch 无字段白名单。仍待：配置变更清空**全部**缓存（跨副本扫描 Redis）导致惊群、webhook 在请求链路同步 await、配置持久化/多副本 ACK、rules/audit 持久化、RBAC/CSRF/登录限流。

**建议路线**：先做"控制面三件套"（持久化版本化配置 + 副本 ACK/收敛 + 密钥/审计/RBAC），再做"资源模型 + 策略 SPI + 流量能力（split/mirror/fault/health）"，最后才考虑 xDS/CRD/HTTP3 等规模化能力。不要试图在 Node 里复刻 Envoy 的数据面或 Kong 的 Lua 插件生态。

---

## 1. 现状画像

### 1.1 Gateway 能力清单

| 领域 | 已实现 | 关键实现 | 备注 |
|---|---|---|---|
| 路由匹配 | segment-aware 前缀、`:param`、method/host、header 精确匹配、规则优先 | `gateway.route-table.ts`、`gateway.rule-engine.ts` | 无 regex、cookie、time-window、权重路由 |
| 规则 | path/method/host/header/query + equals/prefix/exists | `gateway.rule-engine.ts` | 无 AND/OR 分组、无 CIDR/cookie 条件 |
| 负载均衡 | random、round-robin、weighted、weighted-round-robin、least-connections、consistent-hash + zone-aware | `load-balancer.ts` + `EndpointSelection` | 权重来自 discovery endpoint / route 默认值 |
| 灰度 | header、百分比 hash、endpoint version/tags/metadata | `gateway.interceptor.ts`、`gateway.upstream.ts` | 只能选"注册中心里已有的版本"，不能两个静态 target 按权重拆分 |
| 可靠性 | retry + 指数退避 + retry budget、route/endpoint 熔断、自适应 bulkhead | `gateway.upstream.ts`、`retry-budget.ts`、`gateway.runtime.ts` | retry budget/routeStats 为进程内 Map，无淘汰 |
| 健康检查 | `healthProbe` 调 `discovery.healthCheck` + endpoint eviction | `gateway.lifecycle.ts` | 依赖注册中心；静态 `targetUrl` 无主动 HTTP 探测，无被动 outlier detection |
| 流量治理 | rate limit（全局 + 路由）、IP allow/deny、body size、rewrite、mask | `gateway.rate-limit.ts`、`gateway.auth.ts`、`gateway.response.ts` | 固定窗口；ACL 的 CIDR 仅 IPv4 |
| 认证/授权 | JWT（含 JWKS/kid 轮换）、HMAC + nonce、API key、claims/roles/scopes、IP ACL | `gateway.auth.ts` + `@tsdi/security` | 密钥直接写在 route 配置；无 consumer/credential 抽象；admin 与 gateway 各自维护 JWKS 缓存策略 |
| 响应处理 | cache、ETag、gzip/br、header rewrite、字段脱敏、SSE/stream | `gateway.response.ts`、`gateway.upstream.ts` | 无 single-flight/stale-while-revalidate；无 purge API |
| 聚合/副作用 | 多源 aggregate、webhook、mock fallback | `gateway.upstream.ts`、`gateway.webhook.ts` | 非流式请求中 webhook 同步 await 在响应链路 |
| 可观测 | metrics labels、access log、trace、错误分类、SLO 快照 | `gateway.observability.ts`、`gateway.runtime.ts` | 无内置 dashboard/模板；SLO 为简单 error ratio/p95 |
| 动态配置 | validate → diff → 原子替换 → version → history/rollback | `gateway.config.service.ts` | 仅内存（20 条）；无持久化/ACK/xDS |
| 多副本 | Redis state store（cache/circuit/nonce/rate） | `state.store.ts` | 无配置同步、无 cache purge 广播 |
| 协议 | HTTP/1.1 入站、HTTP/2 上游（opt-in）、WebSocket 隧道、SSE 透传 | `gateway.websocket.ts`、`httpPool.allowH2` | 无 HTTP/3、gRPC-JSON 转码、L4 代理 |
| 配置外部化 | `ConfigurationManager` + Nacos/Apollo/Consul adapter | `gateway.config-adapter.ts`、`gateway.lifecycle.ts` | 只读监听；无回写、无版本 ACK |

### 1.2 Admin 能力清单

| 领域 | 已实现 | 备注 |
|---|---|---|
| 页面 | Dashboard、Routes、Rules | `web/admin.routes.ts`；只有 3 个业务页 |
| 路由编辑 | path/service/targetUrl/targetPath/methods/timeout/SLO/stripPrefix/enabled | `admin.component.ts:102-157`；其余高级策略只能走 JSON detail/import |
| 路由操作 | 启停、排序、复制、删除、导入/导出、reset、match preview | `routes.page.ts`、`admin.routes-transfers` |
| 配置操作 | dry-run diff、history、rollback | `web/admin.config.controller.ts`；但后端 history 仅内存 |
| 规则 | 可视化 workflow（condition/route/deny）→ 编译 → apply/save | `rules.ts` + activities designer |
| 诊断 | `/state`、`/services`、`/diagnostics`、`/doctor`、`/openapi`、`/service-routes` | doctor/audit 无 UI 入口 |
| 审计 | `/audit`，内存 200 条 | 无持久化、无 UI |
| 认证 | none / OIDC / OAuth2 / service；PKCE、state/nonce、JWKS、groups/roles/claims | `auth.ts`；生产需显式开启 |
| 安全 | HttpOnly + SameSite=Lax + Secure（按协议）、Origin 校验、allowedOrigins | 无 CSRF token、无登录限流；standalone 默认未启用 CSP/HSTS/helmet 等默认安全头 |
| 部署 | 独立 CLI（`start/serve`）、嵌入式 controller + static UI、配置文件/环境变量 | 独立进程拥有自己的 `GatewayRuntime`，与真实 gateway 不共享配置 |
| UI 基础 | 主题（light/dark）、EN/zh-CN、懒加载、路由 guard、401 重定向 | bundle 约 3.7 MB（未压缩，含 workflow designer） |

### 1.3 代码体量与测试

| 指标 | 数值 |
|---|---|
| `gateway/src` | 24 文件，约 6,000 行；`gateway.options.ts` 1,079 行 |
| `admin/src` | 11 文件，约 3,050 行；`auth.ts` 1,045 行、`controller.ts` 527 行、`rules.ts` 505 行 |
| `gateway` 测试 | 20 个 spec，165 passing |
| `admin` 测试 | 16 个 spec，103 passing |
| admin bundle | `web/` 约 3.7 MB，路由级 chunk 已拆分 |

---

## 2. 优点

1. **路由/规则编译得比较彻底**：`GatewayRouteTable`/`GatewayRuleEngine` 按 config revision 编译一次，请求期只做 trie 匹配，10k 路由 p99 已在微秒级；这比 Spring Cloud Gateway 每请求遍历 predicate 更稳。
2. **治理能力"开箱即用"**：认证、限流、熔断、舱壁、重试、缓存、压缩、聚合、webhook、SLO 都在进程内，不强制 sidecar；对 Node 单体/中小规模服务很实用。
3. **多副本有基本抓手**：`GatewayStateStore` 已抽象 cache/circuit/nonce/rate，Redis 实现使用 `SET NX`/Lua 原子计数，不是"只做单机然后假装集群"。
4. **失败语义比较认真**：错误分类（`classifyGatewayError`）、retry budget、per-endpoint circuit、adaptive bulkhead、SLO 快照、access log/metrics/trace 都有，排障信息比多数 Node 网关完整。
5. **Admin 的"可解释性"不错**：match preview 能说明规则/路由命中，config dry-run 能看 diff，rollback 以新版本落地；这些是很多控制台没有的。
6. **安全不是完全空白**：OIDC/OAuth2/service 三种模式、PKCE、state/nonce、JWKS、HttpOnly/SameSite/Secure、Origin 校验、allowedOrigins 都已实现；`gateway` 另有 HMAC nonce 防重放。
7. **协议和前端复用做得好**：admin UI 复用 `@tsdi/components/html` + workflow designer，gateway 复用 `@tsdi/gateway-kit` 路由/OpenAPI 构建器，避免两端各写一套。
8. **测试纪律**：gateway 20 个 spec 覆盖路由、规则、认证、限流、缓存、重试、HTTP/2、WebSocket、chaos；admin 16 个 spec 覆盖 controller/auth/config/rules/UI/embedded/standalone。

---

## 3. 缺点与风险

### 3.1 P0：正确性 / 安全 / 一致性

| # | 问题 | 证据 | 影响 | 方向 |
|---|---|---|---|---|
| 1 | 动态配置不持久 | `gateway.config.service.ts:117` `maxHistory = 20`；全仓 `gateway/admin` 无 `writeFile`/持久化 store 实现 | 重启丢 admin 修改、rules、audit；无法审计历史 | `GatewayConfigStore` SPI + file/Redis/ConfigManager 实现；rules/audit 同源持久化 |
| 2 | 多副本配置不一致 | admin 调 `runtime.setDynamicOptions()`；`GatewayLifecycle` 只 `configAdapter.load/watch`（`gateway.lifecycle.ts:51-55`），无回写/ACK | 两个 gateway 副本会展示/执行不同路由；蓝绿/滚动发布不可控 | 版本化 snapshot + `expectedVersion` CAS + `/config/ack` + last-known-good |
| 3 | 空路由表无法生效 | `gateway.runtime.ts:301` `if (this.dynamicOptions.routes?.length)`，空数组回退 static routes | 运维想"清空路由"时反而恢复旧路由，事故风险 | 用 `routes !== undefined` 区分"未设置"和"空表" |
| 4 | doctor 统计静态配置 | `admin/src/controller.ts:208` `const routes = this.options?.routes ?? []` | 动态 apply 后 doctor 仍报旧路由/旧服务，误导排障 | 统一读 `runtime.getRoutes/getRules` |
| 5 | admin API 泄露密钥 | route options 的 `apiKey.keys`、`signature.secret`（`gateway.options.ts:79-95`）随 `/state`、`/config` 返回（`admin/src/controller.ts:455-465`） | 任何能打开 admin 的人可拿到上游密钥；浏览器缓存/日志二次泄露 | 密钥引用（env/file/vault）+ 响应脱敏 + 独立 secrets 状态接口 |
| 6 | admin 默认安全偏弱 | 默认 `auth.mode='none'`；cookie 依赖 SameSite=Lax + Origin（`auth.ts:368,849`）；无 CSRF token、无登录限流；standalone 默认未启用 CSP/HSTS/helmet | 内网误暴露、点击劫持、会话 CSRF、暴力破解 | 生产默认拒绝启动（或仅 localhost）；CSRF double-submit；登录限流/锁定；helmet 安全头 |
| 7 | 配置校验只覆盖一部分字段 | `gateway.config.service.ts:223-322` 只校验 path/service/targetUrl/canary/timeout/methods/duplicate | auth、signature、apiKey、aggregate、webhook、compression、loadBalance、rewrite 形状错误会在运行期才炸 | 共享 JSON Schema（runtime + admin 表单 + CI） |
| 8 | 动态 patch 没有字段白名单 | `GatewayConfigService.apply()` 合并任意 `GatewayOptions` 键；`validate()` 只检查 routes/rules/routeMatching（`gateway.config.service.ts:135-168`） | 可运行时替换 `auth`/全局 `apiKey`/`signature` 等敏感配置，绕过启动校验；`/state` 又会回显 | 可热更新字段白名单 + schema；敏感字段只允许 `SecretRef`，其余拒绝 |

### 3.2 P1：架构 / 生态 / 边界

| # | 问题 | 证据 | 影响 | 方向 |
|---|---|---|---|---|
| 1 | 无插件/策略 SPI | 所有策略在 `GatewayRouteOptions` + `GatewayUpstream.forward` 硬编码 | 新策略（请求体校验、JWT 转 header、A/B、AI 限流）必须改核心；第三方无法扩展 | `GatewayPolicy` SPI：phase/order/schema/hook；内置策略适配现有能力；admin 按 schema 生成表单 |
| 2 | 无 service/upstream/target 资源模型 | route 只有 `service` 或单个 `targetUrl` | 无法多个 target 加权、独立健康检查、蓝绿/镜像、target 级限流 | `GatewayService/Upstream/Target` 资源；route 引用 service；保留扁平 route 兼容 |
| 3 | 流量能力缺口 | 无 mirror、fault injection、per-try timeout、hedging、weighted static split | 灰度只能靠注册中心版本；无法影子流量/故障演练 | 参考 Envoy/Traefik：split/mirror/fault/hedging |
| 4 | 健康/摘除能力弱 | `healthProbe` 只调 discovery；静态 target 无主动探测；无 passive outlier | 静态上游挂了只能等超时；注册中心健康 ≠ 应用健康 | `health.mode: registry/http/both`；主动 HTTP + passive outlier ejection |
| 5 | 缓存治理不足 | 无 single-flight；配置变更 `invalidateConfigCaches()` 清空全部 cache，Redis 下 `clearCache()` 扫描前缀（`gateway.runtime.ts:287`） | 热点回源惊群；多副本同时 purge；缓存命中率骤降 | 请求合并；按 route key/namespace 精确失效；`POST /cache/purge`；SWR |
| 6 | 运维操作缺失 | 无 cache purge、circuit reset、drain、config ack 的 admin API | 故障时只能重启/全量清缓存 | 增加 `/cache/purge`、`/circuits/reset`、`/drain`、`/config/status` |
| 7 | 无细粒度 RBAC / 租户 | `auth.ts` 的 roles/groups 是"全 admin 或全拒绝" | 查看者能改路由；多团队/多租户无法隔离 | role → resource/action 权限；workspace/tenant 维度；审计 actor |
| 8 | 无 scoped API token | admin 只接受 session cookie 或 auth-service JWT；`routes-cli` 用 Bearer | CI/GitOps 只能用高权限会话，无法最小权限自动化 | PAT/服务账号 + scope + 过期/轮换 |
| 9 | admin 资源页缺失 | `web/admin.routes.ts` 只有 dashboard/routes/rules；`web/http.ts` 无 services/consumers/certs 写入 API | 无法在 UI 完成"服务 + 上游 + 路由 + 策略 + 消费者"闭环 | 资源页 + schema 表单 + OpenAPI 导入 |
| 10 | 缺少实时可观测 | dashboard 只在 `reload()` 拉取；无 SSE/WS | 故障时靠手动刷新；看不到实时 RPS/错误/延迟 | `/events` SSE（事件驱动/低频快照）；RED/SLO 图表 |
| 11 | audit/doctor 无 UI | `/audit`、`/doctor` 只有 API | 审计与体检结果没人看 | Audit/Doctor 页面 + 导出 |
| 12 | webhook 同步阻塞 | `gateway.upstream.ts:171` `await this.webhook.dispatch(...)`（非流式） | 慢 webhook 直接拉高尾延迟/占用连接 | 异步队列/outbox；失败重试与死信 |
| 13 | 配置清缓存与 circuit 不一致 | `invalidateConfigCaches` 清本地 circuits、清共享 cache，但不清共享 circuits | 多副本下熔断状态与缓存状态不一致 | 明确失效边界；版本化 state key 或统一 epoch |
| 14 | 独立 admin 与真实 gateway 分叉 | `admin/src/server.ts` 文档明确 standalone 拥有自己的 runtime | 运维在 standalone 改了配置，生产 gateway 不生效 | standalone 只作为控制面写 config store；gateway 通过 watch/ACK 收敛 |
| 15 | 内置 standalone admin 无 TLS 配置 | `GatewayAdminServerOptions` 只有 host/port/prefix/uiRoot/routes/auth | 无法直接对外提供 HTTPS；依赖反代但无 HSTS/安全头 | 透传 `serverOpts`/TLS，或明确"仅反代"模式 |
| 16 | OpenAPI 只是路由投影 | `gateway-kit/src/openapi.ts` 只生成 path/method/param/bearer | 无 upstream schema 合并、请求/响应模型、servers/tags | 聚合上游 OpenAPI；contract registry 联动 |

### 3.3 P2：性能 / 可维护性

- `gateway.options.ts` 1,079 行、`admin/auth.ts` 1,045 行、`admin/controller.ts` 527 行、`admin/rules.ts` 505 行，继续按职责拆分。
- `retryBudgets`、`routeStats`、`bulkheads` 等 Map 无按配置版本回收；长跑 + 频繁改路由会缓慢增长。
- Admin `state` 全量返回 routes/rules/services，无分页/字段裁剪；大规模路由下首屏和审计载荷偏大。
- ACL CIDR 只支持 IPv4；IPv6 只能精确匹配。
- admin 静态资源对 html/js/css 全量 `no-store`（`admin/src/controller.ts:505-509`），chunk 无法利用内容哈希长缓存。
- 无 gateway 配置 reload 压测/长稳；admin 无 UI e2e 的"真实网关 + 多副本"场景。

---

## 4. 与开源框架对照

### 4.1 数据面 / 网关

| 能力 | 当前 @tsdi Gateway | Envoy | Kong | APISIX | Traefik | Spring Cloud Gateway | 可借鉴点 |
|---|---|---|---|---|---|---|---|
| 动态配置 | 内存版本 + 只读 configSync | xDS（LDS/RDS/CDS/EDS）+ ACK/NACK + version | DB-less declarative / DB / hybrid CP-DP | etcd + Admin API | providers（file/K8s/Consul/etcd） | RouteDefinition + actuator refresh | xDS 的"版本 + ACK/NACK + last-known-good"语义，不必上完整 xDS |
| 插件/过滤器 | 硬编码 options | HTTP filters / WASM / Lua | Lua/Go/WASM 插件 + 优先级 | 插件热加载 + runner | middleware chain | GlobalFilter/GatewayFilter | 统一 policy SPI + schema + 顺序 |
| 资源模型 | route（单 target） | listener/route/cluster/endpoint | service/route/upstream/target/consumer | route/service/upstream/consumer | router/service/middleware | route（predicate/filter） | service + target + consumer 分层 |
| 流量拆分 | canary（header/%/version） | weighted clusters + mirror + fault | canary/weighted upstream | traffic split | weighted RR + mirror | Weight predicate | 静态 target 权重 + mirror + fault |
| 健康/摘除 | 注册中心 health probe | active/passive + outlier detection | upstream health checks | health checks | healthcheck | actuator/自定义 | active HTTP + passive outlier |
| 限流 | 固定窗口，global/route | local/global RL | Redis rate-limiting | limit-req/limit-conn | rateLimit/inFlightReq | Redis RateLimiter | consumer/quota + sliding window |
| 缓存 | 进程/Redis + TTL | cache filter（实验） | proxy-cache | proxy-cache | （插件） | 无内建 | single-flight + purge + SWR |
| 认证 | JWT/HMAC/API key/IP ACL | JWT/ext_authz/mTLS | key/jwt/oauth2/hmac + consumers | key/jwt/oauth2 + consumers | forwardAuth/basic | OAuth2/JWT | consumer/credential + ext_authz/mTLS |
| 可观测 | metrics/access log/trace/SLO | stats/Prometheus/tracing/tap | Prometheus/OTel | Prometheus/OTel | metrics/tracing/access log | actuator/micrometer | 模板化 dashboards + burn-rate SLO |
| 协议 | HTTP/1.1 + H2 upstream + WS/SSE | H1/H2/H3/gRPC/L4 | H1/H2/H3/gRPC | H1/H2/H3/gRPC | H1/H2/H3/TCP/UDP | H1/H2/WS | 按产品需要补，不盲目追 |
| 部署形态 | 进程内库 / 多副本 + Redis | sidecar/edge | CP/DP | etcd + data plane | 单进程 | JVM | 先做"嵌入式 + 可选控制面"，不引入 sidecar 依赖 |

### 4.2 控制台 / Admin

| 能力 | 当前 Admin | Kong Manager | APISIX Dashboard | Traefik Dashboard | Nacos/Consul UI | ArgoCD | 可借鉴点 |
|---|---|---|---|---|---|---|---|
| 资源 CRUD | routes/rules | services/routes/plugins/consumers/certs | routes/upstreams/consumers/plugins/SSL | 只读 router/service/middleware | 服务/配置/KV | 应用/资源 | 以 service/upstream/consumer 为中心建页面 |
| 配置版本 | 内存 diff/history/rollback | DB/declarative + history（视版本） | etcd 版本 | 只读 | Nacos 配置历史/回滚 | Git desired/live diff + sync | 持久化 history + diff + rollback + export |
| 实时性 | 手动 reload | 刷新/轮询 | 刷新 | 自动刷新 | 推送/长轮询 | watch | SSE/事件驱动，不做定时器轮询 |
| 权限 | 全 admin 或拒绝 | workspace/RBAC（企业版） | 角色（视版本） | 无内建 | ACL | RBAC + SSO | resource/action RBAC + 租户 |
| 审计 | 内存 200 条 | 审计日志（企业版） | 日志 | 访问日志 | 审计 | Git/事件历史 | append-only + actor + diff + 导出 |
| 观测 | 快照计数 | 插件/分析 | 指标插件 | 只读指标 | 健康状态 | 健康/同步状态 | RED/SLO/健康图 |
| 自动化 | routes-cli 只读 | Admin API/decK | Admin API | API | API | GitOps | scoped token + declarative apply |

---

## 5. 目标架构

```text
┌─────────────────────────────────────────────────────────────┐
│ Control Plane (admin / CI / GitOps)                         │
│  Admin API/UI ── RBAC/Audit ── Schema validation            │
│        │                                                    │
│        ▼                                                    │
│  GatewayConfigStore (File / Redis / ConfigManager / HTTP)   │
│   snapshot{version,hash,routes,rules,policies,secretRefs}   │
└───────────────┬─────────────────────────────────────────────┘
                │ watch / CAS / ACK / NACK / history
┌───────────────▼─────────────────────────────────────────────┐
│ Data Plane: Gateway replica N                               │
│  Config watcher → validate → compile → atomic swap          │
│  last-known-good + metrics + /config/status                 │
│                                                             │
│  RouteTable → PolicyChain → Upstream(s) → ResponsePipeline  │
│  Service/Upstream/Target + health/outlier + LB              │
│  Cache/Circuit/Rate/Nonce ← shared state (optional Redis)   │
└───────────────┬─────────────────────────────────────────────┘
                │ metrics/traces/logs/SLO
        Observability (Prometheus/OTel/dashboards)
```

设计原则：

1. **控制面与数据面解耦，但保持嵌入式默认**：单进程/单机可以直接用 file store；多副本用 Redis/ConfigManager；不强制 etcd/xDS。
2. **配置是一等资源**：版本、hash、actor、diff、ACK/NACK、last-known-good 都是 API 可见的；任何无效配置不得替换在线流量。
3. **策略可组合**：内置能力先适配到 Policy SPI，再逐步把核心流程改为"policy chain"；不破坏现有 route options。
4. **密钥不进入配置明文**：引入 `SecretRef`，admin 只返回引用与状态。
5. **资源模型向后兼容**：旧 route（`service`/`targetUrl`）自动映射到隐式 service/upstream，避免大迁移。
6. **先实测再优化**：配置收敛、reload 零错误、缓存命中率、p99 都要有基准/回归。

---

## 6. 优化方案

### P0（2–3 周）：控制面可靠性 + 安全底线

#### P0-1 版本化持久化配置

- 新增 `GatewayConfigStore` SPI：
  ```ts
  interface GatewayConfigSnapshot {
      version: number;
      hash: string;
      routes: GatewayRouteOptions[];
      rules: GatewayRuleOptions[];
      options?: Partial<GatewayOptions>;
      createdAt: string;
      actor?: string;
  }
  interface GatewayConfigStore {
      load(): Promise<GatewayConfigSnapshot | undefined>;
      save(snapshot: GatewayConfigSnapshot, expectedVersion?: number): Promise<{ version: number }>;
      watch(listener: (snapshot: GatewayConfigSnapshot) => void): () => void;
      history?(limit: number): Promise<GatewayConfigHistoryEntry[]>;
  }
  ```
- 实现：
  - `FileGatewayConfigStore`：`tmp + fsync + rename` 原子写，保留最近 N 个备份；默认单机/standalone。
  - `RedisGatewayConfigStore`：Lua CAS（version/hash）+ pub/sub 失效通知；多副本。
  - `ConfigManagerGatewayConfigStore`：复用 Nacos/Apollo/Consul，补 write/回写。
- `GatewayLifecycle` 改为"load → validate → compile → swap"，失败保留 last-known-good 并上报 `gateway_config_apply_total{result}`。
- 新 API：`GET /config/status`、`POST /config/ack`、`GET /config/dump?redact=true`、`POST /config/import`。
- 修复：`getRoutes` 用 `!== undefined`；`doctor` 读 runtime；`maxHistory` 可配置。
- **验收**：重启后配置/规则/审计仍在；3 副本在 1s 内收敛；并发 apply 冲突返回 409；无效配置 0 次替换在线表；store 不可用时继续服务。

#### P0-2 密钥与 admin 安全

- `SecretRef`：`env:NAME`、`file:/path`、`vault:path#key`；`apiKey.keys`/`signature.secret`/上游 auth 支持引用；`/state`、`/config` 统一脱敏为 `***`，只暴露 `configured: true`。
- `useGatewayAdminSecurity()`：CSP、`X-Frame-Options: DENY`、`Referrer-Policy: no-referrer`、HSTS（https）、`Cache-Control` 分级（HTML no-store，chunk immutable）。
- CSRF double-submit token（cookie auth 时）；登录失败按 IP/用户限流与短期锁定；session 撤销列表；RP-initiated logout（`end_session_endpoint`）。
- 生产默认：`auth.mode=none` 时仅允许 localhost 绑定；非 localhost 启动打印显式警告/拒绝。
- **验收**：扫描 `/state`/`/config` 无明文密钥；CSP/CSRF/登录限流用例通过；审计记录 actor/IP/requestId。

#### P0-3 审计与规则持久化

- `GatewayAuditStore`（file/SQLite/Redis）：append-only，记录 action、resource、before/after diff、actor、IP、requestId、result。
- `GATEWAY_RULES_STORE` 默认从 `InMemory` 改为可配置的 file store（standalone 自动落盘）。
- admin `/audit` 支持分页/过滤/导出；UI 增加 Audit 页面。
- **验收**：重启后 audit/rules 保留；每次 apply/rollback/rule save 都有 diff 记录；导出 JSON/CSV。

### P1（1–2 个月）：资源模型 + 策略 SPI + 流量能力

#### P1-1 `GatewayPolicy` SPI 与 Policy Chain

- 接口草案：
  ```ts
  interface GatewayPolicyDefinition {
      name: string;
      phase: 'route' | 'preUpstream' | 'postUpstream' | 'response' | 'error';
      order?: number;
      schema: JsonSchema;
      create(config: any, ctx: GatewayPolicyContext): GatewayPolicyHooks;
  }
  ```
- 内置策略适配：auth、apiKey、signature、rateLimit、cache、circuitBreaker、bulkhead、rewrite、compression、webhook、aggregate、mock。
- route/global 都支持 `policies: [{ name, config, enabled }]`；编译期排序，请求期只跑 hook；observability 记录每个 policy 的耗时/结果。
- 管理端根据 `schema` 自动生成表单；支持 JS 模块加载（`gateway.policies`），WASM 作为后续可选。
- **验收**：新增示例 policy（request-id、header 注入）无需改 `gateway.upstream/interceptor`；顺序/错误隔离/热加载测试通过。

#### P1-2 Service / Upstream / Target / Consumer 资源

- 资源：
  - `GatewayService { id, name, protocol, targets[] }`
  - `GatewayTarget { id, url | service, weight, health, metadata }`
  - `GatewayConsumer { id, credentials[], quotas[] }`
- route 支持 `serviceRef`；旧 route 自动映射隐式 service（discovery 或 `targetUrl`）。
- 能力：静态 target 加权拆分、蓝绿、target 级健康、target 级限流；consumer 级 API key/JWT/配额。
- **验收**：90/10 拆分误差 < 1%；旧配置不变行为；target 下线不影响其他 target。

#### P1-3 流量与健康增强

- `split: [{ target, weight }]`、`mirror: { target, percentage, conditions }`、`fault: { abort, delay }`、`retry: { perTryTimeout, hedge }`。
- `health: { mode: 'registry' | 'http' | 'both', path, interval, timeout, healthyThreshold, unhealthyThreshold }`；静态上游主动探测。
- passive outlier detection：连续 5xx/成功率窗口/最大摘除比例/恢复退避；与 per-endpoint circuit 区分（circuit 是快速失败，outlier 是摘除）。
- **验收**：静态上游故障 N 次后摘除、恢复 M 次后回列；mirror 不改变主响应；fault 可按百分比/header 注入。

#### P1-4 运维 API 与缓存治理

- `POST /cache/purge`（按 route/path/tag）、`POST /circuits/reset`、`POST /drain`、`GET /health`（liveness/readiness 分离）。
- 缓存：single-flight（同 key 合并回源）、stale-while-revalidate、按 route key/namespace 失效；配置变更只清理受影响 key（或 bump route epoch），禁止全量 `clearCache`。
- webhook 改为异步队列（可复用 outbox 原语），失败重试/死信，不阻塞响应。
- **验收**：热点 key 并发 100 只回源 1 次；配置变更后未受影响 key 命中率不降；webhook 慢不增加 p99。

#### P1-5 Admin RBAC / Token / 实时观测

- RBAC：`role → [resource, action]`（routes/rules/policies/services/consumers/certs/config/audit），OIDC group/role 映射；默认 viewer/operator/admin。
- Scoped PAT/服务账号：`gwa_...` 前缀、哈希存储、scope、过期、最后使用时间；CI 用最小权限 token。
- Admin 页面：Overview（SSE 实时 RED/SLO/circuit/cache）、Services/Upstreams/Targets、Policies、Consumers/Credentials、Config（diff/history/rollback）、Audit、Doctor。
- `/events` SSE：事件驱动推送（配置变更、SLO 告警、circuit 状态、副本 ACK），不做 `setInterval` 轮询业务数据。
- **验收**：viewer 只能读；operator 不能改 auth/权限；PAT 可执行指定 scope；SSE 断线重连；UI 能完成 service+target+route+policy 全流程。

#### P1-6 OpenAPI / 契约联动

- 聚合上游 OpenAPI（通过 contract registry/服务元数据）到 gateway 文档；补 servers/tags/securitySchemes/request/response schema；支持 OpenAPI → route 草稿导入。
- **验收**：生成的文档能直接被 Swagger UI/客户端生成器使用；导入后 route 可通过 match preview 验证。

### P2（季度）：规模化与生态

- 可选控制面：`GatewayControlPlane` HTTP/增量化 snapshot（借鉴 xDS 的 version/nonce/ACK，不实现完整 xDS）；K8s CRD + Helm chart；多集群/多租户。
- 安全：mTLS、ext_authz/ext_proc、WAF/风控集成；Vault/KMS 密钥后端；JWT JWKS 轮换在 gateway 边缘落地。
- 协议：按需求评估 HTTP/3、gRPC-JSON transcoding、L4 TCP/UDP；不建议默认全做。
- 性能：per-route/upstream 连接池、HTTP/2 多路复用、流式背压、cache 内存上限/分区、配置 reload 压测、10 万路由基准。
- 工程：拆分 `gateway.options.ts`/`auth.ts`/`controller.ts`/`rules.ts`；共享 schema 包；admin bundle 按页面进一步拆分。

---

## 7. 关键设计决策（建议先确认）

| 决策 | 建议 | 理由 |
|---|---|---|
| Admin 定位 | **默认嵌入式控制面；standalone 只作为控制面写 store** | 避免 standalone 自己 runtime 与生产 gateway 分叉 |
| 配置后端 | **File（单机）+ Redis（多副本）+ ConfigManager（现有 Nacos/Consul/Apollo）** | 不强制 etcd；复用现有 config 生态 |
| 是否上 xDS | **先做 snapshot + version/ACK 的轻量协议；xDS 作为可选适配** | 当前只有 Node 数据面，完整 xDS 收益低、复杂度高 |
| 插件模型 | **JS policy 模块 + JSON Schema；WASM 后续** | 与 TS 生态一致，避免引入 Lua runtime |
| 资源模型迁移 | **隐式 service/upstream 兼容旧 route** | 不破坏现有用户配置 |
| 多租户 | **P1 先做 workspace 字段 + RBAC；完整隔离 P2** | 避免过早引入复杂租户模型 |
| TLS | **明确"反代模式"默认；需要直连时透传 `serverOpts`** | Node TLS 可做，但证书轮换/OCSP 不应由 admin 自治 |
| 协议扩展 | **HTTP/3/gRPC transcoding/L4 按产品需求，不默认投入** | 保持 Node 网关的维护成本可控 |

---

## 8. 验收指标

| 指标 | 目标 |
|---|---|
| 配置持久化 | 重启后 routes/rules/audit 100% 保留 |
| 多副本收敛 | 3 副本 p99 < 1s；apply 后所有副本 ACK；无 ACK 的副本在 `/config/status` 可见 |
| 配置安全 | 无效配置 0 次替换在线表；last-known-good 可回滚；store 故障时继续服务 |
| reload 零错误 | 配置切换期间 5xx/连接错误为 0（长连接需 drain） |
| 密钥 | `/state`、`/config`、日志中 0 明文 secret |
| RBAC | viewer/operator/admin 权限矩阵 100% 覆盖；越权返回 403 且有 audit |
| 缓存 | 热点并发 100 → 回源 1 次；配置变更后未受影响 key 命中率不下降 |
| 流量 | weighted split 误差 < 1%；mirror 副本数=预期；fault 注入比例可解释 |
| 健康 | 静态上游连续失败 N 次摘除、恢复 M 次回列；不依赖注册中心 |
| 可观测 | 每 route RED + SLO burn-rate + Grafana dashboard 可直接导入 |
| 现有回归 | gateway 165 / admin 103 保持通过；新增多副本/chaos/UI e2e |

---

## 9. 建议的首批 PR 拆分

1. `fix(gateway): honor empty dynamic routes and use live routes in doctor`
2. `feat(gateway): add durable versioned config store with ACK/NACK`
3. `feat(admin): persist rules and audit, redact secret refs`
4. `feat(admin): RBAC, scoped tokens, security headers, CSRF/login limit`
5. `feat(gateway): introduce policy SPI and adapt built-in policies`
6. `feat(gateway): service/upstream/target model with weighted split`
7. `feat(gateway): active/passive health and outlier detection`
8. `feat(gateway): single-flight cache, scoped purge, async webhook`
9. `feat(admin): SSE overview, resource pages, schema-driven forms`
10. `feat(obs): route RED dashboards and burn-rate SLO alerts`

每个 PR 都附带：真实路径测试（gateway/admin 包内）+ 必要 gate（`ms-core`/`ms-tsc`/`ms-bench`）+ 文档/示例更新；涉及多副本的 PR 增加双进程/Redis 集成测试。

---

## 10. 不建议做的事

- **不要在 Node 进程内复刻 Envoy 的数据面性能/全量 xDS/L4**：维护成本远高于收益；需要时通过 sidecar/Ingress 集成。
- **不要为了"功能对齐"引入 etcd 强依赖**：Kong DB-less/Traefik file provider 证明单机/小集群可以更简单。
- **不要先做完整多租户/计费**：先把 workspace 字段和 RBAC 打好，避免早期模型锁死。
- **不要用 `setInterval` 轮询替代事件驱动**：SSE/配置 watch 已经足够；轮询会放大 admin 与 gateway 负载。
- **不要为了插件化重写全部策略**：先加 SPI + 适配器，保持现有 options 行为与测试不变，再逐步迁移。

---

## 11. 需要产品/架构确认的问题

1. Admin 是"单机开发控制台"还是"多副本生产控制面"？这决定 P0 是否必须做 Redis/ACK。
2. 是否需要多租户/workspace？团队/环境隔离的边界是什么？
3. 是否有 sidecar/Ingress/Service Mesh 计划？若有，gateway 应聚焦七层策略，不必补 L4/HTTP3。
4. 插件是否允许第三方代码？若允许，需要沙箱/WASM/权限模型；若只允许内部，JS 模块足够。
5. TLS/证书由 gateway 终止还是统一由反代/Ingress 终止？
6. gRPC/HTTP3/L4 是否是近期真实需求？若不是，放到 P2 之后。


---

## 12. 实施记录（2026-11-30）

已完成（gateway 195 passing / admin 140 passing）：

- [x] `GatewayRuntime.getRoutes` 区分"未设置"与"显式空表"，清空路由不再回退 static routes。
- [x] admin `doctor` 读取 `runtime.getRoutes/getRules`，动态 apply 后统计实时生效。
- [x] `GatewayConfigService` 增加热更新字段白名单；全局安全选项（`auth`/`apiKey`/`signature`/`authorize`/`accessControl`/`excludePaths`）默认拒绝 admin 写入，config-sync 显式 `allowSensitive`。
- [x] `redactGatewaySecrets` 覆盖 `/state`、`/config`、history、audit、apply 响应；敏感 header 与 `apiKey.keys`/`signature.secret`/`bearerToken` 统一为 `***`。
- [x] admin 应用编辑后的路由时回填 `***` 占位；新路由仍含占位返回 400，避免静默覆盖真实密钥。

待办（按 P0 顺序）：

- [x] `GatewayConfigStore`（InMemory/File/Redis）+ snapshot version/hash/actor + 文件原子写/历史 + Redis Lua CAS/pub-sub；`GatewayConfigService` 先持久化后切换、冲突不应用本次 patch 并采纳胜者、重启加载、watch 收敛。
- [x] standalone admin 支持 `--state-file` / `GATEWAY_ADMIN_STATE_FILE` / `configStore`；新增 `/config/status`、`/config/reload`、`/config/history/durable`。
- [x] rules/audit 持久化 store + `/audit/history` + Admin `/audit` 页面；standalone 由 `stateFile` 派生 `.rules.json` / `.audit.jsonl`，也可显式 `--rules-file` / `--audit-file`。
- [x] Rule workflow 密钥脱敏与按节点 id 回填（`getRule`/`saveRule`/`compileOnly`）；仍建议后续引入显式 SecretRef 以便跨环境复用。
- [x] CSRF double-submit（`tsdi-admin-csrf` + `x-csrf-token`）、登录/回调 IP 限流、standalone CSP/HSTS/COOP/CORP 等安全头；Bearer 客户端豁免 CSRF。
- [x] 细粒度 RBAC（viewer/operator/admin + `resource:action` + group/role 映射）与 scoped PAT（`gwa_` token、SHA-256 存储、过期/撤销、按 scope 授权）。
- [x] workspace/tenant 基础隔离：route/rule `workspace` + `x-tsdi-workspace` 匹配、admin 读写/规则过滤、PAT workspace 绑定；跨集群/完整租户配额仍属 P2。
- [x] Token 管理 Admin UI。
- [x] 多副本逐副本 ACK：`/config/status` 展示 replicaId/version/hash/ackAt。
- [x] 显式 SecretRef：`env:`/`file:`/`vault:`，编译期解析，脱敏保留 ref。
- [x] 缓存 single-flight、按 route 精确失效、`POST /cache/purge`、`POST /circuits/reset`。
- [x] `/drain` 优雅摘流：新请求 503 + `connection: close`，in-flight 计数与 `waitForIdle`，admin `GET/POST /drain`。
- [x] 轻量 snapshot 控制面（snapshot/status/watch/ack/events）+ `GatewayConfig` CRD + Helm chart + watch 模式 operator；完整 Envoy protobuf xDS 未实现。
- [x] 逐副本 NACK：ACK 带 `status/error`，加载/apply/watch 失败写入 `/config/status`。
- [x] Admin Workspace 选择器（顶栏，localStorage + `x-tsdi-workspace`）。
- [x] 示例 CR 同步脚本（`deploy/operator/sync-gateway-config.mjs`）。
- [x] 规则设计器节点属性/外观面板在 strict CSP 下正常渲染（AOT 为模板字符串常量生成 expressions，preview-test 覆盖真实浏览器选中节点）。

### 明确不纳入本轮（P2/按需）

- 完整 Envoy protobuf xDS（LDS/RDS/CDS/EDS）：当前提供 snapshot/watch/ACK 控制面，避免在 Node 进程内维护完整 protobuf 协议栈。
- 跨集群租户治理、跨地域一致性：当前为单控制面 workspace 隔离与配额。
- 正式 informer/codegen Kubernetes Operator：当前为 kubectl watch 脚本 + CRD status 回写 + Helm CronJob/Deployment。
