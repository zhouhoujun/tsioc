# 通用组件库优化方案（对标 MUI / Ant Design）

> 日期：2026-11-30
> 范围：`packages/components/common` 及其消费者（`agents/agent-ui`、`activities`、`workflow-admin`）。
> 参考：Material UI、Ant Design、Radix/Headless UI、opencode UI。
> 原则：对标信息架构、状态层级和操作细节，不复制品牌与 React 专有 API；保持
> renderer-neutral 单模板，DOM/TUI 共享状态、语义和键盘契约；新增能力默认
> 向后兼容，不删除或降级已有功能。

## 1. 结论摘要

Wave 2 已把组件库从“可用组件集合”推进到“有统一操作契约的组件库”：

- 65 个 renderer-neutral widget；
- Button/Field/Form、Select/Tree/DataTable、Tabs/Menu/Toolbar、Overlay、Toast 等
  核心交互已具备 loading/pending/selected/disabled/error 等状态；
- 有共享 a11y 审计、6 状态 × 3 主题状态矩阵、颜色 ratchet、source-size 与 bench 门禁；
- Menu 支持任意层级 flyout，DataTable 支持分组/树行/编辑/列选择/虚拟窗口。

与 MUI/AntD 的差距已从“缺组件”转为“组合深度、主题/密度、浮层产品化、质量门禁”：

1. **设计系统仍有局部孤岛**：token 与主题生成已存在，但密度、组件级语义变量和
   TUI/DOM token 映射尚未全量收敛。
2. **复合组件仍偏“宿主拼装”**：Field 复合结构、Form reset/undo、SelectionPanel
   策略、DataTable server/controlled 状态仍需要消费方补齐。
3. **浮层还没有统一生命周期**：portal/teleport、退出动画、焦点作用域、inert 祖先链、
   非 modal outside 捕获尚未形成单一 `OverlayPolicy`。
4. **响应式/触控/RTL/i18n 覆盖不均**：主要靠单项测试，没有全组件矩阵。
5. **质量门禁仍以语义断言为主**：axe-core、真实浏览器截图、PTY golden、交互式
   catalog 与性能预算尚未形成完整闭环。

建议按 **四个 Track、三个阶段** 推进：

- Track A：Design System（token、density、theme、TUI token parity）
- Track B：Composite Components（Field/Form、Selection、DataTable、Navigation、Feedback）
- Track C：Overlay & Interaction（portal、focus、motion、touch、RTL）
- Track D：Quality & Docs（axe、截图、PTY、catalog、perf、i18n）

## 2. 当前基线

### 2.1 已落地能力

| 领域 | 当前能力 |
|---|---|
| Action | Button loading/pending/async、ButtonGroup、ToggleButtonGroup、LinkButton |
| Form | Field/TextField/SearchField、pending/valid/invalid、错误摘要分组、snapshot/dirty/touched、beforeLeave |
| Selection | Select 多选/分组/typeahead/searchable/async/tags；Tree checkbox/级联/多选/lazy/filter/window/reorder；TreeSelect chips |
| Data | DataTable 多选/分组/树行/编辑校验/多排序/过滤/列顺序/列宽/列选择器/虚拟窗口/异步 source |
| Navigation | Tabs 溢出菜单/上下文菜单/拖拽/重排/关闭；TabBar 重命名；MenuBar 任意层级/checkbox/radio；Toolbar 溢出/键盘重排 |
| Overlay | OverlayManager 栈、backdrop/inert、scroll lock、Dialog/Drawer/AlertDialog、Popover/Tooltip flip/shift/portal |
| Feedback | Toast action pending/error、priority/maxVisible、Spinner tone、Progress indeterminate |
| Static | Accordion/Group、Card/Stat/Descriptions/Timeline/Steps/StatusList/Keymap/Empty/Skeleton/Image/QRCode |
| Quality | 406 common tests、共享 a11y audit、18 卡片状态矩阵、结构签名基线、颜色 ratchet、bench gate |

### 2.2 本轮新增基线（相对 2026-11-27）

- Menu 任意层级 submenu（不依赖递归模板）；
- a11y 审计扩展：名称、ARIA 状态值、引用存在性、region/menu 名称、role=button 可聚焦；
- 状态矩阵从“可生成”升级为“可回归”：SHA-1 结构签名基线 + ID/ARIA 引用唯一性；
- 颜色 ratchet 精确到“脱离 `var(...)` 的裸颜色”；
- Card headingLevel、AccordionGroup headingLevel、StatusList/Keymap/Divider/Stat/Empty/Image/MarkdownTable 语义补齐；
- Progress indeterminate 不再输出空 `aria-valuenow`。

## 3. MUI / Ant Design 参考映射

