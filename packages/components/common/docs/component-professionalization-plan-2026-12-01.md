# 通用组件库专业化与视觉完善方案

> 日期：2026-12-01
> 范围：`packages/components/common`（65 个 renderer-neutral widget）、DOM / TUI 两套 skin、
> catalog / 状态矩阵 / 截图与 PTY 门禁。
> 对标：Material UI、Ant Design、Radix UI、Headless UI、opencode UI。
> 目标：**不是复制品牌视觉**，而是补齐专业组件库应具备的视觉层级、状态深度、
> 组件解剖、动效、密度、响应式与文档体验；保持单模板、Proxy 响应式与 DOM/TUI 语义一致。

---

## 1. 结论摘要

当前组件库的“工程能力”已经明显强于“视觉产品力”：

### 优势

1. **渲染器中立**：同一模板由 DOM/TUI 绘制，状态、ARIA、回调天然一致。
2. **Proxy 响应式**：无 per-component 订阅，列表/表单/Agent UI 共用一套状态模型。
3. **可访问性基础扎实**：共享 `a11y-audit`、axe-core、Selection 键盘 parity。
4. **质量门禁完整**：状态矩阵、结构签名、PTY golden、6 张视觉基线、bench、source-size。
5. **Selection 家族已收敛**：值模型、chips、overflow、async source、家族键盘契约统一。
6. **TUI 不是“截图模拟”**：真实终端渲染、真实 PTY golden。

### 主要差距

1. **视觉皮肤分散**：`UI_CSS` + 每个组件的 `*.styles.ts` + 宿主 CSS + runtime `install*Styles`。
   静态 catalog/状态矩阵必须手工拼 CSS，容易漏皮肤（本轮 Autocomplete chips 越界就是实例）。
2. **组件解剖不统一**：控件高度、内边距、图标位置、clear/close 尺寸、label/hint/error 结构
   在各组件之间仍有差异。
3. **状态深度不足**：hover/active/focus-visible/selected/open/disabled/loading/error/readonly
   并非每个组件都有完整视觉配方；部分 loading 仍是纯文本。
4. **原生控件视觉不统一**：`dynamic-form` 单值 select、checkbox、radio 仍使用浏览器默认外观；
   DOM 与 TUI 的“专业感”不一致。
5. **图标系统不统一**：SVG icon、Unicode glyph（`✕`、`▾`、`＋`、`◉`、`−`）混用，
   尺寸/基线/命中区各自定义。
6. **动效与反馈偏少**：hover/focus/overlay 过渡只覆盖部分组件；没有统一的 motion token 消费。
7. **密度 token 只覆盖核心组件**：Button/DataTable/Field/Tabs/MenuBar/Toast 之外仍用固定 padding。
8. **文档/演示仍是“目录”而非“产品”**：catalog 是元数据页；状态矩阵是预渲染矩阵；
   没有可交互 props playground、组件级示例和视觉回归全覆盖。
9. **响应式/RTL/触控**缺少系统性矩阵：多数组件只在桌面宽度、LTR、鼠标路径下验证。
10. **表单组合深度不足**：Field/Form 有语义，但多选、校验、异步、只读等视觉与 AntD/MUI
    的表单体验仍有差距。

一句话：**组件“能用且可测”，但还没有形成一套统一、可复用、足够漂亮的视觉设计系统。**

---

## 2. 对标结论

### 2.1 MUI / Ant Design 值得借鉴的部分

| 能力 | MUI | Ant Design | 本库目标 |
|---|---|---|---|
| Token 分层 | theme palette / typography / shape / shadows | seed/map/alias token | primitive → semantic → component token |
| 组件解剖 | slot/compound + ownerState | ComponentToken + anatomy | 统一 `--ui-*` + 组件级 `--ui-<comp>-*` |
| 状态视觉 | hover/focus/disabled/error | status + variant + size | 每组件完整状态表 |
| 密度 | size small/medium | size small/middle/large + compact | `data-density` + token |
| 动效 | transitions + reduced motion | motion + reduced motion | token + shared clock |
| 图标 | SvgIcon | @ant-design/icons | 统一 icon registry，TUI glyph fallback |
| 文档 | Storybook/playground | Storybook/演示站 | 交互 catalog + 截图矩阵 |
| 表单 | FormControl/FormHelperText | Form.Item 自动布局 | Field anatomy + 自动 ARIA + 校验 |
| 响应式 | breakpoints | Grid/breakpoints | 容器宽度 + 断点 token |
| RTL | theme direction | direction | logical properties + 测试 |

### 2.2 不应照搬

- 不引入 MUI 的 `sx`、hooks、React ownerState。
- 不引入 AntD 的 CSS-in-JS 运行时。
- 不复制品牌色、固定阴影、固定圆角。
- 不为了“像 Web 组件库”而破坏 TUI 的行模型；TUI 保持语义/状态一致，不做像素一致。

