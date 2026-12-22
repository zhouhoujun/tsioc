# AGENT.md

## 架构约束（必须遵守，2026-08 用户确认）

### 1. Components 是响应式框架（全框架通用，含 `@tsdi/components`、`@tsdi/components/console` 及 consumers 如 `agents/agent-ui`）

`@packages/components/`（`@tsdi/components`）是**基于 ES `Proxy` 的响应式框架**（`src/reactive.ts` + `src/impl/effect.ts`）：组件实例、通过模板绑定传给子组件的对象（`:prop` / `[prop]`，绑定字段用 `@Attribute()` 声明）、DI 共享状态，以及它们读取到的嵌套普通对象/数组都会被懒包装成 proxy。

**模板/页面绑定就是监听器**：插值 `{{expr}}`、属性绑定 `:prop` / `[prop]`、属性值内插值（`class="tone-{{tone}}"`）、双向 `v-model`、事件 `@click` / `@click="pick(item.id)"`、结构指令 `v-if` / `v-else-if` / `v-else` / `v-show` / `v-for`（`item in items`、`(item, index) in items`、`let item of items`）/ `v-switch` + `v-case` + `v-default`、对象展开 `v-bind`、事件表 `v-on`、子组件 `:attr` / `@event`（由 `@Attribute` 声明）、`@Computed`，全部在 `effect.run` 内求值并登记依赖；`@event` 处理函数里直接写状态即可，写入会触发其它绑定，不需要额外通知。**任何对象属性变化**都会自动重跑对应绑定并刷新 DOM/TUI，包括：

- 直接赋值 / 删除：`obj.x = v`、`state.count++`、`delete obj.x`
- 深层字段：`state.settings.theme = 'dark'`（嵌套对象在读取时已懒代理）
- 数组元素/字段：`arr[i] = v`、`items[i].text = 'done'`（读取过该索引/字段的绑定会重跑，含 `v-for` 项内容）
- 整体替换：`state.messages = [...]`、`state.session = other`

**数组结构性修改不会触发列表刷新**：`push` / `pop` / `shift` / `unshift` / `splice` / `sort` / `reverse` 保持同一引用，`v-for` 只订阅集合属性、`{{items.length}}` 也不会重跑。列表增删/重排必须**整体替换引用**（`state.messages = [...state.messages, msg]`、`state.items = state.items.filter(...)`），这是 agent-ui 的现有写法，禁止改成原地 `push` 后期待界面刷新。

因此业务数据变化驱动界面更新，**不需要手动触发更新**。新增状态只需要"声明字段 + 模板绑定"，数据 → 界面的链路只有这一条。

**禁止的错误用法（已多次重复踩坑，必须避免）**：

- 禁止为状态同步恢复 `subscribe()` / `listeners` / `notify()` / `emit('change')` 手写订阅广播；proxy 层已统一负责依赖收集与触发（`AgentConsoleSessionState` 中此类机制已删除，不得加回）。
- 禁止 `forceUpdate()` / 手动调用 `render()` / 手动重设节点内容来"让界面刷新"；绑定会自己重跑。
- 禁止用 `setInterval` / `setTimeout` 轮询数据变化或定时刷新界面（动画与实时计时只能用共享 `AnimationClock`，见下）。
- 禁止为了触发更新而做无意义拷贝（`JSON.parse(JSON.stringify(state))`、每帧重建对象）；对象字段直接改代理对象即可，只有列表增删/重排才需要替换数组引用。值相等（`===`）的写入会被短路，不会触发更新。
- 禁止用 `push` / `splice` / `sort` 等原地修改列表后期待 `v-for` 刷新（见上，必须替换引用）。
- **禁止用回调链代替事件/状态**：跨组件、跨模块的“某事已发生”必须表达为共享响应式状态字段或已有事件/数据源，由绑定/effect 自动响应；不得为同步一次事件反复新增、串联 `onXxxAction` 回调，也不得用定时器/微任务轮询等待另一模块就绪（例如路由先写 `settingsPageOpen = true`，由组件在状态可见时自行消费并打开）。已有回调仅作为既有集成边界保留，不得继续扩展成事件总线。
- `Date` / `Map` / `Set` / `WeakMap` / `WeakSet` / `Promise` **不会被代理**（`isNative`），原地修改（如 `map.set()`、`date.setTime()`）不会触发更新；必须整体替换引用（`state.byId = new Map(state.byId)`）。
- `@NoReactive` 只用于确实不应建立依赖的成员；普通状态不要标记，否则绑定不会跟随变化。

调试"绑定不更新"时的检查顺序：① 读取是否发生在绑定 `effect.run` 内（模板内联表达式 / 绑定属性）；② 对象是否被代理（`isReactive`，或属原生类型/`@NoReactive`）；③ 写入是否是同一引用且值相等（被短路），或是否用了 `push/splice` 原地改列表；④ 是否有代码在 proxy 之外操作了 raw target（把 raw 对象缓存到别处直接改）；⑤ 组件的绑定属性名是否与 `@Attribute()` 声明（或 alias）一致。

动画与实时计时属于时间状态，允许由 components 通用层的共享生命周期时钟驱动。