| 能力 | MUI | Ant Design | 本库目标 |
|---|---|---|---|
| 主题 | `ThemeProvider` + `createTheme` + CSS vars | `ConfigProvider` + design tokens | `CommonTheme` + 语义 token + 密度/主题生成 |
| 表单 | `FormControl`/`FormHelperText`/`FormLabel` | `Form`/`Form.Item` | 复合 Field context + 自动 ARIA + 校验/Snapshot |
| 数据表 | Data Grid（列固定、虚拟、服务端、选择） | Table（分页/筛选/列设置） | 统一 controlled server model + 列优先级 + 导出 |
| 选择 | Autocomplete/Select | Select/TreeSelect/Cascader | 共享 SelectionPanelPolicy |
| 浮层 | Dialog/Drawer/Popover + focus scope | Modal/Drawer/Popover | OverlayPolicy + portal + exit motion |
| 导航 | Tabs/Menu/Breadcrumb | Tabs/Menu/Breadcrumb/Steps | 溢出、搜索、最近使用、触摸等价 |
| 反馈 | Snackbar/Alert | message/notification/Alert | 队列策略 + aria-live 去重 + action 状态 |
| 动效 | transitions + reduced motion | motion + reduced motion | 共享 clock/token + DOM CSS/WAAPI + TUI 即时 |
| 主题切换 | CSS vars / color schemes | CSS-in-JS / tokens | DOM CSS vars + TUI token object 同源 |
| 质量 | Storybook/Chromatic/a11y | Storybook/视觉测试 | 交互 catalog + 截图 + axe + PTY |

不照搬：MUI 的 `sx`/React hook 形态、AntD 的 CSS-in-JS 运行时、品牌配色与固定组件视觉。

## 4. TUI / 浏览器一致性契约

一致性指 **语义、状态、操作结果** 一致，不要求像素一致。

| 能力 | 共享契约 | DOM 适配 | TUI 适配 | 验收 |
|---|---|---|---|---|
| 状态 | 同一 state/template | 绑定刷新 DOM | renderer 绘制文本/行 | 同一操作产生同一回调/状态 |
| 键盘 | 同一按键语义 | `keydown` + focus | 输入分发 + focus layer | 同一按键矩阵测试 |
| 指针 | 同一 action/回调 | hover/click/drag/touch | 鼠标/滚轮 + 命令等价 | 每个 pointer 操作有键盘/菜单路径 |
| 浮层 | 同一 OverlayManager | portal/fixed + focus trap | 可见屏幕内 overlay | Escape/outside/焦点恢复一致 |
| 溢出 | 同一 overflowItems | 单个 `…` 菜单 | 单行窗口 + 同一菜单数据 | 同一个 action id |
| 选中 | 同一 SelectionCore | ARIA + CSS | glyph + data 状态 | 选中/半选/禁用结果一致 |
| 拖拽 | 同一 reorderAction | pointer drag + drop 指示 | moveUp/moveDown/Alt+Arrow | 两端 reorder 结果一致 |
| 动效 | 同一 motion token/clock | CSS/WAAPI | 即时或 clock 驱动 | reduced motion 下均降级 |
| 截断 | 同一 truncation 规则 | CSS ellipsis | display-width + CJK | 不丢操作入口 |
| 主题 | 同一语义 token 名 | CSS vars | token object | 三主题对比度通过 |
| 反馈 | 同一 status/aria 语义 | aria-live/role | 状态行/提示 | 无重复播报/无静默失败 |

### 4.1 强制规则

- 交互组件必须同时提供 DOM 与 TUI 的可达路径；不能只有 hover、pointer 或 CSS。
- 平台差异只能出现在 adapter/skin，不能出现在共享模板的业务分支里。
- 新增状态必须同时有：状态类/属性、键盘入口、a11y 语义、DOM/TUI 测试。
- `pointer`-only 操作必须映射到 `moveItem`、菜单命令或键盘。
- 视觉增强（阴影、渐变、动画）不得成为唯一的状态表达；必须有文本/glyph/ARIA 等价。
- 共享组件不直接引用 `node:`、`process`、`Buffer` 或平台 renderer。

### 4.2 统一交互测试矩阵

每个交互组件至少覆盖：

`default / focus / hover(或 active) / open / selected / disabled / loading / error / overflow / RTL / touch`

并分别在 DOM 与 console 断言：状态、回调、焦点位置、ARIA/文本、无未处理异常。

## 5. 优化路线图

### P0：基础契约（下一阶段优先）

#### P0-1 Theme & Density Contract