---

## 3. 逐领域审计

评分仅用于排序，10 分为“专业组件库成熟度”。

| 领域 | 当前评分 | 主要问题 | 优先级 |
|---|---|---|---|
| 设计 token / 皮肤 | 6 | 皮肤分散、静态页漏样式、组件级 token 不完整 | P0 |
| Button / Action | 7 | loading 无 spinner/宽度保护；Group 状态视觉弱 | P1 |
| Field / 表单控件 | 6 | 原生控件视觉、复合 Anatomy、只读/校验态 | P1 |
| Selection 家族 | 8 | 已统一；仍缺字段级视觉、移动端/RTL | P1 |
| DataTable | 7 | 行高/密度/空态/错误态的视觉层级偏弱 | P2 |
| Tabs / Menu / Navigation | 7 | 选中态、hover、overflow 浮层视觉不统一 | P2 |
| Overlay | 7 | 阴影/backdrop/motion 分散；嵌套视觉层级 | P2 |
| Feedback | 6 | Toast/Progress/Spinner 动效与状态层级 | P2 |
| 静态展示 | 7 | Token 使用不完整；排版细则 | P3 |
| 文档 / Playground | 5 | catalog 元数据页，无可交互示例 | P0/P3 |
| 响应式 / RTL / Touch | 3 | 缺系统性矩阵 | P2 |
| TUI 视觉 | 7 | 语义一致；颜色/间距 token 可继续收敛 | P3 |

---

## 4. 具体问题（按可执行项）

### 4.1 皮肤与样式聚合

**问题**

- `UI_CSS` 是公共基础层；
- 组件自身样式在 `*/src/*.styles.ts`，首次挂载时 `install*Styles` 注入；
- 静态 `catalog-states.html`/`catalog.html` 需要手工 import 每个 CSS；
- 本轮已给状态矩阵补入 Selection CSS，但仍有大量组件样式没有进入静态演示。

**目标**

- 新增 `src/style-manifest.ts`：
  - `COMMON_WIDGET_CSS: string[]`（所有组件皮肤）
  - `installCommonWidgetStyles(doc)`
  - `commonWidgetCssText()`（catalog/截图/邮件/离线页使用）
- 所有静态页面、Storybook 替代页、状态矩阵从 manifest 取 CSS，禁止手工列表。
- 新增测试：每个 `*.styles.ts` 都必须在 manifest 注册；manifest 覆盖所有 widget。

**验收**

- 删除任何手工 `SELECT_CSS`/`AUTOCOMPLETE_CSS` 拼接；
- 静态页面与真实应用皮肤一致；
- 新增组件时，测试会因漏注册失败。

### 4.2 组件解剖（Anatomy）

统一以下结构：

```text
Field
├─ label row (label / required / optional / field actions)
├─ control row (prefix / control / suffix / clear / reveal)
├─ meta row (count / hint / pending)
└─ error row (role=alert)
```

- 控件高度：`--ui-control-height`（standard/compact）
- 内边距：`--ui-control-pad-x/y`
- 图标/clear：`--ui-control-affix-size`
- 焦点环：`--ui-focus-ring-*`
- 错误/只读/禁用：统一 class + token

**首批组件**：Button、TextField、SearchField、Field、SelectTrigger、Autocomplete、
TreeSelect、Cascader、DynamicForm。

### 4.3 状态视觉矩阵

每个交互组件至少定义并截图：

`default / hover / focus-visible / active / selected / open / disabled / readonly / loading / error / empty`

当前状态矩阵只有 `default/focus/selected/open/disabled/loading` 六态，且只覆盖部分组件。

**目标**

- `STATE_MATRIX_STATES` 扩展为完整状态表；
- 每个状态有视觉 token 和 DOM/TUI 断言；
- 视觉基线按组件族拆分，避免一张图过大。

### 4.4 原生控件专业化

- `dynamic-form` 单值 select 目前是原生 `<select>`；
- checkbox/radio 仍使用浏览器默认。
- 目标：
  - 单值 select 使用共享 `ui-select-trigger` + `select-list` 字段；
  - checkbox/radio 增加自定义视觉层（真实 input 保留可访问性）；
  - 保留 `native` opt-in 回退。

### 4.5 图标与 glyph

- 统一 `ui-icon` registry；
- 组件内 `✕`/`▾`/`＋`/`◉` 改为 `IconComponent` 或共享 glyph token；
- TUI 使用等宽 glyph fallback；
- 所有 icon-only 按钮必须有 `aria-label` 和 24px 命中区。

### 4.6 动效

- `--ui-motion-fast/base/slow` + easing token；
- hover/focus/overlay/exit 统一消费；
- reduced motion 立即完成；
- TUI 即时或由共享 `AnimationClock` 驱动；
- 不允许业务组件各自 `setInterval`/`setTimeout` 刷新。

### 4.7 密度