- 更新链路：属性 set → `effect.trigger` → 绑定重跑 → `textContent` setter（值短路，`components/console/src/console.ts:246`）→ `notifyChanged` → `CHANGE_EVENT` 冒泡到 root → `requestRender`（微任务合并）。
- **禁止业务组件、agent-ui 或平台适配层各自用 `setInterval`/`setTimeout` 刷新界面**；动画与 elapsed-time 统一订阅 `@tsdi/components` 的共享生命周期时钟，首个订阅启动、最后一个订阅停止，并在 directive/application 销毁时清理。
- 动画与实时计时必须由真实时钟持续推进，DOM 与 TUI 共用 components 通用实现；测试必须验证无其他业务数据变化时也会推进，不得用手动调用内部 `render()` 代替用户可见行为验收。
- **禁止以优化、重构、性能或架构整改为由删除、关闭、降级或改变已有用户功能**。如果既有功能与架构规则发生冲突，必须先保留功能并向用户说明冲突、询问取舍；不得自行删除功能后把降级行为改写成测试预期。
- **禁止布局层"脏节点追踪"跳过未变面板**：响应式更新会替换节点（旧节点在渲染前离树，parentNode 链断裂）且同帧批量变更多个面板，基于变化源复用的缓存会误判并输出陈旧界面，违反"数据变化驱动界面更新"契约（P63 曾尝试，2 个 agent-ui 测试回归，已回退）。
- **默认布局为视窗模式（`viewport`）**：消息窗口按终端高度占满全屏，长工具输出/事件与中间长正文默认折叠为一行摘要（可点击/Enter 展开），最终回答保持展开；`/tui [fullscreen|scrollback]`（`/layout` 为隐藏别名，仍可手动执行）可切换并持久化到 workspace 设置（旧持久化值 `stream` 视为 `scrollback`、`dynamic` 视为 `viewport` 兼容别名）；运行时切换必须重启终端 surface，真实进出备用屏（fullscreen）或原生滚屏（scrollback），不得只换布局算法。
- **菜单/对话框在两种布局中都是 overlay**：`viewport` 与 `scrollback` 下命令/确认/帮助等菜单都是输入框上方的浮动面板，底边对齐输入区；二级菜单与一级菜单同底边（高度不同时向上增长），超高菜单可覆盖 footer 但不得裁剪内容。`scrollback` 仍使用原生滚屏，浮层只绘制在当前可见屏幕窗口内、覆盖输入区上方的转录行，不得向流中插入额外行、不得压缩时间线内容。`/` 建议菜单同样遵循，并且必须作为 `dialog` overlay 浮动框渲染（opencode 风格，与输入区同宽、贴输入框上方），不得占用 footer 行、不得压缩时间线内容。
- **视窗顶部 session tabs**：viewport 模式顶部固定一行会话 tab（参考新版 opencode），只显示当前项目/工作区的会话名；默认恢复上次退出时记录的开放集合（`settings.json` 的 `openSessionIds`），当前会话有 active 标记，尾部 `+` 创建新会话；tab 条行为/样式与 `/web` 对齐：选中 tab 使用背景块 + 加粗 + 亮色（不再只用字体颜色），所有 tab 都预留关闭按钮（web 悬停显示，TUI 常显可点击 `✕`；`tabCloseOnHover=false` 可退回仅选中显示），关闭当前 tab 切到相邻开放 tab，关闭最后一个 tab 新建会话；tab 名称使用 session 主题/标题，禁止回退显示 session id；tab/`+`/`✕` 支持鼠标点击，且不随 transcript 滚动。**每个 tab 等同完整的 agent TUI**：拥有独立的消息线、滚动位置、输入草稿与附件、消息选中/详情视图；切换 tab 时不得显示/继承上一个 tab 的 transcript 或滚动位置，首次打开（`+`/新会话）从最新消息开始跟随，切回已有 tab 恢复它自己的滚动距离与草稿。关闭 tab 时丢弃其 UI 快照。scrollback 模式不显示这行 tab。通用 tab 条实现下沉到 `@tsdi/components/ui` 的 `tab-bar`，agent-ui 只通过数据源（`TAB_BAR_SOURCE`）提供会话与主题；tab 标题距左边缘、`+` 按钮左侧使用一个字符宽度的空白，不得用额外 margin/padding 制造间距。
- **可点击区域的鼠标 hover**：TUI 启用 any-motion mouse tracking；指向 tab、按钮、命令/消息行、`+ Thought · …` 等可点击区域时必须有 hover 反馈，并优先使用共享 `AnimationClock` 做渐变（tab 与 `✕` 关闭按钮同样适用），移出后恢复，不能静默无反馈。嵌套点击目标必须按真实列偏移命中；重复文本（如多个 `✕`）不得都映射到第一个出现位置。
- **`/` 菜单只展示精选命令**：默认只列 36 个常用公开命令（不再铺开 70+ 全量命令与别名）；其余命令仍可输入执行并出现在 `/help` 分组全量目录，输入 `/` 后的前缀（如 `/sea`、`/to`）才搜索全量目录。精选集与全量目录必须分离，不能因菜单精简导致命令无法识别或 `/help` 丢项。
- **输入框模式徽标**：plan/vim/yolo/queued 等徽标显示在输入框下方的 meta/status 行（如 `0 tokens · auto-approve`），不得塞进输入 prompt 导致出现 `> · auto-approve Ask code or files` 这种不专业顺序；TUI 与 web console 共用同一顺序。
- **视窗内的历史滚动**：鼠标滚轮或 PageUp/PageDown 在视窗内滚动查看历史消息，而不是被新消息顶掉；向上滚动暂停自动跟随并提示「N 条新消息」，滚到底或 Esc 恢复跟随。输入框 ↑/↓ 始终优先回忆输入历史，即使已滚到 viewport 边界也不得切到消息选择。鼠标滚轮只能滚动 viewport，不得回退到消息选择/焦点（不得出现 `up/down move pg jump...` 提示或改变消息选中颜色）；只有无 viewport 能力的宿主才回退到消息导航。布局差异收敛在 `AgentConsoleTranscriptLayout` 策略中，由平台适配层（TUI/DOM）分别适配滚轮/翻页路由；`scrollback`（旧名 `stream`）仍使用 native scrollback 处理历史。
- **职责分层（状态只承载数据）**：`AgentConsoleSessionState` 只保留数据字段与平凡 setter/getter，不再挂布局/平台行为；转录滚动策略在 `AgentConsoleTranscriptLayout`（agent-ui 抽象），纯选择/滚动导航在 `AgentConsoleTranscriptNavigation`；平台差异各自适配——TUI 由 `components/console` 的 `scrollViewport` 选项 + surface 生命周期钩子决定是否保留 surface 滚动区，DOM 由 `web-console` 适配滚动条/滚轮。
- **`scrollback` 布局（旧名 `stream`）全程使用 native scrollback**（含 turn 运行中的流式内容），仅在显式切换为 `scrollback` 时启用；此时多轮对话历史不得按视口高度裁剪。
- `/diff` 与 `/review` 只展示用户改动；agent 自己的 `.tsdi-agent/`（settings、command-output-history、tool-output）不得进入文件列表与 diff。
- 长回复在 native scrollback（`scrollback`）下不得向上移动超过终端视口高度，不得重复绘制或覆盖视口外历史。
- 用户消息与最终回答由整个动态模板容器提供纵向 padding，禁止给正文每行重复添加上下 padding；最终回答不显示 assistant `•` role label（Working 状态点只属于执行状态）。

### 2. 跨平台（agent-ui 需同时运行于浏览器与命令行窗口 TUI）