- 统一 `CommonTheme` 语义分组：background/text/border/overlay/state/elevation/focus。
- 增加 density：`standard` / `compact`；DOM 通过 `data-density` + CSS vars，TUI 通过 token object。
- `createCommonTheme({ anchors, mode, density })` 输出 DOM vars 与 TUI tokens 的同一语义集合。
- 自动对比度校准（已具备 `ensureContrast`）接入所有主题和组件状态。
- 验收：light/dark/high-contrast/compact 组合无裸颜色新增；组件不使用未登记语义变量。

#### P0-2 OverlayPolicy

- 抽出 `OverlayPolicy`：`portal`、`placement/collision`、`focusScope`、`inert`、
  `outsideCapture`、`enter/exitMotion`、`restoreFocus`。
- DOM：统一 teleport/portal 容器，退出状态机 + reduced motion；inert 沿祖先链而不是 body 直接子节点。
- TUI：同一 OverlayManager 栈，在当前可见屏幕内绘制，不插入 transcript、不占用 footer。
- 首批接入：Dialog、Drawer、Popover、Tooltip、Select/Autocomplete 面板。
- 验收：嵌套浮层 Escape 只关顶层；outside 只关对应层；焦点恢复、inert 清理可测。

#### P0-3 SelectionPanelPolicy

- 统一 Select / Autocomplete / TreeSelect / Cascader 面板：portal、placement、
  active descendant、loading/error/empty/retry、virtual window。
- 增加 controlled/uncontrolled、preview/commit/undo、debounce/cache/stale/timeout。
- tags/create option 策略统一：host 决定是否允许创建、如何校验。
- TUI 使用同一 items/activeIndex/action，不使用 DOM-only 逻辑。
- 验收：同一 request 竞态、空态、失败重试、键盘选中在 DOM/TUI 一致。

#### P0-4 DataTable Controlled & Server Model

- 统一 `DataTableQuery` / `DataTableState` / `DataTableResult`：
  `page/pageSize/sorts/filters/selection/columnLayout` 同源。
- 跨页选择、selectedKeys 与 total 语义、pending/error、请求序号/Abort 一致。
- 列优先级/最小宽度/固定列/列选择器/导出（CSV/JSON）统一。
- 行虚拟化与树行/分组/编辑并存；编辑失败保持编辑态。
- TUI 使用同一 query/state，窗口化不改变 selection 语义。
- 验收：服务端排序/过滤/分页/选择跨页、窄屏列降级、编辑校验均有契约测试。

#### P0-5 Field Composition

- 提供 Field context：`labelId/controlId/prefixId/suffixId/errorId/hintId`。
- 组合件：label、control、prefix/suffix、description、error、counter、tooltip。
- 自动把 `aria-labelledby/describedby/invalid/required` 接到实际 control。
- DynamicForm 复用同一 context；字段级 pending/valid 不影响整表提交。
- 补充 reset/undo 明确语义：`initialSnapshot` vs schema default。
- 验收：复合输入、异步校验、错误摘要、脏数据离开保护在 DOM/TUI 一致。

### P1：组合与交互深度

#### P1-1 Navigation

- Tabs/TabBar：溢出菜单搜索/最近使用、触控拖拽、关闭按钮触控命中。
- MenuBar：菜单搜索、最近使用、键盘 type-ahead 与多级路径保持。
- Toolbar：touch drag 与 `moveItem` 共用 reorderAction；窄屏 overflow 策略。
- Breadcrumb/Steps：长路径折叠、当前项语义、RTL 逻辑属性。
- 验收：同一 action id 在 DOM/TUI 产生同一命令。

#### P1-2 Feedback

- Notification Center：Toast/Notice 队列策略、去重、优先级、暂停、最大可见。
- 全局 aria-live 去重：同一事实只播报一次；错误使用 alert，普通使用 status。
- Toast action：pending/error/disabled/result，防重复触发。
- Progress/Spinner：三主题 tone、size、reduced motion、aria-valuetext 本地化。

#### P1-3 Motion

- Enter/exit 状态机统一到 OverlayPolicy；DOM 使用 CSS/WAAPI，TUI 即时完成。
- 共享 AnimationClock 驱动 spinner/progress/过渡时间反馈；reduced-motion observer 实时切换。
- 验收：动画不改变状态机结果；无 `setInterval` 刷新界面。

#### P1-4 i18n / RTL / Touch

- 组件默认文案改为可注入 locale/message token；禁止新增硬编码英文。
- RTL：使用 logical properties（inline-start/end），方向由 host 设置。
- Touch：至少 44px 命中、pointerdown/up、长按上下文菜单、touch drag。
- 验收：`/help`、菜单、对话框、空态、错误信息均可本地化。

### P2：质量与生态

#### P2-1 axe-core 集成

