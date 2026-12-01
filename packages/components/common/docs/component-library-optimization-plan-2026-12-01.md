# 通用组件库优化方案（Selection / Form 重点，对标 MUI / Ant Design）

> 日期：2026-12-01
> 范围：`packages/components/common` 的 Selection 家族（`select-list`、`select-trigger`、
> `autocomplete`、`tree-select`、`cascader`、`search-list`、`dynamic-form` 的 select）
> 及 DOM / TUI 渲染适配层。
> 参考：Material UI（Select / Autocomplete）、Ant Design（Select / TreeSelect /
> Cascader / Form）、WAI-ARIA Authoring Practices（Combobox / Listbox）、Radix UI。
> 原则：对标信息架构、状态模型与操作细节，不复制品牌视觉与 React 专有 API；
> 保持 renderer-neutral 单模板，DOM/TUI 共享状态、语义和键盘契约；新增能力默认
> 向后兼容，不删除或降级已有功能。

---

## 0. 结论摘要

当前 `select-list` 的多选不是“多选字段”，而是“在菜单面板上追加了 chips”。这导致
四类问题：

1. **状态表达不一致**：多选的“已选值”只在面板底部以 chips 出现，选项行本身没有
   selected 标记；TUI 里连 chips 的位置、顺序、标题都与 DOM 不同。
2. **字段能力缺失**：没有“控件级 disabled/readonly/required/invalid”、没有
   `maxTagCount`、没有 Backspace/Delete 删除 chip、没有统一 `changeAction`。
3. **双表示分裂**：DOM 用 `.select-rows` 画列表，TUI 用隐藏的 `<select>` 画列表；
   两者顺序、标题、选中态各自维护，必然漂移。
4. **家族碎片化**：`select-list`、`autocomplete`、`tree-select`、`dynamic-form`
   各自实现值模型、chips、键盘和异步，行为与 ARIA 不一致。

建议按 **“一个值模型 + 一个状态机 + 一个 OptionList 语义 + 两套 skin”** 重构建
Selection 家族，分五阶段落地：

- **P0 正确性**：TUI/DOM 选中态、顺序、标题去重、通用 DOM 样式、回归门禁。
- **P1 多选字段**：inline chips、`maxTagCount`、键盘删除、统一 change 事件、
  disabled/required/invalid。
- **P2 异步与规模**：共享 async controller、debounce/abort/retry、虚拟窗口、
  filterOption/onSearch。
- **P3 家族统一**：Autocomplete / TreeSelect / Cascader / dynamic-form 迁移到
  同一价值模型与字段契约。
- **P4 质量闭环**：DOM/TUI parity 矩阵、axe、PTY golden、截图（具备 Chromium
  依赖时）、状态矩阵、性能预算。

---

## 1. 现状审计（基于代码与真实 TUI 输出）

### 1.1 真实 TUI 输出暴露的问题

用 `TuiRenderer` 渲染以下模板：

```html
<select-list title="Assignees" multiple searchable clearable
    :options="options" :values="values" :visibleCount="3"></select-list>
```

`options = Alpha/Beta/Gamma`，`values = ['beta', 'alpha']`，真实输出（去 SGR）：

```text
╭──────────────────────────────────────╮
│  ✕                                   │
│  Assignees                           │  ← 标题第 1 次
│  › 1. Alpha                          │  ← 只有 active，没有 selected
│    2. Beta                           │  ← 已选但没有标记
│    3. Gamma                          │
│   Beta✕                              │  ← chips 在列表之后
│   Alpha✕                             │
│   Clear                              │
│                                      │
│  Search…                             │
│  Assignees                           │  ← 标题第 2 次
│                                      │
╰──────────────────────────────────────╯
```

问题逐条对应：

| # | 现象 | 根因 | 影响 |
|---|---|---|---|
| 1 | 已选 Beta/Alpha 在选项行没有标记 | TUI `<select>` 只接收 `selectedIndex`，没有 `values` | 多选不可读，键盘用户不知道已选什么 |
| 2 | 标题出现两次 | `<select title>` 与 `.select-title` 各画一次 | TUI 视觉重复，DOM 不重复 |
| 3 | chips 在选项列表之后 | 模板里 `<select>` 在 `.select-values` 之前 | TUI/DOM 顺序相反 |
| 4 | Clear 独占一行、与 chips 分离 | chips/clear 是独立 div | 不像字段，像临时面板 |
| 5 | 搜索框在 chips/标题之后 | 模板顺序固定为 select → chips → search → labels | 字段操作顺序不自然 |
| 6 | DOM 与 TUI 的列表不是同一棵结构 | DOM 隐藏 `<select>` 用 `.select-rows`，TUI 画 `<select>` | 后续任何改动都要双写 |

DOM 侧对应的真实结构是：`.select-core` 被宿主 CSS 隐藏，`.select-rows` 可见；
TUI 侧正好相反：`.select-rows` 被 console CSS 设为 `display:none`，`.select-core`
被绘制。**同一份模板里存在两套互斥的列表表示。**

### 1.2 `select-list` 多选能力缺口

当前 `select/src/select.ts`（574 行）已支持：

- `multiple` + `values` + `valuesAction`/`removeAction`；
- chips（`selectedLabels`）按 `values` 顺序、last-known label 缓存、tags value；
- `searchable`、`source(query, signal)`、`loading`/`error`；
- `group`、`description`、`disabled` option；
- Arrow/Home/End/Enter/Space/Escape、type-ahead；
- `SelectionPanelPolicy` 的 outside/escape。

但距离 MUI/AntD 的“多选字段”仍缺：

