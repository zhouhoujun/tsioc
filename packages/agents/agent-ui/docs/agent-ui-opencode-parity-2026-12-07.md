# agent-ui × OpenCode 2.4.3 对照分析与整改切片（2026-12-07）

> 本文接续 `agent-ui-opencode-parity-plan-2026-12.md`（§12 已完成 A–E 大部分内容），
> 只记录**新一轮源码对照的结论**与**尚未落地的差距**，不重复已完成项。
> 对比对象：`~/workspace/opencode`（v2.4.3，Solid + OpenTUI + Kobalte/Tailwind4）。

## 1. 对照结论

OpenCode 值得借鉴的是**单一数据契约 + 可组合外壳**；agent-ui 的优势是**双端共享渲染层 + 真实响应式代理**。
两者都不适合整体移植：OpenCode 的 Web/TUI 合计约 37 万行、依赖 Solid 编译期响应式与自有后端契约；
agent-ui 的 `@tsdi/components` 是运行时代理式渲染，二者组件模型不兼容。

正确的对齐方式：**在共享层补齐“能力”，由 TUI/Web 适配层决定“布局”**，而不是复制 OpenCode 组件。

## 2. OpenCode 2.4.3 的真实优缺点

### 优点（可借鉴）

1. **行级 reconcile + 尾部挂载**：`routes/session/rows.ts` 以 `rowKey` 复用行，
   `mount-budget.ts` 只挂 40 行 + 60 行回填，滚动向上按块加载历史；流式更新不重建整棵树。
2. **统一 Select 外壳**：`ui/dialog-select.tsx`（1009 行）被所有选择器复用，
   模糊过滤、分组、footer 提示、布局后滚动到底、`ref` API 统一。
3. **命令注册表驱动三处**：`context/keymap.tsx` 的 command 同时提供 keybind、`slash`、`palette`，
   `/` 菜单、Ctrl+P、footer 提示不会漂移。
4. **语义化主题 token**：`packages/theme/src/tui` 的 `text.action.primary.{hovered,focused,disabled}`、
   `background.raised.{base,high,max}`、`diff.*`、`syntax.*`，支持 per-surface 重解析与 `system` 主题
   （从终端 ANSI 调色板生成，而不是硬编码深色）。
5. **session tab 是模型而非样式**：`session-tabs-model.ts` 纯函数 + per-tab 滚动锚点、草稿、
   分组展开、`busy/! /?`/未读状态、最近关闭栈。
6. **slot/plugin 组合**：`prompt.footer`、`sidebar.content`、`app` 等 slot 让 footer 指标、
   todos、MCP、diff viewer 不侵入 shell。
7. **审批/提问接管 composer**：权限弹窗直接渲染 `PatchDiff`，问题表单支持 select/boolean/multiselect。

### 缺点（不要照搬）

1. **巨型文件**：session route 4088 行、prompt 2099 行、session-tabs 1791 行。
2. **~30 层 provider 嵌套**，组件行为依赖 provider 顺序；UI 与传输层耦合在 context 里。
3. **两套 TUI**（完整 Solid 版 + `mini/*` native scrollback 版），同一交互改两遍。
4. **主 TUI 没有 native scrollback**，历史只能靠回填，和本项目的 `scrollback` 布局预期不同。
5. **布局常量分散**（60/88/116、42、40、`height/4`…），响应式靠散落的宽度判断。
6. **new-designs 分支**长期并存，header/footer/dialog 有两套渲染路径。

## 3. 当前 agent-ui 的真实优缺点

### 优点（必须保留）

1. **双端共享投影与模板**：`AgentConsoleMessageTemplates.ts` + `AgentConsoleMessageProjection.ts` 同时供
   TUI 与 Web 使用；`scrollback`/`viewport` 由 `AgentConsoleTranscriptLayout` 策略收敛。
2. **响应式代理是唯一更新通道**：模板绑定即监听器，业务无需 `subscribe/notify`。
3. **已经具备 OpenCode 式基础件**：命令注册表（116 命令 / 36 精选）、Ctrl+P palette、
   共享 settings center、review 面板与行级评论、`tab-bar`、`hover-card`、`split-button`、
   `progress-circle`、自定义主题 JSON、真实浏览器 smoke gate（16 张基线）。
4. **i18n 完整**（en/zh 通知、面板、web），且文案不硬编码。
5. **真实双端验证链**：JSDOM 组件测试 + PTY 测试 + Chromium smoke。

### 缺点（本轮要解决）

1. **外壳组合度不足**：Web 只有 header tab，没有 OpenCode 的“tab rail / 可调整分栏 / 右侧 rail”；
   会话页 Review 固定 560px、文件抽屉固定 340px，不能拖动。
2. **tab 状态只覆盖当前会话**：`AgentConsoleSessionTabsSource.activeStateMark()` 对其他打开 tab
   不显示 busy/permission/question/未读，和 OpenCode 的 per-session 状态有差距。