- 渲染/动画改动必须在 `@tsdi/components`、`@tsdi/components/console` 通用层落地，不得只在 agent-ui 侧 hack。
- 浏览器端走 `ConsoleRenderer`（DOM），命令行端走 `TuiRenderer` + `TuiTerminalSurface`；两平台共用同一实现。
- **`agent-ui/src/` 不得直接引用 `@tsdi/components/console` 或 node 库**（`node:` 模块、`process`、`Buffer`、`fs`、`__dirname` 等）；console 相关的类型和函数统一从 `@tsdi/agent-ui/console` 引入，由各平台适配层提供实现。
- `components/console` 与 agents 库**不得直接引用 node API**（`node:` 模块、`process`、`Buffer`、`fs`、`__dirname` 等）；需要环境信息时用全局守卫（如 `(globalThis as { process?: ... }).process`）访问。
- `components/ui` 是 renderer-neutral 公共层，只能依赖 components 核心，不得反向引用 `components/html` 或 `components/console`。
- `components/html` 与 `components/console` 是并列平台 renderer，禁止互相引用、互相模拟或把一端兼容逻辑塞入另一端。
- **平台差异通过语义和 skin 分层**：共享 message/timeline 模板在 agent-ui 输出稳定语义（`data-template-kind`、`data-semantic-kind`、`data-code`、`data-table` 等），TUI 由 `components/console` 绘制，浏览器由 `agent-ui/web-console` + `web/console.css` 绘制；浏览器 Markdown 使用 `AgentConsoleWebMarkdownComponent` 渲染原生表格/代码块并复用共享 syntax tokens 做高亮，TUI 继续使用终端网格/代码行；不得为浏览器复制一套时间线解析/投影逻辑，也不得让 TUI 承担浏览器卡片布局。抽象组件通过 DI token（如 `AGENT_CONSOLE_MARKDOWN_COMPONENT`）由宿主统一提供，renderer/panel 不得直接 import Web 组件或每次渲染判断平台；通用 Markdown table/code 语义组件放在 `components/ui`，HTML/console renderer 只负责各自布局差异。对话框基础 shell（title/body/hint/close）放在 `components/ui`，agent-ui 只提供内容与输出事件，滚动/重绘由 console/html renderer 负责。
- **设置界面分层**：TUI console 的设置使用 composer 锚定对话框（`settingsCenterOpen`）；浏览器 `/settings` 是路由页面（`settingsPageOpen` + `data-settings-surface="page"`），在 shell header/tabs/breadcrumb 下方占据 routed surface，不得用 `position: fixed` 全屏模态或遮罩盖住外壳。两端共享同一 settings schema/state 与持久化 RPC。固定选项的设置行（`kind: 'select'`：language/activity/transcriptWindow/pagerSize 等）在浏览器渲染原生 `<select>` 并直接应用，不得先关闭页面再叠一个终端选择框；布尔设置行（`kind: 'toggle'`：vim/thinking/yolo/queueMode/raw/timestamps/steer 等）两端都渲染开关并直接应用，不得渲染 `Change` 按钮。同一行在终端仍保留原 picker（`apply`），不得为 Web 改动删除终端选择行为。
- **Web skin 必须跟随主题**：浏览器适配层把当前 console theme 名镜像到根节点/document（`data-theme` / `data-agent-theme`），`web/console.css` 为 light/solarized/high-contrast 等主题各自定义 Web 专用变量与完整颜色覆盖；不得把 Web 端固定成 dark 配色，也不得用硬编码颜色覆盖用户主题。
- `agent-ui/src` 是平台无关 UI 层，不得直接引用 `@tsdi/components/html` 或 `@tsdi/components/console`。
- `agent-ui/console` 只连接 agent-ui 与 `components/console`；`agent-ui/web-console` 只连接 agent-ui 与 `components/html`，两个适配层禁止互相引用。
- console 能力统一从 `@tsdi/agent-ui/console` 暴露，Web 能力从 `@tsdi/agent-ui/web-console` 暴露，由 CLI、browser、desktop、VS Code 等宿主选择对应适配。
- 不复制 Codex/opencode 品牌或配色，只参考其信息架构、稳定 identity、状态层级和交互原则。

### 3. 响应式代理机制（`@tsdi/components/src/reactive.ts` + `impl/effect.ts`）

**组件实例封装**
- `ComponentRefImpl.createInstance` 用 `reactive(instance, injector.get(ReactiveEffect), computeds)` 把组件实例包成 proxy；`DefaultReactiveEffect` 由 `ComponentsModule` 提供，组件/指令注入器沿用父级实例（`createInjector` 在 `injector.has(ReactiveEffect)` 时直接 `setValue(injector.get(ReactiveEffect))`），**同一组件树/应用默认共享同一个 effect 与 depsMap**；只有找不到祖先 effect 的节点才新建一个。
- 组件属性对象（如 `sessionState`、嵌套对象）在**读取时**经 get trap 懒封装：`canReactive(res)` 通过则 `reactive(res, effect)` 包成嵌套 proxy；函数属性原样返回（非 native 不 bind）。
- `proxyCache` 按 **raw 对象 + effect** 复用 proxy（`WeakMap<target, WeakMap<effect, proxy>>`）：同一 raw 对象可被多个 Application/root 使用，每个 effect 拥有自己的 proxy 与依赖；写入通过 `targetEffects` 通知所有仍活跃的 effect。`getReactiveProxy(target, effect)` 取指定 effect 的 proxy（无 effect 时回退最近创建的 proxy）。`REACT_FlAG`（`Symbol('__REACT')`，不可枚举、不可配置）定义在 **raw target** 上，`isReactive`/`canReactive` 仍按 raw target 判断。

**依赖追踪（DefaultReactiveEffect）**
- 绑定更新在 `effect.run(fn)` 内读取状态：`run` 维护 `activeEffects` 集合与 `runningDepth`；`track(target, key)` 在 `activeEffects` 为空时直接返回，否则把 `activeEffects` 中的**绑定函数**注册进 `depsMap[target][key]`。
- `trigger(target, key)` 执行 `depsMap[target][key]` 中所有绑定函数（同一 effect 内跨组件同样生效）；`run` 最外层结束时冲刷 `pendingEffects`。
- `batchReactiveUpdates(fn)` 把 `fn` 内的多次写入合并为一轮绑定重跑（tab 切换等整屏替换场景使用）。
- **视图依赖作用域**：每个 embedded view 创建独立 `ReactiveScope`，绑定函数登记到该 scope；`EmbeddedViewRefImpl.destroy()` 调用 `scope.dispose()`，只删除本视图注册的依赖，禁止再让销毁视图的绑定留在 `depsMap`。
- **分支依赖清理**：每次绑定运行在函数自身上记录本次读取的 `(target,key)`；运行结束后移除该分支不再读取的依赖。绑定抛错时恢复旧依赖并合并本次已读依赖，保证后续写入仍能重试。
- **调度**：默认同步重跑；可通过 `REACTIVE_EFFECT_OPTIONS = { schedule: 'microtask' }` 让 application 的依赖在微任务合并执行，状态读取仍立即生效。`QueryList.changes` 同样合并到微任务，但列表内容立即可读。

**外部事件源（可选，不是状态同步机制）**
- 仅当被读取的对象自身实现了 `subscribe(listener)`（外部事件源/服务），get trap 才为每个 effect 建立订阅（`subscribableEffects`：`WeakMap<target, WeakMap<effect, unsubscribe>>`），外部通知时 `trigger(target, SUBSCRIBABLE_NOTIFY)` 重跑绑定；普通对象/数组**不需要也不应该**再实现订阅。
- **禁止恢复 `state.subscribe()` / `listeners` / `notify()` / `batch()` 作为业务状态同步机制**：依赖收集与触发由 proxy 层统一承担，`AgentConsoleSessionState` 中的这些成员已删除。