| 能力 | 当前 | MUI / AntD 对标 | 结论 |
|---|---|---|---|
| 已选标记 | 只有 chips；选项行无 `selected` 标记 | Listbox 选项 `aria-selected` + 勾选/高亮 | P0 |
| chip 位置 | 面板内独立区域（TUI 在列表后，DOM 在列表前） | 字段控件内，与输入框同一行 | P1 |
| 删除 chip | 仅鼠标/Enter 点 `✕` | Backspace 删除最后一个；chip 可聚焦 Delete | P1 |
| 溢出 | 无 | `maxTagCount` + `+N` / `maxTagPlaceholder` | P1 |
| 自定义渲染 | 无 | `renderValue` / `tagRender` / `optionRender` | P1 |
| 统一事件 | `selectAction` / `removeAction` / `valuesAction` | `onChange(value, option)` | P1 |
| 控件状态 | 无整体 disabled/readonly/required/invalid | FormControl/Form.Item 统一 | P1 |
| 搜索策略 | 每次输入即请求，无 debounce | `filterOption` / `onSearch` / debounce | P2 |
| 已选过滤 | 无 | `filterSelectedOptions` | P2 |
| 标签分隔 | 只有单 tag 追加 | `tokenSeparators`、多 tag 粘贴 | P2 |
| 分页键 | 文档声称 PageUp/PageDown | APG listbox 支持 | P0（实现或修正文档） |
| 虚拟化 | `visibleCount` 窗口 | `virtual` / `listHeight` | P2 |
| ARIA 字段 | 无 `aria-invalid`/`aria-required`/`aria-describedby` | Form 级联动 | P1 |
| 通用 DOM 样式 | **没有 `select.styles.ts`** | 组件自带样式 | P0 |
| TUI 选中态 | 无 | 勾选 glyph + 计数 | P0 |

### 1.3 家族现状矩阵

| 组件 | 值模型 | 多选展示 | 删除 | 键盘 | 异步 | TUI |
|---|---|---|---|---|---|---|
| `select-list` | `values: string[]`（宿主控制） | 面板内 chips | 鼠标/Enter | 有 roving，无 Backspace | `source`，无 debounce | 选项行无 selected 标记 |
| `select-trigger` | 单值 `value`/`label` | 无 | clear | Enter/Space/Escape | 无 | 文本 trigger |
| `autocomplete` | 单值 + `values` | 输入框上方 chips | 鼠标 | roving/Enter/Escape | `loadOptions` | 与 DOM 同模板 |
| `tree-select` | `selectedId`/`checkedIds` | trigger 内 chips | 鼠标 | 树导航 | `loadChildren` | 有 chips |
| `cascader` | `path` 单值 | 无 | 无 | 列导航 | 无 | 文本 |
| `search-list` | `selectedId` 受控 | 无 | 无 | roving | `source` | 共用 |
| `dynamic-form` select | 逗号字符串 | 原生 `<select multiple>` | 原生 | 原生 | 无 | 渲染为纯文本选项，无选中态 |

结论：**每个组件都“能用”，但没有共享的“选择字段”语义。** 多选问题只是最明显的
表现，根因是缺少 `SelectionValueModel` / `SelectionController` / `OptionList` 三层。

### 1.4 质量门禁缺口

- `components/console` 没有 `select-list` 多选 spec，也没有 PTY golden 覆盖多选。
- `catalog/overrides.ts` 声明 Select 支持 `PageUp/PageDown`，实现没有。
- 状态矩阵没有“multi selected / multi focused / maxTag overflow”卡片。
- `select-list` 不在通用 DOM 样式 (`select.styles.ts`) 内，浏览器可用性依赖宿主
  CSS（agent-ui 的 `web/console.css` 只覆盖 `agent-console-select-panel` 内部）。
- axe 覆盖了 Select parity，但没有覆盖多选 chips 的删除按钮、overflow `+N`、
  disabled/readonly 组合。

---

## 2. MUI / Ant Design 对标

### 2.1 值模型

| 能力 | MUI | Ant Design | 本库目标 |
|---|---|---|---|
| 单值 | `value: T` | `value: T` | `value: string` |
| 多值 | `value: T[]` + `multiple` | `mode="multiple"` + `value: T[]` | `values: string[]`（兼容） |
| 自定义比较 | `isOptionEqualToValue` | `fieldNames` / value 相等 | `compareWith(a,b)`（可选） |
| 自定义标签 | `getOptionLabel` | `optionLabelProp` | `getOptionLabel(option)` |
| 受控/非受控 | `value` / `defaultValue` | `value` / `defaultValue` | 新增 `defaultValues` |
| 表单值 | `event.target.value` | `labelInValue` | 兼容 string 数组；可选 `labelInValue` |

### 2.2 展示与溢出

| 能力 | MUI | Ant Design | 本库目标 |
|---|---|---|---|
| chip 渲染 | `renderValue` | `tagRender` | `tagRender(item, index) → string` |
| 最大标签数 | Autocomplete `limitTags` | `maxTagCount` | `maxTagCount: number \| 'responsive'` |
| 溢出占位 | `+N` | `maxTagPlaceholder` | `maxTagPlaceholder(omitted)` |
| 空值显示 | `displayEmpty` | `placeholder` | `placeholder` |
| 选项渲染 | `renderOption` | `optionRender` | `optionRender(option) → string` |
| 已选过滤 | `filterSelectedOptions` | 默认隐藏已选项可配 | `filterSelectedOptions` |

### 2.3 交互

| 操作 | MUI / AntD | 本库目标 |
|---|---|---|
| 打开 | 点击 trigger / ArrowDown / Enter / Space | 同 |
| 移动 | Arrow / Home / End / PageUp / PageDown | 补齐 PageUp/PageDown |
| 选择 | Enter / Space / click | 同 |
| 多选关闭 | `disableCloseOnSelect` 控制 | `closeOnSelect`（默认 false） |
| 删除 chip | Backspace（空输入）/ chip Delete | 同 |
| 清除全部 | `allowClear` | `clearable` + `clearAction` |
| 搜索 | `filterOption` / `onSearch` | `filterOption` + `searchAction` |
| 新建标签 | `freeSolo` | `tags` + `tokenSeparators` |
| 已选跳转 | `autoHighlight` / `autoSelect` | `autoHighlight` |