- 在真实 DOM fixture 上运行 axe-core，按严重级别设门禁。
- 与现有 `auditA11y` 互补：axe 覆盖完整规则，自有审计覆盖组件契约。

#### P2-2 浏览器截图回归

- Playwright + 固定字体/视口，覆盖 6 状态 × 3 主题。
- 基线按主题拆分，设置像素差异阈值；CI 缺浏览器时跳过并显式报告。

#### P2-3 交互式 catalog / Storybook

- 当前 `docs/catalog-states.html` 提供预渲染矩阵；
- 下一阶段增加 live props 切换、复制示例、主题切换、状态切换。
- 每个组件至少一个真实消费方示例。

#### P2-4 PTY / TUI Golden

- 真实终端 PTY：键盘、焦点、overlay、滚动、宽度截断、主题。
- Golden 输出 + 焦点轨迹；覆盖流式 turn 与长工具输出。

#### P2-5 性能与分配预算

- DataTable 10k 行、SelectionPanel 5k options、Overlay 100 层、Tree 5k 节点。
- 记录 CPU/帧更新/内存分配；纳入 bench gate，避免只看单测耗时。

## 6. 组件级设计要点

### 6.1 Theme

```ts
interface CommonTheme {
  mode: 'light' | 'dark' | 'high-contrast';
  density: 'standard' | 'compact';
  tokens: {
    background: { canvas; surface; raised; overlay };
    text: { primary; secondary; muted; inverse };
    border: { subtle; strong; focus };
    state: { accent; success; warning; danger; info };
    motion: { fast; normal; slow; ease };
    space/radius/elevation/font;
  };
}
```

DOM 输出 `data-theme`/`data-density` + CSS vars；TUI 输出同一 token 对象。组件只消费语义 token。

### 6.2 DataTable

```ts
interface DataTableQuery {
  page: number;
  pageSize: number;
  sorts: DataTableSort[];
  filters: Record<string, string>;
  selection: Array<string | number>;
  columns: { order: string[]; hidden: string[]; widths: Record<string, number> };
}
```

- `source(query, signal)` 返回 `{ rows, total, error? }`；
- controlled `state` + `stateChange`，local 模式由内部 reducer 驱动；
- `column.priority/minWidth` 驱动窄屏降级；
- `exportAction('csv'|'json')` 与 TUI 菜单共用命令。

### 6.3 SelectionPanel

```ts
interface SelectionPanelPolicy {
  portal: boolean;
  placement: 'auto' | 'top' | 'bottom';
  virtual: boolean;
  async: { debounceMs; cache; staleRows; timeoutMs };
  preview: boolean;
  create: false | { validate(value): boolean; label(value): string };
  empty/loading/error/retry;
}
```

所有选择组件共享 listbox + active descendant + focus/scroll 恢复。

### 6.4 Overlay

```ts
interface OverlayPolicy {
  portal: boolean;
  focusScope: boolean;
  inert: 'none' | 'siblings' | 'ancestor-chain';
  outside: 'pointerdown-capture' | 'backdrop' | 'none';
  motion: { enter; exit; reducedMotion: 'instant' };
  restoreFocus: boolean;
}
```

### 6.5 Field

```html
<ui-field>
  <ui-field-label>Email</ui-field-label>
  <ui-field-prefix>@</ui-field-prefix>
  <ui-field-control><input /></ui-field-control>
  <ui-field-hint>Work address</ui-field-hint>
  <ui-field-error />
</ui-field>
```

自动接线 `labelId/controlId/describedby/invalid`；DynamicForm 使用同一 context。

### 6.6 Toast / Notification

- `ToastPolicy`：priority、maxVisible、dedupeKey、group、pauseOnHover、duration。
- `NotificationCenter`：持久通知、已读/未读、批量清除。
- 全局 live region 按 `dedupeKey` 去重，避免同一事实多次播报。

### 6.7 i18n

```ts
interface CommonMessages {
  close; cancel; confirm; loading; retry; empty; clear;
  selectPlaceholder; filterPlaceholder; noResults;
  closeTab; renameTab; moreTabs; ...
}
```

通过 DI token `COMMON_MESSAGES` 注入；组件默认英文仅作为 fallback。

## 7. 里程碑

| 阶段 | 内容 | 退出条件 |
|---|---|---|
| M1 | Theme/Density + OverlayPolicy + Field 基础 | 三主题/密度矩阵、嵌套浮层与复合 Field 契约通过 |
| M2 | SelectionPanel + DataTable controlled | 异步竞态、跨页选择、虚拟/树行/编辑通过 |
| M3 | Navigation + Feedback + Motion + i18n/RTL/Touch | DOM/TUI 操作结果一致，无硬编码文案 |
| M4 | axe + 截图 + live catalog + PTY + perf | 质量门禁闭环，文档可作为验收基准 |