- 所有组件消费 `--ui-density-*`；
- `data-density="compact"` 下统一：
  - 控件高度
  - 行高
  - 内边距
  - 字号
  - tabs/menu/toast/chips gap
- 视觉基线增加 standard/compact 两套。

### 4.8 文档与演示

现状：

- `catalog.html` 是元数据目录；
- `catalog-states.html` 是状态矩阵；
- 没有可交互 props playground。

目标：

- 新增交互式 `docs/playground.html`：
  - 组件选择
  - props 编辑
  - 主题/密度切换
  - 事件日志
  - DOM/TUI 预览切换（TUI 用预渲染文本或真实 surface）
- 每个组件至少一个 “Default / States / Keyboard / A11y” 示例；
- 截图和状态矩阵从 playground 的同一 fixture 生成。

### 4.9 响应式 / RTL / 触控

- 断点 token：`--ui-bp-sm/md/lg`；
- 容器宽度驱动 select/chips/table 列优先级；
- 逻辑属性（`margin-inline`、`inset-inline`）替代 left/right；
- 触控目标 ≥ 24px；
- 视觉矩阵增加 RTL / narrow / touch 行。

### 4.10 TUI 视觉

- 颜色/间距/密度 token 与 DOM 同源；
- 选项/选中/active/disabled 继续使用 glyph + 文本；
- 扩展 PTY golden 到：
  - select multi
  - autocomplete chips
  - tabs overflow
  - dialog/overlay
  - table 宽度截断
  - 主题切换

---

## 5. 分阶段路线图

### P0：设计系统地基（1–2 周）

| 项 | 交付 | 验收 |
|---|---|---|
| P0-1 Style manifest | `style-manifest.ts` + `installCommonWidgetStyles` | 静态页/截图/应用皮肤一致 |
| P0-2 Token 分层 | primitive/semantic/component token 命名表 | 无裸颜色；组件无未登记 token |
| P0-3 Control anatomy | 控件高度/内距/affix/focus 统一 | Button/Field/Select 家族一致 |
| P0-4 状态矩阵扩展 | 每组件完整状态表 | 结构签名 + 截图基线 |
| P0-5 文档门禁 | catalog 漏样式/漏注册测试 | CI 阻断 |

### P1：核心交互组件专业化（1–2 周）

| 项 | 组件 |
|---|---|
| P1-1 Action | Button loading spinner、ButtonGroup、异步 pending |
| P1-2 Form | TextField/Field 复合 anatomy、native opt-in |
| P1-3 Selection | Select 字段化、Autocomplete async、TreeSelect/Cascader 视觉 |
| P1-4 DynamicForm | 单值 select 共享字段、checkbox/radio 视觉层 |
| P1-5 图标/clear | 统一 icon registry、affix 命中区 |

### P2：数据、导航、反馈（2–3 周）

| 项 | 组件 |
|---|---|
| P2-1 DataTable | 密度、空态、错误态、加载骨架、列配置视觉 |
| P2-2 Navigation | Tabs/TabBar/MenuBar 选中/hover/overflow 统一 |
| P2-3 Overlay | Dialog/Drawer/Popover motion/阴影/层级 |
| P2-4 Feedback | Toast/Progress/Spinner 状态层级与 reduced motion |
| P2-5 Responsive/RTL | 断点、窄屏、逻辑属性、触控 |

### P3：产品化与发布（1–2 周）

| 项 | 交付 |
|---|---|
| P3-1 Interactive playground | props/主题/密度/事件日志 |
| P3-2 组件示例库 | 每组件 Default/States/Keyboard/A11y |
| P3-3 全量视觉基线 | DOM 截图 + TUI PTY |
| P3-4 文档 | README/API/迁移指南 |
| P3-5 发布门禁 | axe + visual + PTY + bench + source-size |

---

## 6. 验收指标

| 指标 | 目标 |
|---|---|
| 组件皮肤注册覆盖 | 100% |
| 状态矩阵覆盖 | 每个交互组件 ≥ 8 状态 |
| 视觉基线 | 每个组件族至少 1 张 DOM + 1 个 TUI golden |
| axe | 0 violations（颜色对比在真实浏览器另测） |
| Token 裸颜色 | 0 新增 |
| 密度 | standard/compact 均有基线 |
| 响应式 | 320/768/1024/1440 四档 |
| RTL | 关键组件矩阵 |
| source-size | 全部通过 |
| bench | 不回退 |

---

## 7. 风险与约束

1. **不能为了视觉重构破坏 TUI**：DOM skin 与 TUI skin 分离，语义共享。
2. **不能删除已有功能**：新增 `native`/`plain` opt-in，默认保持兼容。
3. **不能引入运行时 CSS-in-JS**：继续 CSS 变量 + 静态 stylesheet。
4. **不能让静态页手工拼 CSS**：必须走 manifest。
5. **不能以截图替代 axe/键盘/PTY**：视觉、语义、终端三层都要有门禁。
6. **不能让组件继续膨胀**：视觉逻辑放 styles，交互逻辑放 controller/helper，保持 ratchet。