**调试要点**
- 绑定不更新排查：① 读取是否经 proxy 且在绑定 `effect.run` 内（`track` 在 `activeEffects` 非空时才登记）；② `isReactive` 是否为 true（原生类型、`@NoReactive`、raw 对象被直接改都不会触发）；③ 写入值是否与旧值 `===` 相等（被短路）；④ 是否把 raw 对象缓存到 proxy 之外直接修改。
- `[TRIGGER-DEBUG]` 等调试 log 不得留在 `effect.ts` 等核心文件。

**核心热路径性能纪律（2026-09 用户确认，必守）**

`reactive.ts` 的 get/set trap 与 `impl/effect.ts` 的 `track`/`trigger`/`run` 是全框架复用度最高的热路径。**禁止**在其中新增任何"每次读/写都执行"的开销：

- 禁止 per-read / per-write 的 WeakMap/Map **缓存与查表**（曾加过的 `isNoReactiveProperty` 结果缓存、集合索引等，实测无收益，已移除）。
- 禁止 per-read 的**原型链遍历**与 symbol 查找。
- 禁止 per-get 的 `Array.find` **线性扫描**；若确有 `computeds` 等元数据，必须在 `reactive()` 建立时预建 `Map<string|symbol, ...>` 索引，get 内 O(1) 取用。
- `track` 在 `activeEffects.size === 0` 时必须**直接返回**，不得分配 `depsMap` 的 Map/Set 条目（无运行中 effect 时读取不可能成为依赖）。
- `run`/`trigger` 保持最小：用数值计数器 `runningDepth` 判断是否最外层，**不得**每次 run 维护额外 `Set`；`pendingEffects` 为空时不得进入 flush 分支；`trigger` 内联判定，避免额外 `schedule()` 调用。

**禁止死机制 / 逃生口**
- 不得引入**只有测试在用、生产零调用**的逃生口装饰器或分支。任何机制必须有真实生产调用点，否则连同其测试一起删除。
- 判据：`grep` 生产代码（排除 `test`/`dist`）无调用即为死代码。
- `@NoReactive` 是**受支持的机制**（不让成员/类的读取建立依赖）：用 IoC 的 `createDecorator` 创建（同 `@Computed`/`@Attribute`，ClassRef 元数据），支持属性/`get`/`set`/方法/类的标记；`reactive()` 建立 proxy 时用 `getClassRef(ctor).getDefines(NoReactive)` **读一次**：成员标记闭包成一个 key `Set`（get trap 只做一次 `Set.has`），类级标记直接不代理。**禁止**给 `reactive()` 增加 noReactive 参数，**禁止** per-read 的原型链/类查找。

**性能改动的验证纪律**
- 必须对**真实路径**（真实 TUI、真实流式 turn）实测 CPU / 帧更新 / socket 积压后才算有效；**禁止**仅凭单测耗时或代码推测宣布"优化"。
- 未经实测提升的改动不得保留（本项目已多次因"先加缓存/加判断"，实测无收益后被回退）。

**收尾纪律**
- 临时诊断 instrumentation（trigger 计数、`[TURN-TRACE]` 等）**不得**进入提交，也不得留在 `reactive.ts`/`effect.ts`/`DefaultAgentRuntime.ts` 等核心文件。

### 3.1 视图查询、引用、投影与容器（2026-11 用户确认）

**查询索引**
- 每个 host/embedded view 拥有独立 `ViewQueryIndex`（`src/impl/query-index.ts`）：本地 `#ref`、组件/指令 ref 按视图作用域索引；嵌套结构视图作为子 index 挂在父 index 下。禁止恢复“全局 first-wins localRef”作为 ViewChild 数据源。
- 同名 `#ref` 在索引中保留全部节点（文档顺序）；`@ViewChild` 取首个，`@ViewChildren` 取全部。组件边界通过 node 归属与 boundary 隔离：父组件 `ViewChild` 不得看到子组件模板内部 ref，子组件 ContentChild 不得泄漏到父视图。
- 没有 view/content 查询的组件不创建索引（`queryEnabled`）；`ViewChild` 使用 `queryFirstByName`/`queryFirstByType` 首匹配，禁止为第一个命中收集全部 v-for 行。
- 查询结果在结构变化后的微任务中更新（`ComponentRefImpl.scheduleViewChildResolve` / `scheduleContentResolve`）；测试断言结构变化后的 ViewChild/ContentChild 必须 await 微任务。QueryList 内容立即可读，`changes` 每微任务最多通知一次；组件销毁时必须清空 QueryList 并 `complete()` changes，销毁后的 reset 不得再通知。
- 新增查询能力必须落到 `ViewQueryIndex`/`ViewContainerRef` 已有路径，不得在模板绑定里做全树 `findNodeByLocalRef` 或每次查询遍历 DOM。

**@ViewChild / @ViewChildren / @ContentChild / @ContentChildren**
- `read` 支持 `ElementRef`、`TemplateRef`、`ComponentRef`、`DirectiveRef`、`ViewContainerRef` 以及 provider token；未指定 `read` 时组件/指令类型返回实例，普通元素回退 `ElementRef`。
- 支持 `static: true`（初始解析后冻结；首次未命中允许下一次结构变化补值）与 `required: true`（未命中抛可诊断错误）。ContentChild/ContentChildren/ViewChildren 的 `required` 同样必须抛错。
- 组件类型 DI 注入统一返回实例；需要 Ref 时显式注入 `ComponentRef`/`DirectiveRef`。
- 投影内容查询基于 `PROJECTION_NODES`，不进入子组件模板作用域；内容结构变化必须刷新 ContentChild/ContentChildren。
- QueryList 属性必须保持同一实例（`changes` 订阅不能因刷新丢失），不得每次查询新建 QueryList。

**投影 `<v-content>`**
- 支持 `<v-content>` / `<ng-content>`；多个 outlet 先注册、host view 创建后统一 flush，按 `slot` → `select`（CSS/属性）→ 默认 outlet 顺序分发，默认 outlet 接收剩余内容。重复 outlet selector 每个 host 只告警一次，首个匹配 outlet 生效。
- 投影节点必须保留在 `PROJECTION_NODES` 中，移动 DOM 后 ContentChild 查询仍可用；不得为投影渲染清空该数组。
- HTML 使用原生 `matches`；Console 的 `matches` 支持 tag/class/attribute、逗号列表以及后代（`a b`）/子代（`a > b`）组合，新增 Console selector 能力必须在 `components/console` 通用层实现，不得在 agent-ui 兜底。
- 根级 `v-if`/`v-for` 与多根模板通过编译期根节点替换（`rootStructuralContainers`）支持；不得要求用户给子组件模板额外包一层根节点。