## 8. 风险与非目标

- 不复制 MUI/AntD 的品牌、配色和 React 专有 API。
- 不把 DOM-only 的 portal/hover/measure 逻辑放进共享模板。
- 不为了“统一”强行让 TUI 像素模拟浏览器；一致性是语义和操作。
- 不为每个组件引入状态机；只在异步/预览/受控选择等真实复杂场景使用。
- 不新增仅测试使用的逃生口；不删除既有功能换取架构整洁。
- 截图基线受环境字体/浏览器依赖，需固定 CI 镜像；不可用时要显式报告而不是假绿。

## 9. 建议立即开工的 6 项

1. `CommonTheme` + density + TUI token parity + 对比度门禁。
2. `OverlayPolicy`（portal/exit/focus scope/inert ancestor/outside capture）。
3. `SelectionPanelPolicy`（portal/virtual/async state/preview/undo）。
4. DataTable controlled server model + 跨页选择 + 列优先级 + 导出。
5. Field composition context + DynamicForm reset/undo/校验接线。
6. axe-core + 浏览器截图 + live catalog + PTY golden 门禁。

目标：完成 P0 后，组件库在“状态完整性、主题/密度、浮层专业性、数据工作流、
DOM/TUI 对齐”上达到可直接对照 MUI/AntD 评审的水平；完成 P1/P2 后形成可持续
演进的组件设计系统与质量闭环。

## 10. 实施记录

### 2026-11-30：P0-1 Density Contract 第一步

- 新增 `src/density.ts`：`UiDensity`、`DENSITY_TOKENS`、`resolveDensityTokens()`、
  `applyDensityToDocument()`。
- `ThemeService` 增加 `density`、`densityTokens`、`setDensity`、`toggleDensity`、
  `subscribeDensity`；`applyTo(doc, { density: true })` 写入 `data-density` /
  `data-ui-density` 与密度变量。
- `UI_DESIGN_TOKENS` 增加标准密度默认值；Button 开始消费
  `--ui-density-control-height` / `--ui-density-pad-*` / `--ui-density-gap`。
- 测试覆盖 standard/compact token、订阅、DOM 应用与回退；后续继续把
  DataTable、Field、Tabs、Menu、Toast 的固定间距迁移到密度 token。

### 2026-11-30：P0-4 DataTable server request 第一步

- `DataTablePageRequest` 新增 `selection` 与 `columns`（order/hidden/widths）；
- async `source` 请求现在携带跨页选择与受控列布局，服务端可原子持久化；
- `test/data-table-async.spec.ts` 覆盖分页后 selection/columns 继续出现在请求中；
- DataTable 全部定向测试 31 passing。

### 2026-11-30：P2-1 axe-core 第一步

- 新增 `test/support/axe-audit.ts`：在 JSDOM 中以 `runScripts: 'outside-only'`
  注入 axe-core，关闭颜色对比与页面 landmark 规则。
- 静态展示组件宿主接入 axe-core；修复：
  - Badge passive 状态不再输出 `aria-pressed`；
  - Chip 非交互状态不再输出 `aria-pressed`；
  - StatusList 行由 `<label>` 改为 `<div role="listitem">`；
  - Select 关闭按钮与 option 由 `<label>` 改为 `<span>`，满足 axe role 规则。
- 交互矩阵暂未纳入 axe：TabBar 当前 `role="tablist"` 内混有创建/滚动/关闭控件，
  且 tab 内嵌可聚焦关闭按钮，axe 报 `aria-required-children` / `nested-interactive`。
  下一步应先拆开 tablist 与辅助控件，并把关闭操作移出 tab 的交互子树，再接入矩阵。

### 2026-11-30：P0-4 DataTable 导出

- 新增 `data-table.export.ts`：`serializeDataTableRows()` 支持 CSV/JSON；
  - CSV 处理逗号、引号、换行转义；
  - JSON 复用列 `render` 输出；
  - 使用当前可见列顺序与标题。
- `DataTableComponent.exportRows(format, all?)` 导出当前页（或全部排序/过滤后的行）。
- DataTable 定向测试 11 passing。

### 2026-11-30：P0-5 Field 自动接线第一步

- `ui-field-group` 现在自动查找投影的 input/select/textarea：
  - 无 id 时生成稳定 `ui-field-*` id；
  - 自动写入 `aria-labelledby`、`aria-describedby`、`aria-invalid`、`aria-required`；
  - 保留宿主已显式设置的 ARIA 属性。
- label 的 `for` 与 prefix/suffix/hint/error id 统一使用 resolved control id。
- Field 定向测试 4 passing；common 全量 420 passing。

