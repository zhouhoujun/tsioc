# opencode Agent 深度对标与优化方案（2026-11-30）

> 参考基线：`~/workspace/opencode` @ `449c128a5b`（2026-11-26）
> 当前仓库：`packages/agents` @ `c363a83a8`（2026-11-30）
> 前提：保留 IoC + TypeORM + 单模板 UI；不整体迁移 Effect/Solid，不删除 OS sandbox、workspace trust、LSP、多端与委派能力。

## 1. 结论摘要

经过 2026-11 的 P0–P4，当前 `packages/agents` 已补齐大部分“结构性缺口”：

- 版本化 migration、durable inbox、DB 租约；
- runtime 拆分、Permission v3、Unattended 基础；
- content-addressed snapshot、staged revert；
- artifact store、compaction precompute、plugin manifest/tool transform；
- streaming live tools、protocol schema/OpenAPI、Environment/SSH/IO transport。

最新 opencode 又把重心推进到 **Effect 化服务边界、durable SessionExecution、Code Mode、事件溯源/投影、typed ToolDefinition/Protocol**。我们与它的差距不再是“有没有功能”，而是：

1. **执行协调器**：opencode 把 claim、started event、recover、terminal、subagent report 收敛到同一个执行协调器与事务；我们仍是 lease + inbox helper + runtime 内流程。
2. **服务契约**：opencode 用 Effect Service/Layer/Schema 定义边界；我们仍是 IoC 接口 + 大文件方法，RPC 与 agent runtime 手写面较大。
3. **事件溯源/投影**：opencode session 是 durable event + projector + blob store；我们仍是 TypeORM 行直写 + timeline projection。
4. **Code Mode**：opencode 有沙箱 JS 程序、tool catalog/namespace/policy snapshot；我们只有 MCP code-mode adapter。
5. **协议生成**：opencode schema → HttpApi → client/OpenAPI；我们已有 OpenAPI，但 AppRpc method/capability 仍手工维护。

建议顺序：**P0 执行协调器 + 协议契约 + 运行时边界 → P1 Code Mode + Permission v4 + event log/projector → P2 Job/daemon、Location service map、plugin revision、观测与门禁**。

## 2. 当前 agent 的优点

### 2.1 功能与端覆盖更广

- TUI / Web / Desktop / VS Code / SSH / channels 全栈；
- OS sandbox + workspace trust + approval scanner；
- LSP diagnostics/format、代码检查、formatter；
- project/thread/fork/delegation/background task 持久化；
- 单模板 DOM/TUI 共享 presenter，避免 opencode 双组件树漂移；
- artifact、compaction、memory、hooks、MCP/skills/plugins 已具备。

### 2.2 已落地的基础设施

- migration runner + `synchronize:false`；
- `AgentSessionInboxEntity`（queued/steer、seq、state）；
- `SessionTurnLeaseManager`（DB lease + heartbeat）；
- `ContentAddressedSnapshotStore` + `GitStepSnapshotStore`；
- `PermissionEngine`（action/resource/effect、分层、deny hard floor）；
- `LiveToolScheduler`（流式工具提前执行）；
- plugin manifest/controller、tool transform/namespace、tool sandbox policy；
- OpenAPI document、capability 列表、gateway/attach/SSH environment。

### 2.3 工程门禁

- source-size ratchet；
- production DB integrity；
- 真实 PTY、DOM/TUI 指标、acceptance gates；
- agent-ui 响应式与跨端渲染约束；
- 测试体量与真实边界覆盖优于多数同类项目。

## 3. 当前 agent 的不足 / 与最新 opencode 的差距

### G1. Durable execution coordinator 仍不完整

现状：
- `SessionTurnLeaseManager` 负责租约；`promoteInboxSteers` 是 step 边界辅助函数；
- 队列、promotion、terminal settle、crash recovery 分散在 runtime / UI / gateway；
- 没有“同一事务写入 claim + execution.started”的单一协调器；
- 没有 opencode 的 `SessionExecution.resume/wake/interrupt/awaitIdle` 明确状态机；
- subagent 执行报告/后台 Code Mode job 没有统一 coordinator。