---

## 8. 立即执行的第一批

1. `style-manifest.ts` + 漏注册测试；
2. 状态矩阵改用 manifest，删除手工 CSS 列表；
3. Control anatomy token + Button/Field/Select 三个组件的标准高度/内距/focus；
4. 扩展状态矩阵：`hover/active/readonly/error/empty`；
5. 统一 `✕`/`▾`/`＋` 为 icon/glyph token；
6. 交互式 playground 最小版（Select + Field + Button）；
7. 视觉基线从 selection 扩展到上述三个组件族。

> 本方案先解决“皮肤一致性和组件解剖”，再进入单组件美化；否则逐个改视觉会继续产生
> 皮肤分叉和静态页漏样式。

---

## 9. 实施记录

### 2026-12-01：P0 地基第一步

- 新增 `src/style-manifest.ts`：
  - `COMMON_STYLE_ENTRIES` 注册 35 个 UI/组件皮肤；
  - `COMMON_WIDGET_CSS` / `commonWidgetCssText()` / `installCommonWidgetStyles()`；
  - 静态页面、截图和离线文档不再手工拼 CSS。
- 新增 `test/style-manifest.spec.ts`：
  - 递归扫描所有 `*.styles.ts`，每个导出的 `*_CSS` 必须出现在 manifest；
  - manifest id 唯一且非空。
- `scripts/state-matrix.ts` 改用 `COMMON_WIDGET_CSS`，删除手工 Selection/Menu/Tabs/Toast/Accordion CSS 列表。
- 新增 control anatomy token：
  - `--ui-control-height`
  - `--ui-control-pad-x/y`
  - `--ui-control-radius`
  - `--ui-control-affix-size`
- Button / Field / SelectTrigger / Autocomplete control 开始消费统一 control token。
- 视觉门禁加入像素容差：
  - 通道差 > 8 的像素；
  - 允许 0.1% 的抗锯齿噪声；
  - `VISUAL_UPDATE=1` 仍可刷新基线。
- 结果：`components/common` 475 passing，console 185，html 154，admin 146，
  PTY OK，`VISUAL-OK`。

### 2026-12-01：P0 地基第二步

- 状态矩阵从 6 态扩展到 **9 态**：
  - `readonly`
  - `error`
  - `empty`
- 新增 TextField 只读/错误态、DataTable 空态、Select readonly/invalid 态；
- 卡片数量 18 → **27**，结构签名基线同步刷新；
- 新增 `src/glyphs.ts`：
  - `UI_GLYPHS.close/chevronDown/chevronRight/check/minus/plus/dot`；
  - Selection 家族统一使用共享 glyph token；
- `COMMON_WIDGET_CSS` 覆盖全部 35 个皮肤；
- 结果：`components/common` 475 passing，console 185，html 154，admin 146，
  visual OK，PTY OK。

### 2026-12-01：P0 地基第三步

- 状态矩阵 9 态（新增 readonly/error/empty），27 卡片；
- Selection 家族统一 glyph token；
- 视觉门禁扩展为标准/compact 双密度：
  - Select/Autocomplete × 3 主题 × 2 密度；
  - 共 12 张基线；
- `VISUAL-OK`，common 475 passing。

### 2026-12-01：P0 地基第四步

- Autocomplete 增加 `readonly`：
  - `aria-readonly`、输入只读、chip 删除按钮隐藏、选择/输入被阻止；
  - `ariaInvalid` 映射为 `is-invalid` 错误边框；
- 状态矩阵的 error/readonly 截图纳入视觉门禁：
  - Select/Autocomplete × 3 主题 × selected/readonly/error；
  - compact 密度保留 selected；
  - 基线从 12 张扩展到 **24 张**。

### 2026-12-01：P0 地基第五步

- control token 扩展到 DataTable/Tabs/Menu：
  - DataTable 行最小高度与垂直居中；
  - Tabs 最小高度；
  - Menu item 最小高度；
- 视觉门禁增加真实交互状态：
  - Select option hover；
  - Button hover / active；
  - 3 主题；
- 视觉基线从 24 张扩展到 **33 张**；
- `VISUAL-OK`，common 476 passing。

### 2026-12-01：P0 地基第六步

- control token 继续覆盖 Progress/Spinner，最小高度与控件一致；
- 视觉门禁扩展 DataTable/Tabs/MenuBar：
  - 3 主题；
  - 真实选中/空态视觉；
- 视觉基线从 33 张扩展到 **42 张**；
- `VISUAL-OK`，common 476 passing。

### 2026-12-01：P0 地基第七步