### 2026-11-30：P1-2 Toast dedupe

- `ToastOptions` / `ToastEntry` 新增 `dedupeKey`；
- 同一 key 再次 `show()` 时刷新原条目（消息/tone/action/创建时间），复用 id 并移到队尾；
- 同步清理旧 deadline/pause/remaining 状态；
- Toast 定向测试 12 passing。

### 2026-11-30：P0-3 Cascader outside dismissal

- Cascader 打开时通过共享 `bindSelectionPanel` 绑定 outside/Escape：
  - 面板内 pointer-down 保持打开；
  - 面板外 pointer-down 关闭；
  - destroy/close 释放监听。
- 使用 `@ViewChild('cascadeRoot')` 限定 anchor，避免嵌套宿主误判。
- Cascader 定向测试 4 passing。

### 2026-11-30：Dialog/AlertDialog 标题自动命名

- 无显式 `ariaLabel`/`ariaLabelledby` 时，标题元素自动生成稳定 id 并用 `aria-labelledby` 关联；
- 显式 `ariaLabel`/`ariaLabelledby` 仍优先，不影响已有宿主；
- Dialog/AlertDialog 定向测试 11 passing。

### 2026-11-30：P1-4 List 默认文案 i18n

- List 注入可选 `UI_I18N`，loading/more/older/empty/close 默认文案走 `uiText()`；
- 无 translator 时保持英文 fallback，现有宿主行为不变；
- List 定向测试 2 passing。

### 2026-11-30：Panel body 关联

- Panel header/summary/toggle 增加 `aria-controls`，指向稳定 body id；
- body 即使折叠也保持 mounted（由 v-show 控制），避免 aria 引用悬空；
- Panel 定向测试 2 passing。

### 2026-11-30：Avatar 状态语义

- Avatar 新增 `statusLabel`；
- `role="img"` 的可访问名称由 `ariaLabel`/`label` + `statusLabel`/`status` 组成；
- 图片 `alt` 回退 `label`/`ariaLabel`；
- 展示组件 axe/审计测试 8 passing。

### 2026-11-30：P1-4 Select 默认文案 i18n

- Select 注入可选 `UI_I18N`；
- loading/search/close/remove/empty 默认文案走 `uiText()`；
- 无 translator 时保持英文 fallback；
- Selection parity + 状态矩阵测试 6 passing。

### 2026-11-30：P1-4 Dialog/Toast 关闭文案 i18n

- Dialog、ToastStack 注入可选 `UI_I18N`；
- close 无障碍名称走 `ui.common.close`，无 translator 时保持英文 fallback；
- Dialog 仍保留 `closeTitle` / 非 glyph `closeLabel` 回退；
- 定向测试 10 passing。

### 2026-11-30：P1-4 Drawer/Popover/AlertDialog 关闭文案 i18n

- Drawer、Popover、AlertDialog 注入可选 `UI_I18N`；
- close 名称走 `ui.common.close`，无 translator 时保持英文 fallback；
- 定向测试 12 passing。

### 2026-11-30：P2-1 List 键盘导航

- List listbox 增加 tabindex + Arrow/Home/End 导航、Enter/Space 选择、Escape 关闭；
- 跳过 disabled 行，窗口化时自动调整 windowOffset；
- 定向测试 3 passing。

### 2026-11-30：P1-4 Pagination 默认文案 i18n

- Pagination 注入可选 `UI_I18N`；
- navigation/previous/next/items-per-page/go-to-page 默认文案走 `uiText()`；
- `pageLabel` 的 `{page}` 占位符保留；
- P2 UI + DataTable pagination 测试 10 passing。

### 2026-11-30：P1-4 Upload 默认文案 i18n

- Upload 注入可选 `UI_I18N`；
- upload/remove 默认文案走 `uiText()`；
- 无 translator 时保持英文 fallback；
- Upload 定向测试 3 passing。

### 2026-11-30：List active option 通知

- List 新增 `activeChangeAction(id)`，键盘导航改变 active option 时通知宿主；
- 定向测试 3 passing。

### 2026-11-30：P1-4 DataTable 列选择器 i18n

- Column chooser 与 header trigger 注入可选 `UI_I18N`；
- title/reset/move up/move down/trigger 默认文案走 `uiText()`；
- 定向测试 3 passing。

### 2026-11-30：P1-4 Progress indeterminate 文案 i18n

- Progress 注入可选 `UI_I18N`；
- `indeterminateLabel` 走 `ui.common.loading`；
- 不定态 `aria-valuetext` 使用解析后的文本；
- Base UI + 展示组件测试 9 passing。

### 2026-11-30：P2-1/一致性 TabBar 结构