影响：SIGKILL/eviction 后恢复、跨进程所有权、coalesced wakeup、中断原因、subagent 生命周期都缺少单一真相。

### G2. Session 仍以行直写为主，事件溯源不完整

- `AgentSessionMessageEntity` 等实体直接读写；`timeline-projection` 只是局部投影；
- 没有 append-only session event log + projector；
- 没有 opencode 的 blob store/file retention/media ref；
- message-level revert 有 staged 语义，但事件序列不能完整重放。

影响：审计、回放、跨版本兼容、消息级 revert/compaction 边界仍依赖实体字段。

### G3. Code Mode 缺失

- 当前只有 `McpCodeModeAdapter`，把外部 code executor 暴露成 MCP tool；
- opencode 的 Code Mode 是模型生成受限 JS 程序，直接调用 tool catalog/namespace，带 policy snapshot、超时、内存、路径/Bun 受控 globals；
- 我们已有 tool registry/transform/namespace/sandbox policy，但还缺统一 Code Mode runtime。

影响：多工具编排、减少模型轮次、工具输出结构化、复杂条件流程仍靠模型逐步调用。

### G4. 协议与 capability 仍手写

- `AppRpcServer.ts` 3317 行，30 个 rpc helper 文件但主 switch 仍大；
- `capabilities.ts`、method union、REST/OpenAPI 多处列表；
- opencode 用 Schema group 生成 HttpApi/client/OpenAPI，天然防漂移；
- 我们虽有 `OpenApiDocument`，但契约源仍是手写。

影响：新增 RPC 易漏 method/capability/schema；客户端/网关/文档漂移；大文件 ratchet 压力。

### G5. Runtime / Context 仍是巨型组件

- `DefaultAgentRuntime.ts` 约 1461 行；
- `AgentContextManager.ts` 约 1994 行；
- `AppRpcServer.ts` 约 3317 行；
- 虽有 controller 拆分，但 turn loop、tool batch、recovery、post-turn 仍集中在 facade。

影响：每次跨功能改动回归面大，难以像 opencode 一样按 Service/Layer 组合测试。

### G6. Permission v3 仍缺通用策略细节

已有：action/resource/effect、分层、deny hard floor、saved rules、corrected feedback、unattended allow/deny。

缺口：
- `Unattended` 是全局 `allow|deny`，不是 opencode 的 `Ruleset`；
- 没有 nested tool call parent/source 映射（Code Mode 子调用）；
- 没有 policy snapshot 与 tool catalog 绑定；
- session/agent/saved/policy 层虽在，但 `provider.use`、`external_directory` 等语义覆盖仍靠字符串推断。

### G7. Tool registry 仍偏“本地注册表”

- 已有 transform/namespace、definition、sandbox policy；
- 没有 opencode 的统一 `ToolDefinition` schema → AI SDK 定义、catalog、snapshot、policy 一体；
- Code Mode catalog 不存在；
- tool snapshot 与 permission policy 的绑定不在同一对象。

### G8. Job / daemon / automation 未统一

- 当前有 `AgentScheduler`、background task store、subagent controller；
- opencode 有 `Job.Service`、`process-daemon`、`automation`、`space`、`push`；
- 我们没有统一的 durable Job 抽象（code mode job、subagent job、background command、scheduled task 各自实现）。

### G9. Location / 多环境抽象仍以 workspace 为主

- 已有 workspace/project/environment/SSH/IO transport；
- opencode 有 `Location`、`LocationServiceMap`、per-location filesystem/git/services；
- 我们的远程环境还偏“transport + environment”拼装，缺少统一 location service map。

### G10. Plugin / hook 仍以 manifest + 命令 hook 为主

- 已有 plugin manifest/controller、hook stages、tool transform；
- 缺 opencode 的 plugin revision/config observer、browser/plugin-browser、typed hooks（model/http/retry/provider）。

### G11. 可观测性与配额