- 视觉门禁扩展到 Toast open 状态（3 主题）；
- 视觉基线 42 → **45 张**；
- 继续验证 DataTable/Tabs/MenuBar 的选中态视觉；
- `VISUAL-OK`。

### 2026-12-01：P0 地基第八步

- Progress 拆分 filled/rest 两段：
  - filled 使用 tone/accent；
  - rest 使用 muted 并降低透明度；
  - 修复浅色主题下进度条与背景同色不可见的问题；
- 状态矩阵/视觉基线更新；
- 视觉基线 **51 张**，`VISUAL-OK`；
- common 476 passing。

### 2026-12-01：P0 地基第九步

- DataTable 行增加 hover 背景，选中行优先保持 selected；
- 视觉门禁新增 DataTable/Tabs/MenuBar hover 状态：
  - 3 主题；
  - 基线与交互截图同步刷新；
- 视觉基线 **51 → 60 张**；
- `VISUAL-OK`。

### 2026-12-01：P0 地基第十步

- TextField clear 按钮在 readonly/disabled 下隐藏；
- 视觉门禁新增 TextField error/readonly（3 主题）；
- 视觉基线 **60 → 66 张**；
- `VISUAL-OK`，common 476 passing。

### 2026-12-01：P0 地基第十一步

- 新增 `docs/playground.html` 交互式 playground：
  - 组件选择：Button/TextField/Select/Autocomplete/DataTable/Tabs/MenuBar/Toast/Progress/Spinner；
  - 状态：9 个 state；
  - 主题：light/dark/high-contrast；
  - 密度：standard/compact；
  - Accent / Radius CSS 变量实时调整；
  - Copy markup；
- `npm run playground` 从真实 `renderStateMatrix()` 重新生成；
- 新增 `test/playground.spec.ts` 验证控件、模板和组件选择器；
- 当前 playground 使用真实渲染 markup 克隆，保留 DOM class/ARIA/键盘语义。

### 2026-12-01：P0 地基第十二步

- DataTable 行 active 背景；
- Tabs 非选中 tab active 背景；
- MenuBar trigger active 背景；
- 视觉门禁新增 DataTable/Tabs/MenuBar active（3 主题）；
- 视觉基线 **66 → 75 张**；
- `VISUAL-OK`，common 477 passing。

### 2026-12-01：P0 地基第十三步

- Playground 支持 URL 参数：
  - `component` / `state` / `theme` / `density` / `accent` / `radius`；
- 交互变化通过 `history.replaceState` 回写地址栏；
- 新增 Copy link；
- `test/playground.spec.ts` 覆盖 URL 参数与 copy link。

### 2026-12-01：P0 地基第十四步

- TreeSelect 增加 `readonly` / `invalid`：
  - `aria-readonly` / `aria-invalid`；
  - readonly 不打开面板、不允许删除/勾选；
  - invalid 使用危险色边框；
- Cascader 增加 `readonly` / `invalid`：
  - 同上；
  - readonly 不打开、不可选择/删除路径；
- 新增 TreeSelect/Cascader readonly/invalid 测试；
- `components/common` **479 passing**。

### 2026-12-01：P0 地基第十五步

- 状态矩阵加入 TreeSelect / Cascader：
  - readonly / error 状态；
  - 真实 chips、ARIA、错误边框；
- Playground 同步加入 TreeSelect/Cascader 选项；
- 视觉基线 **75 → 87 张**；
- `VISUAL-OK`，common 479 passing。

### 2026-12-01：P0 地基第十六步

- 状态矩阵与 playground 互相链接；
- Playground 支持组件/状态/主题/密度/accent/radius 的 URL 深链接；
- README 增加 playground 使用与深链接示例；
- `catalog-states` / `playground` 测试校验链接。

### 2026-12-01：P0 地基第十七步

- Playground 增加主题预设：
  - default / emerald / amber / rose / violet / custom；
- Preset 与 accent/radius 联动，并写入 URL `preset`；
- 手动修改 accent/radius 自动切换 custom；
- Playground 测试覆盖 preset 控件与 JavaScript 预设表。

### 2026-12-01：P0 地基第十八步

- 新增 `toast/src/toast-stack.styles.ts`，为共享 Toast stack 提供 DOM 皮肤：
  - 卡片使用 `--ui-card-bg` / `--ui-border` / `--ui-radius` / `--ui-elevation-2`；
  - 左侧 tone 边、action 链接色、close 静音色与 focus ring；
  - `[hidden]` 显式隐藏，修复 `v-show` 隐藏时被 `display:flex` 覆盖、空卡片占据布局的问题；
  - 结构保持 `align-items: flex-start`，toast 按内容宽度收缩。
- `ToastStackComponent` 在 `onInit` 安装皮肤，`ElementRef` 标记为 raw，避免 DOM 被代理。
- `style-manifest.ts` 注册 `toast-stack`，状态矩阵 CSS 同时覆盖 `.matrix-card` 下的 provider，避免 fixed 浮层污染其它截图。
- Toast 视觉基线改为 `.console-toast-card`，重新生成 3 主题基线并清除历史截图中的浮层残留。
- `components/common` **480 passing**；`components/console` **185 passing**；`components/html` **154 passing**。

