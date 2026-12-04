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
- `packages/components/html` / `components/common`（如需共享组件）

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
- 受影响包运行 agent-ui 测试；按影响范围回归 components/common/html/console；运行 `tsc`、`build:web`、source-size 和 `git diff --check`。
- 视觉基线只在固定 gateway、固定数据和稳定浏览器环境下更新；缺基线或环境不稳定时报告为未完成，不强行接入 CI。

### 11.3 数据、安全与兼容性门槛

- 项目数据不得跨 workspace、project、principal 或 session 泄漏；默认 workspace 的 diff 不得冒充任意项目的 diff。
- 新增 RPC 必须有服务端权限检查、输入校验、错误可诊断文案和对应 gateway 测试；Web 不能绕过 gateway 直接读私有文件或使用 localStorage 持久化 workspace 设置。
- 所有新状态遵循 Proxy 响应式体系：不增加 `subscribe/listeners/notify`，列表结构变化使用整体替换，不用定时器轮询。
- 用户可见文案走 i18n；设置项必须是真实可生效的能力，暂不支持的项显示范围/原因/后续方案，不显示可点击但无效的开关。
- 任何共享 components、agent-ui、TUI 或 Web renderer 改动都必须保留现有功能，并按影响范围进行双端回归。

### 11.4 当前状态与下一步

- **已实现（待最终真实浏览器复验）**：
  - Home 两栏布局、面板 header/滚动条调整、`graphite` 主题、实验性截图比较脚本。
  - 项目详情菜单：读取 `workspace.info` 的真实 workspace 路径、Git 可用性、分支、修改文件数；非 Git 工作区与未知项目明确显示不可用。
  - 项目元数据：`workspace.project.get/set` 持久化到 `<workspace>/.tsdi-agent/project.json`，服务端校验名称/颜色/图标/启动脚本并限制长度。
  - workspace 作用域：`workspace.info|project.get|project.set` 接受可选 `workspace`，仅当落在 gateway 允许的 roots 内才生效，避免读取其它项目数据；Web 从当前会话 workspace 传入，TUI `/project` 使用当前 workspace。
  - 项目设置页 `/settings/project`（带 `workspace` 参数）与 TUI `/project info|settings|set` 共用同一组 RPC 和共享元数据类型 `AgentConsoleProjectMetadata`。
  - 320px 窄屏抽屉改为 overlay，避让 composer。
- **未完成**：
  - 项目设置的真实浏览器端到端验证（保存、刷新恢复、多 workspace 切换、非 Git 与非允许路径报错）。
  - 启动脚本仅是持久化文本，尚未接入受控执行/信任流程，UI 已注明作用域，不能宣称可执行。
  - header 的实时 status/token/context 仍取自 composer meta，尚未并入统一 header 视觉。
  - TUI 设置交互仍是命令式（非共享表单组件），共享的是数据模型与 RPC，不是同一套渲染组件。
- **下一步**：W5 真实浏览器与 PTY 回归；随后再评估是否把项目设置表单抽成 `components/common` 共享组件，供 TUI 与 Web 同时渲染。

> 说明：本轮曾把“已通过 TypeScript/构建”误表述为功能完成；以此节为准，未跑真实浏览器/PTY 的项仍视为未完成。