- `role="tablist"` 下沉到只包含 tabs 的 `.tab-list`，滚动/创建/溢出控件保留在 `.tab-bar` 外层；
- DOM 中 tab close 改为 pointer affordance（`aria-hidden` + focusable for TUI），键盘通过 Delete/Backspace 关闭；
- 保留 `.tab-bar` 的 `<p>` 外层，TUI 仍按单行渲染；
- 状态矩阵 axe 审计通过（`aria-required-children` / `nested-interactive` 消除）；
- agent-ui session tabs 定向 26 passing；TabBar 定向 18 passing。

### 2026-11-30：P0-2 OverlayPolicy 第一步

- 新增 `OverlayPolicy` / `DEFAULT_OVERLAY_POLICY` / `resolveOverlayPolicy()`；
- Popover 接收集合式 `policy`，统一配置 portal/outside/scrollLock/focusTrap/restoreFocus；
- 显式 policy 值优先于组件单项默认值；
- 定向测试 6 passing。

### 2026-11-30：P0-2 OverlayPolicy 落地 + exit motion

- OverlayPolicy 接入 Dialog / Drawer / Popover / Tooltip；
- Dialog/Drawer 支持 `policy.exitMotion`：
  - DOM 有动画能力时播放 `ui-overlay-out`；
  - 无动画/JSDOM/reduced-motion 时立即完成；
  - backdrop/scroll lock/focus/restore 仍按 policy 生效。
- Tooltip 支持 `policy.portal`；Select 的 portal/placement 属于 SelectionPanelPolicy，后续统一。
- 定向测试 9 passing。

### 2026-11-30：P0-3 SelectionPanelPolicy 第一步

- 新增 `SelectionPanelPolicy` / `DEFAULT_SELECTION_PANEL_POLICY` / `resolveSelectionPanelPolicy()`；
- Autocomplete 接入 portal/placement/outside/escape：
  - policy 变更时重新绑定；
  - portal 使用 anchor input + viewport fixed style；
  - Escape 可通过 policy 禁用。
- TreeSelect、Cascader 接入 outside/escape policy；
- 定向测试 20 + Cascader policy 5 passing。

### 2026-11-30：P0-1 Density 迁移

- 密度 token 扩展：DataTable row、Field row/input、Tabs、Menu item、Toast offset/gap；
- Button/DataTable/Field/Tabs/MenuBar/ToastProvider 开始消费；
- 标准值对齐现有视觉，compact 收紧间距/内边距；
- Theme + visual contract 测试 9 passing。

### 2026-11-30：P0-4 DataTable 列优先级

- `DataTableColumn.priority` + `maxColumns`；
- fixed 列与低 priority 列优先保留，其余按原顺序隐藏；
- `maxColumns=0` 保持全部列；
- DataTable 定向测试 10 passing。

### 2026-11-30：P0-4 DataTable controlled state

- 新增 `DataTableState` + `state` setter/getter；
- 支持一次性应用 page/pageSize/sorts/filters/selectedKeys/columns；
- sorts 非空时自动启用 multiSort，保证受控排序生效；
- DataTable 定向测试 11 passing。

### 2026-11-30：P2-1 axe 扩展到选择组件

- Selection parity 宿主开启 axe-core；
- SearchList / Autocomplete / Cascader / TreeSelect / Select 全部通过；
- 定向测试 4 passing。

### 2026-11-30：P0-3 SelectionPanelPolicy Select/SearchList

- Select 接入 opt-in `outside` + `escape` policy，默认保持宿主管理；
- SearchList 接入 opt-in `outside` policy，默认不抢占 command palette 的 outside/Escape；
- policy 变更时重新绑定，destroy/close 释放监听；
- 定向测试 15 passing。

### 2026-11-30：P2-3 交互式状态矩阵

- `docs/catalog-states.html` 增加主题/状态筛选与 compact density 切换；
- 使用内联 vanilla JS，无需浏览器 bundle；
- 仍保留 18 卡片、ID/ARIA 校验与结构签名基线；
- 状态矩阵测试 1 passing。

### 2026-11-30：P2-4 PTY/TUI golden 第一步

- console 增加 `npm run test:pty`：
  - 通过 `/usr/bin/script` 分配真实 PTY；
  - 运行确定性 TuiRenderer fixture；
  - 去除 SGR 后与 `scripts/tui-pty.golden.txt` 比对；
  - `UPDATE_TUI_GOLDEN=1` 可显式更新基线。
- 连续两次运行 golden 通过。

### 2026-12-01：Select 多选展示修复