### 2.4 可访问性

WAI-ARIA APG 的 combobox + listbox 契约：

- trigger/input：`role="combobox"`、`aria-expanded`、`aria-controls`、
  `aria-activedescendant`、`aria-autocomplete="list"`；
- listbox：`role="listbox"`、`aria-multiselectable="true"`；
- option：`role="option"`、`aria-selected`、`aria-disabled`；
- chips：`role="list"` / `listitem`，删除按钮有独立 `aria-label`；
- 字段：`aria-required`、`aria-invalid`、`aria-describedby`；
- 状态变化：`aria-live="polite"` 播报 “N selected”，做节流；
- 键盘焦点始终可见；TUI 用 glyph + 文本，不只靠颜色。

### 2.5 不作为目标的部分

- 不复制 MUI 的 `sx`/hooks、AntD 的 CSS-in-JS 运行时。
- 不引入 React 生态依赖。
- 不把菜单/命令面板（`suggestion`、palette）改成表单字段；它们继续使用面板语义。

---

## 3. 目标设计

### 3.1 分层

```text
┌──────────────────────────────────────────────────────────────┐
│ SelectField / Autocomplete / TreeSelect / Cascader / Form   │
│  - trigger、chips、open/close、字段状态（required/invalid） │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ SelectionController（共享状态机，纯逻辑）                    │
│  - value(s) / query / activeIndex / open / loading / error   │
│  - select / deselect / remove / clear / move / page          │
│  - async source：debounce、abort、stale guard、retry、cache  │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ SelectionValueModel（纯函数，无 UI）                         │
│  - normalize / dedupe / toggle / compare / labels / overflow │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│ OptionList（renderer-neutral 语义）                          │
│  - groups、disabled、selected、active、window、empty/loading │
└───────────────┬───────────────────────────┬──────────────────┘
                │                           │
      DOM skin（CSS/portal/ARIA）     TUI skin（glyph/window）
```

原则：

1. **值模型只做纯数据**，不读 DOM、不读 proxy、不携带 renderer 分支。
2. **状态机只关心 selection 行为**，不画任何东西。
3. **OptionList 只输出语义行**（label/value/group/disabled/selected/active），
   DOM/TUI 各自决定怎么画。
4. **字段组件负责 trigger/chips/校验**，面板组件负责列表。
5. 菜单/命令面板继续复用面板，不被迫获得字段语义。

### 3.2 值模型 API

```ts
export type SelectionValue = string;

export interface SelectionOption {
    value: SelectionValue;
    label: string;
    description?: string;
    group?: string;
    disabled?: boolean;
    /** Extra text for local filtering. */
    keywords?: string[];
}

export interface SelectionModelOptions {
    multiple?: boolean;
    compareWith?: (a: SelectionValue, b: SelectionValue) => boolean;
    getOptionLabel?: (option: SelectionOption) => string;
    maxTagCount?: number | 'responsive';
    maxTagPlaceholder?: (omitted: SelectionOption[]) => string;
}

export function normalizeSelectionValues(
    values: readonly SelectionValue[] | SelectionValue | null | undefined,
    options?: SelectionModelOptions
): SelectionValue[];

export function toggleSelectionValue(
    values: readonly SelectionValue[],
    value: SelectionValue,
    options?: SelectionModelOptions
): { values: SelectionValue[]; selected: boolean };

export function resolveSelectionChips(
    values: readonly SelectionValue[],
    options: readonly SelectionOption[],
    cache: Map<SelectionValue, string>,
    model?: SelectionModelOptions
): { visible: SelectionChip[]; omitted: number };

export interface SelectionChip {
    value: SelectionValue;
    label: string;
}
```

要求：

- 输入去重、保序；`values` 顺序就是 chip 顺序（MUI/AntD 都是这个直觉）。
- 异步过滤导致 option 暂时缺失时，用 last-known label cache，不丢 chip。
- `maxTagCount` 计算只依赖可见 chip 宽度估算（CJK 用 `getDisplayWidth`），
  TUI 与 DOM 使用同一 `resolveSelectionChips`。
- `'responsive'` 由宿主传入可用宽度；TUI 用终端列宽，DOM 用容器宽度。

### 3.3 状态机

```ts
export type SelectionPhase = 'closed' | 'opening' | 'open' | 'closing';

export interface SelectionState {
    phase: SelectionPhase;
    values: SelectionValue[];
    query: string;
    activeIndex: number;
    loading: boolean;
    error: string;
    /** Whether the active row is only highlighted or also selected. */
    activeSource: 'keyboard' | 'pointer' | 'program';
}
```

操作：

| 操作 | 状态变化 | 事件 |
|---|---|---|
| `open()` | `closed/opening → open` | `openAction(true)` |
| `close()` | `open/closing → closed` | `openAction(false)` |
| `move(delta)` | `activeIndex` 跳过 disabled、首尾循环 | 无 |
| `page(delta)` | 按 `visibleCount` 跳页 | 无 |
| `select(index)` | 多选 toggle；单选设值并关闭 | `changeAction(change)` |
| `remove(value)` | 移除指定值 | `changeAction(change)` |
| `clear()` | 清空 | `changeAction(change)` |
| `search(query)` | 重置 active，触发 source | `searchAction(query)` |

**active 与 selected 必须分离**：

- `activeIndex`：键盘当前位置，TUI 用 `›`，DOM 用 `aria-activedescendant`；
- `values`：真正选中，TUI 用 `[x]` / `✓`，DOM 用 `aria-selected` + 勾选。