**ViewContainerRef / ContainerRef**
- `ViewContainerRefImpl` 必须维护 `viewIndex` Map，`indexOf` O(1)；`insert`/`remove`/`move`/`detach`/`reattach` 必须同步更新索引、`views` 数组与 DOM 顺序。`move` 必须先移除再按移除后的顺序重算 nextSibling。容器还必须同步子视图查询索引顺序（`reorderChildren`）：ViewChildren 顺序随 move/insert 变化，detach 时移出查询、reattach 时恢复。
- `createComponent` 必须 clamp 过期 index、在容器销毁或 render 失败时销毁 ComponentRef；成功渲染后必须 `attachComponent` 并把动态组件登记到所属 `ViewQueryIndex`（支持 `ref?: string` 供字符串 ViewChild/ViewChildren），插入/移除时刷新 ViewChild/ViewChildren。`detach` 不销毁视图与 scope，`reattach` 复用。
- 声明式子组件 `render()` Promise 必须登记到父 injector 的 render task，父 render 在查询/AfterViewInit 前 await；子组件失败必须 reject `Application.run`，不得成为 unhandled rejection。
- `ContainerRef` 是 `ViewContainerRef` 的公共别名；ViewChild read token 必须可用。

**v-for / 属性**
- 默认 index trackBy：尾部增删、连续中间增删走增量；等长重排/分散修改原地更新行字段。自定义 `trackBy` 必须按身份复用并重排容器；`trackBy` 普通属性必须写入指令 setter。
- 普通（无 `:`/`@`/`v-` 前缀）`@Attribute` 属性按属性名或 kebab-case 写入 setter；框架前缀属性继续走各自绑定语义。
- 任何查询/投影/容器改动必须保持已有 ViewChild/ContentChild/v-for/WorkspaceLayout 行为，不得用“跳过未变面板”规避。

**性能与门禁**
- 查询索引仅在声明查询的组件启用；`npm run bench` 覆盖 proxy/get、computed、v-for、ViewChild/ViewChildren。`npm run bench:check` 或 `RUN_COMPONENTS_BENCH=1 bash scripts/agents-gate.sh components-bench` 必须通过。
- 新增查询/投影基准时必须保持预算；不得用单测耗时替代真实 TUI/agent-ui 路径验证。

### 4. 代码体量与单一职责（ratchet 必守，2026-09 用户确认）

针对"逻辑已抽出、类却持续膨胀"的巨型文件（如 `agent-ui/src/AgentConsoleComponent.ts` 8000+ 行），以下为强制规则：

- **行数门槛（ratchet）**：`scripts/check-source-size.mjs` 检查 `packages/agents/**`（排除 `test`/`dist`/`lib`，上限 600 行）与 `packages/components/ui/**`（上限 700 行），`scripts/source-size-baseline.json` 记录现存超额文件。**已入基线的文件只允许下降；未入基线的新文件按对应目录上限执行**。统一 gate 的 `source-size` 阶段必须通过——任何让基线文件增长、或新增超限文件的提交都算失败。
- **单一职责 / 禁止 god-object**：`agent-ui/src/AgentConsoleComponent.ts` 是 TUI 组合根与 facade，**不得再往其中新增业务逻辑**。新增 console 能力必须落到既有模块（`AgentConsoleCommandHandlers`、`AgentConsoleCodingTaskHandlers`、`AgentConsolePanels`、`AgentConsoleMessageRenderers`、`AgentConsoleSessionService` 等）或新建的 `AgentConsole*Controller`。
- **命令处理用注册表**：新增 `/command` **不得再往单体 `switch` 里加 `case`**；统一走命令注册表，实现放进 handler 模块。
- **抽取纪律**：抽取时必须保持用户可见行为与测试不变（交叉引用第 1 条"禁止降级功能"）；每降低一个文件体量，**在同一提交内下调其 baseline**。
- **约定拆解顺序**：P4 命令注册表 → P3 Turn/Input 控制器（`submit`/`consumeStream*`/`runTurnStream`/键处理）→ P2 诊断/导出/附件/语音控制器 → P1 纯函数（`format*`/媒体 IO）。目标：`AgentConsoleComponent.ts` < 1500 行。
- **验证命令**：`node scripts/check-source-size.mjs` 或 `bash scripts/agents-gate.sh source-size`；改动 agent-ui 后按"测试方式"全量回归。

### 5. 会话主线与时间线

- 用户请求是 turn 的视觉锚点；最终回答独立于 thought、tool、command 和 lifecycle event。
- 生命周期事件属于 `event`，不能替换、合并或升级为最终结论。
- 同一事实默认只出现一次；tool 生命周期按稳定 key 原地归并。
- **plan/todos 属于单个 session（每个 tab 独立）**：任何会话（新建、`+`、`/new <id>`、`--session`、显式恢复/切换）都只能显示自己的 plan/todos，禁止按项目把兄弟会话的 Todos 合并进来；项目级只聚合 coding tasks 等其它产物。`/threadplan` 是显式请求的线程级聚合视图，不得作为默认刷新行为。
- 事件主线只展示动作、对象、状态和必要摘要；raw payload、stdout/stderr、stack、diff 进入 inspector。
- 事件只展示总耗时：后端 `durationMs` 优先，否则按稳定 identity 配对开始/结束时间。
- execution 轨道紧凑；running/blocked/error 保持较高权重，completed 降噪；错误根因和最终回答不能被折叠吞掉。
- 用户消息和最终回答由整个动态模板容器提供纵向 padding，禁止给正文每行重复添加上下 padding。
- 最终回答不显示 assistant `•` role label；Working 状态点只属于执行状态。
- 长回复在 native scrollback（`scrollback`）下不得向上移动超过终端视口高度，不得重复绘制或覆盖视口外历史。
- **Markdown 渲染契约**：表格/代码块/行内样式必须在 `agents/agent-ui/src/AgentConsoleMarkdown.ts` 生成结构化 tone，再由 `components/console` 与 `components/html` 各自渲染；不得在模板里硬编码颜色。表格使用 grid（`:---` 对齐、CJK 显示宽度、列宽跟随终端宽度且窄屏单元格换行），代码块使用 `@tsdi/components/ui` 的共享语法 tokenizer（`╭─ lang` / `╰─` 框），禁止在 agent-ui 重复实现语言 profiles 或直接引用 `@tsdi/components/console`。

### 6. 输入、历史与候选