### 2026-12-01：P0 地基第十九步

- Playground 增加 **DOM / TUI** 预览切换：
  - DOM 继续使用真实状态矩阵 clone；
  - TUI 使用 `@tsdi/components/console` 的 `TuiRenderer.renderToTuiLines` 预渲染同一 fixture；
  - 终端 ANSI SGR 转成内联 `span`，保留颜色/加粗/选中背景；
  - 复制按钮在 TUI 模式复制纯文本终端输出。
- 状态驱动逻辑抽为共享 `driveStateMatrix`，HTML 矩阵与 TUI 预览共用同一 reset/capture 路径，避免两套状态语义漂移。
- URL 新增 `view=dom|tui` 深链接。
- 新增 `ansiToHtml` 测试与 playground TUI 模板/控件断言。
- `components/common` **481 passing**。

### 2026-12-01：P0 地基第二十步

- 视觉门禁扩展：
  - Checkbox：default（checked）/ selected（unchecked）/ disabled；
  - DataTable：loading / empty；
  - Progress：default；
- DataTable 状态 fixture 增加 `emptyLabel="No rows"`，空态不再只有表头；
- hover/active 截图只对 `selected` 状态生成，避免 loading/empty 覆盖同名基线；
- 视觉基线 **87 → 105 张**。
- `npm run test:visual` **VISUAL-OK**。

### 2026-12-01：P0 地基第二十一步

- Playground 增加控件 token 深度控制：
  - `--ui-control-height`（0 = auto）；
  - `--ui-control-pad-x`（0 = auto）；
- 新增 **Copy tokens**，复制当前 accent/focus/radius/control 覆盖为 `:root` 块；
- URL 深链接新增 `controlHeight`、`controlPad`；
- README 同步参数说明。

### 2026-12-01：P0 地基第二十二步

- 新增 `catalog/playground.ts` 作为 catalog ↔ playground 的共享映射：
  - 每个可预览组件声明 `id` / `label` / `selector`；
  - `text-field → textfield`、`data-table → datatable` 等命名差异集中处理。
- Catalog 页面：
  - 页头增加 Playground / State matrix 链接；
  - 每个可预览 widget 的标题旁增加 `Playground` 深链接（`?component=<id>&state=default`）。
- Playground 继续链接 Catalog / State matrix，形成双向跳转。
- 测试覆盖映射表、catalog 深链接、playground 每个组件的 selector。

### 2026-12-01：P0 地基第二十三步

- 新增 `npm run examples` → `docs/examples.html`：
  - 每个交互组件一节；
  - 真实 DOM 快照（共享 state fixture 抽取）；
  - 真实 TUI 快照（`TuiRenderer` + ANSI spans）；
  - Keyboard 契约（catalog metadata，缺失时明确回退）；
  - A11y / surfaces（ARIA 输入、DOM/TUI 差异说明）；
  - Playground / Catalog 深链接。
- Catalog 页头和各 widget 增加 Examples 链接，Playground/状态矩阵页头也链接 Examples。
- Catalog 主组件选择修复：多组件目录（button + button-group、toast + toast-stack）优先使用 `${name}.ts` 生成 selector/summary。
- 新增 examples / catalog metadata 测试。

### 2026-12-01：P0 地基第二十四步

- Examples 页支持组件级状态切换：
  - Button：default / loading / disabled；
  - TextField：default / readonly / error；
  - Select / Autocomplete / TreeSelect：default / selected / readonly / error；
  - Cascader：default / readonly / error；
  - DataTable：default / selected / loading / empty；
  - Tabs：default / selected；
  - MenuBar：default / open；
  - Toast：open；Progress：default / loading；Spinner：default。
- 每个状态面板包含真实 DOM + TUI 快照，状态按钮原地切换并维护 `aria-pressed`。
- Examples 测试覆盖状态按钮、状态面板和切换脚本。

### 2026-12-01：P0 地基第二十五步

- Examples 状态切换支持 URL hash 深链接：
  - 点击状态按钮写入 `#<section>-state-<state>`；
  - 刷新/直接打开该 hash 时恢复对应组件状态；
  - 导航链接 `#example-<id>` 仍定位到组件 section，不覆盖当前状态。
- 新增 hash/激活逻辑测试。

### 2026-12-01：P0 地基第二十六步

- Examples ↔ Playground 状态级互跳：
  - Examples 每个状态面板底部增加 `Open <state> in playground`；
  - Playground 页头 Examples 链接随组件/状态更新为
    `examples.html#example-<id>-state-<state>`；
  - 目标组件没有该状态时回退到最近的示例 tab（如 Toast `default → open`）。