### 3.4 统一事件

保留旧事件，新增统一事件：

```ts
export type SelectionChangeAction =
    | 'select' | 'deselect' | 'remove' | 'clear' | 'set';

export interface SelectionChange {
    values: SelectionValue[];
    options: SelectionOption[];
    action: SelectionChangeAction;
    source: 'pointer' | 'keyboard' | 'programmatic';
}

@Attribute() changeAction?: (change: SelectionChange) => void;
```

兼容策略：

- `selectAction(value)`：多选时仅“新增选择”触发，单选时提交选择（保持现状）。
- `removeAction(value)`：仅“移除单个值”时触发（保持现状）。
- `valuesAction(values)`：任何值变化后触发（保持现状）。
- `changeAction(change)`：新增，任何用户操作后触发一次，携带 action/options/source。
- 程序化设置 `values` 不触发 `changeAction`（受控组件由宿主驱动）。

### 3.5 展示契约

#### 字段布局

```text
┌─────────────────────────────────────────────────────┐
│ Assignees *                                         │
│ ┌─────────────────────────────────────────────────┐ │
│ │ [Beta ✕] [Alpha ✕] +2    Search…            ▾  │ │
│ └─────────────────────────────────────────────────┘ │
│ Selected 4 · Required                               │
└─────────────────────────────────────────────────────┘
```

- chips 在控件内、输入框之前；
- `maxTagCount` 超出显示 `+N`，`+N` 可聚焦/点击展开完整列表；
- 单选时显示 label/placeholder，不显示 chips；
- 清除按钮只在 hover/focus/有值时出现（DOM），TUI 常显但靠文本；
- 错误/提示在控件下方，`aria-describedby` 关联。

#### TUI 布局

```text
Assignees *
┌──────────────────────────────────────────────┐
│ [Beta ✕] [Alpha ✕] +2  Search…               │
├──────────────────────────────────────────────┤
│ ✓ Alpha                                      │
│ › ✓ Beta                                     │
│   Gamma                                      │
│                                              │
│ 4 selected · Enter toggle · Esc close        │
└──────────────────────────────────────────────┘
```

- `✓` 表示已选，`›` 表示 active；两者可同时出现；
- 行首固定宽度，避免 selected/active 变化导致抖动；
- `+N` 用文本，不依赖颜色；
- 长列表沿用窗口化，PageUp/PageDown 按窗口跳页；
- 窄终端下 chips 换行，`+N` 优先保留。

### 3.6 键盘契约

| 场景 | 键 | 行为 |
|---|---|---|
| trigger 聚焦 | Enter / Space / ArrowDown | 打开面板 |
| 面板内 | ArrowUp/Down | 移动 active，跳过 disabled，循环 |
| 面板内 | Home / End | 首/尾 |
| 面板内 | PageUp / PageDown | 上/下一页（按 visibleCount） |
| 面板内 | Enter / Space | toggle active（多选）或提交并关闭（单选） |
| 多选字段 | Backspace（query 为空） | 删除最后一个 chip |
| chip 聚焦 | Delete / Backspace | 删除该 chip |
| chip 聚焦 | ArrowLeft / ArrowRight | 在 chips 间移动焦点 |
| 任意 | Escape | 关闭面板；不冒泡到 composer |
| 任意 | Ctrl/Cmd+A | 全选（可选，需宿主开启） |
| 搜索 | 可打印字符 | 过滤 / type-ahead |
| tags | Enter | 把 query 作为新 tag |
| 表单 | Tab / Shift+Tab | 离开字段，焦点回到 trigger |

TUI 与 DOM 必须共用同一张表；TUI 的输入分发把按键映射到同一 controller 方法。

### 3.7 可访问性契约

- trigger/input：`role="combobox"`、`aria-expanded`、`aria-controls`、
  `aria-activedescendant`、`aria-autocomplete="list"`、`aria-haspopup="listbox"`。
- listbox：`role="listbox"`、`aria-multiselectable`、`aria-label`/`aria-labelledby`。
- option：`role="option"`、`id`、`aria-selected`、`aria-disabled`。
- chips：`role="list"`，每个 chip `role="listitem"`；删除按钮是真实 button
  （或 TUI 可聚焦等价物），`aria-label="Remove {label}"`。
- 字段：`aria-required`、`aria-invalid`、`aria-describedby` 指向 hint/error。
- 计数：`aria-live="polite"` 的隐藏文本 `"4 selected"`，变更时节流。
- `+N`：可聚焦 button，`aria-label="Show 2 more selected values"`。
- 禁止仅用颜色表达 selected；TUI 必须有 glyph。

### 3.8 异步契约

```ts
export interface SelectionSource {
    (query: string, signal: AbortSignal): SelectionOption[] | Promise<SelectionOption[]>;
}
```

- 默认 debounce 200ms（可配 `debounce`）；
- 每次请求 `AbortController`，旧请求结果丢弃（request id）；
- `loading`/`error`/`empty` 三态互斥；
- 失败保留旧 options 与已选 labels，显示 retry；
- `filterOption` 在本地过滤；`searchAction(query)` 给宿主做远程搜索；
- `filterSelectedOptions` 默认 false（保留已选可再次点击取消）；
- `cache` 按 query 缓存，最多 N 条，避免重复请求；
- 不因异步刷新丢失已选 chip（last-known label）。

### 3.9 DOM 适配

新增 `select/src/select.styles.ts`：