- 输入框 `↑/↓` 历史只按规范化 `workspace` 目录关联，与 session、project、thread 和 fresh/resume 状态无关。
- 同一 workspace 下所有会话的用户 prompt 聚合；不同 workspace 严格隔离。
- 历史只记录真实用户 prompt；排除 `/` 命令、空输入以及 assistant/tool/system 内容。
- 历史去重后按最近使用顺序保留最多 200 条。
- `↑` 从最新 prompt 向旧 prompt 浏览；`↓` 反向浏览并最终恢复按键前的原始草稿。
- suggestion menu 只在尚未浏览历史时优先消费方向键；历史浏览一旦开始，本次浏览期间 `↑/↓` 必须继续属于历史。
- pending question 激活时输入框可键入自定义答案：空草稿时数字键选择编号选项，已有草稿时数字属于答案文本，Enter 提交自定义答案或选中项。
- **选择/确认弹窗**：阻塞式命令、确认、审批与 pending question 使用与 `/` 菜单一致的 overlay 面板（viewport 与 scrollback 都贴输入框上方、与输入区同宽、底部不画 border、背景取输入框面板背景并与输入框面板边缘（不是输入文字行）无缝贴合；scrollback 下浮层绘制在当前可见屏幕窗口内，不插入流、不占用历史行），不得占用 footer 行或压缩时间线；二级菜单与一级菜单同底边。必须渲染标题（确认框显示完整问题）和按键提示；超宽标题按终端宽度换行，不得硬截断；列表超过可见行显示窗口位置（如 `1-12/30`）。所有这类 dialog 右上角必须提供可点击的 `✕` 关闭按钮：选择菜单关闭即取消，审批关闭按拒绝处理，question 关闭即 dismiss；命令/mention 建议菜单同样有 `✕`，但不显示弹窗标题/提示，不占用 footer。
- **`/` 建议**：默认精选菜单展示常用公开命令（含 `/init`、`/web`）；输入 `/` 后继续键入前缀才搜索全量命令目录；别名、低频命令不进入默认菜单但必须保持可执行，且完整集合仍由 `/help` 提供。建议菜单是 opencode 风格 overlay 浮动框（与输入区同宽、背景与输入框面板一致、底边贴合输入框面板边缘而非文字行）：两种布局都锚定输入框上方，不得变成居中 modal，也不得占用 footer 行压缩时间线；scrollback 下只覆盖当前可见屏幕窗口内的行。
- **`/help`**：只读分组目录（分组选择 → 分组命令面板）；选择分组或命令不得执行命令；`/help <query>` 按命令/子命令优先过滤，描述匹配作为 fallback；`/help <group>` 直接打开对应分组。
- **审批弹窗**：turn 运行中 `a`/`d`/`A` 必须立即生效；in-process console 的审批决议必须走 app RPC 队列（runtime 与组件可能持有不同 `ApprovalManager` 实例）；workspace trust 批准后必须写入 `trusted-projects.json`，后续 turn 不得重复询问。
- **pending question 恢复**：提交答案后的 resume turn 必须异步启动，输入分发链不得 await 整个 turn（否则随后的审批按键会排队到 30s 超时）；TUI 分组文本 run/paste 必须完整进入自定义答案且只能应用一次。
- turn 运行中按 Enter 默认排队（保留当前 turn 不取消）；steer（打断并取消当前 turn 开新 turn）必须显式启用 `ui.steerMode`。
- 用户消息的 @mention 上下文以紧凑 `Files · <paths>` 展示，不显示原始 `[Mention Context]` 块；发给运行时的提示仍携带完整上下文。
- browser textarea、TUI escape sequence、Vim history action 必须遵守同一契约。

- **`/sessions` 选择器**：默认按当前项目/workspace 作用域；行显示标题 + 相对时间并按时间倒序；输入即搜索（标题/id/workspace），`Backspace`/DEL 编辑，`Esc` 先清搜索再关闭，`/sessions <query>` 直接带搜索打开；搜索时不把 `a`/`d` 当成审批快捷键。

### 7. Workspace、Project 与跨会话协同

- `workspace` 是文件目录、权限和输入历史边界。
- workspace 可以直接作为默认 project：没有显式 `projectId` 时，以规范化 workspace 作为稳定默认 project key。
- workspace 与 project 不强制一一对应：一个 workspace 可以承载多个显式 project，一个协调流程也可以关联多个不同 project。
- project 分组不得影响 workspace 输入历史聚合。
- 显式创建、加入、fork、delegate 项目时，必须持久化 `projectId`、`primaryThreadId`、`originThreadId`、`sessionRole` 等关系。
- project/thread/delegation/background 协同必须可跨进程、跨重启恢复，不能只依赖进程内状态。

### 8. 数据库与数据安全

- 生产库默认位于 `~/.tsdi-agent/agent.db`；测试必须使用独立临时 HOME/root 和独立数据库。
- 测试、schema 同步和启动流程不得清空、覆盖或重建生产库。
- 实体字段变化必须验证旧 session/message/memory 数据在升级启动和关闭后仍完整保留。
- 禁止把删除数据库作为迁移方法。
- 发现旧库或备份时先只读报告并制定可回滚恢复方案，不得自动覆盖当前库。
- 输入历史加载失败不得静默伪装成空历史；应保留可诊断错误，同时不阻断 TUI 启动。

### 9. 配置、路由与本地化