- 有 usage/token controller、audit、gate metrics；
- 缺 opencode 的统一 EventLog/Bus 投影、usage limits、stats、space push；
- 多进程/多端观测仍靠各自日志。

## 4. 最新 opencode 的强项与不可照搬点

### 强项

- Effect Service/Layer：typed errors、依赖注入、可组合生命周期；
- SessionExecution：write-ahead claim、resume/wake/interrupt/awaitIdle、subagent report；
- Session event/projector/blob/file retention；
- Code Mode：受控 JS 程序 + tool catalog/namespace/permission snapshot；
- ToolDefinition/Schema + HttpApi codegen；
- Permission ruleset/Unattended/nested calls；
- Job/process-daemon/automation/space/push；
- Location service map；
- 大量 hermetic tests + storybook/perf。

### 不可照搬

- 不把整个 agent 改为 Effect；IoC + TypeORM + imperative runtime 仍是当前工程基础；
- 不引入 opencode 的 Solid/TUI 双树；
- 不复制 Code Mode 的无约束 globals；必须走我们的 sandbox/environment/policy；
- 不为了“对齐”删除 OS sandbox/trust/LSP/多端能力。

## 5. 优化方案

### P0-1 SessionExecutionCoordinator（最高优先）

目标：把 lease、inbox、claim、terminal、recovery、subagent report 收成一个 durable 协调器。

实现：
- 新增 `packages/agents/agent/src/runtime/SessionExecutionCoordinator.ts`：
  - `resume/wake/interrupt/awaitIdle/active`；
  - write-ahead claim 与 `execution.started` 同事务；
  - terminal 只在成功/失败时释放 claim；shutdown/crash 保留 claim 供重启恢复；
  - coalesced wakeup、中断原因（user/shutdown）、subagent report；
- `SessionTurnLeaseManager` 退化为协调器内部 lease adapter；
- `promoteInboxSteers` 由 coordinator 在 step 边界调用；
- gateway/TUI 共享 DB 时都走同一 coordinator。

验收：
- SIGKILL/断连/重启恢复测试；
- 两进程同时 wake 只有一个执行；
- steer 与 queued 输入的 promotion 顺序；
- subagent job 生命周期可见。

### P0-2 Protocol 契约生成

目标：消除 method/capability/OpenAPI 多份手写。

实现：
- 新增 `agent-gateway/src/app-rpc/schema/`：按域定义 schema group（session/message/permission/artifact/tool/settings/...）；
- 由 schema 生成：
  - method union / capabilities；
  - OpenAPI document；
  - typed client contract（至少 TypeScript 类型）；
- `AppRpcServer` 只保留 dispatcher + handler 注册；
- 按域拆分 handler 文件，主文件目标 <1000 行。

验收：
- schema ↔ capabilities ↔ OpenAPI 一致性测试；
- 新增 RPC 不需要手改 count/union；
- 现有 gateway/attach/TUI 测试全过。

### P0-3 Runtime / Context 边界

目标：在不重写 API 的前提下把 god object 继续拆小。

实现：
- `DefaultAgentRuntime` 只保留 turn facade + 依赖注入；
- 抽出 `TurnRunner`、`TurnRecovery`、`TurnToolBatch`、`TurnSettlement`、`SubagentRunner`；
- `AgentContextManager` 拆成 `ContextWindow`、`CompactionPlanner`、`MemoryInjector`、`InstructionAssembler`；
- 以接口 token 暴露，测试可按 controller 单测。

验收：
- runtime <1000，context <1000，RPC <1000；
- 旧 API 全兼容；
- 现有 agent tests + PTY/DOM gates 通过。

### P1-1 Code Mode

目标：模型生成受限 JS 程序，直接编排工具，而非逐步工具调用。

实现：
- 新增 `agent/src/codemode/`：
  - `CodeModeRuntime`：受限 JS 执行器（timeout、内存、输出大小、abort）；
  - `CodeModeCatalog`：从 ToolRegistry 生成 catalog（namespace、schema、policy）；
  - `CodeModePolicy`：权限 snapshot、hidden/direct tool 策略；
  - `CodeModeJob`：durable job，输入/输出/产物可恢复；