- 组件首次挂载时 `installSelectStyles(document)`；
- `.select-core` 在 DOM 中 `display:none`，仅作为 TUI 语义元素；
- `.select-rows` 负责 listbox 布局、滚动、hover、selected、group；
- chips 使用 `--ui-chip-*` / `--ui-border` / `--ui-radius` token；
- 面板 portal/placement 复用 `SelectionPanelPolicy`；
- RTL：chips/关闭按钮/箭头镜像；
- 触控：删除按钮至少 24px 命中区；
- 响应式：`maxTagCount="responsive"` 按容器宽度计算。

### 3.10 TUI 适配

短期（P0，最小改动）：

- `<select>` 增加 `values`/`valuesJson` 属性；
- `console/src/tui.ts` 的 `case 'select'` 读取 values，行首画 `✓`/`[x]`；
- active 仍用 `›`，与 selected 独立；
- 移除 `<select>` 上的 `title`/`meta`/`hint`，统一由 label 绘制，消除重复；
- 把 `<select>` 移到与 `.select-rows` 相同的位置，保证 chips/search 顺序与 DOM 一致；
- 行首固定宽度（`✓ ` / `  `）避免抖动。

中期（P1/P2）：

- 抽出 `formatConsoleOptionRow({ selected, active, disabled, label, description })`，
  DOM/TUI 共用同一语义输入；
- `maxTagCount` 用同一 `resolveSelectionChips`，TUI 按终端宽度计算；
- PageUp/PageDown 在 controller 里实现，TUI/DOM 同时获得。

长期（P3）：

- 评估是否让 TUI 直接渲染 `.select-rows` 结构，删除 `<select>` 虚拟元素；
- 在迁移完成前，`<select>` 与 `.select-rows` 必须由同一份 `visibleOptions`
  数据驱动，禁止各自计算。

### 3.11 表单集成

`dynamic-form` 的 select 目前使用原生 `<select multiple>` + 逗号字符串：

- DOM 可用，但 TUI 只渲染选项文本，没有 selected/multiple 语义；
- 与 `select-list` 的 chips/键盘/异步完全脱节。

目标：

1. 保留 `selectValues()` 的逗号字符串兼容解析；
2. `field.multiple === true` 时优先渲染共享 `ui-select-field`；
3. 增加 `field.native === true` 的显式回退，保证无 JS/特殊场景；
4. `changeAction` 映射到 `updateValue`，序列化仍默认 CSV；
5. 校验/必填/错误继续由 Field 统一提供；
6. 在 TUI 中同一字段显示 chips + 勾选列表，而不是裸选项文本。

---

## 4. 分阶段路线图

### P0：正确性与一致性（优先，1–2 天）

| 项 | 改动 | 验收 |
|---|---|---|
| P0-1 TUI 选中态 | `<select>` 接收 `values`，行首 `✓`/`[x]`；active 与 selected 分离 | console spec：多选行标记正确；PTY golden |
| P0-2 顺序/重复 | 移除 `<select>` 的 title/meta/hint；调整模板顺序，chips/search 在列表前 | TUI 输出与 DOM 语义顺序一致 |
| P0-3 通用 DOM 样式 | 新增 `select.styles.ts` + `installSelectStyles`；DOM 隐藏 `.select-core` | 独立 DOM 测试不依赖 agent-ui CSS |
| P0-4 分页键 | 实现 PageUp/PageDown，或修正 catalog 文案 | 键盘矩阵 |
| P0-5 回归门禁 | 新增 `select-multi` console spec + PTY golden + axe multi 状态 | 全部通过 |

风险控制：

- 不动 agent-ui palette 的 `suggestion` 路径；
- 不改 `selectAction`/`removeAction` 语义；
- 状态矩阵签名会变化，需显式重生成基线。

### P1：多选字段（3–5 天）

| 项 | 改动 | 验收 |
|---|---|---|
| P1-1 值模型 | 新增 `src/selection-value.ts`（normalize/toggle/chips/overflow） | 纯函数单测 |
| P1-2 字段布局 | 新增 `ui-select-field`（或扩展 `select-trigger` 的 multiple） | DOM/TUI 同布局 |
| P1-3 键盘 | Backspace/Delete/Left/Right、`maxTagCount` 导航 | 键盘矩阵 |
| P1-4 事件 | `changeAction(SelectionChange)`，保留旧事件 | 回调顺序测试 |
| P1-5 字段状态 | disabled/readonly/required/invalid/describedby | axe + 表单测试 |
| P1-6 渲染钩子 | `tagRender`/`maxTagPlaceholder`/`optionRender` | 示例 + 快照 |
| P1-7 标签 | `tokenSeparators`、多 tag 粘贴、`filterSelectedOptions` | 交互测试 |

### P2：异步与规模（2–4 天）

| 项 | 改动 | 验收 |
|---|---|---|
| P2-1 Async controller | debounce/abort/stale/retry/cache | 时序单测 |
| P2-2 过滤策略 | `filterOption`、`searchAction`、`filterSelectedOptions` | 本地/远程双路径 |
| P2-3 虚拟窗口 | `virtual`/`listHeight`，DOM/TUI 共用窗口算法 | 长列表测试 |
| P2-4 空/错/加载 | 统一文案、`aria-busy`、重试按钮 | axe + 交互 |
| P2-5 分组 | group 键盘跳转、分组标题语义 | 测试 |

### P3：家族统一（3–5 天）

| 项 | 改动 | 验收 |
|---|---|---|
| P3-1 Autocomplete | 复用 `SelectionValueModel` + chips/键盘/异步 | 行为不回退 |
| P3-2 TreeSelect | 复用 chips/overflow/键盘；保留树导航 | 现有测试全部通过 |
| P3-3 Cascader | 增加 multiple + `maxTagCount` | 新测试 |
| P3-4 dynamic-form | multiple select 走共享字段；保留 native 回退 | DOM/TUI 双测 |
| P3-5 SearchList | 继续作为面板，不强行字段化 | palette 回归 |
| P3-6 文档/catalog | README、overrides、示例、状态卡片 | 文档校验 |

