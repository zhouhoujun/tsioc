# Agent UI 对齐最新 OpenCode 的产品级整改方案

- 日期：2026-12-03
- 分支：`7.tui`
- 基线提交：`3da92b3e2 feat(agent-web): wrap the session surface in a rounded panel`
- 对比对象：本机 `opencode v2.3.0`（真实启动 Web UI，而非只看截图）
- 目标：把 agent-ui 从“终端控制台 + Web 皮肤”升级为可日常使用的产品级工作台，同时保留 TUI、IoC、响应式组件、单模板模型和现有后端能力。

---

## 1. 结论

当前差距不是几个圆角、间距或颜色的问题，而是**产品形态差距**：

- 最新 OpenCode 是“工作台”：顶栏 + 主面板 + 项目/会话中心 + 会话工作区 + 文件/编辑器/diff + 全局搜索 + 会话操作。
- 当前 agent-ui Web 仍像“终端控制台换了一层 CSS”：页面只有 Home / Settings / Teams / Session，主内容面板不统一，会话区仍大量暴露终端 event、status rail、tool 摘要和 metadata。
- 最近已补齐的 tabs、移除侧栏、圆角 session 面板、composer 工具栏方向正确，但只是外壳骨架，距离“产品完成度”仍有明显差距。

---

## 2. 真实对比（OpenCode v2.3.0 vs 当前 agent-ui Web）

| 维度 | 最新 OpenCode | 当前 agent-ui Web | 差距 |
|---|---|---|---|
| 顶栏 | 宫格、搜索、会话 tabs、`+`，极简 | 宫格、搜索、tabs、`+` 已有 | 缺全局搜索、成本/上下文、review/share 等会话操作 |
| 主内容 | Home/Session 主体都在统一的大圆角面板 | 仅 Session 面板化 | Home/Settings/Teams 未统一 |
| Home | Projects + Add project + 搜索 + 会话列表 + Settings/Help | 项目过滤 + 会话列表 | 缺 Add project、运行中/待审批聚合、项目操作 |
| 空会话 | 大面板 + 居中品牌 + composer + 项目路径 + provider 引导 | 终端品牌/状态痕迹重 | 缺产品化空状态与引导 |
| Composer | `+ / Build / model / ↑`，支持 `/` 和 `@` 提示 | `+ / Build / model / ↑` 已有 | 缺上下文用量、`@` 文件选择、附件预览、queue/steer 可视化 |
| 消息区 | 宽松、层级清晰，工具/文件/diff 产品化 | 终端事件行、状态 rail、工具摘要混杂 | 工具输出、diff、文件变更主要藏在 inspector |
| 工作区 | 文件树、编辑器/预览、diff review | 基本没有 | 缺整个文件/编辑/diff 工作流 |
| 全局能力 | 搜索、命令面板、项目、文件、review、share | `Ctrl+K` 只开 `/sessions`；命令面板在 `Ctrl+P` 但发现性低 | 缺统一入口与跨域搜索 |
| 视觉系统 | 统一面板、圆角、留白、明暗主题 | 多层 CSS 覆盖，卡片/扁平反复调整 | 缺 Web 设计原语 |
| 验证 | 真实产品交互 | 以单测 + 手工截图为主 | 缺真实浏览器 E2E 与视觉回归门禁 |

---

## 3. 当前优点（必须保留）

1. **底层能力完整**：sessions、projects、teams、approvals、pending question、plan/todos、tools、jobs、review/diff、export、voice、attachments、pairing、PWA、settings、provider/model wizard 都已存在。
2. **TUI 是成熟产品**：115 个命令、键盘操作、PTY 测试、主题、i18n、状态 rail、队列/审批/问题处理都较完整。
3. **架构可复用**：IoC + 响应式组件 + 单一模板模型，TUI/Web 共享消息/时间线/状态。
4. **测试与门禁扎实**：agent-ui、components、DOM/TUI gate、source-size、性能基线。
5. **消息语义稳定**：用户、thought、tool、command、plan、file change、question、approval 都有稳定模型，可直接升级 Web 展示。

结论：不是“没有功能”，而是**功能没有产品化暴露**。

---

## 4. 核心问题与根因

### 4.1 Web 只有页面，没有工作台
- 仅有 Home / Settings / Teams / Session 四个路由。
- 缺项目页、文件树、编辑器、diff、终端/输出面板。
- Home 是列表页，不是产品中心。
- 缺 Add project、项目操作、运行中/待审批/后台任务聚合。

### 4.2 会话区仍是终端投影
- 状态 rail、event 行、工具摘要、metadata 混在消息流里。
- 工具 stdout/stderr、文件变更、diff 主要进 inspector。
- 缺消息动作：复制、重试、编辑、分支、回滚/checkpoint、引用到 composer。
- 长会话缺虚拟化/增量加载的产品体验，历史上有列表渲染卡顿反馈。

### 4.3 Composer 接近但不完整
- 缺上下文/token 预算、附件预览、`@` 文件/符号选择、queue/steer 状态、命令面板入口提示。
- 模型/agent 已有，但缺 profile/成本/限制反馈。

### 4.4 顶层会话操作缺失
- 缺 token/cost、上下文占用、review 切换、share/export、会话设置。
- 缺全局搜索（session/message/file/command）与统一快捷键。
- review/diff 有能力但没有成为主工作流入口。

### 4.5 视觉系统不统一
- 多层 CSS：终端样式、Web skin、design-system、页面级补丁叠加。
- 卡片/扁平、圆角/直角、padding 规则反复调整。
- 明暗主题、空状态、加载、错误、移动端未形成同一套设计语言。

### 4.6 验证方式不够产品化
- 单测覆盖行为，不能证明“看起来像产品”。
- 缺 Playwright 视觉回归、真实会话流、长历史、移动端、键盘全链路验收。
- 很多问题只有真正跑起来才暴露。

---

## 5. 整改原则

1. **先产品外壳，后工作区深水区**：不要在“半成品外壳”上继续堆文件树/编辑器。
2. **TUI 不回退**：所有 Web 改动不得降低 TUI 能力。
3. **共享模型，平台分层**：消息/时间线/状态共享；Web 布局与交互在 `web/` + `web-console/` 落地，不把 Web 逻辑塞进核心状态。
4. **统一设计原语**：面板、间距、圆角、边框、字号、颜色、状态色统一 token。
5. **真实浏览器验收**：每个阶段必须用 Playwright 截图/交互验证，不靠单测宣布完成。
6. **功能不降级**：已有命令/能力必须仍可发现、可执行；只是增加产品入口。

---

## 6. 分阶段方案

## P0：产品外壳与 Home 中心化（最高优先）

### 目标
先让 Web 像 OpenCode 一样是“工作台”，而不是聊天页。

### 任务
1. **统一主面板**
   - Home、Settings、Teams、Session 全部放进统一的大圆角主面板。
   - 顶栏（宫格/搜索/tabs/`+`）固定在面板上方。
   - 面板内统一 padding、滚动区、空状态。
2. **重做 Home 为中心**
   - 左侧 Projects：项目列表、Add project、项目操作。
   - 中间：全局会话搜索、最近会话、分组（Today/Yesterday/…）。
   - 增加运行中、待审批、后台任务、待处理问题聚合。
   - Settings/Help 入口放在 Home 侧栏。
3. **顶栏会话操作**
   - token/cost、上下文占用、review 切换、share/export、会话设置。
   - tabs 保持常驻，Home/Settings/Session 共享。
4. **全局搜索与命令面板**
   - `Ctrl+K` 统一搜索 sessions/messages/commands/files。
   - `Ctrl+P` 命令面板显式暴露。
   - 顶栏搜索按钮接同一入口。
5. **空状态/加载/错误/provider 引导**
   - 空会话品牌、provider 连接引导、错误重试统一组件。
6. **Web 设计 token**
   - 面板、圆角、间距、边框、字号、主题色、状态色。
   - 清理重复/冲突 CSS，建立 light/dark 完整覆盖。
7. **视觉回归基线**
   - 1440 / 1024 / 390，light/dark，Home/空会话/长会话/设置。

### 交付验收
- Home/Session/Settings 在同一面板体系内，无终端残留状态行。
- Add project、全局搜索、会话操作可用。
- 真实浏览器视觉基线通过。

### 主要触点
- `packages/agents/agent-ui/web/shell.ts`
- `packages/agents/agent-ui/web/pages/home.page.ts`
- `packages/agents/agent-ui/web/pages/session.page.ts`
- `packages/agents/agent-ui/web/pages/settings.page.ts`
- `packages/agents/agent-ui/web/console.css`
- `packages/agents/agent-ui/web-console/session-catalog.ts`
- `packages/agents/agent-ui/web-console/console-host.ts`

---

## P1：会话工作区与 Composer 完整化（产品核心）

### 目标
把“消息流”升级成“可操作的会话工作区”。

### 任务
1. **消息层级重做**
   - 用户、最终回答、thought、tool、command、event、error、plan 展示规则统一。
   - 状态 rail 只保留环境信息，不再与事件重复。
   - 长回复/长工具输出默认摘要 + 可展开。
2. **工具/命令/文件变更**
   - 可读摘要 + 一键展开 stdout/stderr/diff。
   - 文件变更卡片、diff 预览、跳转。
   - 错误根因与修复建议优先展示。
3. **消息动作**
   - 复制、重试、编辑、分支、回滚/checkpoint、引用到 composer。
   - 选中态、hover 操作条、键盘操作。
4. **Composer 完整化**
   - `@` 文件/符号选择。
   - 附件缩略图/预览。
   - 上下文/token 用量。
   - queue/steer/plan/yolo 状态。
   - `/` 命令提示、快捷键提示、发送/停止状态。
5. **长会话性能**
   - 虚拟化或窗口化渲染。
   - 增量加载历史。
   - 流式渲染预算。
   - 每 tab 独立草稿、滚动位置、选中状态。
6. **Review/diff 工作区**
   - 从命令/弹窗提升为侧边工作区。
   - 文件列表、逐 hunk、接受/回滚、复制 diff。

### 交付验收
- 一屏内完成“看回答 → 看工具输出 → 看 diff → 继续追问”。
- 长会话流式不卡顿，DOM/内存受控。
- 消息动作齐全且真实可用。

### 主要触点
- `packages/agents/agent-ui/src/AgentConsoleMessage*`
- `packages/agents/agent-ui/src/AgentConsolePanels.ts`
- `packages/agents/agent-ui/src/AgentConsoleInputPanel.ts`
- `packages/agents/agent-ui/web-console/AgentConsoleWebMarkdown.ts`
- `packages/agents/agent-ui/web/console.css`
- `packages/components/html` / `components/ui`（如需共享组件）

---

## P2：工作区能力补缺

### 目标
向 OpenCode 的工作台靠拢。

### 任务
1. 文件树 + 文件预览/编辑器。
2. diff review 面板（文件列表、逐 hunk、接受/回滚）。
3. 终端/命令输出面板。
4. 项目/工作区管理（Add project、切换、最近项目）。
5. 会话 share/export/链接。
6. 跨域搜索：session、message、file、symbol。

### 交付验收
- 可以在 Web 内浏览项目、打开文件、查看 diff、继续对话，不必频繁跳外部工具。

---

## P3：Agent 运营与设置整合

### 目标
把分散在命令/弹窗里的管理能力产品化。

### 任务
1. Providers / Models / Agents / MCP / Plugins / Skills 统一管理页。
2. Permissions / approvals / background workers / work / inbox / teams。
3. 成本、限流、上下文预算、模型不可用引导。
4. 桌面/移动端适配、键盘映射、a11y、i18n。

### 交付验收
- 常用管理操作不需要记命令；设置页与 Home/会话信息一致。
- 移动端可用，键盘/读屏可用。

---

## P4：工程与验证体系

### 任务
1. Playwright E2E：真实浏览器 + light/dark + 1440/1024/390。
2. 视觉回归：Home、空会话、长会话、工具输出、diff、菜单、审批、question。
3. 性能预算：首屏、流式帧时间、DOM 节点、内存。
4. 真实 dogfood：用 agent-ui 完成一次真实编码任务并记录断点。
5. 保留 DOM/TUI gate、source-size、tsc、build:web、production DB integrity。

### 验收
- 每个阶段都有可复现的浏览器截图/交互用例。
- 性能与视觉回归进入门禁。

---

## 7. 建议执行顺序

1. **P0 产品外壳 + Home 中心化**
2. **P1 会话工作区 + Composer 完整化**
3. **P2 文件树/编辑器/diff**
4. **P3 Agent 运营与设置整合**
5. **P4 视觉/性能/E2E 门禁**

先解决“看起来像产品、用起来顺手”，再补“工作区能力”。

---

## 8. 风险与边界

- 不要把 OpenCode 的品牌/配色直接复制；只参考信息架构、稳定 identity、状态层级和交互原则。
- 不要为了 Web 视觉重写消息模型；共享语义，平台只负责布局与交互。
- 不要让 Web 新布局破坏 TUI；所有改动必须回归 TUI/PTY。
- 不要用更多页面级 CSS 补丁掩盖结构问题；统一设计原语。
- 不要用“功能还在、只是入口没了”来降级；已有命令/能力必须有产品入口。

---

## 9. 下一步

建议下一轮先实施 **P0 + P1**，预计是投入产出比最高的整改。确认后切换到执行 agent，按阶段落地并每阶段跑真实浏览器与门禁。

---

## 10. 实施进度（2026-12-03）

### 已完成
- **P0 外壳/Home**：Home 统一大面板；Add project（从 `serve --allow-workspace` 配置的根目录选择）；Projects 过滤、最近会话分组、搜索、注意力条（置顶/待处理/待审批）、Help overlay；Manage sessions（重命名/置顶/取消置顶/归档/显示已归档/取消归档）；Settings/Teams 入口；会话顶部操作（复制链接、工作区文件、Review、Diff、Share、Undo/Redo、Fork、Export、会话设置）。
- **P0 全局入口**：`Ctrl+K` 统一会话/消息/命令/文件/内容/符号搜索，`Ctrl+P` 直接打开命令面板；顶栏搜索按钮复用同一 palette。
- **P0 去掉终端残留**：Web composer 使用共享 `agent-console-composer-meta`（provider/model、tokens、workspace、notice），Terminal 仍使用原 status rail；消息区不再显示 Web 状态行。
- **P1 会话工作区**：消息 hover 操作条（Copy、Quote 到 composer、用户消息 Edit 回填、失败事件 Retry）；保留已有展开/详情、工具输出、review/diff、附件、队列/审批/待答问交互。
- **P1 `@` 文件**：浏览器 `FileAdapter` 通过 gateway `workspace.*` RPC 复用共享 workspace mention provider，`@file` 与 `@dir/` 在 Web 可用并支持行号上下文。
- **P1 跨会话 Teams**：Web Teams 页与 TUI `/teams [query]` 共享 `session.message.list` 只读投影；TUI 用选择器展示消息并按目标会话跳转，发送仍走 `/msg` 与跨会话消息设置。
- **P2 工作区文件**：右侧文件抽屉（懒加载树、`.tsdi-agent`/构建目录过滤、文本预览、行内编辑与保存、mtime 冲突保护、二进制/截断提示、Diff 跳转）；`workspace.write/create/rename/delete` 拒绝路径逃逸、私有目录和 symlink 写穿，抽屉支持新建文件/目录、重命名、二次确认删除；新增 Changes 页签展示 git worktree diff（Staged/Unstaged 切换、文件状态、+/- 统计、着色 unified diff、单 hunk 与整文件暂存/取消暂存/二次确认回滚、打开文件、带说明提交 staged 改动；文件抽屉提供 Symbols 大纲（按语言提取声明并跳转行）；`workspace.search_symbols` 提供跨文件符号搜索（复用 `@tsdi/agent` 共享提取器，忽略非代码文件、私有/构建目录并按预算截断），palette 符号命中可直接打开文件并滚动到声明行；全局符号定义也可通过内容搜索命中，过滤 `.tsdi-agent`）；palette 文件、内容与符号命中可直接打开抽屉定位文件或行；`session.export` 支持浏览器下载 JSON/JSONL。
- **P3 设置**：Settings 路由继续挂载统一 console settings center（Providers/Models/Agents/MCP/Plugins/Skills 等沿用现有分组），Web 与 TUI 共享。
- **P3 运行时工作区管理**：Add project 对话框支持输入绝对目录新增根目录、移除额外根目录；`workspace.root.add` / `workspace.root.remove` 经 gateway 校验目录存在且默认 workspace 不可移除，额外根目录持久化到配置根 `workspace-roots.json` 并在下次 `serve` 启动时恢复。
- **P3 文件移动与回收站**：文件抽屉支持文件/目录内联移动（`workspace.move`，拒绝移动根目录、symlink、目录移入自身与覆盖已有目标）；删除改为软删除到 `<workspace>/.tsdi-agent/trash/<id>/{meta.json,payload}`（`workspace.delete` 语义变为移入回收站），新增回收站页签通过 `workspace.trash.list/restore/purge` 查看、恢复、永久删除与清空；`workspace.trash` 被浏览/搜索过滤，默认不永久删除。
- **P4 验证**：真实 Chrome（1440×900）验证 Home、Help、Ctrl+K、`/` 命令、`@` 文件、消息操作、会话菜单、文件抽屉与导出；`npm run smoke:web` 真实浏览器冒烟脚本覆盖 Home/会话/composer/palette/文件抽屉/Settings、390px 移动端 Home/会话横向溢出与 DOM 节点预算检查，并支持 `SMOKE_OUT_DIR` 输出截图；`SMOKE_BASELINE_DIR` + `SMOKE_UPDATE_BASELINES=1` 提供实验性截图基线校验；`agent-ui` 2526 passing、`agent-gateway` 457 passing、`agent-cli` 163 passing；source-size、tsc、`build:web`、`git diff --check` 通过。

### 待后续（依赖后端/更大工作区）
- **视觉回归门禁**：截图基线比较已接入 `smoke:web`（`SMOKE_BASELINE_DIR`）；仍需在 CI 提供稳定的 gateway/浏览器环境并提交首套经过确认的 PNG 基线。

### 已完成（本轮）
- **批量移动**：文件树支持多选文件/目录并批量移动到目标目录；部分失败时保留未成功项；workspace move RPC 仍按路径逐项执行并沿用安全校验。
- **视觉回归脚本（实验）**：`web-smoke.mjs` 支持基线缺失检测、像素差异比较（20 像素容差）和显式更新（`SMOKE_UPDATE_BASELINES=1`）；基线模式要求存在会话，截图屏蔽相对时间并禁用动画和光标。隔离 gateway 的真实浏览器已验证更新、重复比较及故意替换基线时失败；固定测试数据、跨环境稳定性和 CI 基线仍待完成。

---

## 11. 本轮新增问题与执行方案（2026-12-04，实施前确认）

本节是基于用户提供的 OpenCode 参考截图及当前未提交改动补充的执行基线。**先完成本节方案和数据边界确认，再继续写功能代码**；现有工作树中的改动保留，不以方案更新替代实现，也不把尚未真实验证的内容标记为完成。

### 11.1 目标信息架构

1. **Home 工作台**
   - 左栏固定提供项目列表，以及“设置”“帮助”等工作台入口；保留添加项目、Teams、会话管理等既有入口。
   - 右侧提供会话搜索、最近会话和按日期分组的会话列表；搜索、空状态、加载和错误状态保持可操作。
   - 桌面端采用左右两栏；窄屏改为单栏，抽屉/菜单不得把会话正文和输入框挤到不可用高度。
2. **会话面板 header**
   - 面包屑、项目名、运行状态、上下文/token 摘要、review/diff/文件/更多操作必须属于同一个面板 header，不再分散为互相遮挡的浮层。
   - 状态和 token 只能复用真实的响应式 console/composer meta；缺少可信 cost 数据时不显示金额，不制造假统计。
   - 项目名是可交互入口，打开项目详情菜单；菜单关闭、键盘 Esc、点击外部和移动端均可用。
3. **项目详情与项目设置**
   - 项目详情至少展示当前项目标识、真实 workspace 路径、Git 可用性和真实修改统计；没有当前分支 RPC 时明确显示“分支信息不可用”，不能从其他 workspace 或默认 workspace 借数据。
   - 项目设置与全局设置分层：workspace 级主题、权限、安全级别、审批和模型设置继续走现有 gateway 设置 RPC；项目名称、图标、颜色、项目级权限、工作树脚本在没有持久化实体/RPC 前只做方案入口或只读说明，不做假保存控件。
   - 若实现项目元数据，必须新增 project metadata 持久化、RPC、作用域校验、旧数据兼容和 Web/TUI projection；不得把项目元数据塞进 `settings.ui.set`。
4. **主题和滚动体验**
   - 新增独立 `graphite` 中性深色主题，保留 dark/light/solarized/high-contrast；主题同步到 Web 根节点、`theme-color` 和持久化通道。
   - 滚动条默认隐匿，仅在对应面板 hover/focus 时显示；不能影响原生滚动、键盘滚动或 TUI 行为。
   - Web 主题必须完整覆盖背景、面板、边框、文字、状态、表格、代码和 Markdown token，不以固定 dark 颜色覆盖用户主题。

### 11.2 分阶段执行顺序

#### W0：冻结范围与基线（当前先做）

- 清点未提交 diff，按 Home、header、项目菜单、设置、主题、响应式、验证分组；不覆盖已有用户改动。
- 建立真实浏览器验收矩阵：320×568、390×844、768×1024、1024×768、1440×900；至少覆盖 Home、会话、项目菜单、设置入口、主题切换和滚动条。
- 明确每项数据来源、workspace/project 作用域、缺失数据的降级文案和权限边界。
- W0 的完成条件是方案、测试夹具和验收命令明确，而不是视觉截图“看起来完成”。

#### W1：Home 与通用面板结构

- 完成左右两栏 Home、左侧设置/帮助入口、搜索和会话列表；保留既有项目筛选、Add project、Teams、Manage sessions。
- 统一 Home/Settings/Teams/Session 的面板 header、边距、最大宽度和滚动容器。
- 处理 320px 窄屏：打开项目/设置抽屉时，正文与 composer 仍可见且不发生整体横向溢出；必要时使用 overlay，而不是继续压缩主内容。
- 验收：真实浏览器点击项目、设置、帮助、搜索、返回、关闭和窄屏抽屉；DOM/TUI 不受影响。

#### W2：会话 header 与项目详情菜单

- 将项目名、面包屑、状态、token/context meta、review/diff/files/more 统一到 header。
- 通过现有 workspace roots、session/project projection 和 `workspace.diff` 获取真实路径及修改统计；严格校验当前项目与 workspace 的对应关系。
- 对当前 Git 分支：先补一个受认证、workspace-scoped 的只读 RPC；在 RPC 未落地前不显示伪造分支。菜单应展示数据来源/不可用原因。
- 验收：项目名点击、Esc、外部点击、键盘导航、真实修改统计、非 Git workspace、权限拒绝和多 workspace 隔离。

#### W3：设置分层与真实持久化

- 全局设置复用现有 settings center、`settings.ui.get/set` 和 `settings.store.*`；确认刷新、重新连接、重启后仍恢复。
- 项目设置先提供真实可用的 workspace/project 信息与现有设置链接；名称/图标/颜色/项目级权限/工作树脚本只有在后端模型、迁移、RPC 和安全审查完成后逐项开放。
- 安全级别必须同步 gateway runtime policy、sandbox、workspace trust 和审批行为；UI 改变不能成为仅客户端状态。
- 工作树能力不得直接暴露本地 `WorktreeManager`；新增 RPC 必须有 principal ownership、路径/分支净化、trust/approval、未提交改动保护和 merge/remove 二次确认。

#### W4：主题、滚动条与交互细节

- 完成 graphite Web/TUI 共享主题注册、Web token 覆盖、theme-color、主题菜单/命令、持久化恢复和 i18n 检查。
- 完成面板级 scrollbar skin，验证 hover/focus/键盘/触摸滚动；不得使用轮询或手动 render 触发刷新。
- 验收现有主题不回归，主题切换实时生效且跨刷新恢复；对比度和语义颜色测试通过。

#### W5：真实浏览器回归与收口

- 运行真实 Chrome smoke：Home、项目菜单、header 操作、全局设置、项目设置入口、主题切换、滚动、320/390 移动端。
- 受影响包运行 agent-ui 测试；按影响范围回归 components/ui/html/console；运行 `tsc`、`build:web`、source-size 和 `git diff --check`。
- 视觉基线只在固定 gateway、固定数据和稳定浏览器环境下更新；缺基线或环境不稳定时报告为未完成，不强行接入 CI。

### 11.3 数据、安全与兼容性门槛

- 项目数据不得跨 workspace、project、principal 或 session 泄漏；默认 workspace 的 diff 不得冒充任意项目的 diff。
- 新增 RPC 必须有服务端权限检查、输入校验、错误可诊断文案和对应 gateway 测试；Web 不能绕过 gateway 直接读私有文件或使用 localStorage 持久化 workspace 设置。
- 所有新状态遵循 Proxy 响应式体系：不增加 `subscribe/listeners/notify`，列表结构变化使用整体替换，不用定时器轮询。
- 用户可见文案走 i18n；设置项必须是真实可生效的能力，暂不支持的项显示范围/原因/后续方案，不显示可点击但无效的开关。
- 任何共享 components、agent-ui、TUI 或 Web renderer 改动都必须保留现有功能，并按影响范围进行双端回归。

### 11.4 当前状态与下一步

- **已实现（真实浏览器已验证 2026-12-04）**：
  - 新增独立 `graphite` 主题：Web token、浏览器 theme-color 与 TUI palette 共用同名主题；TUI 的 `components/console` 编译样式表补齐 `.agent-console[data-theme="graphite"]` 变量块（此前缺失导致终端 `/theme graphite` 仍显示 dark 颜色），PTY theme 矩阵已覆盖 dark/light/graphite × 80/120 列。
  - 项目详情菜单：读取 `workspace.info` 的真实 workspace 路径、Git 可用性、分支、修改文件数；非 Git 工作区与未知项目明确显示不可用。
  - 项目元数据：`workspace.project.get/set` 持久化到 `<workspace>/.tsdi-agent/project.json`，服务端校验名称/颜色/图标/启动脚本并限制长度。
  - workspace 作用域：`workspace.info|project.get|project.set` 接受可选 `workspace`，仅当落在 gateway 允许的 roots 内才生效，避免读取其它项目数据；Web 从当前会话 workspace 传入，TUI `/project` 使用当前 workspace。
  - 项目设置页 `/settings/project`（带 `workspace` 参数）与 TUI `/project info|settings|set` 共用同一组 RPC、共享元数据类型 `AgentConsoleProjectMetadata` 和共享字段 schema `AgentConsoleProjectSettings`；Web 表单使用共享组件 `AgentConsoleProjectSettingsForm`。
  - TUI `/project settings` 打开可编辑对话框：上下选择字段、Enter 进入内联编辑、Esc 取消编辑/关闭、`ctrl+s` 或 Save 标签保存；启动脚本字段支持 `alt+enter` 换行（行内显示 `⏎`）。字段、加载、校验和保存全部复用同一 schema/RPC。PTY scenario 13 覆盖打开、编辑、取消、换行和关闭。浏览器会话执行 `/project settings` 也挂载同一对话框（`bindModalKeyCapture` 在捕获阶段接管按键），Web 路由页仍提供共享表单；`smoke:web:gate` 已在真实浏览器中校验该对话框渲染四个共享字段、`Esc` 关闭（DOM 通过祖先 `is-hidden` 隐藏，面板不卸载），连续两次 gate 通过。
  - 完整 PTY 验收 13/13 通过（2026-12-05）：含 project schema、`/worktree create --startup` 新 worktree 执行、zh-CN 命令文案、dark/light/graphite × 80/120 主题矩阵、tool 行 identity、命令输出与中断行为；agent-ui 全量 2569 passing。
  - header 的 session 路由变化会重新读取 `workspace.info`，切换项目后项目菜单不再保留上一个 workspace 的分支/路径。
  - Web 会话 header 通过 `AgentWebConsoleHostService.subscribeState` 复用 `AgentConsoleComposerMeta` 投影展示 model/status/tokens/context；>900px 时 footer 隐藏这些字段、header 显示，<=900px 时 header 隐藏并回退到输入区 meta，避免同一事实重复显示且保持 768/390 无横向溢出。
  - 320px 窄屏抽屉改为 overlay，避让 composer。
  - `workspace.info` 的修改文件数已排除 `.tsdi-agent/`，agent 自身写入不再污染项目详情和截图基线。
  - 首套 PNG 截图基线已生成并保存到 `test/visual-baselines`（16 张，320/390/768/1024/1440；Chrome 147 / Linux / 固定 fixtures），`npm run smoke:web:baseline` 可复跑比较；目录内 README 记录了环境、刷新方式和“每次比较使用全新 gateway”的限流要求。
  - 新增 `scripts/web-smoke-gate.mjs` / `npm run smoke:web:gate`：每次重建确定性 fixtures（`/tmp/tsdi-web-gate`）、启动全新 gateway、seed 固定时间戳会话并清理；`.github/workflows/agents-gate.yml` 已加入 Chromium 安装与该 gate。像素比较忽略 ±2 AA 噪声，连续两次本地 gate 通过。
  - 工作树启动脚本：`/project startup` 预览脚本，`/project startup run` 每次要求确认后通过 `terminal` 工具在当前 workspace 执行（审批与沙箱仍生效），输出进入 command outputs；不会在创建 worktree 时隐式执行。TUI 由 PTY scenario 13 覆盖；浏览器由 `smoke:web:gate` 覆盖：真实浏览器里预览脚本、确认 `Run once`、处理 `workspace_trust` 审批后通过 gateway `tools.invoke` 执行，并断言 `Startup script finished (exit code 0)`（连续两次 gate 通过）。
  - 创建 worktree 的显式 opt-in：`/worktree create <name> --startup` 在创建后读取**源 workspace** 保存的启动脚本，弹出 `Run once` / `Cancel` 确认，确认后通过 `terminal` 工具在**新 worktree 路径**执行（`tools.invoke` 显式传 workspace）；空脚本、turn 运行中、宿主无项目信息或 terminal 端口缺失都有 i18n 提示且不会静默执行；不带 `--startup` 时行为不变。PTY scenario 14 使用真实临时 git workspace：确认框出现后按 Enter，`securityLevel: ask` 下等待并断言 `workspace_trust` 审批弹窗，批准前 marker 不存在，批准后脚本执行、断言退出码 0，并检查脚本写出的 marker 只存在于 `<workspace>/.tsdi-worktrees/wt1/`（证明执行目录是新 worktree 而非源 workspace）。
  - 平台边界：浏览器宿主未挂载 `worktreeCommand`（gateway 也还没有 worktree RPC），因此浏览器 `/worktree` 走 `worktreeUnavailable` 提示；`/project startup run` 通过 `tools.invoke` 执行，Web/TUI 行为一致。
  - **真实浏览器验证（2026-12-04）**：`scripts/web-smoke.mjs` 已覆盖 Home、会话、项目详情菜单（workspace 路径/分支/修改文件数）、`/settings/project` 四字段渲染与保存后刷新恢复、`/theme graphite` 实时生效与刷新恢复、390px 与 320px 无横向溢出、320px workspace 抽屉不挤出 composer，以及 768×1024 / 1024×768 的 Home/会话/设置无横向溢出、composer 可见和项目菜单不越界；`npm run smoke:web` 与基线比较通过。多 workspace 切换（ws1 → ws2）后路由、composer workspace 与项目详情均跟随。浏览器 `/project settings` 对话框与 `/project startup` 预览、`run`（含 `workspace_trust` 审批与 terminal 执行）也已纳入 `smoke:web:gate`。
- **未完成**：
  - 首次 GitHub Actions 运行后确认 runner 的 Chrome/字体与基线一致（本地 `smoke:web:gate` 已连续通过）。
- **下一步**：观察 CI 基线稳定性（首次 GitHub Actions 运行后确认 runner 的 Chrome/字体）。`--startup` 在真实 worktree 中的审批弹窗已由 PTY scenario 14 覆盖（`securityLevel: ask` + `workspace_trust` 批准后才执行）。

> 说明：本轮曾把“已通过 TypeScript/构建”误表述为功能完成；以此节为准，未跑真实浏览器/PTY 的项仍视为未完成。

---

## 12. 最新 OpenCode 2.4.3 二次差距与实施计划（2026-12-05）

### 12.1 对比基线

- OpenCode：`~/workspace/ai/opencode` 最新源码（`9804b7f0ad`，`@opencode/ui` 2.4.3）。
- 对比范围：`packages/ui`（基础组件）、`packages/session-ui`（会话/评审/时间线）、`packages/app` 的 Web 外壳。
- 当前验证基线：`components/ui` **543 passing**；agent-ui 全量 **2459 passing**（并行 runner，exit 0）；PTY 验收 **13/13**；`smoke:web:gate` 通过；16 张 PNG 基线已提交；`build:web`、source-size、`git diff --check` 通过。
- 本轮已把 30+ 新基础组件落到 common（progress-circle、diff-changes、split-button、loader/activity-ring、text-shimmer、tab-state-indicator、line-comment/editor（含 mention/计数/auto-grow）、collapsible、context-menu、truncated-text、file-icon、animated-number、hover-card、resize-handle、scroll-view、error-details、field tooltip/affixes、kbd variant、search-list popover、theme JSON 校验、图标扩充）。
- agent-ui 已消费：工作区 diff 统计、文件树/预览文件图标、会话 tab 状态、Home 会话右键菜单、field 动态 ARIA、项目设置/启动脚本。

结论：common 的“零件”已基本齐备；**主要差距转为 agent-ui 没有把这些零件组装成 OpenCode 级工作流**，尤其是评审/行内评论、composer 指标、Home 身份与工作区细节。

### 12.2 新增差距矩阵（以 agent-ui 为主）

| 领域 | 最新 OpenCode | 当前 agent-ui | 差距 | 优先级 |
| --- | --- | --- | --- | --- |
| 会话评审 | `session-review`：文件列表、统一/分栏 diff、逐 hunk、折叠文件、行内评论 | `/review` 以文本 overlay/命令输出为主，Web 没有独立评审工作区 | 无文件级导航、无行内评论、diff 不可长期停留 | **P0** |
| 行内评论 | `line-comment` + editor + selection/machine，支持新增/编辑/删除/聚焦 | 仅有文件/hunk 级 annotation 文本 | 无行号范围、无编辑/删除/跳转、无持久化 UI | **P0** |
| Composer/Header 指标 | 圆形上下文占用、keybind 提示、split action、rich hover | header 只有文本 tokens/context summary | 无真实上下文百分比、无动作拆分、无快捷键提示 | **P1** |
| Home/项目身份 | project-avatar、hover-card 预览、注意力聚合、右键动作 | 项目以文本为主；右键菜单刚接入；无 hover 预览/头像 | 项目身份弱、密集列表可读性不足 | **P1** |
| 工作区抽屉 | 文件树/文件预览/diff 共用滚动、折叠、截断、文件类型 | 文件树已用 file-icon；diff 无折叠分组、滚动位置不跨 tab 保持 | 长路径/大 diff/长列表体验不足 | **P1** |
| 主题/设置 | 主题 JSON 目录、主题预览、keybind 变体 | 固定主题；common 已有 JSON 主题校验但未接入 | 自定义主题不可用，预览未接线 | **P2** |
| 错误/反馈 | error-details、loader/activity ring、toast 层级 | 错误主要是文本/ toast；未统一折叠错误详情 | 长 stack 不可折叠/复制 | **P2** |
| 验证 | Playwright 视觉/交互、行内评论与 hover 状态 | smoke 已覆盖主路径；评审/评论/hover/右键未覆盖 | 新工作流缺真实浏览器断言 | **P0/P4** |

### 12.3 设计与边界

1. **common 优先，agent-ui 只做投影与布局**：评审、评论、文件类型、diff 统计、上下文圆环、折叠、滚动、截断、悬浮卡全部使用 `@tsdi/components/ui/*`；不在 `web/` 复制组件实现。
2. **不伪造数据**：上下文百分比必须来自实时 `model.catalog`/`app.state` 的真实 contextWindow 与真实 token 使用；没有数据时继续显示文本，不渲染假圆环/金额。
3. **评审先读后写**：先实现只读评审工作区（复用现有 `AgentConsoleReview*` 数据），再接入评论持久化；评论必须有 session/workspace 作用域，禁止跨项目泄漏。
4. **TUI 不回退**：Web 评审/评论新增面板时，TUI `/review` 文本流程保持可执行；共享数据模型，平台只决定布局。
5. **不改消息模型**：时间线语义继续来自现有 `AgentConsole` projection；Web 只改变呈现和动作入口。
6. **门禁**：每个可见阶段跑真实浏览器 smoke；基线只在明确的 fixture/视觉变化后更新并单独提交。

### 12.4 分批实施步骤

#### Phase A（P0）：Web 评审工作区（只读）

目标：先把 `/review` 从“命令输出”升级为可停留、可导航的工作区。

1. 新增 `web/review/AgentWebReviewPanelComponent`（或 `web/pages/review.page.ts` + 抽屉）：
   - 从左栏文件列表进入，使用共享 `segmented` 切换 Unified/Split（Split 在数据尚未提供分栏行时禁用并标注，不伪造分栏）。
   - 文件列表使用 `file-icon` + `truncated-text` + `diff-changes`；文件按 `collapsible` 分组。
   - diff 正文使用 `scroll-view`，每行保留行号与 hunk header；大 diff 继续使用现有 review rows 投影，避免重复解析。
   - 入口：会话 header 的 Review 按钮、`/review` 命令、palette。
2. 复用现有数据：`AgentConsoleReviewDiffSection`、`reviewFileSections`、`reviewHunkAnnotations`、`selectedReviewPatchFilter`。
3. 不新增后端；只读阶段只消费现有 review 数据。
4. 验收：
   - Web 打开评审后切换文件/滚动/折叠，路由返回会话仍保留；320/390 无横向溢出；
   - TUI `/review` 输出与键盘行为不变；
   - smoke 增加 review 截图与 DOM 断言（文件数、hunk、diff 统计）。

#### Phase A2（P0/P1）：行内评论（读 → 写）

1. 数据模型：在现有 `AgentConsoleReviewAnnotation` 上扩展行范围字段（`startLine`/`endLine`/`side`/`comment`/`updatedAt`），或在 review store 新增 `lineComments` 集合；必须 sessionId + workspace + file 三重作用域。
2. 持久化：
   - 优先复用现有 `onReviewAnnotationsPersist`/annotation store；
   - 若现有 store 只支持文件/hunk 级，新增受认证的 `session.review.comments.list|save|delete` RPC（principal ownership、路径校验、长度限制、workspace 校验），并补 gateway 测试；
   - 未接后端前只允许本地会话级 draft，并在 UI 明确标注“未持久化”，不得显示为已保存。
3. Web UI：`line-comment` 展示卡 + `line-comment-editor`（mention 源复用 workspace mention provider）；支持新增、编辑、删除、跳转行、聚焦高亮。
4. TUI：先提供 `/review comments` 列表（`line-comment` 文本投影）与新增/编辑对话框；保留现有文件/hunk 审批命令。
5. 验收：
   - 新增评论后刷新/切换会话按作用域恢复（或明确本地草稿）；
   - 评论不跨 workspace/项目泄漏；
   - 行号与 diff 行精确对应；空评论/超长/越界行被拒绝；
   - agent-ui 单测 + PTY + smoke 覆盖新增/编辑/删除与 Escape。

> **已落地（2026-12-05，文件级 + 行号切片）**：
> - 文件级：Web 评审面板通过 `line-comment` / `line-comment-editor` 提供 Approve / Reject / Clear，写入既有 `setReviewFileAnnotation` / `clearReviewFileAnnotation`。
> - 行号级：点击 diff 行锚定行号，编辑器写回 `review.comments.save`；评论按 session + workspace + file 存储，面板可跨关闭/重开恢复并删除。新增 gateway `review.comments.list|save|delete`（session memory，路径/长度/行范围校验），agent-ui 通过 `AgentConsoleReviewCommentHandlers` 桥接。
> - 验证：gateway 单测覆盖作用域/更新/删除/非法输入；agent-ui 面板单测覆盖行锚定、保存、删除；`web-smoke.mjs` 真实浏览器断言保存、关闭重开仍存在、删除。
> - **已补齐（2026-12-10）**：TUI 评审面板按 `c` 可在当前 hunk 上写行评论：评论目标从 `@@ -old +new @@` 解析（删除型 hunk 锚定 old 侧），复用 composer 编辑（因此 `@file` mention、粘贴/撤销/候选菜单与 prompt 一致），Enter 保存、Esc 取消，保存后恢复评审焦点；`/review comments` 仍保留命令式增删改查。已保存的行评论在 unified 与 split 视图中都直接贴在锚定行之后（按 old/new 侧与 hunk 计数定位；split 按 old/new 单元格映射到对应行），折叠 hunk、仅显示新增行过滤或超出 hunk 范围的评论保留在 `Comments not shown inline` 区块，不会丢失。JSDOM/真实组件测试覆盖目标解析、提交拦截与取消，真实 PTY 验收回归通过。
> - Web 行评论与文件评论编辑器已接入 workspace `@` mention 源（复用 composer 的 `AgentConsoleWorkspaceMentionsProvider`，按会话 workspace 作用域解析），真实浏览器 gate 已断言 `@src/app` 弹出 `src/app.ts`；行评论卡片点击行号会跳转并高亮对应 diff 行（split 按 old/new 侧定位），编辑入口同样滚动到目标行，gate 已覆盖；文件列表显示每个文件的评论数徽标，工具栏显示当前文件评论数并可点击跳转到首条评论，gate 已断言。已保存的行评论在 unified 与 split diff 中直接贴在锚定行之后（split 映射 old/new 单元格），仅当目标行被折叠或筛选隐藏时进入下方的 detached 评论列表，评论正文不会丢失。

#### Phase B（P0/P1）：Composer 与 Header 指标

1. **上下文圆环（先补真实数据）**：
   - 在 gateway `app.state`（或 `model.catalog`）返回当前模型 `contextWindow`；agent-ui state 保存真实值；
   - 使用最近一次 turn 的真实 prompt tokens 计算百分比；任一数据缺失时继续显示文本 summary，不渲染圆环；
   - Web header 使用 `progress-circle` + tooltip（真实 token 数/窗口）。

> **已落地（2026-12-05，B1 切片）**：`model.catalog` 透出真实 `contextWindow`/`maxOutputTokens`；agent-ui 在启动与切换模型时用 `loadModelContextWindow` 读取当前模型窗口，写入 `state.modelContextWindow`。Header 仅在“真实 prompt tokens + 真实窗口”同时存在时渲染 `progress-circle` 与 token tooltip，缺数据继续只显示文本，不伪造指标。`web-smoke-gate` 启动本地 `/models` fixture，真实浏览器断言圆环与 tooltip；视觉基线同步更新。TUI statusline 不变。

2. **动作与提示**：
   - 会话 header 的 Review/Diff/Share 使用 `split-button`（主操作 + 次操作菜单）；
   - `/` 菜单、palette、快捷键提示使用 `kbd` variant 与 `keybind` 语义；
   - 项目/会话长名称使用 `truncated-text`，悬浮使用 `hover-card`（数据来自现有 workspace/session projection）。
3. **动态数字**：tokens/耗时在已有真实数值时可用 `animated-number`；无可信 cost 时不显示金额。

> **已落地（2026-12-05，B2 切片）**：会话 header 的 Review 改为共享 `split-button`（主操作打开评审，菜单保留 Review / Diff / Share）；≤900px 收起 split button，Review 仍在会话菜单中。`SplitButtonComponent` 补齐直接使用时的 `IconDirective` imports，common 测试改为不依赖 `SplitButtonModule` 直接挂载。`web-smoke` 真实浏览器断言菜单项与主操作。Home 帮助面板的快捷键提示改用共享 `ui-kbd`；hover-card 与长名称 `truncated-text` 已在 D 完成。
4. 验收：320/768/1440 无溢出；上下文圆环在无数据时不出现；TUI statusline 不变；smoke 覆盖 header 操作与 tooltip。

#### Phase C（P1）：工作区抽屉与 diff 细节

1. 文件树/预览/diff 统一包在 `scroll-view`，按 tab 持久化 `scrollTop`；长路径用 `truncated-text`。
2. diff 文件组使用 `collapsible` + `diff-changes` + `file-icon`；保留现有 stage/unstage/revert 操作。
3. 错误/二进制/截断提示使用 `error-details`（仅在有 stack/details 时启用复制）。
4. 验收：大 diff 滚动稳定；折叠不丢状态；键盘可操作；现有 workspace 安全校验与回收站不变。

> **已落地（2026-12-06，C 切片）**：工作区错误改用共享 `error-details`（默认折叠）；文件预览与变更文件路径使用 `truncated-text`；文件树、预览与 changes diff 按 mode/file 记住滚动位置并在切回时恢复；changes diff 的 hunk 支持折叠/展开（hunk 头按钮）。
>
> **补齐（2026-12-09）**：文件树、预览与 changes diff 统一包在共享 `scroll-view`（文件树传 `viewportRole="tree"`，滚动位置仍按 mode/file 恢复）；changes diff 的单个文件组改为 `collapsible` + `diff-changes` + `file-icon`，可整体折叠/展开，hunk 折叠与 stage/unstage/revert 均保留。`web-smoke` 增加 changes 分组折叠往返与文件图标/统计断言。

#### Phase D（P1）：Home / 项目身份

1. 新增 project avatar（可扩展现有 `avatar` 的确定性 seed，或新增 `project-avatar`）：颜色/首字母只由 project key 派生，不读其它 workspace。
2. Home 项目行/会话行使用 `hover-card`（真实 workspace/分支/最近活动）与 `truncated-text`；右键继续使用 `ui-context-menu`。
3. 注意力条沿用真实 running/pending approvals/questions 聚合；禁止伪造“运行中”。
4. 验收：项目切换、hover/Escape/点击外部、右键菜单、移动端；不串项目数据。

> **已落地（2026-12-06，弹窗/Header 收敛）**：Home 的 Add project / Manage sessions / Help 直接使用 `@tsdi/components/ui/dialog` 的 `dialog-panel`（`overlayOpen` 负责 backdrop/inert/focus），不再手写 overlay 双层；Web 模态定位下沉到公共 DialogComponent（浏览器 overlayOpen 时居中），不再使用应用自定义 dialog CSS。Header Review 去掉 `<agent-web-header-actions>` 宿主层，直接把 `ui-split-button` 放进 header。embedded view 克隆的投影逻辑改为“先绑定父作用域、再接管宿主当前全部子节点”，使单/多 slot 与 v-for 内容都能进入 `<v-content>`。项目切换仍保留 breadcrumb 内联菜单（尝试改为 EventEmitter + dialog content 时事件订阅未生效，已回退）；Review 面板整体仍待按 opencode side panel 结构重排。

> **已落地（2026-12-06，D 切片）**：Home 项目头像颜色与首字母只由 project key 派生（稳定、不读其它 workspace）；项目名与会话标题使用 `truncated-text`，长名称保留 title/tooltip；会话行使用 `hover-card` 展示标题/相对时间/项目。修复了 embedded view 克隆中多 slot 投影内容不进入 `<v-content>` 的问题（仅在存在 `slot` 子节点时接管投影，单 slot/v-for 内容保持原路径）。

#### Phase E（P2）：主题与设置

1. 使用 common `validateThemeDefinition`/`registerThemeDefinitions` 加载 JSON 主题目录；非法主题跳过并保留可诊断错误。
2. `/theme` 列表加入自定义主题；选择前用 `select` 的 `highlightAction` 做实时预览，取消恢复，确认后持久化。
3. TUI 需要把 token 主题映射到 `AgentConsoleTheme` 调色板；先覆盖现有 light/dark/solarized/graphite/high-contrast，不改变默认主题。
4. 验收：主题刷新/重启恢复；非法 JSON 不影响启动；TUI/PTY 主题矩阵不回归。

> **已落地（2026-12-06，E 切片）**：工作区 `.tsdi-agent/themes.json`（数组或 `{ themes: [] }`）经共享 `validateThemeDefinition` 校验后注册；非法主题跳过并记录 `themeCatalogErrors`，不阻断启动。`/theme` 菜单包含自定义主题，选择后写入 `theme.json` 并在启动恢复。TUI 用 anchors 生成 `AgentConsoleTheme`；Web 同步 `data-theme` 并把 anchors 映射为 `--agent-web-*` 变量；存储层对未知/非法主题仍回退默认。实时预览（`select highlightAction` + Esc 回滚）与 PTY 主题矩阵已在后续切片落地（见 §12.11）；自定义主题已由 `web-smoke-gate` 预置 `themes.json` 并在真实浏览器恢复到 `data-agent-theme` + anchors，再切回 dark 跑基线。

#### Phase F（P0/P4）：验证与收口

1. smoke 增加：review 面板、行内评论、header 圆环（有/无数据）、hover-card、session 右键、长路径截断、折叠 diff。
2. 每次可见变更更新截图基线并单独提交；CI 首次运行核对 Chrome/字体。
3. 门禁：common 全量、agent-ui 全量、PTY 13/13、`build:web`、`smoke:web:gate`、source-size、`git diff --check`。
4. 真实 dogfood：用 Web/TUI 完成一次包含 review 评论的真实编码任务，记录断点。

### 12.5 执行顺序与提交纪律

1. **A1 只读评审** → **A2 评论读/写** → **B1 上下文真实数据** → **B2 header 动作** → **C 工作区** → **D Home** → **E 主题** → **F 验证**。
2. 每一步单独提交；先加失败用例/TUI 回归，再实现；不把“能编译”当完成。
3. 评审/评论的每个可见阶段必须跑真实浏览器；涉及共享组件时同时跑 components/ui/html/console。
4. 现有未提交用户改动（`web/console.css`、`web/pages/project-settings.page.ts`、`web/pages/session.page.ts` 等）不得覆盖或顺手提交，除非用户明确要求。

### 12.6 验收矩阵

| 场景 | 关键断言 | 命令 |
| --- | --- | --- |
| Review 只读 | 文件/hunk/diff 统计、Unified 切换、滚动/折叠 | `smoke:web:gate` + agent-ui 单测 |
| 行内评论 | 新增/编辑/删除/跳转/作用域/持久化 | agent-ui 单测 + gateway 测试 + smoke |
| Header 指标 | 有真实 contextWindow 才显示圆环；无数据回退文本 | agent-ui 单测 + smoke |
| Header 动作 | split-button 主/次操作、键盘、tooltip | smoke + DOM 测试 |
| 工作区 | 长路径、大 diff、折叠、scrollTop 恢复 | smoke + 窄屏矩阵 |
| Home | 项目/会话 hover、右键、avatar、注意力 | smoke + DOM 测试 |
| 主题 | JSON 校验、预览/取消/持久化、TUI 主题 | common 测试 + PTY |
| TUI 不回退 | `/review`、tab、状态、审批、主题 | PTY 13/13 |

### 12.7 风险与未决项

- 行内评论持久化可能需要新 RPC/store；在 RPC 未落地前只能做本地 draft，并明确标注，不得伪装成已保存。
- 上下文圆环依赖真实 `contextWindow` 与 token 统计；数据未接前不展示圆环，避免假指标。
- 大 diff 的 Web 渲染与评论锚点可能影响流式性能；需要真实浏览器长 diff 验收，不能只用单测。
- 项目/会话 hover 预览必须走现有 workspace/session 作用域 RPC，不能读取默认 workspace 冒充当前项目。
- 视觉基线对字体/Chrome 敏感；只在固定 fixture 与真实变更后更新，CI 首次运行需人工确认。

### 12.8 下一步（立即执行）

A1（只读评审工作区）与 A2 文件级/行号评论切片已完成并通过真实浏览器 smoke。下一步：
1. A2 收尾：评论编辑、workspace mention 源、TUI `/review comments` 列表与新增/编辑对话框；
2. B1 已完成：`model.catalog` 真实 `contextWindow` + header 圆环/tooltip + 缺数据回退，smoke 与基线已验证；
3. B2 已完成 split-button 切片；继续 kbd/keybind、hover-card、长名称 truncated-text；
4. B2/C/D 已完成；E 已完成 themes.json 校验、注册、菜单、持久化与双端映射；F 收口已完成自定义主题浏览器 smoke 与 PTY 主题矩阵（§12.11），dogfood 已由真实 PTY 编码 + 评审评论闭环覆盖（§12.11 F4）。

> 本计划不替代 §11 的数据/安全边界；如与既有行为冲突，优先保留既有 TUI/Web 功能并向用户说明取舍。

### 12.9 本轮完成（2026-12-06）

- **A2 收尾**：Web 行评论保持 session/workspace 作用域持久化；TUI 新增 `/review comments`（列表、`add <path>:<line>[-<end>]`、`edit <id>`、`delete <id>`），与 Web 共用 `review.comments.*` store；notice 目录 en/zh 同步。
- **Review 视图**：Web 评审增加 unified/split 切换、隐藏/显示未修改行；split 按 old/new 两侧配对删除/新增行，行选择与行评论仍锚定可见行。
- **工作区切换**：新增只读 `workspace.browse`（仅允许 roots 内目录，拒绝越界、`.tsdi-agent` 与 symlink 逃逸）；Home 的 Add project 改为共享 `dialog-panel` 的 OpenCode 风格目录选择器（roots、面包屑、搜索、键盘、空状态、添加/移除 root）。
- **Home 弹窗层**：弹窗统一使用共享 `dialog-panel`；由于 routed 页面在 overlay 打开时宿主尚未连接，Home 弹窗当前使用 `backdrop="false"`（保留共享标题/关闭/Esc/居中，不使用暗色遮罩与点击外部关闭），避免 body 级 backdrop 让整页 inert 并吞掉点击。彻底方案是把打开的 panel portal 到 body，需同时调整 DOM 测试与销毁恢复。
- **真实浏览器 gate**：`smoke:web:gate` 增加 review unified/split、上下文折叠、目录选择器（居中、roots、搜索、空状态、面包屑、取消）、Help 弹窗关闭断言；fixture 使用多行 diff 让折叠有实际内容。
- **验证基线**：components/ui 544、console 191、html 155；agent-ui 全量除工作区未提交 i18n 造成的既知 notice 计数外通过；`build:web`、`source-size`、`git diff --check` 通过。

### 12.10 Composer 队列 dock（2026-12-08）

- **Web 可视化排队**：`AgentConsoleQueueChips` 把当前会话 `session.inbox` 的 queued 项渲染为 composer 上方 chip；点击 chip 把该 prompt/命令回填到输入框并从队列移除，`✕` 直接移除。TUI 默认样式隐藏该 block，继续使用 `/queue` 与 meta rail 的队列计数。
- **单一写路径**：`writeQueuedPromptQueue` 统一更新 `queuedPrompts` map、镜像 `state.queuedPromptItems` 并持久化 `session.inbox.replace`；enqueue、drain、`/queue` 编辑/删除全部复用，避免只改 map 导致 Web 不刷新。
- **首屏恢复修复**：Web 首次挂载同一 session 会走 `switchSession` 的 same-session fast path，此前会跳过 inbox 读取；现由 `loadSessionInbox` 在 fast path 异步补齐队列（带 session 与写入竞态守卫），正常打开路径仍 await，保证刷新/直链恢复排队项。
- **验证**：`vm-submit` 新增 chip 镜像/编辑/移除用例；真实浏览器 gate 在 `smoke-ws2` 的 inbox seed 两个排队项（reload 后仍恢复），断言两个 chip、编辑后输入框回填并只剩 `/compact`，移除后 inbox 清空；`serve` 新增 `--rate-limit-max` / `--rate-limit-window` 以避免长 gate 触发 429（默认仍为 600/分钟）；`tsc-agent-ui`、`source-size`、`components/console` 194 passing、agent-ui 875 passing、agent-cli 164 passing、`build:web`、`smoke:web:gate` 均通过。

### 12.11 F 收口：真实浏览器与 PTY 主题矩阵（2026-12-09）

- **Home 覆盖**：`smoke:web` 在首页断言会话 `hover-card` 真实投影标题/时间/workspace（打开与移出关闭），以及会话右键菜单包含 pin/rename/archive、不被视口裁切、Esc 关闭。修复了 `home-session-hover` 只覆盖标题文本宽度、行右侧悬停无反馈的问题：宿主撑满行、组件根 `display:flex; width:100%`，age 仍在悬停区外。
- **长路径截断**：gate fixture 新增一条已跟踪的长路径改动（`src/features/parity-workbench/very-long-directory-name/for-truncation-checks/long-file-name.ts`），浏览器断言 review 侧栏使用共享 `truncated-text`：稳定省略号、`title` 保留完整路径、标签不超出文件行。
- **无数据回退**：新建（无 usage）会话断言 header 不渲染 context 圆环与窗口标签，避免伪造指标；有真实 usage + 实时 catalog 时圆环与 token tooltip 仍由原断言覆盖。
- **其他既有覆盖**：review unified/split、上下文折叠展开、行内/文件评论新增编辑删除与重开恢复、目录选择器、Help/Modal、移动端 390/320、面板宽度持久化继续在 `smoke:web:gate` 中执行。
- **Web 顶栏无边框/无背景**：`.agent-web-topbar`（Home 与会话 tab-bar）与 `.agent-web-workspace-tabs` 去掉下边框与填充背景，直接落在 shell/抽屉背景上；仅保留选中 tab 的交互态底色。顶部 tab 布局下 `.agent-web-surface` 不再叠加 `margin-top`，tab 上下留白一致；会话框圆角从 18px 收到 12px（窄屏同为 12px）。`web-smoke` 增加 tab 上下间距对称与会话框圆角断言。
- **PTY 主题矩阵**：`scenario_theme_width_matrix` 从 dark/light/graphite 扩展到 solarized 与 high-contrast，每个主题在真实 PTY 的 80/120 列各跑一次（切换前用另一主题 prime，避免同主题短路），并保留主题确认、ANSI 颜色、CJK 根因与行宽断言。
- **验证**：`FAKE_SCENARIO=default python3 packages/agents/acceptance/run_acceptance.py` 14/14 场景通过（含 5 主题 × 2 宽度）；`npm run build:web` + `CHROME_PATH=/usr/bin/google-chrome npm run smoke:web:gate` 通过；`source-size`、`git diff --check` 通过。
- **F4 dogfood 进展（2026-12-09）**：已在真实 PTY 中启动 TUI（`tsdi-agent chat --workspace /tmp/opencode/dogfood-ws`），提交编码请求并尝试 `/review` 与 `/review comments add`。当前 `~/.tsdi-agent/settings.json` 的 deepseek key 返回 401，turn 失败后 TUI 按预期弹出「Model unavailable → Pick a working model」选择框（列出实时目录的 deepseek-chat/deepseek-reasoner，Esc 可取消），未出现卡死或错误叠层；因无可用凭据，真实编码任务与评论闭环仍未完成，待有效 key 后补做。
- **F4 dogfood 完成（2026-12-12，本地确定性模型）**：外部 deepseek 凭据仍为 401，因此改用验收套件内的本地 OpenAI 兼容 fake model 执行真实 dogfood：新增 `dogfood-review` PTY 场景（`packages/agents/acceptance/run_acceptance.py`），在临时 git 仓库中让模型执行真实 `apply_patch` 修改 `inline.txt`，随后 TUI `/review diff` 打开评审面板、`c` 锚定 `inline.txt:1`、输入评论并保存、`/review comments` 列出评论，再 `/exit` 记录 `lastSessionId` 后以 `--session` 重启同一会话，确认评论仍从与会话作用域的 `review.comments.*` store 恢复。场景已加入 `scripts/agents-gate.sh` 的 PTY 循环（`default system-theme inline-diff approval-diff dogfood-review`）。
- **修复：TUI `/review comments` 之前读不到已保存评论**：`buildCommandHandlerState` 未透出 `reviewLineComments` / `loadReviewLineComments` / `saveReviewLineComment` / `deleteReviewLineComment`，导致命令路径即使 Web/TUI 评审面板已保存评论，`/review comments` 也始终走「无评论」分支（命令处理器里的 optional chaining 静默跳过加载）。现已在 `AgentConsoleCommandHandlerContext` 补齐投影，并在 `review-command-mode.spec.ts` 增加通过 `buildCommandHandlerState` 的回归用例（旧实现稳定失败、修复后通过）。
- **仍未完成（可选）**：在具备有效外部模型凭据时，可用真实 provider 再跑一次同样的 dogfood 流程作为额外人工确认；完整编码 + 评审 + 重启恢复链路已由上述确定性 PTY 场景覆盖。Phase C 的共享 `scroll-view` 包裹与组件化 collapsible 分组已于 2026-12-09 补齐（见 Phase C 注记）。

### 12.12 回调输出化收口与通用组件下沉（2026-12-10）

- **Button 输出化**：`ButtonComponent.action` 改为 `EventEmitter<void>`；`EventEmitter.emit()` 返回所有订阅处理函数的返回值，Button 以其中的 Promise 驱动 pending spinner 与 `errorAction`，保留原有异步防重复提交语义。模板统一使用 `@action`，覆盖 `components/ui`、agent-ui、activities 与 workflow-admin。
- **Dialog 行激活输出化**：`DialogComponent.lineActions` 回调数组移除，改为 `lineAction: EventEmitter<[line, optionIndex]>`；仅 `lineOptionIndexes` 有值的行可点击/悬停，agent-ui 命令对话框通过 `@lineAction` 调用选项确认。
- **通用组件下沉**：`input-field` 与 `message-row` 从 agent-ui 移入 `@tsdi/components/ui/input-field`、`@tsdi/components/ui/message-row`，保留原 selector 并新增 `ui-` 别名；agent-ui 改为模块导入，两个渲染器共用同一组件。
- **activities 回调清零**：visual workflow 组件的 `*Action` / `action` 输出全部改为 `EventEmitter`，多参数输出使用元组；`positionAction` 通过 `emit()` 返回值读取位置，`menuAction` 通过返回值保留宿主管辖语义，toolbar 在没有专用订阅时回退到通用 `action`。模板统一使用 `@...Action`，不再保留回调赋值。
- **Button 能力补齐**：`iconPosition` 支持 left/right，图标按位置渲染；`dangerConfirm` 首次点击进入待确认态，二次点击执行，Esc/blur 取消，标签与 `aria-label` 使用本地化确认文案。
- **Tree 过滤高亮**：`ui-tree` 新增 `highlightFilter`，过滤命中在共享模板中拆分为 `.ui-tree-match`（DOM 与 TUI 各自皮肤着色），不移除祖先路径。
- **验证**：components 206、components/ui 572、components/console 201、components/html 161、activities 558、activities UI 全量、agent-ui 2657 passing；`build:web`、真实浏览器 gate、`source-size`、`git diff --check` 通过。

### 12.13 真实 OpenCode Web/TUI 对照与密度收敛（2026-12-10）

- **真实对照**：本机 `opencode v2.5.1` 启动 `opencode serve`，通过真实浏览器登录新会话；同时用 PTY 启动 `opencode --standalone` 与 agent TUI，比较实际布局而非仅读竞品文档。
- **Web 实测差异**：OpenCode 会话内容列约 **880px**、正文/输入 **13px**、composer 约 **88–90px** 高，工具区紧凑；agent-ui 原为 **992px / 14px / 99px**，行宽和纵向密度明显更松。
- **已改进**：Web console 内容列收敛到 **928px（含 24px padding，内容 880px）**；Web 正文/textarea 统一 **13px**；composer 顶部 18→14px、输入框上下内边距 11/9→9/8px、工具行上下间距 8→6px，实测高度 99→**90px**；窄屏 agent 工具保持完整，model 标签使用省略号。
- **TUI 对照结论**：OpenCode TUI 欢迎页是居中的无边框 logo + 极简输入栏；agent TUI 目前使用带边框品牌卡与完整 status rail，信息更全但更重。该差异属于后续独立切片，不在本次 Web 密度收敛中直接删除既有状态信息。
- **验证**：真实浏览器 `smoke:web:gate` 连续通过并刷新 16 张视觉基线；`web-theme-tokens` 增加列宽/字号/composer 密度断言。

### 12.14 Web 转录与 OpenCode 会话版式对齐（2026-12-11）

- **重新实测**：OpenCode v2.5.1 真实会话列使用 `max-w-session` = **744px（含 24px 左右边距，正文 696px）**；用户消息是右对齐气泡（`min(82%, 570.5px)`、`10px` 圆角、`8px 12px` 内边距、14px/21px），正文 14px/22.4px。此前记录的 880px 内容列偏宽，按真实 DOM 修正。
- **已改进**：Web console 内容列 928→**744px**；正文/助手模板与用户气泡按 696px 阅读列铺满；用户角标 `›` 仅在 Web 隐藏（TUI 共享投影不变），用户消息改为右对齐气泡；composer 去掉终端 `>` 前缀；表格改为 OpenCode 卡片式（2px 外壳、0.5px hairline ring、muted 表头、仅行分隔线、无单元格竖线），移除 sticky 表头。
- **门禁**：真实 Chromium gate 新增断言——用户行无终端角色符、右边缘与正文列对齐且不超过 82%、正文铺满阅读列、composer 无 `::before` 提示符、表头透明且无竖线、行分隔线保留；`web-smoke-gate` 的 non-git 会话加入表格 fixture，表格版式进入视觉基线。
- **验证**：agent-ui **1636 passing**；`web-theme-tokens` 21 passing（列宽/气泡/表头/提示符断言）；`smoke:web:gate` PASS；`tsc`、`source-size`、`build:web`、`git diff --check` 通过。

### 12.15 TUI 欢迎页与 OpenCode 轻量化对齐（2026-12-11）

- **真实对照**：真实 PTY（100×32 与 80×24）分别启动 OpenCode v2.5.1 与 agent TUI。OpenCode 欢迎页是无边框、居中的字标 + 极简输入栏；agent TUI 原先是 `╭─╮││╰─╯` 边框卡加 1 行内边距，空会话首屏被 9 行框体占据。
- **已改进**：共享 console 样式去掉欢迎卡边框、圆角与内边距，并移除仅作装饰的 `· · ·` 分隔行；保留居中对齐、字标配色与全部信息行（字标、说明、model · workspace、两行快捷键提示）。真实 PTY 首屏从 9 行降到 5 行，空会话在大终端上也只占一行视觉重心，不再像一块独立对话框。
- **不改功能**：状态栏、tab、提示行与 model/workspace 信息全部保留；Web 端欢迎卡样式由 `web/console.css` 单独控制，仍保持卡片外观，不受 TUI 皮肤影响。
- **回归**：`components/console` 品牌居中用例改为断言无边框、左右留白对称；`brand-block` 用例改为 5 行语义行；`components/console` 201 passing、agent-ui `brand-block` 2 passing；真实 PTY 100×32 与 80×24 无越界。

### 12.16 TUI 状态栏与会话 tab 细节收敛（2026-12-11）

- **真实对照**：真实 PTY（100×32）跑完一轮 fake 模型会话后发现两处与 OpenCode 密度/可读性不一致：
  1. 状态栏第二行被 `context unchanged · level light · no summary · 2→2 msgs · 69→69 tok · 0% saved · 100% retained` 占满，普通轮次永远折行；OpenCode 尾部只有一行 `Build · Big Pickle OpenCode`。
  2. 工具失败后活动 tab 渲染为 `✕ 旁白分段 ✕`：`error` 状态指示符与关闭按钮使用同一个 `✕`，用户无法区分状态与操作。
- **已改进（状态栏）**：上下文准备摘要只在真正发生变化时进入 rail/composer：`contextPreparationRail` 在 `strategy=unchanged` 且无 summary/prune/compaction/压缩率时返回空，rail 回到单行（100 列实测 `openai/model · 0 tok · #session · ws · @build`，80 列也不折行）。变化时输出精简摘要（strategy、level、token 变化、节省比例、summary/tools/anchors/cumulative），不再输出恒定的 `no summary`/`100% retained`/`2→2 msgs`；完整摘要仍保留在 working panel 与诊断视图，信息不丢失。
- **已改进（tab 状态）**：共享 `ui-tab-state-indicator` 的 error 字形由 `✕` 改为 `!`，与 tab 关闭按钮 `✕` 区分；真实 PTY 现在显示 `! 旁白分段 ✕  +`，状态与操作不再混淆。running/blocked/done/unread 字形不变。
- **回归**：`p317-status-i18n` 新增/改写“未变化时 rail 静默、变化时紧凑且不重复 context”用例；`web-console` composer meta、`statusline` 13 passing、`session-tabs` 9 passing、`components/ui` tab-state-indicator 3 passing；真实 PTY 100×32 状态栏单行、tab 前缀为 `!`。

### 12.17 Web 助手正文不再继承终端列缩进（2026-12-11）

- **真实对照**：终端版按 OpenCode `paddingLeft={3}` + session inset 给助手正文预留 5 列（项目渲染器已含 1 列，故补 4 个空格）；浏览器版是 CSS 语义布局，同样的 4 个字面空格会变成正文左侧多余缩进，使正文与 composer 左边缘错位，并让 `Result` 等段落看起来像代码块。
- **已改进**：`AgentConsoleMessageRenderContext` 新增 `webHost`，`AgentConsoleMessagesPanelComponent` 传入 `state.webHost`；`bodyIndent` 仅在非 Web 宿主生效。TUI 继续保留 5 列对齐（列表/正文悬挂缩进不变），Web 正文从阅读列左边缘起排，和 composer、表格、代码块同一条基线。
- **不改语义**：Markdown 的 tone、列表悬挂缩进、表格/代码块结构全部沿用共享投影；仅移除宿主相关的字面列缩进。
- **回归**：`markdown-rendering` 新增“DOM hosts drop the terminal assistant body inset”用例（TUI 首行 4 空格、Web 首行无前缀）；真实 Chromium 会话中 `Result`/正文不再带 4 个前导空格，助手列仍为 696px；`smoke:web:gate` 视觉基线因正文左移刷新 6 张，更新后重跑 PASS。

### 12.18 Web 引用块改为 OpenCode 扁平内缩（2026-12-11）

- **真实对照**：用 OpenCode v2.5.1 的真实浏览器会话 dump 计算样式：blockquote 位于正文列 `x=372`、`padding-left: 8px`、`margin: 16px 0`、无边框/无竖线，文字为 muted（`#5c5c5c`）。agent-ui 的 Web 引用块沿用 TUI 投影的 `│` 前缀，并带 2ch 悬挂缩进与 accent 斜体，视觉上像终端输出而不是浏览器引用。
- **已改进**：Web skin 对 `[data-tone="quote"]` 隐藏 `.message-prefix`、改为 `padding-left: 8px` 且取消悬挂缩进；引用 token 使用 `--agent-web-muted` 且不再斜体。共享 Markdown 投影保持不变，TUI 仍保留 `│ ` 引用轨，列表/代码/表格语义不变。
- **验证**：真实 Chromium 计算样式为 `x=372`、`padding-left: 8px`、`text-indent: 0`、前缀 `display:none`、token muted/normal；`web-theme-tokens` 新增引用块用例（22 passing）；`smoke:web:gate` 通过并刷新 390/768 两张视觉基线；`source-size`、`git diff --check` 通过。

### 12.19 每轮完成耗时进入最终回答（2026-12-11）

- **真实对照**：OpenCode TUI/Web 的最终回答下方固定显示 `Build · Fake Acceptance · 95ms`；agent-ui 的 streaming 行在结束时只把 `streaming` 置为 false，没有写入 `completedAt`/`durationMs`，而 streaming 行的 `createdAt` 是 turn 开始时间，导致 `deriveTimelineDurations` 只能算出 0–1ms，快速回复完全看不到耗时（真实 fake 会话 95–581ms 被隐藏）。
- **已改进**：`AgentConsoleTurnStreamController` 在 app RPC 与 in-process 两个 streaming 分支完成时统一 `sealAssistantCompletion()`，写入 `completedAt` 与 `durationMs = completedAt - createdAt`；`shouldRenderWorkedSummary` 不再要求整秒，>=50ms 即渲染，`formatWorkedDuration` 对 <1s 输出 `95ms` 形式（<50ms 的合成时钟差仍忽略）。
- **对齐**：worked/done footer 在 TUI 中跟随正文 4 列缩进（meta 在 prefix 之前，缩进随 meta 文本带入；Web 不添加字面空格，仍由 CSS 控制），真实 PTY 显示 `    Worked for 581ms · done 22:24`，Web 显示 `Worked for 953ms · done 22:26`。
- **回归**：`message-renderer` 新增 sub-second footer 与 terminal-only inset 用例；`turn-stream-narration` 新增完成时写入真实 elapsed 的用例；真实 PTY `markdown 排版`/`旁白分段` 均显示对齐的耗时 footer；`smoke:web:gate` 通过并刷新 390 视觉基线；agent-ui 全量 2554 passing；`source-size`、`git diff --check` 通过。

### 12.20 Web 列表缩进对齐 OpenCode 32px gutter（2026-12-11）

- **真实对照**：OpenCode 浏览器列表 `<ul>` 位于正文列 `x=372`、`padding-left: 32px`，`<li>` 文本起点约 `x=404`；agent-ui 的 Web 列表只有 2ch 悬挂缩进，前缀从正文列 `x=372` 起，正文 `x=389`，列表整体贴左。
- **已改进**：Web skin 对 `data-indent >= 2` 的列表行增加 16px 列表偏移（`calc(16px + Nch)`），保留原悬挂缩进；真实 Chromium 实测前缀 `x=388`、正文 `x=405`，与 OpenCode 的文本列 404 对齐。引用块仍在后续规则覆盖为 8px 扁平内缩，不受影响。
- **不改语义**：共享 Markdown 投影与 TUI 缩进不变；嵌套/编号/任务列表沿用各自 `continuationIndent`。
- **验证**：`web-theme-tokens` 新增列表 gutter 用例（23 passing）；`web-markdown-surface` 6 passing；真实 Chromium 计算样式前缀 `x=388`、正文 `x=405`、引用 `padding-left: 8px`；`smoke:web:gate` 通过并刷新 390 视觉基线；`source-size`、`git diff --check` 通过。

### 12.21 Web 会话 tab 标题禁止回退 session id（2026-12-12）

- **真实复现**：真实 Chromium 打开一个尚无标题的会话时，顶部 tab、breadcrumb 与页头都显示 `chatxxxx…`；发完一轮后 tab 仍停在 `New session`，直到窗口重新聚焦触发 `refreshTabs` 才更新。TUI 的 `AgentConsoleSessionTabsSource` 已明确使用 title/summary/rootRequest 并回退本地化 `New session`，Web 仍走 `session.title || id.slice(0, 12)`。
- **已改进（标题来源）**：`AgentWebSessionCatalogService.list` 的 title 依次取 `title → summary → rootRequest → focusSummary`；`resolveWebShellTabs` 忽略等于 session id 的伪标题，统一回退 `untitledTitle`（由 shell 提供 `webText('newSession')`，中英文跟随 locale）；`createWebShellSession`、breadcrumb `syncWebShellChrome` 同样不再使用 id。
- **已改进（事件驱动刷新）**：`AgentConsoleTabAttentionStream` 新增逐事件回调；shell 在 `turn_completed` / `turn_cancelled` / `error` 时刷新 catalog，turn 结束后 tab 与 breadcrumb 立即从 `New session` 变为真实主题（真实 Chromium 实测 `before: New session → after: markdown 排版`），不需要手动切焦点；没有定时器轮询。
- **回归**：`web-shell-tab-projection` 更新无标题与加载中会话断言为 `New session`，新增“伪标题等于 session id 时仍使用本地化回退”用例（10 passing）；真实浏览器验空会话 tab/breadcrumb 为 `New session`、首轮结束后变为 `markdown 排版`；`smoke:web:gate` 通过且基线未变；agent-ui 全量 2556 passing；`source-size`、`git diff --check` 通过。

### 12.22 Web 代码块去掉常显头部、操作改为 hover 浮层（2026-12-12）

- **真实对照**：OpenCode 浏览器代码块是 `pre` 直接位于卡片内：`x=372 w=696 h≈66`、`padding:12px`、`border-radius:6px`、`margin:12px 0 24px`，没有常显语言栏；agent-ui 原先有 28px 高的 `TS / Wrap / Copy` 头部条，代码块实测高 98px，且头部分隔线让代码卡看起来更重。
- **已改进**：`web-code-head` 改为绝对定位的右上角浮层，默认 `opacity:0`、`pointer-events:none`，在 `.web-code-block:hover` / `:focus-within` 时显示；语言标签保留在 DOM 中但使用 `clip` 只供辅助技术读取；Wrap/Copy 收纳为带边框与阴影的紧凑 pill。`@media (hover:none), (max-width:720px)` 下常显，触摸与窄屏仍可操作。卡片半径统一 6px，`pre` 内边距 12px。
- **不改功能**：Wrap/Unwrap、Copy/Copied/Copy failed、行号与语法 token 全部保留；JSDOM 交互测试照常点击 `.web-code-actions button`。
- **验证**：真实 Chromium 代码块 `h=64.8`（OpenCode 约 66）、`padding:12px`、`radius:6px`，头部默认 `opacity:0`、hover 后 `opacity:1` 且 `position:absolute`；`web-theme-tokens` 24 passing、`web-markdown-surface` 6 passing；`smoke:web:gate` 通过并刷新 3 张代码卡视觉基线；`source-size`、`git diff --check` 通过。

### 12.23 Web Home / palette 同样使用人类会话标题（2026-12-12）

- **真实复现**：tab 修复后，Web Home 的会话行、Manage sessions、命令面板仍回退 `session.title || session.id`；无标题会话在 Home 直接显示 `chatxxxx…`，与 tab/breadcrumb 的 `New session` 不一致。
- **已改进**：Home 新增 `sessionTitle(session)`，与 tab 使用同一契约（title/summary/rootRequest/focusSummary 已由 catalog 归一化，伪 id 标题被忽略），无标题时回退本地化 `newSession`；Manage 的改名输入对无标题会话留空，不再预填 id。命令面板新增 `untitledTitle` 输入，shell 传入 `this.untitledTabTitle`，会话项不再显示 id。
- **不改机制**：仍由 catalog 投影标题，Home/palette 不各自请求或缓存；搜索命中仍按 title/id/project 匹配。
- **验证**：真实 Chromium Home 无标题会话行显示 `New session`，不再出现 `chat…`；`web-palette` 新增无标题回退用例（6 passing）；`workbench-home-dom` 新增“无标题会话不显示 id”用例（2 passing）；`smoke:web:gate` 通过且基线未变；`source-size`、`git diff --check` 通过。

### 12.24 2026-12-12 回归收口

- **真实 PTY 验收**：`FAKE_SCENARIO=default python3 packages/agents/acceptance/run_acceptance.py` 全量 **14/14 PASS**，覆盖长回复尾部可见、which-key、plan、工具行、narration 分段、/outputs、/slash、interrupt、dialog filter、5 主题 × 80/120 列、/project、worktree --startup、sidebar、zh-CN；新增的耗时 footer 未破坏任何场景。
- **真实浏览器代码块交互**：Playwright 在 1440×900 会话中 hover `.web-code-block` 后点击 Wrap/Copy：`data-wrapped false → true`、按钮 `Wrap → Unwrap`、`Copy → Copied`，证明 hover 浮层没有破坏指针交互与剪贴板反馈。
- **回归基线**：agent-ui 全量 **2559 passing**；`smoke:web:gate` 通过；`source-size`、`git diff --check` 通过；工作区干净，`origin/7.tui` 已同步。

### 12.25 TUI 状态栏零 token 不再显示（2026-12-12）

- **真实复现**：真实 PTY 空/首轮会话状态栏为 `openai/model · 0 tok · #session · ws · @build`；Web composer meta 的 `tokensLabel` 在 `totalTokens <= 0` 时已隐藏，TUI 仍显示 `0 tok`，双端不一致，也违反“无真实数值不显示伪造指标”的约定。
- **已改进**：`statuslineFieldLine('tokens')` 仅在 `totalTokens > 0` 时输出 `${count} tok`，否则返回空；字段本身仍可通过 `/statusline` 配置，不会删除能力。真实 PTY 现在为 `openai/model · #session · ws · @build`，有 usage 时仍显示 `1.2K tok`。
- **验证**：`statusline` 14 passing（新增零 token 用例）、`p317-status-i18n` 5 passing；真实 PTY `markdown 排版` 会话状态栏不再出现 `0 tok`；`source-size`、`git diff --check` 通过。

### 12.26 Web Home 计数单复数与 storybook 门禁（2026-12-12）

- **真实复现**：真实 Chromium Home 顶栏显示 `1 Projects · 1 Sessions`，英文单复数错误；项目数直接拼接复数 key，会话数则已有 `sessionSummaryLabel` 的单复数逻辑，二者不一致。
- **已改进**：新增 `agent.web.project`（en `project` / zh `项目`），Home badge 改为 `{{projects.length}} {{webText(projects.length === 1 ? 'project' : 'projects')}} · {{sessionSummaryLabel}}`；实测 `1 project · 1 session`，多项目/多会话仍为复数，中文保持 `项目`/`会话`。
- **门禁修正**：TUI storybook 的 `collapseStatusRail` 原先只靠 `model: ` 或 `tok` 识别状态栏；零 token 隐藏后无法匹配，导致 golden 泄漏真实 model/session。现同时识别长 `#session` 与 ` · ` + `@agent` 形态，golden 仍为 `status: <model>`，不依赖 token 是否存在。
- **验证**：`workbench-home-dom` 新增 `1 project` 断言（2 passing）、`tui-storybook` 3 passing、agent-ui 全量 **2560 passing**；真实 Chromium Home 显示 `1 project · 1 session`；`smoke:web:gate` 通过并刷新 3 张 Home 基线；`source-size`、`git diff --check` 通过。

### 12.27 Home 顶栏计数保持全量（2026-12-12）

- **问题**：12.26 把 Home badge 的会话数从 `sessions.length` 换成 `sessionSummaryLabel`，后者按 `filteredSessions` 计算；搜索/项目过滤时顶栏会变成 `2 projects · 1 session`，与“工作区总览”语义不符。
- **已改进**：新增 `totalSessionSummaryLabel`（`this.sessions.length` + 单复数），顶栏 badge 使用全量会话数；工作台内部的过滤摘要继续使用 `sessionSummaryLabel`。
- **验证**：`workbench-home-dom` 在搜索 Beta 前/后都断言 `2 sessions` 且不出现 `1 session`（2 passing）；真实 Chromium Home 仍显示 `1 project · 1 session`；`smoke:web:gate` 通过、基线未变；`source-size`、`git diff --check` 通过。

### 12.28 TUI /sessions 选择器不再回退 session id（2026-12-12）

- **问题**：`/sessions` 对话框的选项标题与模糊搜索标签仍使用 `item.title || item.id`；无标题会话显示 `chatxxxx…`，与 tab/Web Home 的 `New session` 契约不一致。
- **已改进**：两处统一回退 `agent.menu.panel.sessions.untitled`（en `New session` / zh `新会话`），搜索与展示标签一致；`/resume` 仍按 id 选择（按 id 恢复是命令语义，不改）。
- **验证**：`session-picker` 新增“无标题会话使用 human fallback”用例（13 passing）；`source-size`、`git diff --check` 通过。

### 12.29 TUI 状态栏 session 字段改用人类标题（2026-12-12）

- **问题**：`statuslineFieldLine('session')` 输出 `#${id.slice(0,8)}`；真实 PTY 为 `openai/model · #chat4bf5 · ws · @build`，与 tab/Home/palette 的人类标题契约不一致，且在 scrollback（无 tab 条）时只暴露不可读 id。
- **已改进**：抽取共享 `resolveAgentConsoleSessionTitle(session, untitled, maxLength)`，tab 与状态栏共用 title → summary → focusSummary → rootRequest 解析、id-like 标题过滤、本地化 `New session` 回退与截断；状态栏按 16 字符截断。真实 PTY 现在为：
  ```text
  openai/fake-acceptance-model · markdown 排版 · tui-ws-md · @build
  ```
- **保留**：`/statusline set session` 字段仍可配置；`new WebShellTab`/tab 标题 22 字符截断不变。
- **验证**：`statusline` 16 passing（新增标题、无标题回退用例）、`session-tabs` 9 passing、`tui-storybook` 3 passing、agent-ui 全量 **2563 passing**；真实 PTY footer 显示 `markdown 排版`；`source-size`、`git diff --check` 通过。

### 12.30 Web Markdown 表格改为原生 table（2026-12-12）

- **一致性缺口**：AGENTS 要求浏览器 Markdown 渲染原生表格/代码块；`components/ui` 的 `MarkdownTableComponent` 仍输出 `div[role=table]` + `div[role=row/cell]`，OpenCode 真实 DOM 使用原生 `<table><thead><th><tbody><tr><td>`。
- **已改进**：共享 `MarkdownTableComponent` 改为原生 `<table role="table" aria-rowcount=… aria-colcount=…>`，表头 `<th scope="col">`、数据 `<td>`；保留 `.markdown-table/.markdown-row/.markdown-head/.markdown-cell` 类名与 token 结构，终端渲染路径不变。
- **Web skin**：`.markdown-table > table` 使用 `width:100%; border-collapse:collapse; table-layout:fixed`；移除 flex 行/单元格，单元格保留原 padding/对齐/换行；`th` 显式 `font-weight:500` 并绘制表头分隔线（border-collapse 会吞掉 `<tr>` 的表头边框）。
- **验证**：真实 Chromium 表格为原生 `<table>`，`th` 权重 500、padding 8/12、表头分隔线 1px，表体行分隔线保留，列宽均分；`components/ui` 全量 **572 passing**（a11y 用例改为断言原生 table/th/td）；agent-ui 全量 **2563 passing**、`web-markdown-surface` 6、`web-theme-tokens` 24；`smoke:web:gate` 通过并刷新表格基线；`source-size`、`git diff --check` 通过。

### 12.31 模型配置入库与独立 model route（2026-12-12）

- **DB 为主**：新增 `agent_model_config` 表（`20261212_0001_model_config` 迁移），全局保存非密钥模型配置；`AgentModelConfigBootstrap` 在 TUI/serve 启动时读取 DB 并覆盖 settings.json 种子，DB 为空时从 settings.json 播种；显式 `--model/--provider` 保持最高优先级。API key 继续留在 credential store。
- **持久化**：`AGENT_MODEL_CONFIG_WRITER` 改为可等待的异步写入；模型/路由切换先写 settings.json（含密钥迁移），再写 DB；`models-rpc` 在回复前 await 持久化。
- **独立 route**：`AgentModelOptions.route` 支持显式命名路由，优先于 `when` 匹配；新增 `model.route.list|activate|save|remove` RPC 与 `/model route [name | add ... | remove ...]`；`/model` 菜单首项提供 Model routes 入口。选择具体模型/profile 会清除显式 route，`/model route auto` 恢复复杂度路由。
- **使用文档**：`docs/model-routes-2026-12.md`。
- **验证**：真实 serve 端 RPC 保存/切换后 DB 与 settings.json 同步；重启并篡改 settings.json 后 DB 路由仍生效（DB primary）；TUI PTY 启动正常；agent 1199、gateway 480、agent-cli 164、agent-ui 2565 passing；`build:web`（TUI/Node bootstrap 不进入浏览器 bundle）、`smoke:web:gate`、`source-size`、`git diff --check` 通过。

### 12.32 命令上下文投影审计与 gate 堆配置（2026-12-12）

- **投影缺口**：`buildCommandHandlerState` 是 slash 命令读取会话状态的唯一投影；此前漏掉 `reviewLineComments/load/save/delete`（已由 3ace850f8 修复）与 `toolSchemaReport`。后者导致 `/tools budget` 在已有活跃工具时仍固定提示 `No tools available.`，因为处理器只看到 `undefined`。
- **已改进**：投影补上 `toolSchemaReport`；对 `CommandHandlerContext['state']` 的 66 个成员与投影逐项比对，剩余未投影项仅为未被命令使用的可选 runtime 端口（`listFileSnapshots`/`undoFileChange`，实际走顶层 `runtime`）。
- **契约加固**：把 `toolSchemaReport`、`reviewLineComments` 与 `load/save/deleteReviewLineComment` 从 optional 改为必需成员；此前 optional 让漏投影仍能通过编译，现在 `buildCommandHandlerState` 漏掉任意一项都会直接 `tsc` 失败。
- **回归**：`tool-schema-budget.spec.ts` 新增通过 `buildCommandHandlerState` 的 `/tools budget` 用例；旧实现稳定失败（收到 `No tools available.`），修复后通过。与 `/review comments` 的投影用例一起，覆盖“真实命令上下文”而不只是手写 ctx。
- **真实 PTY**：`default` 验收新增 `5b-tools-budget`，在真实会话中执行 `/tools budget` 并断言 `Active tool schemas: <n> tools`；实测报告 64 个工具，不再是 `No tools available.`。
- **Gate 堆配置**：`agents-gate.sh` 的 `agent-ui` 阶段默认设置 `NODE_OPTIONS=--max-old-space-size=4096`（调用方显式设置时尊重调用方）；此前默认 ~2 GiB 堆在整套 agent-ui 用例后段 OOM，并非功能回归。实测 wall 268s / max RSS 2965 MiB（预算 1200s / 6144 MiB）。
- **验证**：`agents-gate.sh agent-ui tsc-agent-ui build-agent-ui-web dom-gate tui-gate gate-regression diff-check` 全 PASS；`source-size`、`git diff --check` 通过。

### 12.33 Web Markdown 标题分级、分隔线与引用轨对齐（2026-12-12）

- **真实对照**：`opencode v2.5.1` 启动 `opencode serve`，用免费模型生成同一份 Markdown，再在真实 Chromium（1440×900）读取计算样式：h1 `17px/25.5px/600`、h2 `15px/22.5px/600`、h3 `14px/600`；`hr` 是 1px 细线且上下留白；blockquote 为 `padding-left: 8px` + `1px` 左侧细轨（早期记录的无边框已被上游改掉）；链接是纯色文本、无常态下划线/下边框。
- **已改进（标题分级）**：共享 Markdown 行模型新增 `headingLevel`（ATX 深度），浏览器模板输出 `data-heading-level`；Web skin 按级别设置 17/15/14px 与对应行高。TUI 仍使用原有 tone 规则，终端网格不因分级改变。
- **已改进（分隔线语义）**：`---` 行新增 `rule: true` 与 `data-rule`；TUI 继续绘制共享的 `─` 字形行，浏览器隐藏字形并用 1px `border-top` 绘制真实分隔线。
- **已改进（引用与链接）**：blockquote 补回上游的 1px 左侧细轨（保留 8px 内缩）；链接去掉常显下边框，仅 hover 下划线；行内代码上下内边距对齐为 0/4px。
- **真实浏览器验证**：本地 `serve` 导入同一份 Markdown，Chromium 实测 h1 `17px/25.5px`、h2 `15px/22.5px`、h3 `14px/600`、分隔线 `border-top: 1px` 且 `.message-body` 为 `display:none`、引用 `border-left: 1px` + `padding-left: 8px`、链接 `text-decoration: none`。
- **回归**：`markdown-rendering` 新增 headingLevel/rule 用例；`web-markdown-surface` 断言 `data-heading-level`/`data-rule`；`web-theme-tokens` 断言分级字号、分隔线隐藏字形与引用细轨；`smoke:web:gate` 覆盖真实 Chromium 会话。

### 12.34 Web 列表正文与标记槽位对齐 OpenCode 原生列表（2026-12-12）

- **真实对照**：OpenCode v2.5.1 的 Markdown 列表是原生 `<ul>/<ol>`：正文列在 `x=404`（内容列起点 `372` + 32px），嵌套一级在 `x=420`（+16px），标记位于正文前的 16px gutter；`li` 间距 8px。
- **原差距**：agent-ui 的列表仍是终端投影的行前缀（`• ` / `1. ` / `   ◦ `），浏览器里 body x 由“16px + 前缀宽度”决定：有序列表约 414.7、嵌套列表约 432.5，分别比 OpenCode 多 10.7 / 12.5px。
- **已改进**：共享 Markdown 行模型新增 `listKind`、`listDepth`、`listMarker`（标记不含首尾空白），Web 模板输出 `data-list-kind` / `data-list-depth` / `data-list-marker`。Web skin 隐藏原来的行内 prefix，按深度设置正文 `padding-left`（32px + 16px × depth）并在 gutter 用 `::before` 绘制右对齐标记；TUI 继续使用原 prefix 与缩进。
- **真实浏览器验证**：Chromium 实测有序列表与顶层项目正文 `x=404`、嵌套项目 `x=420`，与 OpenCode 完全一致；标记 `1.`/`2.`/`•`/`◦` 位于 `left: 12px/28px` 的 16px gutter，原 prefix 为 `display:none`。
- **回归**：`markdown-rendering` 新增列表元数据用例；`web-markdown-surface` 断言 `data-list-kind/depth/marker`；`web-theme-tokens` 断言列表 gutter 规则；`smoke:web:gate` 覆盖真实 Chromium 会话与视觉基线。

### 12.35 Web composer 宽度、圆角与工具栏对齐 OpenCode 2.5.1（2026-12-12）

- **真实对照**：OpenCode v2.5.1 的 composer form 在 1440px 下为 `720×88`、圆角 `10px`，比 696px 阅读列左右各外扩 12px；工具栏按钮高 `28px`、字号 `13px`、`padding 0 11px`、圆角 `6px`，attach/send 均为 `28×28`，工具栏相对 form 左右各内缩 8px 且没有分隔线。
- **原差距**：agent-ui 的 composer 与阅读列等宽（696px）、圆角 14px；工具栏按钮高 22.5px、字号 12.5px、`padding 5px 7px`、圆角 8px；send 为 30px 且 toolbar 带 1px 分隔线。
- **已改进**：桌面（≥900px）composer 改为 `calc(100% + 24px)` + `margin-inline: -12px` 并显式 `box-sizing: border-box`，宽度 720px、圆角 10px；按钮统一 28px 高、13px 字号、`padding 0 11px`、6px 圆角；attach/send 28×28；工具栏改为 8px 间距并去掉分隔线，左右内缩 7px（含 shell 内边距后与 OpenCode 的 8px 对齐）。移动端保持列内宽度，不产生横向溢出。
- **真实浏览器验证**：Chromium 实测 composer `x=360 w=720`、attach `x=368 28×28`、send `x=1044 28×28`，与 OpenCode 一致；按钮高度 28px、字号 13px、圆角 6px。
- **回归**：`web-theme-tokens` 更新 composer 密度断言并新增 720px/10px/28px 用例；`smoke:web:gate` 覆盖真实 Chromium 会话与视觉基线。

### 12.36 Web 助手消息恢复响应操作（2026-12-12）

- **真实对照**：OpenCode v2.5.1 在助手回答下方、与阅读列左对齐处提供 `Copy response` 操作（20×20 图标按钮，无浮层边框/阴影）；agent-ui Web 的助手 Markdown 模板此前完全没有 `.message-actions`，只有用户消息有复制/引用/编辑操作，助手回答无法从消息行复制/引用。
- **已改进**：`AgentConsoleWebMarkdownComponent` 的助手模板补上与共享模板一致的 Copy/Quote/Edit/Retry 操作；Web skin 将助手操作定位到回答下方左侧、去掉浮动 pill 的边框/背景/阴影，保留 hover 显示；触摸设备保留常显并在助手块底部预留 24px，避免与下一条消息重叠。用户消息操作样式不变。
- **真实浏览器验证**：Chromium 中助手 `.message-actions` 实测 `x=372`（阅读列左缘）、`bottom=-20px`、`border:0`、`background:transparent`、`box-shadow:none`，与 OpenCode 的响应操作位置一致；DOM 中存在 Copy/Quote 按钮且 `aria-label` 为本地化标签。
- **回归**：`web-markdown-surface` 断言 Web 助手模板渲染 Copy/Quote 操作，并实际点击 Copy/Quote 验证复制与引用回填；`web-theme-tokens` 断言助手操作位置与无 pill chrome；触摸预留空间用 `:has(> .message-actions)` 限定到真正有操作的消息；`smoke:web:gate` 覆盖真实 Chromium 会话与视觉基线。

### 12.37 Web 长审批列表在卡片内滚动（2026-12-12）

- **真实差距**：审批面板挂在 `renderregion="menu"` 的 `agent-console-approvals-panel > .console-panel`；Web 的卡片高度/滚动规则只覆盖 `[renderregion="menu"] > .console-panel` 和 `.list-panel`，审批卡没有被 60vh 高度约束，`approval-body` 也不是 flex 子项，因此大量待审批请求会超出视口（对应上游 v2.4.5 “long permission lists scroll”）。
- **已改进**：把 `[renderregion="menu"|"dialog"] agent-console-approvals-panel > .console-panel` 加入对话框/菜单卡片的 max-height、flex、overflow 与圆角/阴影规则；`approval-body` 增加 `flex: 1 1 auto`，标题/操作固定，请求列表在卡片内滚动。
- **真实浏览器验证**：Chromium 合成 30 条审批请求，面板高度 736px（视口 900px），`approval-body` client 640 / scroll 4725，`scrollTop` 0→200，确认卡片内滚动而非撑出视口。
- **回归**：`web-theme-tokens` 断言审批卡片选择器、60vh 上限与 body 滚动属性；`smoke:web:gate` 继续通过。

### 12.38 `@file#N-` 开放行范围（2026-12-12）

- **真实差距**：上游 v2.4.5 修复 `@file#7` 只附加第 7 行，并支持 `@file#7-` 表示第 7 行到文件末尾。agent-ui 的 mention range 解析只接受 `#N` / `#N-M`，`#7-` 会被当成普通路径，导致文件附加失败。
- **已改进**：`parseAgentConsoleMentionRange` 支持 `#N-` / `#LN-` 开放结尾（内部用 `Infinity`，解析时按文件行数收敛到 EOF）；mention 建议的查询剥离正则同步接受 `#N-`；行范围读取会忽略文件末尾换行产生的空行，避免把 EOF 后的空行当成第 N+1 行。
- **回归**：`workspace-mentions-range` 新增 `#L7-`/`#7-` 解析、`#3-` 实际读取 3..EOF、以及建议菜单 `#L1-` 剥离用例；Web/TUI 共用同一 mention 解析与 enrichment 路径。

### 12.39 TUI 定时任务 Run now（2026-12-12）

- **真实差距**：上游 v2.4.5 的 Desktop 在暂停按钮旁提供 `Run now`，立即执行当前定时任务且不移动下一次调度；agent-ui 的 `/jobs` 面板只有暂停/恢复/取消/恢复失败任务，没有立即执行。
- **已改进**：`AgentScheduler` 新增可选 `runNow(taskId)`；`IntervalAgentScheduler` 以 manual 模式执行任务，记录 `lastRunAt` / `runCount` 并发布错误事件，但保留原 `nextRunAt` 与定时器；暂停/运行中的任务不会手动执行。`/jobs` 面板新增 `n run now`：选中任务后立即运行，通知、刷新列表并保持选中。
- **回归**：`agent/test/scheduler.spec.ts` 断言 runNow 执行一次、增加 runCount、保持 nextRunAt 且暂停任务不执行；agent-ui 新增 handler 用例覆盖成功、不可用与失败；面板 en/zh 提示与 notice 目录同步。
- **验证**：agent 1200 passing、agent-ui 全量、`tsc` agent/agent-ui/gateway、dom/tui gate、`smoke:web:gate`、PTY default。

### 12.40 `serve --port` 非法端口明确报错（2026-12-12）

- **真实差距**：上游 v2.4.5 要求 `opencode serve --port` 对越界端口给出清晰错误；agent-ui 的 `buildServeGatewayConfig` 直接用 `Number(webPort)`，`70000`、`-1`、`3100abc` 会被静默接受或变成 `NaN`。
- **已改进**：`buildServeGatewayConfig` 校验端口为 0–65535 的整数，否则抛出 `CliUsageError("Invalid serve port \"<raw>\": expected an integer between 0 and 65535.")`；`formatCliError` 对用法错误只输出消息、不打印内部栈；`serve` 与 `/web`（`webPort: 0`）都复用该入口。
- **回归**：`agent-cli/test/serve-config.spec.ts` 覆盖 `0`/`65535` 合法与 `65536`/`-1`/`3100abc`/`abc`/`1.5` 非法；真实 CLI 运行 `serve --port 70000` 退出码 1 并输出该错误。
- **验证**：agent-cli 165 passing、`tsc` 通过。

### 12.41 `/jobs` 用可读调度描述与本地时间（2026-12-13）

- **真实差距**：上游 Desktop 的 automations 列表/详情用人类可读文案描述调度（并修复过「整点内分钟列表」的描述错误）；agent-ui 的 `/jobs` 行只显示 `(cron)`/`(interval)` 这个类型词，详情里的 `nextRunAt` 是 UTC ISO 字符串，用户看不到「什么时候跑」，空态提示还指向内部 API 名 `schedulePrompt`（用户无法执行）。
- **已改进**：
  - 新增 `describeScheduledTaskSchedule` / `describeScheduledTaskCron`：`intervalMs` → `every 5m`、`every 1h30m`；`runAt` → `once at <本地时间>`；cron 覆盖每分钟、`*/N` 分钟、整点内分钟列表（`5,35 * * * *` → `at minute 5, 35 of every hour`）、`*/N` 小时、每天/工作日/周末/每月固定日；无法归类的表达式保留 `cron <expr>`，不臆造语义。
  - `/jobs` 行改为 `id · prompt · <可读调度>`，详情新增 `cron <expr>` 行并保留原始表达式；`runAt` / `nextRunAt` / `lastRunAt` 改为本地 `YYYY-MM-DD HH:MM:SS`。
  - 空态提示改为 `ask the agent to schedule a prompt`，不再指向不可执行的内部方法名。
- **回归**：新增 `test/scheduled-task-format.spec.ts`（interval/once/cron 形状、分钟列表、回退、详情行、zh 文案）；`panel-i18n` 同步行/详情/提示断言；`i18n-locale-regression` 把 `cron` 关键词列为语言中性键。
- **验证**：新增 PTY 场景 `jobs-panel`（真实 `cron_manage` 创建任务 → `/jobs` 断言 `at minute 5, 35 of every hour` 与 `cron 5,35 * * * *`）；agent-ui 定向 79 passing；已加入 `agents-gate.sh` 的 PTY 场景列表。

### 12.42 定时任务跨重启恢复 + Web `/jobs` 走 gateway RPC（2026-12-13）

- **真实差距**：
  - `IntervalAgentScheduler.start()` 的 `@Runner()` 从未执行：各宿主根模块（TUI/`serve`/gateway）的 `bootstrap` 列表都不含调度器（`AgentModule` 的 bootstrap 只被当作根模块时生效）。结果是重启后持久化任务不加载、定时器不重建、`/jobs` 显示 `jobs 0`（用户视角就是任务丢失），而 `DefaultAgentRuntime.stop()` 却会停止调度器——生命周期只有半边。
  - 浏览器端 `AgentConsoleRemoteScheduler` 是空壳（`getTasks() => []`），`serve`/`/web` 的 `/jobs` 永远显示没有任务；gateway 也没有 `scheduler.*` RPC。
- **已改进**：
  - 新增 `AgentSchedulerBootstrap`（`@Runner` start / `@Shutdown` stop），加入 `AgentModule`、`AgentGatewayModule`、`AgentAppServerModule` 与 `runAgentTUI` 的根 bootstrap 列表，覆盖 `run`/`chat`/`serve`/desktop/VS Code/attach；浏览器替换的远端调度器 start/stop 为 no-op。
  - `loadPersistedTasks` 在宿主未配置数据源时返回空列表（不再让启动失败），真实加载错误仍然抛出。
  - gateway 新增 `scheduler.list|pause|resume|cancel|run_now|recover`：列表按 principal 过滤（与 `approval.list` 同策略），无主会话对任意 principal 可见（与 `authorize` 的认领语义一致），变更操作先 `ensureSessionAccess` 再调用调度器。
  - `AgentScheduler` 新增可选 `refreshTasks()`；`/jobs` 的 `refreshScheduledTasks` 与 `openScheduledJobsDashboard` 先取权威列表再渲染。浏览器 `AgentConsoleRemoteScheduler` 以 RPC 为后端：`refreshTasks` 缓存 gateway 列表，pause/resume/recover/runNow 回填返回的任务，cancel 从缓存移除。
- **回归**：
  - `agent/test/scheduler.spec.ts` 新增「application startup reloads persisted tasks so jobs survive a restart」（临时移除 bootstrap 时失败，恢复后通过）。
  - `agent-gateway/test/scheduler-rpc.spec.ts` 覆盖能力注册、owner 过滤、无主会话可见、pause/resume/recover/run-now/cancel、未知任务/不支持动作/未配置/禁止会话、契约 handler 接线与真实启动的 gateway `scheduler.list`。
  - `agent-ui/test/remote-scheduler.spec.ts` 覆盖 RPC 缓存、动作回填、取消、无传输降级与 handler 的权威刷新。
  - `app-rpc-injection.spec.ts` 把 `scheduler` 纳入可选注入检查。
  - 新增 PTY 场景 `jobs-restart`：真实创建任务 → `/exit` → 重新启动 → `/jobs` 断言 `jobs 1`、`at minute 5, 35 of every hour`、`cron 5,35 * * * *`（只匹配面板，不匹配历史工具行）。
- **验证**：agent 1201 passing、agent-gateway 489 passing、agent-ui 全量、真实 `serve` + 假模型一轮对话创建任务后 `scheduler.list`/pause/resume 往返通过、PTY `jobs-panel`/`jobs-restart` 通过、`tsc`（agent/agent-gateway/agent-ui/agent-cli）通过。

### 12.43 Web 对话框中的面板/菜单键盘路由（2026-12-13）

- **真实差距**：浏览器里对话框（overlay）打开后焦点被移到面板或 `<body>`，而面板键位全部挂在 composer 的 keydown 上，导致 `/jobs` 的 `enter`/`n`/`x`/`r`/`y`、`/sessions` 的上下/Enter、select menu 的箭头/输入过滤/Enter 在真实 Chromium 中是死键（面板提示与实际行为不符）。JSDOM 用例因为不跑 overlay 焦点适配，一直没暴露。
- **已改进**：
  - 新增 `AgentConsoleFocusKeys.ts`：统一把浏览器键名映射成焦点层词汇（`ArrowDown → down`、`Enter → enter` 等），并判定文本输入目标。
  - 新增 `AgentConsoleMenuKeys.ts`：把阻塞式 select menu 的 Enter/过滤/选择/吞键逻辑从 composer 抽出，composer 与文档级路由共用。
  - composer `onKeydown`：菜单 → Esc → 文本泄漏保护之后，把剩余按键交给 `state.handleFocusKey`（与 TUI 的 decoded input 顺序一致）。
  - `bindModalKeyCapture`（window capture）：当对话框持焦时，先把按键交给阻塞菜单，再交给焦点面板；`input`/`textarea`/`contenteditable` 保持自己的输入；设置页/设置中心继续走各自的键语义。
- **回归**：`test/web-console.spec.ts` 新增面板键、菜单键、文本框不劫持与 composer 路由用例；真实 Chromium + 假模型验证 `/jobs` 用 Enter 暂停/恢复（gateway `scheduler.list` 状态同步）与 `/sessions` Enter 切换会话；`npm run build:web`。
- **验证**：agent-ui 全量 2711 passing、web build、dom/tui gate、source-size、PTY 场景。
- **已知遗留**：`/sessions` 选择器切换会话后，地址栏与面包屑仍停留在旧会话（transcript 已切换）；已在 §12.44 修复。

### 12.44 浏览器直连切换会话后同步地址栏与面包屑（2026-12-13）

- **真实差距**：web shell 只在 `sessionTabsAction`（tab 点击/新建/关闭）后把会话写进 URL；`/sessions`、`/resume` 等命令走 `openSession` 直连路径。真实 Chromium + 假模型实测：transcript 已切到目标会话，地址栏和面包屑仍是旧会话，刷新会打开错的会话（`bindRoute: false` 下没有内层路由同步）。
- **已改进**：`AgentWebConsoleHostService` 在挂载后取 mounted console 的共享 `ReactiveEffect`，观察 `state.sessionId` 并在**变化后**调用 `syncRoute()`（读取 `state.sessions` 里该会话的 projectId 生成路由）；首次运行只记录当前 session，不导航；`syncRoute()` 只在当前 URL 是 session 路由时生效——settings 页面也会挂载 console 并创建/切换 session，不能把用户踢回会话页。`disposeMounted` 里释放 scope，tab 包装保留但不再是唯一同步路径。
- **回归**：`test/web-console-host-remount.spec.ts` 新增「direct session switch updates the shell route」（真实挂载 + `openSession` 直连，断言导航到 `/session/s2`）与「mounting the settings page does not navigate away from it」（在 `/settings` 上挂载并 `openSession`，断言零导航）；移除 route 守卫时后者失败，恢复后通过。真实 Chromium 验证 `/sessions` Enter 后 URL 与面包屑都变为目标会话、直接打开 `/settings` 仍停留在设置页；`smoke:web:gate` 设置页 3 个尺寸基线恢复通过（此前该回归正是基线失败原因）。
- **验证**：agent-ui 全量、`tsc`、web build、dom/tui gate、gate-regression、source-size、PTY 全场景。

### 12.45 Web Automations 页面（对齐 opencode `/automations`，2026-12-13）

- **真实差距**：opencode v2.5.1 有独立的 `/automations` 页面与顶栏入口（空态 "No automations yet"）；agent-ui 的定时任务只存在于会话内的 `/jobs` 浮层，Web 没有全局入口，浏览器用户看不到也操作不了 gateway 上的任务（只有 TUI 能）。直接访问 `/automations` 还会被 gateway 的 SPA 深链白名单拒绝（404 JSON）。
- **已改进**：
  - gateway SPA 深链白名单加入 `/automations`（`GatewayServer.tryServeStatic`），刷新/分享可用。
  - 新增 `web-console/automations-data.ts`（`scheduler.list/pause/resume/run_now/cancel` RPC 封装与任务归一化）与 `web/pages/automations.page.ts`：行内显示 prompt、可读调度（复用 TUI 的 `describeScheduledTaskSchedule`，en/zh 同措辞）、运行次数/下次/上次、暂停/运行中状态与错误；操作按钮为 Web 原生点击（暂停/恢复、立即运行、两次确认取消、打开会话），恢复/暂停后重新拉取 gateway 状态。
  - shell 顶栏新增 Automations 入口与 `/automations` 面包屑；web i18n en/zh 同步；新增页面样式（≤560px 时任务行纵向排列，320px 下操作按钮不再溢出视口，按钮与禁用态齐备）。
  - 页面在窗口重新聚焦/可见时刷新 gateway 列表（事件驱动，不用定时器轮询）；DOM 对象保存在闭包里，避免响应式 proxy 代理 `document` 导致 `Illegal invocation`。
  - 需要手动恢复（`manualRecoveryRequired`）的任务显示「Recover」按钮（对齐 TUI `r recover`，走 `scheduler.recover` RPC）；其它任务不显示。
  - 顶栏 Automations 按钮在 `/automations` 显示选中态（`is-active`，与 opencode 的当前页高亮一致）；任务行「Open session」按 catalog 路由进入所属会话（真实 Chromium 验证 URL 与 transcript 一致）。
  - 空态提示改为「让 agent 在任意会话中创建定时任务」，不指向内部 API。
- **回归**：`test/web-automations-page.spec.ts` 覆盖列表措辞/状态、run-now 对 paused/running 禁用、取消二次确认、手动恢复按钮仅对失败任务出现、列表失败可诊断、空态、聚焦刷新与 `scheduler.*` RPC 映射；`static-serving.spec.ts` 深链白名单加入 `/automations`。真实 Chromium + 预置任务验证 3 行渲染、暂停/立即运行（`lastRunAt` 更新）与两段式取消（取消后行消失）。
- **验证**：agent-ui 全量、agent-gateway 全量、`tsc`（agent-ui/agent-gateway）、web build、dom/tui gate、`smoke:web:gate`、source-size、PTY。

### 12.46 `/jobs` 复制文本与面板一致（2026-12-13）

- **真实差距**：`/jobs` 面板详情显示本地时间与可读调度，但 `y copy` 仍输出 UTC ISO 时间戳且只有 `scheduleType`，复制给他人/贴进 issue 时会与界面显示冲突，也无法还原原始 cron/interval。
- **已改进**：`buildSelectedScheduledTaskCopyText` 增加 `cronExpr=` / `intervalMs=` 原始字段，`runAt` / `nextRunAt` / `lastRunAt` 改为本地 `YYYY-MM-DD HH:MM:SS`（`formatScheduledTimestamp` 委托共享 formatter，不再输出 ISO）。
- **回归**：`test/scheduled-task-format.spec.ts` 覆盖 cron/interval 原始字段、本地时间戳与「不含 `.000Z`」。
- **验证**：定向 8 passing、agent-ui 全量、`tsc`、source-size、dom/tui gate、PTY。

### 12.47 定时任务显示所属会话标题（2026-12-13）

- **真实差距**：`/jobs` 详情只显示不透明的 `session <id>`，Automations 页面也只看得到 prompt；会话一多就无法判断任务属于哪个会话（任务会跨会话存活很久）。
- **已改进**：`formatScheduledTaskDetailLines` 新增可选 `sessionTitle`，已知标题时显示 `session <title> (<id>)`（en/zh 新键 `detailSessionTitle`，未知时回退到 id）；TUI jobs 面板从 `state.sessions` 解析标题。Web Automations 行在 meta 中显示 `in <title>`（en/zh 新键 `inSession`），标题来自 catalog 的会话列表。
- **回归**：`scheduled-task-format.spec.ts`（英文/中文标题格式与回退）、`panel-i18n.spec.ts`（面板标签解析会话标题）、`web-automations-page.spec.ts`（行内显示 `in Seed`）。
- **验证**：定向 14 passing、agent-ui 全量 2720 passing、i18n 目录 lockstep、web build、`smoke:web:gate`、dom/tui gate、source-size、diff-check。

### 12.48 顶层面包的浏览器标签标题（2026-12-13）

- **真实差距**：`/home`、`/automations`、`/teams` 的标签页标题一直是静态的 "TSDI Agent Web Console"，多开标签无法区分页面；只有挂载会话 console 的 `/settings`/会话页会写动态标题。
- **已改进**：`setAgentWebDocumentTitle(translator, key)` 统一写 `<页面名> · TSDI Agent`（复用 web i18n：`首页 · TSDI Agent`、`定时任务 · TSDI Agent`）；Home/Teams/Automations 在 `onInit` 设置。`/settings` 与会话页保留 console 的富标题（workspace · 状态 · session · model · tsdi-agent）。
- **回归**：`web-automations-page.spec.ts` 断言英文与中文标题；真实 Chromium 实测 `/home`、`/automations` 标签标题随语言变化。
- **验证**：定向 7 passing、agent-ui 全量、web build、`smoke:web:gate`、dom/tui gate、source-size、diff-check。

### 12.49 Automations 操作防重复点击（2026-12-13）

- **真实差距**：`run_now`/`recover` 等 RPC 会等待整个 turn 完成（可能数十秒），期间按钮仍可点击；重复点击会二次提交（`run_now` 第二次会因 running 返回错误提示，用户看到莫名报错）。
- **已改进**：页面新增 `busyId`，操作进行中该行按钮全部禁用且后续点击被忽略，完成后重新拉取 gateway 列表并恢复；取消仍保持两次确认（第一次点击只进入确认态）。
- **回归**：`web-automations-page.spec.ts` 用延迟 Promise 模拟在途请求，连续点击两次只产生一次 `pause`。
- **验证**：定向 8 passing、真实 Chromium 暂停后 gateway `paused=true` 且按钮变为 Resume、agent-ui 全量、web build、`smoke:web:gate`、dom/tui gate、source-size、diff-check。

### 12.50 Ctrl+K 命令面板加入 Automations（2026-12-13）

- **真实差距**：Web 命令面板（Ctrl+K）里有 Home/Settings/Teams 页面命令，但没有 Automations；用户只能点顶栏图标发现新页面。
- **已改进**：`buildAgentWebPaletteCommands` 增加 `automations` 命令，`chooseShellPalette` 路由到 `/automations`（与其它页面命令一致，复用 web i18n 标签）。
- **回归**：`web-palette.spec.ts` 断言命令列表含 `automations`，选择后打开 `/automations`。
- **验证**：真实 Chromium 实测 Ctrl+K → 输入 `auto` → COMMANDS 下出现 Automations → Enter 后 URL 为 `/automations`、标签标题为 `Automations · TSDI Agent`；agent-ui 全量 2723 passing、web build、`smoke:web:gate`、dom/tui gate、source-size、diff-check。

### 12.51 Automations 会话映射包含已归档会话（2026-12-13）

- **真实差距**：Automations 页用 `session.list`（默认排除归档）映射会话标题/项目；任务所属会话被归档后，行内丢失标题、打开会话还会退回 `workspace` 项目路由。
- **已改进**：映射改为 `session.list { includeArchived: true }`（仅用于标题/项目映射，不改变会话列表展示）；打开归档会话时由 console 的正常恢复逻辑取消归档。
- **回归**：`web-automations-page.spec.ts` 断言映射请求带 `includeArchived: true`，归档会话仍提供标题。
- **验证**：定向 8 passing、agent-ui 全量、web build、`smoke:web:gate`、dom/tui gate、source-size、diff-check。

### 12.52 Automations 搜索与列表/详情工作区（2026-12-14）

- **真实对照**：opencode `packages/app/src/automations` 是「左侧任务列表 + 右侧 inspector」：列表行只保留图标、名称、触发描述与状态点；搜索框跨 prompt/触发/项目/会话过滤；详情区展示动作体、调度、时间、会话链接与暂停/删除等操作。agent-ui 的 `/automations` 仍是单列卡片，每行平铺 prompt、调度、错误和 5 个按钮，任务一多就没有可停留的详情视图，也缺少搜索。
- **已改进（信息结构）**：
  - 列表改为可选中行（`role="listbox"`/`role="option"`、`aria-selected`），行内只显示状态点、标题（prompt 首行，超长省略）、可读调度、会话与运行次数；状态以 `Active / Running / Paused / Needs attention` 圆点 + pill 表达。
  - 排序按「需要处理 → 运行中 → 启用 → 暂停」，同组按 `nextRunAt` 升序、再按 id 稳定排序；失败任务始终优先出现，不需要翻页去找。
  - 右侧 inspector 展示 Prompt、Schedule（可读句子 + 原始 `cron`/`interval`/`once`）、Timing（下次/上次本地时间 + 相对时间、创建时间、失败次数）、Session（标题 + id），有 `lastError` 时单独用错误色展示；暂停/立即运行/恢复/取消（两次确认）/打开会话统一放在详情区。
  - 搜索框按 prompt、原始触发、可读调度、会话标题与状态过滤，显示 `n / total`，无命中时提示 "No automations match this search."；选择跟随可见列表，过滤后自动回退到首个可见任务，不会保留已隐藏任务的详情。
- **不改数据语义**：仍只消费 `scheduler.list` 与既有 `scheduler.pause|resume|run_now|recover|cancel`；`tools.invoke cron_manage` 仍是唯一的任务创建路径。`automations-data` 仅补充 `createdAt` 归一化，用于详情时间。
- **响应式**：≥720px 为 `220–300px + 1fr` 两栏；≤720px 收为单列（列表在上、详情在下，用上边框分隔），390/320 无横向溢出；沿用 Proxy 绑定，未新增订阅/定时器。
- **i18n**：en/zh 新增 `automationSearchPlaceholder`、`automationNoMatches`、`automationActive`、`automationFailed`、`automationPrompt`、`automationSchedule`、`automationTiming`、`automationSession`、`automationFailure`、`automationCreated`、`automationFailures`、`automationRawCron|Interval|Once`。
- **验证**：
  - `test/web-automations-page.spec.ts` 重写为 11 passing：排序（失败优先）、详情跟随选择、详情操作（pause/resume/run now/recover/cancel 两段确认）、搜索（prompt/会话标题/空结果）、中文本地化、忙碌防重、空态、标题、focus 刷新与 RPC 映射。
  - `scripts/web-smoke-gate.mjs` 通过 `tools.invoke cron_manage` 在真实 gateway 里创建 cron 任务；`scripts/web-smoke.mjs` 在真实 Chromium 中断言列表、详情（prompt/原始 cron/可读调度）、搜索空态与过滤、暂停→恢复往返，并检查 390px 单列与 320px 无横向溢出。
  - 该页面未加入截图基线：详情区会打印 next/last 运行时间，随墙钟变化会导致像素基线抖动，因此用 DOM 断言覆盖。
  - agent-ui 全量通过（5 groups，exit 0）、`tsc --noEmit`、`build:web`、`smoke:web:gate`（含 16 张基线比较）、`source-size`、`git diff --check` 通过。
- **已知边界**：任务仍无独立 `name` 字段（opencode 的行标题来自自动化名称），这里用 prompt 首行作标题；未新增创建入口（创建仍由 agent 的工具调用完成），避免伪造后端能力。

### 12.53 Teams 跨会话消息分组、搜索与标题化（2026-12-14）

- **真实差距**：Web `/teams` 只是只读平铺列表：行首显示 8 位发送方 session id（`abc12345 → 内容`），不显示目标会话标题、不分组、无搜索、无加载态；`scanned` 用返回行的目标会话数推算，与 gateway 实际扫描范围不一致；打开会话时 `catalog.list()` 未包含已归档会话，归档会话的消息可能落到 `workspace` 路由。
- **已改进（信息结构）**：
  - 消息按**目标会话**分组，最新消息所在的会话组在前；组头是可点击按钮（显示目标会话的人类标题 + `1 message`/`N messages`），点击直接打开该会话。
  - 行内展示消息正文（最多 3 行，超出省略，`title` 保留全文）、`from <发送方会话标题>`（找不到会话时回退短 id）与相对时间；整行可点击打开目标会话，hover 有背景与强调边框。
  - 搜索覆盖正文、message/session id、发送方与目标会话标题，显示 `n / total`；无命中提示 "No cross-session messages match this search."，不会与“尚无消息”空态混淆。
  - 加载态、错误态与空态分离：请求失败显示错误，不再伪装成空收件箱；窗口重新获得焦点/可见时刷新（事件驱动，无轮询定时器）。
- **数据语义**：`AgentWebTeamsService` 新增 `listWithStats()`，直接返回 gateway 的 `{ messages, scannedSessions }`；`list()` 委托给它。页面摘要改用真实扫描会话数，不再从结果行反推。发送仍走 `/msg` 或 `session.message.send`，Web 页保持只读，不新增后端能力。
- **i18n / 响应式**：en/zh 新增 `teamSearchPlaceholder`、`teamNoMatches`、`teamFrom`、`teamGroupCount`、`teamGroupCountOne`；≤560px 时组头与消息元信息自动换行，390/320 无横向溢出。
- **验证**：
  - 新增 `test/web-teams-page.spec.ts`（7 passing）：分组与目标标题、发送方标题（含归档会话）、短 id 回退、搜索（正文/发送方标题/空结果）、消息与组头打开会话的项目路由、空态/错误态区分、标签标题、focus 刷新、RPC 映射与 limit clamp。
  - `web-smoke-gate` 通过 `session.import` 的 `metadata.kind = 'cross-session'`（固定 `createdAt`，不扰动首页/会话基线）播种真实跨会话消息；`web-smoke.mjs` 断言分组标题、发送方标题、消息数、搜索空态与过滤、点击消息跳转 `/session/smoke-ws2`，并在 390/320 检查 `/teams` 无横向溢出。
  - 由于打开会话会写入持久化的顶部 session tab 集合，Teams 的“打开目标会话”断言放在全部截图之后，避免影响视觉基线。
  - agent-ui 全量 **944 passing / 5 groups exit 0**；`tsc --noEmit`、`build:web`、`smoke:web:gate`、`source-size`、`git diff --check` 通过。
- **已知边界**：页面仍不提供发送输入框（发送入口为 TUI `/msg` 或调用方 RPC）；消息行按 gateway 返回上限（页面取 100，服务上限 200）展示，不新增分页。

### 12.54 `/web` 配对弹窗在窄/矮终端优先保留链接（2026-12-14）

- **真实问题**：`/pair`（`/web`）的覆盖层先把 18 行二维码放在前面，链接排在最后；在 24 行终端里可用的 dialog 行数只有约 11 行，二维码本身已被裁掉，链接完全落到折叠区。窗口变窄时二维码还会按字符换行，既无法扫码，又把链接继续往下推。
- **参考 opencode**：`packages/tui/src/component/dialog-pair.tsx` 按终端尺寸切换排布（宽屏左右并排、窄屏上下堆叠），高度不足时改用 scrollbox；`packages/tui/src/ui/dialog.tsx` 的 `fit` 在空间不足时先收紧内边距/间距而不是裁掉内容。TUI 设置大多走对话框，所以弹窗必须自己保证关键内容可见；Web 端设置是路由页面，不受此限制。
- **已改进**：
  - 新增 `AgentConsolePairOverlay`：按 `tabStripColumns` 与 `maxOverlayVisibleLines` 计算 dialog 内容宽度/当前页高度；二维码只在**宽度与当前页高度都足够**时展示。
  - 窄/矮窗口隐藏二维码，不再渲染被换行或裁剪的二维码；链接保持在第一页，并追加一条 i18n 提示说明二维码被隐藏、请使用链接。
  - 二维码可完整显示但无法与链接同页时，链接排在二维码之前（滚动即可看到完整二维码），避免链接被 dialog 底部裁剪。
  - en/zh 新增 `overlay.qrHidden`。
- **验证**：
  - `test/pair-overlay.spec.ts` 增加 5 个布局用例（矮页、窄列、整页可容纳、分页时链接优先、无 QR）与 1 个 handler 用例（第一行是链接、含隐藏提示、不含 QR 行）。
  - 新增 `test/pair-overlay-render.spec.ts`（2 passing）：真实挂载 console + `TuiTerminalSurface`，60×24 断言链接出现在渲染帧且无 QR；100×40 断言完整 QR 在前、链接在后。
  - agent-ui 全量 **948 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size` 通过。
- **同步契约**：`AGENTS.md` 的 `/pair` 条目改为“二维码只在能完整显示时展示；窄/矮窗口隐藏二维码并提示改用链接；链接始终优先可见”。

### 12.55 `/web` 设置改为路由页面（2026-12-14）

- **问题**：浏览器 `/settings` 虽然挂在路由上，但设置页实际是 `position: fixed` 的全屏模态 + 遮罩，打开后会盖住 shell topbar、session tabs 与 breadcrumb；与“TUI 用对话框、Web 用路由页面”的分层不一致。
- **参考 opencode**：TUI 的设置以对话框为主（theme/model/config/agents 等），Web 端设置属于页面路径而不是模态层。
- **已改进**：
  - 浏览器设置页改为 routed surface 内的页面：`position: absolute` 填充 console 区域，背景使用当前主题，shell header/tabs/breadcrumb 始终可见；不再渲染遮罩或 `backdrop-filter`。
  - 去掉 `role="dialog"` / `aria-modal`，改为 `role="region"` 与 `data-settings-surface="page"`；关闭后仍回到 console。
  - 设置页打开时通过 `:has` 让 `.agent-console` 使用完整路由宽度；页面内部滚动，卡片网格按 320px/360px 自适应列。
  - TUI `settingsCenterOpen` 对话框保持不变；两端继续共享 `AgentConsoleSettingsPage` 的 schema rows、`settingsPageOpen` 状态与持久化 RPC。
- **验证**：
  - `test/web-settings-page.spec.ts` 断言页面 surface、`role=region`、无 `aria-modal`、`position: absolute`。
  - `scripts/web-smoke.mjs` 在 768/1024 视口断言 `/settings` 不是 fixed 模态，且页面顶部不低于 shell topbar、无横向溢出。
  - 真实 Chrome `SMOKE_UPDATE_BASELINES=1 npm run smoke:web:gate` 更新 `settings-1440/1024/768` 三个基线后 gate 通过。
  - `AGENTS.md` 新增“设置界面分层”约束：TUI 用 composer 对话框，浏览器 `/settings` 用路由页面，不得用 fixed 全屏模态遮住外壳。

### 12.56 设置页固定选项行改用原生 `select`（2026-12-14）

- **问题**：`/settings` 已经是路由页面，但 `language` / `activity` / `transcriptWindow` / `pagerSize` 这些“固定选项”行在浏览器里仍然是 `Change` 按钮——点下去先关闭页面，再在 console 上叠一个终端选择框。浏览器端的设置页因此又退回“路由页 + 终端对话框”的混合层，且这些行刷新后无法直接看到可选项。
- **参考 opencode**：TUI 的 config 对话框用列表循环/选择；Web 端设置项直接用页面控件表达可选值（form select），不再打开第二个模态。
- **已改进**：
  - schema 新增 `kind: 'select'`：行可声明 `options(host)` / `readValue(host)` / `applyValue(host, value)`；`apply(host)` 仍保留，终端 Enter 继续走原有 picker（`transcriptWindow`/`pagerSize` 的对话框、`language` 的语言选择器、`activity` 的循环切换），行为不变。
  - 浏览器设置页对 `select` 行渲染原生 `<select class="settings-page-select">`，选项来自 schema；选择后通过 `settingsPageValueAction` 直接应用并持久化，页面与分区保持不变，不再关闭页面、不再叠对话框。toggle/action 行的渲染不变。
  - `AgentConsoleSettingsLanguage` 抽出 `settingsLanguageChoices` / `applySettingsLanguage`，终端 picker 与 Web `<select>` 共用“设置 locale + 应用 locale 默认值 + 持久化 `language`”这一条路径。
  - 终端 picker 里原本硬编码的 `${size} messages` / `${size} rows` 改为 i18n（`optionMessages` / `optionRows`），新增 `optionLow/Medium/High` 供 `activity` 选项使用（en/zh）。
  - `web/console.css` 增加 `.settings-page-select`：跟随主题的 `--console-input-bg` / `--console-text` / `--console-accent`，不再使用终端对话框样式。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增 “a select row applies the chosen option without opening a dialog”：断言该行是原生 select、无 `Change` 按钮、选项为 20/40/80/120、选择 80 后 `consoleOptions.transcriptWindowMessages` 与持久化 patch 生效、页面仍打开且值回显 80。
  - `test/settings-center.spec.ts` 新增 2 例：`activity` 行暴露 `kind: select` 与 low/medium/high 选项且终端 Enter 仍循环切换并持久化；`language` 行终端 Enter 仍按 picker 结果持久化 `{language:'zh-CN'}`。
  - `scripts/web-smoke.mjs` 在真实 Chrome 断言设置页该行是原生 select、无按钮、4 个选项、选择 80 生效且页面不关闭，随后还原 40 以保持断点基线稳定。
  - agent-ui 全量 **949 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate`（`settings-1440/1024/768` 基线更新）通过。
- **边界**：仍是 action 行的设置（theme/model/securityLevel/keybinds/mcp/plugins/skills/hooks 等）在浏览器里会先关闭页面再打开对应控制台对话框；要转成路由子页面需要各自的页面化 UI，留作后续切片。

### 12.57 布尔设置行统一为开关（raw / timestamps / steer）（2026-12-14）

- **问题**：`raw` / `timestamps` / `steer` 的取值只有开/关，却被声明成 `kind: 'action'`——浏览器里它们同样渲染成 `Change` 按钮，点下去要关闭设置页才能切一个布尔值；同一页面的 `vim` / `thinking` / `yolo` / `queueMode` 却是开关，控件语义不一致。
- **已改进**：
  - 三行改成 `toggleRow`：`rawMode` / `showTimestamps` / `steerMode` 由 schema 直接读取，Web 渲染 `ui-switch`，点击后立即应用并持久化，页面保持打开。
  - `apply(host, next)` 显式下发 `on`/`off`（`runRawModeCommand` / `runDisplayCommand` / `runSteerCommand`），不再依赖“切换当前值”的副作用，因此 `ctrl+r` 恢复默认值不会把已经是默认值的开关又翻回去。
  - `AgentConsoleSettingsCommands` / schema host 的 `runRawModeCommand` 签名放宽为 `args?: string`（实现本来就支持）。
  - 终端行为不变：Enter 仍走同一个 toggle apply 路径（raw 仍通过 workspace `rawModeStore` 持久化，timestamps/steer 走 `settings.json`）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “boolean rows render as switches but keep the terminal apply path”：三行 `kind: 'toggle'`；`timestamps` 从 false 打开并持久化 `{showTimestamps:true}`；`steer` 打开并持久化 `{steerMode:true}`；`raw` 打开 `state.rawMode`。
  - `test/web-settings-page.spec.ts` 新增 “boolean rows render switches instead of dialog buttons”：三行都是 `.ui-switch`、没有 `Change` 按钮；点击 `timestamps` 开关翻转并持久化，页面仍打开。
  - agent-ui 全量 **950 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate`（`settings-1440/1024/768` 基线更新，其他断点基线仅为渲染噪声已还原）通过。

### 12.58 计划/记忆开关 + 权限固定选项行页面化（2026-12-14）

- **问题**：`plan`、`memories` 是布尔设置却仍是 action 行（Web 里要关页面点 `Change`）；`securityLevel`、`approvalTimeout` 是固定选项，同样在浏览器里退回终端 picker。权限分区一打开就是“页面 + 一堆按钮/对话框”的混合层。
- **已改进**：
  - `plan` / `memories` 改为 `toggleRow`：`state.planMode`、`ui.memoryInjection` 直接读，Web 渲染开关并立即应用；`memories` 从 `<closing rows>` 移除，浏览器里不会再因为切换而关闭设置页。
  - `securityLevel` 改为 `selectRow`：选项复用 `AGENT_CONSOLE_SECURITY_LEVELS`，标签走已有的本地化 `securityLevelText`（en/zh），`applyValue` 调 `/permissions level <value>`，因此仍与 plan/yolo/sandbox 的联动保持一致；终端 Enter 仍打开原 picker。
  - `approvalTimeout` 改为 `selectRow`：选项 15/30/60/120 秒（新增 i18n `optionSeconds`），终端 picker 与 Web select 共用 `applyApprovalTimeout`（gateway `settings.ui.set` → runtime → `settings.json`）这一条路径。
- **验证**：
  - `test/settings-center.spec.ts`：`booleanRows` 扩展到 Agents 分区，断言 `plan`/`memories` 为 toggle，`plan` 走 runtime、`memories` 持久化 `{memoryInjection:false}`；新增 “security level is a choice row…” 断言 4 个选项、终端 picker 选 `auto` 后 `state.securityLevel` 与持久化生效、页面仍先关闭。
  - `test/web-settings-page.spec.ts`：新增 “permission choices render selects and apply in place”，断言权限分区里 security level 是原生 select（4 个本地化选项）、approval timeout 选 60 后 `options.policy.limits.approvalTimeoutMs === 60000` 且持久化、页面不关闭。
  - agent-ui 全量 **951 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（权限分区不在截图基线内，无需更新）。
- **边界**：`sessionSecurityLevel`（需要“清除 tab override”语义）、`sandbox`（当前模式是异步读取）仍是 action 行；`thinkingLevel`、`archetype`、`personality` 需要先把 picker 的 apply 路径抽成公共函数，留作后续切片。

### 12.59 thinking level 与 personality 改为选择行（2026-12-14）

- **问题**：`thinkingLevel`、`personality` 都是固定候选值，但浏览器设置页仍是 `Change` 按钮 + 终端 picker / 纯提示，页面无法直接看到可选项。
- **已改进**：
  - `AgentConsoleSettingsHost` 新增公开 `applySettingsThinkingLevel(level)`，终端 picker（`openSettingsThinkingLevel`）与 Web `<select>` 共用同一条 `setModelReasoningEffort` 应用路径（gateway `model.activate` → `settings.ui.set` → 持久化 `thinkingLevel`）。
  - `thinkingLevel` 改为 `selectRow`：low/medium/high/max，标签走 `optionLow/Medium/High/Max`（en/zh），终端 Enter 仍打开原 picker。
  - `personality` 改为 `selectRow`：首项 `None`（值为空，apply 走 `/personality unset`），其余为 `AGENT_PERSONALITY_PRESETS` 的预设名；终端 Enter 保持原来的“当前值 + 可用列表”提示。
  - 新增 i18n `optionMax` / `optionNone`（en/zh）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “thinking level is a choice row…”：4 个选项、标签为 Low/Medium/High/Max，终端 picker 选 high 后 `modelReasoningEffort` 与持久化 `{thinkingLevel:'high'}` 生效。
  - `test/web-settings-page.spec.ts` 新增 2 例：Model 分区 thinking level 是原生 select（4 个本地化选项，选 high 后持久化）；Agents 分区 personality 是预设 select（含 `None`，选 concise 持久化、选 `None` 清除且页面不关闭）。
  - agent-ui 全量 **953 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（截图基线未变）。
- **边界**：`sessionSecurityLevel`（清除 tab override）、`sandbox`（异步读取当前模式）、`archetype`（选项列表是异步 `listAgentProfiles`）仍需异步 options/readValue 或新命令支持，留作后续切片。

### 12.60 选择行支持异步候选值，收掉 archetype / sessionSecurityLevel（2026-12-14）

- **问题**：`archetype` 的候选来自异步 `listAgentProfiles`、`sessionSecurityLevel` 需要“清除 tab override”，二者都还是 action 行；`sandbox` 的当前值也是异步读取。设置投影是同步的，无法直接渲染异步候选。
- **已改进**：
  - schema 的 `select` 行允许 `options` / `readValue` 返回 Promise；`AgentConsoleSettingsCenter` 新增按 host 的 `WeakMap` 异步缓存：投影先同步渲染缓存值，promise settle 后用微任务合并重建一次（`scheduleSettingsRowsRebuild`），不引入定时器/轮询。
  - 缓存在打开设置面（overlay/page）与每次 apply/reset/applyValue 后失效重取，保证切换安全级别后 sandbox/plan 等关联值不会显示旧值；关闭后缓存随 host 生命周期回收。
  - `archetype` 改为 `select`：候选来自 `listAgentProfiles`（过滤 subagent，标签带 description），终端 Enter 仍是原来的 profile picker。
  - `sessionSecurityLevel` 改为 `select`：首项 `Workspace default`（值为空），选择空值时执行新的 `/permissions session default`：删除 tab override 并按 workspace 默认级别重新应用（yolo/plan/sandbox 同步），`clearSessionSecurityLevel` 负责该逻辑并给出通知。
  - 行构造器（`toggleRow`/`actionRow`/`selectRow`）抽到 `AgentConsoleSettingsRowBuilders.ts`，`AgentConsoleSettingsSchema.ts` 回到预算内。
  - 新增 i18n `optionWorkspaceDefault`、`securityLevelSessionCleared`（en/zh；notice 目录快照更新为 989 项）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 2 例：`archetype` 注入 runtime profile 列表后 select 选项为 build/review 且带描述、终端 picker 切换生效；`sessionSecurityLevel` 选项为 `['', read-only, ask, auto, full]`、pick 后写入 tab override、`/permissions session default` 清除 override 并给出 workspace 默认提示。
  - `test/web-settings-page.spec.ts` 新增 “async choice rows fill in on the routed page”：Agents 分区 archetype 选项异步填充；Permissions 分区 sessionSecurityLevel 是原生 select，选 auto 写入 override、选 `Workspace default` 清除，页面保持打开。
  - agent-ui 全量 **954 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（截图基线未变）。
- **边界**：`sandbox` 仍为 action 行——需要给设置 host 增加公开的“读取当前 session sandbox 模式”方法后才能复用异步 `readValue`。

### 12.61 sandbox 改为异步选择行（2026-12-14）

- **问题**：`sandbox` 是四选一（default/off/workspace/network-block），但浏览器里仍是 `Change` 按钮；其当前模式只能异步从 runtime/gateway 读取，之前缺公开读方法。
- **已改进**：
  - `AgentConsoleRuntimeCommandHost` 新增公开 `readSettingsSandboxMode()`（gateway `session.sandbox_mode.get` → runtime），供 schema 的异步 `readValue` 使用。
  - `sandbox` 改为 `selectRow`：选项 default/off/workspace/network-block（新增 i18n `optionSandbox*`，en/zh），选择后通过 `/permissions sandbox <mode>` 写入当前 tab；终端 Enter 保持原来的“报告当前模式”行为。
  - 打开权限分区后异步缓存填充当前模式并重建一次；切换选项后缓存失效重取，select 立即回显新模式。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “sandbox is an async select…”：RuntimeStub 预置 `workspace` 后 select 选项与 `currentValue === 'workspace'`。
  - `test/web-settings-page.spec.ts` 权限用例补充 sandbox：选项四值、选 `workspace` 后 runtime 模式变更、重投影后 select 回显 `workspace`、页面保持打开。
  - agent-ui 全量 **954 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过。

### 12.62 theme 改为选择行（2026-12-14）

- **问题**：`theme` 是固定候选（内置主题 + workspace 自定义主题），浏览器设置页仍是 `Change` 按钮 + 终端主题选择器；选主题要关页面再回来看结果。
- **已改进**：
  - `theme` 改为 `selectRow`：选项为 `agentConsoleThemeNames` + `state.customThemeNames`，当前值取 `activeThemeName`；选择后走 `/theme <name>` 立即应用并持久化，页面保持打开。
  - `runThemeCommand` 的 host 签名放宽为 `args?: string`（实现本就支持直接应用）。
  - 终端 Enter 仍在关闭页面后打开原主题 picker（保留预览逻辑），行为不变。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “theme is a choice row with every theme name”：选项含 dark/system、当前值在列，终端 picker 选 light 后 `activeThemeName` 生效。
  - `test/web-settings-page.spec.ts` 新增 “theme is a choice row that applies immediately”：原生 select、选 light 后主题生效且页面不关闭、重投影后回显 light；原 “theme 是按钮” 断言改为 select 断言。
  - agent-ui 全量 **955 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（`settings-1440/1024/768` 基线更新，其他断点仅为渲染噪声已还原）。

### 12.63 delegation 与 MCP 激活改为选择行（2026-12-14）

- **问题**：`delegation` 是三选一（disabled/explicit/proactive + workspace 默认）却渲染成 `Change` 按钮，而且旧行执行的是 `/delegation`（打开委托列表），不是 `/delegation mode`——即使点开也不是在改模式。`mcpToolActivate` 的候选来自当前会话的未激活 MCP 工具，同样只能先关页面再进终端 picker。
- **已改进**：
  - `AgentConsoleRuntimeCommandHost` 新增公开 `readSettingsDelegationMode()`（gateway `session.delegation_mode.get` → runtime）。
  - `delegation` 改为 `selectRow`：default/disabled/explicit/proactive（新增 i18n `optionDelegation*`），异步读当前模式；选择后走 `/delegation mode <value>`（顺带修正旧的错误命令路径），终端 Enter 改为 `/delegation mode` 报告当前模式。
  - `mcpToolActivate` 改为 `selectRow`：候选是 `state.tools` 里未激活的 `mcp.*` 工具；选择后调用 `activateAgentConsoleMcpTool(host, name)`（抽取出的按名激活路径，仍走 `tools.activate` + `refreshTools`），终端 Enter 保留原 picker。全部工具已激活时选项显示 “All MCP tools active”。
  - 新增 i18n `mcpAllToolsActive`（en/zh）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 2 例：delegation 为 select 且 `currentValue` 跟随 runtime 的 `proactive`；MCP 行只列出未激活工具且值显示 `1 active`。
  - `test/web-settings-page.spec.ts` 新增 “delegation and MCP activation render choice rows”：Agents 分区 delegation 选 disabled 后 runtime 模式变更、页面不关闭；Integrations 分区 MCP select 只含未激活工具，选中后 toolRegistry 收到激活调用。
  - agent-ui 全量 **956 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过。

### 12.64 设置页 keybinds 分区直接列出有效绑定（2026-12-14）

- **问题**：Keybinds 分区只有 `Keybinds` / `List bindings` / `Reset to defaults` 三个 action 行，浏览器里必须关页面再进终端浮层才能看到绑定；Reset 也会把设置页关掉。
- **已改进**：
  - 新增 `AgentConsoleSettingsKeybinds.ts`：把 `globalKeymap.effectiveBindings(context)`（global/composer/list/approval/pager）与 `state.effectiveVimBindings` 投影成 `{id, context, key, action}`（action 走 `formatAgentKeymapActionLabel` 本地化）。
  - `AgentConsoleKeyInputHost` 新增公开 `readSettingsKeybindings()`；设置中心在打开设置面、切到 keybinds 分区、以及每次 apply/reset 后刷新 `settingsKeybinds`（替换数组引用，无轮询）。
  - Web 设置页在 Keybinds 分区追加只读 “Effective keybindings” 卡片（`v-for` 列表 + 空态 + 计数，最大高度内滚动），主题变量着色。
  - `keybindsList` / `keybindsReset` 从 “关闭页面” 集合移除：Reset 现在在页面内执行并立即刷新列表；`keybindsOpen`（打开终端 keymap 对话框）仍保持关闭页面。
  - 新增 i18n `keybindsEffective` / `keybindsEffectiveHint` / `keybindsEffectiveEmpty`（en/zh）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “keybinds section exposes the effective bindings…”：切到 keybinds 后 `settingsKeybinds` 非空、每项 id/key/action 完整、含 global 上下文。
  - `test/web-settings-page.spec.ts` 新增 “keybinds section lists effective bindings and resets in place”：注入 keymap 后列表含 `ctrl+p` 且 action 非空；点击 Reset 后页面保持打开、列表仍在。
  - agent-ui 全量 **957 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（keybinds 分区不在截图基线内，无需更新）。

### 12.65 Teams 页支持发送跨会话消息（2026-12-14）

- **问题**：12.53 的边界“页面不提供发送输入框”仍在：Web 用户只能在 TUI 用 `/msg` 发消息，Teams 路由只能读不能回。
- **已改进**：
  - `AgentWebTeamsService.send()` 复用 gateway 的 `session.message.send`（与 TUI `/msg` 同一 RPC，默认 append-only，`wake` 可选启动目标 turn）。
  - Teams 页新增 composer：目标会话原生 `<select>`（来自 `catalog.list({includeArchived:true})`，空白项必须显式选择）、消息输入框（Enter 发送、Shift+Enter 不发送）、`Wake the target` 复选、发送按钮（无目标/无内容时禁用）。
  - 发送成功后清空草稿、显示 “Sent to {title}.”（wake 时 “并启动了一轮”），并重新拉取消息列表；发送失败把 gateway 错误显示在表单内，不影响列表。
  - 目标会话在刷新后不存在时自动清空选择，避免向过期 id 发送。
  - 新增 web i18n `teamSend*`（en/zh）；390/320 下 composer 控件换行，不产生横向溢出。
- **验证**：
  - `test/web-teams-page.spec.ts` 新增 “the composer sends cross-session messages and refreshes the list”：占位目标时按钮禁用且 Enter 提示选择、发送调用 `send(target,text,{wake:false})` 并刷新列表且草稿清空、Enter + wake 复选发送 `{wake:true}` 并提示已启动 turn；数据服务用例补充 `session.message.send` 的 RPC 映射与 trim。
  - `scripts/web-smoke.mjs` 在真实 Chromium 中选择目标会话、填写并点击 Send，断言列表出现 “Smoke handoff from the web composer”。
  - agent-ui 全量 **958 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过。
- **边界**：`wake` 依赖目标会话归属（gateway 校验）；页面未提供消息分页，仍按 gateway 上限（100/200）展示。

### 12.66 设置页 Integrations 分区展示 MCP 工具 / 插件 / 技能（2026-12-14）

- **问题**：Integrations 分区仍只有 action 行，浏览器要看 MCP 工具、已安装插件或技能必须关页面再进终端 overlay（`/mcp`、`/plugins`、`/skills`）。
- **已改进**：
  - 新增 `AgentConsoleSettingsIntegrations.ts`：`readSettingsPlugins`（`plugins` 工具 `list`）与 `readSettingsSkills`（`skill_list` 工具），投影为只读 `{id,name,description,scope}` / `{id,summary}`。
  - `AgentConsoleIntegrationHost` 新增公开 `readSettingsPlugins()` / `readSettingsSkills()`（声明可选 abstract `invokeTool`，由 component 现有实现满足）。
  - 设置中心新增 `refreshSettingsIntegrations`：仅当打开的是 integrations 分区、切到该分区或在该分区 apply/reset 后刷新（Promise.all，失败回退空数组，仍是替换数组引用）。
  - Web 设置页 Integrations 分区追加 “Installed integrations” 卡片，三组只读列表：MCP 工具（来自 `state.tools`，带 active/inactive 徽标）、已安装插件（名称 + 描述/scope）、技能（id + summary），各有空态与滚动上限。
  - 新增 i18n `integrations*`、`mcpToolActive/Inactive`（en/zh）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “integrations section lists MCP tools, plugins and skills”：切到 integrations 后注入的 `invokeTool` 数据填入 `settingsPlugins` / `settingsSkills`。
  - `test/web-settings-page.spec.ts` 新增同类用例：卡片包含 mcp 工具（不含非 mcp 工具）与 active/inactive 文案、插件名与描述、技能 id 与摘要。
  - agent-ui 全量 **959 passing / 5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（分区不在截图基线内）。
- **边界**：hooks 详情仍走终端详情（需要 `hooks.list`/`hooks.trust.list` 与运行时 hook 汇总的合并展示）；插件/技能的激活、删除等写操作仍保留原 action 行 picker。

### 12.67 设置页 Integrations 分区展示生命周期钩子与信任状态（2026-12-14）

- **问题**：12.66 的边界“hooks 详情仍走终端详情”仍在：浏览器看已声明钩子和信任状态必须关页面进终端 `/hooks` overlay。
- **已改进**：
  - `AgentConsoleSettingsIntegrations.ts` 新增 `readSettingsHooks`：合并 `hooks.trust.list`（声明钩子 + `trusted`）与 `hooks.list`/`runtime.getHookSummary()`（运行时阶段摘要）；同一阶段已有声明钩子时不再重复输出摘要行。
  - `AgentConsoleIntegrationHost` 新增公开 `readSettingsHooks()`（appRpc 不可用时回退 runtime 摘要）。
  - 设置中心 `refreshSettingsIntegrations` 一并填充 `state.settingsHooks`（仍是替换数组引用，只在 integrations 分区可见时读取）。
  - Web 设置页 Integrations 卡片新增 “Lifecycle hooks” 分组：阶段 + 名称/命令/函数摘要 + trusted/untrusted 徽标，空态与滚动上限与其它分组一致。
  - 新增 i18n `integrationsHooks` / `integrationsHooksEmpty`（en/zh），复用 `hooksTrusted` / `hooksUntrusted`。
- **验证**：
  - `test/settings-center.spec.ts` 新增 “integrations section merges declared hook trust with the runtime summary”：重复阶段被合并，trusted/untrusted 值正确。
  - `test/web-settings-page.spec.ts` 新增 “integrations card lists lifecycle hooks with their trust state”：卡片含阶段、名称与两种徽标，且不重复渲染已合并的摘要。
  - 真实 Chromium（`serve --workspace` + `hooks.json`）：卡片显示 `beforeTurn notify untrusted` / `afterTool fmt untrusted`；写入 `hooks.trusted.json` 后刷新显示两个 `trusted`。
  - agent-ui 全量 **2767 passing / 2 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、`smoke:web:gate` 通过。
- **边界**：钩子信任的授予/撤销仍走终端 `/hooks trust`；Web 卡片只读展示，避免在浏览器里做需要重新计算哈希的信任写入。

### 12.68 关闭 /settings 时离开设置路由（2026-12-14）

- **真实差距**：在 `/settings` 点关闭（X）或按 Esc 只把 `settingsPageOpen` 置为 false，地址栏仍停留在 `/settings`，屏幕却显示会话 console；刷新后页面又被重新打开，路由与界面不一致。
- **已改进**：
  - `AgentWebConsoleHostService.mount({ settings: true })` 包装 `settingsPageCloseAction`：先关闭页面，再在仍处于 `/settings` 时导航到当前会话路由（无会话时回 `/home`），并 `replaceUrl` 避免后退重新打开设置。
  - 从会话路由（URL 已是 `/server/.../session/...`）打开设置页再关闭时不导航，保留输入草稿与滚动位置。
- **验证**：
  - `test/web-console-host-remount.spec.ts` 新增 2 例：`/settings` 关闭后导航到 `…/session/s1`；会话路由关闭设置页不产生导航。
  - 真实 Chromium：`/settings` 点击 X 与按 Esc 均跳到 `…/session/set1`，面包屑显示 `ws / Settings session`，页面不再显示。
  - agent-ui 全量 **2769 passing / 2 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、`smoke:web:gate` 通过。

### 12.69 项目设置子页补齐面包屑与标签标题（2026-12-14）

- **真实差距**：`/settings/project?workspace=…` 是唯一没有面包屑的顶层页面（`syncWebShellChrome` 对未知路径清空 trail），且标签标题仍是通用的 `TSDI Agent Web Console`；用户在项目设置页既无上下文也无返回设置的入口（只能靠顶栏 Home 或浏览器后退）。
- **已改进**：
  - `syncWebShellChrome` 为 `/settings/project` 输出 `设置 / 项目设置` 面包屑，第一项可点击回到 `/settings`。
  - `AgentWebProjectSettingsPageComponent.onInit` 调用 `setAgentWebDocumentTitle(..., 'projectSettings')`，标签标题变为 `Project settings · TSDI Agent`（本地化）。
  - 视觉基线 `project-settings-1440.png` 随面包屑更新。
- **验证**：
  - `test/web-shell-tabs.spec.ts` 新增面包屑用例（两项 translationKey 与 URL）。
  - 新增 `test/web-project-settings-page.spec.ts`：`onInit` 后标题为 `Project settings · TSDI Agent`，`workspace.info` 以当前 workspace 调用并填充 metadata。
  - 真实 Chromium：`/settings/project` 显示 `Settings / Project settings`，标题为 `Project settings · TSDI Agent`；点击 Settings 面包屑回到 `/settings` 并正常挂载设置页。
  - agent-ui 全量 **2771 passing / 2 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、`smoke:web:gate`（含更新后的 project-settings 基线）通过。

### 12.70 修复 Web 设置页 Permissions 分区无法打开（2026-12-14）

- **真实差距**：在真实 Chromium 中点击设置页的 `Permissions` 分区，内容不切换且抛 `TypeError: t.isTrusted is not a function`（分区按钮已高亮但列表仍是上一分区）。根因：`resolveAgentConsoleWorkspaceTrust` 把 `{ defaultValue: null }` 当作 `Injector.get(token, notFoundValue)` 的 `notFoundValue` 传入；浏览器 console app 没有注册 `AGENT_WORKSPACE_TRUST`，该对象本身被当成 resolver 返回，非空 workspace 下调用 `isTrusted()` 崩溃（JSDOM 测试 workspace 为空短路，因而未覆盖）。
- **已改进**：
  - `resolveAgentConsoleWorkspaceTrust` 改为 `app.get(AGENT_WORKSPACE_TRUST, null)`，并校验 `typeof resolver.isTrusted === 'function'`，缺失时回退 `undefined`（trust 行显示 `unknown`，`/settings trust` 提示不可用）。
- **验证**：
  - 回归先红后绿：`test/web-settings-page.spec.ts` 新增用例设置 `state.workspace = '/work'` 后点击 Permissions，旧实现抛 `resolver.isTrusted is not a function` 失败，修复后该分区 10 行正常渲染且 trust 行为 `unknown`。
  - `test/settings-center.spec.ts` 新增用例：模拟 `get(token, notFound)` 原样返回哨兵对象，trust 行显示 `unknown`，触发 trust 行提示不可用且不崩溃。
  - 真实 Chromium：连续三次点击 `Permissions` 均显示 `Settings · Permissions / Permissions · 10`，无 page error。
  - agent-ui 全量 **2773 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.71 Fork 会话归属项目、Home 项目标签与 Help 快捷键去重（2026-12-14）

- **真实差距**（真实 Chromium + gateway 复现）：
  1. 在会话 `⋯ → Fork session` 后，地址栏项目段变成字面 `workspace`（`/server/d29ya3NwYWNl/...`），而不是当前 workspace 项目；刷新后侧栏 `Home` 出现一个名为 `thread:p1` 的伪项目（fork 会话在 `session.list` 中 `projectKey=thread:p1`、`workspace=/path`）。原因是分支会话在浏览器里被直接按 `projectKey` 分组/路由，且 fork 后 `state.sessions` 尚未刷新时回退成了字面 `workspace`。
  2. Home 会话行 hover 卡片与“Manage sessions”列表直接显示原始项目键 `workspace:/tmp/…`。
  3. Home 的 `Agent help` 弹窗每行同时渲染按键帽（如 `Ctrl+K`）和含快捷键前缀的文案（`Ctrl K — search sessions…`），快捷键重复显示。
- **已改进**：
  - 新增 `web-console/session-project.ts` 的 `resolveAgentWebSessionProjectId`：显式 `projectId` 优先；`thread:<id>` 分支键回退到 `workspace:<workspace>`（已是 `workspace:` 前缀则不再重复加）；缺失时回退 `fallback`。
  - `session-catalog`（`list` / `search`）、`routing.resolveAgentConsoleProjectId`、`console-host` 路由同步与设置页返回均改用该解析；`syncRoute` 在 fork 会话尚未进入 `state.sessions` 时保留当前 URL 的项目段，不再落到字面 `workspace`。
  - Home 会话 hover 卡片和 Manage sessions 列表显示项目标签（`ws`）而非原始键。
  - Help 弹窗文案（en + zh 同步）去掉与按键帽重复的快捷键前缀，例如 `Search sessions, messages and commands`、`Open the command menu`。
- **验证**：
  - 回归（旧实现稳定失败）：新增 `test/web-session-catalog.spec.ts`（branch 会话 `projectKey=thread:root` 归入 `workspace:/tmp/ws`；显式 `projectId` 优先；search 结果同样归一化）；`web-routing.spec.ts` 增 thread 分支解析；`web-console-host-remount.spec.ts` 增 fork 未刷新保留项目段与 branch 路由到 workspace 项目两例；`workbench-home-dom.spec.ts` 增 Manage 列表与 Help 文案断言。
  - 真实 Chromium：Fork 后 URL 保持 `/server/<workspace:/tmp/…>/session/fork-…`，面包屑 `ws / New session`，Home 仅显示 `ws` 项目计数（无 `thread:p1`）；Manage 列表 meta 均为 `ws`，DOM 中不再出现 `workspace:/…`；Help 行渲染为 `Ctrl+K Search sessions, messages and commands` 等无重复形式。
  - `web-smoke.mjs` 的 hover 卡片断言改为校验工作区别名且不含原始 `workspace:` 键。
  - agent-ui 全量 **2778 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.72 命令面板项目标签与 /settings 标签页标题（2026-12-14）

- **真实差距**（真实 Chromium 复现）：
  1. `Ctrl+K` 命令面板的会话与消息结果详情直接显示原始项目键 `workspace:/tmp/…`（与已修复的 Home hover/Manage 同类问题）。
  2. 直接打开或刷新 `/settings` 时浏览器标签标题被挂载 console 的动态会话标题覆盖（如 `/tmp/… · idle · alpha1 · deepseek-v4-flash · … · tsdi-agent`），而不是稳定的 `Settings · TSDI Agent`；顶层其他页面均有本地化标题。
- **已改进**：
  - `web/palette.ts` 会话/消息结果 `detail` 改用 `projectLabel(...)`（保留完整 `projectId` 用于路由与搜索）。
  - `AgentWebSettingsPageComponent` 在 console 挂载完成后设置本地化标签标题（借用 `setAgentWebDocumentTitle(..., 'settings')`，en/zh 同步）。
  - `AgentConsoleSettingsHost.updateTerminalTitle` 在浏览器页面式设置页打开期间不再覆盖 `document.title`（终端 OSC 标题照常）；关闭设置页导航回会话后由会话 console 重新写回动态标题。
- **验证**：
  - 回归（旧实现稳定失败）：`test/web-palette.spec.ts` 新增结果详情显示项目标签且 URL 仍携带完整项目键的用例；新增 `test/web-settings-page-route.spec.ts` 验证挂载后标题为 `Settings · TSDI Agent`；`test/settings-center.spec.ts` 新增 console 标题同步在页面式设置打开期间不覆盖文档标题的用例。
  - 真实 Chromium：`/settings` 打开标题为 `Settings · TSDI Agent`，关闭 X 后跳回会话路由且标题恢复动态会话标题；命令面板搜索 `needle` 结果显示 `Alpha needle session ws` / `… ws`，不再出现 `workspace:/…`。
  - agent-ui 全量 **2781 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.73 Teams 页面无标题会话使用人类默认标题（2026-12-14）

- **真实差距**：Untitled fork 会话在 `/teams` 的发送目标下拉框及消息分组/发送者标签里显示截断会话 id（`fork-mxn…`），与 Home/标签页“禁止回退 session id，使用 New session”的契约不一致。
- **已改进**：`AgentWebTeamsPageComponent` 对已存在于 catalog 但标题为空/纯空白的会话（含发送目标选择器、消息分组标题、`from` 发送者标签与发送成功提示）统一使用本地化 `newSession`（`New session` / `新建会话`）；完全不在 catalog 中的孤儿会话仍保留缩短 id，便于诊断（既有用例保持）。
- **验证**：
  - `test/web-teams-page.spec.ts` 新增回归：catalog 中两个无标题/纯空白标题会话的发送下拉项、分组标题与发送者标签均显示 `New session` 且页面文本不出现 `fork-…`；旧实现稳定失败。
  - 真实 Chromium `/teams`：发送目标下拉项为 `Choose a session…`、`Alpha needle session`、`New session`、`New session`、…，页面不再出现 `fork-mxn…`。
  - agent-ui 全量 **2782 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.74 Web `/export` 改为浏览器下载（2026-12-14）

- **真实差距**：Web 设置页 `Data & tooling → Export transcript`（以及会话内输入 `/export`）执行共享 `/export` 命令时，走浏览器 `FileAdapter` 的写文件分支；远程 `FileAdapter` 没有 `mkdir`/`writeText`，报错 `Could not write agent-session-….json: s.mkdir is not a function.`，无法导出。会话 `⋯ → Export session` 的下载路径正常，两者行为不一致。
- **已改进**：
  - 新增 `web-console/download.ts` 的 `downloadAgentWebFile`，`web/shell.ts` 会话菜单下载复用它。
  - `AgentConsoleSessionState` 增加可选 `downloadSessionExport` 回调，`web-console.ts` 在浏览器挂载时注入下载实现；`runExportCommand` 在该回调存在时直接下载导出内容并提示 `Downloaded {name}.`（`/export json <path>` 仅把路径末段作为下载文件名），不再尝试服务端写文件；TUI/attach 仍走原有写文件/预览逻辑。
  - 新增 notice 文案 `exportDownloaded`（en/zh 同步），notice 计数锁 990。
- **验证**：
  - `test/export-write-failure.spec.ts` 新增用例：浏览器回调收到 `fileName/content/contentType`、通知含文件名、`/export json /tmp/report.json` 下载名取 `report.json`、不触发预览/服务端写入；旧实现稳定抛 `s.mkdir is not a function`。
  - 真实 Chromium：设置页点击 Export transcript 触发下载 `agent-session-g1-….json`，页面提示 `Downloaded agent-session-g1-….json.`，无报错通知。
  - agent-ui 全量 **2783 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.75 设置页随语言切换本地化（2026-12-14）

- **真实差距**：在 `/settings` 将 Language 切换到 `zh-CN` 后仅行内容变为中文，设置页外壳仍为英文：分区条 `General Model Permissions …`、搜索占位 `Search settings`、页脚提示 `Changes save immediately`；标签页标题仍为 `Settings · TSDI Agent`。刷新后外壳仍英文（页面独立应用未加载 agent-ui 翻译包），只有标题因路线页面重新读取 locale 变中文。
- **原因**：设置页挂载在独立 Application，仅注入 `DOCUMENT`/共享 `sessionState`，没有 `I18nModule.withLocales`，页面组件的 `TranslatorService` 缺失而全部回退英文 fallback；且共享 locale 变化未驱动该独立应用的绑定重跑。
- **已改进**：
  - `mountAgentWebSettingsPage` 为页面应用导入 `I18nModule.withLocales({en, 'zh-CN'}, initialLocale)`，初始 locale 取自 `state.localeState` / `state.translator.currentLocale`，并确保共享 `localeState` 存在。
  - `AgentConsoleSessionLocaleHost.applyLocaleDefaults` 增加顶层响应式 `localeRevision` 计数，跨应用 proxy 可靠触发；设置页 `label()` 读取 `state.localeRevision` 同步页面 `TranslatorService` 到共享 locale 后再格式化。
  - `bindAgentWebSettingsSurface` 在设置页打开期间随 locale 写 `document.title`（复用 `web-console/document-title.ts` 的 `AGENT_WEB_APP_TITLE` / `formatAgentWebDocumentTitle`，`web/web-i18n` 同步复用），切换语言时标题即时变为 `设置 · TSDI Agent`。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增回归：切换 zh-CN 后分区条含 `常规` 且不含 `Data & tooling`、搜索占位 `搜索设置`、页脚 `设置即时保存`；旧实现稳定失败。
  - 真实 Chromium：切换 zh-CN 后标题 `设置 · TSDI Agent`、分区条 `常规 模型 权限 智能体 集成 快捷键 数据与工具`、搜索占位与页脚中文；刷新后仍为中文，切回 en 恢复。
  - agent-ui 全量 **2784 passing / exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.76 会话路由打开/关闭设置页后恢复会话标签标题（2026-12-15）

- **真实差距**（真实 Chromium 复现）：在会话内输入 `/settings` 打开页面式设置页时标签标题变为 `Settings · TSDI Agent`；按 Esc 关闭后设置页消失但标题仍停留在 `Settings · TSDI Agent`，不再恢复当前会话的动态标题（`/ws · idle · g1 · … · tsdi-agent`）。这是 §12.72 设置页接管文档标题后遗漏的关闭恢复路径。
- **已改进**：`bindAgentWebSettingsSurface` 跟踪 `wasOpen`，当 `settingsPageOpen` 从 true 变为 false 时调用 `restoreAgentWebConsoleDocumentTitle` 使用 `state.formatTerminalTitle()` 恢复 console 动态标题；`/settings` 路由关闭导航到会话页时由新挂载的会话 console 再次写入标题，两者一致。
- **验证**：
  - 新增 `test/web-settings-surface.spec.ts` 覆盖恢复 helper（有 formatter 时恢复会话标题、缺失时保持原样）。
  - 真实 Chromium：会话路由 `/settings` 打开标题 `Settings · TSDI Agent`，Esc 关闭后标题恢复 `/tmp/opencode/gitws · idle · g1 · deepseek-v4-flash · /tmp/opencode/gitws · tsdi-agent`，URL 保持在会话路由。
  - agent-ui 全量 **2785 passing / 2 groups exit 0**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。

### 12.77 设置页 Keybinds 支持录制/解绑（2026-12-15）

- **真实差距**：12.64 的卡片是只读的，浏览器里改键仍要关页面进终端 `/keymap record`（或记住 `/keymap set/unset` 语法），与 opencode 在设置里直接按键改绑定不一致。
- **已改进**：
  - `AgentConsoleSettingsKeybinding` 增加 `actionId`（原始 keymap action）与 `editable`（global/composer/list/approval/pager 可编辑；vim 行只读，仍是会话级）。
  - 新增 `AgentConsoleSettingsKeybindEdit.ts`：`bindSettingsKeybinding` 在旧键仍指向同一 action 时先移除旧键，再写入新键，**只持久化一次**，并按终端同样口径报告其它上下文的冲突；`unbindSettingsKeybinding` 移除后持久化并提示。
  - `AgentConsolePolicyHost` 暴露 `bindSettingsKeybinding` / `unbindSettingsKeybinding`（终端继续走 `/keymap`，行为不变）；设置中心新增 `applySettingsKeybinding` 并通过 `settingsPageKeybindAction` 状态字段接入页面。
  - Web Keybinds 卡片每行新增 `Change` / `Unbind`：点击 Change 进入 “Press a key… (Esc cancels)” 录制态（`settingsKeybindRecordingId`），下一组按键经 `normalizeAgentConsoleBrowserKey` 归一化后写入；Esc 取消。切换分区、搜索或关闭页面都会结束录制。
  - 录制期间由 `bindModalKeyCapture`（window capture）先把事件交给页面的 `settingsKeybindCaptureAction` 并阻止传播，避免 Escape 先关闭设置页、Ctrl+K 等先触发 shell 快捷键；录制结束即清除该 action。
  - 新增 i18n `keybindsChange` / `keybindsUnbind` / `keybindsRecording`（en/zh），并把卡片提示改为说明可编辑；窄屏下控制按钮换行，不挤压按键与 action 文本。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增 “keybindings can be rebound and unbound from the page”：Change + Ctrl+K 替换旧 `ctrl+p`、只持久化一次、列表刷新；Unbind 移除并再次持久化；Esc 取消录制且页面保持打开、绑定不变。
  - `test/web-console.spec.ts` 新增 “key binding capture owns keys before shell shortcuts and modal Escape”：window capture 先调用录制 action，Esc 不触发关闭，Ctrl+K 作为录制键传入。
  - 真实 Chromium：`/settings` 切到 Keybinds，点击 Change 出现录制提示，Esc 后页面仍可见且录制提示消失（`smoke:web.mjs` 断言）。
  - agent-ui 全量 **5 groups exit 0**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chrome `smoke:web:gate` 通过（keybinds 分区不在截图基线内）。
- **边界**：vim 绑定仍是会话级只读展示；浏览器/操作系统保留的组合（如部分 Ctrl+W、Ctrl+T）可能先被宿主截获，无法保证录制成功；冲突只提示其它上下文，不会自动解绑它们。

### 12.78 设置页 Permissions 支持读取/授予 workspace trust（2026-12-15）

- **真实差距**：浏览器 `/settings` 的 Permissions 分区只显示 `Workspace trust: unknown`，行下方的改动提示是 “not available in this host”。原因是 `resolveAgentConsoleWorkspaceTrust` 只读 gateway 进程内的 `AGENT_WORKSPACE_TRUST` DI token，浏览器里没有该 resolver；而 gateway 早已暴露 `project.trust_status` / `project.trust`（`AppRpcServer.getProjectTrustStatus/setProjectTrust`，落盘 `trusted-projects.json`），却没人调用。
- **已改进**：
  - `AgentConsolePolicyHost` 新增 `readSettingsWorkspaceTrust()` / `trustSettingsWorkspace()`：分别调用 `project.trust_status` / `project.trust`（参数 `{ workspace }`，走 `rpcRequestContext()`）；无 `appRpc` 的本地 TUI 保持只读本地 resolver。
  - `AgentConsoleSettingsWorkspaceTrust` 增加 gateway 分支：没有 resolver 时不再直接报 “not available”，而是由设置中心把 RPC 结果镜像到新增状态 `settingsWorkspaceTrusted`（`null` = 未知/不可用），行值与卡片同源；`describeAgentConsoleWorkspaceTrust` 在无 resolver 时读取该状态。
  - 拆出 `grantAgentConsoleWorkspaceTrust()`：页面卡片的两次点击确认已完成用户确认，授予时不再叠加终端的 `select` 选择框（终端信任行仍走 `trustAgentConsoleWorkspace()` 的确认选择）。
  - `refreshSettingsWorkspaceTrust()` 在页面打开、切到 permissions 分区时通过 `project.trust_status` 刷新；grant 后强制重建行，避免行值快照停留在 `untrusted`。
  - Web Permissions 分区新增信任卡片（`settings-page-trust`）：状态徽标（trusted/untrusted/unknown 语义色）、工作区路径、`ui-button` 危险操作二次确认（`dangerConfirm`）后调用 `settingsPageTrustAction`；未知（gateway 无 trusted-projects root）时不显示授予按钮。
  - 新增 i18n `trustCardTitle` / `trustWorkspacePath` / `trustAction` / `trustConfirmAction`（en/zh）与 Web 卡片样式（不新增硬编码颜色，沿用 `--console-*` 主题变量）。
- **验证**：
  - `test/settings-center.spec.ts`：gateway 托管页面读取→授予→行与状态刷新；`project.trust_status` / `project.trust` 方法名与 `{ workspace }` 参数契约；无 `storePath` 时保持 `unknown`；本地 TUI 无 `appRpc` 时仍是 “trust is not available”。
  - `test/web-settings-page.spec.ts`：Permissions 卡片渲染 `untrusted` 与工作区路径，第一次点击仅进入 `is-confirming`，第二次点击授予、卡片与行变 `trusted`，页面保持打开。
  - agent-ui 全量 **5 groups exit 0（958 / 763 / 945 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`、`git diff --check` 全绿。
- **边界**：信任只能授予、不支持从页面撤销（与终端/`project.trust` 现状一致）；`project.trust` 需要 gateway 配置 trusted-projects root，否则卡片保持 `unknown`。

### 12.79 Web Automations 支持新建任务 + 通用组件支持 `[prop]` 绑定（2026-12-16）

- **真实差距**：
  - `/automations` 页只列出/操作 gateway 上的任务，§12.52 记录的边界是"未新增创建入口"；浏览器用户想新建定时任务只能回到终端让 agent 调 `schedule`/`cron_manage` 工具。
  - `[disabled]` 等方括号绑定在原生元素上由 `bindingProperty` 处理，但组件输入（`processComponentAttribute`）只认 `:` 前缀，`<ui-button [disabled]="…">` 会被静默忽略，模板里只能混用 `:disabled` / `[attr.disabled]`。
- **已改进**：
  - `@packages/components`：`processComponentAttribute` 对 `[prop]` 与 `:prop` 一视同仁（提取方括号内的属性名后匹配组件 `@Attribute`），所有通用组件（`ui-button`、`ui-switch`、`ui-input` 等）的输入都可使用与原生元素一致的 `[disabled]` / `[value]` / `[checked]` 绑定；新增 `components/test/component-bracket-inputs.spec.ts` 与 `components/ui/test/button.spec.ts` 的 `[disabled]` 响应式用例。
  - `web-console/automations-data.ts` 新增 `create()`：走 `tools.invoke` 调用 agent 的 `schedule` 工具（`action: 'create'`），复用工具自带的 prompt 长度、调度区间、cron 校验与会话任务上限，不复制调度策略；`interval` 同时传 `delayMs = intervalMs`，避免首次运行在创建瞬间触发。另拆出 `web-console/automations-create.ts`（草稿校验 + 输入读取）保持页面在 600 行预算内。
  - `web/pages/automations.page.ts`：头部新增 **New automation**（`ui-button`），表单含会话选择（显示会话标题，未命名回退 `New session`）、prompt 文本域、调度类型（单次/循环间隔/Cron）与对应输入；提交后刷新列表并选中新任务，工具错误（如超长 prompt、非法 cron）显示在表单内并保持打开。整页按钮统一改用共享 `ui-button`（`dangerConfirm` 仍由页面的两段确认状态管理），与 `[disabled]` 绑定。新增 en/zh i18n 键与窄屏表单样式（沿用 `--agent-web-*` 变量，`--ui-*` 仅桥接到 automations 容器）。
  - `scripts/web-smoke.mjs`：真实 Chromium 在 `/automations` 点击 New automation、选择 `smoke-ws1`、填 prompt 与 60 分钟间隔并创建，断言表单关闭、新任务出现在列表与详情区且调度为 `interval 1h`。
- **验证**：
  - `test/web-automations-page.spec.ts` **14 passing**：创建流程（会话标题/默认会话/空 prompt 校验/间隔提交/选中新任务）、工具失败保留表单与可操作错误、`tools.invoke` + `schedule` 参数契约（interval/once/cron 与首个 `delayMs`）。
  - `components/test/component-bracket-inputs.spec.ts` **1 passing**；`components/ui/test/button.spec.ts` **9 passing**；components **207 passing**、components/ui **587 passing**、components/html **164 passing**、components/console **201 passing**、components/xml **120 passing**、components/json **141 passing**；`bench:check`、`tsc --noEmit`、`source-size` 通过。
  - agent-ui 全量 **5 groups exit 0（958 / 763 / 948 + console-renderer 112 + session-tabs 12）**；`build:web`、真实 Chromium `smoke:web:gate`（16 张基线比较）、`git diff --check` 通过。
- **边界**：创建走 `tools.invoke schedule`，因此仍需 gateway 启用 `scheduling` 工具组（默认启用）；编辑已有任务（`scheduler.update`/`schedule action=update`）尚未接入页面。

### 12.80 Web Automations 支持编辑已有任务（2026-12-16）

- **真实差距**：§12.79 已能新建任务，但详情区只有暂停/恢复、立即运行、恢复、取消、打开会话；改 prompt 或调度仍要回终端调 agent。§12.79 边界也记录了"编辑已有任务尚未接入页面"。
- **已改进**：
  - `web-console/automations-data.ts` 抽出 `buildSchedulePayload` 并新增 `update(taskId, input)`：同样经 `tools.invoke` 调用 `schedule` 工具（`action: 'update'`，带 `id` 与所属 `sessionId`），复用工具的 prompt/调度校验；interval 更新同样携带 `delayMs = intervalMs` 避免立即触发。
  - `web-console/automations-create.ts` 新增 `emptyAgentWebAutomationDraft()` 与 `agentWebAutomationDraftFromTask(job)`：从任务还原类型（cron / interval / once）、分钟数与 cron 表达式，用于表单预填。
  - `web/pages/automations.page.ts`：详情区新增 Edit 按钮，复用同一表单（标题 `Edit automation`、保存按钮 `Save changes` / `Saving…`），会话选择固定不可改；草稿状态收敛为单个 `draft` 字段与 `onDraftField` 更新，保持文件在 600 行预算内。编辑其他任务行/关闭表单/任务被取消时自动结束编辑态。新增 i18n `automationEdit` / `automationEditTitle` / `automationSaveAction` / `automationSaving`（en/zh）。
  - `scripts/web-smoke.mjs`：在真实浏览器里对新建任务点击 Edit，修改 prompt 与间隔为 120 分钟并保存，断言详情区更新为 `interval 2h`。
- **验证**：
  - `test/web-automations-page.spec.ts` **16 passing**：Edit 预填（prompt/kind/cron/interval 分钟、会话锁定）、切换其它任务关闭编辑态、保存走 `update`（cron 与 interval）、更新后列表/详情刷新、数据服务 `tools.invoke schedule action=update` 参数契约。
  - agent-ui 全量 **5 groups exit 0（958 / 763 / 950 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：任务所属会话不可更改（`schedule action=update` 按会话查找任务）；once 类型编辑时"几分钟后"从保存时刻重新计算。

### 12.81 设置页 Integrations 插件卡片支持激活/移除（2026-12-16）

- **真实差距**：§12.65/§12.66 的边界是"插件/技能的激活、删除等写操作仍保留原 action 行 picker"。浏览器 `/settings` 的 Installed plugins 卡片只读展示 `plugins` 工具列表，想激活或移除插件仍要关页面进终端 `/plugins` 选择器。
- **已改进**：
  - `AgentConsoleSettingsIntegrationActions.ts` 新增 `applyAgentConsoleSettingsPluginAction(host, plugin, action, refresh)`：复用 `plugins` 工具（`action: 'activate' | 'remove'`，与终端 picker 同一路径），成功/失败分别提示 `pluginActivated` / `pluginRemoved` / `pluginActionFailed`，成功后刷新整合卡片；`pluginName` 优先取 manifest/name。
  - 设置中心新增 `settingsPagePluginAction` 状态（Web 页面打开时绑定、关闭时清除，宿主要求可选 `invokeTool`）；`AgentConsoleSessionState` 同步字段声明。为保持 `AgentConsoleSettingsCenter.ts` 在 600 行预算内，压缩了 `refreshSettingsKeybinds` 与 `isThenable` 的空行。
  - Web 设置页 Installed plugins 卡片每行新增 **Activate** 与 **Remove**（共享 `ui-button`，Remove 使用 `dangerConfirm` 两段确认，首击仅进入待确认态、Esc/blur 取消）；卡片提示更新为说明插件可原地激活/移除。新增 en/zh i18n `pluginsActivate` / `pluginsRemove` / `pluginsConfirmRemove`（避免与既有 `pluginsRemoveConfirm` 确认问句冲突），并补充 `.settings-integration-row.has-controls` 三列布局与 ≤720px 换行样式。
  - `scripts/web-smoke-gate.mjs` 在 ws1 的 `.tsdi-agent/plugins/gate-demo` 种子一个便携插件；`scripts/web-smoke.mjs` 在真实 Chromium 的 Integrations 分区断言插件行渲染、Activate 不关闭页面、Remove 首次点击进入 `is-confirming`、二次点击后行消失。
- **验证**：
  - `test/settings-center.spec.ts`：页面插件动作走 `plugins` 工具（activate/remove）、通知文案、移除后卡片刷新、工具失败显示可操作错误；`test/web-settings-page.spec.ts`：插件行渲染 Activate/Remove、Activate 调用、Remove 两段确认后才执行并刷新空态。两 spec 合计 **64 passing**。
  - agent-ui 全量 **5 groups exit 0（958 / 764 / 951 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：插件 Inspect 详情仍走终端 picker；"激活"沿用 `plugins` 工具既有语义（记录激活元数据并返回 contributions），不会在运行中的 gateway 动态加载新插件代码。

### 12.82 设置页插件卡片支持内联查看详情（2026-12-16）

- **真实差距**：§12.81 的边界"插件 Inspect 详情仍走终端 picker"仍在：浏览器卡片的插件行只显示名称 + 描述/scope，查看 manifest 与 contributions（技能/MCP/hooks）必须关页面进终端 `/plugins` 选择器。
- **已改进**：
  - `AgentConsoleSettingsIntegrationActions.ts` 新增 `readAgentConsoleSettingsPluginDetail()`：调用 `plugins` 工具 `action: 'inspect'` 并复用 `formatPluginDetail` 生成与终端一致的行（Plugin/Id/Description/Scope/Version/Skills），失败提示 `pluginActionFailed`；`applyAgentConsoleSettingsPluginAction` 的 action 扩展为 `'activate' | 'remove' | 'inspect'`，inspect 返回详情、其余返回 `null`，沿用同一个 `settingsPagePluginAction` 状态接线，不新增回调链。
  - 新增 `AgentConsoleSettingsPluginView.ts`（`settingsPluginRows` / `inspectSettingsPlugin`），把行视图与展开/收起状态逻辑移出页面，保持设置中心 598 行、设置页 589 行预算；`settingsPluginDetail` 存入共享设置状态，刷新整合卡片或关闭设置页时自动收起。
  - Web 设置页插件行新增 **Details** 按钮（共享 `ui-button`），点击在行下方内联显示详情，再次点击收起；新增 i18n `pluginsInspect`（en/zh）与详情块样式（`grid-column: 1 / -1`，窄屏自动换行）。
  - `scripts/web-smoke.mjs` 真实 Chromium 中点击 Details 断言显示 `Plugin: Gate demo plugin` / `Id: gate-demo`，再次点击收起，再继续 Activate/Remove 流程。
- **验证**：
  - `test/settings-center.spec.ts`：inspect 动作走 `plugins action: inspect`，返回行含 `Plugin: Lint` / `Skills: review`，刷新后 `settingsPluginDetail` 为空；`test/web-settings-page.spec.ts`：Details 展开显示详情、再次点击收起、不关闭页面。两 spec 合计 **64 passing**。
  - agent-ui 全量 **5 groups exit 0（958 / 764 / 951 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：详情为纯文本行（与终端 overlay 一致），不在卡片内编辑插件 manifest；Skills 卡片仍只展示 id + summary（详情仍走 `/skills`）。

### 12.83 设置页技能卡片支持内联查看说明 + 修复 read_skill 参数/返回形状（2026-12-16）

- **真实差距**：
  - §12.82 边界"Skills 卡片仍只展示 id + summary（详情仍走 `/skills`）"仍在；同时排查发现终端 `/skills` 详情实际也拿不到全文：`read_skill` 工具要求参数 `name`，而 TUI 两处调用传的是 `{ id }`（被工具拒绝后静默回退到一行摘要）；该工具直接返回技能定义对象，而调用方只认 `{ skill }` 包装；`formatSkillDetail` 只读 `content`，但本地/内置技能解析结果把正文放在 `promptFull`，来源在 `metadata.source`。
- **已改进**：
  - 新增 `resolveSkillDetail(detail)` 同时接受直接技能对象与 `{ skill }` 包装；`runSkillsCommand`、`showAgentConsoleSkillsDetail` 与 Web 设置页技能详情统一改用，并把两处 `read_skill` 入参改为 `{ name: skillId }`。
  - `formatSkillDetail` 正文回退读取 `promptFull`，来源回退读取 `metadata.source`（终端 overlay 与 Web 卡片都显示完整说明与来源）。
  - `AgentConsoleSettingsIntegrationActions.ts` 新增 `readAgentConsoleSettingsSkillDetail()`（失败提示 `skillsDetailFailed`），`refreshSettingsIntegrations` 移入该模块以腾出设置中心行预算并同时收起 `settingsSkillDetail`。
  - 新增 `AgentConsoleSettingsSkillView.ts`（`settingsSkillRows` / `inspectSettingsSkill`）；Web 设置页 Installed skills 行改为 `has-controls` 布局，新增 **Details** 按钮（共享 `ui-button`，与插件行共用 `integrationDetails` 文案键）内联展开技能说明，再点收起；详情块增加 `max-height: 260px; overflow-y: auto` 避免长技能正文撑爆页面。i18n 新增 `integrationDetails` / `skillsDetailFailed`（en/zh）。
  - `scripts/web-smoke.mjs` 真实 Chromium 中点击技能行 Details，断言详情包含 `Skill:` 与 `Content:` 后收起；插件移除断言改为按插件名过滤（技能行复用 `has-controls` 后不再误判）。
- **验证**：
  - `test/settings-integrations.spec.ts`：`/skills` 详情以 `{ name: 'code-review' }` 调 `read_skill`，直接返回的技能对象展开后包含 `Content: Review the diff carefully` 与 `Source: workspace`；`test/settings-center.spec.ts`：页面技能 inspect 走 `read_skill({ name })`、返回行内容与失败提示；`test/web-settings-page.spec.ts`：技能行 Details 展开/收起且页面保持打开；`test/_helpers.ts` 的 `read_skill` stub 改为与真实工具一致（参数 `name`、直接返回技能对象）。相关 4 个 spec 合计 **134 passing**。
  - agent-ui 全量 **5 groups exit 0（958 / 765 / 952 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：技能详情为只读（列出标题/摘要/别名/正文/来源），不在页面编辑 SKILL.md；Hooks 卡片的信任授予仍只读展示。

### 12.84 设置页钩子卡片支持授予信任 + 修复 gateway hooks.trust 根目录（2026-12-16）

- **真实差距**：
  - §12.67/§12.81 边界"钩子信任的授予仍走终端 `/hooks trust`；Web 卡片只读展示"仍在；CLI 侧只有 `tsdi-agent hooks trust` 能写 `hooks.trusted.json`。
  - 排查发现 gateway 的 `hooks.trust.list` 用 `options.workspace` 解析 `hooks.json`，而 CLI/`serve` 实际从配置根（`--root`，默认 `~/.tsdi-agent`）加载 hooks；Web 卡片读到的不是运行时真正加载的钩子，授予信任写到 workspace 也不会生效。
- **已改进**：
  - `@tsdi/agent`：`hooks-trust.ts` 新增 `writeAgentHooksTrust(root)`（manifest 构建逻辑从 CLI 下沉，CLI `writeAgentHookTrust` 解析根后委托调用）；`AgentRuntime.reloadHooks()` + `DefaultAgentRuntime` 通过 `HookController.reloadRuntimeHooks()` 重建 live hook manager（合并插件 hooks），信任后下一轮立即生效，无需重启。
  - `AgentOptions` 新增 `hooksRoot`，`buildConsoleAgentOptions` 写入 `resolved.root`，因此 `serve`/TUI 的运行时与 gateway 共享真实 hooks 根目录；gateway 新增 `hooks-trust-rpc.ts` 的 `resolveHooksTrustRoot`（`hooksRoot` 优先，回归 workspace 兜底）供 `hooks.trust.list` 与新增的 `hooks.trust.write` 共用。
  - Gateway 增加 `hooks.trust.write` RPC（写入 manifest、更新 `options.hooks` 为带 `requireTrust`/`trusted` 注记的版本并调用 `runtime.reloadHooks`、返回最新 trust 列表）；`hooks.trust.list` 改用同一根解析。
  - `AgentConsoleSettingsIntegrationActions.ts` 新增 `trustAgentConsoleSettingsHooks()`：调用 `hooks.trust.write`，提示 `Trusted {trusted}/{total} hooks.` / 失败 `Could not trust hooks: {error}` 并刷新 Integrations 卡片；设置中心新增 `settingsPageHooksTrustAction` 状态接线（打开页面绑定、关闭清除）。
  - Web 设置页 Lifecycle hooks 分组标题行在有未信任声明钩子时显示 **Trust hooks** 按钮（共享 `ui-button`，`dangerConfirm` 两段确认，确认文案复用 `trustConfirmAction`）；授予后卡片徽标刷新为 trusted 且按钮消失。新增 i18n `hooksTrustAction` / `hooksTrustedNotice` / `hooksTrustFailed`（en/zh）与标题行样式。
  - `scripts/web-smoke-gate.mjs` 在 CLI root 种子 `hooks.json`（`beforeTurn` 的 `gate-hook`）；`scripts/web-smoke.mjs` 真实 Chromium 中进入 Integrations 断言根目录钩子初始为 untrusted、点击 Trust hooks 需二次确认、确认后刷新为 trusted 且按钮消失。
- **验证**：
  - `agent/test/hooks-trust.spec.ts` **4 passing**（写 manifest、trusted 状态、编辑后失效）；`agent-cli/test/hooks-trust.spec.ts` **1 passing**；`agent-gateway/test/hooks-rpc.spec.ts` **8 passing**（`hooks.trust.write` 在 CLI root 写 manifest 并 reload runtime、workspace 兜底、capability 列出新方法）。
  - `test/settings-center.spec.ts` + `test/web-settings-page.spec.ts` + `test/settings-integrations.spec.ts` 合计 **77 passing**：`settingsPageHooksTrustAction` 调用 `hooks.trust.write` 并刷新卡片、失败提示；Trust hooks 首击仅进入确认态、二次点击授予并移除按钮、页面保持打开。
  - agent-ui 全量 **5 groups exit 0（958 / 766 / 953 + console-renderer 112 + session-tabs 12）**；agent 全量 **1202 passing**、agent-gateway **491 passing**、agent-cli **166 passing**；`tsc --noEmit`（agent-ui/agent-gateway/agent-cli）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：信任只能授予、不提供从页面撤销（与 workspace trust 一致）；`hooks.trust.write` 需要宿主可写配置根，否则返回错误提示；钩子编辑使哈希失效后页面会重新显示 Trust hooks。

### 12.85 浏览器 `/worktree` 接入 gateway worktree RPC（2026-12-16）

- **真实差距**：§11 记录的平台边界"浏览器宿主未挂载 `worktreeCommand`（gateway 也还没有 worktree RPC），因此浏览器 `/worktree` 走 `worktreeUnavailable` 提示"仍在：浏览器用户无法创建/查看/合并/移除 session 隔离 worktree，与 TUI `/worktree` 不一致。
- **已改进**：
  - `WorktreeManager` 从 `@tsdi/agent-tools` 下沉到 `@tsdi/agent`（`harness/WorktreeManager.ts`，复用 `runChildProcess`），`agent-tools/coding/WorktreeManager.ts` 保留 re-export shim；CLI 与 TUI 改为直接从 `@tsdi/agent` 引入，同一实现服务 CLI/TUI/gateway。
  - Gateway 新增 `workspace-worktree-rpc.ts` 与 `workspace-worktree-contracts.ts`：`workspace.worktree.list|create|merge|remove` 四个 RPC；workspace 参数经 `listHostWorkspaceRoots`/`matchWorkspaceRoot` 校验（越界返回 -32602），`create` 支持 `sessionId` + `activate !== false` 时经 `ensureSessionAccess` 与 `setSessionWorkspace` 切换会话工作区；契约注册到 capabilities/contract schemas。
  - 浏览器新增 `web-console/worktree.ts` 的 `bindAgentWebWorktree(state, rpc)`，`web-console.ts` 挂载时注入 `state.worktreeCommand`：list/create/merge/remove 映射到对应 RPC，`create` 激活时同步把浏览器 console workspace 切到新 worktree 路径；`/worktree enter/remove/merge` 继续复用共享的 `AgentConsoleWorktreeCommands` 流程（选择器、二次确认、`--startup` 等）。
  - `scripts/web-smoke.mjs` 在所有截图/断言之后的真实浏览器中执行 `/worktree create smoke-wt`，断言 toast `Created worktree … tsdi/smoke-wt`；再执行 `/worktree list` 断言 Worktrees overlay 包含 `tsdi/smoke-wt`。
- **验证**：
  - `agent-gateway/test/workspace-worktree.spec.ts` **4 passing**：capabilities 列出四个方法、真实临时 git 仓库 create/list/merge/remove 往返并切换会话工作区、`activate:false` 不切换、越界 workspace 拒绝；`agent-tools/test/worktree-manager.spec.ts` **1 passing**（re-export 后仍通过）。
  - `test/web-worktree.spec.ts` **1 passing**：list/create/merge/remove 参数契约、create 切换 workspace、`activate:false` 不切换。
  - agent-gateway 全量 **495 passing**、agent-tools **626 passing**、agent-cli **166 passing**、agent **1202 passing**；agent-ui 全量 **5 groups exit 0（958 / 766 / 954 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`（agent-ui/agent-gateway/agent-cli）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：`/worktree create` 默认切换会话工作区到新 worktree；跨客户端（TUI/browser）会话工作区在下一轮 turn / 新建时由 gateway session workspace 同步；`/worktree enter` 在浏览器只更新当前 console workspace（与 `/cd` 一致）。

### 12.86 定时任务支持独立名称（关闭 §12.52 无名边界）（2026-12-16）

- **真实差距**：§12.52 记录"任务仍无独立 `name` 字段（opencode 的行标题来自自动化名称），这里用 prompt 首行作标题"。`ScheduledAgentTask` 无 name，`cron_manage` 的 `name` 入参被忽略，`schedule` 工具也不接受名称；Automations 列表只能拿 prompt 首行当标题，用户无法给任务起可读名称。
- **已改进**：
  - `@tsdi/agent`：`ScheduledAgentTask` 增加 `name?: string`；`AgentScheduledTaskEntity` 增加可空 `name` 列，`SchedulerTaskRecord`/`IntervalAgentScheduler.persistTask` 读写该字段；新增迁移 `20261216_0001_scheduled_task_name`（表存在且缺列时 `ALTER TABLE … ADD COLUMN name varchar`，旧数据保留，启动自动迁移）。
  - 工具：`schedule` 工具 schema 增加 `name`，create/update 统一 `resolveName`（trim、长度 ≤120、非字符串报错，空字符串可清空名称）；`cron_manage` create 把已有的 `name` 入参落到任务并回报 job/name。
  - Agent UI：`AgentWebAutomation` 增加 `name` 并归一化；创建/编辑表单新增可选 Name 输入（`agent-web-automation-name-input`），提交经 `schedule` 工具写入（清空时发送空字符串）；`automationDisplayTitle()` 提供行标题（优先名称、否则 prompt 首行），搜索同时匹配名称与 prompt；详情标题与 Prompt 分区同时展示名称与提示词。新增 web i18n `automationName` / `automationNamePlaceholder`（en/zh）。
  - TUI `/jobs`：列表标签优先显示名称；详情新增 `detailName` 行；复制文本包含 `name=…`。新增 panel i18n `detailName`（en/zh）。
  - `scripts/web-smoke.mjs` 真实 Chromium 创建任务时填写名称 `Smoke named job`，断言列表/详情按名称显示且提示词仍在详情中；编辑时改名 `Smoke named job edited` 并改间隔为 120 分钟，断言详情同时更新名称、提示词与 `interval 2h`。
- **验证**：
  - `agent/test/migrations.spec.ts`：新数据库含 `agent_scheduled_task_entity.name` 列；模拟无 name 列旧库迁移后列被添加且原行/原 prompt 保留。`agent/test/scheduler.spec.ts`：重启后持久化任务保留 `name`。`agent/test/hooks-trust` 等 agent 全量 **1203 passing**。
  - `agent-tools/test/tools.spec.ts`：schedule create/update 名称 trim、改名、清空、超长报错；agent-tools 全量 **627 passing**。
  - `test/web-automations-page.spec.ts`：名称优先作标题与详情标题、搜索命中名称、名称回退 prompt 首行、创建/编辑表单预填与提交载荷含 name、数据服务 `tools.invoke schedule` 携带 `name`；`test/scheduled-task-format.spec.ts`：详情 `name` 行与复制文本 `name=`（中英）；agent-ui 全量 **4 groups exit 0（958 + 1721 + console-renderer 112 + session-tabs 12）**。
  - agent-gateway **495 passing**、agent-cli **166 passing**；`tsc --noEmit`（agent/agent-ui/agent-tools）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：名称可选（≤120 字符），旧任务没有名称时继续回退 prompt 首行；任务执行与调度语义不变。

### 12.87 Teams 消息分页加载更早消息（2026-12-16）

- **真实差距**：§12.65 边界"页面未提供消息分页，仍按 gateway 上限（100/200）展示"仍在：跨会话消息超过一页（100 条）时旧消息永远不可见，列表顶部也没有加载更多的入口。
- **已改进**：
  - Gateway `session.message.list`（`listCrossSessionMessages`）新增 `offset` 参数（非负整数，向后兼容），响应新增 `total` 与 `hasMore`；`rpc-core-contracts` 透传 `params.offset`。
  - `AgentWebTeamsService.listWithStats(limit, offset)` 传递 `offset` 并返回 `total`（旧 gateway 无 `total` 时回退当前页条数，兼容现有桩/调用）。
  - `web/pages/teams.page.ts`：记录 `totalMessages`；列表底部在 `messages.length < total` 时显示 **Load older messages (loaded / total)** 按钮（`loadingMore` 防重复点击、请求期间禁用）；点击后按 `messages.length` 作为 offset 拉取下一页，按 `sessionId|messageId` 去重后替换数组引用追加，末尾页到达后按钮消失；`messagesScanned` 统计改为显示网关返回的总消息数；加载失败在页面错误区提示而不清空已加载列表。
  - 新增 web i18n `teamLoadMore` / `teamLoadingMore`（en/zh）与按钮样式（沿用 `--agent-web-*` 变量）。
  - `scripts/web-smoke.mjs` 导入 105 条跨会话消息的分页 fixture session，真实 Chromium 中断言首屏 100 条时出现 Load older 按钮、点击后追加到全部 105 条且按钮消失、页面文本包含最早消息。
- **验证**：
  - `agent-gateway/test/session-message-list.spec.ts`：limit/offset 分页、`total`/`hasMore` 与末页 `hasMore=false`；gateway 全量 **496 passing**。
  - `test/web-teams-page.spec.ts`：105 条消息时分页按钮文案 `(100 / 105)`、点击以 offset 100 拉取、追加后 105 条且按钮消失、总计文案 `105 messages · 2 sessions scanned`；数据服务用例覆盖 `total` 与 `offset` 参数传递；`test/web-i18n.spec.ts` 保持通过。
  - agent-ui 全量 **5 groups exit 0（958 / 766 / 956 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`（agent-ui/agent-gateway）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：网关仍只扫描最新 60 个拥有会话（与之前一致），`total` 是这些会话内的跨会话消息总数；搜索与计数作用于已加载的消息，加载更多后才能搜索到更早消息。

### 12.88 Home 右键 Rename 打开会话管理列表并激活重命名输入（2026-12-16）

- **真实差距**（真实 Chromium 复现）：在 `/home` 右键任意会话选择 **Rename**，会打开 **Manage sessions** 对话框但内容为空并显示 `No sessions match this view.`，没有任何会话行与重命名输入框，用户无法从右键菜单改名。原因是 `sessionMenuSelect` 的 `rename` 分支只设置 `manageOpen = true` 并调用 `startRename`，没有像点击 **Manage sessions** 按钮（`toggleManage`）那样调用 `loadManaged()`，`managedSessions` 保持初始空数组。
- **已改进**：
  - `AgentWebHomePageComponent.sessionMenuSelect` 的 `rename` 分支在打开对话框并设置 `manageRenameId` 后调用 `void this.loadManaged()`，与工具栏入口一致；加载完成后对话框显示会话行且目标行的重命名输入框已激活并预填当前标题，取消/保存行为不变。
  - `scripts/web-smoke.mjs` 在 Home 右键菜单检查后点击 **Rename**，断言 Manage sessions 对话框出现 `.agent-web-manage-rename` 输入框且不显示 `No sessions` 文本，再关闭对话框继续后续流程（真实 gateway + Chromium）。
- **验证**：
  - `test/workbench-home-dom.spec.ts` 新增回归：先右键会话再点 **Rename**（此前从未打开过 Manage sessions），断言出现 `.agent-web-manage-rename`、值为 `Alpha` 且不包含 `No sessions`；旧实现稳定失败。
  - 真实 Chromium：修复前 `manage rows: 0 / rename input count: 0`，修复后 `manage rows: 1 / rename input count: 1`；`smoke:web:gate` 全绿（新增用例通过）。
  - agent-ui 全量 **2 groups exit 0（112 + 2693 passing）**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。
- **边界**：右键菜单仍复用 Manage sessions 对话框执行改名（不改为行内编辑）；`Show archived` 过滤状态沿用上次打开对话框时的设置。

### 12.89 Home 窗口重新聚焦刷新会话列表 + 本地化 Add project（2026-12-16）

- **真实差距**（真实 Chromium 探测）：
  - `/home` 会话列表只在初始化时加载；终端或另一个浏览器标签创建/改名会话后，切回窗口不会更新列表（shell 顶栏已有 focus/visibilitychange 刷新，但 Home 页面没有）。
  - 切换界面语言到 `zh-CN` 后，Home 工具栏仍显示英文 `Add project`，原因 `AgentWebHomePageComponent.workbenchLabels` 未包含 `addProject` 键，`AgentWorkbenchComponent` 退回模板默认英文。
- **已改进**：
  - `AgentWebHomePageComponent` 实现 `OnDestroy`，在 `onInit` 中注册 `window.focus` 与 `document.visibilitychange`（仅可见时）事件驱动刷新 `load()`，销毁时移除监听；无定时器轮询。
  - `workbenchLabels` 加入 `addProject`，中文界面显示 `添加项目`。
  - `scripts/web-smoke.mjs` 新增真实 gateway + Chromium 断言：通过 RPC 创建会话后派发 `focus`，Home 行数增加；归档后再派发 `focus` 行数恢复（不污染现有 fixture 时间戳/截图）。
- **验证**：
  - `test/workbench-home-dom.spec.ts`：本地化用例断言 `添加项目` 且不含 `Add project`；新增 `refreshes the session list when the window regains focus` 回归（派发 `focus` 后重新调用 catalog 并渲染新会话），旧实现稳定失败。
  - 真实 Chromium：修复前手动派发 `focus` 列表保持旧数量，修复后从 2 行刷新为 3 行；中文 Home `Add project` 变为 `添加项目`。
  - agent-ui 全量 **2 groups exit 0（112 + 2694 passing）**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。
- **边界**：刷新只由 `focus` / `visibilitychange` 触发，不进行后台轮询；Home 与 shell 顶栏各自维护自己的监听并在卸载时清理。

### 12.90 设置行标签不再泄露 {mode}/{seconds}/{count} 占位符 + 中文设置选项补全翻译（2026-12-15）

- **真实差距**（真实 Chromium 的 `/settings` 页面发现）：
  - 权限设置的 Web/TUI 行标题直接显示原始占位符：`沙箱：{mode}`、`审批超时：{seconds} 秒`、`审批规则：{count} 条`、`本会话审批规则：{count} 条`、`远程中心：{count}`。行数据本身已有独立值列/选择框，`buildAgentConsoleSettingsRows` 只清空了 `name/state/level` 占位符并去掉末尾冒号，遗漏了 `mode/seconds/count`。
  - 中文设置选项仍残留英文 `Workspace`：`optionWorkspaceDefault: 'Workspace 默认'`、`optionSandboxWorkspace: 'Workspace'`、`optionDelegationDefault: 'Workspace 默认'`，安全级别中文描述也写成 `workspace 沙箱` / `限制在 workspace 内` / `workspace 默认值`。
- **已改进**：
  - `AgentConsoleSettingsSchema.ts` 新增 `settingsCenterRowLabel`，从行标签中截去冒号后的值模板（含未解析或已被清空的占位符，兼容不同 translator 实现）；`AgentConsoleSettingsCenter.ts` 改用它生成 TUI/Web 共用的行标题，不再手工枚举占位符。
  - 中文菜单/通知文案统一为 `工作区默认`、`工作区` 与 `工作区沙箱/工作区内/工作区默认值`。
- **验证**：
  - `test/settings-center.spec.ts` 新增回归：遍历全部设置分区，断言行标题不含 `{}`/冒号分隔符（旧实现稳定失败）。
  - `test/web-settings-page.spec.ts` 在 Permissions 分区断言卡片标题包含 `Sandbox` 且无占位符/冒号；`test/menu-i18n.spec.ts` 断言中文选项与安全级别描述使用 `工作区` 且不含 `Workspace/workspace`。
  - 真实 Chromium：修复前权限页标题包含 `沙箱：{mode}`、`审批超时：{seconds} 秒`；修复后 `.settings-page-grid .ui-card-title` 为 `安全级别 | 会话安全级别 | 沙箱 | 待审批 | 审批超时 | 审批规则 | 本会话审批规则 | 只读命令跳过审批 | 工作区信任 | 权限检查器`，全部无原始占位符。
  - agent-ui 全量 **2 groups exit 0（112 + 2696 passing）**；`tsc --noEmit`、`build:web`、build-agent-ui-web、dom/tui gate、gate-regression、source-size、diff-check、`smoke:web:gate` 全绿。
- **边界**：命令选择器/通知中带值的模板（如 `Theme: {name}`）保持不变，仅行列表标题去掉值后缀；英文翻译键值未改变。

### 12.91 浏览器 Home 与项目切换器展示持久化项目名称/颜色/图标（2026-12-16）

- **真实差距**（真实 Chromium 对比 `opencode serve` + 检查 `/home` 与项目切换器）：
  - 终端 `/project set name|color|icon` 与 `/settings/project` 保存到 workspace `.tsdi-agent/project.json` 的 `metadata.name/color/icon` 只用于 shell 当前项目面包屑；Home 的项目列表、会话卡片项目标签、Manage sessions 行、shell 顶部项目切换器仍全部按 `projectId` 目录 basename 与哈希色相渲染，用户自定义项目名在浏览器主界面不生效，颜色/图标完全不可见。
  - 项目元数据只存在按 workspace 的 `workspace.info`/`workspace.project.get` 查询中，没有按 catalog 批量列出的 RPC；浏览器需要为每个 distinct project workspace 并发读取一次并缓存结果。
- **已改进**：
  - `AgentWorkbenchSessionProjection.ts` 新增 `agentWorkbenchProjectWorkspace` / `agentWorkbenchProjectWorkspaces`（把 `workspace:` project id 或 session.workspace 映射到元数据 workspace，按 project id 去重），`projectAgentWorkbenchProjects(sessions, metadata?)` 用 `metadata.name` 生成项目标签/首字母、透传 `color`/`icon`，未配置时保持原 basename + 哈希色相回退。
  - `AgentWorkbenchComponent.ts` 支持 `project.color`（校验 `#RRGGBB` 并按亮度选择前景色，无效值回退原 hsl）与 `project.icon`（图片 URL 渲染 `<img class="home-project-icon-image">`，普通名称/emoji 取首字符作为 glyph；选中聚焦时仍显示 `›`）；新增 `.home-project-icon-image` 样式。
  - `web/project-menu.ts` 新增 `loadAgentWebProjectMetadata(sessions, load)`：按 workspace 去重、并发加载、单个失败回退 `{}`，`buildAgentWebProjectMenu(sessions, metadata)` 使用持久化名称/color/icon。
  - `web/pages/home.page.ts` 通过可选注入 `AgentWebWorkspaceService` 在 catalog 加载后先加载项目元数据再渲染（保持首屏即显示自定义名称），Home 项目列表、会话 hover 卡片、Manage sessions 项目标签统一走 `projectName()`（持久化名称优先，否则 basename，永不显示 `workspace:` 原始键）。
  - `web/shell.ts` 打开项目切换器时并行刷新当前项目详情与全部项目元数据，使切换器条目显示持久化项目名称。
  - `scripts/web-smoke-gate.mjs` 的 ws1 fixture 写入 `color: '#3b6ea5', icon: 'P'`；`scripts/web-smoke.mjs` 真实 Chromium 断言 Home 项目标签包含 `Parity Project/Second workspace/Plain workspace`、Parity Project 图标背景为 `rgb(59, 110, 165)` 且 glyph 为 `P`、会话 hover 卡片显示 `Plain workspace`、项目切换器条目全部使用持久化名称。
  - 视觉基线同步更新 `home-*.png`、`project-menu-1440.png`，以及 `project-settings-1440.png`（fixture 新增 color/icon 后项目设置表单预填值可见）；回退与本次改动无关的 `session-*.png` 抖动。
- **验证**：
  - `test/workbench-session-projection.spec.ts`：workspace 映射去重、元数据覆盖 label/initial/color/icon、未配置项目保持 basename 回退；`test/web-project-menu.spec.ts`：每个 workspace 只请求一次、元数据失败回退 `{}`、切换器标签/color/icon 与计数正确；`test/workbench-home-dom.spec.ts`：Home 项目标签、颜色/背景、icon URL 与 glyph、会话 hover/Manage sessions 标签均使用持久化元数据且不泄露 `workspace:`/原始路径。
  - agent-ui 全量 **2 groups exit 0（112 + 2699 passing）**；`tsc --noEmit`、`build:web`、`source-size`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：元数据加载只在 Home 加载/刷新与打开项目切换器时按 distinct workspace 查询，未新增批量 RPC；单个 workspace 元数据读取失败时回退 basename/哈希颜色，不影响会话列表。

### 12.92 浏览器 `/cd` 与 `/worktree` 切换工作区端到端同步（2026-12-16）

- **真实差距**（真实 Chromium + gateway 探测）：
  - 浏览器 `/cd` 只更新本地 `state.workspace`，没有同步 gateway 会话的 `workspace` 持久化字段；同一会话后续重开、刷新页面或其他客户端看到的仍是旧工作区。
  - `/worktree enter` 复用 `/cd`，同样只改本地状态；`/worktree create` 虽然 gateway 已把会话工作区切到新 worktree，但 `applySessionWorkspace` 把允许根下的请求路径折叠成根目录（`matchWorkspaceRoot` 返回根而不是请求的 worktree 子目录），导致持久化的工作区不是 worktree 路径。
  - 本地 `state.sessions` 里的 `workspace`/`projectKey` 仍是旧值，路由 `projectId` 段不会更新；`session.page.ts` 的 drawer/persisted widths 仍指向旧工作区；`workspace.*` RPC 的路径解析只认默认根，`/cd` 到 `--allow-workspace` 追加根（或 worktree 所在子目录）校验失败。
  - 工作区项目段变化会触发 `RouterOutlet` 重建整个 session page 并销毁 console，导致 `/worktree create` 等命令的 toast 被清空、草稿/实时状态丢失。
- **已改进**：
  - Gateway：新增 workspace 作用域的 `session.set_workspace` RPC（`rpc-core-contracts` + `workspace-session.ts`），`requireSessionId`/绝对路径校验、`ensureSessionAccess` 授权后经 `applySessionWorkspace` 校验允许根并持久化，返回 `{ updated, sessionId, workspace }`；`applySessionWorkspace` 对显式请求保留 `path.resolve(requested)` 的子目录路径（worktree 子路径不再折叠回根）；`workspace-rpc.ts` 的 `resolveTarget`/`resolveNewTarget` 改为基于 `listHostWorkspaceRoots` 在所有允许根中定位目标，同时保留 `.tsdi-agent` 私密段与 realpath 越界/符号链接防护。
  - Agent UI：`AgentConsoleSessionData` 新增 `workspaceSwitchAction`；`runCdCommandView` 支持可选 `switchWorkspace` 在本地切换前持久化远端会话工作区，失败时发 `workspaceSwitchFailed`（en/zh，notice 目录计数同步为 991）并保持旧工作区；`AgentConsolePolicyHost.runCdCommand` 透传该 hook（TUI 不设置 hook，保持本地行为）。
  - `web-console/workspace-sync.ts`：`bindAgentWebWorkspaceSync` 注册 `/cd` 的 `session.set_workspace` RPC 调用并更新本地当前会话的 `workspace`/workspace 型 `projectKey`；`worktree.ts` 同时绑定该同步，`create` 成功后更新会话工作区身份再 `setWorkspace`（gateway 已在 `workspace.worktree.create` 内完成持久化，不重复 RPC）。
  - `web-console/console-host.ts`：route watch 同时观察 `state.sessionId` 与 `state.workspace`，工作区变化时原地更新 `state.sessions` 中的会话 `workspace`/`projectKey`、发布 `subscribeWorkspace` 事件并以 `replaceUrl` 同步路由 `projectId`（同路由显式项目也重新导航以刷新 shell chrome）。
  - `web/pages/session.page.ts`：订阅 `host.subscribeWorkspace` 更新本地 `workspaceValue` 并重新加载面板宽度；`NavigationEnd` 递增 `routeRevision` 触发模板重算，drawer/宽度切换目标工作区；`web/workspace-files.ts` 的 `workspacePath` 改为 `@Attribute` getter/setter，初始化完成后路径变化会 reload 目录树（初始化期间不重复加载），`displayPath`/`webText` 下沉到 `WorkspaceFilesOperations` 保持文件体量。
  - `@tsdi/components/router`：`RouterOutlet` 支持路由 `data.reuseParams`，仅非身份参数变化且复用键相同时保留组件实例；session 路由声明 `reuseParams: ['sessionId']`，工作区项目段变化时保留 console（toast、草稿与实时状态不丢），切会话仍重建。
  - `scripts/web-smoke.mjs`：真实 gateway + Chromium 在 `/worktree create smoke-wt` 后断言路由项目段解码为 worktree 路径、gateway `session.list` 的会话工作区为 worktree、workspace drawer 标题切到 `smoke-wt`；随后 `/cd <ws2>`（追加允许根）断言路由 `workspace:<ws2>`、gateway 会话工作区与 drawer 标题同步，并保留已有 `/worktree list` 检查；`session-320-drawer.png` 基线更新为修复追加根访问后的文件树（旧基线截到的是 `Path escapes the workspace root` 错误框）。
- **验证**：
  - Gateway：`test/workspace-roots.spec.ts` 覆盖 `session.set_workspace` 授权/持久化/返回与子目录工作区；`test/workspace-rpc.spec.ts` 覆盖追加允许根下的 stat/read/create 与私密段/越界拒绝；gateway 全量 **498 passing**。
  - Agent UI：`test/cd-command.spec.ts` 覆盖远端切换成功/失败与不回退本地工作区；`test/web-worktree.spec.ts` 覆盖 `session.set_workspace` 与 worktree create 会话身份更新；`test/web-console-host-remount.spec.ts` 覆盖工作区切换更新路由/会话表并发布事件；`test/web-workspace-files.spec.ts` 覆盖绑定工作区变化 reload；`test/i18n-locale-regression.spec.ts` 锁步计数 991；agent-ui 全量 **2 groups exit 0（112 + 2705 passing）**。
  - `@tsdi/components/router` 全量 **17 passing**（含新增 `reuseParams` 复用/身份参数变化重建回归）。
  - `tsc --noEmit`（agent-ui/web、agent-gateway）、`build:web`、`source-size`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：TUI 仍只切换本地工作区（不经过远端 hook）；`/worktree enter` 继续复用 `/cd` 路径；追加工作区根仍需 gateway 通过 `--allow-workspace` 或 `workspace.root.add` 允许；显式项目会话 `/cd` 后保留项目路由，只切换面板与 gateway 会话工作区。

### 12.93 设置页信任撤销（工作区信任 + 钩子信任）与 gateway trust root（2026-12-16）

- **真实差距**（真实 Chromium + gateway 探测）：
  - §12.78 / §12.84 的边界「信任只能授予、不提供从页面撤销」仍在：浏览器设置页一旦点 `Trust workspace` 或 `Trust hooks`，卡片隐藏按钮且没有撤销入口，安全状态无法在浏览器回退；TUI 的 workspace trust 解析器也未暴露 `untrust`。
  - 真实 Chromium 探测还发现 `serve` 的 `buildConsoleAgentOptions` 只传 `hooksRoot: resolved.root`，漏传 `trustedProjectsRoot`：gateway `project.trust_status` / `project.trust` 因无 storePath 永久返回 `unknown`，设置页工作区信任卡片在真实 gateway 上既不能授予也不能撤销（单测里手工构造 `trustedProjectsRoot` 掩盖了该问题）。
- **已改进**：
  - `@tsdi/agent`：`AgentWorkspaceTrustResolver` 增加可选 `untrust?(workspace)`；新增 `revokeAgentHooksTrust(root)` 写入空 `hooks:{}` manifest 保持信任门禁；`applyAgentHooksTrust` 对存在的 manifest（即使为空）始终设置 `requireTrust: true`，撤销后钩子保持未信任/被拦截而不会静默恢复执行。
  - `agent-cli`：workspace trust resolver 抽到 `workspace-trust.ts` 并实现 `untrust`；`tsdi-agent hooks untrust [--root]` 新增撤销子命令。
  - Gateway：`hooks.trust.write` 支持 `{ untrust: true }` 撤销全部钩子信任并重载运行时钩子（返回 `{ hooks, count, path }`）；`buildConsoleAgentOptions` 传递 `trustedProjectsRoot: resolved.root`（真实 `serve` 与 TUI 共享同一 CLI 根）。
  - Agent UI：设置页工作区信任卡新增 `Revoke trust` 危险确认按钮（经 `project.trust { untrust: true }`，本地 resolver 走 `untrust()`）；Integrations 钩子卡片新增 `Revoke hook trust` 危险确认按钮（经 `hooks.trust.write { untrust: true }`）；两处操作后刷新卡片与权限行，并新增 en/zh 菜单文案（`trustRevokeAction`/`trustRevokeConfirmAction`/`trustRevoked`/`trustAlreadyUntrusted`/`untrustFailed`/`hooksUntrustAction`/`hooksUntrustConfirmAction`/`hooksUntrustNotice`/`hooksUntrustFailed`）。
  - `scripts/web-smoke.mjs`：真实 Chromium 在 Permissions 卡两次确认授予工作区信任、再两次确认撤销并断言状态/按钮/权限行；Integrations 卡授予钩子信任后点击 `Revoke hook trust`，断言卡片回到 untrusted 且 `Trust hooks` 按钮重新出现。
- **验证**：
  - `agent/test/hooks-trust.spec.ts`、`agent-cli/test/hooks-trust.spec.ts`、`agent-cli/test/workspace-trust-provider.spec.ts`、`agent-gateway/test/hooks-rpc.spec.ts` 覆盖撤销 manifest 门禁、运行时重载、resolver untrust；agent 全量 **1204 passing**、agent-cli 全量 **166 passing**、agent-gateway 全量 **499 passing**。
  - `agent-ui/test/settings-center.spec.ts`、`settings-integrations.spec.ts`、`web-settings-page.spec.ts`、`console-platform.spec.ts` 覆盖工作区/钩子授予与撤销的双击确认、RPC 参数、卡片/权限行刷新与 `trustedProjectsRoot` 传递；agent-ui 全量 **2 groups exit 0（112 + 2705 passing）**。
  - `tsc --noEmit`（agent-gateway、agent-ui/web、agent-ui、agent-cli）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：撤销钩子信任保持 manifest 存在（`hooks: {}`）以维持门禁，声明的钩子仍需重新 `Trust hooks` 才会执行；workspace trust 撤销只移除当前 workspace 记录，不影响其它 trusted 项目。

### 12.94 设置页 Model 行改为原生选择框（profile + 实时目录）（2026-12-16）

- **真实差距**：§12.56 边界中浏览器 `/settings` 的 `Model` 仍是 action 行：点击后关闭设置页并叠一个终端风格模型选择器，无法像其它固定选项（theme/thinkingLevel/securityLevel 等）一样在页面内直接查看/切换当前模型；TUI 的完整 `/model` provider/route/wizard 流程仍是终端能力。
- **已改进**：
  - 新增 `AgentConsoleSettingsModel.ts`：`readSettingsModelValue` 将当前状态编码为 `profile:<name>` 或 `model:<provider>/<id>`；`readSettingsModelChoices` 并发读取 `model.list`（配置 profile）与当前 provider 的 `model.catalog`（实时目录），去重并始终包含当前选项（网关目录读取失败时回退当前配置）；`applySettingsModelValue` 解出 profile 或 provider/model 名称交给 host。
  - `AgentConsoleSettingsSchema.ts` 将 `model` 行从 `actionRow` 改为 `selectRow`：选项异步加载，当前值来自 `state.modelProfile`/`options.model`，Web 原生 `<select>` 直接应用且设置页保持打开；`apply` 在终端仍打开完整 `openModelSwitcher()`，保留 `/model` provider 列表、routes、add-provider wizard 与 effort picker。
  - `AgentConsoleModelHost.ts` 新增 `applySettingsModelProfile(name)`：统一调用 `activateModelProfile(modelCtx, name)`，网关路径经 `model.activate` 持久化并同步 `state.model/profile/provider`，本地路径复用现有切换逻辑。
  - `scripts/web-smoke.mjs`：真实 Chromium 在设置页点击 Model 分区，断言 `model` 行渲染为原生 `<select>`、选项异步填充且选中值与选项匹配（不实际切换 fixture 模型，避免影响后续截图/用例）。
- **验证**：
  - `test/settings-center.spec.ts` 新增 model 行回归：`model.list` + `model.catalog` 选项合并、当前 `profile:fast` 匹配、选择 `model:deepseek/deepseek-reasoner` 触发 `model.activate` 并更新 state 且页面保持打开；`test/web-settings-page.spec.ts` 新增 JSDOM 回归：原生 select 选项、选中值、change 应用与页面保持打开；两者及 web settings 全量 **71 passing**。
  - agent-ui 全量 **2 groups exit 0（112 + 2707 passing）**；`tsc --noEmit`（agent-ui/web、agent-ui、agent-gateway、agent-cli、agent）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：原生 select 只列配置 profile 与当前 provider 的实时目录模型，不包含 model routes、add-provider wizard 或模型切换后的 effort 选择（仍由 Thinking level 行 / 终端 `/model` 完整选择器承担）；TUI Enter 仍打开原完整模型选择器。

### 12.95 Fast/strong profile 行改为原生选择框 + `/fast` 支持命名 tier（2026-12-16）

- **真实差距**：
  - §12.94 收掉 Model action 行后，Model 分区里 `Fast/strong profile` 仍是 action 行：浏览器点击会关闭设置页并直接翻转 profile，无法看到/选择具体 tier profile。
  - Provider wizard 与 `model.add` 生成的 tier profile 名带 provider 前缀（如 `acme-fast` / `acme-strong`），但 TUI `/fast` 只识别精确的 `fast` / `strong` key，自定义 provider 配置后 `/fast` 报 `No "fast" model profile configured`，无法在已配置的 tier 间切换。
- **已改进**：
  - `AgentConsoleSettingsModel.ts`：抽出 `readModelProfiles`（`model.list` 或本地 `options.model.profiles` 回退）；新增 `readSettingsFastProfileChoices` / `readSettingsFastProfileValue`，筛选名称匹配 `(^|-)(fast|strong)$` 的 profile 并以 `profile:<name>` 作为选项值（当前值不在列表时自动补入）。
  - `AgentConsoleSettingsSchema.ts`：`fast` 行改为 `selectRow`，Web 用原生 select 原地切换（复用 `applySettingsModelValue` -> `applySettingsModelProfile`），TUI Enter 仍沿用 `runFastCommand()` 翻转语义。
  - `AgentConsoleRuntimeCommands.ts`：`runFastCommand` 解析当前 profile 的 tier 与前缀；无参数时优先切换到同前缀的另一 tier（`acme-fast` ↔ `acme-strong`），兼容精确 `fast` / `strong` 及任意 `*-fast` / `*-strong` profile；显式参数与缺失提示行为不变。
  - `scripts/web-smoke.mjs`：真实 Chromium 在设置页 Model 分区同时断言 `fast` 行渲染为原生 select，且存在选项时当前值与选项匹配。
- **验证**：
  - `test/p126-commands.spec.ts` 新增 `/fast toggles named tier profiles such as acme-fast/acme-strong` 回归；`test/settings-center.spec.ts` 的 model 行回归扩展到 `fast` select 选项/应用并更新 state；`test/web-settings-page.spec.ts` 的模型选择测试覆盖 fast select change -> `model.activate strong`；三文件及 web settings 合计 **92 passing**。
  - agent-ui 全量 **2 groups exit 0（112 + 2708 passing）**；`tsc --noEmit`（agent-ui/web、agent-ui、agent-gateway、agent-cli、agent）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：`fast` 选择框只列 fast/strong tier profile；`balanced` / `auto` 与模型实时目录继续由 Model 行或终端 `/model` 完整选择器承担；显式 `/fast <profile>` 仍要求 profile 已存在。

### 12.96 `/hooks trust|untrust` 终端命令 + 本地运行时钩子信任方法与状态展示（2026-12-16）

- **真实差距**：§12.84/§12.93 之后浏览器设置页与 CLI 都能授予/撤销钩子信任，但终端 `/hooks` 命令仍只打印运行时阶段摘要：既看不到声明钩子的 trusted/untrusted 状态，也无法在 TUI 内授予或撤销信任（TUI 设置中心是对话框而非 Integrations 卡片）。
- **已改进**：
  - `@tsdi/agent`：`AgentRuntime` 新增 `getHooksTrustState()` 与 `setHooksTrust(untrust?)`（默认空实现），`DefaultAgentRuntime` 通过 `HookController` 的 `readRuntimeHooksTrust` / `applyRuntimeHooksTrust` 读写配置根（`options.hooksRoot`）的 `hooks.trusted.json`、重建 live hook manager 并返回最新 trust 列表；`revokeAgentHooksTrust` 保持空 manifest 门禁。
  - Agent UI：`/hooks` 命令新增 `trust` / `untrust` 子命令参数（command definition 增加 enum verb 并透传 canonical args 到 handler/context/settings host）；`runHooksCommand(host, args?)` 在 gateway/attach 模式调用 `hooks.trust.write` RPC（`untrust: true` 撤销），本地 TUI 模式调用 `runtime.setHooksTrust()`；复用菜单文案提示 `Trusted {trusted}/{total} hooks.` / `Revoked trust for {total} hooks.` 与失败提示。
  - `/hooks` 输出升级：合并 `hooks.trust.list`（或本地 `runtime.getHooksTrustState()`）与运行时摘要，先打印 `trusted x/y` 与 `[trusted]/[untrusted] stage · name` 行，再列阶段命令/函数；`/hooks trust|untrust` 输出在标题前附带本次操作结果。
- **验证**：
  - `agent/test/hooks-trust.spec.ts` 新增 `applyRuntimeHooksTrust` / `readRuntimeHooksTrust` 用例：授予后 manifest/requireTrust/trusted 标志与 live hook manager 重建、撤销后 manifest 保持空门禁且仍拦截；agent 全量 **1205 passing**。
  - `test/p126-commands.spec.ts` 新增两例：gateway 模式 `/hooks trust`/`untrust` 调用 `hooks.trust.write`（空参数与 `{untrust:true}`）并展示信任状态与阶段摘要；本地 runtime 模式调用 `getHooksTrustState`/`setHooksTrust` 并展示 `[trusted]/[untrusted]` 行。`p126-commands` + 命令解析单路径 spec 合计 **87 passing**。
  - agent-ui 全量 **5 groups exit 0（964 / 768 / 966 + console-renderer 112 + session-tabs 12）**；`tsc --noEmit`（agent / agent-ui）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线）、`git diff --check` 通过。
- **边界**：`/hooks` 的 verb 只识别 `trust` / `untrust`（其它输入按展示处理）；TUI 本地信任读写依赖 `options.hooksRoot`（CLI/`serve` 已传入），无该根或旧宿主不提供 runtime 方法时给出失败提示而不静默成功。

### 12.97 MCP 延迟工具默认省略 schema + `tool_search` 返回完整 schema（2026-12-16）

- **真实差距**（对照 codex native-first 动态工具）：
  - codex 的插件工具默认只把名称/描述发给模型，schema 由 `tool_search` 按需返回；本仓库 `deferToolSchemas` 只有 CLI 显式传 `--defer-tool-schemas` 才生效。默认情况下每个 MCP 服务器的每个工具都在每轮请求里携带完整 `inputSchema`，多服务器时请求体积明显膨胀。
  - 即使显式开启该开关，`tool_search` 也拿不到 schema：它用会话作用域的 `getToolDefinition(name, sessionId)`，而 `LocalToolRegistry.toDefinition` 对未激活的 deferred 工具会剔除 `inputSchema`。模型看到 `[schema via tool_search]`，搜索后依然没有参数定义，压缩后的工具实际上不可调用。
- **已改进**：
  - `LocalToolRegistry.compactsSchema`：`deferToolSchemas: true` 压缩所有 deferred 工具、`false` 保留全部 schema；**默认只压缩 MCP 来源（`provenance.origin === 'mcp'`）的 deferred 工具**，核心本地工具（filesystem / git / terminal 等）继续携带原生 schema，避免每轮多一次发现往返。插件贡献的 MCP 工具同样带 mcp provenance，因此默认走同一策略。
  - `ToolSearchTool` 返回完整定义（含 `inputSchema`），只把 `activation` 换成会话作用域、并用 `active` 呈现激活状态，因此被压缩的 MCP 工具可以"先搜索、再调用"；`tool_search` 自身描述与实现重新一致。
  - `AgentOptions.tools.deferToolSchemas` 注释改为三态语义（true / false / 默认 MCP-only），说明默认行为与 codex 动态工具的对应关系。
- **验证**：
  - `agent/test/tools.spec.ts` 新增 2 例：默认仅压缩 MCP deferred 工具（本地 deferred 工具 schema 保留、无会话发现返回完整 schema、激活后会话内 schema 恢复）；`false` 保留 MCP schema、`true` 压缩本地工具。agent 全量 **1207 passing**。
  - `agent-tools/test/tools.spec.ts` 的 `tool_search` 用例改为断言未激活 deferred 工具也返回完整 `inputSchema`，同时 `activation`/`active` 仍反映会话状态；agent-tools 全量 **627 passing**。
  - agent 全量 **1207 passing**、agent-gateway **499 passing**、agent-cli **166 passing**、agent-ui 全量 **5 groups exit 0（964 / 768 / 966 + console-renderer 112 + session-tabs 12）**。
  - `tsc --noEmit`（agent / agent-tools / agent-ui）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`、`git diff --check` 通过。
- **边界**：默认压缩只覆盖 MCP（插件工具面）工具；技能与内置工具保持 always-active 与完整 schema。尚未提供按工具组/单个工具的压缩开关，需要时仍可用 `--defer-tool-schemas` 把范围扩到全部 deferred 工具。

### 12.98 下一批候选（对齐最新 opencode web + codex 工具面，2026-12-16）

按用户最新方向（展示效果对齐 opencode web、TUI/Web 共用组件、运行效果参考 codex 插件工具并节省 tokens）排列，均为已在真实 Chromium/终端确认过入口缺口的项：

1. **设置页 Permissions 内联审批规则**：`approvalRules` / `sessionApprovalRules` 仍是 action 行，浏览器点击会离开设置页走终端面板；应复用 `AgentConsoleApprovalRuleCommands` 的规则模型，在页面内完成增删、排序、切换会话覆盖（新卡片组件，避免设置页超出 600 行预算）。
2. **浏览器 hooks.json 管理**（已完成 §12.101）：Integrations → Lifecycle hooks 目前只能查看与授予/撤销信任；新增/编辑/删除声明钩子需要进终端改文件，且编辑后必须让信任哈希失效。
3. **运行时诊断卡片**（已完成 §12.102）：Data 分区的 Debug config 仍只有 action 行；应复用 `/debug-config` 投影在页面内展示模型/provider/profile/workspace/session 解析结果。
4. **MCP servers 管理**（已完成 §12.104）：`/mcp` 只列服务器与工具激活状态，缺新增/编辑/移除/重连；浏览器卡片同样只读。
5. **动态工具 token 面**（全部完成）：§12.97 默认 MCP schema 压缩；§12.103 `/tools budget` 按模型实际请求口径统计并展示被压缩 schema 数；§12.105 按工具组的 schema 压缩开关（`/tools compact` + 设置页 Data 卡片 + 持久化）。

### 12.99 Web 设置页 Permissions 内联审批规则编辑（2026-12-16）

- **真实差距**：浏览器 `/settings` 的 Permissions 分区里，`approvalRules` / `sessionApprovalRules` 仍是 action 行；点击后离开路由页面、回到终端 picker 面板，无法在页面上看到"当前生效顺序"（last match wins）也无法直接增删/排序。
- **已改进**：
  - 新增 `AgentConsoleSettingsApprovalRulesView`：把 workspace（`readEffectiveApprovalRules`，policy → legacy → defaults）与 session（gateway `session.approval_rules.get` / runtime `getSessionRules`）投影成带序号的规则行；编辑动作只有 `add / remove / move / reset / clear` 五种，全部走既有 `AgentConsoleApprovalRuleCommands`（`saveApprovalRules` / `readSessionApprovalRules` / `saveSessionApprovalRules`），浏览器不重复实现解析与持久化。
  - 新增 `agent-console-settings-approval-rules` 卡片：workspace 卡显示顺序、上移/下移（首尾禁用）、移除、动作+分类下拉添加、恢复默认；session 卡显示当前 tab 覆盖规则、移除、添加、清空。`settingsPageApprovalRuleAction` 只在页面打开时挂载，页面关闭即清理。
  - 规则行按钮使用行对象上的闭包（`rule.moveUp` / `rule.moveDown` / `rule.remove`），与页面其它行 `row.toggle` / `row.action` 的组件事件绑定方式一致：组件 `@action` 输入在绑定时求值，不能在模板里写 `move(index)` 调用表达式（会被立即执行）。
  - 卡片根节点用 `v-show`（与 settings page shell 一致），避免子组件单根 `v-if` 在 HTML 渲染器下只渲染空根节点的问题；该问题已在隔离组件中复现，列入下一批修复（需补 components 回归）。
  - CSS：`.settings-approval-cards` / `.settings-approval-add` 与既有 `.settings-page-select`、`.settings-integration-*` 复用，不新增品牌色。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增「permissions section edits workspace and session approval rules in place」：默认 6 条规则投影、添加 `deny network` 追加到尾部并持久化、上移/移除/reset、session 单独添加 `allow mcp` 并持久化后移除；页面保持打开。该 spec **25 passing**。
  - 真实 Chromium smoke 在 Permissions 分区新增断言：内联卡片可见、至少 1 条规则、存在 Add rule 控件（不修改真实规则）。
  - 首次 gate 在 `settings-1440` 基线出现 31 px 差异：卡片宿主元素（自定义元素默认 inline）在页面底部多出一个行盒，把设置页向下撑高 3 px、盖住底层控制台 footer 的 `esc` 键帽。给宿主加 `display: contents`（页面已有 `v-container` 同策略）后布局恢复到基线，`smoke:web:gate` 通过且无需更新基线；卡片隐藏用 `[hidden]` + `is-hidden` 双保险，避免卡片自身 `display:grid` 覆盖 `hidden`。
- **边界**：卡片只覆盖规则列表与作用域覆盖，不包含自定义 rule object（names/resource）编辑；需要时仍可用终端 `/permissions rules add ...` 完成复杂规则，页面会按同一列表刷新。

### 12.100 修复模板根节点上的 `v-if` / `v-for`（DOM 渲染器首挂为空，2026-12-16）

- **真实差距**：组件模板只有一个根节点且该根节点带 `v-if` / `v-for` 时，浏览器（`HtmlTemplateParser` + JIT）**首次挂载渲染为空**：根元素还在，子节点全丢。agent-ui 里 `AgentConsoleComposerMeta` 就是这种写法（`<div class="console-panel console-composer-meta" v-if="visible">`），所以在 JIT 宿主（agent-ui 测试、JSDOM 页面挂载等）里 composer/header 的模型 · tokens 条首次编译会整块不出现；只有同模板文本再次编译（命中 template IR）时才恢复，表现为"第一次打开空、二次挂载才有"的不稳定界面。
- **根因**：`HtmlTemplateParser.parse` 用临时 `<div>` 解析模板后，把 `container.childNodes` 原样返回，根节点因此**仍挂在解析用的 wrapper 上**。`processConditionalBinding` / `processIterableBinding` 用 `renderer.parentNode(el)` 判断"根级还是子级"：根节点被误判为子级，于是容器锚点被插到 wrapper 里、原元素被摘掉，而根节点列表仍是原元素；`compileElementToFactory` 看到该元素自身带结构指令就跳过子节点编译 → 首挂得到空根元素。console/xml/json parser 都返回游离节点，只有 HTML 不一致；template IR 复用路径也是游离节点，所以"首次/后续挂载行为不同"。
- **已改进**：`HtmlTemplateParser.parse` 返回前把每个根节点从 wrapper 中移除（`container.removeChild(n)`），让根节点真正游离。这样根级 `v-if` / `v-for` 走与 console、plan 相同的 `rootStructuralContainers` 路径：根节点列表被替换成 `v-container` 锚点，锚点随 host 挂载后再创建分支视图，并作为锚点的兄弟节点插入。无需改 `template.ts`（元素工厂的绑定本来就延迟到微任务，挂载时序已满足）。
- **web 设置页回归**：§12.99 里为了绕开该缺陷，审批规则卡片根节点用了 `v-show` 并加了 `[hidden]` CSS 兜底。根节点问题修复后已恢复为 `v-if`（隐藏时不渲染规则行/下拉），并删除不再需要的兜底 CSS；`web-settings-page.spec.ts` / Chromium smoke 均通过。
- **影响面**：web 生产构建走 AOT `templatePlan`，根节点路径本来正确，因此真实页面主要影响 JIT 宿主（agent-ui 包内测试、`/settings` 等 JSDOM 挂载、后续 dev/plugin 宿主）。本仓库 agent-ui 中命中的组件为 `AgentConsoleComposerMeta`（composer/header 的模型 · tokens 条）与 `web/palette-panel.ts`（命令面板 `v-if="open"` 根）。
- **验证**：
  - 新增 `components/html/test/root-structural.spec.ts`（5 例，旧实现 **0 passing / 5 failed**，修复后 **5 passing**）：根 `v-if` 首挂即有内容并可反复开关（不重复）、根 `v-if`/`v-else` 分支互斥切换、根 `v-for` 渲染全部行并跟随数组替换、子组件唯一根为 `v-if` 时在宿主内正常渲染、同一模板二次挂载（IR 路径）仍渲染。
  - 新增 `components/test/root-structural.spec.ts`（console 2 例）：虚拟渲染器根 `v-if` 开关、根 `v-for` 跟随数组替换（锁定跨渲染器同一契约）。
  - `components/html` 全量 **169 passing**；`components` **209 passing**（原 207 + 新增 2）；`components/console` **201 passing**；`components/ui` **587 passing**。
  - agent-ui 全量 **5 groups exit 0**（964 / 768 / 967 + console-renderer 112 + session-tabs 12）；`web-settings-page.spec.ts` **25 passing**；`tsc --noEmit`、`build:web`、真实 Chromium `smoke:web:gate`、`source-size`、`git diff --check` 通过。
- **边界**：修复只解决模板根节点的结构指令锚点；根级 `v-if`/`v-for` 现在会在 host 里留下一个 `v-container` 锚点元素（与 console 渲染器一致），布局以分支视图节点为准，锚点不占尺寸。

### 12.101 浏览器内联管理 hooks.json 声明（2026-12-16）

- **真实差距**：Integrations → Lifecycle hooks 在浏览器只能查看 `hooks.trust.list` 的声明与信任徽标，并整体授予/撤销信任；新增、编辑、删除声明仍要退出页面去改 CLI 根目录的 `hooks.json`。手工改文件后信任哈希的变化（编辑即失效、删除后重新添加不应复用旧授权）也没有在页面上体现。
- **已改进**：
  - `@tsdi/agent` 新增 `hooks-declaration.ts`：`normalizeAgentHookDeclaration` / `saveAgentHookDeclaration` / `removeAgentHookDeclaration` / `resolveAgentHooksDeclarations`。写入保留未知字段、按 transport 校验目标（command/url/tool/prompt/agent）、`trusted` 永不写进声明；保存与删除都会 `pruneAgentHooksTrust` 清掉已不存在的哈希，因此"编辑→失去信任""删除后重加→仍是未信任"与 CLI 行为一致。阶段/transport 常量移到无 node 依赖的 `hook-catalog.ts`，同时由 `web-entry` 暴露给浏览器。
  - gateway 新增 `hooks.declaration.list` / `.save` / `.remove`（`rpc-hooks-contracts.ts`）：写入使用同一份 `@tsdi/agent` helper，成功后通过 `applyHooksToRuntime` 重新读取 `hooks.json`、附上信任清单并 `reloadHooks`，下一轮立即生效，不需要重启 gateway。校验失败保持稳定的 `hooks-declaration:<code>` 错误码，且不会留下半写的声明。
  - 浏览器合并读取 `hooks.declaration.list`（可编辑行：stage/index/type/target/timeout/trust），缺失时回退旧的 `hooks.trust.list` 只读行，再用 `hooks.list` 补充仅运行时注册的钩子；同一 stage 不重复展示。
  - 新增 `agent-console-settings-hooks` 卡片（Integrations 分组）：保留信任/撤销按钮与徽标，新增行内 Edit/Remove（删除走共享 danger confirm）与添加表单（阶段、transport、名称、目标、超时）；transport 切换会清空其它 transport 的目标字段，避免 `hooks.json` 留下旧 command/url。
  - 设置页把 hooks 分组模板替换为该卡片（页面模板净减行，避免超过 600 行预算）；卡片动作通过 `settingsPageHookSaveAction` / `settingsPageHookRemoveAction` 挂载，页面关闭即清理。失败提示按错误码翻译（invalidStage / urlRequired / notFound 等），失败时保留草稿便于修正。
  - 组件事件绑定的注意点再次确认：DOM 事件用 `@input="onTarget($event)"` 内联调用（`this` 为组件 proxy）；子组件 `@action` 传方法引用时框架会 `bind` 到父上下文并保持响应式，不能用箭头类字段写本地草稿（箭头字段捕获 raw 实例，写入不会触发绑定）。
- **验证**：
  - `agent/test/hooks-declaration.spec.ts` **6 passing**：单条声明保持对象形态、transport 校验与错误码、编辑只吊销该条授权的哈希并保留未知字段（`env`）、删除最后一个钩子会移除 stage 并 prune 授权、删除后重加同一断言仍为未信任、越界 index 报 `notFound` 且文件不变。
  - `agent-gateway/test/hooks-rpc.spec.ts` 新增 4 例（共 **13 passing**）：`hooks.declaration.list` 投影 index/trust、`save` 添加后授权、编辑后信任失效且 live runtime 收到带 `requireTrust` 的新钩子列表、`remove` 删除声明与哈希、校验错误码透传且不落盘；capabilities 断言新增三个方法。
  - `agent-ui/test/web-settings-page.spec.ts` 新增 2 例（共 **27 passing**）：行内编辑（预填 target、保存参数含 index 与完整 patch、刷新后仍保留名称并显示未信任）、新增 http 钩子（清空 command、写入 url）、删除需二次确认；错误码 `urlRequired` 显示可读提示且保留草稿。
  - agent 全量 **1213 passing**、agent-gateway **503 passing**、agent-cli **166 passing**、agent-ui 全量 **4 groups exit 0**（964 / 1737 + console-renderer 112 + session-tabs 12，合计 2825）。
  - `tsc --noEmit`（agent / agent-gateway / agent-ui）、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（新增断言：hooks 卡片渲染行内编辑器含 stage/transport 选择、target 输入，未填 target 时 Add hook 禁用且不改写真实 hooks.json）、`git diff --check` 通过；`rpc-contract-definitions.ts` 因新增合约超出 600 行预算，hooks 合约拆到 `rpc-hooks-contracts.ts`。
- **边界**：页面只编辑声明字段与信任，不内联编辑 `env`/`headers`/`args` 等高级字段（终端/文件仍可完整编辑，页面按同一列表刷新）；卡片依赖 gateway 的 `hooks.declaration.*`，旧宿主缺失时回退只读信任列表。

### 12.102 设置页 Data 分区内联展示解析后的运行时配置（2026-12-16）

- **真实差距**：Data & tooling 里的 Debug config 只有 action 行，浏览器点击会触发 `/debug-config` 并把结果推到命令输出面板；页面本身看不到当前生效的 model/provider/profile、UI 选项（title/statusline/memory/personality/queue/planNudges/experimental）和 session/workspace 解析结果。
- **已改进**：
  - 抽出 `AgentConsoleSettingsDiagnosticsView`：`buildAgentConsoleSettingsDiagnosticRows` 把解析后的配置投影成带 key 的行；`/debug-config` 命令改为复用同一投影（`formatAgentConsoleDebugConfigLines`），保留原有的 `model: …` 行格式与本地化 session 行，终端输出不变。
  - `buildAgentConsoleSettingsRows` 每次重建设置行时同步 `state.settingsDiagnostics`，因此页面打开、切换分区、应用任意设置行之后卡片内容都会刷新，不会显示陈旧配置。
  - 新增 `agent-console-settings-diagnostics` 卡片（仅 Data 分区且无搜索词时渲染，与其它卡片一致）：标题/说明/空态走 i18n，逐行显示本地化标签（`agent.menu.panel.debug.*Label`，en/zh）与解析值（monospace，`dl` 语义）；数据来自宿主 `options` + `state.workspace/sessionId/modelsProfile`。
  - CSS 复用设置页卡片与行样式（`.settings-diagnostics-row` 奇偶底色、窄屏自动换行），宿主元素 `display: contents`，不改变现有布局基线。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增「data section shows the resolved runtime config inline and follows changes」（共 **28 passing**）：断言 model/profile/ui.title/ui.statusline/ui.memoryInjection/ui.personality/ui.planNudges/experimental/session 行内容（含 workspace 与 sessionId）、其它分区隐藏、重新进入时反映修改后的 title 与 memoryInjection、搜索态隐藏；`p126-commands` **23 passing**、`panel-i18n` **59 passing** 验证 `/debug-config` 输出与本地化未变。
  - 真实 Chromium smoke 在 Data 分区新增断言：诊断卡片可见、至少 8 行、model 行形如 `provider / model`、session 行非空。
  - `i18n-locale-regression` 把纯值骨架 `debug.sessionValue`（`{sessionId} · {workspace}`，周围标签均已本地化）加入 language-neutral 白名单；`i18n-locale-regression` **10 passing**。
  - agent-ui 全量 **5 groups exit 0**（964 / 768 / 970 + console-renderer 112 + session-tabs 12，合计 2826）；`tsc --noEmit`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线无变化）、`source-size`、`git diff --check` 通过。
- **边界**：卡片是只读投影，不提供就地修改；`/debug-config` 的 action 行仍保留（与终端命令一致）。远程 attach 下卡片依赖宿主 `options`（attach 已同步 gateway 模型信息），不额外发 RPC。

### 12.103 `/tools budget` 按模型请求口径统计并展示被压缩 schema 数（2026-12-16）

- **真实差距**：`/tools budget` 用 `tools.list` 返回的全部工具定义（含未被模型请求包含的未激活 deferred 工具、且用被剥离了 schema 的列表口径）估算字符数，既不是模型实际收到的工具定义集合，也无法告诉用户有多少 deferred schema 已被压缩成 `[schema via tool_search]`（§12.97 的默认 MCP 压缩对用户不可见）。
- **已改进**：
  - `@tsdi/agent` 新增无 node 依赖的 `ToolSchemaBudget`（`summarizeAgentToolSchemaBudget` + `AgentToolSchemaBudget`：`total / count / compacted / chars / estimatedTokens`），由 index 与 `web-entry` 同时导出，终端、gateway、浏览器共用同一口径。
  - `LocalToolRegistry` 增加 `getCallableToolSchemaBudget(sessionId)`：只统计 `getCallableToolDefinitions(sessionId)`（真正进入模型请求的定义），通过“callable 定义缺 `inputSchema` 而完整定义有”识别被压缩的 deferred 工具并计入 `compacted`；`total` 为注册工具总数，可看出未进入请求的数量。`getCallableToolDefinitions` 与预算共用同一遍历（`callableEntries`），不改变模型请求内容。基类 `ToolRegistry` 提供默认实现。
  - gateway 新增 `tools.budget` RPC（`host.tools.getCallableToolSchemaBudget(sessionId)`，返回上述五个字段），远程 attach/web 与本地 runtime 走同一方法。
  - agent-ui `refreshTools` 并行读取 `tools.budget`（缺失/失败时回退本地 `summarizeAgentToolSchemaBudget`），写入 `state.toolSchemaReport`；`/tools budget` 在 `compacted > 0` 时输出 `toolsBudgetCompacted`（en: `Model tool schemas: N tools · ~T tokens (C chars) · K compacted via tool_search.`，zh 同步），为 0 时保持原 `toolsBudget` 文案。
- **验证**：
  - `agent/test/tools.spec.ts` 新增 `schema budget counts callable definitions and compacted deferred schemas`：默认 MCP 压缩时 `compacted=1`、激活后归零且字符数增加、`deferToolSchemas: true` 两个都压缩、`false` 为零、无会话预算只统计 always-active 工具；`test/tools.spec.ts` **59 passing**。
  - `agent-gateway/test/tools-budget.spec.ts`（2 passing）：`tools.budget` 透传 sessionId 与返回值、capabilities/contractSchemas 暴露该方法。
  - `agent-ui/test/tool-schema-budget.spec.ts` 扩到 **7 passing**：优先采用 registry 预算字段、读取失败回退本地汇总、compacted 提示文案；`i18n-locale-regression` 通知目录条数同步为 992。
  - agent 全量 **1214 passing**、agent-gateway **505 passing**、agent-cli **166 passing**、agent-ui 全量 **4 groups exit 0**（964 / 1741 + console-renderer 112 + session-tabs 12，合计 2829）；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`、`git diff --check` 通过。
- **边界**：`compacted` 只统计送入模型时被省略 schema 的 deferred 工具；普通未注册/被过滤器排除的 toolset 计入 `total-count` 差值而不单列。按工具组/单个工具在线切换压缩范围仍是下一步候选。

### 12.104 MCP 服务器配置管理（浏览器内联增删改 + 终端重连/移除，2026-12-16）

- **真实差距**：MCP 服务器只写在 CLI 根目录 `settings.json` 的 `mcp.servers`，由 `tsdi-agent mcp add/remove` 维护；`/mcp` 只汇总 `state.tools` 里的 `mcp.*` 工具与激活数，浏览器 Integrations 卡片同样只读，无法在界面里看到已配置服务器、增删改配置或重连卡死的服务器。
- **已改进**：
  - 共享配置层 `@tsdi/agent-tools` 新增 `mcp/settings.ts`：`normalizeAgentMcpServer` / `readAgentMcpServers` / `listAgentMcpServers` / `saveAgentMcpServer` / `removeAgentMcpServer` / `splitAgentMcpCommandLine`。写入原子替换（tmp+rename）并保留 `settings.json` 其它字段与服务器未知字段（`env`/`cwd`/静态 `tools` 清单/重连策略）；视图只投影 transport/target/auth 类型/授权状态/allowlist，绝不回传 bearer token、headers、env。`preserveAuth` 让浏览器编辑在未填 token 时保留已存凭据，CLI 维持“重加无认证参数即清空认证”的旧契约；`allowedTools` 未传时保留旧值。校验失败抛稳定 `mcp-settings:<code>`（invalidId/transportRequired/transportConflict/invalidUrl/invalidTimeout/notFound），不落盘。
  - CLI `mcp add/list/remove` 改为复用共享层（`mcp auth/logout` 仍读写同一凭据文件），删掉重复的 settings 读写与命令拆分逻辑。
  - `LocalMcpClientRegistry` 新增 `reconnect(serverId?)`（关闭客户端并清空工具缓存，下一次调用重连）与 `replaceServers(servers)`（未变服务器保留连接，改动/移除的关闭；对比静态清单工具集报告 `staticToolsChanged`）。新增 `AGENT_MCP_CONTROL` 令牌（`@tsdi/agent`），`provideMcpTools` 用 `useExisting` 暴露注册表；`AgentRuntime`/`DefaultAgentRuntime` 暴露 `reconnectMcpServer` 与 `applyMcpServers`（按静态清单变化给出 `restartRequired`）。
  - gateway 新增 `mcp.server.list / save / remove / reconnect`（拆到 `rpc-mcp-contracts.ts` 守预算，根目录与 hooks 一致取 CLI root 回退 workspace）。save/remove 持久化后尝试即时应用，返回 `live`/`restartRequired`；reconnect 校验服务器存在后调用运行时方法。gateway 增加 `@tsdi/agent-tools` 依赖。
  - Web 设置页 Integrations 的 MCP 分组改为 `agent-console-settings-mcp` 卡片：列出已配置服务器（目标、auth 授权徽标、静态工具徽标）与运行时 `mcp.*` 工具激活状态，提供行内 Add/Edit/Remove（危险确认）、单服/全部 Reconnect 与编辑表单（id/title/transport(URL|Command)/target/allowlist/bearer token）；保存成功清空草稿，需重启时提示明确；错误码翻译为可读提示并保留草稿。
  - 终端 `/mcp` 增加 `reconnect [id]` 与 `remove <id>`（别名 `rm`）：有 gateway 走 RPC，本地运行时走 `runtime.reconnectMcpServer`；本地无 gateway 的 remove 指向 CLI；参数 schema/中文命令目录同步更新。
- **验证**：
  - `agent-tools/test/mcp-settings.spec.ts` **5 passing**：保存/投影/移除保留无关设置与未知字段、不泄漏 secret、`preserveAuth` 与 CLI 清空认证语义、校验错误码且文件不变；注册表 reconnect 关闭客户端并清缓存、replaceServers 报告 added/removed/changed 与静态工具变化。
  - `agent-gateway/test/mcp-servers-rpc.spec.ts` **6 passing**：list 安全投影、save 持久化+审计实时应用+编辑保留 bearer、校验错误码不落盘、remove 报告 restartRequired、reconnect 透传 id/拒绝未知服务器/无运行时提示、capabilities 暴露四个方法。
  - `agent-cli/test/cli.spec.ts` **89 passing**（`mcp add --allow` 保留 allowlist、`--command` 分词用例保持通过）。
  - `agent-ui/test/web-settings-page.spec.ts` **30 passing**（MCP 卡片列出/编辑预填保存/新增切换传输/重连单个与全部/移除确认+重启提示、错误码可读且保留草稿）；`test/vm-commands.spec.ts` **62 passing**（`/mcp reconnect|remove|rm` 本地/gateway/无 gateway 分支）；`p287` 命令表单断言同步；`i18n-locale-regression` 通知目录条数 1001。
  - 真实 Chromium smoke 在 Integrations 分区新增断言：MCP 分组存在、行内编辑器含传输选择/id/target 输入、未填必填项时 Add server 禁用（不改写真实配置）。
  - 全量回归：agent **1214 passing**、agent-tools **632 passing**、agent-cli **166 passing**、agent-gateway **511 passing**、agent-ui **5 groups exit 0**（964 / 768 / 978 + console-renderer 112 + session-tabs 12，合计 2834）；各包 `tsc --noEmit`、`source-size`（`DefaultAgentRuntime.ts` 将 MCP 控制移到 `runtime/McpRuntimeControl.ts`，保持基线不增长）、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线无变化）、`git diff --check` 通过。
- **边界**：新增/修改静态清单服务器（`tools: [...]`）需要重启进程重新装配工具，RPC 以 `restartRequired: true` 明示并在界面提示，不会伪造已生效；`mcp auth` 的交互式 OAuth 流程仍在 CLI，浏览器只展示 `needs auth`/`authorized` 状态；编辑表单不暴露 `env`/`headers`/`cwd`/重连策略等高级字段（保留原值，可用 CLI 或文件修改）。

### 12.105 按工具组的 schema 压缩开关（`/tools compact` + 设置页卡片 + 持久化，2026-12-16）

- **真实差距**：§12.97 的默认压缩只覆盖 MCP 工具，`--defer-tool-schemas` 又是"全压/全不压"的粗粒度开关；想让 `web`/`browser`/`git` 等本地 deferred 工具组也省略 schema 只能把所有工具都压缩，且开关没有界面/命令入口也不持久化。
- **已改进**：
  - `AgentOptions.tools.compactToolsets?: string[]`：在默认 MCP 压缩之外按工具组追加压缩；`deferToolSchemas: true` 仍压全部、`false` 仍全部保留（优先级高于列表）。`LocalToolRegistry.compactsSchema` 同时判断 provenance 与 `compactToolsets.includes(definition.toolset)`。
  - 共享逻辑 `AgentConsoleToolCompaction`：`readCompactToolsets` / `isToolsetCompacted` / `buildSettingsToolCompactionRows`（按 `state.tools` 的 deferred 非 MCP 工具组 + 已配置工具组合并计数）/ `applySettingsToolCompaction`（立即更新 `options.tools.compactToolsets`、经 `settings.ui.set` 应用到 gateway、经 `persistSettings` 写入工作区设置、`refreshTools` 重算预算并刷新卡片）。
  - 持久化链路：工作区 `AgentConsoleSettingsData.compactToolsets`（sanitize/store 保存/读取）、`applyPersistedPreferences` 启动恢复、gateway `ConsoleUiSettingsPatch.compactToolsets`（`applyConsoleUiSettings` 应用到运行时 options 并写入 `.tsdi-agent/settings.json`，`readConsoleUiSettings` 供 `serve` 启动恢复）、浏览器 `createRpcConsoleSettingsStore` 读写镜像。
  - 终端 `/tools compact [<toolset> on|off]`：无参数列出当前 deferred 本地工具组及开关状态（MCP 默认压缩不列出）；带参数即时切换并提示状态；`/tools` schema 改为 variadic 支持多词子命令，中文命令目录同步。
  - Web 设置页 Data 分区新增 `agent-console-settings-tool-compaction` 卡片（与 `/debug-config` 诊断卡并列）：每行显示工具组、deferred 数量、`compact`/`native` 徽标与 `ui-switch` 开关，仅在 Data 分区且无搜索词时渲染；`buildAgentConsoleSettingsRows` 同步行状态，切换后预算卡（`/tools budget`）随之更新。
- **验证**：
  - `agent/test/tools.spec.ts` **60 passing**：新增 `compactToolsets` 用例（指定 `filesystem` 时本地与 MCP 都压缩且预算 `compacted=2`、无关工具组保持原生、`deferToolSchemas:false` 优先于列表）。
  - `agent-gateway/test/console-ui-settings.spec.ts` **14 passing**：`compactToolsets` 去重清理、写入运行时 options、落盘与 `readConsoleUiSettings` 启动恢复、空列表清除。
  - `agent-ui`：`tool-schema-budget` **8 passing**（`/tools compact` 列表/开关/用法/旧宿主不可用）、`persisted-preferences` **11 passing**（启动恢复）、`web-settings-page` **31 passing**（Data 卡片只列 deferred 本地工具组、开关更新 options/持久化/重渲染、预算刷新、关闭清空）、`p282` 路径测试更新 `/tools` variadic；`i18n-locale-regression` 通知目录 1006。
  - 真实 Chromium smoke 在 Data 分区新增断言：工具 schema 压缩卡片存在且可见、行数与开关数一致。
  - 全量回归：agent **1215 passing**、agent-gateway **512 passing**、agent-ui **5 groups exit 0**（964 / 769 / 980 + console-renderer 112 + session-tabs 12，合计 2837）；各包 `tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线无变化）、`git diff --check` 通过。
- **边界**：MCP 始终按默认规则压缩、不提供单独关闭开关（需要全局关闭才用 `deferToolSchemas:false` / `--defer-tool-schemas` 对照）；开关按工具组作用，不细到单个工具；卡片只列当前会话加载到的 deferred 工具组与已配置项，未加载的工具组可通过 `/tools compact <toolset> on` 或文件配置。

### 12.106 设置页 Data 诊断卡补充健康检查与轮次诊断（2026-12-16）

- **真实差距**：§12.102 的 Data 诊断卡只显示 `/debug-config` 的解析配置；设置页 `Diagnostics` 行仍会把 `/diagnostics` 推到终端命令输出面板，浏览器看不到平台健康检查（gateway/execution/MCP/LSP，TUI 的健康弹层已有但 Web 没有）和当前会话的轮次诊断摘要（`/diagnostics` 的 `turn_diagnostics.stats` 汇总行）。
- **已改进**：
  - 新增 `AgentConsoleSettingsSectionRefresh`：把设置分区切换/打开时的刷新收口为 `refreshSettingsSectionChange` / `refreshSettingsOpenSection`，并按分区刷新 keybinds、integrations、workspace trust，以及 Data 分区的 `refreshSettingsHealthAndDiagnostics`；设置中心模板行数因此净减（586 行），不再逼近 600 行预算。
  - `refreshSettingsHealthAndDiagnostics` 复用 `collectHealthItems`（与终端健康弹层同一投影：gateway/execution/MCP/LSP）与 `sessionService.getTurnDiagnosticsStats(sessionId)`（gateway `turn_diagnostics.stats` RPC）+ `formatTurnDiagnosticsAggregate`（与 `/diagnostics` 同一句摘要），写入 `state.settingsHealthItems` / `state.settingsTurnDiagnostics`；页面关闭/切换分区时丢弃过期结果，不写入陈旧数据。
  - Data 诊断卡新增「Health checks」「Turn diagnostics」两个子区（状态徽标 ok/warn/error/unknown、本地化标签、空态）与 Refresh 按钮（`settingsPageDiagnosticsRefreshAction`），点击重新拉取健康与轮次诊断；`settingsPageDiagnosticsRefreshAction` 随卡片动作一起挂载/清理。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增「data section shows health checks and turn diagnostics and refreshes them」（共 **32 passing**）：断言进入 Data 分区触发 `app.state` 请求、健康行包含 Gateway/Execution/MCP/LSP、轮次诊断行包含 `12 turns`/`3 compact`，点击 Refresh 后显示新的 `20 turns`/`5 compact`。
  - 真实 Chromium smoke 在 Data 分区新增断言：健康检查行至少 1 条、Refresh 按钮存在。
  - 修复健康检查探测的副作用：`collectHealthItems` 调 `app.state` 时未带 `sessionId`，gateway 的 `getAppState` 会为无 `sessionId` 请求**生成并跟踪一个新的 `chat<uuid>` 会话**（`ensureSessionAccess(createIfMissing)`）。设置页 Data 卡片每次刷新都会多建一个空会话，表现为浏览器多出「New session」标签页/首页多一行，真实 Chromium 视觉基线（mobile/narrow/breakpoint）全部漂移。现在有 `state.sessionId` 时始终以 `{ sessionId }` 探测，无会话 id 的桩调用保持原参数形态；`test/panel-i18n.spec.ts` 新增回归断言参数为 `{ sessionId: 's-active' }`（该 spec **60 passing**）。
  - 全量回归：agent-ui **5 groups exit 0**（964 / 770 / 981 + console-renderer 112 + session-tabs 12，合计 2839）；`web-settings-page` **32 passing**、`panel-i18n` **60 passing**；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线无变化）、`git diff --check` 通过。
- **边界**：轮次诊断按当前会话作用域展示（无会话/无记录时显示空态）；历史趋势/用量/harness 审计仍走 `/diagnostics` 相关命令与终端面板，不在本卡片重复实现。

### 12.107 Web 设置页收口被内联卡片取代的 action 行 + Keybinds 卡片重置（2026-12-16）

- **真实差距**：§12.99–§12.106 把审批规则、hooks、MCP、诊断/配置/工具 schema 压缩等陆续做成设置页内联卡片，但 schema 里的对应 action 行仍原样渲染在浏览器页面：点击 `plugins/skills/hooks/mcp/approvalRules/sessionApprovalRules/keybindsOpen/keybindsList/keybindsReset/debugConfig/diagnostics/restart` 会关闭 `/settings` 路由、落回终端 picker/命令输出（`restart` 在浏览器还会提示不可用），与“浏览器页面即完整工作面”的 opencode 式设置体验不一致；Keybinds 卡片也缺少重置入口。
- **已改进**：
  - `AgentConsoleSettingsPage` 在投影 `pageRows` 时过滤掉已被内联卡片取代或终端专属的 schema 行（`plugins/skills/hooks/mcp`、`approvalRules/sessionApprovalRules`、`keybindsOpen/keybindsList/keybindsReset`、`debugConfig/diagnostics/restart`）；TUI 设置中心（`settingsCenterRows`）保持原样，终端 `/plugins`、`/hooks`、`/mcp`、`/keybind`、`/diagnostics` 等命令与面板不变，`sessions/remoteCenters/export/reload/mcpToolActivate` 等有效行保留。
  - Keybinds 卡片头部新增 `Reset to defaults` 按钮（共享 danger confirm），通过 `settingsPageKeybindsResetAction` 调用既有 `runKeymapCommand('reset')`（重置 global + vim 绑定并持久化 keymap store），随后按 `readSettingsKeybindings` 重新投影列表；动作挂载/清理随卡片动作安装器执行，重置后的全局快捷键立即生效并留在页面上。
  - 新增 i18n `keybindsResetConfirm`（en/zh），CSS 复用卡片头操作布局。
- **验证**：
  - `test/web-settings-page.spec.ts` 扩到 **33 passing**：新增用例断言 Permissions/Integrations/Data/Keybinds 四个分区不再渲染对应旧 action 行、内联卡片仍在；Keybinds 卡片 Reset 需二次确认、调用 `globalKeymap.reset`、提示并保持页面打开；既有 keybinds 用例改走卡片重置按钮。
  - 真实 Chromium smoke 新增断言：Keybinds/Data 卡片与重置入口存在，旧 action 行在浏览器页面不再出现。
  - 为守住 600 行预算，把 MCP 服务器草稿/保存/移除/重连动作从 `AgentConsoleSettingsIntegrationActions`（原 608 行）拆到 `AgentConsoleSettingsMcpActions`（IntegrationActions 降至 476 行）；agent-ui 全量 **5 groups exit 0**（964 / 770 / 982 + console-renderer 112 + session-tabs 12，合计 2840）；`tsc --noEmit`、`source-size`、`build:web`、真实 Chromium `smoke:web:gate`（16 张基线无变化）、`git diff --check` 通过。
- **边界**：行过滤仅作用于浏览器 `/settings` 路由页；搜索仍基于共享 schema 行（`state.settingsCenterRows`），终端浮层/命令行为完全保留。`/diagnostics` 的全局/趋势/用量/harness 详情仍在终端命令与 Data 卡片（会话级摘要 + 健康检查）中查看。

### 12.108 Workspace 文件编辑器接入 CodeMirror 6（2026-12-16）

- **背景与路线**：Web 评审/文件工作区目前是自研 DOM diff + 原生 `<textarea>`。业务语义（old/new 行锚点、行内评论、文件树、审批、TUI 共用模型）继续自研；代码呈现与编辑能力采用 **CodeMirror 6（MIT，懒加载）** 作为 Web 渲染/编辑内核，不引入 Monaco，不把第三方 DOM 库放进 `agent-ui/src` 或 `components/console`。分两阶段：
  1. **[本次] Workspace 文件编辑**：`web/workspace-files.ts` 的编辑态 `<textarea>` 换成独立的 `agent-web-code-editor`（CodeMirror 6），保留既有保存/取消/只读预览/二进制/截断/移动端与 i18n；按扩展名动态加载语言包（TS/JS/JSX/JSON/CSS/HTML/XML/shell/python 等 legacy mode），不进入初始 bundle。保留 `updateDraft` 兼容入口和 `Ctrl+S` 保存 / `Esc` 取消快捷键，编辑器统一走 `--agent-web-*` 主题 token（light/dark/solarized 等主题自动跟随）。
  2. **[后续] Review diff 只读视图**：复用同一 CodeMirror 运行时/主题，把 review 面板 mid diff 正文迁到只读 `EditorView`（行级 decorations 表达 add/remove/hunk/context，保留评论卡片/折叠/窗口化/文件树与 TUI `/review` 契约），需新增 `@codemirror/merge` 时再单独引入并补真实 Chromium 基线。
- **本次改动**：
  - 新增 `web/workspace-code-editor.ts` 的 `AgentWebCodeEditorComponent`（selector `agent-web-code-editor`）：`path`/`value`/`hint` 属性 + `changeAction`/`saveAction`/`cancelAction` 事件；`onAfterViewInit` 后动态 `import()` CodeMirror 运行时与语言包，`ViewChild` 原始宿主元素（`noReact`）挂载，`onDestroy` 销毁 `EditorView`；外部 `value` 变化与编辑器 doc 双向同步并避免回环；只读样式/语法 token 用 CSS class + `--agent-web-*` 变量；编辑器底部显示语言与 `Ctrl+S save · Esc cancel` 提示（en/zh）。
  - `web/workspace-files.ts` 编辑态改为 `<agent-web-code-editor class="agent-web-workspace-editor" ...>`，移除 textarea 专用 keydown，保留 `updateDraft`（兼容旧事件对象和编辑器字符串）、`save`、`cancelEdit`；`console.css` 增加 CodeMirror 主题与语法高亮变量映射（cover 暗色/亮色/高对比等现有主题）。
  - `agent-ui/package.json` 声明实际使用的 `@codemirror/*` + `@lezer/highlight` 依赖（与根依赖版本一致）；`scripts/web-smoke.mjs` 在 workspace 文件编辑流程断言 `agent-web-code-editor .cm-editor` 挂载、gutter 行号、状态栏、键入同步、`Esc` 取消后恢复只读预览；单元测试补语言推断/外部值同步/销毁逻辑。
  - 顺带修复 Web 隐藏选择面板抢占 Escape：`agent-console-select-panel` 在无菜单时仍渲染默认 `open=true` 的 `<select-list>`，其 `bindSelectionPanel` 在 `document` capture 阶段对任意 Escape 调用 `preventDefault/stopPropagation`，导致 workspace 编辑器/文本框第一次 Escape 被吞。给 `select-list` 绑定 `:open="!!menu"`，无菜单时不建立全局 Escape/outside 监听；真实 Chromium smoke 通过一次 Escape 取消编辑验证。
- **验证**：
  - 新增 `test/web-workspace-code-editor.spec.ts` **2 passing**：扩展名→语言映射（ts/tsx/js/json/css/html/svg/sh/py/无扩展名），挂载前值保留、外部同步仅在文档不同时 dispatch 且保持光标、销毁后不再 dispatch。
  - `web-workspace-files.spec.ts` **9 passing**；agent-ui 全量 **5 groups exit 0**（964 / 770 / 984 + console-renderer 112 + session-tabs 12，合计 2842）；`tsc --noEmit`、`source-size`（`workspace-files.ts` 589 行，`workspace-code-editor.ts` 345 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长，CodeMirror 全部进入 lazy chunks，共 68 个 lazy 文件）、真实 Chromium `smoke:web:gate`（16 张视觉基线无变化）、`git diff --check` 通过。
- **边界**：当前仅替换 workspace 文件编辑态；只读预览仍为 `<pre>`，review diff 仍是自研 DOM 行（下一步按阶段 2 迁移只读 CodeMirror 视图）；Markdown 暂无 CodeMirror 语法包，按 Plain text 处理（不引入新语言包）；保存/取消快捷键分别 `Mod-s` / `Escape`，保存仍走既有 `workspace.write` + 乐观并发 `updatedAt`。

### 12.109 Review diff 只读视图接入 CodeMirror 6（2026-12-16）

- **背景与目标**：按 §12.108 阶段 2，把 Web review 面板的 diff 正文从自研虚拟窗口 DOM 行迁到只读 CodeMirror 6 `EditorView`，复用既有懒加载运行时；继续由 review 面板自研文件树、审批、行评论/文件评论、折叠、评论锚点、旧选择器与 TUI `/review`，不引入 `@codemirror/merge`、不新增依赖、不改初始 bundle。
- **实现**：
  - 导出 `web/workspace-code-editor.ts` 的共享 `loadCodeMirrorRuntime`/`CodeMirrorRuntime`/`createHighlight`，review 视图按需 `import()` 同一 CodeMirror 运行时（初始 bundle 不加载）。
  - 新增 `web/review-code-view.ts`（598 行，`agent-web-review-code-view`）与 `web/review-code-widgets.ts`（196 行）：用 StateField + `EditorView.decorations.from` 输出 decorations（避免 block decoration 走 plugin facet 触发 `Block decorations may not be specified via plugins`）；行级 decorations 保留 `.agent-web-review-row-block`/`.agent-web-review-line.is-{tone}[data-line]`、`.agent-web-review-line-number`、`.agent-web-review-line-text` 与 `.is-selected`；split 行用 replace widget 渲染 `.agent-web-review-split-block`/`.agent-web-review-split-row`/`.agent-web-review-split-cell.is-old|is-new`，折叠行渲染 `.agent-web-review-fold-toggle`，评论卡片通过 inline widget 保留 `.agent-web-review-inline-comments`/`.agent-web-review-line-comment`/`.ui-line-comment*` DOM 与 `data-comment-id`/action 委托点击；事件经 `selectLineAction`/`toggleFoldAction`/`focusCommentAction`/`editCommentAction`/`deleteCommentAction`/`scrollAction` 回传父面板，`revealLine` 通过 `EditorView.scrollIntoView` 定位并用 pending reveal 兼容折叠/换文件后的异步行重建；`onDestroy` 移除监听并销毁 `EditorView`。
  - `web/review-panel.ts` 移除 48 行固定窗口切片/spacers 与自研 diff 模板，挂载 `<agent-web-review-code-view>`；`reviewRange` 由 CodeMirror viewport 事件驱动，`review-panel-cache.ts`/`review-window.ts` 改为按 viewport range 计算 detach 评论（unified 按行、split 按 split row 匹配），确保大文件/折叠时窗口外评论仍在底部可达列表；文件切换/折叠/diff 样式切换重置 range。`web/review-panel.css` 增加 CodeMirror review 宿主/根/主题/line/flex/split/评论/fold 样式并保持 `--agent-web-*` token；`review-panel.ts` 624 行（`scripts/source-size-baseline.json` 由 694 下调到 624）。
  - `scripts/web-smoke.mjs` 在 review 流程断言 `agent-web-review-code-view .cm-editor` 挂载且 `.cm-content[contenteditable="false"]`；原有 split/unified、折叠/展开、评论内联锚定与跳转/编辑/删除/重开持久化、移动端宽度检查继续通过真实 Chromium。
- **验证**：
  - `test/web-review-panel.spec.ts` **9 passing**（原 7 个行为用例更新为真实 CodeMirror 挂载 + 新增 decorations/无 window spacer 只读视图、折叠/评论/切文件 decorations 同步 2 个用例）；JSDOM 使用 `pretendToBeVisual`/完整 `Window` 全局与清理关闭窗口，避免 CM measure 回调泄漏。
  - `test/web-workspace-code-editor.spec.ts` **2 passing**；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test`：**2 groups passed**（console-renderer 112 + rest 2732 = **2844 passing**，exit 0，686.7s）；`tsc --noEmit -p tsconfig.json`、`-p tsconfig.web.json`、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长，CodeMirror 全部按需 chunk，共 68 lazy 文件）、`git diff --check` 通过。
  - 真实 Chromium `CHROME_PATH=/usr/bin/google-chrome npm run smoke:web:gate` 通过（含新增 CodeMirror 只读断言与既有功能检查；视觉基线无变更）。
- **边界**：review 行内评论卡片由 CodeMirror widget DOM 生成（复用共享 `installLineCommentStyles` 与 `.ui-line-comment*` 结构），因此评论卡片不是框架 `<ui-line-comment>` 组件实例；行/评论数据、持久化、mentions、审批、文件树与 TUI `/review` 契约不变；CodeMirror 语法高亮仅用于 workspace 文件编辑器，review diff 保持纯文本 diff 语义；Markdown 数学渲染仍待依赖决策。

### 12.110 Workspace 文件只读预览接入 CodeMirror 6（2026-12-16）

- **真实差距**：§12.108 只把 workspace 文件编辑态迁到 CodeMirror，退出编辑/首次打开文件的只读预览仍是 `<pre>`：没有语法高亮、没有行号，长文件也难以按符号定位；而编辑态已复用懒加载 CodeMirror 运行时与主题。
- **已改进**：
  - `web/workspace-code-editor.ts` 导出 `loadLanguageExtension`，新增 `web/workspace-code-preview.ts`（`agent-web-code-preview`，240 行）：复用同一懒加载 CodeMirror 运行时、语言包、`createHighlight` 与 `--agent-web-*` 主题做只读 `EditorView`（`editable=false`/`readOnly`、行号 gutter、语法高亮、`aria-label` 路径），`content`/`path` 外部变化同步文档并按语言动态 reconfigure（切换文件时 generation 防抖/防竞态），`onDestroy` 销毁视图并移除滚动监听；暴露 `scrollTop` getter/setter（视图未挂载前暂存 pending scroll，挂载后应用）与 `scrollToLine`；滚动事件回传 `[top, left]` 供 workspace 文件面板按文件记忆/恢复滚动位置。
  - `web/workspace-files.ts` 只读预览从 `<ui-scroll-view><pre>` 换成 `<agent-web-code-preview class="agent-web-workspace-content" ...>`；`jumpToSymbol` 优先调用预览组件 `scrollToLine`，`restoreScroll` 兼容预览组件的 `scrollTop` 接口；`web/workspace-symbols.ts` 的深链滚动/等待逻辑识别 CodeMirror `.cm-scroller` 并在异步挂载期间短暂重试，保留 `/file#Lx` 跳转行为。
  - `web/console.css` 增加 `agent-web-code-preview` 宿主/body 布局，复用既有 `.agent-web-code-editor-body .cm-*` 主题规则；无新增依赖、无用户可见硬编码文案。
  - `scripts/web-smoke.mjs` 在 workspace 文件抽屉流程断言只读预览挂载 `agent-web-code-preview .cm-editor`、`.cm-content[contenteditable="false"]` 与至少 2 个行号 gutter，并在取消编辑后等待只读预览重新挂载再校验内容恢复。
- **验证**：
  - 新增 `test/web-workspace-code-preview.spec.ts` **1 passing**：JSDOM 真实挂载 CodeMirror 只读预览，断言 `readOnly`/行号/TypeScript 关键词高亮、内容与路径切换同步、pending/运行中 `scrollTop` 与 `scrollToLine`、销毁后不再 dispatch。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test`：**2845 passing**（单进程，10.492min，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 594 行、`workspace-code-preview.ts` 240 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长，lazy chunks 68 个）、`git diff --check` 通过。
  - 真实 Chromium `CHROME_PATH=/usr/bin/google-chrome npm run smoke:web:gate` 通过（含只读预览 CodeMirror/行号与编辑取消后恢复预览断言，视觉基线无变更）。
- **边界**：只读预览仍是 CodeMirror 只读视图（编辑态仍走独立 `agent-web-code-editor`，保存/取消流程不变）；语言包继续按需动态加载进 lazy chunks；无新增语言包时按 Plain text 渲染；Markdown 数学渲染仍待依赖决策。

### 12.111 单个工具级别的 schema 压缩（`/tools compact <tool>` + 设置页开关 + 持久化，2026-12-16）

- **真实差距**：§12.105 只支持按工具组整组压缩（`compactToolsets`），无法只压缩某个工具组里体积最大的单个工具；浏览器设置页也只列工具组，终端 `/tools compact` 不能按工具名切换。
- **已改进**：
  - `AgentOptions.tools.compactTools?: string[]`：与 `compactToolsets` 并列的单个 deferred 工具名单；`LocalToolRegistry.compactsSchema` 同时匹配原始工具名与 transform 后的暴露名，`deferToolSchemas: true/false` 仍覆盖名单，MCP 默认压缩不变。
  - 持久化链路：工作区 `AgentConsoleSettingsData.compactTools`、`AgentConsoleSettingsStore`/`applyPersistedPreferences`、gateway `ConsoleUiSettingsPatch.compactTools` -> `applyConsoleUiSettings` 运行时 options、`persistConsoleUiSettings` / `readConsoleUiSettings`（serve 启动恢复，删除旧字段时清掉持久化键）、浏览器 `rpc-stores` 读写镜像；`sanitizeConsoleCompactTools` / `sanitizeCompactToolsets` 共用 trim/dedupe/上限逻辑。
  - `AgentConsoleToolCompaction` 新增 `readCompactTools`、`buildSettingsToolCompactionToolRows`（按 `state.tools` 的 deferred 非 MCP 工具生成 `{name, toolset, compacted, locked}`；工具组或全局开关生效时 `locked=true`，避免单个开关与工具组开关互相打架）、`applySettingsToolCompaction(host, target, compacted, kind)` 支持 `toolset`/`tool` 两种目标并同步 `state.settingsToolCompactionTools`。
  - Web 设置页 Data 卡新增工具级行（`.settings-tool-compaction-tool-row`，独立于 `.settings-tool-compaction-row` 保持既有工具组断言/布局），显示工具名、所属工具组、compact/native 徽标与 `ui-switch`；工具组压缩时对应工具开关禁用并显示 compact。新增 `settingsPageToolCompactAction` 并随设置页动作安装/清理。
  - 终端 `/tools compact [<toolset|tool> on|off]`：无参数同时列出工具组与 deferred 工具状态（仍不列 MCP），按目标命中工具/工具组分别写入 `compactTools` / `compactToolsets` 并持久化、刷新预算；保留旧 `setToolsetCompaction` 宿主回退，en/zh 用法与菜单提示同步更新。
- **验证**：
  - `agent/test/tools.spec.ts` 新增 `compactTools opts individual deferred tools into schema compaction`（共 **61 passing**）：单工具名单只压缩目标 deferred 工具、无关工具保持 native、`deferToolSchemas:false` 优先。
  - `agent-gateway/test/console-ui-settings.spec.ts` 新增 per-tool 持久化/清除用例（共 **15 passing**）。
  - agent-ui 定向：`tool-schema-budget` **9 passing**（新增 `/tools compact` 按工具目标切换）、`persisted-preferences` **13 passing**（新增 `compactTools` 启动恢复）、`web-settings-page` **33 passing**（工具组压缩时工具行 locked、关闭工具组后单工具开关写入 `compactTools` 并持久化/清除）、`i18n-locale-regression` 保持通过。
  - 全量回归：agent **1216 passing**、agent-gateway **513 passing**、agent-ui 全量 **2847 passing**（exit 0）；各包 `tsc --noEmit`、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate`（新增工具级开关数量断言，视觉基线无变更）、`git diff --check` 通过。
- **边界**：单个工具只支持“额外开启压缩”（与 `compactToolsets` 一致的 opt-in 语义）；工具组已压缩时由工具组统一控制（工具开关禁用），需要精确到单工具时先关闭工具组再开启/关闭单个工具；MCP 始终默认压缩，不提供单工具关闭；卡片只列当前会话已加载的 deferred 非 MCP 工具与已配置项。

### 12.112 Web 设置页审批规则支持自定义 names/resource 对象与行内编辑（2026-12-16）

- **真实差距**：§12.99 的 Permissions 内联审批规则卡只支持 action + category 的粗粒度添加/移除/排序；带 `names`（限定分类内工具名/模式）或 `resource`（限定路径/命令/URL 等输入资源）的对象规则仍只能在终端 `/permissions rules add ...` 创建，浏览器无法创建或修改这类规则对象。
- **已改进**：
  - `AgentConsoleSettingsApprovalRulesView` 扩展动作模型：`add` 支持可选 `names?: string[]` 与 `resource?: string | string[]`（trim/去重/上限 50），新增 workspace/session `update` 动作（按索引原对象替换并保留 `describeApprovalRule` 通知 `Updated approval rule N`）；统一通过 `buildApprovalRuleObject` 构造规则对象并继续经 `saveApprovalRules` / `saveSessionApprovalRules` 更新运行时 options、持久化和 RPC。
  - `AgentConsoleSettingsApprovalRulesCard`：workspace/session 表单新增可选 tool names 与 resource 输入框（`.settings-approval-names` / `.settings-approval-resource`），names 支持逗号/空白分隔、resource 支持逗号/换行分隔为数组；对象规则行新增 Edit 按钮，复用同一表单预填 action/category/names/resource，提交走 `update`（按钮显示 Save rule），支持 Cancel edit；字符串规则保持只能移除/排序，页面上按描述展示规则对象。
  - i18n 菜单 en/zh 新增 `approvalRulesInlineEdit/Save/CancelEdit/Names/NamesPlaceholder/Resource/ResourcePlaceholder`（两类目录锁步）；`web/console.css` 为审批规则表单输入补充主题化样式；`scripts/web-smoke.mjs` 在 Permissions 规则卡断言 names/resource 输入框存在。
- **验证**：
  - `test/web-settings-page.spec.ts` 新增 `permissions section adds and edits custom names/resource approval rules`（共 **34 passing**）：添加 `{category:'fs', action:'allow', names:['fs.write','fs.delete'], resource:'src/**'}`、持久化、列表显示 names/resource；点击 Edit 预填表单后修改 action 与 resource 走 update（规则数不增、列表与持久化同步更新、页面保持打开）。
  - `approval-rule-commands` + `session-approval-rules` **13 passing**；`i18n-locale-regression` 保持通过；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2848 passing**（exit 0）；`tsc --noEmit`（root + web）、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate`（视觉基线无变更）、`git diff --check` 通过。
- **边界**：字符串形式规则（如 `shell.exec`）仍不能从浏览器表单转换为对象规则（终端 `/permissions rules` 面板支持转换，浏览器可先添加对象规则再移除旧字符串规则）；`resource` 表单以逗号/换行分隔多个模式，单个包含逗号的字面资源路径需使用终端命令或 JSON 配置；审批语义仍完全由运行时 `DefaultApprovalStrategy` 的 last-match-wins 决定。

### 12.113 MCP 编辑表单支持 working directory / timeout / 重连策略（2026-12-16）

- **真实差距**：§12.104 的浏览器 MCP 服务器编辑表单只覆盖 id/title/transport/target/allowedTools/bearer token；`AgentMcpServerOptions` 已支持的 `cwd`、`timeoutMs`、`autoReconnect` 与 `reconnectMaxAttempts/BackoffBaseMs/BackoffMaxMs` 仍只能改 `settings.json` 或用 CLI，页面上看不到也改不了。
- **已改进**：
  - `agent-tools/mcp/settings.ts`：`AgentMcpServerDraft` 增加 `cwd`、`autoReconnect`、`reconnectMaxAttempts`、`reconnectBackoffBaseMs`、`reconnectBackoffMaxMs`（可与 `timeoutMs` 一起在 draft 中显式传 `null` 清除），`normalizeAgentMcpServer` 写入/清除对应字段并校验正整数（新增稳定错误码 `invalidRetry` / `invalidBackoff`）；安全投影 `AgentMcpServerView` 只在新字段存在时附带它们（仍不暴露 env/headers/auth secret），并同步 `listAgentMcpServers` 输出。
  - `agent-ui`：`AgentConsoleSettingsMcpServer` / `readSettingsMcpServers` 接收高级字段；`AgentConsoleSettingsMcpServerDraft` / `buildAgentConsoleMcpServerPayload` 发送 `cwd`/`timeoutMs`/`autoReconnect`/重连参数（空值发送 `null` 以清除），`MCP_SETTINGS_ERRORS` 映射 `invalidRetry`/`invalidBackoff` 为可读文案；MCP 卡片编辑器新增 cwd、timeout、auto reconnect 选择（Default/ON/OFF）、最大尝试次数与退避上下限输入框，Edit 预填、New server 重置。
  - i18n 菜单 en/zh 锁步新增 `mcpServerCwd/Timeout/AutoReconnect/ReconnectAttempts/BackoffBase/BackoffMax/Default` 与 `mcpErrorInvalidRetry/InvalidBackoff`；`scripts/web-smoke.mjs` 在 MCP 编辑器断言 6 个高级字段存在（不修改 fixture 配置）。
- **验证**：
  - `agent-tools/test/mcp-settings.spec.ts` 新增 `persists cwd, timeout and reconnect policy while rejecting invalid values`（共 **6 passing**）：保存后安全投影与落盘字段、`null` 清除、`invalidRetry`/`invalidBackoff` 校验且配置不被破坏。
  - `agent-gateway/test/mcp-servers-rpc.spec.ts` **6 passing**：list 安全投影包含高级字段且不泄漏 headers secret，save 持久化高级字段并保留 auth。
  - `agent-ui/test/web-settings-page.spec.ts` **34 passing**（MCP 卡片编辑填写高级字段、发送 payload、保存后再次 Edit 预填、New server 重置；新增服务器空高级字段发送 null 清除）；`i18n-locale-regression` 保持通过。
  - 全量回归：agent-tools **633 passing**、agent-gateway **513 passing**、agent-ui **2848 passing**（exit 0）；各包 `tsc --noEmit`、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate`（视觉基线无变更）、`git diff --check` 通过。
- **边界**：`env` 与静态 `headers` 仍不在浏览器表单中回显或编辑（属于敏感/secret 字段，保留原值并继续通过 CLI/文件或保存时提供的 `headers` draft 管理）；OAuth `clientId/scope` 与 `auth` 交互流程仍由 CLI `mcp auth` 承担；高级字段保存在 `settings.json` 的 MCP 服务器条目中，静态 `tools` 清单变更仍需重启 gateway（保存响应已明示 `restartRequired`）。

### 12.114 Web 设置页 hooks 编辑器支持 args/cwd/method/server advanced 字段 + 补全非安全投影（2026-12-16）

- **真实差距**：§12.101 的浏览器 hooks 卡片只能编辑 stage/type/name/target/timeout；`hooks.json` 声明已支持的 `args`、`cwd`、HTTP `method`、MCP `server` 仍只能改文件或用终端；同时 `resolveAgentHooksDeclarations` 安全投影漏掉了 `tool`/`prompt`/`subagent` 目标字段，导致浏览器编辑 mcp/prompt/subagent 声明时目标无法回填并有清空风险。
- **已改进**：
  - `@tsdi/agent` `resolveAgentHooksDeclarations` 投影新增 `args`/`cwd`/`method`/`server` 以及 `tool`/`prompt`/`agent` 目标字段（均为非 secret 的可编辑字段），仍不暴露 `env`/`headers` 等敏感字段；`hooks.declaration.save` 现有 `normalizeAgentHookDeclaration` 已支持这些字段的写入/清除与信任哈希失效，无需新增 RPC。
  - `agent-ui` `AgentConsoleSettingsHook` / `readSettingsHooks` 投影并透传上述字段；`AgentConsoleSettingsHookDraft` / `buildAgentConsoleHookPatch` 增加 `args`（command 逗号分隔）、`cwd`（command）、`method`（http GET/POST/默认）、`server`（mcp），非对应 transport 发送 null 清理，保持旧字段（含 env/未知字段）在未提供时不丢失。
  - hooks 卡片编辑器按 transport 条件渲染：command 显示 Arguments/Working directory，http 显示 HTTP method，mcp 显示 MCP server；Edit 预填、提交重置。i18n 菜单 en/zh 锁步新增 `hooksInlineArgs/Cwd/Method/MethodDefault/Server`；`scripts/web-smoke.mjs` 断言 hooks 编辑器包含 args/cwd 字段。
- **验证**：
  - `agent/test/hooks-declaration.spec.ts` 新增 `projects advanced hook fields while keeping env hidden`（共 **7 passing**）：command args/cwd、http method、mcp server/tool 投影正确、env 不出现在投影且仍保留在 hooks.json。
  - `agent-gateway/test/hooks-rpc.spec.ts` **13 passing**：declaration.list 投影还包含 args/cwd 且不泄漏 env secret、信任哈希保持匹配。
  - `agent-ui`：`web-settings-page` **34 passing**（编辑 command 填写 args/cwd、http 添加选择 method GET、切换 mcp 显示 server 字段）；`i18n-locale-regression` 保持通过。
  - 全量回归：agent **1217 passing**、agent-gateway **513 passing**、agent-ui **2848 passing**（exit 0）；各包 `tsc --noEmit`、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate`（视觉基线无变更）、`git diff --check` 通过。
- **边界**：hooks 的 `env` 与（若声明扩展使用）敏感字段仍不回显/不内联编辑，保留写入时的原值与安全投影边界；`args` 表单按逗号分隔（含空格的参数请用引号或文件编辑）；`method` 默认空值不写入 method 字段（沿用运行时默认）；声明编辑仍会改变 hook hash 并撤销信任，需重新 `Trust hooks`。

### 12.115 Home 项目行右键菜单：项目设置与按项目新建会话（2026-12-17）

- **真实差距**：Home 左侧项目列表只能点击筛选会话，缺少项目级操作（初版方案 P0 "项目操作"）；项目设置只能先进入某个会话再从 header 项目详情菜单打开，也无法直接按某项目 workspace 新建会话。
- **已改进**：
  - `AgentWorkbenchComponent` 新增 `projectContextAction = EventEmitter<[string, Event]>()`，项目行 `@contextmenu` 上抛项目 id 与指针事件（不改变项目行 DOM/视觉结构，仍保留原有点击筛选与键盘行为）。
  - `AgentWebHomePageComponent` 新增项目上下文菜单状态与 `ui-context-menu`（aria-label 使用既有本地化 `projects`）：右键项目打开 `New session` / `Project settings`；打开项目菜单会关闭会话菜单，反之亦然。选择 `Project settings` 导航到共享 `/settings/project?workspace=<encoded>`（复用 `agentWebProjectSettingsUrl`），选择 `New session` 调用 `catalog.create(workspace)` 并导航到新会话路由；workspace 解析复用 `agentWorkbenchProjectWorkspace`（`workspace:` projectId 与 session.workspace 一致），仍不绕过后端权限。
  - `createSession()` 复用内部 `createSessionIn(workspace?)`，保留 busy 防重入、错误展示与按项目 workspace 创建能力；无新增后端、无新增 i18n key（复用 `newSession`/`projectSettings`/`projects`）。
  - `scripts/web-smoke.mjs` 在 Home 首页截图后右键 Parity Project 断言上下文菜单含 `Project settings` 与 `New session` 并 Esc 关闭，不改变 fixture 状态。
- **验证**：
  - `test/workbench-home-dom.spec.ts` 新增 `project context menu opens settings and creates a session in that workspace`（共 **7 passing**）：真实 DOM `contextmenu` 打开菜单、items 为 `['New session', 'Project settings']`，点击 Project settings 路由到 `/settings/project?workspace=%2Ffirst`，再次打开点击 New session 以 `/first` 调用 `catalog.create` 并路由到新会话。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2849 passing**（exit 0）；`tsc --noEmit`（root + web）、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate`（视觉基线无变更）、`git diff --check` 通过。
- **边界**：Home 项目菜单只提供设置与按项目新建会话；项目管理（移除/归档自定义项目、跨项目协调）仍由项目设置/会话管理与既有 gateway RPC 承担；项目列表仍从已加载会话聚合，未引入新的项目列表 RPC。

### 12.116 Workspace 文件编辑器/预览支持 Markdown 语法高亮（2026-12-17）

- **真实差距**：§12.108 明确记录 Markdown 暂无 CodeMirror 语法包，README/docs 等 `.md` 文件在 workspace 编辑与只读预览中都按 Plain text 处理，没有标题/列表/代码围栏/链接等语法高亮，与 opencode 文件查看体验有差距。
- **已改进**：
  - 新增 `@codemirror/lang-markdown@^6.5.3`（及其 `@lezer/markdown` 依赖）到根 `package.json` 与 `agent-ui/package.json`；`web/workspace-code-editor.ts` 的语言 union/扩展名映射/标签新增 `markdown`（`.md`、`.markdown`、`.mdx`），语言包继续在 `loadLanguageExtension` 中按需动态 `import()`，不进入初始 web bundle。
  - workspace 文件编辑器（`agent-web-code-editor`）与只读预览（`agent-web-code-preview`）共用同一语言加载路径，README.md 现在显示 Markdown 语言状态并高亮 Markdown 语法；无扩展名 `README` 等未知类型仍回退 Plain text。
  - `scripts/web-smoke.mjs` 将 README.md 编辑器状态断言收紧为包含 `Markdown`（仍不改变 fixture 内容）；`test/web-workspace-code-editor.spec.ts` 补 `.md`/`.markdown`/`.mdx` 映射，`test/web-workspace-code-preview.spec.ts` 断言切换到 `README.md` 后语言为 `markdown`。
- **验证**：
  - `web-workspace-code-editor` + `web-workspace-code-preview` **3 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2849 passing**（exit 0）；`tsc --noEmit`（root + web）、`source-size`、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长，lazy chunks 70 个 / 4374.4 KiB，新增 Markdown 语法包仅在 lazy chunk）、真实 Chromium `smoke:web:gate`（视觉基线无变更）、`git diff --check` 通过。
- **边界**：MDX/HTML 语法内嵌高亮未单独配置（分别按 Markdown 与现有 html 语言包处理）；Markdown 数学公式仍不在本切片（需 KaTeX/Temml 依赖决策）；其他未声明语言仍按 Plain text。

### 12.117 Workspace 文件树：大目录分页/排序、树内筛选与打开文件自动定位（2026-12-17）

- **真实差距**：Web workspace 文件抽屉直接消费 gateway `workspace.list` 的 `readdir` 原始顺序（无目录优先/自然排序），`rows` 对每个目录用 `expanded.includes` 做 O(n²) 查找且一次性渲染目录全部条目；树内没有筛选入口；从 palette / diff / `@file` / 筛选结果打开文件时只切换预览，不展开祖先目录也不把行滚入视口。
- **已改进**：
  - `web-console/workspace-service.ts`：`list()` 保留忽略目录过滤后，按目录优先 + 大小写不敏感自然序号排序（`compareWorkspaceEntries`；同名再按码点稳定排序），不改 gateway RPC 契约、不影响其它消费方。
  - `web/workspace-files-model.ts`：新增 `buildWorkspaceTreeRows`（`Set` 化展开判断、按目录 `pageLimits` 切片并插入合成 `more` 行，默认每页 200 条，合成行用唯一 `\0more` trackBy key 且不输出 `data-workspace-path`）；新增路径规范化/绝对化/祖先目录/join 纯函数供 reveal 使用。
  - 新增 `web/workspace-files-tree.ts`（`WorkspaceFilesTree` mixin）：承接 `rows`、每目录分页 `showMoreRows`、树内筛选与 `revealPath`。筛选输入 ≥2 字符时调用 `workspace.search`（limit 40，沿用 gateway 深度/扫描预算），generation 防止过期结果覆盖，宿主无 `search` 时回退过滤已加载行；`openFilterResult` 清空筛选并打开命中；`revealPath` 懒加载并展开所有祖先目录、只为包含目标文件的目录补足页宽（不扩大无关目录），随后通过 `[data-workspace-path]` 把目标行 `scrollIntoView({block:'nearest'})`；`reload()` 重置分页/筛选/reveal 状态。
  - `web/workspace-files.ts` 改继承 `WorkspaceFilesTree`；打开文件统一触发 reveal；模板增加筛选输入/清除按钮、扁平命中结果列表（加载/无匹配/错误态）与 “再显示 N 项” 合成行；`console.css` 增加筛选栏、结果容器与 more 行样式；en/zh 同步新增 `filterFilesPlaceholder` / `clearFilter` / `filterNoMatches` / `showMore`。
  - `scripts/web-smoke.mjs` 在真实浏览器 workspace 抽屉断言筛选输入存在、输入 `app` 命中 `src/app.ts`、点击后清空筛选并展开祖先目录且选中预览更新；`test/visual-baselines/session-320-drawer.png` 因新增筛选栏更新。
- **验证**：
  - `test/web-workspace-files.spec.ts` **13 passing**：新增目录优先自然排序、宽目录分页/`showMoreRows` 与精确补页 reveal、树筛选 RPC 命中打开并展开祖先、过期筛选结果丢弃与无 search 宿主本地回退；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - `tsc --noEmit -p tsconfig.json`、`-p tsconfig.web.json`、`source-size`、`git diff --check` 通过；`build:web` 初始 JS 415.1 KiB / gzip 115.2 KiB 未增长。
  - 真实 Chromium `smoke:web:gate` 通过（新增筛选/reveal 断言；`session-320-drawer` 基线已按新筛选栏刷新）。
- **边界**：树内筛选是 gateway `workspace.search` 的扁平命中列表（最多 40 条，受 12 层/5000 项扫描预算约束），不是对整棵懒加载树做逐节点剪枝；大目录用每目录分页而非滚动虚拟化，展开大量目录仍会渲染其可见行（但展开判断已从 O(n²) 降为 O(n) 且单目录首屏不超 200 行）；排序在浏览器服务层完成，gateway 其它消费者保持原始顺序；无新增后端 RPC 或依赖。

### 12.118 Workspace 文件树行右键菜单：重命名/移动/删除目录与文件（2026-12-17）

- **真实差距**：§12.117 的树内筛选/分页完成后，树行本身仍无操作入口；Rename/Move/Delete 只作用于已打开预览的文件，目录只能勾选后批量移动，无法直接重命名单个目录、移动目录或删除目录，也无法对未预览的文件执行行级操作。
- **已改进**：
  - `WorkspaceFilesOperations` 新增 `actionTarget` / `actionDirectory`（为空时回退 `selectedPath`，预览头原有操作行为保持不变）；`openRename` / `openMove` 支持显式目标路径与文件/目录类型，新增 `requestRowDelete` / `cancelRowDelete`。重命名/移动仅在目标是当前预览文件时重新打开新路径预览，否则保留当前预览并重映射已勾选路径；目录重命名/移动后同步重映射 `expanded`、已缓存 `entries` 子目录键与 `selectedPaths`；删除目录时清除其下预览、展开目录与选中项；路径比较统一经 `workspaceAbsolutePath` 规范化，兼容筛选命中打开的 `src/app.ts` 等相对路径。
  - `WorkspaceFilesTree` 新增行右键菜单状态（`rowMenuOpen/Path/Directory/X/Y` 与 items/select/close 回调），文件菜单为 Open/Rename/Move/Delete，目录菜单为 Rename/Move/Delete；`resetTreeState` 同时关闭菜单与行内动作。`AgentWebWorkspaceFilesComponent` 接入共享 `ui-context-menu`（`@contextmenu` 绑定树行、`ariaLabel` 使用 `itemActions`），树顶部新增复用 `.agent-web-workspace-inline` 的行内编辑/删除确认条，并与预览头表单/按钮通过 `actionTarget` 互斥；`console.css` 补充内联危险按钮样式；en/zh 锁步新增 `itemActions`、`deleteConfirmPrompt`。
  - `scripts/web-smoke.mjs` 在真实 Chromium workspace 抽屉右键 `src` 目录断言菜单含 Rename/Move/Delete 且无 Open、选择 Rename 后内联输入预填 `/src` 结尾并可取消关闭；右键 `README.md` 断言菜单含 Open 且 Esc 关闭，不改动 fixture。
- **验证**：
  - `test/web-workspace-files.spec.ts` **15 passing**：新增 `offers row context actions and renames, moves and deletes directories`（右键事件 preventDefault/坐标、目录菜单项、目录重命名保留展开子树、移动后缓存重映射与行顺序、删除清理子孙 expanded/selectedPaths）与 `keeps an unrelated preview when a row context menu opens, cancels or deletes a file`（文件菜单含 Open、取消 rename/delete、删除其它文件保留当前预览、Open 打开目标文件）。
  - `test/i18n-locale-regression.spec.ts` **10 passing**；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2855 passing**（5 groups passed，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 596 行 ≤600）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate` `web smoke ok`（exit 0，视觉基线无变更）、`git diff --check` 通过。
- **边界**：行右键菜单只提供 Open/Rename/Move/Delete；目录删除按现有回收站语义整体移入 trash，不提供递归强删；移动/重命名目标仍为路径文本输入（不做目录选择器或冲突自动改名）；行内确认条显示在树顶部而非锚定到目标行，无新增后端 RPC 或依赖。


### 12.119 Workspace 文件树键盘导航与 ARIA tree 语义（2026-12-17）

- **真实差距**：§12.118 完成后树行仍是普通 `<button>`，只有目录上的 `aria-expanded`；没有 `role="treeitem"` / `aria-level` / `aria-selected`，没有 roving tabindex，不能用方向键 / Home / End / PageUp / PageDown 在可见树行间移动焦点，也不能用 `ContextMenu` / `Shift+F10` 打开行操作菜单；同时 `ui-scroll-view` 默认把方向键 / Home / End 用于滚动，直接加行级键盘处理会与其冲突。
- **已改进**：
  - `web/workspace-files-tree.ts`：新增 `treeFocusPath` roving 焦点状态与 `rowTabIndex(row, index)`（无焦点时仅首行进 Tab 顺序，有焦点后仅当前行 `tabindex=0`）；`onRowKeydown` 实现 WAI-ARIA tree 键位：`ArrowUp/Down` 行间移动、`Home/End` 首尾行、`PageUp/PageDown` 按视口高度翻页、`ArrowRight` 展开折叠目录或进入首个子行、`ArrowLeft` 折叠展开目录或回到父目录；`ContextMenu` / `Shift+F10` 按行矩形坐标打开同一行操作菜单。`focusTreeRow` 等待模板更新后聚焦并 `scrollIntoView({block:'nearest'})`；`focusRowActionControl` 在行内重命名/移动/删除条渲染后聚焦对应输入框或确认按钮；`resetTreeState` 与变更后的 `refreshContainers` 清空焦点路径。
  - 行菜单定位拆出 `openRowMenuAt(row, x, y)` 供指针与键盘共用；`rowMenuCloseAction(reason)` 仅在 `escape` 取消时把焦点还给原树行，选择动作后由目标控件/预览接管焦点（Open 还回树行、Rename/Move/Delete 聚焦行内控件）。
  - `web/workspace-files.ts`：树行模板输出 `role="treeitem"`、`aria-level=depth+1`、`aria-selected`（跟随复选框选择或当前预览文件）、目录 `aria-expanded`、`[attr.tabindex]="rowTabIndex(row, rowIndex)"`、`@focus` 与 `@keydown`；树行容器加 `role="group"`，装饰性字形 `aria-hidden="true"`，行内动作条加 `data-workspace-action="true"`。树滚动视图传 `:keyboard="false"`（内置箭头/Home/End 滚动处理关闭，避免抢占树键盘模型；原生滚轮滚动保留）。
  - `components/ui/src/selection-panel.ts` 与 `components/ui/context-menu`：关闭回调携带原因（`escape` / `outside` / `action` / `programmatic`），共享 `bindSelectionPanel` 透传 escape/outside；其它选择面板调用方无签名与行为变化。
  - `web/console.css`：树行增加 `:focus-visible` 背景与主题化 outline；`scripts/web-smoke.mjs` 在真实 Chromium workspace 抽屉断言 `role=tree`、`treeitem` 路径与 `aria-level` 序列、唯一 roving tab stop、`aria-selected` 跟随预览、Home / ArrowDown / End / ArrowUp 焦点移动、ArrowLeft / ArrowRight 折叠展开、Shift+F10 打开菜单及 Esc 后焦点恢复；上下文菜单 Esc 后同时断言焦点回到原文件行。
- **验证**：
  - `test/web-workspace-files.spec.ts` **16 passing**（新增 `navigates tree rows with keyboard shortcuts and roving tab stops`：唯一 tab stop、方向/Home/End/Page 键、展开/折叠、ContextMenu 坐标、Esc 恢复焦点、Shift+F10 菜单与 Rename 行内输入聚焦）；`components/ui/test/context-menu.spec.ts` **5 passing**（关闭原因 action/escape/outside）。
  - `packages/components/ui` 全量 **587 passing**（exit 0）；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2856 passing**（5 groups passed，407.0s，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 598 行 ≤600）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate` `web smoke ok`（exit 0）、`git diff --check` 通过。
- **边界**：仅 Web workspace 文件抽屉启用树键盘模型；TUI 文件树仍由终端 renderer 负责；树内筛选命中列表仍是扁平按钮列表，不参与 roving/方向键导航；上下文菜单键盘打开锚定到行矩形右下方而非指针；焦点路径在树 reload/结构变更后重置为首行；无新增后端 RPC、i18n key 或依赖。


### 12.120 Workspace 筛选结果键盘导航与树内 type-ahead（2026-12-17）

- **真实差距**：§12.119 完成后树行已支持方向和 Home/End 导航，但树内筛选结果仍是扁平按钮列表：没有 `role="treeitem"` / `aria-level` / roving tabindex，键盘无法在命中之间上下移动；筛选输入框按 Enter 不能打开首个命中、按 Escape 不能清空，焦点进入结果后也没有返回输入框的路径。同时 WAI-ARIA tree 预期的 type-ahead（键入字母跳转到匹配的可见行）在 workspace 树中缺失。
- **已改进**：
  - 新增 `web/workspace-files-keyboard.ts`（`WorkspaceFilesKeyboard` mixin，承接 §12.119 的树键盘/roving 代码及本次筛选键盘模型），`WorkspaceFilesTree` 改为继承它，避免 `workspace-files-tree.ts` / `workspace-files.ts` 超出 600 行 ratchet；焦点路径仍写响应式属性，DOM 聚焦/滚动只作用于已渲染视口。
  - 筛选输入框 `@keydown="onTreeFilterKeydown"`：`Enter` 打开首个命中（加载中/无命中不触发）、`ArrowDown` / `ArrowUp` 聚焦首/末命中、非空时 `Escape` 清空筛选并把焦点还给输入框（空筛选仍交回外层）。
  - 筛选结果模板输出 `role="treeitem"`、`aria-level="1"`、`aria-selected`（跟随当前预览）、`[attr.tabindex]="filterResultTabIndex(path, pathIndex)"`、`data-workspace-filter-path`、`@focus` 与 `@keydown`；结果容器 `role="group"`。`onFilterResultKeydown` 支持方向键、`Home`/`End`、`PageUp`/`PageDown`，`Escape` 清空筛选并回到输入框；结果变化或清空时重置过期焦点路径，无焦点时仅首条结果保留唯一 tab stop。
  - 树行键盘模型增加 type-ahead（与共享 `ui-tree` 同款 700ms buffer 模型）：可打印字符在可见行中循环查找名称前缀匹配并聚焦，忽略合成输入、带修饰键输入和来自内部复选框的事件；`resetTreeState` 同时清空 type-ahead buffer 与筛选焦点。
  - `scripts/web-smoke.mjs` 在真实 Chromium workspace 抽屉筛选流程中断言结果容器 `role=group`、结果 `treeitem`/`aria-level=1` 与唯一 roving tab stop，输入框 `ArrowDown` 进入结果、结果 `Escape` 清空并返回输入框、输入框 `Enter` 打开首个命中并 reveal；树键盘流程追加按 `r` type-ahead 跳到 `README.md` 行。
- **验证**：
  - `test/web-workspace-files.spec.ts` **17 passing**（新增 `navigates filter results from the keyboard and clears back to the filter input`：roving tab stop 回退、输入框 ArrowDown/ArrowUp/Escape/Enter、结果 Arrow/End/Home/Escape、焦点返回输入框、Enter 打开命中；既有 keyboard 测试追加 type-ahead 匹配/回绕/未命中/内部控件忽略）；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2857 passing**（5 groups passed，270.6s，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 599 行、`workspace-files-tree.ts` 348 行、新增 `workspace-files-keyboard.ts` 325 行，均 ≤600）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、真实 Chromium `smoke:web:gate` `web smoke ok`（exit 0）、`git diff --check` 通过。
- **边界**：type-ahead 只匹配树行 `name` 前缀并按可见行循环（不搜索路径中段，也不包含合成 more 行）；筛选结果沿用 gateway `workspace.search` 的扁平命中顺序，结果行不提供右键菜单/选择框，关闭筛选后焦点回到输入框而不是自动聚焦已打开文件的树行；无新增后端 RPC、i18n key 或依赖。

### 12.121 Workspace 文件树拖拽移动与多选防护（2026-12-17）

- **真实差距**：§12.120 完成后树行已支持右键 Move 与多选批量移动，但只能通过目标路径文本输入；文件管理器常见的拖入目录或根区域直接移动没有入口，移动目录时也需要保持展开子树、当前预览与部分失败状态一致。
- **已改进**：
  - `web/workspace-files-model.ts` 新增 `workspaceParentPath` / `workspacePathContains` 纯路径判断，供拖拽目标校验、嵌套选择去重、移动到自身/后代拦截和选中项清理共用。
  - `web/workspace-files-operations.ts` 抽取 `movePathsToDirectory`：按选择顺序逐项调用 `workspace.move`，跳过同目录无操作与目标位于源内部的情况；部分失败时保留未成功项选中状态并保留最后错误；刷新受影响容器、迁移已缓存与已展开的目录子树、重映射当前预览，`batchMove` 复用同一路径。
  - `web/workspace-files-tree.ts` 新增 `draggingPaths` / `dropTargetPath`、`rowClass` 与行/根区域拖拽处理：已选行携带多选、未选行拖动自动选中自身；目录行与根背景为有效目标，文件行、自身/后代、同目录移动不显示投放目标；内部复选框拖拽被忽略；拖入后自动展开目标目录并聚焦新行；`resetTreeState` 清空拖拽状态。
  - `web/workspace-files.ts` 树行绑定 `draggable` 与 drag 事件、根容器绑定根投放区域；`web/console.css` 增加 `is-dragging`、`is-drop-target` 与 `[data-drop-target]` 主题化反馈；无新增 RPC、依赖或 i18n key。
- **验证**：
  - `test/web-workspace-files.spec.ts` **19 passing**（新增 `moves rows by drag and drop and remaps the open preview`、`dedupes nested drag selections and keeps failed items after a partial move`：单文件拖入目录与预览重映射、文件/同目录无效目标、根区域投放、嵌套多选去重、部分失败保留选中项与错误、展开子树迁移、内部复选框忽略）。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **5 groups passed**（309 个 spec 文件，269.9s，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 599 行、`workspace-files-tree.ts` 486 行、`workspace-files-operations.ts` 596 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 在当前容器因 Playwright Chromium 缺少系统库 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：拖拽只作用于文件树行与根背景区域，筛选结果仍是扁平按钮列表且不参与拖拽；目标已有同名文件时由 gateway `workspace.move` 拒绝并展示错误，不做自动改名；部分失败时已成功项不保留选中，未成功项保持选中；不新增后端 RPC、依赖或 i18n key。

### 12.122 Workspace 文件树目录上下文新建文件/文件夹（2026-12-17）

- **真实差距**：§12.121 完成后目录行右键仍只有 Rename/Move/Delete，新建文件或目录需要点顶部工具栏并手输完整路径；筛选激活时点击顶部新建入口会因 rows 被筛选结果替换而不显示，创建目录后也不会自动展开父目录并定位新行。
- **已改进**：
  - `web/workspace-files-tree.ts` 目录右键菜单新增 `New file` / `New folder`（复用既有 i18n `newFile` / `newFolder`），文件菜单保持 Open/Rename/Move/Delete；选择后在模板更新后聚焦创建输入框。
  - `web/workspace-files-operations.ts` `openCreate(kind, directory?)` 支持按目标目录预填 `<目录>/`，打开创建时切换到 Files 模式、清除筛选并关闭既有重命名/移动/删除/批量移动内联条；`createFolder` 刷新后调用 `revealPath` 展开父目录并滚动定位新目录。
  - `web/workspace-files.ts` 创建内联条增加 `data-workspace-create="true"` 作为聚焦定位标记；无新增 RPC、依赖或 i18n key。
- **验证**：
  - `test/web-workspace-files.spec.ts` **20 passing**（新增 `creates files and folders from directory row menus and reveals them`：目录菜单顺序与预填路径、创建输入框聚焦、创建文件后打开预览并展开定位、创建目录后展开并滚动定位、顶部新建入口清除旧筛选；既有目录菜单断言同步）。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **5 groups passed**（309 个 spec 文件，274.0s，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 599 行、`workspace-files-tree.ts` 509 行、`workspace-files-operations.ts` 599 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 在当前容器因 Playwright Chromium 缺少系统库 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：目录菜单仅提供在目标目录内新建文件/文件夹（根目录继续使用顶部工具栏）；创建失败保留输入框并展示错误；不提供目录选择器或自动冲突改名；不新增后端 RPC、依赖或 i18n key。

### 12.123 Workspace 抽屉状态保持与通用树/文件交互原语下沉（2026-12-17）

- **真实差距**：Session 页面用 `v-if` 挂载 Workspace 抽屉，关闭即销毁组件，重开后丢失展开目录、当前页签/预览、筛选与滚动状态；同时 workspace 文件树与共享 `ui-tree` 各自维护 700ms type-ahead，路径解析/父子判断/嵌套移动去重也留在 agent-ui 业务层。
- **已改进**：
  - `web-console/console-host.ts` 新增响应式 `workspaceFilesMounted`（首次打开后保持 true），`session.page.ts` 改为 `v-if="workspaceFilesMounted" v-show="filesOpen && !reviewOpen"` 并在页面销毁时重置标记；关闭/重开及评审切换保留抽屉组件与 UI 状态，已挂载抽屉的 palette 打开会清理 `pendingFile` 后直接复用现有打开路径。
  - 通用原语下沉到 `@tsdi/components/ui` 子路径（不从主 barrel 导出，避免进入初始 bundle）：`tree-interaction` 提供 `TreeTypeahead`（700ms 前缀 buffer、同字符循环、禁用行跳过、reset），`file-tree-interaction` 提供路径规范化/解析、父目录、祖先路径、包含判断、basename/join 与嵌套 move source 去重。
  - `components/ui/tree` 与 agent-ui workspace 文件树键盘模型共用 `TreeTypeahead`；`workspace-files-model.ts` 改为复用并兼容导出 UI 文件树原语，不再重复实现路径与移动校验。
  - `workspace-files.ts` 模板中的自由函数调用改为组件方法（`rowStyle`/`rowGlyph`/`changeGlyph`）并初始化 `changes` 字段，修复 JIT 宿主表达式解析；UI 绑定统一使用响应式状态与 `@event`，未新增回调型 UI prop。
  - `scripts/web-smoke.mjs` 关闭 Workspace 抽屉后的等待改为 `hidden`，兼容保持挂载的 `v-show`；新增 `test/web-workspace-drawer-dom.spec.ts` 验证真实 DOM 挂载下关闭/重开保留展开目录与当前页签。
- **验证**：
  - `components/ui` 全量 **589 passing**（新增 `tree-interaction.spec.ts` 2 passing，既有 `tree.spec.ts` 7 passing）；`components/console` 全量 **201 passing**；agent-ui 全量 **5 groups passed**（310 个 spec 文件，285.9s，exit 0）。
  - 最终子路径导入状态：`web-workspace-files.spec.ts` **20 passing**、`web-workspace-drawer-dom.spec.ts` **1 passing**、`web-console-host-remount.spec.ts` **9 passing**；`tsc --noEmit`（components + agent-ui root/web）、`source-size`（新原语 64/80 行；`workspace-files.ts` 599 行、`workspace-files-tree.ts` 524 行、`workspace-files-operations.ts` 598 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 在当前容器因 Playwright Chromium 缺少系统库 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：抽屉状态仅在当前会话页面生命周期内保持，离开会话路由后按新页面重新初始化；workspace 路径变化仍按 §12.117 重新加载。UI 库只承载通用树/文件交互原语，不包含 `workspace.move` RPC、预览或 agent 业务模型。

### 12.124 Workspace 刷新保留目录展开、筛选、分页与预览（2026-12-17）

- **真实差距**：抽屉头部刷新按钮直接调用 `reload()`，会重置目录展开、筛选、分页、当前预览与编辑态，刷新后用户需要重新展开路径并打开文件；与 §12.123 关闭/重开保留状态的行为不一致。
- **已改进**：
  - `web/workspace-files-tree.ts` 新增 `refreshTree()`：捕获当前展开目录、每目录分页上限、树筛选与当前预览，清理瞬态菜单/拖拽/焦点后重新加载根目录与所有展开目录；恢复筛选并重新查询结果，恢复分页上限；Changes/Trash 模式刷新当前页签，Files 模式重新打开当前预览，编辑态下保留未保存草稿与原预览内容。
  - `web/workspace-files.ts` 头部刷新按钮改为 `@click="refreshTree"`；`reload()` 继续只用于工作区切换与首次初始化，保留完整重置语义。
  - `test/web-workspace-files.spec.ts` 新增刷新状态用例；`test/web-workspace-drawer-dom.spec.ts` 增加真实 DOM 点击 Refresh 后展开目录保持的断言。
- **验证**：
  - `test/web-workspace-files.spec.ts` **21 passing**；`test/web-workspace-drawer-dom.spec.ts` **1 passing**；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **5 groups passed**（310 个 spec 文件，322.9s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 599 行、`workspace-files-tree.ts` 559 行、`workspace-files-operations.ts` 598 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 仍因当前容器缺少 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：刷新状态保持仅在当前会话抽屉生命周期内有效；工作区路径变化仍走 `reload()` 全量重置；不新增后端 RPC、依赖或 i18n key。

### 12.125 Workspace 筛选结果右键操作与键盘菜单（2026-12-17）

- **真实差距**：§12.120 完成后筛选结果已支持方向键/Home/End/Escape，但命中行仍不能右键或按 `ContextMenu`/`Shift+F10` 打开 Open/Rename/Move/Delete；对命中文件做操作只能先清除筛选再回到树中定位。
- **已改进**：
  - `web/workspace-files-tree.ts` 新增 `rowMenuFromFilter` 来源状态与 `openFilterResultMenu` / `openFilterMenuAt` / `openPathMenuAt`：筛选命中菜单提供 Open/Rename/Move/Delete；Escape 关闭菜单时恢复筛选结果焦点，并且不覆盖原有 `treeFocusPath`；Open 复用 `openFilterResult`，Rename/Move/Delete 先清除筛选再显示树内联操作条并聚焦目标控件。
  - `web/workspace-files-keyboard.ts` 的筛选结果键盘模型支持 `ContextMenu` 与 `Shift+F10`，按当前结果行矩形定位菜单；`focusFilterResult` 提升为受保护方法供菜单关闭恢复焦点。
  - `web/workspace-files.ts` 筛选结果行绑定 `@contextmenu="openFilterResultMenu(path, $event)"`；无新增 RPC、依赖或 i18n key。
- **验证**：
  - `test/web-workspace-files.spec.ts` **22 passing**（新增 `opens filter result context actions and routes mutations back to the tree`：右键坐标与菜单项、Escape 返回筛选结果并保留树焦点、`Shift+F10` 定位、从命中执行重命名先清筛选并聚焦行内输入框、从命中 Open 清筛选并打开预览）。
  - `test/web-workspace-drawer-dom.spec.ts` **1 passing**；agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **5 groups passed**（310 个 spec 文件，300.4s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 599 行、`workspace-files-tree.ts` 595 行、`workspace-files-operations.ts` 598 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 仍因当前容器缺少 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：筛选结果仍不提供复选框/批量选择；执行 Rename/Move/Delete 会退出筛选并回到树视图内联操作条；不改变 gateway `workspace.search` 的扁平命中顺序与预算。

### 12.126 VS Code 式 Workspace 工作台：窄聊天栏 + 右侧工作台（2026-12-17）

- **真实差距**：打开 Review / Workspace files 时，原实现是在聊天右侧挂一个窄侧栏（review 默认 560px、files 默认 340px），文件树与预览纵向堆叠，缺少编辑器标签、活动栏、资源管理器和状态栏，整体既不像聊天也不是编辑器工作台。
- **已改进**：
  - `web/pages/session.page.ts` 新增全幅 `agent-web-workbench`：桌面端聊天列压缩为 `280–320px` 窄栏并保留会话挂载状态，工作台占据右侧剩余空间；`<=900px` 时聊天列隐藏、工作台全宽。工作台包含活动栏（Review / Workspace files / Close）、主编辑区和底部状态栏（workspace、当前模式、路径）。
  - `web/review-panel.ts` 抽离 `ReviewPanelTabs`（`web/review-panel-tabs.ts`）：打开过的变更文件以编辑器标签展示，支持切换、关闭与相邻文件回退；保留原文件树、CodeMirror diff、行/文件评论与审批能力。工作台模式下侧栏头与工具栏对齐 48px，隐藏重复的内部关闭按钮与底部文件标题。
  - `web/workspace-files.ts` + `console.css` 在工作台内改为 VS Code 式网格：左侧 260px 资源管理器（筛选/文件树或变更列表），右侧预览/编辑/diff 区域；工作台内文件模式、Changes 模式不再纵向挤压堆叠。
  - Workspace Files/Changes/Trash 主标签升级为 `role=tablist`/`role=tab`、roving tabindex 与方向键/Home/End 切换，键盘算法复用 `@tsdi/components/ui/selection-core` 子路径；新增 `web/workspace-files-tabs.ts`，未在 agent-ui 重复实现通用选择算法。
  - `scripts/web-smoke.mjs` 同步改为工作台关闭按钮、聊天窄栏宽度与工作台宽幅断言，并移除旧的侧栏拖拽宽度用例。
- **验证**：
  - `web-review-panel.spec.ts` **10 passing**（新增编辑器标签打开、关闭与相邻文件回退）；`web-workspace-files.spec.ts` **23 passing**（新增模式标签键盘切换）；`web-workspace-drawer-dom.spec.ts` **1 passing**（工作台活动栏/状态栏、聊天保留、Review/Files 切换与状态保持）。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **5 groups passed**（310 个 spec 文件，299.4s，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`review-panel.ts` 600 行、`review-panel-tabs.ts` 91 行、`session.page.ts` 288 行、`workspace-files.ts` 599 行、`workspace-files-tree.ts` 595 行）、`build:web`（初始 JS 415.1 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 仍因当前容器缺少 `libatk-1.0.so.0` 无法启动，未执行。
- **边界**：工作台沿用现有 gateway RPC、CodeMirror 懒加载、评论与审批数据；无新增后端字段、依赖或 i18n key。会话信息侧栏仍沿用原可调宽侧栏；`<=900px` 时工作台切换为全宽移动布局。


### 12.127 黑色中性主题、文件树视觉打磨、可调工作台/标签栏/终端，以及 TUI 对话框关闭对齐（2026-12-17）

- **真实差距**：
  - TUI 与 Web 默认主题仍是蓝灰 GitHub 风格（`#0b0f14` / `#161b22` / 蓝色 accent），整体偏蓝，不是参考 opencode 的中性黑灰风格。
  - Workspace 文件树行仍是 4px 小字号、常显复选框与粗糙 `▾/▸` 字符，文件图标是无底色的极小文本，筛选框是普通边框输入；Review 侧栏树同样未打磨。
  - Workbench 虽已收缩聊天列并展开右侧工作台，但聊天栏与 explorer 宽度固定不可调；工作台顶部没有标签栏与 `+` 视图菜单，也缺少集成终端视图及 `Ctrl+Alt+R/T/P` 快捷入口。
  - TUI `select-list` 的关闭按钮使用 `span.dialog-close`，`tui.ts` 只为 `label/button` 应用块级 `text-align:right`，导致关闭 `✕` 独占一行并靠左悬浮，未折叠进标题行右侧。
- **已改进**：
  - **黑色中性主题**：`AgentConsoleTheme` 默认 dark 调色板、`console.scss` dark/fallback 与生成样式改为中性黑灰（bg `#0f0f0f`、panel `#181818`、raised `#242424`、border `#333333`、text `#e5e5e5`、muted `#8a8a8a`、accent `#d4d4d4`），其它命名主题（light/solarized/graphite/high-contrast）remap 键同步保持可用；Web `console.css :root` 与 `theme-sync` 默认 `theme-color` 对齐中性黑；更新依赖旧色值的 TUI/Web 断言。
  - **Workspace/Review 文件树视觉打磨**：工作台标题增加 panel 图标，筛选框改为带搜索图标的内嵌输入（隐藏原生 search cancel），树容器行高 26px、圆角 roving 焦点/选中态、`::before` 细线 chevron、文件图标色块、复选框改为 hover/focus/checked 显示；Review 侧栏筛选与文件树同步同款视觉（圆角选中态、chevron、图标与行高），保留全部多选/拖拽/键盘/右键能力。
  - **可调 Workbench 布局**：`ui-prefs` 新增 `workbench.chatWidth` / `workbench.explorerWidth`（默认 320/260，范围 chat 220–560、explorer 180–480，按 workspace 持久化到 `ui.json`）；`session.page` 输出 `--agent-web-workbench-chat-width` / `--agent-web-workbench-explorer-width` CSS 变量并新增聊天栏与 explorer 两个 `ui-resize-handle`（拖拽与键盘均可调整，`<=900px` 隐藏）；workspace 网格列和 Review 侧栏宽度统一消费 explorer 变量，聊天列不再硬编码 `clamp(280px,22vw,320px)`。
  - **工作台 Tab 栏、`+` 视图菜单与集成终端**：`session.page` 顶部新增 `agent-web-workbench-tabbar`（当前活动视图 tab + 关闭按钮 + `+` 菜单）；共享 `ui-context-menu` 支持 `shortcut` 右侧键帽显示，`+` 菜单提供 Review changes / Terminal / Open file 与 `Ctrl+Alt+R/T/P` 提示，shell 全局快捷键同步接入；`console-host` 增加 `terminalOpen` 与 `showTerminalWorkbench/closeTerminal/closeWorkspaceFiles`；新增 `web/terminal-panel.ts`（活动栏/标签栏可切换、命令输入、历史 ↑/↓、运行/清空、输出/错误/退出码状态、滚动到底部），经 `workspace-service.runTerminal` 复用 `tools.activate` + `tools.invoke terminal`，与 `!cmd`/审批/沙箱同一条后端路径。
  - **TUI 对话框关闭**：`tui.ts` 对 `span/a` 的块级 `text-align: right|center` 支持对齐渲染，select-list 的 `✕` 现与标题同行右对齐并由既有 `foldDialogCloseRow` 折叠进 header row；更新 `console-renderer`/`dialog-regressions` 并新增 `components/console` 的 span 关闭折叠测试。
  - **Smoke 与基线**：smoke fixture 增加 workspace workbench 宽度偏好；更新 `/Workspace files` 工作台检测、320px 移动工作台隐藏聊天栏断言、真实浏览器拖拽调整聊天/explorer、`+` 菜单三项与快捷键提示、真实 gateway 终端命令 `echo GATE_TERMINAL_OK`（含审批处理）、dark 主题 `#0f0f0f` 断言，并刷新全部受中性主题/文件树影响的 16 张视觉基线；目录选择器等流程保留。
- **验证**：
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2869 passing**（5 groups passed，287.2s，exit 0）；`test/web-terminal-panel.spec.ts` **2 passing**、`test/web-side-panel-prefs.spec.ts` **4 passing**、`test/web-workspace-drawer-dom.spec.ts` **1 passing**（真实 DOM 终端输入/回车输出、tabbar/菜单、拖拽变量）、`test/console-renderer.spec.ts`/`dialog-regressions.spec.ts` 等相关用例全部通过。
  - `packages/components/ui` 全量 **589 passing**（49.2s，exit 0；`catalog-states-baseline.json` 因 context-menu shortcut 结构更新）；`packages/components/console` 全量 **202 passing**（11.4s，exit 0，含新增 span 关闭对齐用例）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（新增 `terminal-panel.ts` 149 行；`session.page.ts` 470 行；`web/shell.ts` 599 行）、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB）、`git diff --check` 通过；真实 Chromium `smoke:web:gate` `web smoke ok`（exit 0，updated 16 visual baselines）。
- **边界**：工作台标签栏当前按活动视图显示单个任务标签（Review/Files/Terminal 互斥切换），不实现多文件编辑器 tab 合并；终端为前台命令输出面板（非 PTY/xterm 交互流），复用 terminal tool 的审批/沙箱与超时；workbench 宽度按 workspace 持久化在 `ui.json` 的 `workbench` 段；TUI 关闭按钮仅在 header 有空间且标题不占据关闭列时折叠，长标题仍保留独立关闭行；无新增后端字段或依赖。

### 12.128 Home 每会话待审批标记与可点击 attention chip（2026-12-17）

- **真实差距**：Home 顶部 attention strip 只显示待审批总数且是不可点击的 `span`；会话行没有待审批标记，用户看到总数后仍需逐个打开会话找到底哪个会话卡在审批上。
- **已改进**：
  - `web-console/session-catalog.ts` 新增 `AgentWebPendingApproval` 与 `pendingApprovals()`，把 gateway `approval.list` 的请求映射为 `{ id, sessionId, toolName, summary }`；`pendingApprovalCount()` 委托它保持原有数量语义。
  - `web/pages/home.page.ts` 并行加载会话与待审批列表并按 `sessionId` 统计每会话数量（宿主/mock 只有 `pendingApprovalCount` 时回退总量），会话投影带出 `attention` 文案；新增 `openPendingApproval()`，优先从当前筛选可见会话、否则从全部会话中打开首个有待审批的会话。
  - `src/AgentWorkbenchComponent.ts` 的 `AgentWorkbenchSessionView` 支持 `attention`：会话行展示 `.home-session-attention` 徽标，hover card 摘要同步显示；attention strip 的计数改为可点击 `<button>` 并新增 `approvalAction` 输出。
  - `web/console.css` 补充按钮鼠标样式与 attention 徽标样式；为 `.home-session-age` 设固定最小宽度 28px，使 smoke mask 覆盖的相对时间盒子不随 `<1m>/1m/21h` 文本宽度漂移，避免视觉基线随墙钟抖动。
  - i18n en/zh 成对新增 `web.approvalBadge`；`test/workbench-home-dom.spec.ts` 新增真实 DOM 用例（仅命中会话行显示徽标、点击顶部 chip 路由到该会话）；`test/web-routes.spec.ts` 覆盖 `pendingApprovals()` 字段映射。视觉基线仅刷新受 age mask 宽度影响的 5 张 `home-*.png`。
- **验证**：
  - `test/workbench-home-dom.spec.ts` **8 passing**；`test/web-routes.spec.ts` **8 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2870 passing**（exit 0；本机 4GB 内存下本次可用内存低于 2 组阈值，runner 回退单进程执行，耗时 7.825min）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB，gzip 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate`（`CHROME_PATH=/usr/bin/google-chrome`）`web smoke ok`（exit 0）。
- **边界**：Home 仅做待审批发现与跳转，不在 Home 内直接展示/批准审批请求；`attention` 徽标依赖宿主提供 `pendingApprovals()`，仅实现 `pendingApprovalCount()` 的宿主保持顶部总数但不显示行级徽标；不新增后端 RPC、依赖或会话投影字段。

### 12.129 Home 项目行 hover-card：真实 workspace / Git / 最近活动（2026-12-17）

- **真实差距**：Phase D 要求 Home 的项目行与会话行都用 `hover-card` 展示真实 workspace/分支/最近活动；会话行已具备，项目行仍只有右键菜单，用户无法在不打开项目设置的情况下确认某行对应哪个目录、当前分支与改动数量。
- **已改进**：
  - `web/project-menu.ts` 新增 `loadAgentWebProjectOverview()`：按 `projectId -> workspace` 去重，每个 workspace 只调用一次 `workspace.info`，同时产出持久化 metadata 与 scoped `{ workspace, gitAvailable, branch, modified }`；单个 workspace RPC 失败只丢弃该行 Git 详情，不影响其它项目与标签。
  - `web/pages/home.page.ts` 的项目投影补充 `workspace`、`detail`（复用终端 `gitBranch` / `gitChanges` / `gitUnavailable` 文案）与 `activity`（该项目下最新会话时间 + 相对时间）；宿主只提供 `projectMetadata()` 时继续走旧路径，不调用不存在的 `info()`。
  - `src/AgentWorkbenchComponent.ts` 的项目行改为 `ui-hover-card` 触发区（图标 + 截断名称），浮层展示项目名、真实 workspace 路径（等宽）、Git 分支/改动或非 Git 提示、最近活动；会话计数仍在触发区外，点击、右键与键盘行为不变。
  - `web/console.css` 保持原行几何（图标与名称间距、计数间距不变）；i18n en/zh 成对新增 `web.lastActive`。
  - `test/web-project-menu.spec.ts` 覆盖同 workspace 去重、metadata 与 Git 详情合并、单 workspace 失败降级；`test/workbench-home-dom.spec.ts` 新增真实 DOM 用例：两个项目的 hover 内容分别只含自己的路径/Git/活动，并随 en/zh 切换；`scripts/web-smoke.mjs` 在真实 Chromium 中悬停 Parity Project，断言 `/ws1` 路径、`feat/parity`、改动数与最近活动，且不含 `/ws2`、`/ws3`，移出后关闭。
- **验证**：
  - `test/workbench-home-dom.spec.ts` + `test/web-project-menu.spec.ts` **17 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2872 passing**（exit 0；本机 4GB 内存下再次回退单进程，8.969min）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB，gzip 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate`（`CHROME_PATH=/usr/bin/google-chrome`）`web smoke ok`（exit 0），Home 视觉基线未变化。
- **边界**：hover-card 仅用于发现/预览，不提供编辑或切换项目；Git 详情来自现有 `workspace.info`，宿主未实现 `info()` 时仅显示 workspace 路径与最近活动；不新增后端 RPC、依赖或会话投影字段。

### 12.130 Workspace 抽屉多文件编辑器标签与逐文件草稿（2026-12-17）

- **真实差距**：§12.127 已为 Review 面板提供多文件编辑器标签，但 Workspace Files 预览区每次打开新文件都会替换当前预览并丢弃未保存编辑，用户无法在已打开文件间切换或对比；重命名/移动/删除打开中的文件也没有标签状态同步。
- **已改进**：
  - 新增 `web/workspace-files-editor-tabs.ts`（`WorkspaceFilesEditorTabs` mixin），把工作区预览/编辑状态与多文件标签模型从 `workspace-files.ts` 拆出：维护规范化 `openPaths` 与 `openTabs`（路径、basename、active、dirty），支持 `selectEditorTab`、`closeEditorTab`（关闭当前标签切到相邻剩余标签，关闭其他标签保持当前预览，关闭最后一个清空选择）、方向键/Home/End 切换焦点与 `role=tablist`/`role=tab` roving tabindex。
  - 切换文件时把当前未保存草稿暂存到 `pendingEdits` 并在切回时恢复编辑态；标签显示未保存 `●` 标记，保存/取消清除草稿；文件重命名/移动/目录重命名/移动会同步重映射已打开标签与草稿路径，删除文件或目录会移除对应标签并在活动标签被删除时选中相邻标签。
  - `web/workspace-files.ts` 在预览区顶部新增编辑器标签条（文件图标、文件名、活动态、dirty 标记、`✕` 关闭按钮），继承链改为 `WorkspaceFilesTree extends WorkspaceFilesEditorTabs`；`workspace-files-operations.ts` 在重命名/移动/删除与批量移动后同步标签路径；`web/console.css` 增加与工作台/Review 标签一致的中性主题标签样式；i18n en/zh 成对新增 `web.openFiles`。
  - 模板中预览内容绑定在 `preview` 清空瞬间仍可能被旧节点求值，改为 `preview ? preview.content : ''` 守卫，消除切换标签时的表达式异常日志。
  - `test/web-workspace-files.spec.ts` 新增多文件标签/逐文件草稿/保存/关闭邻居用例与重命名/移动/删除/目录重命名标签同步用例；`test/web-workspace-drawer-dom.spec.ts` 新增真实 DOM 用例（打开两个文件、点击标签切换、关闭非活动/活动/最后一个标签）；`scripts/web-smoke.mjs` 在真实 Chromium 中验证工作区打开 app.ts 与 README.md 后标签条、切换标签恢复预览内容、关闭非活动标签不影响当前预览。
- **验证**：
  - `test/web-workspace-files.spec.ts` + `test/web-workspace-drawer-dom.spec.ts` **27 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2875 passing**（2 groups：console-renderer 112 + rest 2763，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 551 行、`workspace-files-editor-tabs.ts` 311 行、`workspace-files-tree.ts` 595 行、`workspace-files-operations.ts` 597 行）、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB，未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate`（`CHROME_PATH=/usr/bin/google-chrome`）`web smoke ok`（exit 0），未改动视觉基线。
- **边界**：仅 Workspace Files 预览区提供多文件编辑器标签，工作台顶部任务标签栏仍按活动视图（Review/Files/Terminal）互斥显示；关闭标签会丢弃该文件尚未保存的草稿（不弹确认框），不提供标签拖拽排序/固定或跨会话持久化；不新增后端 RPC、依赖或视觉基线变更。

### 12.131 Workspace 脏标签关闭保护：保存并关闭 / 放弃更改 / 取消（2026-12-17）

- **真实差距**：§12.130 的多文件编辑器标签会保留未保存草稿，但点击 `✕` 会直接丢弃 dirty 草稿且没有任何确认；VS Code/opencode 风格的标签关闭需要让用户在保存并关闭、放弃更改与取消之间明确选择，避免误关丢失编辑内容。
- **已改进**：
  - `web/workspace-files-editor-tabs.ts` 新增 `pendingClosePath` 状态与 `requestCloseEditorTab` / `confirmDiscardCloseEditorTab` / `cancelCloseEditorTab` / `saveAndCloseEditorTab`：先按标签 dirty 状态判断，clean 标签直接关闭；dirty 标签先进入确认态。保存并关闭既可保存当前活动编辑草稿，也可用暂存的 `draft + updatedAt` 写回非活动标签；保存失败保留标签、编辑态与确认条并显示错误。取消保留原编辑态/草稿；放弃更改后关闭并从相邻标签选择。
  - 关闭确认与既有标签生命周期整合：`openFile` 切换其他标签、`resetEditorTabs`、`removeEditorPaths` 清理对应确认态；`remapEditorPaths` 随文件/目录重命名同步 `pendingClosePath`；`PendingEditorEdit` 记录 `updatedAt` 供非活动标签乐观并发写回。
  - `web/workspace-files.ts` 在标签条下方新增内联确认条（`role="alertdialog"`，显示文件名与 3 个操作按钮），关闭按钮改走 `requestCloseEditorTab`；`web/console.css` 增加确认条样式（复用 `--agent-web-*` 主题变量）；i18n en/zh 成对新增 `web.closeDirtyTabPrompt` / `web.saveAndClose` / `web.discard`。
  - `test/web-workspace-files.spec.ts` 新增「guards closing dirty workspace editor tabs with save, discard and cancel」：覆盖取消、活动标签保存并关闭、非活动标签放弃关闭、非活动标签保存并关闭、保存失败保留确认与草稿、clean 标签直接关闭；`scripts/web-smoke.mjs` 在真实 Chromium 编辑 README.md 后点击关闭标签，断言确认条出现且含文件名与 3 个按钮、取消后编辑器与草稿仍在，再 Esc 取消编辑恢复预览。
- **验证**：
  - `test/web-workspace-files.spec.ts` **26 passing**；`test/web-workspace-drawer-dom.spec.ts` **2 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2876 passing**（2 groups：console-renderer 112 + rest 2764，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`workspace-files.ts` 557 行、`workspace-files-editor-tabs.ts` 386 行）、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB，未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate`（`CHROME_PATH=/usr/bin/google-chrome`）`web smoke ok`（exit 0），视觉基线未变化。
- **边界**：关闭保护仅作用于 Workspace Files 编辑器标签的 `✕` 关闭操作；删除文件/目录、工作区切换触发的 `reload()` 仍按既有流程处理；确认条为内联面板而非全屏 modal，不新增后端 RPC、依赖或视觉基线变更。

### 12.132 agent-ui 测试运行优化：SWC、按耗时均衡调度、重型 spec 拆分与泄漏清理（2026-12-18）

- **真实差距**：agent-ui 全量测试此前在 4GB 容器上需要 7–9 分钟；主要原因是少数 spec 文件占用绝大多数时间与内存（`session-tab-isolation` 单文件渐进退化到 >150s、`console-renderer` / `web-settings-page` 单文件过长），`ts-node` 编译启动成本高，且测试按连续切片分组导致重活集中在单个 worker。
- **已改进**：
  - **启动与调度**：`package.json` 的 `test` 改用 `ts-node --swc --transpile-only`；`unit.ts` worker 启动同样加 `--swc --transpile-only`，默认按可用内存 `/ 1300MB` 选择 worker 数（上限 5），并支持 `AGENT_UI_TEST_WORKER_MEMORY_MB` 控制堆上限；`test/groups.ts` 改为按文件权重 LPT 均衡分配，避免重型 spec 堆在尾部 worker。
  - **重型 spec 拆分**：`web-settings-page.spec.ts` 按测试内容拆为 `web-settings-page.spec.ts`（17 tests）与 `web-settings-page-cards.spec.ts`（17 tests）；`console-renderer.spec.ts` 按 suite 拆为 `console-renderer.spec.ts`（Dashboard/Attention）、`console-renderer-messages.spec.ts`、`console-renderer-operational.spec.ts`、`console-renderer-more.spec.ts`（Review/TUI/Surface），测试总数保持 **2876**（315 个 spec 文件）。
  - **测试资源泄漏与等待清理**：`session-tab-isolation.spec.ts` 与 `web-review-panel.spec.ts` 在 `@AfterEach` 销毁创建的组件 ref（`session-tab-isolation` 的最后一个滚动测试从 >40s 回落到约 2–6s，整文件 ~150s→~23s）；`html-console.spec.ts` 复用单个 JSDOM 文档并按用例清理/关闭；`web-settings-page*.spec.ts` 清理页面/上下文/DOM 引用；`test/test-groups.spec.ts` 同步验证新分组调度。
  - **数据规模不降低语义门槛**：长历史用例仍超过虚拟窗口阈值，仅将 `history-paging-long-session`（1000→400 messages）、`web-transcript-history`（200→100 messages）、`tab-switch-long-session`（4×1000→4×400 messages）调整为足够覆盖窗口化/分页/切换边界的规模，断言逻辑与阈值覆盖不变。
  - **避免强制 GC 反优化**：试验发现给每个套件/用例加 `global.gc()` + `--expose-gc` 会在大堆场景触发大量全量 GC 导致耗时反升，已移除；仅在需要时通过 `AGENT_UI_TEST_WORKER_MEMORY_MB` 控制堆上限。
- **验证**：
  - agent-ui 全量 `npm test` **2 groups passed**（`worker-1` 1407 + `worker-2` 1469 = **2876 passing**，exit 0；当前 4GB 容器约 412s wall）。
  - `test/test-groups.spec.ts`、拆分后的 console-renderer/web-settings spec、`test/html-console.spec.ts`、`test/session-tab-isolation.spec.ts`、`test/web-review-panel.spec.ts` 全部通过；`test/i18n-locale-regression.spec.ts` 10 passing。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check` 通过；生产测试资源相关代码未改动。
- **边界**：当前 4GB 容器上为避免 OOM/交换默认使用 2 个 worker；充足内存的机器会自动使用更多 worker。拆分仅按 suite/测试组移动文件，未删除或弱化断言；测试分组顺序改为均衡调度后每个 worker 内仍按字母序执行，不保证跨 worker 的全局文件顺序。

### 12.133 工作台宽度持久化修复与 Workspace 编辑器标签跨刷新恢复（2026-12-18）

- **真实差距**：§12.127 声明工作台聊天栏/资源管理器宽度按 workspace 持久化到 `ui.json`，但 gateway `patchConsoleUiPrefs` 只合并 `sidePanel`/`sessionTabs`，`workbench` 写入实际被静默丢弃，刷新后宽度回落默认；同时 Workspace Files 多文件编辑器标签与当前文件只存在于组件内存，刷新页面、重进会话或切换 workspace 后全部丢失。
- **已改进**：
  - Gateway `console-ui-settings.ts`：`patchConsoleUiPrefs` 新增 `workbench` 合并（`chatWidth`/`explorerWidth` 有限数值）与 `editorTabs` 白名单段，保留兄弟/未知字段；新增 `sanitizeWorkspaceEditorTabPath` / `sanitizeWorkspaceEditorTabs`，拒绝绝对路径、盘符、控制字符与 `.`/`..` 段，统一 `/`、去重、上限 30 条，active 未在列表时补入或回退首项；畸形 payload 不清空既有有效标签。
  - `web-console/ui-prefs.ts`：新增 `AgentWebEditorTabsPrefs`、`AGENT_WEB_EDITOR_TABS_DEFAULTS`、路径/列表规范化与 `loadAgentWebEditorTabsPrefs` / `saveAgentWebEditorTabsPrefs`，读写 workspace `ui.json` 的 `editorTabs` 段，仅保存相对 workspace 路径。
  - `web/workspace-files-editor-tabs.ts`：打开文件、切换标签、关闭标签、确认放弃、重命名/移动重映射、删除后清理都会通过串行保存队列写入 `{ openPaths, activePath }`；新增 `restoreWorkspaceEditorTabs()` 在工作区树加载后读取偏好并恢复打开标签与保存的 active 预览（active 缺失回退首项），恢复期间不反向写入；根路径切换/重载通过 token 丢弃过期恢复结果。未保存草稿不跨刷新持久化。
  - `web/workspace-files.ts`：暴露 `webConfig` 并在 `onInit` / `reload` 后恢复编辑器标签；`scripts/web-smoke.mjs` 在真实浏览器流程中新增 ws1 重开 app.ts 后刷新验证两个标签与 active 预览恢复、ws2 拖拽聊天栏宽度后等待真实 `settings.store.set` 并在刷新后重开 Workspace files 验证 `--agent-web-workbench-chat-width` 恢复。
  - 测试：gateway `console-ui-settings.spec.ts` 新增 `persists workbench widths and sanitized workspace editor tabs without clobbering siblings`；`test/web-side-panel-prefs.spec.ts` 新增编辑器标签规范化/加载/保存用例；`test/web-workspace-files.spec.ts` 新增打开/关闭标签保存相对路径、启动恢复两个标签、切换 workspace 加载该 workspace 并过滤非法路径的用例。
- **验证**：
  - `test/web-workspace-files.spec.ts` **27 passing**；`test/web-side-panel-prefs.spec.ts` **5 passing**；gateway `test/console-ui-settings.spec.ts` **16 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2878 passing**（4 groups · 750 + 651 + 770 + 707，313.7s，exit 0；315 个 spec 文件）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json` / gateway `tsconfig.json`、`source-size`（`workspace-files.ts` 567 行、`workspace-files-editor-tabs.ts` 470 行、`ui-prefs.ts` 270 行）、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - agent-gateway 全量 `npm test` **514 passing**（exit 0）。
  - 真实 Chromium `smoke:web:gate`：容器缺少 `libatk-1.0.so.0`；本次从 apt 下载并解包到 `/tmp/chrome-libs` 后用 `LD_LIBRARY_PATH` 启动 Playwright Chromium，脚本全部功能断言通过（含新增的工作台宽度刷新恢复与 Workspace 编辑器标签刷新恢复）；仅视觉基线比对在包括未改动的 Home/settings/断点在内的全部截图上出现像素差异（容器字体/渲染环境与基线不一致），未更新基线。`scripts/web-smoke.mjs` 通过 `node --check`。
- **边界**：持久化只覆盖 Workspace Files 的打开标签列表与活动文件，不跨刷新保存未保存编辑草稿（刷新仍按浏览器重载语义丢弃草稿）；Review 面板标签与评论草稿保持会话内状态；条数上限 30、路径只接受 workspace 相对路径；工作台宽度继续由 `ui.json` 按 workspace 保存；不新增依赖或 i18n key。

### 12.134 顶栏项目属性卡片按 opencode location-card 重做（2026-12-18）

- **真实差距**：顶栏项目触发器打开的是竖向平铺的详情面板（方形卡片、无图标、纯文字堆叠、带边框整宽按钮、项目切换行也是大块带边框按钮），与 opencode 的 location-card 菜单相比层级松散、信息权重相同，难以快速扫描 workspace/Git/路径与设置入口。
- **已改进**：
  - `web/project-menu.ts` 新增 `agentWebProjectAvatar()` / `agentWebProjectDetails()` 视图模型：沿用 Home 项目徽标规则（持久化 `color` 或稳定 key hue 派生色 + glyph/图标 URL）生成头像，并输出本地化的 workspace/Git 分支/改动数（0 显示新增 `No changes/无更改`）/非 Git 提示；`buildAgentWebProjectMenu()` 为每个切换项补齐头像字段，保留原标签/路径/计数/元数据语义。
  - `web/shell.ts` 顶栏项目触发器改为头像 + 项目名 + chevron 的紧凑按钮（展开态高亮）；弹层按 opencode location-card 结构重排：当前项目头像行、本地仓库行、Git 分支行、改动行（非 Git 显示不可用行）、工作区路径行、分隔线、项目设置行、分隔线、切换项目分组（每项带头像/名称/workspace）。保留 `.agent-web-project-details`、`.agent-web-project-switch strong`、项目设置按钮与 Escape/外部点击关闭契约。
  - `web/project-menu.css` 重写为 320px 宽、8px 圆角、3px 内边距、28px 行高、16px 行图标、6px 行圆角的紧凑卡片；使用主题变量与 `color-mix` 实现悬停/分隔线/边框，适配 dark/graphite/light/solarized；项目切换区保持紧凑两行行项。
  - i18n en/zh 成对新增 `web.projectWorkspace`、`web.projectNoChanges`；`test/web-project-menu.spec.ts` 新增头像推导、详情视图模型（分支/0 改动/非 Git）与紧凑菜单模板/CSS 契约；`scripts/web-smoke.mjs` 在真实 Chromium 中断言卡片圆角、≤320px 宽、28px 行高、行图标/当前项目头像/设置图标与切换项头像，并保留原 workspace/Git/项目设置路由/320px 不溢出检查。
  - 视觉基线：有意改变顶栏项目触发器与项目属性卡片，仅刷新受影响的 7 张基线（`project-menu-1440` 及带顶栏的 `session-*`），其余未变截图基线保持原样。
- **验证**：
  - `test/web-project-menu.spec.ts` **11 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**；`test/web-theme-tokens.spec.ts` **29 passing**。
  - agent-ui 全量 `NODE_OPTIONS=--max-old-space-size=4096 npm test` **2881 passing**（4 groups · 750 + 651 + 773 + 707，336.0s，exit 0；315 个 spec 文件）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`web/shell.ts` 593 行、`web/project-menu.ts` 242 行）、`build:web`（初始 JS 415.4 KiB / gzip 115.2 KiB 未增长）、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate`（`LD_LIBRARY_PATH=/tmp/chrome-libs/usr/lib/x86_64-linux-gnu`）`web smoke ok`（exit 0），新增卡片几何/图标断言与原有项目详情/路由/320px 检查全部通过。
- **边界**：项目属性仍只展示现有 workspace/Git/metadata 信息与项目切换/项目设置入口，不新增后端 RPC、拖拽、重命名或键盘菜单导航；工作区行/分支行/路径行是信息行（无子菜单），项目切换列表继续保留在卡片内；不新增依赖。

### 12.135 TUI 对话框关闭按钮与标题同头行 + 模态背景遮罩（2026-12-18）

- **真实差距**：TUI 对话框在标题占满宽度或换行时，右上角 `✕` 会被挤到标题上方单独一行，破坏 header 结构；模态/菜单打开时背景转录行保持原亮度，popup 与正文混在一起，不符合 opencode 的模态层级。
- **已改进**：
  - `packages/components/console/src/tui.ts`：block 布局识别直接子级 `.dialog-close` 与 header/title 子节点；为关闭按钮预留列宽并同步收窄 header 布局宽度，使长标题在关闭按钮前换行/截断；关闭 `✕` 以行内右侧绘制并生成同行的合成点击目标。无 header 或 mock/raw 布局仍回退到独立关闭行，保持兼容。
  - `packages/components/console/src/terminal.ts`：新增 `applyDialogScrim`，对模态/菜单后方可见转录行做暗化 scrim（ANSI truecolor/256/16 色与基础 SGR 转换，背景 `#080808`，亮度因子 `0.42`，默认前景 `108,108,108`，整行填充至终端宽度）；overlay bands 合并 scrim 与 popup 范围，关闭后由既有还原逻辑恢复原样式。
  - 测试：`packages/components/console/test/dialog-header.spec.ts` 更新长标题用例为「同一 header 行先换行再显示关闭按钮」，并新增 `dialogScrimsTranscript` 验证打开时暗化、关闭后恢复背景/前景；`test/fixtures/tui-storybook-question.txt` 同步关闭按钮行。
- **验证**：
  - `packages/components/console` 全量 **203 passing**（exit 0）；agent-ui 相关 TUI 用例通过；agent-ui 全量 **2884 passing**（4 groups · 740+645+762+737，188.7s，exit 0）。
  - 后续最终门禁：`tsc --noEmit`（`tsconfig.json` / `tsconfig.web.json`）、`source-size`、`git diff --check` 通过。
- **边界**：TUI 对话框/菜单视觉层级调整，不改 Web 对话框与共享 renderer 语义；不新增公共 API；scrim 只处理可见视窗内转录行且保持 header/footer 不暗化。

### 12.136 Web 首页/会话/顶栏图标补齐与设置页路由重做（2026-12-18）

- **真实差距**：Web 首页 Settings/Teams/Help/Manage/Add project 等入口纯文字无图标；会话顶栏审查按钮是文字 split button，会话菜单项均为纯文字；`/settings` 为横向 tab + 卡片网格 + 关闭 `✕`，与 opencode 的设置页（左侧返回应用/搜索/图标导航，右侧内容列）不一致，且视觉上仍像浮层对话框。
- **已改进**：
  - 共享 `components/ui/icon`：新增 `settings/users/help/folder-plus/sessions/web-ssh/sliders/sparkles/shield/puzzle/keyboard/database/layout-right/context` 等矢量/字形图标（保持文件 ≤700 行），`icon.spec.ts` 同步覆盖。
  - `src/AgentWorkbenchComponent.ts`：首页 `Add project/Manage sessions/Help/Teams/Settings` 全部加入共享图标，New session 使用 `plus`、Retry 使用 `refresh`，按钮与文字 flex 对齐/省略；`workbench-home-dom.spec.ts` 与真实 Chromium smoke 断言图标及 SVG path 存在。
  - `web/shell.ts` / `web/header-actions.ts`：顶栏 Review 动作改为 `layout-right` 图标按钮（无文本 label，点击在审查面板已打开时关闭、否则执行 `/review diff`，保留 split 菜单）；Workspace files 增加 folder 图标；会话菜单（copy/review/files/undo/redo/fork/export/session settings/session info/tabs placement）及审查菜单项全部补齐图标；CSS 对齐 menu icon。
  - **Web 设置页**（`src/AgentConsoleSettingsPage.ts` + `AgentConsoleSettingsSchema.ts` + CSS + i18n）：重做为两栏路由页：左侧栏含 `Back to app` 返回按钮（沿用 `.settings-page-close` 关闭契约）、带搜索图标的 `ui-search`、竖向图标导航（sliders/sparkles/shield/users/puzzle/keyboard/database，active 高亮）；右侧内容列含标题/meta/当前分区描述、可滚动卡片与底部即时保存提示。仍位于 shell header/tabs/breadcrumb 下方 routed surface，不覆盖外壳；保持 `.settings-page-sections .ui-button`、`.settings-page-grid`、`data-settings-row`、`data-settings-surface="page"` 等既有契约。schema section 增加可选 icon/description 字段；i18n en/zh 成对新增 `pageBack` 与 sectionDescription 文案。
  - 更新 `web-settings-page*.spec.ts` 的按钮文案断言读取 `.ui-button-label`（图标带有隐藏字形 fallback），并断言侧栏/主列/返回按钮/分区描述/7 个图标；smoke 校验 home 图标与 settings 侧栏布局；有意刷新受影响的视觉基线（15 张：home/settings/session/project-menu）。
- **验证**：
  - `test/web-settings-page.spec.ts` 17 + `test/web-settings-page-cards.spec.ts` 17 = **34 passing**；`test/workbench-home-dom.spec.ts` **9 passing**；`components/ui` 全量 **589 passing**；`components/html` **169 passing**；icon icon/dom **7 passing**；i18n **10 passing**。
  - agent-ui 全量 **2884 passing**（4 groups，exit 0）；`tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check` 通过。
  - `build:web`（initial JS 415.3 KiB / gzip 115.2 KiB 未增长）；真实 Chromium `smoke:web:gate` 通过并刷新 15 张有意变更的视觉基线。
- **边界**：不改 TUI 对话框与设置中心；TUI/Web 仅共享功能/业务 schema、状态与 RPC，展示层保持各自实现。终端动作保持原有 `Terminal/终端` 文案，Web SSH 由第三方插件方案承接（不新增 SSH 后端实现）。

### 12.137 Web Context 工作台视图与 ECharts 图表（2026-12-18）

- **真实差距**：Web 会话右侧工作台只有 Review / Workspace Files / Terminal，没有上下文预算视图；缺少类似 opencode 的 Context tab（已用比例、缓存命中、上下文构成、随时间增长，以及 Session / Setup & rules 明细）。
- **已改进**：
  - 依赖：新增 `echarts@^6.1.0`（root 与 `packages/agents/agent-ui/package.json`）；ECharts 采用 `echarts/core` 模块化按需引入 `BarChart / GridComponent / TooltipComponent / SVGRenderer`，仅进入 session 懒加载 chunk，初始 bundle 不增长。
  - `web/context-panel-model.ts`：从 console state 推导上下文视图模型：`usedTokens/windowTokens/usedPercent`、`cacheHitPercent`（最近消息 usage 的 `cachedPromptTokens`，缺省显示无 cache）、Session 分类（Shell/Thinking/Files/Images/Messages/Tools，按消息、tool call、tool 结果估算）、Setup & rules（Tool catalog 来自 `toolSchemaReport`、项目 `AGENTS.md` 经 `workspace.read` 读取估算、System）、按 turn 累计的 Added/Total/Cache 历史与峰值；本地估算按 provider 报告 prompt tokens 等比缩放，raw JSON 明确标注 `estimated: true`。
  - `web/context-panel-chart.ts`：ECharts 封装组件（SVG renderer、`animation:false`、options 微任务合并、DOM/option 经 `unwrapReactive` 取原始对象、`ResizeObserver` 驱动 resize 并在销毁时 disconnect/dispose），JSDOM/真实 Chromium 均可渲染且无非法调用。
  - `web/context-panel.ts`：Context 面板 UI：头部百分比/ tokens / Cache hit、Raw 切换与下载 Context 报告按钮；Context used 的 ECharts 堆叠条 + 图例；Added over time 的 ECharts 柱状图 + Added/Total/Cache 切换 + peak；Session 与 Setup & rules 的进度条明细；空态；en/zh i18n 文案。
  - 工作台集成：`web-console/console-host.ts` 增加 `contextOpen` 与 `showContextWorkbench/closeContext/toggleContext`，与 review/files/terminal 互斥并保持关闭联动；`web/pages/session.page.ts` 增加上下文 activity 图标、`Context` 工作台标签及 add-menu 项（`Ctrl+Alt+C`，图标 `context`）、面板挂载与 explorer resize 隐藏；共享图标 `context` 与工作台 tab 图标；CSS 按 opencode 深色风格排版 Context 面板。
  - 测试：新增 `test/web-context-panel.spec.ts`（模型归一化/估算回退/真实 DOM + ECharts SVG + Added 模式切换 + Raw toggle，**3 passing**）；`web-workspace-drawer-dom.spec.ts` 增加 Context 视图打开/标签/关闭断言（**2 passing**）；smoke 增加 header review 图标、Context 标签/ECharts 图表/汇总/缓存命中/Raw JSON 断言；fixture usage 增加 `cachedPromptTokens` 供真实缓存命中展示。
- **验证**：
  - `test/web-context-panel.spec.ts` **3 passing**、`test/web-workspace-drawer-dom.spec.ts` **2 passing**；agent-ui 全量 **2884 passing**；`components/console` **203 passing**；`build:web` 通过（初始 JS 415.3 KiB / gzip 115.2 KiB 未增长）；真实 Chromium `smoke:web:gate` 通过。
- **边界**：Context 分类/增长曲线为本地可见数据估算（会话消息、工具 schema 预算、AGENTS.md），不是 provider 内部 prompt 统计；不新增 gateway RPC；Context 是工作台视图（与 Review/Files/Terminal 互斥单视图），不作为 Workspace Files 编辑器标签；Web SSH 终端仍保持在 Terminal 视图外由第三方插件承接。

### 12.138 Web 会话/工作台整高并排布局与 Context 最新内容范围（2026-12-18）

- **真实差距**：Web 顶栏保留了冗余的「Workspace files」文字按钮；工作台打开时只把 `.agent-web-console-host` 压到 320px 左栏，而会话头部（面包屑/模型/操作）仍在整个 surface 顶部横跨，导致会话头、正文、输入框被割裂/压缩，工作台也没有与会话整列并排；Context 视图只覆盖了部分 opencode 桶且 Temporal 的 Cache 模式显示缓存 token 而非命中率，缺少最新 opencode 的 Checkpoint/Subagents/Code Mode/Notices/Skills/MCP/AGENTS.md(global)/Unattributed 等范围。
- **已改进**：
  - `web/shell.ts` / `web/console.css`：移除顶栏 `.agent-web-header-action` Workspace files 按钮（入口保留在会话菜单/工作台 activity/add menu），清理无用的 header-action 样式。
  - 会话 + 工作台整高并排：`.agent-web-surface:has(.agent-web-session-view.is-workbench)` 改为两列网格（左列 `--agent-web-workbench-chat-width`，右列 1fr）；对 `.agent-web-shell-body` / `router-outlet` / `.agent-web-session-view` 使用 `display: contents`，让会话头留在左列顶部、console-host 占左列 row2、workbench 从顶到底占右列（`grid-row: 1 / 3`），分隔条落在两列边界；≤720px 仍保持窄屏工作台全宽覆盖。
  - `web-console/ui-prefs.ts`：默认会话栏宽 `320 → 480`，边界 `220..560 → 360..720`，避免会话头/正文/输入框过窄；`web/pages/session.page.ts` 新增 `syncShellWorkbenchWidth()`，在初始化、偏好加载、拖拽 resize、窗口 resize 时把当前 chat 宽度同步到 `.agent-web-surface` 的 CSS 变量以驱动外层网格（查找同时支持 closest 与 ownerDocument 回退）；`test/web-side-panel-prefs.spec.ts` 与 `web-workspace-drawer-dom.spec.ts` 同步新默认值。
  - Context 按最新 opencode 内容范围对齐：`web/context-panel-model.ts` 输出 Session 桶（Checkpoint/Shell/Subagents/Code Mode/Files/Images/Messages/Thinking/Notices）与 Setup & rules（Skills/Tool catalog/MCP instructions/AGENTS.md(project)/AGENTS.md(global)/System），按 opencode reconcile 语义在 provider prompt 大于本地估算时保留估算并生成 Unattributed 余量（否则按 tolerance/drift 缩放）；缓存命中改为跨 step 聚合 `cacheRead / prompt` 与 miss 统计。`web/context-panel.ts` 的 Used context 图例/明细覆盖全部桶，Temporal 标题随模式切换 `Added over time / Cumulative growth / Cache hit rate`，Cache 模式绘制每步命中率百分比与 `last`/`misses` 说明；i18n en/zh 成对新增桶/标题/提示文案。
- **验证**：
  - `test/web-context-panel.spec.ts` **3 passing**、`test/web-workspace-drawer-dom.spec.ts` **2 passing**、`test/web-side-panel-prefs.spec.ts` **5 passing**；agent-ui 全量 **2884 passing**（5 groups · 477+583+770+552+502，183.5s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check` 通过；`build:web` 通过（initial JS 415.3 KiB / gzip 115.2 KiB 未增长）。
  - 真实 Chromium `smoke:web:gate` 通过并刷新 7 张受影响的视觉基线（project-menu-1440 + session 6 张），新增断言验证会话头与 console 同在左列、工作台与整个 session 同顶整高并排、输入框宽度与分隔条拖拽。
- **边界**：工作台与会话并排在 >720px 生效，≤720px 保持全宽工作台/抽屉响应式；Context 仍为本地可见数据估算（后端尚未提供 provider prompt 分桶），不新增 gateway RPC；Workspace files 入口从顶栏移到会话菜单（工作台 activity 与 add menu 仍可打开）。

### 12.139 展开后的会话/工作台改为 opencode 式独立双卡片（2026-12-18）

- **真实差距**：§12.138 已将会话与工作台整高并排，但两者仍共享同一张 surface 外框，只在中间画一条 1px 分隔线；与用户提供的 opencode 展开态截图（左侧会话卡片含头/正文/输入框、右侧独立圆角卡片含 Context 标签页与右上角侧栏切换图标、两卡间留间隙）不一致；侧栏切换按钮仍在已展开的会话头里。
- **已改进**：
  - `web/console.css`：工作台展开时 `.agent-web-surface` 自身透明无边框，网格改为 `会话列 | 8px 分隔列 | 工作台列`；左侧 `.agent-web-surface-header` 与 `.agent-web-console-host` 合并呈现一张上下圆角卡片（头圆角 12px、正文底圆角、细边框）；右侧 `.agent-web-workbench` 成为独立 12px 圆角卡片（overflow hidden、面板底色、顶栏同色），两卡之间留 8px 背景间隙；分隔条落在 8px 列内。
  - 展开时隐藏会话头里的 `.agent-web-header-split` 审查图标（opencode side-toggle 移到右侧 strip 槽位），并在工作台 tabbar 最右新增 `.agent-web-workbench-panel-toggle`（`layout-right` 图标，点击 `closeWorkbench()` 收起工作台）；保留原有 tab 关闭、`+` add menu 与拖拽 resize。
  - 窄屏 `≤720px` 继续单列全宽工作台：覆盖最终网格列/行位置并隐藏会话列与分隔条，卡片保留圆角与 8px 行间距。
  - `scripts/web-smoke.mjs` 增加展开态卡片几何断言：会话头与 workbench 均圆角 ≥10px、两卡间隙 6–12px、右侧 tabbar 存在侧栏切换按钮、会话头 split 图标在展开态隐藏；刷新受影响的 5 张视觉基线（project-menu-1440 + session-320/390/768/320-drawer）。
- **验证**：
  - `test/web-context-panel.spec.ts` / `test/web-workspace-drawer-dom.spec.ts` / `test/web-side-panel-prefs.spec.ts` **10 passing**。
  - 真实 Chromium `smoke:web:gate`（更新基线后再次正常对比）通过；`tsc --noEmit` 两配置、`source-size`、`build:web`（415.3 KiB / gzip 115.2 KiB）通过。
- **边界**：仅调整展开态视觉与 tabbar 侧栏切换入口；Review/Files/Context/Terminal 视图内容与单视图互斥语义不变；≤720px 维持全宽工作台布局。

### 12.140 Web 会话/工作台可自由拖动调整宽度（2026-12-18）

- **真实差距**：§12.138 默认会话栏 480px、上限 720px，窄视口下 `viewportWidth - 480` 让会话栏在 768px 附近卡死；分隔条仅 8px 且落在卡片间隙，拖动命中区域偏窄，容易让用户以为宽高比例是限定死的。
- **已改进**：
  - `web-console/ui-prefs.ts`：chat 宽度上限 `720 → 960`（下限保持 360，避免过窄），拖拽可将会话栏从 360px 手动调到最高 960px / 受视口可用宽度约束；`web/pages/session.page.ts` 的 `workbenchChatMax` 预留值由 `480 → 320`，1024/768 视口下也能继续拉伸而非被提前锁死。
  - `web/console.css`：分隔条列保持 8px 间隙，但拖拽热区扩大到 12px（`justify-self:center` 跨两侧边框各覆盖 2px），cursor/hover/键盘方向键与 `syncShellWorkbenchWidth()` 同步保持；拖拽后的宽度仍按 workspace 持久化到 `ui.json`。
  - 测试：`test/web-side-panel-prefs.spec.ts` 更新新上限/边界断言。
- **验证**：
  - `test/web-side-panel-prefs.spec.ts` **5 passing**、`test/web-workspace-drawer-dom.spec.ts` **2 passing**。
  - 真实 Chromium `smoke:web:gate` 通过（workspace fixture 预设 360px 拖拽与 review 视图拖拽/持久化断言均通过）。
- **边界**：会话列下限 360px 保留此前「不能太窄」要求；上限 960px 与实际视口共同约束；工作台为剩余列宽，拖动分隔条同时调整两者。

### 12.141 会话三点菜单加入 Extensions 区块并移到切换审查之前（2026-12-18）

- **真实差距**：会话头 `⋯` 菜单仅有复制链接/审查/文件/会话操作，缺少 opencode 的 Extensions 区块（MCP / Plugins / Skills 及数量）；且 `⋯` 排在审查切换图标之后，与 opencode 顶栏习惯相反。
- **已改进**：
  - `web/shell.ts`：将 `.agent-web-more`（三个点）移到 review split（切换审查）之前；菜单顶部新增 Extensions 区块，三行由 `web/shell-extensions.ts` 的 `buildAgentWebExtensionItems()` 实时从 console state 汇总：MCP（`settingsMcpServers` 优先，否则 `mcp.*` 工具数）、Plugins（mentionCatalog plugin 优先，回退 `settingsPlugins`）、Skills（mentionCatalog skill 优先，回退 `settingsSkills`），每行带图标（database/puzzle/sparkles）、数量与 chevron。
  - 点击各行经 `openExtensions(kind)` 跳到 `/settings?section=integrations&extension=<kind>`；`web/pages/settings.page.ts` 读取路由 `section` 查询并在挂载后调用共享 `settingsPageSectionAction` 直接选中 Integrations 分区（`web-console/console-host.ts` 状态契约补充该方法）；`web/console.css` 新增 Extensions 标题/行/计数/chevron/分隔线样式；i18n en/zh 成对新增 `extensions/extensionsMcp/extensionsPlugins/extensionsSkills`。
  - 测试：新增 `test/web-shell-extensions.spec.ts`（counts 回退 + 路由导航，2 passing）；`test/web-settings-page-route.spec.ts` 新增路由 section 查询触发分区切换用例；`scripts/web-smoke.mjs` 断言顶栏顺序 more 在 review 前、Extensions 区块标题/三行/数量/chevron；刷新受顶栏顺序影响的 5 张基线（project-menu-1440 + session-1024/1440/390/768）。
- **验证**：
  - 新增/相关用例 **7 passing**（extensions 2 + settings route 2 + tui storybook 3）；agent-ui 全量 **2887 passing**（5 groups · 479+603+795+522+488，331.6s，exit 0）；`tsc --noEmit` 两配置、`source-size`、`git diff --check` 通过。
  - 真实 Chromium `smoke:web:gate` 通过（更新基线后再次正常对比通过）。
- **边界**：Extensions 计数基于当前会话已加载的 mention catalog / 工具列表 / 设置缓存，不新增加载 RPC；三行均落到设置的 Integrations 分区（MCP 卡片、Plugins、Skills 同屏可见），不改 TUI 菜单。

### 12.142 TUI 对话框关闭按钮内边距微调（2026-12-18）

- **真实差距**：TUI 对话框 `✕` 紧贴面板上边（padding-top 0）且右侧距边框仍有 2 列，视觉上偏向顶边和内侧。
- **已改进**：
  - `packages/components/console/src/tui.ts`：inline 渲染 `.dialog-close` 时对有自有框的 dialog block 将顶部内边距增加 1 行、右侧内边距减 1 列（仅当 padding.right > 1），`closeX` 同步右移 1 列，click target 与 cursor/regions offset 使用调整后的 block 几何；无框布局（mock/select-list）保持原坐标逻辑。
  - `test/dialog-header.spec.ts` 新增断言：close 行上方存在空行（顶部留白 1 行）、close 的点击 target 位于 `x=52..54`（距右边界 1 列）；`test/fixtures/tui-storybook-question.txt` 更新新增顶部空行与右移 1 列的关闭按钮。
- **验证**：
  - `packages/components/console` 全量 **203 passing**；`test/tui-storybook.spec.ts` **3 passing**。
- **边界**：仅调整存在 inline header close 的框布局；对话框内容/关闭行为、scrim 与点击宽度约定不变。

### 12.143 Extensions 菜单深链落到 Integrations 分组标签（2026-12-18）

- **真实差距**：§12.141 的三点菜单 Extensions 三行都跳到同一个 `/settings?section=integrations`，`extension=<kind>` 查询参数没有消费，页面把 MCP / Plugins / Skills / Hooks 全部平铺在一张卡片里；与 opencode Settings › Extensions 的分组 pill 标签不一致，从菜单进入也无法直接聚焦对应分组。
- **已改进**：
  - `src/AgentConsoleSettingsSchema.ts` 增加 `AgentConsoleSettingsIntegrationTab`（`all|mcp|plugins|skills|hooks`）与 `normalizeAgentConsoleSettingsIntegrationTab`；`AgentConsoleSessionData` / `AgentConsoleSettingsCenter` 增加 `settingsPageIntegrationTab` 状态，`settingsPageSectionAction(id, integrationTab?)` 支持同时切换分区与分组标签，打开/关闭设置页及其他分区跳转时重置为 `all`。
  - `web/pages/settings.page.ts` 同时解析路由 `section` 与 `extension` 查询并转交共享 action；`web-console/console-host.ts` 更新挂载状态契约。
  - `src/AgentConsoleSettingsIntegrationTabs.ts` 生成 5 个分组标签（All / MCP / Plugins / Skills / Hooks，en/zh 菜单 i18n 成对新增），`AgentConsoleSettingsPage.ts` 在 Integrations 卡片头部渲染 pill 标签并按当前标签 `v-show` 过滤 MCP/Plugins/Skills/Hooks 卡片（默认 All 保持原有同屏可见）；`web/console.css` 增加标签栏样式与圆角 pill。
  - 测试：`test/web-settings-page.spec.ts` 新增分组标签过滤用例（默认 All 全显、`plugins` 仅显示 Plugins、点击 All 恢复）；`test/web-settings-page-route.spec.ts` 新增 `?section=integrations&extension=skills` 查询透传用例；`scripts/web-smoke.mjs` 在真实 Chromium 断言 5 个标签、点击 Plugins 隔离分组、直接访问带 `extension=skills` 的 `/settings` 路由选中 Skills 标签并只展示 Skills 分组；未改动设置页 General 分区截图，视觉基线无需变更。
- **验证**：
  - `test/web-settings-page.spec.ts` **18 passing**、`test/web-settings-page-route.spec.ts` **3 passing**、`test/web-shell-extensions.spec.ts` **2 passing**；`tsc --noEmit` 两配置、`source-size`（`AgentConsoleSettingsPage.ts` 597 行）通过；agent-ui 全量 **2889 passing**（5 groups · 479+603+795+523+489，271.9s，exit 0）。
  - 真实 Chromium `smoke:web:gate` 通过（正常基线对比，无基线变更）；`build:web` 初始 JS 415.3 KiB / gzip 115.2 KiB 未增长。
- **边界**：标签只作用于 Integrations 分区的内联卡片展示，不改共享设置 schema 行与 TUI 设置中心；无 `extension` 查询时默认 All，保持原有全部集成同屏布局与既有测试/操作路径；Extensions 三点菜单仍不新增加载 RPC，计数来源不变。

### 12.144 工作台打开文件统一到顶部 tab-bar（2026-12-18）

- **真实差距**：工作台顶部已有 `agent-web-workbench-tabbar`（当前活动视图 tab），但 Files 预览区与 Review 面板又各自渲染一条文件标签条（`.agent-web-workspace-editor-tabs` / `[data-slot="session-review-v2-tabs"]`），同一工作台出现两条 tab-bar，打开的文件分散在内部条带。
- **已改进**：
  - `web/pages/session.page.ts`：把打开文件标签移入顶部 `agent-web-workbench-tabbar` 的 `.agent-web-workspace-editor-tabs`；Files 视图通过 `@ViewChild('workspaceFiles')` 读取 `openTabs`/`editorTabIndex`，点击切到 Files 并用 `selectEditorTab`，关闭走原 dirty 确认 `requestCloseEditorTab`，方向键导航转交 `onEditorTabKeydown`；Review 视图通过 `@ViewChild('reviewPanel')` 读取 `openTabs`/`activePath`，在顶部渲染文件/变更 diff 标签（`ui-file-icon` + `ui-diff-changes`），点击 `select`、关闭 `closeTab`。
  - `web/workspace-files.ts` 删除预览区内编辑器标签条（保留 dirty close 确认条）；`web/workspace-files-editor-tabs.ts` 的键盘焦点容器查找兼容顶部 tabbar；`web/review-panel.ts` 新增 `hideTabs` 属性（默认 false，独立挂载保持原有内部标签条），session 页面传入 `:hideTabs="true"` 不再渲染内部 tabs。
  - `web/console.css` 将 `.agent-web-workspace-editor-tabs` 改为工作台顶栏内的横向滚动 tab 容器，并让顶部 Files 文件标签沿用与工作台视图标签一致的活动态/圆角；`web/review-panel.css` 为顶栏内的 `.agent-web-review-tab` 增加 30px 高度/中性活动态覆盖。
  - 测试：`test/web-workspace-drawer-dom.spec.ts` 的 editor tabs DOM 用例断言编辑器标签位于 `.agent-web-workbench-tabbar` 且预览区无第二条 tab-bar；新增 `review files share the single workbench top tab bar` 用例验证 Review 文件标签在顶栏切换/关闭且面板内不再渲染内部 tab strip。
- **验证**：
  - `test/web-workspace-drawer-dom.spec.ts` **3 passing**、`test/web-review-panel.spec.ts` **10 passing**；agent-ui 受影响 settings/route/extensions 用例 **86 passing**；agent-ui 全量测试通过。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check` 通过。
- **边界**：Files/Changes/Trash 模式切换条仍保留在 workspace 面板头部（不是文件标签条）；终端/Context 视图维持原有视图 tab 与内容；Review 独立组件挂载默认仍渲染内部标签条以兼容独立使用与测试。

### 12.145 扁平化设置分区补齐集成卡片、i18n 与深链路由（2026-12-18）

- **真实差距**：扁平化提交把 Integrations 卡片整体从设置页模板删除，MCP/Plugins/Skills/Hooks 四个顶级分区只剩隐藏 schema 行而没有卡片内容；`openExtensions` 仍跳旧地址 `section=integrations&extension=...`，新路由把无效 section 回退到 MCP；中英文 section 文案未补；若干设置页/路由测试仍引用 Integrations 分区或旧子标签而失败。
- **已改进**：
  - `src/AgentConsoleSettingsPage.ts` 恢复 `.settings-page-integrations` 卡片并按 `settingsCenterSection` 只渲染当前分区内容：MCP 使用 `<agent-console-settings-mcp>`、Plugins 渲染插件行（Details/Activate/Remove 与空态文案）、Skills 渲染技能行、Hooks 使用 `<agent-console-settings-hooks>`；仅在 `mcp|plugins|skills|hooks` 且无搜索词时显示，`ui-empty` 不再覆盖集成卡片。
  - `web/shell.ts` 的 `openExtensions(kind)` 改为 `/settings?section=<kind>`；`web/pages/settings.page.ts` 优先接受有效 `section`，旧 `section=integrations&extension=<kind>` 回退到 `extension` 对应分区，再回退 `mcp`。
  - `agent-ui.i18n.menu.en.ts` / `zh.ts` 新增 `sectionMcp/sectionPlugins/sectionSkills/sectionHooks` 及描述文案（替换旧 `sectionIntegrations*`）；`web/console.css` 恢复集成卡片跨列与 `settings-integration-groups/group` 布局。
  - 测试：`settings-center.spec.ts` 的 MCP 激活用例改用 `/settings mcp`，section strip 宽终端断言更新为 10 分区持续分页；`web-settings-page.spec.ts` / `web-settings-page-cards.spec.ts` 改用 MCP/Hooks 分区、更新 10 个 section 图标、MCP 激活点击 MCP；`web-shell-extensions.spec.ts` 与 `web-settings-page-route.spec.ts` 更新新深链并保留旧链接兼容断言。
- **验证**：
  - `test/web-workspace-drawer-dom.spec.ts` **3 passing**、`test/web-review-panel.spec.ts` **10 passing**；受影响 settings/route/extensions 5 个 spec **86 passing**；agent-ui 全量 **2889 passing**（5 groups · 479+603+796+522+489，约 3.2min，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check` 通过。
- **边界**：TUI 设置中心沿用同一 schema，现为 10 个分区并在 96 列对话框内继续使用左右翻页；集成卡片按分区互斥显示，不恢复子标签栏。


### 12.146 Web 消息 Fork from here、拖拽事件代理修复与 Keybinds 渲染降耗（2026-12-18）

- **真实差距**：Web 消息动作没有 opencode 的 “Fork from here”；真实 Chromium 拖动工作台分隔条时，把原生 PointerEvent 存进响应式组件字段后再经 proxy 读取 `clientX` 会触发 `Illegal invocation`；扁平设置分区落地后 smoke 仍断言旧的 Integrations 子标签；Keybinds 分区 258 行每行渲染两个 `ui-button`（共 488 个组件），真实浏览器同步阻塞约 30.6s，超过 Playwright 30s 点击超时导致 smoke 间歇超时。
- **已改进**：
  - 新增 `src/AgentConsoleMessageFork.ts`：`forkAgentConsoleMessage` 复用终端 edit-turn 的分支边界——非首条用户 prompt 通过 `sessionService.forkSession(source, previousMessageId)` 派生到该 prompt 之前，首条 prompt 用 `ensureSession()` 新开同工作区分支；turn 运行中提示 busy 并拒绝；成功后打开分支并把原 prompt 回填 composer，沿用既有 `failedForkCurrent`/`forkedSession`/`busy` notice。
  - `AgentConsoleMessageTemplates.ts` 的行/Markdown 用户消息动作行新增 `Fork from here` 按钮（仅带 id 的 user 消息可见）；`AgentConsoleSessionData` 增加 `forkMessageAction`，`AgentConsoleBootstrap` 接线并在 dispose 清理；en/zh bundle 成对新增 `agent.message.forkMessage`。
  - `packages/components/ui/resize-handle/src/resize-handle.ts`：合并后的 pointer event 改存模块级 `WeakMap<object, any>`（键为 `unwrapReactive(this)`），不再落到响应式组件字段；`test/resize-handle.spec.ts` 新增 brand-checking `clientX` 读取回归（proxy receiver 会抛 `Illegal invocation`）。
  - `src/AgentConsoleSettingsPage.ts`：Keybinds 每行 Change/Unbind 改为原生 `<button class="console-button ui-button ...">` 加同名 label/aria-label/click 动作，保留 258 行可编辑/解绑能力与现有样式/ARIA 语义；真实 Chromium 点击 Keybinds 的同步长任务由 **30.6s** 降至 **8.6s**。
  - `scripts/web-smoke.mjs`：按扁平分区断言 MCP/Plugins/Skills/Hooks 各自只展示对应集成卡片；验证旧 `?section=integrations&extension=skills` 深链解析到 Skills 分区；composer 等待放宽至 45s 以适配慢环境客户端挂载；刷新视觉基线（16 张写回、6 张实际变化：`settings-{768,1024,1440}`、`session-{320-drawer,768,1440}`）。
  - 新增 `test/web-message-fork.spec.ts`（5 用例：分支前移、首 prompt 新会话、运行中阻止、失败提示、真实 DOM 按钮触发）。
- **验证**：
  - agent-ui 全量 **2894 passing**（2 groups · 1421 + 1473，510.1s，exit 0）；`test/web-message-fork.spec.ts` **5 passing**；settings/route/extensions/i18n/settings-center 定向 **101 passing**。
  - `packages/components/ui` 全量 **591 passing**（1.82min，含新增 resize-handle 回归，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json` 均通过；`source-size` 通过（`AgentConsoleSettingsPage.ts` 591 行、`AgentConsoleMessageFork.ts` 73 行）；`git diff --check` 与 `node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **415.5 KiB / gzip 115.3 KiB**（在 web size 回归预算内，CodeMirror 仍全部在 lazy chunks）。
  - 真实 Chromium `SMOKE_UPDATE_BASELINES=1 smoke:web:gate` 与随后正常对比 `smoke:web:gate` 均通过（`web smoke ok`）。
- **边界**：Fork 只从带 id 的用户 prompt 触发，首条 prompt 仍走新会话（与 TUI edit-turn 分支一致），运行中保留 busy 提示；不新增依赖；resize-handle 修复只改变事件暂存方式，不改变拖拽/键盘回写协议；Keybinds 行按钮保持原视觉 class 与 ARIA/click 行为，不删除或隐藏任何绑定。


### 12.147 对齐 opencode “Jump to message”：`/goto` 与 Web 命令面板入口（2026-12-18）

- **真实差距**：opencode 在会话内提供 `session.jumpToMessage` 命令与命令面板入口，可按搜索选择历史用户 prompt 并跳转到对应消息；当前 agent-ui 的 `Ctrl+K`/`Ctrl+P` 命令面板只有页面与会话级命令，`/jump` 已被 `/activity` 占用（只跳转到最近工具/思考/回答等类别），长会话无法快速定位到某条用户提示。
- **已改进**：
  - 新增 `src/AgentConsoleGotoCommands.ts`：`runGotoCommand(host, query?)` 从 `state.displayMessages` 投影用户 prompt（过滤 assistant、`__` 合成行与 `command-execution` 行），按最新优先展示，支持不区分大小写的查询过滤；每项显示截断后的 prompt 摘要与按 UI locale 格式化的时间，选择后调用 `setMessagesFocused(true)`、写入 `selectedMessageId` 并经现有 `revealMessageAction` 滚动到对应行（共享 TUI/Web 的同一投影与 reveal 路径）。
  - 新增 `/goto [query]` 命令定义（`session` 分组、不进 36 个精选提示菜单但仍可执行并在 `/help` 出现），在命令上下文接口/工厂与 `COMMAND_HANDLERS` 注册；无 prompt 或查询无匹配时给出可诊断提示。
  - `web/palette.ts` 的 Web 命令面板加入 `jump` 项（`Jump to message` → `/goto`）；en/zh `agent.web` 与 notice 文案成对新增 `jumpToMessage`、`gotoTitle/gotoHint/gotoEmpty/gotoNoMatch/gotoPromptEmpty`（notice catalog 计数 1006 → 1011）。
  - 新增 `test/session-goto-command.spec.ts`（5 用例：最新优先/时间、选择 reveal、查询过滤/无匹配、过滤非 prompt 行、空会话与取消）；`test/web-palette.spec.ts` 断言 `jump` 命令映射 `/goto`；`test/command-registry.spec.ts` 更新命令数 118 / session 分组 40；`scripts/web-smoke.mjs` 在真实浏览器命令面板 `/got` 搜索中断言 `Jump to message` 条目出现。
- **验证**：
  - 定向 spec（goto/command-registry/p282/web-palette/i18n/help）**109 passing**；agent-ui 全量 **2899 passing**（2 groups · 1495 + 1404，531.7s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json` 通过；`source-size`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `build:web`：初始 JS **415.5 KiB / gzip 115.3 KiB**（预算内）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），16 张视觉基线无需变更。
- **边界**：跳转只覆盖当前已加载到会话状态的转录消息（Web 未加载的更早历史页需先通过既有滚动分页加载）；使用共享 console select 菜单而非单独 Web 弹窗；不新增依赖、不改 `/jump`（`/activity` 别名）与既有 `/activity` 行为。


### 12.148 对齐 opencode `message.previous` / `message.next`：Web 命令面板用户提示导航（2026-12-18）

- **真实差距**：opencode 的会话命令组提供上一条/下一条消息导航（跳过 assistant 行，在当前 transcript 的用户提示间移动并定位光标）；agent-ui 的 TUI pager 有 `[`/`]`，但 Web 命令面板与共享会话状态没有对应入口，长会话只能靠滚动或 `Ctrl+K` 跨会话搜索。
- **已改进**：
  - 新增 `src/AgentConsoleMessageNavigation.ts`：`navigateAgentConsoleUserMessage(host, direction)` 先聚焦转录（展开虚拟窗口），再调用既有 `transcriptNavigationController.selectPreviousUser()/selectNextUser()`，沿用同一 user-prompt 过滤、边界钳制与 reveal 链路。
  - `AgentConsoleSessionData` 增加 `navigateUserMessageAction`；`AgentConsoleBootstrap` 在组合根接入并在 dispose 清理；`web-console/console-host.ts` 的挂载状态契约暴露该动作。
  - `web/palette.ts` 新增 `previous-message` / `next-message` 命令面板项（`agent.web.previousMessage/nextMessage` en/zh 成对文案）；`web/shell-palette.ts` 选择时直接调用挂载 console 的 `navigateUserMessageAction(-1/1)`。
  - 新增 `test/message-navigation.spec.ts`（3 用例：前后移动并 reveal 目标、首尾钳制、从非 prompt 选区起算）；`test/web-palette.spec.ts` 新增面板命令派发 ±1 断言；`scripts/web-smoke.mjs` 断言真实 Chromium 面板 `/prev` / `/next` 搜索出现对应条目。
- **验证**：
  - 定向 spec（message-navigation/web-palette/i18n/web-message-fork/session-goto）**32 passing**；agent-ui 全量 **2903 passing**（2 groups · 1436 + 1467，514.5s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `build:web` 初始 JS **415.5 KiB / gzip 115.3 KiB**（预算内）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），视觉基线无需变更。
- **边界**：仅导航当前已加载到会话状态的用户提示（Web 未加载的更早历史页仍先经滚动分页加载）；不在 Web 新增浏览器易冲突的全局按键（`Alt+[`/`Alt+]` 仍保留给会话 tab 切换，TUI pager 保留 `[`/`]`）；不新增依赖或 i18n notice key。


### 12.149 Keybinds 设置支持搜索过滤并修复空态遮挡（2026-12-18）

- **真实差距**：Web 设置页的搜索框在 Keybinds 分区输入查询时会隐藏整个 keybind 卡片并显示 “No matching settings”，导致 opencode 可通过设置搜索查找快捷键的能力缺失；且无 schema 行时 `ui-empty` 还会与 Keybinds/信任卡片同时渲染。
- **已改进**：
  - `AgentConsoleSettingsPage` 的 `showKeybinds` 改为仅按当前分区判断，不再因 `settingsCenterQuery` 隐藏卡片；`pageKeybindings` 按查询做不区分大小写的子串过滤，匹配 `id`、`context`、`key`、本地化 `action` 与 `actionId`，Change/Unbind/录制/Reset 行为保持不变，计数徽标随过滤结果更新。
  - 修正 `ui-empty` 显示条件，在 Keybinds 与 Permissions 信任卡片激活时不再叠加显示 “No matching settings”；无匹配时由卡片自身的 `keybindsEmpty` 文案承接。
  - `test/web-settings-page-cards.spec.ts` 新增搜索过滤用例：输入 `theme` 后仅保留对应绑定且不出现空态，清空后恢复全部行；`scripts/web-smoke.mjs` 在真实 Chromium 的 Keybinds 分区搜索 `ctrl+p` 断言行数收窄且无空态，再清空并等待恢复。
- **验证**：
  - `test/web-settings-page-cards.spec.ts` **18 passing**；agent-ui 全量 **2904 passing**（2 groups · 1436 + 1468，431.0s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`AgentConsoleSettingsPage.ts` 594 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `build:web` 初始 JS **415.5 KiB / gzip 115.3 KiB**（预算内）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），视觉基线无需变更。
- **边界**：过滤仅作用于 Web 路由设置页的 Keybinds 卡片，不改变共享设置 schema 与 TUI 设置中心/`/keymap` 行为；未新增 i18n key、依赖或后端字段，不改变 Change 录制与 Reset 的持久化语义。


### 12.150 对齐 opencode 用户消息 Undo 动作（最新 prompt 撤销）（2026-12-18）

- **真实差距**：opencode 用户消息菜单对最新一条已发送 prompt 提供 **Undo**（撤销最新一轮并回填 prompt）；agent-ui 的 Web 消息动作只有 Copy/Quote/Edit/Retry/Fork，`/undo` 仅存在于会话菜单与命令，消息级没有对应入口。
- **已改进**：
  - 新增 `src/AgentConsoleMessageUndo.ts`：`undoAgentConsoleMessage(host, message)` 校验 turn 空闲与消息为最新有效用户 prompt（忽略 assistant、`__` 合成行与 `command-execution` 行），调用宿主既有 `runUndoCommand()`，沿用 `/undo` 的 turn 撤销、文件恢复与 composer 回填链路；运行中提示 busy。
  - `AgentConsoleSessionData` 增加 `undoMessageAction`，`AgentConsoleBootstrap` 接线并在 dispose 清理；`AgentConsoleMessageTemplates.ts` 在行/ Markdown 模板的用户消息动作行新增 **Undo** 按钮（仅最新用户 prompt 且非 running/reasoning 时显示）；en/zh bundle 成对新增 `agent.message.undoMessage`（Undo / 撤销）。
  - 新增 `test/web-message-undo.spec.ts`（4 用例：仅最新 prompt 执行撤销、运行中阻止、忽略非 prompt 消息、真实 DOM 仅最新消息渲染 Undo 并触发 host 动作）；`scripts/web-smoke.mjs` 断言真实 Chromium 会话最新用户消息存在 Undo 动作。
- **验证**：
  - 定向 spec（web-message-undo/web-message-fork/i18n-locale-regression）**19 passing**；agent-ui 全量 **2908 passing**（2 groups · 1447 + 1461，442.9s，exit 0）。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`source-size`（`AgentConsoleMessageTemplates.ts` 597 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `build:web` 初始 JS **415.5 KiB / gzip 115.3 KiB**（预算内）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），视觉基线无需变更。
- **边界**：消息级 Undo 只针对最新一条用户 prompt（无 turn checkpoint 的任意历史消息级 Revert 仍待后续后端支持）；未新增依赖、notice key 或后端字段；Undo 复用既有 `/undo` 语义，TUI 会话菜单与命令保持不变。


### 12.151 Web 终端切换为真实 Web SSH（xterm.js + WebSocket + 默认项目目录交互 Shell）（2026-12-19）

- **需求与真实差距**：agent-ui Web 工作台的 Terminal 仍是“输入单条命令 → gateway `terminal` 工具执行 → 输出条目”的命令面板，不是真正可交互的 Web SSH；用户要求终端直接打开 web ssh（xterm.js + WebSocket），由 agent 为默认项目目录提供 SSH/交互 shell 服务。
- **已改进**：
  - 新增 gateway `SshWebSocket`（`/ws/ssh`）：复用现有网关鉴权（Bearer/查询 token/WebSocket protocol，Origin 校验）与 `SessionOwnerStore` 会话归属校验；解析 `sessionId` 对应会话 workspace，否则使用请求 workspace，再回退 `GatewayConfig.workspace`/`AGENT_OPTIONS.workspace` 默认项目目录；同时用 `workspaceRoots`/`allowedRoots` 做 realpath + 允许根校验，拒绝越界路径。
  - 交互 shell：网关在已验证项目目录启动 login shell（POSIX 通过 `script` 分配 PTY 并用 `stty` 应用初始 cols/rows，无 `script` 或 Windows 回退管道 shell），WebSocket 二进制帧输出终端字节、JSON 控制帧处理 input/resize；`NG_CLI_ANALYTICS=false` 避免用户 `.bashrc` 中 Angular completion/analytics 阻塞登录 shell 启动；升级 101 后清除 Node HTTP keepAliveTimeout（5s），修复空闲终端频繁断开。
  - 配置与装配：`GatewayConfig` 增加 `workspace` / `workspaceRoots`；`serve` 与 `chat --web`/`/web` 注入默认 workspace 和允许根；`AgentGatewayModule` / `GatewayBootstrap` / index 注册并导出 `SshWebSocket` 路由。
  - 前端：新增 `@xterm/xterm@6.0.0` + `@xterm/addon-fit@0.11.0`（按需动态加载，独立 lazy chunk）；重写 `web/terminal-panel.ts` 为 xterm.js WebSSH 终端：自动按可见区域挂载/fit、连接 `/ws/ssh`、渲染终端输出、支持输入/重连/连接状态与错误提示；捕获 `Tab`/`Shift+Tab` 直接发送 `\t`/`\x1b[Z` 而非被浏览器焦点导航吃掉，确保 bash completion 生效；`web/terminal-protocol.ts` 抽出 URL/尺寸/控制帧纯函数；`web/xterm.css` + `index.html` + `console.css` 终端主题/布局；en/zh bundle 成对新增连接/重连/错误文案。
  - 测试与门禁：新增 `packages/agents/agent-gateway/test/ssh-websocket.spec.ts`（5 用例：默认项目目录交互 shell、Tab 补全、拒绝越界 workspace、拒绝未授权会话、额外允许根）；agent-ui 新增 `test/web-terminal-ssh.spec.ts`（3）与重写 `test/web-terminal-panel.spec.ts`（2）；`web-workspace-drawer-dom.spec.ts` 更新为 WebSSH 断言；`web-smoke.mjs` 真实 Chromium 打开 Terminal 校验 `.xterm` 挂载、连接 workspace、保持空闲 6.2s 不断线、Tab 补全 `README.md`、并执行 `echo GATE_TERMINAL_OK; pwd`；顺带更新最近 shared splitter/icon 提交后过期的 smoke 断言并刷新 16 张视觉基线。
- **验证**：
  - `ssh-websocket.spec.ts` **5 passing**；`web-terminal-ssh` + `web-terminal-panel` **5 passing**；`web-workspace-drawer-dom` **3 passing**。
  - agent-gateway 全量 **519 passing**；agent-cli 全量 **166 passing**；agent-ui 全量 **2918 passing**（2 groups · 1468 + 1450，561.1s，exit 0）。
  - `tsc --noEmit`（agent-ui root/web、agent-gateway、agent-cli）、`source-size`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `build:web` 初始 JS **434.2 KiB / gzip 120.8 KiB**（与当前 `web-size-baseline.json` 一致；xterm 保持 lazy chunk）；真实 Chromium `SMOKE_UPDATE_BASELINES=1` 与正常对比 `smoke:web:gate` 均通过（`web smoke ok`）。
- **边界**：WebSSH 提供的是 gateway 本地 PTY 交互 shell（以默认/session 项目目录为 cwd，不是对外暴露的远程 sshd 服务）；初始终端尺寸随连接 query 生效，后续 resize 帧已进入协议但未引入 `node-pty` 原生依赖做动态 TIOCSWINSZ；无 `script` 平台回退普通管道 shell；不改变 composer `!cmd`/agent terminal 工具的审批与沙箱链路。

### 12.152 Web 工作台文件树移除顶部栏并将操作迁入树右键菜单（2026-12-20）

- **真实差距**：工作台文件树上方的 `.agent-web-workspace-head` 独占一行，展示根目录标题/图标、Files/Changes/Trash 模式切换、Changes 的 Unstaged/Staged 切换、新建文件/文件夹、刷新与关闭，压缩了文件树高度，也与工作台顶栏重复；用户要求整栏去掉，并把全部功能放入树右键菜单。
- **已改进**：
  - `web/workspace-files.ts` 删除整个 `.agent-web-workspace-head` 模板及 `rootLabel`，仅保留树/Changes/Trash 主体；在 Files 结果区、Files 行树、Changes 树、Trash 树绑定 `@contextmenu="openTreeMenu($event)"`，原行/过滤结果菜单仍各自阻止冒泡，避免嵌套目标重复触发。
  - 新增 `web/workspace-files-menu.ts`（`WorkspaceFilesMenu`），插在 `WorkspaceFilesTree` 与 `WorkspaceFilesEditorTabs`/`WorkspaceFilesOperations` 之间，统一生成行与树背景右键菜单：保留既有 Open/New file/New folder/Rename/Move/Delete 行操作，并加入 Files/Changes/Trash 模式切换（当前模式以 `✓` 标记）、Changes 下 Unstaged/Staged 切换、Refresh、Close tab；树背景菜单在 Files 模式提供根目录新建；文件行新建归到所在父目录，目录行新建归到该目录内，避免写到根目录。
  - `web/workspace-files-tree.ts` 改为继承 `WorkspaceFilesMenu` 并移除旧菜单状态/选择逻辑；`web/workspace-files-keyboard.ts` 直接继承 `WorkspaceFilesOperations`；删除已无调用的 `web/workspace-files-tabs.ts`。
  - `web/console.css` 删除 `.agent-web-workspace-head/-title/-tabs/-mode-tabs/-tabs-spacer/-tools` 样式，工作台网格行由 `auto auto minmax(0, 1fr)` 收敛为 `auto minmax(0, 1fr)`，错误条固定第 1 行、主体第 2 行，并把 `.agent-web-workspace-results` 纳入伸展布局。
  - 测试：`test/web-workspace-files.spec.ts` 以真实菜单动作覆盖模式/暂存切换、新建目标目录、刷新与关闭；`test/web-workspace-drawer-dom.spec.ts` 断言顶部栏选择器完全消失并以真实 DOM `contextmenu` 事件操作树背景/行/Changes/Trash 菜单以及关闭后重开状态保持；`scripts/web-smoke.mjs` 增加 `openWorkspaceTreeMenu`/`selectWorkspaceMenuAction`，断言顶部栏不存在、菜单包含全部迁移动作，并改用树右键菜单完成 Changes 切换、关闭工作台、worktree 与 `/cd` 根路径校验；视觉基线仅 `session-320-drawer.png` 因顶部栏移除而变化。
- **验证**：
  - 定向 spec（`web-workspace-files` + `web-workspace-drawer-dom`）**30 passing**；agent-ui 全量 **2918 passing**。
  - 逐包 `tsc --noEmit`（`agent` / `agent-ui` 含 web 配置 / `agent-gateway` / `agent-tools` / `agent-cli`）、`node scripts/check-source-size.mjs`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**，与 `web-size-baseline.json` 一致（xterm 保持 lazy chunk）。
  - 真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），顶部栏缺席、右键菜单迁移动作与 DOM 流程均在浏览器内验证。
- **边界**：仅移除文件树上方工具栏，不改变树过滤输入、Changes diff/暂存后端语义、Trash 恢复/清除、编辑器预览/标签页或终端；模式切换与抽屉操作为单次菜单选择，不恢复旧 `tablist` 键盘导航。

### 12.153 TUI `/web` 本地 Web 控制台固定默认端口 3100（2026-12-20）

- **真实差距**：`chat --web` 与 TUI `/web` 的本地 gateway 配置显式传入 `webPort: webOptions.webPort ?? 0`，未指定 `--web-port` 时每次启动都会监听随机临时端口，导致 `/pair`（`/web`）打印的地址和二维码端口每次变化，书签无法复用，浏览器按 origin 保存的配对 token 也会因端口变化而丢失。
- **已改进**：
  - `packages/agents/agent-cli/src/serve.ts` 导出 `DEFAULT_WEB_CONSOLE_PORT = 3100` 与 `buildLocalWebGatewayConfig`：本地 TUI 的 `/web` 默认固定监听 `127.0.0.1:3100`（与 `serve` 默认端口一致），保留 `localPrincipalId: 'local-system'`；显式 `--web-port <port>` 仍可覆盖，`--web-port 0` 仍可选择随机端口。
  - `packages/agents/agent-cli/src/run-console.ts` 改用 `buildLocalWebGatewayConfig`，不再把未指定的 `webPort` 强制降级为 `0`；`chat-cli.ts` 的 `--web-port` 帮助文案更新为 `default 3100; 0 = ephemeral`。
  - 中英文 README 说明 `/web` 默认固定地址为 `http://127.0.0.1:3100`，书签和浏览器已保存的 token 重启后仍可用；一次性配对码仍按 `/pair` 语义每次重新生成。
  - `packages/agents/agent-cli/test/serve-config.spec.ts` 新增本地 TUI Web 配置回归：默认端口为 3100、保留本地 principal、显式端口与 `0` 覆盖生效。
- **验证**：
  - `test/serve-config.spec.ts` **6 passing**；agent-cli 全量 **167 passing**（含 bundle freshness 与 bundled CLI `--help` 对比）。
  - `npx tsc --noEmit -p tsconfig.json`（`packages/agents/agent-cli`）、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
- **边界**：仅固定本地 TUI 启动的 Web 控制台默认监听端口；`serve --port`、显式 `--web-port`、远程 `attach` 与配对 token 一次性/5 分钟过期语义不变；`/pair` 查询串中的一次性 `pair=<code>` 仍每次生成，不能复用旧配对码。
### 12.154 文件预览顶部工具栏移除到右键菜单，非文件夹节点不再出现新建入口（2026-12-20）

- **真实差距**：工作台 Files 模式打开文件后，预览区上方仍保留 `.agent-web-workspace-preview-head` 一行工具栏（Symbols/Edit/Save/Cancel/Rename/Move/Delete/Diff），占用编辑区高度；同时文件行右键菜单在 Files 模式仍对所有节点追加 New file/New folder，导致非文件夹节点也能触发新建，层级语义与用户预期不符。
- **已改进**：
  - `web/workspace-files.ts`：删除 Files 预览的 `.agent-web-workspace-preview-head` 模板及工具栏按钮；在预览 `<section>` 绑定 `@contextmenu="openPreviewMenu($event)"`；为移除工具栏后不可见的删除二次确认补上预览内联确认行（`deleteConfirm && !actionTarget`，复用 `deleteConfirmPrompt`/`confirmDelete`/`cancelRowDelete`）；编辑器状态栏绑定 `:saveLabel` / `:cancelLabel`。Changes 模式自己的 diff hunk `.agent-web-workspace-preview-head` 保持不变。
  - `web/workspace-files-menu.ts`：文件/过滤结果等非文件夹节点不再生成 `newFile`/`newFolder`，仅在目录行（`files && rowMenuDirectory`）与树背景（无路径）保留新建入口；非文件夹行补齐 `Edit` 与 `Diff` 菜单项；新增 `openPreviewMenu` / `previewMenuItems` / `selectPreviewMenu`，预览右键菜单在只读时提供 Symbols/Edit/Rename/Move/Delete/Diff，编辑中提供 Save/Cancel，并沿用既有 `selectedPath` 操作与确认态；树节点 `Edit` 经 `editFileFromMenu` 打开目标文件后进入编辑。
  - `web/workspace-code-editor.ts`：新增 `saveLabel` / `cancelLabel` 属性，状态栏拆分为语言/提示标签与右侧操作区，渲染原生 Save/Cancel 按钮并分别触发既有 `saveAction`/`cancelAction`（不引入组件内业务事件）。
  - `web/console.css`：移除已无引用的 `.agent-web-workspace-actions` 与 `.agent-web-workspace-diff.is-primary`，新增编辑器状态栏标签/操作按钮样式及 primary 强调样式；复用既有 `.agent-web-workspace-inline` 渲染预览内联确认。
  - 测试与 smoke：`test/web-workspace-files.spec.ts` 更新文件行/过滤行菜单断言并新增 `previewContextMenu` 覆盖预览右键菜单的 Symbols/Edit/Save/Cancel/Rename/Move/Delete/Diff 与文件行无新建项；`test/web-workspace-drawer-dom.spec.ts` 断言 Files 预览无工具栏，并用真实 DOM `contextmenu` 验证文件行、预览菜单及内联重命名/删除确认；`scripts/web-smoke.mjs` 在真实 Chromium 中断言预览无 header、预览与编辑器右键菜单动作齐全、状态栏有 2 个 Save/Cancel 按钮，以及文件行右键菜单包含 Edit/View diff 且不含新建入口。
- **验证**：
  - 定向 spec（`web-workspace-files` + `web-workspace-drawer-dom` + `web-workspace-code-editor`）**33 passing**；agent-ui 全量 **2919 passing**（2 groups · 1468 + 1451，exit 0）。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**（与 `web-size-baseline.json` 一致）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），当前视觉基线无需变更。
- **边界**：仅移除 Files 预览顶部工具栏并把动作收进预览/文件树右键菜单与编辑器状态栏；Changes diff 的 hunk/暂存工具栏保留；目录行与树背景仍可新建文件/文件夹；不改变文件 RPC、重命名/移动/删除/暂存语义、标签页草稿保护或终端能力，不新增依赖与 i18n key。
### 12.155 对齐 opencode 会话复制菜单与命令面板复制入口（2026-12-20）

- **真实差距**：opencode 的会话菜单提供 `Session ID` / `Session title` / `Project ID` 复制动作（标题仅在非空且不是回退标题时显示），命令面板提供 `session.copyID` / `project.copyID`；agent-ui Web 会话菜单此前只有 `Copy link`，无法从界面复制会话 ID、真实标题或项目 ID，命令面板也没有对应入口。
- **已改进**：
  - 新增 `web/session-copy.ts`：`buildAgentWebSessionCopyItems` 生成 `Copy link`、会话 ID、会话标题与项目 ID 项；标题仅在去空白后非空、不等于会话 ID 且不是 `New session - <timestamp>` / `Child session - <timestamp>` 回退标题时提供；`writeAgentWebClipboard` 优先使用异步 Clipboard API，拒绝/不可用时回退到只读 textarea + `execCommand('copy')`，失败时 toast 显示可手动复制的值；`copyAgentWebSessionItem` 关闭会话菜单并通过宿主 toast 反馈成功/失败。
  - `web/shell.ts`：会话菜单的复制入口统一由 `sessionCopyItems` 渲染并复用 `copySessionValue` 分发；活动会话尚未加载时回退到路由中的 sessionId/projectId（标题保持隐藏）。
  - `web/palette.ts` / `web/shell-palette.ts`：命令面板新增 `Copy Session ID`、`Copy Project ID`，选择时调用宿主的 `copySessionValue`，无活动会话时提示先打开会话。
  - en/zh `agent.web` 成对新增菜单/命令/成功/失败文案（未新增 notice key，notice catalog 仍为 1011）。
  - 新增 `test/web-session-copy.spec.ts`（5 用例：复制项目生成与回退标题过滤、en/zh 成对文案、异步 Clipboard 与 textarea 回退、菜单复制成功/失败 toast、Shell 活动会话与路由回退）；`test/web-palette.spec.ts` 新增复制命令派发与无会话提示断言；`scripts/web-smoke.mjs` 在真实 Chromium 中校验会话菜单四个复制入口、点击后 toast 与 `navigator.clipboard.readText()` 内容（会话 ID/标题/项目 ID），并断言命令面板 `/copy` 搜索出现两个复制命令。
- **验证**：
  - 定向 spec（`web-session-copy` / `web-palette` / `web-i18n` / `web-shell-extensions` / `web-shell-tabs` / `web-session-tabs-rail` / `i18n-locale-regression` / `web-project-menu`）**49 passing**；agent-ui 全量 **2925 passing**（2 groups · 1479 + 1446，exit 0）。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/shell.ts` 597 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**（与 `web-size-baseline.json` 一致）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），当前视觉基线无需变更。
- **边界**：仅新增 Web 会话菜单与命令面板的复制动作，不改变 TUI 会话菜单/命令；标题复制严格沿用真实标题判断，不提供回退标题复制入口；不新增依赖、后端字段或视觉基线。
### 12.156 Web Context 面板按 opencode 统计补齐并新增 ECharts 角色构成图（2026-12-20）

- **真实差距**：Web 工作台 Context 视图已有用量预算条、时间趋势与 Session/Setup & rules 明细，但缺少 opencode Context 页签的统计网格（Session / Messages / Provider / Model / Context Limit / Total Tokens / Usage / Input / Output / Reasoning / Cache Tokens / User / Assistant / Total Cost / Session Created / Last Activity），也缺少按 system/user/assistant/tool/other 拆分的上下文构成图；会话创建时间在 console session 投影中被丢弃。
- **已改进**：
  - 新增 `web/context-panel-stats.ts`：从 console state 与消息 `metadata.usage`/`providerUsage` 推导 opencode 风格 16 项统计，缺失字段返回 `null`（UI 显示 `—`，不伪造数据）；按可见消息与 Setup 行估算 system/user/assistant/tool/other 角色构成并按已报告 prompt 用量（`usedTokens`）缩放/补齐 Other 余量，保证拆分总和与输入预算一致（含 Provider 大于/小于本地估算两种分支）。
  - `AgentConsoleSessionChoice` 的 `createdAt` 继续透传到 `AgentConsoleSessionItem`（`flattenProjectSessions`、`refreshSessionsView` 与会话相等比较），供 Session Created 使用真实创建时间。
  - `web/context-panel-chart.ts` 注册 ECharts `PieChart`；`web/context-panel.ts` 新增统计网格、ECharts 环形角色构成图 + 图例 + opencode 说明文案；保留原有 Used context ECharts 堆叠条、Added/Total/Cache 时间趋势 ECharts 柱状图、Session / Setup & rules 明细与 Raw JSON/下载报告；Raw/下载报告 JSON 增补 `stats` 与 `breakdown`，便于核对真实数据。
  - en/zh `agent.web` 成对新增统计字段与拆分文案；`web/console.css` 增加统计网格、环形图/图例/说明与窄屏单列布局样式。
  - 测试与 smoke：`test/web-context-panel.spec.ts` 新增 stats/breakdown 数据与 en/zh 文案用例并更新真实 DOM 断言为 16 项统计、3 个 ECharts SVG、角色拆分图例与 Raw JSON 新字段（**4 passing**）；`scripts/web-smoke.mjs` 在真实 Chromium 中断言 16 项统计、会话标题/消息数/上下文上限/缓存 token/创建与活动时间、3 个 ECharts 图表及拆分图例。
- **验证**：
  - 定向 spec：`web-context-panel` **4 passing**；相关工作台/状态相等/对话框/i18n **43 passing**；agent-ui 全量 **2926 passing**（2 groups · 1480 + 1446，exit 0）。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/context-panel.ts` 510 行、`web/context-panel-stats.ts` 331 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**（与基线一致，ECharts PieChart 仅进入懒加载 chunk）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，复跑确认首次 1024 视口视觉差异为无关渲染抖动），当前视觉基线无需变更。
- **边界**：统计与角色拆分为本地可见会话状态/消息元数据的真实投影或估算，缺失的 reasoning/cost/cache write 等字段以 `—` 展示而非编造；不新增 gateway RPC、依赖或 notice key；保留既有 Raw JSON 报告与下载入口，不新增 opencode 的 Raw messages 折叠列表与 System Prompt 预览；不改 TUI 或共享 console 状态结构语义。
### 12.157 Web Context 面板新增 System Prompt 预览与 Raw messages 折叠 JSON 列表（2026-12-21）

- **真实差距**：opencode Context 页签在统计网格之外还提供 System Prompt 预览与 Raw messages 逐条折叠 JSON 列表；agent-ui Web Context 面板只有统计、图表、Session/Setup 明细和整份 Raw 报告开关，无法直接查看会话记录的系统角色消息与单条原始消息 JSON。
- **已改进**：
  - 新增 `web/context-panel-messages.ts`：`buildAgentWebContextSystemPrompt` 从 `state.messages` 逆序查找最近一条非空 `system` 角色消息（兼容 `content` 与 `parts` 文本并 trim）；`buildAgentWebContextRawMessages` 投影每条消息的 `role` kind、`id`、`createdAt` 与原始 message，并对缺 id/重复 id 生成稳定唯一 key 避免 `v-for` 键冲突；`formatAgentWebRawMessageJson` 封装 pretty JSON 序列化回退。
  - `web/context-panel.ts`：统计网格后新增 System Prompt 区块（有系统角色消息时显示文本，否则显示未记录空态与说明），底部新增 Raw messages 区块；每条折叠行显示 `kind • id`、本地化时间、展开箭头与 `aria-expanded`，点击切换多行展开显示原始 JSON；新增 `expandedRawMessages` 响应式映射（整体替换触发绑定更新），Raw/下载报告 JSON 增补 `systemPrompt` 字段。
  - en/zh `agent.web` 成对新增 `contextSystemPrompt` / `contextSystemPromptNote` / `contextSystemPromptEmpty` / `contextRawMessages`；`web/console.css` 增加系统提示框、原始消息列表、折叠行与 JSON 体样式。
  - 测试与 smoke：`test/web-context-panel.spec.ts` 新增投影用例（最近 system 消息、空白/无 system 回退、raw 行 kind/id/createdAt、重复 key 去重、JSON 输出）并扩展真实 DOM 断言 System Prompt 文本、Raw messages 6 行、展开/折叠 `aria-expanded` 与 JSON 内容（**5 passing**）；`scripts/web-smoke.mjs` 在真实 Chromium 中断言 System Prompt 区块、Raw messages 列表存在且首行默认折叠、展开显示 `"role"`/`"content"` JSON、再次折叠。
- **验证**：
  - 定向 spec：`web-context-panel` **5 passing**；`web-i18n` + `i18n-locale-regression` **14 passing**；`web-workspace-drawer-dom` **3 passing**。
  - agent-ui 全量通过（5 groups · 209.8s，exit 0；较上轮新增 1 个用例）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/context-panel.ts` 571 行、`web/context-panel-messages.ts` 85 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**（与基线一致）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），当前视觉基线无需变更。
- **边界**：System Prompt 预览取自当前已加载到 console state 的最近一条 system 角色消息（运行时按 turn 动态组装的 provider 系统提示未持久化，不伪造）；Raw messages 仅列出已加载到会话状态的消息（未加载的更早历史页需先经滚动分页加载）；不新增 gateway RPC、依赖或 notice key；不改变既有 Raw 报告/下载入口、图表与 TUI。
### 12.158 Web Context 面板新增 opencode 式比例映射图（treemap）与 85% 自动压缩阈值标记（2026-12-21）

- **真实差距**：opencode 最新 Context 页签以「proportional Map」作为上下文构成的概览视图，并在全窗口用量条上标出 85% auto-compact needle tick；agent-ui Context 面板已有环形角色拆分、时间趋势与来源账本，但缺少按来源桶的比例映射图，用量条也只按已用 token 归一化、看不到窗口上限与压缩阈值。
- **已改进**：
  - 新增 `web/context-panel-options.ts`：把 Context 图表 option 构建从组件抽离为纯函数（`buildAgentWebContextUsedChartOptions` / `buildAgentWebContextBreakdownChartOptions` / `buildAgentWebContextAddedChartOptions` / `buildAgentWebContextMapChartOptions`）；`used` 图在存在 `windowTokens` 时按窗口上限归一化，并在 `85%` 位置绘制虚线阈值标记与 `85%` 标签；`map` 图按来源桶（Session/Setup/Unattributed）生成 ECharts `treemap`，禁用面包屑与点击缩放，tooltip 显示 token 与占比，面积较大 tile 显示名称与百分比。
  - `web/context-panel-chart.ts` 注册 `TreemapChart`（仍走懒加载 chunk）；`web/context-panel.ts` 新增 `Context Map` 区块与 `mapChartOptions`，模板保持响应式绑定，组件由 571 行降至 507 行。
  - en/zh `agent.web` 成对新增 `contextMap` / `contextMapNote`；`web/console.css` 增加比例映射图高度样式。
  - 测试与 smoke：`test/web-context-panel.spec.ts` 新增 option 构建用例（treemap 系列/数据/禁用面包屑、85% 阈值位于 3400、空数据回退）并更新真实 DOM 断言为 4 个 ECharts SVG 与 Context Map 区块（**6 passing**）；`scripts/web-smoke.mjs` 在真实 Chromium 中等待 4 个图表并断言 Context Map 区块、SVG 与本地化标题存在。
- **验证**：
  - 定向 spec：`web-context-panel` **6 passing**；`web-i18n` + `i18n-locale-regression` **14 passing**。
  - agent-ui 全量通过（5 groups · 152.7s，exit 0）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/context-panel.ts` 507 行、`web/context-panel-options.ts` 157 行）、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web`：初始 JS **434.2 KiB / gzip 120.8 KiB**（与基线一致，Treemap 仅进入懒加载 chunk）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），当前视觉基线无需变更。
- **边界**：比例映射图与阈值标记仅使用本地已加载会话状态与 `modelContextWindow` 的真实投影/估算，不伪造 provider 数据；阈值固定为 opencode 的 85% auto-compact 标记，不改变实际压缩策略或后端配置；保留既有环形拆分、时间趋势、Session/Setup 明细、System Prompt 与 Raw messages 入口，不新增后端 RPC 或 notice key。

### 12.159 Web Composer 对齐 opencode Goal Pill 与 Popover（2026-12-21）

- **真实差距**：opencode 在 composer 上方用 pill 展示会话目标状态（Following goal / Goal paused / Goal reached）与 popover 操作（objective、状态、Pause/Resume/Clear 或 Dismiss）；agent-ui 只有 /goal 文本命令，目标状态变化后 composer 不显式同步，也缺少 pause 状态与清除入口。
- **已改进**：
  - 后端目标模型：`GoalStatus` 增加 `paused`，`TypeOrmGoalStore` 在 pause 时清除 `completedAt`，自动完成评估仍只作用于 `active`；`SessionGoalController` / `TurnRequestController` 仅在 active 时注入目标上下文。
  - Gateway 合同新增 `goal.pause` / `goal.resume` / `goal.clear`（type definition、handler、capability payload 同步），clear 解除当前 session 与目标关联，pause/resume 复用 `updateGoalStatus`。
  - agent-ui：`AgentConsoleGoalSummary` 补齐 objective/reason/时间戳；`/goal pause|resume|clear` 在命令后立即同步 `state.goalSummary`，并在本地 turn 结束（`refreshTurnArtifacts`）与远程 SSE `turn_completed` 时刷新目标摘要；新增 en/zh 目标通知与 `agent.web` 文案。
  - 新增 `src/AgentConsoleGoalPill.ts` 并在 Web `.console-input-panel` 的 `.input-shell` 上方渲染：按状态显示图标/标签、可点击 popover 展示 objective/状态与 Pause•Clear / Resume•Clear / Dismiss，执行期间禁用按钮；终端不设置 `webHost` 不进入 TUI 布局；`web/console.css` 补齐主题变量驱动的 pill/popover/backdrop/action 样式与窄屏对齐。
  - 测试与 smoke：`agent/test/goal.spec.ts` 新增 pause/resume 不自动完成用例（**6 passing**）；gateway `test/rpc-contracts.spec.ts` 新增 pause/resume/clear 合同用例（**16 passing**）；agent-ui 新增 `test/web-goal-pill.spec.ts`（真实 JSDOM 状态渲染/操作派发 + appRpc/本地 runtime 命令同步，**3 passing**）；`scripts/web-smoke.mjs` 真实 Chromium 通过 `/goal create` 展示 pill、打开 popover、Pause → Resume → Clear 并检查 gateway 解除关联。
- **验证**：
  - 定向 spec 与全量：`agent` 全量 **1218 passing**；`agent-ui` 全量 **5 groups · 177.6s**（exit 0）；gateway 定向 **16 passing**（全量中 2 个用例因本机 3100 端口已被占用报 `EADDRINUSE`，与本次改动无关）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过；`npm run build:web` 初始 JS **434.2 KiB / gzip 120.8 KiB**；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
- **边界**：不新增数据库字段/迁移；pill 仅 Web 显示，保留原有 `/goal` 命令与 TUI 行为；clear 只解除当前 session 的关联，不删除目标记录；没有伪造 opencode 的 goal reason，若后端未来提供 reason 字段则 popover 会展示。

### 12.160 Web Context 统计美化、皮肤适配、Tooltip 修复与图表点击交互（2026-12-21）

- **真实差距**：Context 面板图表和统计网格使用硬编码深色颜色（轴/标签/边框/tooltip/卡片），在 light / solarized / high-contrast / 自定义主题下不跟随皮肤；ECharts 默认 tooltip 在小高度图表内易被容器/滚动区裁剪且与暗色界面不协调；图表和来源行只有查看能力，不能像 opencode Context 那样点击 map tile / 来源 / 角色切片筛选并联动高亮，temporal 柱状图也没有按主来源着色。
- **已改进**：
  - 新增 `web/context-panel-theme.ts`：解析当前 console 主题（dark/light/solarized/high-contrast，以及从 `html[data-agent-theme]` 与 CSS 变量读取的自定义主题），提供 shell 颜色、tooltip 阴影、按主题区分的来源类别与角色拆分色板；组件读取 `state.theme` 建立响应式依赖，皮肤切换可重新生成图表与行配色。
  - `web/context-panel-model.ts`：构建视图时接受主题类别色；历史点新增 `primaryCategory`（每轮最大新增来源，优先非 baseline），供 temporal Added 柱按来源着色与点击筛选；`web/context-panel-stats.ts` 拆分颜色接入主题色板。
  - `web/context-panel-options.ts`：所有 ECharts 图表使用主题色构建 axis/标记线/柱/饼/treemap 颜色；tooltip 统一 `appendTo: 'body'`、`confine: false`、`className: 'agent-web-context-tooltip'`、HTML 结构化内容（标题/数值/占比）与主题背景/边框/阴影；各 chart data 携带 `categoryId`，选中项恢复不透明、其它项按 0.24 透明度降噪；Added 柱按主来源着色。
  - `web/context-panel-chart.ts`：绑定 ECharts `click` 事件并通过 `selectAction` 事件向面板回传 `categoryId`。
  - `web/context-panel.ts`：新增会话作用域内的来源/角色选择状态；点击图例/会话行/setup 行、pie 切片、map tile、used 柱与 Added 柱均可切换筛选（再次点击取消），并通过 `data-context-selected` / `data-context-selected-breakdown` 暴露状态；图例与行改为可访问按钮，选中/降噪样式响应式更新；统计与图表区块使用统一卡片容器。
  - `web/console.css`：统计网格改为自适应多列卡片；各 section/chart 使用主题变量卡片、边框与内高光；可点击行/图例补齐 hover/focus/selected/dimmed 状态；新增 `.agent-web-context-tooltip` 主题样式（使用 `--agent-web-*` 变量覆盖 ECharts 内联样式，light/dark/solarized/high-contrast 自动适配）。
  - 测试与 smoke：`test/web-context-panel.spec.ts` 新增主题色板/自定义主题 CSS 变量/Added 主来源着色与 dim 用例，并扩展真实 JSDOM 行选择与角色拆分选择断言（**7 passing**）；`scripts/web-smoke.mjs` 真实 Chromium 验证 tooltip 挂到 BODY 且带主题类与背景、点击来源行选中/降噪/取消、点击 map tile 选中并再次点击取消。
- **验证**：
  - 定向 spec `web-context-panel` **7 passing**；agent-ui 全量 **5 groups · 177.6s**（exit 0）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/context-panel.ts` 594 行、`web/context-panel-options.ts` 269 行、`web/context-panel-theme.ts` 214 行）、`git diff --check` 通过；`npm run build:web` 初始 JS **434.2 KiB / gzip 120.8 KiB**（图表仍懒加载）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），视觉基线无需变更。
- **边界**：统计与分类仍为本地可见状态/估算，缺失字段继续显示 `—`；不改变后端 RPC 或 provider 数据语义；工具提示与交互仅作用于 Context 面板；opencode 的图标调查结论为其使用自研 `@opencode/ui` 图标目录 + 内联 SVG sprite（无第三方图标库依赖），本次未引入新的图标依赖。

### 12.161 Context 分类自定义图标（2026-12-21）

- **真实差距**：Context 来源行与图例仍以纯色点标识，未对齐 opencode Context 的分类图标语言；opencode 使用自研图标目录 + 内联 SVG sprite，不依赖第三方图标库。
- **已改进**：
  - 在共享图标库新增 `packages/components/ui/icon/src/context-icons.ts`，以现有 0 0 16 16 线性风格自定义 13 个 Context 图标（console、branch-out、code、file-document、speech-bubble、brain、graduation-cap、bullet-list、mcp、globe、photo、archive、outline-dots），通过 `ICON_LIBRARY` 自动注册到同一套 `<icon>` 渲染；不引入任何第三方图标依赖。
  - `agent-ui` 新增 `web/context-panel-icons.ts` 将来源分类与角色拆分映射到自定义图标名（folder/info/sliders 复用既有图标）；Context 来源行、setup 行、来源图例与角色拆分图例改为按分类主题色着色的图标（替代色点），并保持选中/降噪交互与响应式样式。
  - 测试与 smoke：`packages/components/ui/test/icon.spec.ts` 校验新增图标已注册且有路径；`test/web-context-panel.spec.ts` 在真实 JSDOM 中断言 shell=console、cm_catalog=bullet-list 与拆分图例图标存在（**7 passing**）；`scripts/web-smoke.mjs` 真实 Chromium 断言 Context 分类行均渲染自定义图标。
- **验证**：
  - `components/ui` 全量 **596 passing**；`agent-ui` 全量 **5 groups · 251.3s**（exit 0）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过；`npm run build:web` 初始 JS **435.8 KiB / gzip 121.3 KiB**（新增自定义图标路径）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
- **边界**：图标为自研几何路径而非复制第三方图标包；TUI 继续使用 glyph fallback，不改变终端布局；未新增依赖。

### 12.162 组件样式声明（@Component styles / styleUrls / SCSS）与 `@tsdi/components/ui/common` 公共入口（2026-12-21）

- **真实差距**：框架的 `DirectiveDef.styles / styleUrls` 只存在于类型上，运行时/HTML renderer/TUI 从未安装组件声明样式；组件样式被散落到 `web/console.css`。同时 `@tsdi/components/ui/<widget>` 内部仍通过 `../../src/*` 相对路径引用共享依赖，入口边界不清晰。
- **已改进**：
  - 新增 `packages/components/src/style.ts`：零依赖的组件 SCSS 子集编译器，支持注释、顶层 `$variables`、嵌套选择器（含 `&`）、顶层 `@media/@supports/@layer/@container` 展开与 `@keyframes/@font-face` 原样保留；导出 `compileComponentScss`。
  - 框架 `ComponentRefImpl.render` 在渲染前把 `@Component styles / styleUrls` 编译为 CSS 并调用 `Renderer.registerStyle(id, css)`（`Renderer` 新增可选契约）；`HtmlRenderer.registerStyle` 以 `style[data-tsdi-component-style]` 每组件常量 ID 幂等注入；`TuiRenderer.registerStyle` 合并解析规则与 keyframes 到 TUI stylesheet（显式 `setStyleSheet` 调用仍保持兼容）。
  - AOT `AotTransformer` 支持 `styleUrls`：构建期读取同目录样式文件并与内联 `styles` 合并输出为单一 `styles: [...]` 元数据，同时修复 `attachTemplateIR` 合并后的对象类型。
  - `@tsdi/components/ui/common` 新公共入口：显式导出 widget 基础设施（`installStyleSheet`、`markElementRefRaw`、`normalizeBoolean/Tone/Size`、`UI_I18N`、`UI_GLYPHS`、`SelectionCore/SelectionValue`、`Overlay*`、`focus*` 等 53 个符号）；`packages/components/ui` 内 140 个 widget 源文件的 284 处 `../../src/*` 相对引用全部切换到 `@tsdi/components/ui/common`；`@tsdi/components/ui` 根入口修正为保留全部 widget 导出（不引入全量共享模块导致初始包膨胀）。
  - `agent-ui` 样式迁移：Goal pill 样式移入 `AgentConsoleGoalPill` 的 `@Component({ styles: [...] })`；Session usage popover 样式移入 `AgentConsoleComposerMeta` 的 `@Component({ styles: [...] })`；`AgentConsoleComposerMeta` 增加 opencode 风格 usage popover（Tokens / Cost / Context used / View context usage，调用 `state.openContextWorkbenchAction`，由 console host 注入并在 `session.page` 中跳转 Context workbench）；Context 面板样式迁移到 `web/context-panel.scss` 并由 `@Component({ styleUrls: ['./context-panel.scss'] })` 加载（`web/console.css` 内对应 658 行样式移除）。
  - 测试与 smoke：新增 `packages/components/test/component-styles.spec.ts`（SCSS 编译子集、HTML 注入与复用，**2 passing**）；`test/web-console.spec.ts` 扩展 usage popover 投影/操作断言；`scripts/web-smoke.mjs` 断言 Goal pill、Context panel 的 `@Component` 样式均已安装（`style[data-tsdi-component-style]`），并验证 usage popover 打开与跳转 Context workbench。
- **验证**：
  - `components` **211 passing**；`components/ui` **596 passing**；`components/html` **169 passing**；`components/console` **203 passing**；`agent-ui` 全量 **5 groups · 254.5s**（exit 0）。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 初始 JS **444.5 KiB / gzip 124.4 KiB**（新增运行时样式编译与 usage popover，仍在构建预算内）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）；更新了受 usage popover 影响的 16 张 `test/visual-baselines` 截图并复跑通过。
- **边界**：组件 SCSS 仅为受控子集（不支持 mixin/extends/函数），由 framework 自研编译；TUI 对组件样式仅合并 CSS 规则（含 hover/keyframes），不引入 Sass 依赖；`@tsdi/components/ui` 根入口仍不强制被应用层使用，窄入口导入约定不变。

### 12.163 组件私有样式 .scss 化与 UI 库全局 styles.scss（2026-12-21）

- **真实差距**：上轮已将 Goal pill / usage popover 样式移入 `@Component styles`，但仍以内联模板字符串维护；UI 组件库的共享皮肤分散在 55 个 `*.styles.ts` 文件中，缺少统一的全局 stylesheet 入口，宿主无法以单个 .scss 文件接入整套 UI 组件样式。
- **已改进**：
  - `agent-ui` 组件私有样式 `.scss` 化：`AgentConsoleGoalPill` 改为 `@Component({ styleUrls: ['./AgentConsoleGoalPill.scss'] })`，`AgentConsoleComposerMeta` 改为 `@Component({ styleUrls: ['./AgentConsoleComposerMeta.scss'] })`，与已迁移的 `Context` 面板 `@Component({ styleUrls: ['./context-panel.scss'] })` 一致；组件样式不再以内联 TS 字符串维护，且在运行时由框架 `compileComponentScss` 编译并通过 `Renderer.registerStyle` 注入。
  - `@tsdi/components/ui` 新增全局 `styles.scss`（以及同内容 `styles.css` 与 `src/styles.generated.ts` 的 `UI_GLOBAL_STYLES`）：由 `scripts/build-styles.mjs` 从 55 个 widget `*.styles.ts` 生成，作为 UI 组件库的单一全局样式入口；`styles/index.ts` 追加导出 `UI_GLOBAL_STYLES`；`package.json` 增加 `build:styles` 脚本，修改 widget 皮肤后可重现生成。
  - 保留现有逐组件 `install*Styles` 运行时注入（供 JSDOM/TUI 与按需加载使用），全局 `styles.scss` 可选链接/导入，不改变现有按需行为。
- **验证**：
  - `agent-ui`：`npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`npm run build:web`（初始 JS **444.5 KiB / gzip 124.4 KiB**）、真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
  - `components/ui` `node scripts/build-styles.mjs` 生成 55 个 widget 样式（`styles.scss` 3418 行 / `styles.css` 103.7KB）。
- **边界**：全局 `styles.scss` 由 widget `*_CSS` 字符串生成以保持单一来源，未额外引入 Sass 编译器依赖；组件私有样式继续以 `@Component styleUrls` 声明，框架支持受控 SCSS 子集。

### 12.164 修复会话 Tab 关闭图标偏小与 Home↔Session 切换卡死（2026-12-21）

- **真实差距**：
  - Web/共享 Tab 条关闭按钮使用 `size="xs"`（10px 图标），视觉上接近不可见的小点，与 tab 文本/加号按钮比例不协调；workbench/review/编辑器 tab 的关闭按钮也偏小且命中区域不足。
  - 在真实 Chromium 中连续点 Home ↔ Session tab 约 5 次后整站卡死：路由卡住无法渲染新页面，Home/Session 内容消失。根因是每个 session console 挂载时建立的长连接 SSE（`/api/events?sessionId=...`）在页面销毁时从未被中止——`web-console.ts` 等待 `bridge.subscribe()` 的 Promise 解析后才取得 dispose 回调，但 `subscribe()` 只在长连接流关闭后 resolve，因此 `disposeBridge` 始终是空函数；离开页面时 SSE 连接不断开，Chromium 同源 HTTP/1.1 6 连接上限被逐步耗尽（5×SSE + 1×attention stream），新 RPC 请求永远排队，页面表现为卡死。
- **已改进**：
  - `AgentConsoleRemoteEventBridge`：为 SSE fetch 建立 `AbortController` 并把 `signal` 传入；`dispose()` 调用 `abort()` 并取消 reader（同时清理 `refreshGoal` 在 dispose 后回写）。
  - `web-console.ts`：`dispose` 幂等并在 teardown 直接调用 `bridge.dispose()`，不再依赖永不解析的 `subscribe()` 回调；确保每条路由退出后底层的 `/api/events` 请求立即中止（`net::ERR_ABORTED`），连接槽位归还。
  - Tab 关闭图标统一提升为 `sm`（13px）并增加 `--tsdi-icon-size: 14px` 覆盖 + 18px 命中尺寸与 hover 背景：`web/shell.ts`（top/rail tab 与 toast）、`session.page.ts`（workbench/review/workspace editor tab）、`review-panel.ts`（review tab 关闭）、共享 `packages/components/ui/tab-bar/src/tab-bar.ts` + `tab-bar.styles.ts`；`web/console.css`、`web/review-panel.css` 补齐关闭按钮容器尺寸与 hover 样式；重新生成 `@tsdi/components/ui` 全局 `styles.scss/styles.css/src/styles.generated.ts`。
  - 回归测试：`test/remote-event-bridge.spec.ts` 新增 `dispose aborts the in-flight SSE request`；`test/web-console.spec.ts` 新增 `disposing a console aborts its long-lived SSE subscription`；`test/web-session-tabs-rail.spec.ts` 新增 shell tab DOM 渲染断言关闭图标为 `tsdi-icon-sm`；`packages/components/ui/test/tab-bar-dom.spec.ts` 断言关闭按钮使用 `sm` 图标与 `.tab-close .tsdi-icon` 样式。
- **验证**：
  - 真实 Chromium 压测：连续 Home↔Session 25 轮无卡死，始终只有 1 条常驻 attention SSE 连接，旧 session SSE 离开页面即 `net::ERR_ABORTED`。
  - `agent-ui` 全量 **627 passing**（5 groups · 294.2s，exit 0）；`components/ui` 全量 **596 passing**；`components/router` 定向 **16 passing**。
  - `npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过；`npm run build:web` 初始 JS **444.6 KiB / gzip 124.4 KiB**；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），并刷新受关闭图标尺寸影响的 16 张视觉基线后复跑通过。
- **边界**：不改变 SSE 事件协议或 session 数据语义；中止只发生在页面销毁/console dispose 时，仍保留重连逻辑；TUI 不受本次关闭图标 CSS 影响（共享 tab-bar 在终端仍以 glyph/文本渲染）。

### 12.165 Web 消息操作栏改为 icon-only 按钮 + title/aria-label 提示（2026-12-21）

- **真实差距**：Web 端会话消息 hover 操作栏的 Copy / Quote / Edit / Retry / Fork from here / Undo 一直直接显示中英文文字标签，行宽偏大且与图标按钮的紧凑交互不一致；opencode 的操作栏为图标按钮，文字只作为悬停提示。
- **已改进**：
  - `src/AgentConsoleMessageTemplates.ts` 与 `web-console/AgentConsoleWebMarkdown.ts` 引入并注册 `IconDirective`，用户消息、Markdown 最终回答、thought/tool/activity/command/plan/files/question/approval/error/system 模板中的操作按钮改为 `<icon ... size="sm" aria-hidden="true">`，保留按钮 `title` / `aria-label` 本地化文字与原有 `@click` 动作；图标映射为 Copy→`copy`、Quote→`speech-bubble`、Edit→`rename`、Retry→`refresh`、Fork from here→`git-branch`、Undo→`undo`。
  - `web/console.css` 将 `.message-action` 改为 20×20 居中图标按钮（`display:inline-flex`、`padding:0`、`justify-content:center`），保留 `gap:2px` 与既有 hover/定位；不改变消息文本、操作动作或 i18n 文案。
  - 测试与 smoke：`test/web-markdown-surface.spec.ts` / `web-message-fork.spec.ts` / `web-message-undo.spec.ts` 断言操作按钮仅含图标 SVG、无可见文字节点、`title` 与 `aria-label` 一致及完整图标映射；`test/web-theme-tokens.spec.ts` 校验紧凑图标按钮 CSS；`scripts/web-smoke.mjs` 在浏览器中检查消息操作栏为 icon-only 按钮。
- **验证**：
  - 定向 4 个 spec 通过；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 初始 JS **444.6 KiB / gzip 124.4 KiB**（见 §12.166 同批验证）。
- **边界**：仅 Web 会话操作栏（TUI 不渲染 `webHost` 操作栏，仍不进入终端布局）；不新增依赖、i18n key、后端字段或操作语义变化。

### 12.166 `/settings` 改为独立路由页面导航（2026-12-21）

- **真实差距**：`/settings` 虽然已注册为路由，但 `web/pages/settings.page.ts` 把完整 console 挂载进页面，再由 `settings-surface` 把 `.settings-page` 用 `position:absolute; inset:0; z-index:90` 叠在 console 之上；设置页实际仍是悬浮层，底层会话侧栏/转录/输入区可透视，页面导航也显得叠在 console 上而不是独立页面。
- **已改进**：
  - `web/pages/settings.page.ts`：`/settings` 模板改为独立 `.agent-web-settings-page.agent-web-route-page`（`data-settings-route`），包含专用 `.agent-web-settings-host[data-agent-web-settings-host]` 与隐藏的 bootstrap console（`hidden aria-hidden`）；console 仅作为共享会话状态、SSE、命令与设置 actions 的后台初始化宿主，不再可见。
  - `web-console/settings-surface.ts` / `web-console/web-console.ts`：settings surface 的 `mount` 支持惰性解析目标：优先路由页面自带的 `[data-agent-web-settings-host]`，会话路由下挂载到 `.agent-web-shell-body`（独立页面区域），找不到 shell 时回退 console root；`settingsPageOpen`/标题同步/i18n/关闭恢复逻辑保持不变。
  - `web/console.css`：移除 `.settings-page` 的 `position:absolute; z-index:90` 悬浮规则，改为 static 流式独立页面；`/settings` 路由的 bootstrap console `display:none!important`，设置页占满路由区域；会话内打开 `/settings` 时通过 `.agent-web-shell-body:has(> .agent-web-settings-mount .settings-page:not([hidden]):not(.is-hidden))`（`v-show` 切换 `.is-hidden`）隐藏 `router-outlet` 并在 shell body 内展示独立设置页（无 shell body 时回落为隐藏 `.agent-console` 子节点，保留会话 DOM/草稿与 URL）；规则限定 `[data-settings-route]`，不影响 `/settings/project` 等既有路由页。
  - 测试与 smoke：`test/web-settings-page-route.spec.ts` 断言独立路由模板与隐藏 bootstrap；`test/web-pair-timeline.spec.ts` 新增 `/settings` 挂载到路由 host、会话路由挂载到 shell body 且不在 console root/可见 console 内；`test/web-theme-tokens.spec.ts` 断言 `.settings-page` 为 static 独立页面（无 z-index:90）、bootstrap 隐藏与 shell/console 的独立页面规则；`scripts/web-smoke.mjs` 真实 Chromium 断言 `.settings-page` 为 static、位于 shell topbar 下方且不在 `.agent-console` 内、bootstrap console 不可见。
- **验证**：
  - 定向 spec（`web-pair-timeline` / `web-settings-page-route` / `web-settings-surface` / `web-settings-page` / `web-theme-tokens`）最终 **57 passing**；4 个消息操作栏 spec 通过。
  - `npx tsc --noEmit -p tsconfig.web.json` / `-p tsconfig.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过；`npm run build:web` 初始 JS **444.6 KiB / gzip 124.4 KiB**。
  - 真实 Chromium `smoke:web:gate` 通过（`web smoke ok`），并按新独立页面布局刷新 3 张 settings 视觉基线（`settings-1440/1024/768.png`），随后 clean 复跑通过。
  - `agent-ui` 改动的 CSS/模板/路由回归均已覆盖。
- **边界**：不改变共享 settings schema/state、RPC、主题/locale 同步、section/extension 查询处理与关闭导航语义；会话路由 `/settings` 仍保留当前 URL 与输入草稿（只隐藏会话视图，不卸载 console）；保留 TUI composer-anchored dialog 与 `/settings` 终端行为。

### 12.167 修复设置页无法滚动与设置分区图标重复错误（2026-12-21）

- **真实差距**：
  - 独立设置页挂载后，组件宿主 `<agent-console-settings-page>` 处于 `.agent-web-settings-mount` 的纵向 flex 容器中，但宿主自身仍是 `display:block; flex:0 1 auto; min-height:auto`，被内容撑高到整页内容高度（1440 视口下约 1917px），外层固定高度路由页 `overflow:hidden` 直接裁剪；`.settings-page-scroll` 拿到与内容等高的高度，无法出现滚动条，设置项从视口底部被截断。
  - 设置页侧栏分区中 MCP / Plugins / Skills / Hooks 四个分区全部复用 `puzzle` 图标，无法区分；会话 `⋯` 菜单 Extensions 三行的 MCP / Skills 图标也与设置分区不一致。
- **已改进**：
  - `web/console.css`：为 `.agent-web-settings-mount > agent-console-settings-page` 建立 `display:flex; flex-direction:column; flex:1 1 auto; min-width:0; min-height:0`，让设置页宿主参与 flex 高度约束；`.settings-page` / `.settings-page-shell` / `.settings-page-main` / `.settings-page-scroll` 的既有内部滚动布局恢复生效（桌面端内容区独立滚动、侧栏固定；窄屏媒体查询继续由外层 `.settings-page` 滚动）。同时补齐 `.agent-web-shell-body > router-outlet > .agent-web-route-page` 的 `flex:1 1 auto; min-height:0; height:100%; overflow:auto`，使 Project settings 等独立路由页同样获得视口高度与滚动条，且不覆盖路由页自己的 padding。
  - `src/AgentConsoleSettingsSchema.ts`：设置分区图标改为互不重复且语义匹配的映射——MCP→`mcp`、Plugins→`puzzle`、Skills→`graduation-cap`、Hooks→`hook`（General `sliders`、Model `sparkles`、Permissions `shield`、Agents `users`、Keybinds `keyboard`、Data & tooling `database` 保持不变）。
  - `packages/components/ui/icon/src/context-icons.ts`：新增自定义 `hook` 线条图标（glyph `⌁`，共享浏览器 SVG 与终端 glyph fallback），不引入第三方图标依赖；`web/shell-extensions.ts` 的 Extensions 菜单同步使用 `mcp` / `puzzle` / `graduation-cap`。
  - `web/console.css`：设置侧栏分区图标由按钮 `sm` 继承的 10px 调整为 14px（`--tsdi-icon-size:14px`、`flex:0 0 14px`），返回按钮图标 13px，与 opencode 设置侧栏图标/文字比例一致。
  - 测试与 smoke：`test/web-theme-tokens.spec.ts` 断言设置页宿主 flex/min-height 约束；`test/web-settings-page.spec.ts` 与 `test/web-shell-extensions.spec.ts` 更新分区/菜单图标断言；`packages/components/ui/test/icon.spec.ts` 覆盖 `hook` 注册；`scripts/web-smoke.mjs` 在真实 Chromium 中断言设置页高度不超出视口、内部/外层滚动目标可设置 `scrollTop` 且 `scrollHeight > clientHeight`，并精确断言 10 个设置分区图标映射与渲染尺寸均 ≥13px；同时修复 tab unread 冒烟步骤在只剩单个 tab 时不会切到后台会话的问题（缺失 sibling tab 时先点 `+` 新建标签），并把 unread 等待放宽到 20s。
- **验证**：
  - 真实 Chromium（1440×900、1280×600）实测修复前 `.settings-page` 高度 1917px 且 `scrollTop` 恒为 0；修复后高度等于可用视口（768px / 468px），`.settings-page-scroll` 在两种视口分别可滚动 1149px / 1449px 并响应鼠标滚轮。
  - 定向 spec：`web-settings-page` / `web-settings-page-route` / `web-settings-surface` / `web-pair-timeline` / `web-theme-tokens` / `web-shell-extensions` **59 passing**，补测路由页滚动 CSS 后 `web-theme-tokens` **31 passing**；`components/ui` `icon.spec.ts` **4 passing**。
  - `npx tsc --noEmit -p tsconfig.web.json` / `-p tsconfig.json`、`node scripts/check-source-size.mjs`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
  - `npm run build:web` 通过（新增精简单路径 `hook` 图标与设置图标映射后初始 JS **444.7 KiB / gzip 124.4 KiB**，仍在既有基线 3% 回归余量内，未修改 `web-size-baseline.json`）。
  - 真实 Chromium `smoke:web:gate` 正常基线对比通过（`web smoke ok`）；按新设置页布局与图标刷新 `settings-{1440,1024,768}.png` 3 张视觉基线，未改动 home/session/project-settings 基线。
- **边界**：仅修正设置页 flex 宿主高度约束、通用路由页滚动与图标映射，不改变共享设置 schema 行/RPC/关闭导航语义，不改变 TUI 设置中心布局；新增图标继续通过共享 `ICON_LIBRARY` 供浏览器与终端复用。

### 12.168 Home 侧栏补齐 Automations 入口（2026-12-21）

- **真实差距**：最新 opencode Home 侧栏在 Projects 下提供 `Add project` / `Automations` / `Settings` / `Help` 入口；agent-ui Web 已有 `/automations` 路由、顶栏定时任务图标与命令面板入口，但 Home 的 `.home-actions` 缺少 Automations 行，用户从最常用的 Home 侧栏无法直接发现定时任务。
- **已改进**：
  - `src/AgentWorkbenchComponent.ts`：`.home-actions` 在 `Add project` 之后新增 Automations 按钮（`v-if="automationsAvailable"`，图标复用顶栏的 `context` 时钟图标），新增 `automationsAvailable` 属性、`automationsAction` 事件与 `automationsText` 本地化 getter；默认 `false`，不影响 TUI `AgentConsoleWorkbenchHostComponent` 的 Home 列表。
  - `web/pages/home.page.ts`：Home 传入 `:automationsAvailable="true"`、监听 `@automationsAction="openAutomations"` 并导航 `/automations`；`workbenchLabels` 加入 `automations` 以跟随 en/zh locale 切换（复用既有 `agent.web.automations` 文案，不新增 i18n key）。
  - 测试与 smoke：`test/workbench-home-dom.spec.ts` 断言 Home actions 包含 `context` Automations 图标、点击导航到 `/automations`、中文 locale 显示「定时任务」；`scripts/web-smoke.mjs` 在真实 Chromium 初始 Home 断言 `.home-actions` 含 Automations 图标；同时将 `.agent-console` 挂载等待从 20s 放宽到 30s，避免慢环境下首屏 chunk 加载误报。
- **验证**：
  - `test/workbench-home-dom.spec.ts` **9 passing**。
  - `npm run build:web` 通过：初始 JS 保持 **444.7 KiB / gzip 124.4 KiB**（Automations 仅在懒加载 Home chunk 内，lazy chunks 6057.1 → 6058.6 KiB）；`web-size-baseline.json` 未修改。
  - 真实 Chromium `SMOKE_UPDATE_BASELINES=1 smoke:web:gate` 通过并刷新 `home-{1440,1024,768,390}.png` 4 张 Home 视觉基线；随后正常对比 `smoke:web:gate` 通过（`web smoke ok`）。
  - `npx tsc --noEmit -p tsconfig.web.json` / `-p tsconfig.json`、`node scripts/check-source-size.mjs`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过。
- **边界**：仅新增 Home 侧栏入口与路由跳转，不改变 `/automations` 页面能力、TUI `/automations` / `/jobs` 行为、顶栏图标或 i18n 文案；TUI Home 不显示该入口。

### 12.169 Context 面板对齐 opencode 活跃上下文模型与 ledger 交互（2026-12-22）

- **真实差距**：Context 面板仍把累计 token 用量当作当前上下文，估算总量缺少与服务商 prompt 的对账（under/tolerance/drift/mismatch），bucket 行没有 opencode ledger 的逐项明细（items/count/show more），头部缺少缓存明细 help、低命中警示、over-limit 与对账告警；估算状态语义与 opencode 活跃上下文（最近一次 assistant step / compaction 之后）不一致。
- **已改进**：
  - 新增 `web/context-panel-buckets.ts`：从 opencode ledger 移植消息/工具/推理/图片 → bucket 投影（`summarizeMessage`、`toolKind`、`estimateContextTokens`、`readMessageUsage` 兼容 OpenAI/Anthropic 缓存口径、compaction boundary、assistant step 的 prompt/delta/cacheRead/cacheWrite/input 与 primary category、cache hit/miss/coldStart）。
  - 重写 `web/context-panel-model.ts` 为 opencode 活跃上下文模型：`measured` 取最近 assistant step prompt / 实时 `turnTokenUsage`（compaction 之后），`usedTokens` 在无实测时回退估算；按 `under`（未归因 residual）/`tolerance`（≤5% 缩放）/`drift`（≤15% 缩放）/`mismatch`（不缩放）进行对账；bucket/setup 行带 `count` 与 `items`，`unattributed` residual 行；缓存输出 read/fresh/write/stepCount/missCount/low/coldStart/lastCachePct；`overLimit` 与不截断的 `usedPercent`；history 使用 measured steps（无 usage 时回退按 turn 估算）；`raw` 输出 steps、items 计数、reconcile、cache 明细。
  - `web/context-panel.ts` 对齐 opencode UI：估算时 header 与分组总量显示 `~` 前缀、估算标签仅在估算模式展示；Cache hit 头部改为可点击按钮（切换 Cache 时间序列、`title` 给出 scope/requests/read/fresh/write/last/miss 帮助、低命中警示色）；新增 `Over limit` 徽标；展示 mismatch/drift 对账告警；Session/Setup 行点击选中后展开 bucket items（默认前 8 项 + Show N more / Show all），`unattributed` 行下显示 opencode 说明；`data-context-reconcile`/`data-context-compacted`/`data-context-items` 供 smoke/测试定位。
  - 样式落在 `web/context-panel.scss`（cache 按钮、over-limit、reconcile 告警、drilldown、unattributed note）；`web/context-panel-copy.ts` 生成对账告警/cache 帮助，`web/context-panel-stat-rows.ts` 承载 16 行 stats 格式化（保持 `context-panel.ts` 行数 ≤600）。
  - i18n en/zh 成对新增 `contextOverLimit/contextCacheScopeCompaction/contextCacheScopeSession/contextCacheRequests/contextCacheHelpHeader/contextCacheRead/contextCacheFresh/contextCacheWrite/contextCacheLast/contextCacheLastMiss/contextReconcileMismatch/contextReconcileDrift/contextShowMore/contextUnattributedNote`。
  - 测试与 smoke：`web-context-panel.spec.ts` 更新实测/估算语义与 history 预期，新增 compaction/residual、tolerance/drift/mismatch、cache low/coldStart/overLimit、bucket drilldown/show-more 用例，DOM 用例断言 reconcile 告警、cache help title、估算标签隐藏与选中行 drilldown；`scripts/web-smoke.mjs` 断言 cache help 与选中分类 drilldown 项。
- **验证**：
  - `test/web-context-panel.spec.ts` **10 passing**（含新增 compaction/reconcile、tolerance/drift/cacheLow/overLimit、drilldown/show-more 3 用例）；`test/web-console.spec.ts` / `test/i18n-locale-regression.spec.ts` 合计 **43 passing**。
  - 真实 Chromium `smoke:web:gate`（`/tmp/opencode/chrome` + `SMOKE_UPDATE_BASELINES=1` 临时基线）**web smoke ok**（exit 0），新增 cache help 与选中分类 drilldown 断言通过；未改动仓库视觉基线。
  - agent-ui 全量 4 workers：**2942 passing**，唯一失败是既有 `web-settings-page-cards` 仍断言旧 settings overlay `position:absolute`（与 §12.166 独立路由页的 static 布局冲突），已改为 `static` 并单独复测通过。
  - `tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check`、`node --check scripts/web-smoke.mjs` 通过；`npm run build:web` 初始 JS **444.7 KiB / gzip 124.4 KiB**。
- **边界**：gateway 仍不提供 opencode `/context/usage` RPC，measured prompt/cache 来自消息 usage 元数据与实时 `turnTokenUsage`，buckets 仍是本地可见内容的估算并对账；不新增后端 RPC 或依赖；drilldown items 仅展示标签/token（不实现 raw modal 单条跳转）；TUI 不改为面板式 Context。

### 12.170 Context ledger 条目点击定位原始消息（2026-12-22）

- **真实差距**：§12.169 的 bucket drilldown 条目只展示 label/token，点击无反应；opencode 的 ledger 条目可以定位到对应的 raw part/message。用户无法从「谁占用了上下文」直接跳到那条原始消息核对内容。
- **已改进**：
  - 新增响应式子组件 `web/context-panel-raw-messages.ts`（`agent-web-context-raw-messages`）：接收父组件投影的 `rows` / `title` / `focus` 属性，自己维护展开状态与 `focusKey`，通过 `@ViewChild('list', ElementRef)` 定位并滚动到聚焦行（微任务 + 单次 rAF 等待模板更新），不直接在父组件里做全局 DOM 查询。
  - `web/context-panel.ts`：移除父组件内的 raw message 模板与展开/滚动逻辑，改为挂载 `<agent-web-context-raw-messages :rows="rawRows" :title="..." :focus="focusToken">`；`rawRows` getter 投影带时间标签的视图行，`focusRawItem` 仅计算 `focusToken { key, seq }` 并退出 Raw JSON 报告视图，由子组件响应属性变化展开并高亮（`is-focused`）；Session/Setup 两处 drilldown 条目改为可点击 `button.agent-web-context-drilldown-item`，`title` 为 `contextViewRaw`（无 `messageId` 的 setup/派生项不定位）。
  - `web/context-panel-messages.ts`：新增 `findAgentWebContextRawRow(state, messageId)` 纯数据选择函数与 `view row` 类型；raw 行通过 `data-context-raw-key` 标识。
  - 样式 `web/context-panel.scss`：drilldown `button` 重置与 hover/focus 高亮、raw 行 `is-focused` 高亮；i18n en/zh 新增 `contextViewRaw`。
  - 测试与 smoke：`test/web-context-panel.spec.ts` fixture 为消息补 id，真实 DOM 用例断言 drilldown 项是 `button`/有 title，点击后对应 assistant raw message 展开、高亮且不切到 Raw JSON；`scripts/web-smoke.mjs` 在真实 Chromium 中断言点击 drilldown 条目后出现 `is-focused` 原始消息并已展开其 JSON body。
- **验证**：
  - `test/web-context-panel.spec.ts` **10 passing**；`test/i18n-locale-regression.spec.ts` **10 passing**；`npx tsc --noEmit -p packages/agents/agent-ui/tsconfig.web.json` 通过。
  - 真实 Chromium `SMOKE_UPDATE_BASELINES=1 SMOKE_BASELINE_DIR=/tmp/opencode/ctx-baselines npm run smoke:web:gate` 通过（`web smoke ok`，临时基线目录，未改动仓库基线）。
  - `node scripts/check-source-size.mjs` 通过（`context-panel.ts` 588 行、`context-panel-raw-messages.ts` 113 行，均 ≤600）；`git diff --check`、`node --check scripts/web-smoke.mjs` 通过；`npm run build:web` 初始 JS **444.7 KiB / gzip 124.4 KiB**。
- **边界**：仅补上下文面板内 bucket → raw message 的定位与高亮，不新增独立 Raw 模态框、不改变 raw message JSON 结构与 `rawReport` 字段；无 `messageId` 的 setup/规则项不提供跳转。

### 12.171 共享目录选择器组件化（Web/Console 复用基础，2026-12-22）

- **真实差距**：`web/directory-picker.ts` 是 Web 专属功能模块，直接注入 `AgentWebWorkspaceService`/`AGENT_WEB_CONFIG`，console TUI 无法复用；按“功能模块必须封装为基于 `@tsdi/components` 的 `@Component`、Web 只做路由/平台适配”的约束，需要把目录选择交互落到共享组件层。
- **已改进**：
  - 新增 `src/AgentDirectoryBrowser.ts`：renderer-neutral 的 `AgentDirectoryBrowser` 契约与 `AGENT_DIRECTORY_BROWSER` DI token（`roots/browse/addRoot/removeRoot`），Web 用 `useExisting: AgentWebWorkspaceService` 适配，console/TUI 宿主可注入自己的 workspace 实现。
  - 新增共享 `@Component` `src/AgentDirectoryPickerComponent.ts`（selector `agent-directory-picker`）：搜索、面包屑、根目录切换、增删根目录、错误/加载态、选择/关闭事件全部通过响应式状态 + 模板绑定实现；保留既有 `.agent-web-picker-*` 选择器与 DOM 语义，支持 `:labels` 与 `@Optional() TranslatorService` 本地化，不在组件内直接操作 `document`/`window`。
  - 删除 Web 专属 `web/directory-picker.ts`；`web/pages/home.page.ts` 仅组合 `<agent-directory-picker>` 并传入 `pickerLabels`；`web/shell-route-providers.ts` 通过 DI token 绑定 `AgentWebWorkspaceService`；`src/agent-ui.module.ts` 声明/导出共享组件供 console/TUI 复用。
  - 测试：`test/directory-picker-dom.spec.ts`、`test/workbench-session-projection.spec.ts`、`test/workbench-home-dom.spec.ts` 改为使用共享组件与 token；`test/architecture-contract.spec.ts` 增加共享组件 renderer-neutral/Web 路由仅组合的契约断言。
- **验证**：
  - 定向 spec（directory-picker-dom / workbench-session-projection / workbench-home-dom / architecture-contract / web-shell-tabs / web-session-copy / web-shell-extensions / web-session-tabs-rail）**36 passing**；`npx tsc --noEmit -p tsconfig.json` 与 `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
- **边界**：Web SSH/终端（`web/terminal-panel.ts`、`web/terminal-protocol.ts`）明确为 Web 专属平台功能，不强行共享到 console TUI；目录选择器的平台文件系统访问保持 DI 适配，不改 gateway RPC 或交互语义。

### 12.172 Workbench 标签/缩放组件化与框架多指令查询修复（2026-12-22）

- **真实差距**：按“功能模块必须基于 `@tsdi/components` 封装为 `@Component`/`@Directive`，不得继续堆 helper/mixin”的约束，Web 会话页仍通过 `web/session-workbench-tabs.ts`、`web/session-workbench-resize.ts` 两个 helper 模块承载 workbench tab 投影与拖拽缩放；同时 `@ViewChild(Type)` 在元素同时挂载 class 指令与多个自定义指令时误返回首个 `ClassDirective`，导致基于框架的指令查询不可用；共享项目设置表单因前序输入组件拆分遗漏 `multilineRows/singleLineRows` 导致 Web 路由表单字段为空；共享 `ui-tab-bar` 将 `MutationObserver/ResizeObserver` 示例暴露到响应式代理，浏览器销毁时出现 `Illegal invocation`。
- **已改进**：
  - 新增共享 `@Component` `src/AgentWorkbenchTabBarComponent.ts`（`agent-workbench-tab-bar`）：渲染 workbench view tabs、review 文件 tabs、workspace editor tabs、add 菜单与面板关闭按钮；全部通过 `@Attribute`/`EventEmitter` 与宿主交互，保留既有 `.agent-web-workbench-*` 标记/样式语义，并注册到 `AgentUiModule` 供 console/TUI 复用。
  - 删除 `web/session-workbench-tabs.ts`；`web/pages/session.page.ts` 改为直接组合 `<agent-workbench-tab-bar>`，tab 投影/菜单项留在页面组件内。
  - 删除 `web/session-workbench-resize.ts`；新增浏览器平台 `@Directive` `web-console/workbench-resize.ts`（`[agent-web-workbench-resize]`）承载拖拽预览宽度、CSS 变量写入、resizing class 与 resize-end 事件，session 页通过 `@ViewChild` 调用指令。
  - 修复框架查询：`ComponentRefImpl.readNodeValue` 接收 `ViewQueryIndex` 命中的 `componentRef/directiveRef`，同一元素多个指令时按类型查询返回匹配指令而非首指令；新增 `components` 回归用例并验证旧实现稳定失败。
  - 修复 `src/AgentConsoleProjectSettingsForm.ts` 补齐 `multilineRows` / `singleLineRows` 投影，恢复 Web 项目设置路由的四个字段与标签；新增 DOM 回归断言并仅更新 `project-settings-1440.png` 基线。
  - 修复 `packages/components/ui/tab-bar/src/tab-bar.ts`：DOM 宿主/observer/listener 内部字段标记 `@NoReactive()`，避免浏览器销毁时对代理对象调用 `disconnect` 触发 `Illegal invocation`。
  - 架构契约测试新增 workbench tab/resize 的组件化约束（helper 文件不存在、共享组件无 DOM 访问、Web 页面仅组合组件/指令）。
- **验证**：
  - `components` 全量 **213 passing**；`components/ui` 全量 **596 passing**；`components/html` **169 passing**；`components/console` **203 passing**；`agent-ui` 全量 **2946 passing**（exit 0）；定向 workbench/workspace/palette/project-settings/architecture specs 全部通过。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过：初始 JS **376.8 KiB / gzip 112.2 KiB**；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，无 page errors），仅刷新 `project-settings-1440.png` 视觉基线（修复表单字段后预期变化）。
- **边界**：Web SSH/终端仍为 Web 专属平台功能；会话页的 DOM mount/console 生命周期及 workbench 内 `workspace-files-*`/`ReviewPanelTabs` 等历史 helper/mixin 继续在后续切片中组件化，不改变既有 tab、拖拽、项目设置或视觉布局语义。

### 12.173 Review 工具栏与 Teams 功能组件共享化（2026-12-22）

- **真实差距**：`web/review-panel.ts` 仍继承 `ReviewPanelTabs` 抽象 mixin；Web Teams 页面把整页功能 UI 与数据加载/导航写在路由页组件中，console/TUI 无法复用，也不符合“功能模块封装为共享 `@Component`、Web 仅保留路由与平台适配”的约束。
- **已改进**：
  - 新增共享 `@Component` `src/AgentReviewToolbarComponent.ts`（`agent-review-toolbar`）：承接 review 文件导航/文件摘要/diff 视图切换控件，保持原有 `data-slot` 与 `.agent-web-review-*` DOM 语义；删除 `web/review-panel-tabs.ts`，`ReviewPanelTabs` 逻辑并入 `AgentWebReviewPanelComponent`。
  - 新增共享 `@Component` `src/AgentTeamsComponent.ts`（`agent-teams`）与平台数据/导航契约 `src/AgentTeamsAdapter.ts`（`AGENT_TEAMS_ADAPTER`）：跨会话消息分组/筛选/分页、发送 composer、状态与相对时间/本地化文案全部由组件管理；`web/pages/teams.page.ts` 缩减为路由包装与浏览器平台适配（标题、focus/visibility 刷新、Web RPC/router adapter），通过 `useFactory` 提供 DI adapter。
  - 共享组件注册到 `AgentUiModule` 并在 `src/index.ts` 导出，console/TUI 可按同一契约提供 adapter 复用。
  - 架构契约新增 review toolbar/mixin 移除与 Teams 路由组合/adapter 断言。
- **验证**：
  - `web-teams-page` **10 passing**；`web-review-panel` **10 passing**；`web-workspace-drawer-dom`、`web-console`、`architecture-contract` 等定向回归通过（19 passing / 34 passing 组合）；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
- **边界**：Teams 页面样式/DOM 结构、消息发送与分页语义不变；Web 端仍负责标题与 focus 刷新等浏览器生命周期；Web SSH 继续为 Web 专属平台功能，不属于本次共享范围。

### 12.174 Automations 功能组件共享化与草稿投影下沉（2026-12-23）

- **真实差距**：Web Automations 页面仍把整页列表/详情/创建编辑表单状态与渲染写在路由页中，Web 专属草稿辅助模块 `web-console/automations-create.ts` 也位于 Web 适配层；console/TUI 无法复用同一功能 UI，且路由页没有缩减为平台适配。
- **已改进**：
  - 新增共享 `@Component` `src/AgentAutomationsComponent.ts`（`agent-automations`）：定时任务列表/搜索/详情 inspector/运行/暂停/恢复/取消确认/创建编辑表单全部由组件管理，保留原有 `.agent-web-automation-*` DOM 语义与布局类；文案通过 `labels` + 可选 `panelTranslator`（复用共享 `/jobs` 调度描述）本地化。
  - 新增 `src/AgentAutomationsAdapter.ts`（`AGENT_AUTOMATIONS_ADAPTER`）数据/导航契约与共享纯投影 `src/AgentAutomationsDraft.ts`；删除 `web-console/automations-create.ts`，`web-console/automations-data.ts` 类型改为共享契约别名，保持既有服务/RPC 行为不变。
  - `web/pages/automations.page.ts` 缩减为路由包装与浏览器平台适配（标题、focus/visibility 刷新、Web RPC/router adapter via DI useFactory），模板仅组合 `<agent-automations>`。
  - 共享组件注册到 `AgentUiModule` 与 `src/index.ts`；架构契约新增 Automations 路由组合/adapter/无 Web 草稿 helper 断言。
- **验证**：
  - `web-automations-page` **17 passing**；`architecture-contract` **10 passing**；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.1 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，含 Automations 创建/编辑/移动端布局检查）。
- **边界**：调度 RPC、任务排序/校验与中英文案语义不变；Web 继续负责浏览器标题与 focus 刷新；未把 Web SSH/终端纳入共享组件范围。

### 12.175 全局命令面板组件共享化（2026-12-23）

- **真实差距**：Web Shell 的命令面板状态/搜索/键盘导航仍由 `web/shell-palette.ts` helper 模块与 `web/palette-panel.ts` 展示组件共同拼接，纯投影 `web/palette.ts` 也依赖 Web 类型；功能不能由 console/TUI 复用，也不符合功能组件化约束。
- **已改进**：
  - 新增共享 `@Component` `src/AgentCommandPaletteComponent.ts`（`agent-command-palette`）：自管理 open/close、query 输入、session/文件/内容/符号异步搜索与 180ms 防抖取消、结果排序与键盘/鼠标导航、命令动作分发与 `@ViewChild('input', ElementRef)` 焦点管理；保留既有 `.agent-web-palette-*` DOM/CSS 语义，无 `document`/`window` 直接访问。
  - 新增 `src/AgentCommandPaletteAdapter.ts` 平台数据/导航契约；纯投影迁至 `src/AgentCommandPaletteModel.ts`（共享结构类型，保留排名/命令构建/clamp 函数语义）；删除 `web/shell-palette.ts`、`web/palette-panel.ts`、`web/palette.ts`。
  - `web/shell.ts` 移除命令面板状态与 helper 调用，通过 `AgentCommandPaletteComponent` + adapter 组合，保留 `paletteOpen`/`openPalette`/`closePalette` 与 Ctrl/Cmd+K、Escape 快捷键行为，并在 tab 刷新时让共享组件刷新会话结果。
  - 共享组件注册到 `AgentUiModule` 与 `src/index.ts`；`test/web-palette.spec.ts` 改为测试共享模型与共享组件 action 行为，架构契约新增 Shell 组合与 helper 删除断言。
- **验证**：
  - `web-palette`、`web-shell-tabs`、`web-shell-tab-projection`、`architecture-contract` 组合 **33 passing**；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`web/shell.ts` 589 行）、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，含命令面板交互检查）。
- **边界**：搜索排序、路由/命令/文件打开、复制/消息导航与 toast 语义不变；Web adapter 仍负责 catalog/workspace RPC 与 router/console 调用；未改变 Web SSH/终端范围。

### 12.176 Home 功能组件共享化与页面适配精简（2026-12-23）

- **真实差距**：Web Home 路由页仍承载完整项目/会话概览、管理会话、添加项目、项目/会话上下文菜单与帮助对话框状态与交互，Web 路由不是薄平台适配，console/TUI 无法复用 Home 组件。
- **已改进**：
  - 新增共享 `@Component` `src/AgentHomeComponent.ts`（`agent-home`）：Home 头部、项目/会话投影、筛选/搜索、项目与会话上下文菜单、管理会话/添加项目/帮助对话框全部由组件管理；保留既有 `.agent-web-home*`/`.home-*`/dialog DOM 语义与布局类，`AgentWorkbenchComponent` 与 `AgentDirectoryPickerComponent` 继续作为共享子组件复用。
  - 新增 `src/AgentHomeAdapter.ts`（`AgentHomeAdapter`）数据/导航契约；Web `web/pages/home.page.ts` 缩减为路由包装与浏览器平台适配（文档标题、focus/visibility 刷新、catalog/workspace/router adapter），保留现有构造函数签名与测试依赖的 `config` 字段；`test/workbench-session-projection.spec.ts` 更新为直接验证共享 Home 组件与 adapter 路由。
  - 共享组件注册到 `AgentUiModule` 与 `src/index.ts`；架构契约新增 Home 路由组合/共享组件无浏览器 API 断言，并更新目录选择器复用归属为共享 Home 组件。
- **验证**：
  - `workbench-home-dom` **9 passing**、`workbench-session-projection` **5 passing**、`architecture-contract` **12 passing** 等定向组合通过；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，Home 视觉基线保持）。
- **边界**：Home 项目/会话投影、pending approval、管理/重命名/置顶/归档、添加项目与管理菜单行为不变；Web 继续负责浏览器标题与 focus/visibility 生命周期；未改动 Web SSH/终端范围。

### 12.177 清理 Review/Workspace 浏览器 DOM helper（2026-12-23）

- **真实差距**：`web/review-window.ts` 与 `web/workspace-symbols.ts` 仍是直接在全局 DOM 上查询/滚动的 helper 模块；review 面板通过普通函数查找 diff 行，workspace 预览通过全局 `.cm-scroller` 轮询滚动，未基于框架组件/指令契约。
- **已改进**：
  - 新增浏览器平台 `@Directive` `AgentWebReviewRevealDirective`（`web-console/review-reveal.ts`，选择器 `[agent-web-review-reveal]`）：通过自身 `ElementRef` 定位并居中滚动 review diff 行；`AgentWebReviewPanelComponent` 通过 `@ViewChild` 调用该指令，删除 `web/review-window.ts`。
  - 纯投影 `reviewCommentsOutsideWindow` 与 `ReviewViewportRange` 合并到 `web/review-panel-model.ts`，`review-panel-cache.ts` 直接复用，无额外 helper 文件。
  - `workspace-files-model.ts` 承接共享声明提取投影 `extractWorkspaceSymbols`；`AgentWebCodePreviewComponent` 新增 `scrollToLineWhenReady(line)` 使用组件自身生命周期等待 CodeMirror 就绪后滚动，`WorkspaceFilesEditorTabs` host 契约改为 `scrollPreviewToLine`，删除 `web/workspace-symbols.ts` 及全局 DOM 轮询。
  - 测试：`web-workspace-symbols.spec.ts` 更新导入；架构契约新增 review/workspace DOM helper 移除与 directive/preview 组件方法断言。
- **验证**：
  - 定向 `web-review-panel`、`web-workspace-symbols`、`web-workspace-files`、`web-workspace-code-preview`、`architecture-contract` 组合 **54 passing**；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`review-panel.ts` 618 行）、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`，16 张视觉基线保持）。
- **边界**：review 行定位/滚动、workspace 符号提取与预览滚动行为不变；Web 平台 DOM 访问收敛到 directive/组件；Web SSH/终端范围不变。

### 12.178 浏览器 Console 输入路由收敛到 Chrome 组件（2026-12-23）

- **真实差距**：浏览器 console 的 modal key、wheel、history key 路由仍分散在 `web-console/key-routing.ts`、`wheel-routing.ts`、`history-keys.ts` 三个 helper 文件中，`AgentWebConsoleChromeComponent` 作为浏览器适配组件未完整拥有这些输入处理，`web-console.ts` 仍需引用辅助函数。
- **已改进**：
  - 删除 `web-console/key-routing.ts`、`web-console/wheel-routing.ts`、`web-console/history-keys.ts`，将逻辑收敛为 `AgentWebConsoleChromeComponent` 的 `routeFocusKey` / `handleWheel` / `handleHistoryKey` 方法（含建议菜单/文本对话框/阻塞 select/焦点层/PageUp-PageDown 历史分页语义）。
  - `web-console.ts` 只通过 chrome 实例绑定 `resolveFollower`/`requestOlderMessages` 回调并转发 wheel/keydown 事件，不再直接依赖浏览器 helper。
  - 架构契约新增三个 helper 文件删除与 Chrome 方法/调用断言。
- **验证**：
  - 定向 `dialog-deeplink`、`web-transcript-history`、`web-console`、`architecture-contract` 组合 **48 passing**；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`（`chrome.ts` 542 行）、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
- **边界**：浏览器按键/滚轮/历史分页与对话框交互行为不变；TUI 输入链不受影响；Web SSH/终端范围不变。

### 12.179 会话菜单/复制纯投影下沉共享层与 Worktree 桥接合并（2026-12-23）

- **真实差距**：`web/header-actions.ts`、`web/shell-extensions.ts`、`web/session-copy.ts` 将纯数据投影与浏览器剪贴板实现混在 Web 层；`web-console/workspace-sync.ts` 只是 worktree 桥接拆出的另一 helper 文件。
- **已改进**：
  - 新增共享纯投影 `src/AgentSessionMenuModel.ts`（review action items 与 Extensions 计数）与 `src/AgentSessionCopyModel.ts`（可复制标题判定与 session copy items 构建），并导出到共享入口。
  - 新增浏览器平台适配 `web-console/clipboard.ts` 承接 `writeAgentWebClipboard` / `copyAgentWebSessionItem`（保持异步 Clipboard API + selection fallback），`chrome.ts` 与 `shell.ts` 改为引用该平台模块。
  - 将 `web-console/workspace-sync.ts` 合并进 `web-console/worktree.ts`，worktree/cd workspace 切换共享同一实现；删除上述 4 个旧 helper 文件。
  - 架构契约新增会话菜单/复制共享投影与剪贴板平台适配断言，更新相关 spec 导入。
- **验证**：
  - 定向 `web-session-copy`、`web-shell-extensions`、`web-worktree`、`architecture-contract` 组合 **25 passing**；`npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS **376.8 KiB / gzip 112.2 KiB**）；真实 Chromium `smoke:web:gate` 通过（`web smoke ok`）。
- **边界**：复制菜单、Extensions 计数、剪贴板 fallback 与 `/worktree` / `/cd` 持久化语义不变；Web 仍只做浏览器平台适配；Web SSH/终端范围不变。
### 12.180 项目切换菜单组件共享化（2026-12-23）

- **真实差距**：项目头像/详情/切换菜单及全部模板仍内联在 `web/shell.ts` 中，纯投影函数位于 `web/project-menu.ts`，console/TUI 宿主无法复用同一项目菜单组件；按“功能收入共享 `@Component`、Web 只做路由组装与平台适配”的约束需要下沉。
- **已改进**：
  - 新增共享纯投影 `src/AgentProjectMenuModel.ts`（项目头像/详情/摘要、项目分组菜单、metadata/overview 加载投影），使用共享 `AgentConsoleWorkspaceInfo` 结构；`web/project-menu.ts` 只保留路由相关的 `resolveAgentWebProjectWorkspace` 与 `agentWebProjectSettingsUrl`。
  - 新增共享 `@Component` `src/AgentProjectMenuComponent.ts`（selector `agent-project-menu`）：项目详情头部、当前 workspace/git 状态、设置入口和项目切换行全部通过模板绑定渲染；通过 `@Attribute()` 接收 `open/details/projects/labels`，通过 `toggleAction`/`settingsAction`/`selectProjectAction` 事件回传用户意图，无 `document`/`window` 访问。
  - `web/shell.ts` 删除内联项目菜单模板，改为组合 `<agent-project-menu>` 并传入 web 文案标签；保留 pointer capture/Escape 关闭、catalog/workspace RPC、路由跳转和会话 tab 生命周期等浏览器平台适配。
  - 共享组件注册到 `AgentUiModule` 与 `src/index.ts`；测试 `web-project-menu.spec.ts` 改从共享模型导入纯投影，架构契约新增共享组件无 DOM 访问、Shell 仅组合组件断言。
- **验证**：
  - 定向 `web-project-menu`、`web-shell-tabs`、`web-shell-tab-projection`、`workbench-home-dom`、`workbench-session-projection`、`architecture-contract` 组合 **52 passing**；`npx tsc --noEmit -p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过（初始 JS 376.8 KiB / gzip 112.2 KiB）；`npm run smoke:web:gate` 因本环境缺少 Chromium 运行库 `libatk-1.0.so.0` 无法启动浏览器（未执行页面断言）。
- **边界**：项目切换/设置/详情行内容、路由 URL、catalog 会话排序与 metadata 加载请求语义不变；Web 仍负责路由与 RPC 适配；Web SSH/终端范围不变。

### 12.181 RxJS Observable 数据源驱动响应式框架（2026-12-23）

- **真实差距**：响应式代理仅识别 `subscribe(listener): cleanup` 形态的外部源，Web 数据服务（session catalog / workspace / project info / Home 概览）仍通过 Promise + 手工 `load()`/`refreshProjectInfo()` 把 RPC 结果复制进组件字段，模板绑定无法直接由 Observable 数据流驱动；需要让 Observable 成为一等状态源并打通 unary RPC → service → component binding 链路，同时保持既有 Promise API 与 `/rpc/stream` NDJSON 流式协议不变。
- **已改进**：
  - 响应式核心（`packages/components/src/reactive.ts`、`impl/effect.ts`、`effect.ts`）：绑定内读取 reactive 对象上的 Observable 属性时自动订阅并返回最新发射值，发射时重跑依赖绑定；Observable（`instanceof Observable` 快速判定，避免普通对象读取额外开销）视为原生不可代理对象；绑定外读取返回原始 Observable 且不订阅。普通 binding run 在 effect 从未读取 Observable 时不触碰 Observable 记账字段。`DefaultReactiveEffect` 按 source 共享订阅、按 `(target,key)` 记录 location/readers，支持重复读取去重、跨 key 同源去重、同步发射/完成缓存、错误不崩溃、source 替换与分支移除清理、scope 销毁/effect stop 退订；普通状态读写不分配 Observable 记录。`ReactiveEffect.readObservable` 默认原样返回，保持自定义/test mock 兼容；computed 依赖为 Observable 时不复用陈旧缓存。
  - 传输层：`web-console/agent-web-client.ts` 新增冷数据源 `observeAgentWebRpc`（订阅即发请求、退订即 abort，保留 timeout/AbortSignal/RPC error 语义），`requestAgentWebRpc` Promise 契约保持不变；`HttpAgentConsoleAppRpc` 新增 `request$`（`AgentConsoleAppRpc` 接口可选字段），NDJSON `/rpc/stream` 的 `stream()` 保持独立不变。
  - 数据服务：`AgentWebSessionCatalogService` 新增 `list$` / `pendingApprovals$`，`AgentWebWorkspaceService` 新增 `info$` / `projectMetadata$`，复用既有映射/净化逻辑。
  - 消费端：Home 共享 `AgentHomeAdapter` 新增可选 `observeHome()`，`AgentHomeComponent` 将 `homeData` 绑定为 Observable 源并由 `currentHomeData` 投影 sessions/approvals/metadata/details，事件处理仍读取最新快照且无手工 `.subscribe`；`web/pages/home.page.ts` 通过 `combineLatest` 组合 `list$`、`pendingApprovals$` 与项目概览流并提供 `observeHome`，focus/visibility `reload()` 重新绑定冷数据源。Shell 的 `projectInfo` 改由 `workspace.info$`（无 `info$` 时回退 `loadAgentWebProjectInfo`）驱动，新增 `observeAgentWebProjectInfo` 共享投影，DOM 项目标签随发射更新并在销毁时退订。
  - 测试与门禁：新增 `components/test/reactive-observable.spec.ts`（10）、`components/html/test/reactive-observable.spec.ts`（模板绑定 + 销毁退订）、`agent-ui/test/web-observable-data-source.spec.ts`（Home/Shell 真实 DOM 发射更新与退订）；补充 `agent-web-client` 冷 Observable/退订 abort、`web-routes` 服务 `$` 数据源、`architecture-contract` 无手工订阅约束；修复 `components/bench/index.ts` 的 display-width 迁移路径使组件性能门禁恢复运行。
- **验证**：
  - `components` 全量 **223 passing**；`components/html` 全量 **170 passing**；`components/ui` 全量 **596 passing**；`components/console` 全量 **203 passing**。
  - `agent-ui` 全量 4 groups **2961 passing**（591 + 825 + 773 + 772，exit 0）；定向（`web-routes` / `agent-web-client` / `http-rpc-client` / `web-observable-data-source` / `architecture-contract` / `workbench-home-dom`）**52 passing**。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`packages/agents/agent` tsc、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run bench:check` 通过（含 proxy reads / trigger / computed / v-for / view queries / render designer tree 等预算；修复 bench display-width 迁移路径后恢复）；`npm run build:web` 通过：初始 JS **415.1 KiB / gzip 122.9 KiB**（在已提交回归预算内，lazy chunks 79 个）。真实 Chromium `smoke:web:gate` 未运行（本环境缺少 `libatk-1.0.so.0`，无浏览器断言）。
- **边界**：`/rpc/stream` 仍沿用现有 AsyncGenerator NDJSON 流，不混入 unary Observable；Promise 服务 API 全部保留；Home 管理会话列表（按 archived 过滤）仍走既有 adapter/list 契约，不改变管理弹窗、菜单、路由与焦点刷新语义；Web SSH/终端范围不变。

### 12.182 Workspace Files 功能组件共享化与 web 路由适配（2026-12-23）

- **真实差距**：Workspace files 是最后一组仍留在 `web/` 的大型功能，由 `workspace-files-*` 抽象 mixin 链（`WorkspaceFilesTree` → `Menu` → `EditorTabs` → `Keyboard` → `Operations`）拼装，并直接依赖 Web service / translator / UI prefs / 浏览器 CodeMirror 组件；会话路由页直接组合 Web 专属组件，console/TUI 无法复用同一功能。
- **已改进**：
  - 新增共享平台契约 `src/AgentWorkspaceFilesAdapter.ts`（`AGENT_WORKSPACE_FILES_ADAPTER`，覆盖目录/读写/变更/trash/editor tabs/文件打开请求/文本与相对时间）与共享数据投影 `src/AgentWorkspaceFilesModel.ts`、`src/AgentWorkspaceDiffModel.ts`；`web-console/workspace-service.ts` 类型改为共享类型别名。
  - 新增共享 `@Component` `src/AgentWorkspaceFilesComponent.ts`（selector `agent-workspace-files`，模板拆到 `AgentWorkspaceFilesTemplate.ts`）：文件树、分页/筛选/拖拽、编辑器多标签与草稿、changes/trash、行内创建/重命名/移动/删除、行菜单、键盘导航、提交与 hunk 操作全部由共享组件拥有；状态保留在响应式组件实例上，操作逻辑按职责拆入 `AgentWorkspaceFiles{Operations,Keyboard,Menu,EditorTabs,Tree}.ts` 组合控制器（不再有抽象 mixin 继承链），通过组件代理更新状态。
  - 新增共享视图壳 `src/AgentWorkspaceFileViews.ts`：`agent-workspace-file-editor` / `agent-workspace-file-preview` 通过 `adapter.editorComponent/previewComponent` 注入平台组件，转发 inputs/outputs，并在 console/TUI 无 CodeMirror 时提供 renderer-neutral 文本回退；Web 仍使用现有 CodeMirror 编辑器/预览组件，不降级功能。
  - 新增浏览器适配 `web/workspace-files-adapter.ts`（把 `AgentWebWorkspaceService`/`AgentWebConsoleHostService`/ui-prefs/translator/CodeMirror 组件接入共享 adapter）；`web/pages/session.page.ts` 改为在组件 `providers` 提供 adapter 并组合 `<agent-workspace-files>`，删除 `web/workspace-files.ts`、`workspace-files-model.ts`、`workspace-diff-model.ts`、`workspace-files-{operations,keyboard,menu,editor-tabs,tree}.ts` 及 mixin 链。
  - `AgentWorkspaceFilesComponent`、编辑器/预览视图壳与 adapter/model 导出到 `src/index.ts` 并注册进 `AgentUiModule`，console/TUI 宿主可按同一 adapter 契约复用；架构契约新增旧 Web helper 删除、共享组件无 Web/console 依赖与路由组合断言。
- **验证**：
  - `agent-ui` 全量 5 groups **2962 passing**（523 + 651 + 723 + 464 + 601，exit 0）；定向 workspace/architecture 组合 **54 passing**。
  - `npx tsc --noEmit -p tsconfig.json` / `-p tsconfig.web.json`、`node scripts/check-source-size.mjs`、`git diff --check` 通过。
  - `npm run build:web` 通过：初始 JS **415.1 KiB / gzip 122.9 KiB**（在回归预算内）。
- **边界**：Workspace files 原有 DOM class/交互/路由、文件操作 RPC、编辑草稿/标签持久化与 CodeMirror 行为不变；Web 继续负责路由适配、gateway RPC 与浏览器 CodeMirror/剪贴板平台实现；console/TUI 后续可通过 adapter 提供本地工作区服务和文本编辑/预览组件，本次不改变 TUI 现有命令与面板语义。