- 状态映射集中到 `catalog/playground.ts` 的 `PLAYGROUND_EXAMPLE_STATES`，避免两页漂移。
- 新增映射回退、playground 链接和 examples state link 测试。

### 2026-12-01：P0 地基第二十七步

- Examples 页增加 light / dark / high-contrast 主题切换：
  - 写入 `?theme=`，与状态 hash 共存；
  - 刷新后恢复主题与组件状态；
  - 链接颜色改用 `--ui-focus-ring`，深色/高对比主题下保持可读。
- Examples 测试覆盖主题按钮、query 同步和 hash 保留。

### 2026-12-01：P0 地基第二十八步

- 状态矩阵 disabled 状态补齐：
  - Button（loading + static disabled）、Select、Autocomplete、TreeSelect、Cascader、TextField；
- 组件 fixture 新增 `textDisabled` / `autoDisabled` / `treeDisabled` / `cascadeDisabled`；
- 视觉门禁新增 disabled/loading 基线：
  - Button loading / disabled；
  - Select / Autocomplete / TreeSelect / Cascader / TextField disabled；
- 视觉基线 **105 → 126 张**，`VISUAL-OK`。

### 2026-12-01：P0 地基第二十九步

- 新增 focus/open 视觉基线：
  - Button focus（`data-matrix-focus`）；MenuBar open；
  - 每项覆盖 light / dark / high-contrast；
- 视觉基线 **126 → 132 张**，`VISUAL-OK`。

### 2026-12-01：P1-1 Button 异步 pending

- 修复异步 `action` 的 pending spinner：
  - `pending` 进入/退出时调用 `syncSpinner()`；
  - `tickSpinner` 使用 `busy`（loading | pending），不再只检查 loading；
  - 异步 pending 期间 spinner 跟随共享 `AnimationClock` 推进。
- 新增 async pending spinner 测试。

### 2026-12-01：P1-5 affix 命中区

- `--ui-control-affix-size` 从声明变为真实消费：
  - TextField clear/reveal；
  - Select clear/chip remove；
  - SelectTrigger clear/chip remove；
  - Autocomplete chip remove；
  - TreeSelect chip remove；
  - Cascader chip remove。
- clear/remove 控件统一 `inline-flex` 居中与最小命中区，DOM/TUI 共享 token 语义。
- 新增 affix token 使用测试，视觉基线同步更新。

### 2026-12-01：P2-5 响应式 / RTL / 触控地基

- 新增响应式/触控 token：
  - `--ui-bp-sm/md/lg`；
  - `--ui-touch-target: 24px`。
- 关键皮肤改用逻辑属性：
  - ButtonGroup 边距/圆角；
  - Card actions、Field required/info、Tab 操作间距；
  - Cascader 列分隔、Toast tone 边。
- `@media (pointer: coarse)` 下 clear/remove affix 使用 24px 触控目标。
- 视觉/契约测试覆盖 breakpoint、touch token、逻辑属性。

### 2026-12-01：P3-4 / P3-5 文档与发布门禁

- 新增 `docs/migration-2026-12.md`：
  - style manifest、control/density/breakpoint/touch token；
  - Selection 家族 readonly/invalid/async；
  - Field anatomy、Toast skin、overlay/reduced-motion；
  - 文档命令与兼容性检查清单。
- 新增 `docs/quality-gates.md`：
  - 单元、视觉、PTY、bench、source-size、文档生成与 a11y 门禁。
- README 增加 Documentation 索引。

### 2026-12-01：P2-5 RTL / narrow 视觉矩阵

- 视觉门禁增加 `rtl-narrow` 行（390px + `dir=rtl`）：
  - Select、Autocomplete、DataTable；
  - 覆盖 light / dark / high-contrast。
- 验证 chips、搜索框、表格列与滚动在窄屏 RTL 下不裁剪。
- 视觉基线 **132 → 141 张**，`VISUAL-OK`。

### 2026-12-01：P1-5 icon registry 收敛

- `UI_GLYPHS` 增加 `indeterminate`、`circle`；
- 核心组件改用共享 glyph：
  - Cascader / TreeSelect / SelectTrigger / MenuBar / DataTable 的 caret；
  - Checkbox / DataTable 的 check / indeterminate；
  - TextField / SearchField / Dialog / Upload 的 close；
  - Upload 的 plus、TextField 的 circle。
- 终端输出字符保持不变，仅统一来源，避免各组件自行硬编码。

### 2026-12-01：P2-1 DataTable 状态与密度

- DataTable 增加外部 `error` 输入：
  - 与 async source 错误共用 `asyncError`；
  - 无 source 时只显示错误、不显示无效 Retry。
- 状态矩阵 error 状态加入 “Failed to load table data”。
- 视觉基线新增：
  - DataTable error（3 主题）；
  - DataTable compact selected（3 主题）。
- 视觉基线 **141 → 147 张**，`VISUAL-OK`。