### P4：质量闭环（持续）

- DOM × TUI 交互矩阵：default/focus/open/selected/disabled/loading/error/overflow/
  RTL/touch；
- axe：多选 chips、`+N`、disabled/readonly、required/invalid；
- PTY golden：多选选中/取消/Backspace/窄宽换行；
- 状态矩阵：新增 multi 卡片并更新签名；
- 截图回归：具备 Chromium 系统库时启用，否则显式 skip 并记录原因；
- 性能：`npm run bench:check`，不在 reactive 热路径加 per-read 缓存。

---

## 5. 测试与验收矩阵

### 5.1 单元/纯函数

- `normalizeSelectionValues`：去重、保序、单值/数组/null。
- `toggleSelectionValue`：新增、移除、重复值、compareWith。
- `resolveSelectionChips`：`maxTagCount`、`+N`、CJK 宽度、missing option cache。
- `SelectionController`：open/close/move/page/select/remove/clear、disabled 跳过。
- async：debounce、abort、stale response、retry、cache。

### 5.2 DOM

- trigger/chips 布局与焦点；
- Backspace/Delete/Left/Right；
- `maxTagCount` / `+N` / tagRender；
- `aria-expanded`/`aria-activedescendant`/`aria-multiselectable`/`aria-selected`；
- disabled/readonly/required/invalid；
- outside/Escape/portal；
- 长列表滚动与虚拟窗口；
- RTL 与触控目标尺寸。

### 5.3 TUI

- TuiRenderer 多选行：`✓`/`›` 独立；
- chips 顺序与 `+N`；
- 窄宽换行、窗口化、PageUp/PageDown；
- Backspace 删除、chip 删除；
- 标题/提示不重复；
- 与 DOM 相同操作产生相同 `changeAction`。

### 5.4 PTY / 视觉 / axe

- `components/console` 新增 `select-multi` PTY fixture（真实 `/usr/bin/script`）；
- `components/common` 新增多选状态卡片 + 结构签名基线；
- axe 覆盖多选、overflow、disabled、required/invalid；
- 浏览器截图回归在具备 Chromium 依赖的 CI 镜像中启用；当前环境缺
  `libatk-1.0`/`libatk-bridge-2.0`/`libatspi`，继续以 JSDOM + 结构签名作为替代门禁。

---

## 6. 兼容性与迁移

### 必须保持

- `select-list` 的菜单/命令面板用法（`suggestion`、`fitContent`、`visibleCount`）；
- `selectAction(value)`、`removeAction(value)`、`valuesAction(values)` 现有语义；
- `values: string[]` 的顺序即 chip 顺序、last-known label 行为；
- `tags` 的 value 即 chip label；
- `SelectionPanelPolicy` 的 opt-in outside/escape；
- agent-ui palette 的键盘与回调；
- `dynamic-form` 的逗号字符串默认编码（读取兼容数组与 CSV）。

### 新增（默认 opt-in）

- `changeAction(SelectionChange)`；
- `defaultValues` / `defaultValue`；
- `maxTagCount` / `maxTagPlaceholder` / `tagRender`；
- `filterOption` / `searchAction` / `filterSelectedOptions`；
- `tokenSeparators`；
- `disabled` / `readonly` / `required` / `invalid` / `describedby`；
- `virtual` / `listHeight`；
- `closeOnSelect`（多选默认 false）。

### 需要显式重生成

- 状态矩阵结构签名（多选卡片）；
- console PTY golden；
- catalog overrides 的键盘说明（PageUp/PageDown）；
- README 的 Select 家族 API 行。

### 禁止

- 不删除旧属性/事件；
- 不把 palette 改成字段；
- 不在共享模板写 DOM/TUI 分支；
- 不用 `setInterval` 刷新；
- 不因重构降低已有功能；
- 不在 reactive 热路径加 per-read 缓存。

---

## 7. 风险与开放问题

| 风险 | 说明 | 缓解 |
|---|---|---|
| `select-list` 同时服务菜单与字段 | 字段化可能破坏 palette | 新增 `ui-select-field`，面板保持原样 |
| TUI `<select>` 渲染器影响面 | 所有 `<select>` 都走该分支 | 先补 spec，再改；保留无 `values` 时旧行为 |
| chips 宽度估算 | CJK/emoji/ANSI 宽度差异 | 复用 `getDisplayWidth`，DOM/TUI 同函数 |
| `maxTagCount="responsive"` | DOM 容器宽度异步 | ResizeObserver 仅在 DOM 适配层，TUI 用列宽 |
| 异步缓存 | 内存增长 | LRU/上限 + 单测 |
| 状态矩阵签名变化 | 需重生成基线 | 独立提交，显式更新 |
| 行数预算 | `select.ts` 已拆分到 695 行；`ui.styles.ts` 667 行 | chip/option/key/layout 逻辑外置，select-trigger 皮肤独立 |

开放问题（需产品/宿主确认）：

1. 多选字段是新增 `ui-select-field`，还是扩展 `select-trigger`？（建议新增，避免破坏
   现有 trigger 的轻量语义。）
2. 值类型是否长期保持 `string`，还是引入泛型 `T`？（建议先 `string` + `compareWith`，
   避免大范围类型迁移。）
3. `dynamic-form` 是否默认使用共享字段，还是保持原生 `<select>` 直到 P3？
   （建议 P1 先修 TUI 选中态，P3 再切换。）
4. `maxTagCount="responsive"` 在 TUI 的降级策略：换行优先还是 `+N` 优先？
   （建议 `+N` 优先，保证行数稳定。）

---

## 8. 立即执行的 P0 清单

1. `packages/components/console/src/tui.ts`：`case 'select'` 读取 `values`，
   行首画 selected 标记，active 独立。