3. **TUI 没有右侧信息栏**：todos/context/MCP/limits 仍靠 `/threadplan`、`/status` 或消息流展示。
4. **Web 数据服务重复**：`session-catalog.ts`、`workspace-service.ts`、`teams-data.ts`、`header.js`
   各自手写 RPC/fetch，缺少统一 client 层。
5. **长会话渲染成本未知**：没有 OpenCode 的尾部挂载/虚拟化；viewport 折叠只减少显示行，不减少挂载。
6. **视觉门禁有伪缺陷**：smoke 用 Playwright 默认 `#ff00ff` 遮罩 `.home-session-age`，
   基线里留下品红方块（用户已注意），看起来像渲染 bug。
7. **Web footer meta 残留孤立标签**：宽屏下 header 已展示 model/tokens/context，
   footer 只隐藏其余字段而保留 workspace，导致输入框右下方出现孤立的 `ws3`。

## 4. 差距矩阵

### 4.1 TUI

| 领域 | OpenCode 2.4.3 | agent-ui 现状 | 结论 | 优先级 |
| --- | --- | --- | --- | --- |
| 会话右侧栏 | 42 列 sidebar：context/files、limits、MCP、todos、footer | S4 已落地共享侧栏数据源 + TUI 40 列 dock | 已完成 | — |
| tab 注意力 | busy / `!` permission / `?` question / unread 光点 | S3 已按 session 订阅状态事件（TUI/Web 共用） | 已完成 | — |
| 长会话性能 | 40 行尾部挂载 + 60 行回填 | 延迟绑定合并 + 历史页增量投影/keyed 行复用 + TUI 视口窗口化 + Web 转录窗口化（80 条挂载）已落地 | 已完成 | — |
| 纵向 tab | 可拖拽竖向 rail（42 列，最大 72） | TUI 保留顶部横向 tab（有意差异）；Web 提供可选左侧 rail | Web 已完成；TUI 保持顶部 | — |
| 系统主题 | 从终端 ANSI 生成 `system` | S8 已由终端调色板派生 `system` | 已完成 | — |
| 内联 diff | edit/patch 行内 `PatchDiff`，split/unified | S5 已共享语义行内 diff | 已完成 | — |
| 审批 diff | 权限弹窗直接渲染补丁 | `edit_file`/`apply_patch` 审批弹窗已渲染有界 diff 预览 | 已完成 | — |
| Composer 编辑 | `input.undo` / `input.redo`（Ctrl+Z / Ctrl+Shift+Z） | Ctrl+Z / Ctrl+Y 撤销/重做草稿（含粘贴占位符恢复）；Web 保留 textarea 原生 undo | 已完成（见 S12） | — |

> 说明：agent-ui 的菜单/对话框按本项目 AGENTS 约定锚定在输入框上方（overlay），
> 不改成 OpenCode 的居中 modal；这是**有意的产品差异**，不在对齐范围。

### 4.2 Web