### 2026-12-01：P2-4 Feedback 状态层级

- Toast open fixture 扩展为 info / success / error 三条：
  - 展示 action、close、tone 颜色与多行堆叠；
- Toast skin 为 success/error/warning 增加 message 颜色：
  - `--ui-success-fg` / `--ui-danger-fg` / `--ui-warning-fg`；
- 视觉基线更新（3 主题），新增 tone 颜色契约测试。

### 2026-12-01：P3-3 TUI golden 扩展

- `components/console` PTY golden 扩展覆盖：
  - Select multi + chips；
  - Autocomplete multi chips + overflow；
  - TabBar windowed overflow；
  - DataTable 多行/单元格分隔；
  - 保留既有 button/status 行。
- 更新 `scripts/tui-pty.golden.txt`，`npm run test:pty` 通过。

### 2026-12-01：P3-5 统一验证入口

- `npm run docs`：一次生成 catalog / state matrix / playground / examples；
- `npm run verify`：test + visual + PTY + bench:check + source-size；
- 修复 DataTable retry 可见性改为 `canRetry` getter，避免模板表达式未定义。

### 2026-12-01：P3-5 verify 门禁修正

- `npm run verify` 的 source-size 改为从仓库根执行，避免 baseline 路径错位；
- 完整 verify 通过：test + visual + PTY + bench + source-size。

### 2026-12-02：TabBar 右键菜单关闭与 TUI 隐藏修复

- 右键菜单改为总是挂载（`v-show`），避免 DOM 子组件模板根级 `v-if` 不生效导致菜单常显；
- `tab-bar` 通过 getter 提供绑定闭包（`:actionAction` / `:closeAction`），
  子组件拿到的函数不再丢失父实例 `this`；
- 点击菜单项在 `try/finally` 中关闭菜单，宿主动作抛错也不会卡在打开状态；
- 外部 `mousedown` 与 `Escape` 关闭菜单，解绑逻辑抽到
  `tab-bar/src/tab-bar.context.ts`，`onDestroy` 一并释放监听；
- `components/console` 的 inline/flex 渲染路径补齐 `display: none` /
  `hidden` 判定：`v-show` 在 `.tab-bar` 这类 flex 容器内不再把隐藏节点
  泄漏到终端文本，PTY golden 保持 `[TUI-PTY-OK]`；
- 回归：`tab-bar-dom` / `tab-bar` 18 passing，console 121 passing，
  common 488 passing，html 154 passing，visual 与 source-size 通过；
- `npm run docs` 重新生成 state matrix/playground/examples 与基线。

---

## 10. 完成度

| 领域 | 状态 | 交付 |
|---|---|---|
| P0-1 Style manifest | 完成 | 35+ 皮肤统一注册，漏注册测试 |
| P0-2 Token | 完成 | semantic/control/density/breakpoint/touch token；裸色 ratchet |
| P0-3 Anatomy | 完成 | Button/Field/Select 家族 control 高度、内距、affix、focus |
| P0-4 状态矩阵 | 完成 | 9 状态 × 3 主题；disabled/error/loading/empty/open/focus 基线 |
| P0-5 文档门禁 | 完成 | catalog/state/playground/examples 生成与链接测试 |
| P1-1 Action | 完成 | loading/async pending spinner、ButtonGroup、ToggleGroup |
| P1-2 Form | 完成 | Field anatomy、aria 自动接线、native input 路径 |
| P1-3 Selection | 完成 | Select/Autocomplete/TreeSelect/Cascader chips、readonly/invalid、async |
| P1-4 DynamicForm | 完成 | shared select class、checkbox/radio visual layer、async/dynamic fields |
| P1-5 Icon/clear | 完成 | shared glyph registry；affix hit area 消费 `--ui-control-affix-size` |
| P2-1 DataTable | 完成 | density/empty/error/loading 视觉；column chooser/export 既有 |
| P2-2 Navigation | 完成 | tabs/menu-bar selected/hover/active/open；overflow keyboard 既有 |
| P2-3 Overlay | 完成 | backdrop/focus/scroll lock/exit、reduced-motion motion token |
| P2-4 Feedback | 完成 | toast tone hierarchy、progress/spinner states、shared clock |
| P2-5 Responsive/RTL/Touch | 完成 | breakpoint/touch token、逻辑属性、RTL-narrow 视觉行 |
| P3-1 Playground | 完成 | DOM/TUI、theme/density/token、URL deep links、copy |
| P3-2 Examples | 完成 | 每组件 DOM/TUI、state tabs、keyboard/a11y、hash deep links |
| P3-3 Baselines | 完成 | 147 DOM 基线 + 扩展 PTY golden |
| P3-4 Docs | 完成 | migration/quality-gates/README/plan |
| P3-5 Gates | 完成 | `npm run verify` = test + visual + PTY + bench + source-size |