2. `packages/components/common/select/src/select.ts`：`<select>` 增加
   `values`/`valuesJson`；移除重复 title/meta/hint；调整模板顺序。
3. `packages/components/common/select/src/select.styles.ts`：新增通用 DOM 样式；
   DOM 隐藏 `.select-core`。
4. `packages/components/console/test/`：新增多选 TUI spec；扩展 PTY fixture。
5. `packages/components/common/test/select-multi.spec.ts`：补 selected 标记、
   PageUp/PageDown（若实现）、`maxTagCount`（P1）。
6. `packages/components/common/catalog/overrides.ts`：修正键盘说明。
7. `docs/catalog-states.html` + 基线：新增 multi selected/overflow 卡片。
8. 回归：`components/common`、`components/console`、`components/html`、
   `agents/agent-ui`，`npm run test:pty`、axe、`check-source-size`、
   `git diff --check`。

P0 完成后再进入 P1，避免在错误的列表表示上继续堆 chips。


---

## 9. 实施记录

### 2026-12-01：P0 一致性

- `select-list` 模板阅读顺序调整为 title → meta → chips → search → options → hint；
- TUI 不再重复绘制 title/meta/hint，chips/search/options 与 DOM 同序；
- `<select>` 新增 `multiple`/`values`/`loading`/`loadingText`/`error`/`emptyLabel` 语义；
- TUI 选项行新增 `✓` 已选标记，`›` 只表示 active，二者独立；
- 新增 `select/src/select.styles.ts` + `installSelectStyles`：
  - DOM 隐藏 `.select-core`；
  - `.select-list` 使用不透明 popover/dialog/background 回退；
  - `.select-shell` / `.select-rows` 继承父面板背景，避免透明弹层；
  - Autocomplete / TreeSelect / Cascader / Popover / CommandPalette 的 popover
    背景回退统一到 `--ui-card-bg`/Canvas，未定义 token 时也不再透明；
  - chips/rows/option/group/description 使用 `--ui-*` token；
- `SelectionCore.page` + PageUp/PageDown；
- console 新增 `test/select-list.spec.ts`（selected/active、阅读顺序）；
- common 多选测试新增 PageUp/PageDown 与 skin/不透明背景断言；
- PTY golden fixture 加入多选列表并更新基线。


### 2026-12-01：P1 多选字段能力

- 新增 `src/selection-value.ts`：
  - `normalizeSelectionValues` / `toggleSelectionValue` / `resolveSelectedChips`；
  - `resolveChipWindow` / `formatSelectionOverflowLabel` / `createSelectionChange`；
- `select-list` 增加：
  - `maxTagCount`（数字/`responsive`）、`responsiveTagCount`、`maxTagPlaceholder`；
  - `tagRender`、`optionRender`；
  - `changeAction(SelectionChange)`，保留旧 `selectAction`/`removeAction`/`valuesAction`；
  - `disabled`/`readonly`/`required`/`invalid`/`describedby`；
  - `filterSelectedOptions`、`tokenSeparators`；
  - Backspace 删除最后一个 chip，chip Delete/Backspace 删除，Left/Right 在 chip 间移动；
  - `+N` 溢出展开为 `−`，TUI 与 DOM 共用窗口计算；
- `ui-select-trigger` 增加多选：
  - `multiple`/`values`/`options`/chips/`maxTagCount`/`tagRender`；
  - `removeAction`/`valuesAction`/`changeAction`；
  - Backspace、chip Delete/Backspace、Left/Right；
  - 独立 `select-trigger.styles.ts`，避免继续膨胀 `ui.styles.ts`；
- 新增 `select/src/select.chips.ts`、`select.options.ts`、`select.keys.ts`、`select.layout.ts`，
  `select.ts` 从 832 行降到 695 行，`ui.styles.ts` 从 739 行降到 667 行；
- 测试：
  - `select-multi` 覆盖 overflow、renderer、changeAction、Backspace/filter、token、disabled/readonly；
  - `select-trigger-dom` 覆盖多选 chips、overflow、Backspace、readonly；
  - console PTY/TUI 覆盖 `+N` 与 selected 行；
- 结果：`components/common` 461 passing，`components/console` 184 passing，
  `components/html` 154 passing，`npm run test:pty` OK。

### 2026-12-01：P2 异步与规模

- 新增 `src/selection-source.ts`：
  - `SelectionSourceController` 统一 debounce、abort、stale-response guard、query cache、retry；
  - 组件保留 reactive `loading`/`error`/items，controller 通过回调写入；
  - cache 按查询做小型 LRU，`retry()` 强制绕过缓存；
- `select-list` 增加：
  - `debounce`（默认 0，远程场景可设 150–300ms）、`cacheSize`（默认 20）；
  - `filterOption`：自定义本地过滤，或传 `false` 关闭本地过滤；
  - `searchAction(query)`；
  - source 错误显示可聚焦的 Retry 控件，列表暴露 `aria-busy`；
  - loading/error/empty/retry 移出 listbox，避免 axe `aria-required-children`；
- 虚拟窗口继续统一由 `visibleCount` + `resolveSelectWindow` 驱动 DOM/TUI；
- 测试：
  - `selection-source` 覆盖 debounce、abort/stale、cache、error/retry；
  - `select-source` 覆盖 DOM source、缓存、错误重试、filterOption；
  - console TUI 覆盖 loading/error/retry 文本；
- 结果：`components/common` 468 passing，`components/console` 185 passing，
  `components/html` 154 passing，`npm run test:pty` OK。

### 2026-12-01：P3 Selection 家族统一（三件套）