- `selectedLabels` 按 `values` 顺序输出，而非 option 顺序；
- async 过滤导致当前页缺少已选项时，保留 last-known label；
- tags 选项使用 value 作为 chip label，不再显示 `Add "..."`；
- `activeDescendant` 使用 `displayOptions`，覆盖 async/tags；
- `emitSelection` 通过 `displayOptions` 解析，异步/标签选项可正常选择；
- 新增多选 DOM 测试：chips、移除、tags。

### 2026-12-01：Selection / Form 专项方案

- 新增 `docs/component-library-optimization-plan-2026-12-01.md`；
- 以真实 TUI 输出为证据，定位多选选中态、标题重复、chips 顺序和 DOM 样式缺失；
- 设计 shared value model / controller / OptionList 三层，P0–P4 分阶段落地；
- P0 聚焦 TUI/DOM 一致性、通用 DOM 样式和多选门禁，P1 再进入字段化。

### 2026-12-01：P0 Selection TUI/DOM 一致性

- Select 模板重排为 title → meta → chips → search → options → hint；
- TUI `<select>` 接收 `values`/`multiple`，已选行画 `✓`，active 行保留 `›`；
- 移除 TUI 重复 title/meta/hint；
- 新增 `installSelectStyles`，DOM 隐藏 `.select-core`，弹层/选项行使用不透明背景；
- 补齐 PageUp/PageDown；
- console 新增 select-list spec，PTY golden 覆盖多选；
- `components/common` 452 passing，`components/console` 183 passing。

### 2026-12-01：P1 Selection 多选字段

- 新增 `selection-value` 纯值模型与 `SelectionChange`；
- `select-list` 支持 `maxTagCount`/`maxTagPlaceholder`/`tagRender`/`optionRender`/
  `changeAction`/`filterSelectedOptions`/`tokenSeparators`/disabled/readonly/required/invalid；
- 多选键盘补齐 Backspace、chip Delete/Backspace、Left/Right、`+N` 展开；
- `ui-select-trigger` 支持多选 chips、overflow、changeAction 与独立皮肤；
- `select.ts` 拆分到 695 行，`ui.styles.ts` 667 行；
- `components/common` 461 passing，`components/console` 184 passing，
  `components/html` 154 passing，PTY golden OK。

### 2026-12-01：P2 Selection 异步与规模

- 新增共享 `SelectionSourceController`（debounce/abort/stale/cache/retry）；
- `select-list` 支持 `debounce`/`cacheSize`/`filterOption`/`searchAction`/retry；
- loading/error/empty/retry 移出 listbox，修复 axe `aria-required-children`；
- 虚拟窗口继续统一由 `visibleCount` 驱动 DOM/TUI；
- `components/common` 468 passing，`components/console` 185 passing，
  `components/html` 154 passing，PTY golden OK。

### 2026-12-01：P3 Selection 家族三件套

- Autocomplete：共享 chips/overflow、maxTagCount/tagRender、selectionChangeAction、Backspace；
- TreeSelect：共享 chips/overflow、maxTagCount/tagRender、selectionChangeAction；
- Cascader：multiple 路径、路径 chips/overflow、valuesChangeAction/selectionChangeAction；
- dynamic-form multiple select 暂保留原生回退；
- `components/common` 471 passing，`components/console` 185 passing，
  `components/html` 154 passing，admin 146 passing，PTY golden OK。

### 2026-12-01：P3-4 dynamic-form 共享多选

- multiple select 使用共享 `select-list`，保留 CSV 表单值；
- 单 select 保持原生回退；
- `select-list` 增加 `closable` 供内联表单使用；
- `components/common` 472 passing，`components/console` 185 passing，
  `components/html` 154 passing，PTY golden OK。

### 2026-12-01：P4 质量闭环

- 新增 selection multi/overflow/error/disabled axe 组合；
- 状态矩阵加入 Select + Autocomplete 多选卡片并更新结构签名基线；
- `components/common` 473 passing，`components/console` 185 passing，
  `components/html` 154 passing，PTY OK，`COMMON-BENCH-OK`；
- 浏览器截图门禁 `npm run test:visual` 已落地并通过（Playwright Chromium + 3 主题基线）。

### 2026-12-01：dynamic-form 紧凑多选字段

- multiple select 改为 `ui-select-trigger` + 按需挂载 `select-list`；
- chips/clear/overflow 在 trigger 内，面板只在打开时渲染；
- 保持 CSV 表单值与 a11y；
- `components/common` 473 passing，activities 557 passing，activities UI 通过。

### 2026-12-01：静态状态矩阵选择皮肤

- 状态矩阵内嵌 Select/SelectTrigger/Autocomplete/TreeSelect/Cascader 自带 CSS；
- 修复静态页面缺少组件 skin 时 chips 看起来在多选框外的问题；
- 视觉基线扩展为 Select/Autocomplete × 3 主题，`VISUAL-OK`。