| 领域 | OpenCode 2.4.3 | agent-ui 现状 | 结论 | 优先级 |
| --- | --- | --- | --- | --- |
| 分栏 | chat + 可调 Review side panel + bottom pane | S2 已支持拖拽 + 按 workspace 持久化 | 已完成 | — |
| tab | 横向/纵向 rail、每 tab 状态、最近关闭 | S3 每 tab 状态/未读；S10 可选左侧可拖拽 rail（默认顶部）；S13 拖拽重排并持久化；S14 双击内联重命名；S15 右键关闭/关闭其他/关闭右侧；S16 最近关闭栈与快捷键重开；S17 Alt+] / Alt+[ / Alt+1..9 切 tab | 已完成 | — |
| Home | 项目头像、会话搜索、注意力聚合 | 已做头像/hover/signals | 已完成，保持 | — |
| 评审 | 文件树 + unified/split + 行评论 | 已做 unified/split + 行评论 | 已完成，保持 | — |
| 消息渲染 | worker markdown + 虚拟化 | 共享 console 行 + Web 转录窗口化（尾部 80 条挂载，边缘 20 条换窗） | 已完成（见 S9） | — |
| Composer | chips、粘贴压缩、队列 dock、limit | 队列 chip/dock、粘贴压缩（≥3 行或 >150 字符折叠为 `[Pasted ~N lines]`，发送/排队时展开）、Web 图片附件缩略图已落地；limit 由上下文环覆盖 | 已完成；provider 级 limit chip 为 OpenCode Console 专属 | — |
| 数据层 | 单一 client + resource cache | S7 已收敛到 `agent-web-client` | 已完成 | — |
| 主题 | 47 个主题 + 语义 token | 5 + 自定义 JSON + CSS 变量 + `system` 映射 | 已完成 | — |

## 5. 本轮已确认的可见缺陷

1. **品红方块（基线伪缺陷）**：`scripts/web-smoke.mjs` 的 `mask` 使用 Playwright 默认
   `#FF00FF`；`home-*.png` 中 x≈1268–1294、y≈316/370/429 的纯品红像素就是遮罩。
   修复：显式 `maskColor` 与默认深色背景一致，并清理既有基线像素。
2. **孤立 `ws3`**：宽屏（≥901px）规则把 footer meta 的 model/tokens/context/status 全部
   `display:none`，但保留 `.composer-meta-workspace` 与 `.composer-meta-spacer`，
   结果 workspace 被推到输入框右下方单独显示。修复：宽屏下同时隐藏 spacer 与
   workspace 标签，footer 只保留 notice；位置信息由 header 面包屑与项目详情菜单承担。
   若后续 S2 右栏提供 `dir:branch`，再在那里恢复更完整的 location 展示。
3. **Review/文件抽屉固定宽度**：窄屏只能整体隐藏，无法按用户偏好调整。

## 6. 整改切片（按顺序）

### S1（本轮）：视觉门禁与 composer footer 收敛

- `web-smoke.mjs`：显式遮罩色，避免基线出现伪缺陷；补注释说明原因。
- `web/console.css`：宽屏 footer meta 只保留通知；不再出现孤立 `ws3`（位置信息由 header/项目菜单承担）。
- 验收：`home-*.png` 无纯品红像素；`session-1440/1024` 中 composer 下方无孤立标签；
  `npm run smoke:web:gate` 通过；基线按真实变化更新。

> **已落地（2026-12-07）**：`maskColor` 固定为默认深色背景 `#0b0f14`，5 张 home 基线重生成后
> 纯品红像素为 0；宽屏 footer meta 隐藏 spacer 与 workspace，`ws3` 消失。
> 真实 Chromium（本机 Playwright Chromium + 补装 atk/atspi 运行库）跑 `smoke:web:gate` 通过。
> 说明：settings-1024/1440 基线因本机 Chromium 渲染差异一并归一化，图像内容人工核对无变化。

### S2：Web 会话右栏（P0）

- `review-panel` 与 `workspace-files` 共用 `agent-web-side-panel` 容器，同一时刻只展示一个面板；后续 context/todos 可接入同一容器。
- 共享 `resize-handle`（已有）实现宽度拖拽，按 workspace + panel 持久化到 `settings.store`；
- ≤900px 不显示拖拽分隔线；Review 覆盖会话区域，文件面板在 ≤720px 覆盖输入区上方，保留输入框可达性。
- 验收：320/390 无横向溢出；宽屏真实拖拽后 Gateway 确认保存；重新加载工作区时读取其独立宽度；Review 关闭后会话列恢复占用可用空间。

### S3：跨会话 tab 注意力（P1，双端）

- 复用 gateway 的 session 状态/审批/问题事件，写入 per-session 摘要（不伪造）；
- `AgentConsoleSessionTabsSource` 对其他 tab 输出 `running/blocked/error/unread`；Web shell 与 TUI 共用状态规则和指示组件。
- Gateway 对开放会话复用一条 SSE 连接，逐会话校验访问权限，仅传标签所需的状态字段；本地 TUI 直接消费运行时事件。
- 验收：后台会话运行/等待审批时，非当前 tab 显示状态；切回后清除 unread。

### S4：TUI 右侧信息栏（P1）

- Web 与 TUI 共用 `AgentConsoleSidebar`：展示当前会话待办、引用及近期提及的文件、MCP 工具激活数和模型上下文用量。待办保持会话作用域；`/threadplan` 仍单独提供线程汇总。
- TUI 在视窗模式下宽度 ≥110 列且会话存在待办/引用文件/MCP 内容时显示 40 列侧栏（空会话不占位），可用 `/sidebar` 切换；原生滚屏模式不占用侧栏空间。语义标签（`aside` 等）按块级容器渲染，侧栏内边距、段落间距与 Web drawer 共用同一套语义类。
- Web 从会话菜单或 `/sidebar` 打开，复用 S2 的右栏；手机上停在输入区上方。

> **已落地（2026-12-08）**：运行时在审批创建时从完整工具输入生成有界 diff（`edit_file` 的 old/new、`apply_patch` 的 minidiff），经 approval 事件/`approval.list` 传给 UI；审批弹窗复用 inline-diff 的行模型与 tone，最多 6 行，超出显示 `…`；非文件审批保持原有命令/路径摘要。TUI 与 Web 共用同一模板和样式，外发 webhook 不携带 diff。

### S5：行内 diff（P1，双端）

- `edit_file` / `apply_patch` 成功后，Web 和 TUI 复用 Review 的文件分段与行类型，在工具消息下展示 diff；运行时在脱敏后生成有上限的预览，旧会话可从工具结果恢复预览。
- 默认显示四行，包含文件名与增删统计；可展开有限预览，删除行保留删除线。失败或拒绝的调用不展示为已写入的变更，原始工具输出仍可通过事件检查器查看。
- 真实 PTY 覆盖执行补丁、显示四行预览和鼠标展开；真实 Chromium 覆盖历史回放、删除线和展开／折叠。

### S6：长会话性能（P1，先测后改）

- `npm run smoke:long-session`（在 agent-ui 包目录运行）启动隔离 Gateway，导入 240 条含 Markdown 表格与代码块的消息，用 Chromium 和真实 PTY `attach` 分别打开同一会话并滚动。`LONG_SESSION_MESSAGES=<n>` 可调整消息数，`LONG_SESSION_SKIP_PTY=1` 只跑浏览器侧；浏览器侧同时验证能否滚动到最早一条，达不到即失败。Web 采集浏览器动画帧间隔与 JS 堆，TUI 采集从滚轮写入到可见内容变化的延迟与客户端 RSS；两种延迟和内存指标口径不同。
- 本机两次基线：Web（1440×900）打开至尾部消息可见分别用时 5.9、10.3 s，初始均挂载 40 行，滚动采样分别为 95、97 帧，帧间隔 p95 为 16.8、16.7 ms，JS 堆分别为 87.5 → 83.6、78.5 → 86.6 MiB。TUI（100×32）打开至尾部消息和输入提示可见分别用时 6.5、11.5 s；每次记录 24 次滚轮输入，延迟 p50 为 4.1、9.8 ms，p95 为 550.0、764.6 ms，最大值为 1281.4、1707.3 ms。客户端 RSS 分别为 547.7 → 663.9、548.1 → 665.0 MiB，包含源码启动和转译开销。
- Web 初始挂载已限制在 40 行，两次样本的滚动帧间隔都接近 60 Hz。TUI 两次均出现明显的滚动长尾。
- TUI 分段计时：同一 240 条消息的诊断运行中，重复出现的慢帧多数在 `renderToTuiLayout` 花费 108–139 ms，布局完成到提交终端输出通常只需 1–2 ms；该次滚动未请求更早的历史页。个别滚轮输入仍耗时 448–842 ms，且横跨多个重绘，现有计时还不能把输入后的全部等待都归因于单次布局。
- 分别试测了缩小样式缓存键、单帧样式缓存和消除换行中的重复宽度计算；同一 PTY 基准未显示稳定收益，均未保留。后续应先定位布局调用栈和每次输入触发的重绘次数，再用同一入口验证收益。
- 测量口径修正：每次滚轮输入前先排空上一帧的剩余 PTY 输出，等待 25 ms 无新输出。等待不计入本次延迟。按新口径，两次各记录 24 次输入，p50 为 112.9、124.3 ms，p95 为 402.2、419.3 ms，最大值为 908.6、823.9 ms。新旧口径的数据不可直接作性能对比。同期 Web 帧间隔 p95 为 16.8、16.7 ms。
- 本轮修复：`TuiRenderer` 缓存整帧布局，仅在树/样式未变化、宽度相同、焦点未移动（composer 光标属于布局输出）且没有 CSS 动画推进时复用；`ConsoleNode` 的全局 mutation epoch 在任何写入后使快照失效。判定不使用“变化来源/未变面板”，批量更新与节点替换都会重新布局。快照行数组与绘制帧分离，hover reveal 的就地改写不会污染下一帧。PTY 基准同时输出冷启动第一轮与历史页加载完成后的第二轮。
- 优化后同入口两次测量：冷启动第一轮（含首次上滚触发的历史页加载）p50 为 6.9、3.6 ms，p95 为 392.1、366.3 ms，最大 908.9、845.5 ms；历史页加载完成后的第二轮 p50 为 4.3、5.6 ms，p95 为 8.4、14.9 ms，最大 8.8、15.6 ms。第一轮的高 p95 来自首次上滚时加载历史页引起的 3 次全量重建（每次约 130–200 ms），不是滚动重绘。Web 帧间隔 p95 仍为 16.8 ms，客户端 RSS 为 616.6、609.0 MiB。
- **后续诊断修正（2026-12-08）**：同一真实 Chromium + PTY 入口复测，TUI 冷轮 p50/p95/max 为 9.6/364.2/765.2 ms，热轮为 4.5/13.5/16.2 ms；Web 帧间隔 p95 为 16.7 ms。临时诊断记录到多次 126–166 ms 的布局重建，但 `loadOlderSessionMessages` 未进入实际加载分支，因此上面把慢帧归因于历史分页的结论尚未证实。应进一步关联启动后的状态写入与布局重建，再针对真实原因优化；不要以提前加载更多历史页代替证据。临时埋点已移除。
- **追加状态写入诊断**：另一轮真实 PTY 冷轮 p50/p95/max 为 3.6/348.9/938.1 ms，热轮为 4.2/13.2/19.2 ms；Web 帧间隔 p95 为 16.7 ms。消息集合在启动阶段从 0 更新到初始 50 条，之后五次布局重建期间没有再次调用 `setMessagesInState`；因此不能把这些重建视为分页合并。首次离开跟随状态会使 `AgentConsoleMessageListPanels.visibleMessages` 从尾部窗口扩展为完整的已加载转录，是需要验证的相关路径；尚未证明它解释全部重建。临时栈与计时埋点均已移除，未保留未经验证的性能改动。
- **跟随状态诊断**：再次实测冷轮 p50/p95/max 为 6.3/567.7/1534.5 ms、热轮为 3.6/5.6/7.3 ms；Web 帧间隔 p95 为 16.8 ms。采样显示首个布局完成后 `transcriptFollowing` 从 true 变为 false，此时已加载消息仍为 50 条；之后出现四次全布局，行数依次为 366、386、456、456。该时序支持继续检查离开跟随后的窗口扩展，但行数多次变化的具体原因仍需追踪，不能认定全部由窗口扩展造成。临时诊断代码已移除。
- **节点变更采样**：真实 PTY 冷轮 p50/p95/max 为 3.8/361.2/793.9 ms、热轮为 4.2/12.0/15.6 ms；Web 帧间隔 p95 为 16.8 ms。首次离开跟随后的重建伴随 Markdown 行与 token 子树大量变更，后续两次布局前仍分别有约 2090 次 Markdown 行节点变更和 1035 次 token 节点变更；最后一次仅有少量 token 变更。采样按节点 `notifyChanged` 原始调用计数，不等同独立消息数或组件数。下一步应追踪声明式子组件异步创建和提交的任务边界，不能仅凭计数改变渲染或延迟流式内容。临时埋点已移除。
- **已修复（2026-12-08）**：真实原因不是分页，而是模板元素工厂把绑定延迟到微任务（`compiler-fns.ts` 的 `Promise.resolve().then`）。首次上滚离开跟随后，转录窗口扩展会新建一批消息与行视图，每波延迟绑定完成都会触发一次整帧布局；长会话因此出现 3–5 次 130–200 ms 重建。修复引入 `deferred-render` 计数：延迟绑定入队时递增、应用完成时递减；`TuiTerminalSurface` 在仍有待应用绑定时不绘制，等绑定清空后只画一帧（不缓存/跳过任何面板，仍是完整重绘）。同一真实 Chromium + PTY 入口三次复测：冷轮 p95 为 6.6/15.9/13.1 ms（此前 345–567 ms），max 为 879/788/804 ms（仅一次窗口扩展的绑定+布局工作），热轮 p95 为 8.7/12.0/12.9 ms；重建次数由 5 次降为 2 次（首帧 + 扩展后一帧）。`components/console` 新增回归用例：嵌套 `v-for` + 子组件扩展在有修复时只绘制 1 帧，移除修复后稳定收到 2 帧（旧实现失败、修复后通过）。Web 不受影响（DOM renderer 不等待该计数，帧间隔 p95 仍为 16.8 ms）；components 206、common 545、console 195、html 155、xml 120、json 141、agent-ui 875 passing，`bench:check`、`tsc`（components/console/agent-ui）、`source-size`、`build:web`、`smoke:web:gate` 通过。
- **多页历史测量（2026-12-08）**：`long_session_pty.py` 在冷/热轮后追加 `deepHistoryScroll`（最多 400 次上滚、持续到最早一页加载），采样会跨越多页加载，因为 prepend 会保持可见阅读行、画面可能直到下一次滚动才变化。240 条消息的基线：冷轮 p95 9.9/12.2/11.4 ms、max 1026.7/1269.9/1072.0 ms；热轮 p95 6.4/5.2/10.2 ms；deep 轮 p50 3.7/3.3/6.2 ms、p95 8.9/7.3/20.7 ms、max 14.1/3135.8/3472.0 ms，客户端 RSS 714.8/878.4/1299.6 MiB。分段诊断：每页 RPC 仅 8–30 ms，`mergeMessagesPageInState` 同步合并 445–1051 ms（随已加载消息数增长），随后的整帧布局 322–574 ms；长尾来自整段数组替换触发的全量行绑定/挂载，而非滚动重绘。
- **已保留（2026-12-08，历史页增量投影）**：先前的投影复用单独无效，是因为消息行 `v-for` 缺少稳定 key，预置历史时所有行索引变化仍会全量重绑定。最终组合为：① `AgentConsoleMessageItemsProjection` 按消息 id 对齐缓存，预置页只重新投影新页与首个旧行；② 消息行 `v-for` 增加 `trackBy="messageId"`，keyed 视图复用不变行。真实 PTY 同一入口的分段计时：每页合并从 412/708/1000/1031 ms 降到 **154/86/157/72 ms**，每页重新投影从 100–240 条降到 51 条；deep max 4480.6 → 2763.3/3234.9 ms、客户端 RSS 1282.5 → 1038.9/841.4 MiB；冷轮 p95 9.3/9.4/22.0 ms、max 658.8 ms。新增 `message-items-projection` 回归：旧实现（无对齐/无 trackBy）两个用例稳定失败，修复后通过。另：历史页大小 50→25 单页合并 408→282 ms，但页数翻倍且 deep max 仍约 4.3 s，未保留。另修正既有用例 `menu navigation re-renders only the menu panel`：它此前在无状态变化时命中整帧缓存、从未触发 menu 渲染（HEAD 上同样失败），现先执行真实菜单导航再断言 dirty 面板重绘。agent-ui 全量 872 passing（5 groups）、`tsc-agent-ui`、`source-size`、`build:web`、`smoke:web:gate` 通过。

### S7：数据层收敛（P1）

- 页头、会话目录、工作区服务、Teams 和侧栏偏好共用 `web-console/agent-web-client.ts`，统一 JSON-RPC 请求、错误提示、超时和取消；配对与流式会话沿用各自的传输。
- 命令面板在查询变化、关闭或销毁时取消旧搜索。页头使用同一客户端的独立构建产物，纳入 PWA 预缓存。
- 已通过 Web 构建、RPC／页头／PWA 专项测试和真实 Chromium 的工作台回归。配对链接兑换由页头专项测试覆盖。

### S8：`system` 主题（P2）

- `/theme system` 保存 `system` 偏好，并复用现有深浅主题。TUI 启动时从 `COLORFGBG` 的 ANSI／xterm 背景索引推断深浅；无有效提示时回退深色。自定义终端调色板可能与标准索引颜色不同。
- Web 跟随 `prefers-color-scheme` 的变化，通过 `data-agent-theme="system"` 和实际深浅标记复用现有主题变量。
- 已在真实 Chromium 验证系统外观切换和刷新恢复偏好，并在真实 PTY 验证浅色背景提示与无效提示回退。

### S9：消息虚拟化/按行懒解析（P1，TUI 已落地）

- **已量测基线**：240 条富 Markdown 会话、100×32 PTY。历史页 RPC 8–30 ms；合并（含增量投影/keyed 复用）154/86/157/72 ms；随后整帧布局仍随已加载行数增长（322–574 ms/页）。deep 轮 max 2763–3475 ms（单次采样可能跨多页，prepend 保持阅读行因而画面延迟变化）。
- **已落地（2026-12-08，TUI viewport）**：消息数 >120 且非跟随/非选择/非详情/非 timeline、非 Web、viewport 布局时，只挂载 160 条窗口；到达窗口上/下边缘 8 行时按 40 条换窗。向上换窗同时从底部丢弃同数量消息，阅读距离减去已渲染的丢弃行数；向下换窗落到扩展后的窗口底部（原本已在 8 行边缘内）。窗口起点随 tab UI 快照保存/恢复；`/messages`、消息详情与焦点状态自动退回完整转录，恢复后重新按阅读位置取窗。`scrollback` 与浏览器 DOM 保持全量。控制器在查询消息面板前先判断状态，短会话滚轮不增加面板查询。
- **确定性验收**：新增 `history-paging-long-session`（真实 TUI surface + 真实 paging，1000 条、19 页）。旧实现第二用例稳定挂载 1000 条失败；实现后两用例通过：每页最多 2 帧（loading + merge）、任意时刻挂载 ≤200 条、窗口顶部为 `h0`、底部为 `h999`、可从尾部回到历史再走到窗口顶部。
- **真实 PTY**：冷轮 p50/p95/max 4.2/15.3/551.2 ms，热轮 6.2/14.2/17.3 ms；deep 轮 p50/p95/max 3.4/15.9/2945.3 ms；RSS 559.7 → 1149.4 MiB（含 240 条会话与多次采样，波动较大）。deep 基准仍可能因 prepend 保阅读行而把多页合并到一个样本，因此窗口换边主要以上述确定性 spec 验收。
- **约束**：不得用“未变面板/脏节点”跳过重绘（AGENTS 明确禁止）；不得用定时器或手动 `render()`；滚动/选择/跳转仍以真实数据驱动；`scrollback` 保持 native scrollback 全量历史。
- **非焦点跳转**：目标在窗口外时，面板先按消息 id 把窗口移到目标附近；`TuiTerminalSurface.queueViewportRow` 在下一帧布局完成后落到目标行，避免用旧布局的滚动范围定位。`history-paging-long-session` 新增用例：窗口在尾部时直接跳转 `h0`，验证窗口移到 0 且终端输出包含最早消息。
- **Web 跟随状态（2026-12-08 修复）**：浏览器此前没有把原生滚动位置同步回共享 follow 状态（`surfaceAccessor.isViewportFollowing` 缺失），`transcriptFollowing` 恒为 `true`，长会话始终只挂载尾部 40 条；向上滚动虽会触发历史分页，但新页被尾部窗口挡住，用户无法回看更早消息。现在 `DomTranscriptFollower` 在 follow 状态变化时通知宿主（`onScrollStateChange`），Web 据此调用 `syncTranscriptFollowing()`；真实 Chromium 验证 240 条会话上滚到最早一条只用了 4 次滚轮，1000 条用 19 次。
- **Web 转录窗口化（2026-12-08 落地）**：`transcript-window.ts` 在 Web 离开跟随时挂载尾部 80 条、到边缘 20 条换窗，并用阅读行锚点跨重绘保持滚动位置；长会话探针断言挂载行数有界且最早消息可达。窗口底部不等于转录底部，因此 follow 边界仍由 `DomTranscriptFollower` 决定。
- **后续**：`scrollback` 下的历史跳转仍走原有全量路径。
- **纵向 rail**：已按 Web-only 切片落地（见 S10）；TUI 继续使用顶部横向 tab。

### S10：Web 可选纵向会话 tab rail（P2）

- **默认保持顶部 tab**：16 张视觉基线不变；`ui.json` 的 `sessionTabs: { placement: 'top'|'left', width, openSessionIds }` 按 workspace 持久化（`~/.tsdi-agent/ui.json`，经 gateway `settings.store.get/set` 的白名单 patch，不写浏览器 localStorage）。宽度默认 232，范围 180–420。开放会话列表同样保存在 `openSessionIds`，恢复时先读 workspace store 再投影，避免刷新回落到目录首条；localStorage 仅保留配对 token 等会话级凭据。
- **交互**：会话菜单提供「移到左侧栏 / 移回顶部」；rail 复用同一组 tab 按钮、状态点、未读/运行标记、关闭 `✕` 与 `+`，作为 `aria-orientation="vertical"` 的 tablist 停靠在控制台左侧；拖拽右缘或键盘调整宽度，提交时写入 workspace 偏好。
- **窄屏回退**：≤900px 时 CSS 强制 rail 隐藏并恢复顶部条，无需 JS 宽度轮询，也不改变滚动/时间线。
- **实现说明**：模板的 `[attr.x]` / `:attr.x` 绑定现在写入真实 DOM/console attribute（此前只写元素属性，`aria-*`、`title`、`data-*` 对 CSS/AT 不可见）；rail 与顶部 tab 的 `aria-label`、`data-tabs-rail` 均使用 attribute 绑定。null/undefined 会移除 attribute，`false`/`true` 按字符串写入。
- **验收**：真实 Chromium gate 验证 rail 停靠、顶部条隐藏、宽度拖拽前后变化、刷新后恢复、390px 窄屏回退；JSDOM 覆盖偏好归一化/加载/保存与 shell 状态切换。

### S11：Composer 大段粘贴压缩（P2，TUI + Web 共用）

- **行为**：粘贴内容规范化行尾后，行数 ≥3 或长度 >150 时，草稿只保留内联占位符 `[Pasted ~N lines]`（i18n `agent.message.pastedText`，en/zh），原文保存在会话状态的 `pastedTextParts`；发送、排队、多行/ shell 草稿与 pending question 答案提交时按占位符出现顺序展开，并清理已消费片段。
- **小粘贴保持原样**：≤2 行且 ≤150 字符仍逐字进入草稿，现有 TUI 2 行粘贴测试不变；`/`、`!` 开头的文本不压缩，命令仍按原样执行。
- **编辑一致性**：删除/改写占位符后片段立即失效；同一行数占位符重复出现时按草稿顺序展开，粘贴到已有占位符之前也能保持顺序。再次粘贴相同内容到占位符末尾会直接展开该占位符（OpenCode 行为），不会生成第二个占位符。
- **平台接入**：TUI 在 bracketed paste 分支压缩（`AgentConsoleTerminalInputController`）；Web 不拦截 `paste` 事件（文件粘贴仍由附件层处理），而是在 `AgentConsoleInputPanel.onInput` 中 diff 输入前后值检测插入并压缩。
- **验收**：TUI 真实输入管线（`ui-input-regression.spec.ts`）覆盖大粘贴折叠 + Enter 提交展开；Web JSDOM 覆盖输入事件、选择替换、重复占位符顺序、队列与 pending question 展开；两处在旧实现上均先失败后通过。

### S12：Composer 草稿撤销/重做（P2，TUI）

- **行为**：TUI 草稿支持 Ctrl+Z 撤销、Ctrl+Y 重做（OpenCode `input.undo` / `input.redo` 的终端对应键；kitty/modifyOtherKeys 下 Ctrl+Shift+Z 同样重做）。每次键入、粘贴、退格、删除词/整行前记录快照；撤销/重做后光标回到快照位置。浏览器 textarea 继续使用原生 undo/redo，不被共享键盘路由截获。
- **粘贴联动**：快照同时保存 `pastedTextParts`，撤销大段粘贴会恢复占位符之前的草稿并清空片段，重做则恢复占位符及其全文；发送、排队、多行草稿、pending question 答案提交与会话切换时清空历史，避免跨草稿/跨 tab 误撤销。
- **边界**：设置中心、项目设置、输入锁定或阻塞型 focus 层打开时 Ctrl+Z/Ctrl+Y 不作用于主草稿；空历史时按键落回普通输入路由。
- **验收**：真实 TUI 输入管线覆盖普通文本撤销/重做与大段粘贴撤销/重做（含片段恢复）；旧实现上两条用例均失败，实现后通过。

### S13：Web 会话 tab 拖拽重排（P2）

- **行为**：顶部 tab 条与左侧 rail 都支持 HTML5 拖拽重排；拖动中的 tab 半透明，落点 tab 显示虚线高亮。重排后立即写入当前 workspace 的开放 tab 顺序，刷新后保持。
- **边界**：拖拽从关闭按钮 `✕` 开始时直接取消，不误触关闭；拖到自身不改变顺序、不写存储；浏览器原生点击切换仍保持。
- **实现**：重排/持久化逻辑放在 `web/shell-tabs.ts`（`startWebShellTabDrag` / `overWebShellTabDrag` / `dropWebShellTab` / `endWebShellTabDrag`），shell 只保留薄事件转发；`openTab`/`createTab` 同步下沉到同一模块以控制组件体量。
- **验收**：JSDOM 覆盖重排顺序、持久化回调、自身/关闭按钮拖拽 no-op；真实 Chromium gate 覆盖创建第二个 tab、拖拽换序、刷新后顺序保持（旧 shell 上该检查失败）。

### S14：Web 会话 tab 双击内联重命名（P2）

- **行为**：双击顶部 tab 或 rail tab 标题进入内联编辑，Enter 保存、Esc 取消；保存经 `session.set_title` 写入 gateway，刷新后标题保持。空标题或失败时保留原名并提示（i18n `renameFailed`）。
- **边界**：重命名只影响该 tab/session 标题，不改变路由、拖拽顺序或未读状态；编辑框使用 `autofocus`，点击输入框不会触发表签切换。
- **实现**：`renameWebShellTab` 放在 `web/shell-tabs.ts`；目录刷新抽取为 `refreshWebShellTabs`，避免 shell 组件超出 600 行预算。
- **验收**：JSDOM 覆盖标题保存、空白拒绝与 RPC 失败回滚；真实 Chromium gate 在独立上下文新建 throwaway session，双击重命名并在刷新后断言标题保持（移除双击绑定时该检查失败）。

### S15：Web 会话 tab 右键菜单（P2）

- **行为**：顶部 tab 与 rail tab 右键打开上下文菜单，提供「重命名 / 关闭 / 关闭其他 / 关闭右侧」，与 TUI 共享 tab-bar 的批量关闭能力一致；点击页面其他位置关闭菜单。
- **边界**：关闭非活动 tab 不改变路由；关闭活动 tab 后按现有规则切到相邻打开 tab；「关闭右侧」按当前 strip 顺序计算。
- **实现**：打开/分派逻辑在 `web/shell-tabs.ts`（`openWebShellTabContext` / `runWebShellTabContext` / `closeWebShellTabs`），shell 只保留薄事件转发；菜单样式复用 Web 面板变量。
- **验收**：JSDOM 覆盖菜单坐标、三个关闭范围与菜单关闭；真实 Chromium gate 在隔离上下文右键新 tab，断言四个菜单项并执行「关闭其他」后只剩一个 tab。

### S16：Web 最近关闭 tab 与快捷键重开（P2）

- **行为**：关闭顶部/rail tab 时记录到最近关闭栈（最多 10 个，按时间顺序）；`Alt+Shift+T`（以及非浏览器保留环境下的 `Ctrl+Shift+T`）重开最近一个仍存在的 session。TUI 仍用 `Ctrl+Shift+T`。
- **边界**：重开已打开 tab 只切换过去，不重复添加；session 已被删除/归档时跳过栈中条目；空栈提示 `noClosedTabs`。
- **实现**：`closeWebShellTab`、`rememberClosedWebShellTab`、`reopenClosedWebShellTab` 位于 `web/shell-tabs.ts`；shell 关闭方法保持薄转发，`handleKeydown` 只做快捷键分派。
- **验收**：JSDOM 覆盖关闭入栈、重开恢复顺序、已删除 session 跳过；真实 Chromium gate 在「关闭其他」后按 `Alt+Shift+T` 断言 tab 数恢复为 2。

### S17：Web 会话 tab 键盘切换（P2）

- **行为**：捕获阶段响应 `Alt+]` / `Alt+[` 循环切换会话 tab，`Alt+1..9` 按位置直达；与 TUI 的 tab 导航别名一致，浏览器保留的 `Ctrl+Tab` 不再作为依赖。
- **边界**：`Alt` + 其他修饰键（Ctrl/Meta）不触发；单 tab 时循环为 no-op；切换只改当前路由/tab，不改变开放顺序。
- **实现**：`cycleWebShellTab` / `selectWebShellTabIndex` / `handleWebShellTabShortcut` 位于 `web/shell-tabs.ts`，shell 的全局 keydown 只调用一次分派。
- **验收**：JSDOM 覆盖循环、按位置选择、越界与修饰键拒绝；真实 Chromium gate 用 `Alt+]` 断言 active tab 发生变化。

## 7. 验证与提交纪律

- 每个切片先加失败用例/真实断言，再实现；不把“能编译”当完成。
- 可见 Web 变化必须跑 `npm run smoke:web:gate`；涉及共享组件时同时跑
  `components`、`components/ui`、`components/html`、`components/console`。
- TUI 交互变化必须跑真实 PTY 用例；主题/侧栏需覆盖窄终端。
- 基线只在明确 fixture/视觉变化后更新，并与代码同提交说明原因。
- 现有未提交的用户改动不得覆盖或顺手提交。

## 8. 非目标

- 不移植 Solid/OpenTUI/Kobalte；不复制 OpenCode 品牌与配色。
- 不把菜单/对话框改成居中 modal（与 AGENTS 的 overlay 约定冲突）。
- 不为了“对齐”删除现有 TUI `/review`、`scrollback`、审批快捷键等功能。
- 不在没有真实测量数据时引入缓存、脏节点追踪或定时刷新。