- `autoComplete`：
  - 复用 `selection-value` 的 chip/overflow/label cache；
  - 新增 `maxTagCount`/`responsiveTagCount`/`maxTagPlaceholder`/`tagRender`；
  - 新增 `valuesAction`、`selectionChangeAction`；
  - multi 模式 Backspace 删除最后一个 chip，chip Delete/Backspace 删除；
  - `+N` 展开为 `−`，DOM/TUI 共用同一窗口计算；
- `tree-select`：
  - `checkedItems` 复用 `resolveSelectedChips`，保留 checkedIds 顺序与 label cache；
  - 新增 `maxTagCount`/`maxTagPlaceholder`/`tagRender`/`selectionChangeAction`；
  - chip 删除、Backspace、`+N`/`−`；
  - `treeCheckHandler` 根据增删发出 select/deselect/set；
- `cascader`：
  - 新增 `multiple` + `values: string[][]`；
  - 叶子路径切换保持面板打开，路径 chips 支持 `maxTagCount`/`tagRender`/`+N`；
  - 新增 `valuesChangeAction`、`selectionChangeAction`；
  - Backspace/chip Delete 删除路径；
- `dynamic-form` 的 multiple select 仍保留原生 `<select multiple>` 回退，后续 P3-4 再切共享字段。

验证：

- `components/common` **471 passing**；
- `components/console` **185 passing** + PTY OK；
- `components/html` **154 passing**；
- `microservices/admin` **146 passing**；
- `agents/agent-ui` select 定向 **30 passing**。

### 2026-12-01：P3-4 dynamic-form 共享多选

- `dynamic-form` 的 `select` + `multiple` 改为紧凑组合字段：
  - `ui-select-trigger` 显示 chips / clear / overflow；
  - 点击 trigger 才挂载共享 `select-list` 面板（search/options/`valuesAction` 复用）；
  - 表单值仍保持逗号分隔字符串（`task_1,task_2`），兼容旧数据；
  - `multiSelectValues` 对相同 raw 值复用数组引用，避免受控绑定在子组件写入时回写旧值；
  - 单项 select 保留原生 `<select>` 回退；
- `select-list` 新增 `closable`，内联表单多选可隐藏关闭按钮；
- 新增 dynamic-form DOM 测试：trigger chips、展开面板、选项点击、表单值更新与 a11y 审计；
- 结果：`components/common` 473 passing，`activities` 557 passing，
  `activities test:ui` 通过，PTY OK。

### 2026-12-01：P4 质量闭环

- axe 扩展：
  - 新增 `selection-states-a11y`：Select / Autocomplete / TreeSelect / Cascader
    的多选、overflow、loading/error、disabled 组合；
  - 共享 `auditA11y` + axe-core 同时通过；
- 状态矩阵：
  - `docs/catalog-states.html` 增加 Select + Autocomplete 多选卡片；
  - 内嵌 `SELECT_CSS`/`SELECT_TRIGGER_CSS`/`AUTOCOMPLETE_CSS`/`TREE_SELECT_CSS`/
    `CASCADER_CSS`，避免静态页面缺少组件自带 skin 导致 chips 看起来在控件外；
  - 6 状态 × 3 主题结构签名重新生成并更新
    `scripts/catalog-states-baseline.json`；
  - Select 卡片覆盖 default/focus/selected/open/disabled/loading；
- PTY/TUI golden 继续通过；
- `npm run bench:check` 通过（`COMMON-BENCH-OK`）；
- 浏览器截图门禁已落地 `npm run test:visual`：
  - 使用 Playwright Chromium 截取浅色/深色/高对比度下的 Select / Autocomplete 多选卡片；
  - 基线保存在 `scripts/visual-baseline/`；
  - 缺少 Chromium 系统库时显式 `[VISUAL-SKIP]`，`VISUAL_REQUIRED=1` 时失败；
  - `VISUAL_UPDATE=1` 更新基线；当前环境通过本地解压的 ATK/AT-SPI 库运行并通过。
- 结果：`components/common` 473 passing，`components/console` 185 passing，
  `components/html` 154 passing，PTY OK，bench OK，`npm run test:visual` VISUAL-OK。

### 2026-12-01：Autocomplete 多选回归修复

- 多选 chips 移入 `.ui-autocomplete-control`，与输入框共用一个多选框，不再悬浮在输入框上方；
- chip 删除同时更新本地 `values` 与宿主 `removeAction`/`valuesAction`，宿主回写后 chips 立即消失；
- 新增 DOM 回归：chips 位于控件内、点击 X 删除选中值、外部 `values` 清空同步；
- `components/common` 473 passing，`components/console` 185 passing，
  `components/html` 154 passing，admin 146 passing。

### 2026-12-01：专业化完善方案

- 新增 `docs/component-professionalization-plan-2026-12-01.md`；
- 对标 MUI/Ant Design/Radix，梳理视觉皮肤、组件解剖、状态矩阵、图标、动效、
  密度、响应式与 playground 的差距；
- 首批执行：style manifest、control anatomy、完整状态矩阵、icon/glyph token、
  interactive playground 与视觉基线扩展。

### 2026-12-01：专业化 P0 地基第一步

- 新增 `style-manifest` 注册 35 个皮肤，并加漏注册测试；
- 状态矩阵改用 manifest；
- 增加 control anatomy token 并接入核心控件；
- 视觉基线加入抗锯齿容差；
- common 475 passing。

### 2026-12-01：专业化 P0 地基第二步

- 状态矩阵扩展 readonly/error/empty，18 → 27 卡片；
- 新增共享 glyph token 并接入 Selection 家族；
- 静态样式统一走 `COMMON_WIDGET_CSS`；
- common 475 passing。

### 2026-12-01：交互式 playground

- 新增 `docs/playground.html` 与 `npm run playground`；
- 支持组件/状态/主题/密度/accent/radius 实时切换与 markup 复制；
- 基于真实状态矩阵 markup 克隆。