- 不得把无效/占位配置（`cancel`/`q` sentinel、空 profile、嵌套重复 `profiles`）持久化到 `settings.json`；读取必须净化，且净化结果应可自愈写回。
- 路由或配置缺失/无效不得静默或抛错终止 turn；必须回退到可用配置并给出可诊断提示。
- **Web 协作（`tsdi-agent serve` / `/pair`）**：`serve` 以 headless 方式启动 Gateway + web 控制台（静态页免鉴权，`/rpc` 与配对接口鉴权；非回环绑定自动生成 token，`--mdns` 供 `attach --mdns` 发现）；`/pair`（`/web` 别名）生成一次性配对链接与终端二维码（5 分钟、单次使用；绑定 `0.0.0.0` 时同时列出 LAN IPv4，供手机使用；二维码必须优先编码非 loopback 的 LAN 地址，回退 loopback，否则手机扫码会打开手机自身；TUI 内二维码只在能完整显示（终端宽度与当前可见页高度都足够）时展示，窄窗口/矮窗口必须隐藏二维码并提示改用链接，链接始终优先可见（放不下整页时链接排在二维码前），不得显示被换行或裁剪的二维码），不得被 notice 视口裁剪或跨滚动位置），浏览器用 `?pair=<code>` 换取 token；浏览器内 `/pair` 必须通过已认证的 `/api/pair/create` 生成新的一次性链接供另一台设备使用（不得误报 web console 未运行；浏览器不渲染终端二维码）；attach/web 状态栏的 provider/model 必须取自 gateway（fresh attach 在会话建立后带 sessionId 补读 `app.state`，只应用模型信息并保留客户端 workspace）；页头提供会话切换（标题 + 时间倒序）与新建会话，并在窗口重新聚焦/可见时刷新会话列表（终端新建或改名的会话无需手动刷新；只允许事件驱动，禁止定时器轮询）；PWA service worker 必须预缓存 `header.js`，shell 资源走 network-first（仅离线回退缓存）并在升级时更换缓存名，不得用固定缓存名的 cache-first 把旧控制台钉住；本地 TUI 可用 `chat --web` 或 `/web` 启动同一运行时的 web 控制台（`/web` 未启动时按需启动且启动前不监听端口，随后以浮动对话框展示链接和完整二维码；`/pair` 生成一次性链接/二维码）；本地无 token 的 web principal 必须与 in-process console 一致（`local-system`），使浏览器可访问 TUI 会话。终端用 `tsdi-agent attach <url> --token <token>` 加入同一会话，不得要求本地先启动 TUI；attach 模式必须使用隔离的本地数据库，不得与 `serve` 争用同一个库。
- **TUI session 启动语义**：`chat --session <id>` 打开该 id（属于启动项目/工作区），顶部 tab 选中该会话并加载其 transcript；`chat --session`（无 id）或不传 `--session` 时恢复该 workspace 上次退出时记录的 tab 集合，并加载上次活跃的 session；只有没有任何记录时才新建 session。退出时必须把当前 session 与开放 tab 集合写入 workspace `.tsdi-agent/settings.json` 的 `lastSessionId` / `openSessionIds`。
- **`/restart` 必须进程内重启**：关闭旧 app、恢复终端后重新进入 CLI 启动函数并沿用当前 session；不得 spawn 子进程（子进程会与交互 shell 抢 TTY，或在 shell 仍持有前台进程组时收到 SIGHUP）。
- **`/personality`、`/memories on|off` 与 reasoning effort（`thinkingLevel`，`/settings` 的 Thinking Level）必须持久化并跨进程生效**：写入 workspace `settings.json` 的 `personality` / `memoryInjection` / `thinkingLevel`，启动时恢复到运行 options（`thinkingLevel` 写入 `model.reasoningEffort`）；attach/web 下必须经 `settings.ui.set` RPC 应用到 gateway 进程的运行 options（`serve` 启动时也读取 workspace 设置），不得只改本地 console 导致重启丢失或浏览器/turn 不生效。
- **安全级别（`/permissions level`）**：`read-only`（拒绝写工具，shell 仍受 workspace 沙箱）、`ask`（敏感工具询问）、`auto`（自动批准 + workspace 沙箱）、`full`（自动批准 + 关闭沙箱）；按 workspace 持久化到 `settings.json` 的 `securityLevel`，启动并在会话打开后应用；web 控制台必须通过 `settings.ui.get/set` 读写同一份 workspace 设置并在挂载后恢复（刷新不得回落默认级别），读取失败时不得误清已有偏好；attach 模式下 `/permissions` 也必须经 `settings.ui.set` 写入 gateway 的 workspace 设置（yolo 是客户端审批行为，可只存本地）；级别与 plan/yolo/sandbox 必须保持一致，不得出现状态与实际权限不符的提示。
- **Web 控制台配置必须落在 workspace/root**：浏览器是 `serve` 的客户端，theme/statusline/title/keymap/raw-mode 与 settings.json 的其余字段经 `settings.store.get/set` 读写 gateway workspace 的 `.tsdi-agent/*.json`（文件名白名单），不得使用浏览器 localStorage；读取必须复用共享的设置净化（无效字段忽略、类型/枚举校验）；终端 layout 仍是 TUI 专属，不被浏览器覆盖。
- **模型不可用与更新**：配置模型不在 provider 实时目录中（或 404/model_not_found/明确 retired）时，turn 失败后必须自动弹出模型更新选择框（实时目录、当前项标记、Enter 激活并持久化），不得只提示“retry/switch model”；已知模型仅 503/429 等临时故障不得误报模型更新。
- **`/model`、`/provider` 与模型目录**：必须按所选 provider 的 profile/registry 连接（baseUrl/apiKey）实时拉取模型；实时目录是模型名称的唯一主来源，配置的 profile 名称只能作为路由/兼容别名，不能把固定内置模型名当作主要可选项；即使没有 profile，只要顶层 provider 可用，也必须打开该 provider 的实时目录；失败时才回退该 provider 的静态/空列表，不得回退 OpenAI 默认目录；Esc 在模型/effort 菜单必须返回上一级；`/provider` 保存前用同一连接校验，模型步骤从实时列表选择（可切手动输入）；激活 profile 必须把 provider/model/baseUrl 合并到顶层运行 options（不能只设 `defaultProfile`），并清除旧 provider 未被新 profile 定义的 apiKey/headers；同一 provider 下仅切换 tier/模型时必须保留顶层 apiKey/apiKeyEnv/headers（除非 profile 显式覆盖），否则持久化的 strong profile 会让启动后的 turn 变成无凭据；从 `/model` 实时目录选择模型时必须同时更新当前 active profile 的 model（写回 root `settings.json`），不能只改顶层 model 导致重启后恢复旧配置；provider 变化且新 profile 无 baseUrl 时必须清空 baseUrl，不得把旧凭据/endpoint 带到新 provider；`/provider`/`/model` 的保存必须写回配置根（gateway 经 `AGENT_MODEL_CONFIG_WRITER`，writer 必须整段替换 root `settings.json` 的 `model` 段并保留其他设置，不得只更新默认 profile 条目）；active `modelProfile` 必须持久化并在重启、attach、serve 启动时恢复（显式 `--model`/`--provider` 优先）；切换模型后必须立即同步底部/状态栏的 provider/model/modelProfile（RPC 结果缺 model 时回退本地 profile），并支持 `/model <model-id>`（按当前 provider 解析）与 `/model <provider>/<model-id>`。
- 用户可见文案必须经 i18n，不得硬编码英文（含 plan 头部/结尾、事件句子、状态词）。
- 工具失败信息必须可操作：包含允许范围（workspace root）与修复建议；越界路径不得只报 `outside the allowed workspace root`。
- **表单选择字段优先 `select`**：枚举/单选选项默认使用原生 `<select>`（`dynamic-form` 的 `select` 类型，工作流 inspector 的 `select` 字段直接映射为 `select`），`radio` 仅在确需平铺展示时显式声明；原生 select 的字符串值必须回映射到 schema option，保留数字/布尔类型。

### 10. agent-ui 组件封装与跨平台复用（2026-12 用户确认，必守）