- 受控 globals：只暴露 `tools.*`、`path`（经 workspace 校验）、`Bun`/`fs` 经 environment capability，默认关闭；
- 复用 `ToolExecutionCoordinator`/`ToolSandboxPolicy`/PermissionEngine；
- MCP code-mode adapter 继续作为外部执行后端。

验收：
- 只允许 catalog 内工具；
- 越权路径/外部目录被 deny；
- timeout/abort/内存/输出上限；
- Code Mode job 可恢复；
- 失败不影响后续 turn。

### P1-2 Permission v4

- `Unattended` 从 `allow|deny` 升级为 `Permission.Ruleset`；
- nested tool call parent/source 映射（Code Mode 子调用）；
- policy snapshot 与 tool catalog 绑定；
- 增加 `provider.use`、`external_directory`、`read/edit` 的端到端规则测试；
- corrected reply 已存在，补“拒绝原因 → 模型修正”的回归。

### P1-3 Session event log / projector / blob

- append-only `agent_session_event`（seq、type、payload、createdAt）；
- projector 生成 message/timeline/usage 读模型；
- blob store/file retention/media ref；
- message-level revert 通过事件 stage/commit；
- 保留现有实体兼容读取，逐步切换。

验收：
- 事件重放生成一致 transcript；
- 旧库迁移/回滚；
- revert/compaction 不丢事件。

### P2-1 Durable Job / automation

- 统一 `JobService`：code mode job、subagent job、background command、scheduled task；
- process daemon/worker 生命周期；
- automation/space/push 按需接入；
- 复用 SessionExecutionCoordinator 的 claim/wake。

### P2-2 Location service map

- `Location` + `LocationServiceMap`：filesystem/git/process/services per location；
- SSH/remote environment 走同一 location；
- 项目/workspace 仍保留现有语义。

### P2-3 Plugin revision / typed hooks

- plugin revision/config observer；
- typed hooks：model.request、http.request、retry、provider.use、tool.snapshot；
- plugin-browser 沙箱边界。

### P2-4 可观测性与 UI 对齐

- EventLog/Bus 投影、usage limits、stats；
- UI 对新增 coordinator/job/code mode 状态可视化；
- Select preview、tab rename、i18n 默认文案继续复用 common。

## 6. 迁移顺序与风险

1. Coordinator + protocol schema 先做，不动模型/工具行为。
2. Runtime/Context 拆分，保持 API 兼容。
3. Code Mode 在独立 feature flag 下接入，先只读/受限工具。
4. Permission v4 与 Code Mode 同步。
5. Event log/projector 双写 + 回放校验，再切读。
6. Job/Location/Plugin 最后做，避免同时改变执行与存储。

风险：
- 事件溯源双写期间数据一致性 → 先 projector shadow read，再 commit；
- Code Mode 逃逸 → 默认关闭 globals，所有路径/命令走 Environment/Permission；
- Protocol schema 迁移 → 生成代码与手写 dispatcher 并行，逐域切换；
- 大文件拆分回归 → source-size ratchet + 现有测试 + PTY/DOM gate。

## 7. 已开始实施（2026-11-30）

- `SessionExecutionCoordinator` 已落地：统一 lease + 本地队列 + active/idle；
  修复 turn 交接时 lease ref 泄漏；runtime compact/undo 使用 coordinator。
- 新增 durable `agent_session_execution` claim/recovery：running 记录随 lease 存活；
  重启时无 live lease 的执行标记 interrupted；迁移与 store 测试通过。
- 新增 append-only `agent_session_event`；claim/settle/recover 在同一事务写入
  execution.started/completed/failed/interrupted，供后续 projector/回放使用。
- 新增 `SessionEventProjector` 与 `session.events.list/state/verify` RPC；消息 append/truncate
  也写入 durable 事件，可投影 messageCount/roles/last message 与 execution 状态，并与
  当前 transcript 做 shadow verification。
  `session.events.state` 可带 `verify: true`，`session.messages` 可带 `projection: true`，在真实读路径上同时返回投影与校验结果（默认仍以 TypeORM transcript 为准）。