- **所有 agent-ui 功能必须封装为基于 `@tsdi/components` 框架的可复用组件/指令**，不得写成零散的 imperative DOM helper、`createElement` 拼装、隐藏 anchor 组件、抽象 mixin 链，也不得保留仅用于兼容旧调用方/测试的包装函数（如 `createXxxViewer` / `installXxx` 这类 shim）。重构必须直接改成 `@Component` / `@Directive`，并同步更新调用方与测试。
- 组件必须使用框架契约：模板绑定 + `@Attribute()` 输入 / `EventEmitter` 输出 + `@ViewChild` / `@ContentChild` + DI / 生命周期 + 响应式状态；纯数据投影可以留在 `.ts` 模块，UI 行为与 DOM 交互必须由组件自己拥有。禁止在组件外手写事件广播/订阅、`forceUpdate`、轮询或手动刷新。
- **共享优先，console 与 web 双端复用**：面向用户的产品功能组件放在共享层（`packages/agents/agent-ui/src`；跨生态通用 widget 放 `packages/components/ui`），使用 renderer-neutral 模板/UI 组件，保证 `@tsdi/components/console`（TUI）与 `@tsdi/components/html`（Web）都能复用；平台差异通过 DI token / 平台 adapter 注入（Web 实现放 `components/html` 或 `agent-ui/web-console` 适配层，TUI 实现放 `components/console` 或 core host），禁止在共享组件中直接访问 `document` / `window` / DOM API。
- **`agent-ui/web` 与 `agent-ui/web-console` 只做平台适配**：仅负责浏览器挂载、路由、DOM 事件、滚动、剪贴板、通知等平台差异；不得复制一套功能逻辑，也不得只做仅服务 Web 的“功能组件”。同一功能必须下沉为可被 console 与 web 共享的组件；新建 Web 组件前必须先确认是否可以复用或扩展共享组件。
- 通用 UI 组件库（`packages/components/ui`）：共享基础设施全部收敛在 `ui/common`（原 `ui/src`、`ui/base` 均合并到 `ui/common`）；`ui/index.ts` 仅导出全部组件模块，使用方禁止直接 import `@tsdi/components/ui` 根入口（会引入全部未使用组件包），应走窄子路径或 `@tsdi/components/ui/common`。
- 通用组件库样式必须走全局样式表（`packages/components/ui/styles.scss` / `styles.css`，由脚本从各 `*.scss` 聚合），不要在组件里逐个声明 `styleUrls` 加载，也不要创建 `UiBaseComponent` 之类的样式挂载组件；样式不得以 CSS 字符串放在 TS 文件中（除非是 `@Component` 自身声明）。
- **`web` 目录只负责路由、导航与组装**，业务功能组件必须下沉到共享组件层（`agent-ui/common` 或可被 console/web 复用的 `@Component`）。
- **跨平台验证**：共享组件改动必须同时覆盖 console 与 html renderer（至少相关 DOM + TUI 测试）；涉及响应式或框架核心时仍按第 3 条回归 components、components/ui、components/html、components/console、agent-ui。不得以“只影响 web”为由跳过共享层测试。

## 测试方式（验证过的标准流程）

### 完成标准（必须满足）

- 单元测试必须覆盖真实调用边界，不能只靠手工设置 state、伪造 renderer 输出或局部纯函数证明完整交互可用。
- 输入交互至少覆盖真实 ORM、AppRpc、CLI/TUI decoder、component/state 和 PTY 按键链。
- 回归测试必须先证明在旧实现上稳定失败，再证明修复后通过。
- 涉及响应式核心时回归 components、components/console、agent-ui；涉及 browser/TUI 时同时验证两端。
- 收尾门禁包括 agents 各包、framework 核心及 components/ui、components/html、components/console、相关 tsc、Web build、DOM/TUI、metrics regression、真实 PTY 和 `git diff --check`。
- 未解释数据丢失、未覆盖真实复现路径或仍存在开放复现时，不得仅凭测试数字宣布完成。

**没有根级测试 runner**；每个包自带 `unit.ts`（`runTest('./test/**/*.ts', { baseURL: __dirname, platform? })`），必须进入包目录执行。

### 跑某包全部测试
```bash
cd packages/<包名>            # 例：components、components/ui、components/html、components/console、agents/agent-ui
npm run test                  # 等价于: ts-node -r tsconfig-paths/register unit.ts
```
- 已知基线（2026-11）：components **190 passing**、components/ui **122 passing**、components/console **171 passing**、components/html **146 passing**、components/xml **120 passing**、components/json **141 passing**；agents/agent-ui 以当前 runner 输出为准。
- components 查询/投影/容器改动必须同时回归 components、components/ui、components/html、components/console、components/xml、components/json；`npm run bench:check`（或 `RUN_COMPONENTS_BENCH=1 bash scripts/agents-gate.sh components-bench`）不得回退。
- runner 会把 summary 打印两遍，属正常（unit-console 行为），以 EXIT code 为准。
- `npm run test:coverage` 可用（NODE_V8_COVERAGE=.nyc_output）。
- **activities 的 UI spec 单独跑**：`packages/activities/test/workflow-designer-ui.spec.ts` 每个用例都启动真实 JSDOM 应用（约 3 s/用例、约 5 分钟），已从默认 `npm run test`（389 passing，约 6 s）中排除；改动设计器 UI 时必须额外跑 `npm run test:ui`（85 passing，约 5 分钟），或用 `npm run test:all` 一次跑完两者。
- 共享 components 或 agent-ui 改动必须按影响范围覆盖 components、components/ui、components/html、components/console 与 agent-ui；统一 agents gate 必须单独包含这四个 components 包。

### 跑单个 spec（targeted 验证）
`@tsdi/unit` 的模块解析依赖包内路径，**临时 runner 文件必须建在包根目录，不能放 `test/` 下**（实测：放在 `test/` 下 globby 解析基准错位，会**匹配到 0 个 suite 且 EXIT=0、零输出**，即假绿）（`/tmp` 下会报 Cannot find module '@tsdi/unit'）：

```bash
cd packages/components/html
cat > run-one.tmp.ts << 'EOF'
import { runTest } from '@tsdi/unit';
runTest('./test/<spec>.spec.ts', { baseURL: __dirname, platform: 'browser' })
    .catch((err: Error) => { console.error('RUNNER-FAIL', err); process.exit(1); });
EOF
npx ts-node -r tsconfig-paths/register run-one.tmp.ts; rm -f run-one.tmp.ts
```
- 不要加 `.then(() => process.exit(0))`：reporter 输出可能尚未 flush 就被强制退出截断。
- **必须看到 `N passing` 才算跑成功**；零输出 + EXIT=0 是假绿，不是通过。
- html 包必须带 `platform: 'browser'`（unit.ts 里就这么配的）；components/console、agent-ui 不需要。
- 改完核心响应式代码（`reactive.ts`/`impl/effect.ts`）后，至少回归：agent-ui 全套 + components + components/ui + components/html + components/console。

### 已知既有问题（已修复，2026-08）
- `components/html` 曾因测试全部通过但进程 EXIT=1（TypeError）。延迟微任务（compiler-fns.ts `Promise.resolve().then`）里 `CaseDirective.onInit`/`DefaultDirective.onInit`（switch-case.dir.ts）对非 switch 的 `_switchDirective` 直接调 `unregisterCase`/`unregisterDefault` 崩溃；已补上与 `bindToSwitch`/`onDestroy` 一致的 `typeof ... === 'function'` 守卫。修复后 117 passing EXIT=0。