- Gateway 继续迁移 session/snapshot/share/goal/cloud/coding/review/audio/harness 等契约；
  直传 host 方法的契约集中在 `rpc-host-contracts.ts`，核心 session/app 契约在
  `rpc-core-contracts.ts`，dispatch 已完全契约化；audio/cloud/harness 域分别拆到
  `audio-rpc.ts` / `cloud-rpc.ts` / `harness-rpc.ts` / `delegation-rpc.ts` / `review-rpc.ts` /
  `review-annotations-rpc.ts` / `tasks-rpc.ts` / `observability-rpc.ts` / `sessions-rpc.ts` /
  `command-output-rpc.ts` / `models-rpc.ts` / `memory-rpc.ts` / `bootstrap-rpc.ts` / `approvals-rpc.ts` /
  `turn-rpc.ts` / `turn-stream-rpc.ts`，`AppRpcServer` 降至 978 行（<1000 目标达成）。
- `AgentContextManager` 继续拆为 `ExperienceMemorySynthesizer`、`CompactionAnchors`、
  `ToolMessageCompaction`、`HistoryPruning`、`CompactionReplay`、`CompactionLevelPolicy`、
  `MessageSegmentation`，体量由 1858 行降至 988 行（<1000）。
- `DefaultAgentRuntime` 的 turn 生命周期、模型响应、工具调用与控制器装配分别抽到
  `TurnLifecycleController` / `TurnModelController` / `TurnResponseController` /
  `ToolInvocationController` / `RuntimeControllerRegistry`，体量由 1423 行降至 851 行（<1000）。
- SessionExecutionCoordinator 增加跨进程 claim 回归（第二个 owner 在 lease 存续期间被拒绝），
  以及 steer inbox 的 FIFO / per-step limit / 空 payload 测试。
- Permission `unattended` 支持 `PermissionRule[]` ruleset：按 action/resource
  评估，未匹配即 deny；保留 `allow|deny` 兼容；新增 `external_directory` /
  `provider.use` 语义 action 的规则测试。
- Gateway descriptor contracts 新增 session.inbox / session.approval_rules /
  command_output / events/timeline / approval / model / memory / project_memory / tools.list；
  capabilities/OpenAPI/typed ids 继续由同一 registry 派生，AppRpcServer 降至 3240。
- `message.appended` 事件写入完整 message 快照；`SessionEventProjector` 新增
  `replaySessionMessages` / `verifySessionEventReplay`，`session.events.replay` 可从事件日志
  重建 transcript 并与 TypeORM 读模型逐条校验（id/role/content/toolCallId/name）。
- 事件日志保留：`compactSessionEvents` 在事件数超过 `keepLast` 时把当前 transcript/execution
  折叠成单个 `session.snapshot` 并删除旧事件；`session.events.compact` 暴露该操作，
  replay/projection 均从 snapshot 继续，二次 compact 幂等。
- `session.events.verify/replay` 与 `session.messages` 的投影读取改为按 `afterId` 分页拉取
  全部事件（默认 1000/页，上限 50000），长会话不再因单页 5000 条限制而静默截断。
- 新增 `session.execution.state` RPC：返回本进程 coordinator 的 `active/pending` 与
  durable `running` claim（owner/state/timestamps），供 attach/web/CLI 观测跨进程执行状态。
  `app.state.execution` 进一步接入 TUI：`/health` 显示跨进程运行/排队，输入区状态行显示
  `running in another process` 或 `N turn(s) pending`。
  `app.state` 在 runtime 支持时同时返回 `execution`，bootstrap/attach 客户端无需额外请求即可显示执行状态。
- BackgroundTaskManager 为 running 任务增加持久化 heartbeat；hydrate 时超过 stale 窗口的
  running 记录标记为 failed + `cause.kind='interrupted'`，避免重启后永久显示为运行中，
  同时保留另一进程仍在心跳的实时任务。
- Typed hooks 增加 `provider.use` 与 `retry`：模型请求前观察 provider/model/profile/tools，
  empty-response 重试时观察 attempt/max；只读观察，不修改请求。
- P2-2 Location service map：新增 `LocationServiceMap`，runtime 注册默认 workspace location，
  `ToolRegistry.useEnvironmentResolver` 让每次工具调用按 workspace 解析 local/remote
  environment（显式 environment 仍优先；其他 workspace 自动创建本地 environment）。
- P1-1 Code Mode durable job：`code_mode` 的输入（code/timeout）与输出/失败写入
  `BackgroundTaskHistoryStore`（新增 `input` 列与迁移），运行中记录由既有 background
  task heartbeat/stale recovery 在重启后标记为 interrupted；任务可在 `/ps` 中查看。
- P1-1 Code Mode 第一片：新增 `CodeModeCatalog` / `CodeModeRuntime` / `code_mode` tool
  （opt-in `codeExecution.codeMode.enabled`）。程序在 `vm` context 中运行，只暴露
  `tools.*` / `tools.call` 与受控 console，禁用 code generation；按 catalog 只放行只读
  工具（可显式 allowSideEffects），并限制调用次数、超时与输出长度；durable CodeModeJob
  已通过 `BackgroundTaskHistoryStore.input` + heartbeat/stale recovery 落地。
- `TypeOrmLeasedSessionStore.append` 在消息事件累计超过阈值（默认 2000）后自动执行事件
  snapshot compaction（保留阈值可由子类调整），长会话事件日志保持有界。
- 媒体消息 P1-3：image/file part 的 data URL 落库前抽到 `agent_media_blob`（SHA-256
  内容寻址，迁移 `20261201_0001_media_blobs`），消息只存 `blob:<hash>`；`get` /
  `listMessagesPage` 读取时自动 hydrate 回 data URL，事件快照也复用 blob ref，
  避免同一图片/文件在消息行与事件日志中重复。
- turn redo 改为走 `append`（写入 `message.appended`），session snapshot restore 写入
  `messages.replaced`；`TypeOrmSessionStore.truncateMessages` 也补写 `messages.truncated`，
  undo/redo/restore 后事件重放与 transcript 保持一致。
- Session mode/archetype/sandbox/delegation、hooks、audit、usage 也迁入 descriptor。
- `AgentContextManager` 抽出 compaction 消息策略到 `CompactionMessagePolicy`，
  上下文管理器降至 1857 行。
- agent 全量测试通过（1167 passing）。

## 8. 验收指标

| 阶段 | 指标 |
| --- | --- |
| P0 | crash/restart recovery；双进程 claim；schema/capability/OpenAPI 零漂移；runtime/context/RPC <1000 |
| P1 | Code Mode 越权/超时/恢复测试；Unattended ruleset；event replay 一致；blob/retention |
| P2 | Job 恢复；location 服务；plugin revision；usage/event observability |

完成标准：不删除现有能力、默认行为不降级、所有新增 durable 状态有恢复测试、所有新增协议有生成契约、所有新增执行路径有权限与沙箱测试。

## 9. 2026-12-01 验收快照

`bash scripts/agents-gate.sh` 主链路 + 其余 agent 子包 + `RUN_PTY=1` + `RUN_COMPONENTS_BENCH=1`
全部通过：

- agent / agent-gateway / agent-tools / agent-ui / agent-channels / agent-cli /
  agent-providers / agent-ssh / agent-desktop / agent-vscode 单测 PASS；
- components / components/common / components/console / components/html 单测 PASS；
- 四个 agent 包 tsc PASS；source-size PASS；`git diff --check` PASS；
- web production bundle PASS（baseline 已按已提交 widgets 更新）；
- DOM gate、DOM timeline matrix、TUI gate、gate-regression PASS；
- PTY acceptance 13/13 PASS（slash command 以 composer reset 作为消费信号）；
- components-bench / components-common-bench 全部 BENCH-OK；
- production database integrity PASS。

剩余范围仅为外部集成：process daemon / automation / space / push，以及 plugin browser
沙箱边界。
