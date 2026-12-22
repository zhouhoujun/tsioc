# @tsdi/components/ui

Renderer-neutral components and shared utilities for `@tsdi/components`.

This package is the layer between the reactive component core and the concrete
platform renderers. It contains widgets whose markup and behavior are identical
in a browser and in a terminal, plus the pure helpers both surfaces need
(display width, input handling, themes, paging, syntax tokens).

## Architecture

```
host application (agent-ui, workflow designer, admin UI, ...)
        │  @Component templates + imports
        ▼
@tsdi/components/ui          ← this package (renderer-neutral)
        │  only depends on
        ▼
@tsdi/components                 ← reactive Proxy core, template compiler,
        │                          Renderer / TemplateParser abstractions
        ├── @tsdi/components/html      (real DOM)
        ├── @tsdi/components/console   (terminal grid)
        └── @tsdi/components/xml       (headless node tree)
```

Rules this layer must keep (see the root `AGENTS.md`):

- `common` may import `@tsdi/components`, `@tsdi/components/forms` and
  `@tsdi/ioc`, nothing else from the platform packages.
- It must never import `@tsdi/components/html` or `@tsdi/components/console`, and
  must not touch Node APIs (`node:`, `process`, `Buffer`, `fs`, ...).
- Platform differences are expressed through stable semantics — shared class
  names, `data-*` attributes and plain data props — not through per-platform
  branches or duplicated markup.
- Widgets receive everything they need as `@Attribute()` inputs/callbacks and
  expose only semantic state. The HTML renderer paints DOM, the console renderer
  paints terminal cells.
- `workspace-layout`, `grid-layout` and the DOM-only parts of `menu-bar` /
  `tabs` (pointer capture, document listeners) require a DOM document. They
  degrade to sequential/no-op rendering on the console renderer; do not add a
  second platform branch in the widget.

## Entry points

| Import | Contents |
| --- | --- |
| `@tsdi/components/ui` | `BaseComponentsModule`, `ThemeService`, theme tokens/contrast, display-width, shared input helpers, raw-element marker |
| `@tsdi/components/ui/pager` | `ScrollBox`, `PagerBox`, `composePagerViewLines`, pager status copy |
| `@tsdi/components/ui/input` | `InputModule` (`ui-input` fields with type/text/number/date/time/inline-edit) and `TextareaModule` (`ui-textarea`) plus `processTextInputChunk`, cursor/word helpers, select/list windows, prompt history, undo/redo and paste-text helpers |
| `@tsdi/components/ui/display-width` | ANSI/CJK-aware display width, slicing, padding |
| `@tsdi/components/ui/fuzzy` | deterministic fuzzy scoring/ranking for palettes and filters |
| `@tsdi/components/ui/text` | template interpolation + display-width truncation |
| `@tsdi/components/ui/responsive` | phone/tablet mode + pointer-overlay viewport clamping |
| `@tsdi/components/ui/syntax` | `tokenizeCodeLine`, `normalizeCodeLanguage`, `SyntaxToken` and state types |
| `@tsdi/components/ui/motion` | `Spring` (closed-form damped harmonic), `VelocityTracker`, `prefersReducedMotion`; hosts supply frame deltas. |
| `@tsdi/components/ui` theme tokens | `THEME_TOKENS` / `themeTokens` / `contrastRatio` / `applyThemeTokens`; `ThemeService.tokens` exposes the current set, `applyTo(doc, { tokens: true })` mirrors it to `--ui-*` variables; `validateThemeDefinition` / `registerThemeDefinitions` accept a JSON theme catalogue (`name`, optional `extends`, `anchors`) and fail closed on unknown bases or non-hex anchors. |
| `@tsdi/components/ui/<widget>` | one widget package: `accordion`, `alert`, `animated-number`, `alert-notice`, `autocomplete`, `avatar`, `badge`, `breadcrumb`, `button`, `card`, `cascader`, `checkbox`, `chip`, `collapsible`, `command-palette`, `context-menu`, `data-table`, `descriptions`, `dialog`, `diff-changes`, `drawer`, `divider`, `dynamic-form`, `empty-state`, `error-details`, `field`, `file-icon`, `grid`, `hover-card`, `icon`, `image`, `input`, `kbd`, `keymap`, `layout`, `line-comment`, `list`, `loader`, `markdown`, `menu-bar`, `message-row`, `pagination`, `panel`, `popover`, `progress`, `progress-circle`, `qr-code`, `radio-group`, `rate`, `result`, `scroll-view`, `scrollbar`, `search`, `search-list`, `segmented`, `select`, `select-trigger`, `skeleton`, `slider`, `space`, `spinner`, `split-button`, `splitter`, `stat`, `status-list`, `steps`, `switch`, `tab-bar`, `tab-state-indicator`, `tabs`, `textarea`, `text-shimmer`, `timeline`, `toast`, `toolbar`, `tooltip`, `transfer`, `tree`, `tree-select`, `truncated-text`, `typeahead`, `upload` |

> **Import narrow entries from applications.** `@tsdi/components/ui`
> (the root barrel) is for package wiring/catalog generation only. Hosts such as
> `agent-ui` must import `@tsdi/components/ui/input`,
> `.../display-width`, `.../fuzzy`, `.../paste-text` or the owning widget
> entry. Importing the root from a feature package pulls every widget into the
> bundle even when only one helper is used.

## Naming conventions

- **Entry = feature slug** (`panel`, `list`, `dialog`, `alert`, `keymap`,
  `layout`, `toast`, ...). Widgets are imported from their own entry point, not
  from the root index.
- **Module = owning component + `Module`**: `PanelComponent` → `PanelModule`,
  `AlertDialogComponent` → `AlertDialogModule`, `KeymapPanelComponent` →
  `KeymapPanelModule`, `WorkspaceLayoutComponent` → `WorkspaceLayoutModule`.
  `AlertModule`, `KeymapModule` and `LayoutModule` are short compatibility
  aliases exported from the same entry points.
- **Component names name the feature**; the selector may add a role suffix to
  avoid native tags (`dialog-panel`, `select-list`). Selectors are kebab-case.
- **Canonical selector namespace is `ui-*`**. Every widget declares a `ui-`
  selector alias; existing short names (`panel`, `list`, `icon`, ...) remain in
  the same comma-separated selector for compatibility. New widgets must expose
  `ui-*`; the catalog spec enforces this.
- **Data types**: `*Item` for rendered rows (`ListItem`, `TabItem`,
  `MenuBarItem`), `*Option` for choices (`SelectOption`), `*Entry` for queue /
  persisted records (`ToastEntry`), `*Source` for injected providers
  (`TabBarSource`), `*Change` for `EventEmitter` outputs (`expandedChange`),
  `*Action` for user-intent `EventEmitter` outputs (`selectAction`, `closeAction`);
  value-returning hooks keep their callback shape (`beforeCloseAction`,
  `beforeLeaveAction`, `editValidateAction`, `highlightAction`).
- **Deprecated aliases stay one minor version**: `ListEntry` → `ListItem`,
  `PanelLineItem` → `PanelItem`, `SelectComponent.accessibilityLabel` →
  `ariaLabel`, `ListComponent.empty` → `emptyLabel`,
  `ToastStackComponent.entries` → `rows`.

## Bootstrapping

`BaseComponentsModule` provides the renderer-neutral services (currently
`ThemeService`). Import it, plus the widget modules a component declares:

```ts
import { Component } from '@tsdi/components';
import { BaseComponentsModule } from '@tsdi/components/ui';
import { PanelModule } from '@tsdi/components/ui/panel';
import { ListModule } from '@tsdi/components/ui/list';

@Component({
  selector: 'my-page',
  imports: [BaseComponentsModule, PanelModule, ListModule],
  template: `
    <panel :summary="summary" :items="detailItems"></panel>
    <list [items]="messages" @selectAction="select"></list>
  `
})
export class MyPageComponent {
  summary = '2 runs';
  detailItems = [{ lineNumber: '1', text: 'ready' }];
  messages = [{ id: 'm1', label: 'Hello' }];

  select = (item: { id: string }) => { /* ... */ };
}
```

Applications that mount a whole page pass the platform template module and the
core module; the shared modules come along through component `imports`:

```ts
const ctx = await Application.run(MyPageComponent, {
  deps: [HtmlTemplateModule, ComponentsModule]   // or XmlTemplateModule / ConsoleTemplateModule
});
```

## Services and helpers

### ThemeService

```ts
import { ThemeService, applyThemeToDocument } from '@tsdi/components/ui';

const themes = new ThemeService();
themes.current;            // 'light' (default)
themes.available;          // ['light', 'dark', 'solarized', 'high-contrast']
themes.setTheme('dark');   // notifies subscribers
themes.subscribe(theme => { /* host: swap CSS variables */ });
applyThemeToDocument(document, 'high-contrast');
```

The service stores a theme name only. Renderers own the actual CSS variables
(`components/html` mirrors the theme onto document/data attributes, the console
renderer resolves its own variables from the active stylesheet).

A host may load themes from JSON instead of calling `registerTheme` directly:

```ts
import { registerThemeDefinitions } from '@tsdi/components/ui';

registerThemeDefinitions(themes, [
  { name: 'brand', anchors: { bg: '#101418', fg: '#d0d7de', accent: '#ffb000' } },
  { name: 'brand-dim', extends: 'brand', anchors: { accent: '#4493f8' } }
]);
```

Invalid names, missing `bg`/`fg`/`accent`, non-hex anchors and unknown `extends`
are reported by `validateThemeDefinition` and skipped by the catalogue helper.

### Display width

CJK/emoji-aware text metrics used by tables, braces and terminal layout:

```ts
getDisplayWidth('组件');          // 4
sliceByDisplayWidth(text, 20);    // cut without splitting wide glyphs
padByDisplayWidth(text, 20);      // right-pad to a column count
fitByDisplayWidth(text, 20);      // slice + pad
```

### Shared input helpers

Renderer-neutral state machines for prompts, select windows and history rules:
`clampSelectIndex`, `resolveSelectWindow` (`resolveListWindow`), `formatIndexedOptionLabel`,
`clampTextCursor`, `previousGraphemeIndex`/`nextGraphemeIndex`,
`previousWordStart`/`nextWordEnd`, `shouldSkipHistoryEntry`,
`processTextInputChunk`/`shouldSubmitTextInputChunk`, `resolveEnterAction`,
`buildBrandBlock`, `parseSlashCommandLine`. The browser and the terminal feed
the same helpers so keyboard behavior stays identical.

### Raw element refs

`markElementRefRaw(elementRef)` marks a renderer element ref so the reactive
proxy never wraps it. Widgets that hand their `ElementRef` to platform layout
code call it in the constructor; otherwise DOM/console nodes would be proxied
and compared/changed unexpectedly.

## Pager and scrolling model

`ScrollBox` is the unit-agnostic scroll/follow model; `PagerBox` adds find
matches over rendered lines; `composePagerViewLines` produces the HUD + visible
rows consumed by both surfaces.

```ts
import { PagerBox, composePagerViewLines } from '@tsdi/components/ui/pager';
import { renderPagerView } from '@tsdi/components/html';       // DOM
// console: renderPrimaryTerminalScreen(...) paints the same lines

const pager = new PagerBox({ wheelStep: 3 });
pager.setContent(lines);
pager.search('error');
pager.visibleLines();
const view = composePagerViewLines(pager, viewportHeight);
```

- `ScrollBox`: `setContentHeight`, `setViewportHeight`, `setMetrics`, `scrollBy`,
  `scrollTo`, `scrollToEdge`, `handleKey`, `wheel`, `noteNewItems`,
  `resumeFollow`, `following`, `newItemCount`, `setSticky`.
- `PagerBox`: `open`/`close`, `setContent`, `search`, `nextMatch`/`prevMatch`,
  `visibleRange`/`visibleLines`, `matchesAtRow`, `scrollMatchIntoView`.
- DOM/terminal adapters live in `components/html` / `components/console`; they
  only mirror positions and paint segments (`match` / `current`).

## Syntax tokens

```ts
import { tokenizeCodeLine, normalizeCodeLanguage } from '@tsdi/components/ui/syntax';

const state = {};
const tokens = tokenizeCodeLine('const x = 1;', 'ts', state); // [{ text, kind }, ...]
```

The tokenizer is shared by both renderers: DOM emits spans with `data-tone`,
the terminal maps token kinds to code-theme colors. Keep language profiles here
— never add a second tokenizer in a renderer or in agent-ui.

## Widget catalog

All widgets are renderer-neutral and expose their state through `@Attribute()`
fields. Actions are callback attributes (`selectAction`, `closeAction`,
`changeAction`, ...); value-change notifications use `EventEmitter` fields
(e.g. `panel.expandedChange`).

The selector column lists the legacy short name; every widget also accepts its
`ui-` alias (for example `panel` / `ui-panel`, `icon` / `ui-icon`).

| Selector | Component / module | Purpose and main attributes |
| --- | --- | --- |
| `panel` | `PanelComponent` / `PanelModule` | Collapsible detail panel. `summary`, `meta`, `selection`, `hint`, `items` (`PanelItem[]`), `expanded` + `expandedChange` (also emitted when a host writes `expanded`), `styles` per-part skin, `locale`, `expandText`/`collapseText`. Project slots with `<panel-header>`, `<panel-summary>`, `<panel-body>` children; header/summary/toggle are focusable `role="button"` controls with `aria-expanded`/`aria-controls`; the body stays mounted and clicking or Enter/Space flips `expanded`. |
| `ui-accordion-group` | `AccordionGroupComponent` / `AccordionModule` | Composes `ui-accordion` sections with single-open (default) or `multiple` expansion: `items` (`AccordionGroupItem[]`), `activeId`, `expandedIds`, `size`, `variant`, `headingLevel` (passed to each section), `toggleAction`, `selectAction`, `ariaLabel`. |
| `ui-accordion` | `AccordionComponent` / `AccordionModule` | Generic collapsible section. `title`, `count`, `items` (`AccordionItem[]` with icon/label/description/badge/attrs/value), `expanded` + `expandedChange`, `toggleAction`, `selectAction`/`dragStartAction` (rows), `draggable`, `disabled`, `controlled`, `size` (`md` standard / `sm` compact palette density), `variant` (`default`/`plain`/`card`), `headingLevel` (1–6, default 3), `className`, `ariaLabel`; header tracks `aria-expanded`/`aria-controls`, the body is a labelled `role="region"`, standard density uses 14px medium labels with body padding, and expansion fades/slides in with reduced-motion support. Workflow palettes opt into `size="sm" variant="plain"`. `ui-accordion-group` composes sections with single-open (default) or `multiple` expanded state. The header is a real button (inline `data-plain` text in TUI) with Enter/Space toggling; item rows are `role="button"` with roving tabindex, `aria-disabled`, and Enter/Space select (disabled rows stay out of the tab order). Rows stay mounted while collapsed and a `<v-content>` outlet is kept for static content. Style with `installAccordionStyles(document)` / `--ui-accordion-*` variables. |
| `list` | `ListComponent` / `ListModule` | Windowed list with paging. `items`, `cursor`, `hasMore`, `hasPrevious`, `loading`, `error`, `emptyLabel` (`empty` alias), labels (`loadingLabel`/`moreLabel`/`olderLabel`), `loadPage`/`loadPreviousPage`, `selectAction`/`selectValueAction`/`closeAction`, `activeChangeAction(id)` for keyboard active option, `showClose` (`closeLabel` glyph + `closeTitle` accessible name), `visibleItems`, `windowOffset`, `showScrollbar`/`scrollbarLength` (TUI track), `maxHeight` (60vh scroll guard), detail props (`detailLines`, `contextLines`). The listbox exposes `aria-busy`, the loading row is a polite live region, load errors use `role="alert"`, and the listbox supports Arrow/Home/End + Enter/Space selection, the close/older-page controls are focusable buttons with Enter/Space activation; default loading/more/older/empty/close labels resolve through `UI_I18N`. |
| `select-list` | `SelectComponent` / `SelectModule` | Select menu/field overlay. `options` (`SelectOption[]`, optional `disabled`/`group`/`description`), `selectedIndex`, `visibleCount`, `title`, `hint`, `detailLines`, `suggestion`, `fitContent`, `maxWidth`/`minWidth`, `ariaLabel` (`accessibilityLabel` alias), `selectAction`, `valuesAction`/`removeAction`, `changeAction(SelectionChange)` (action `select`/`deselect`/`remove`/`clear`/`set`, source `pointer`/`keyboard`), `multiple`, `values`, `maxTagCount` (`number`/`responsive`), `responsiveTagCount`, `maxTagPlaceholder`, `tagRender`, `optionRender`, `showMoreTitle`/`showLessTitle`/`showLessLabel`, `clearable`/`clearLabel`, `closable`, `closeLabel`/`closeTitle`, `removeValueTitle`, `searchable` + `filterPlaceholder`, `source(query, signal)` async loading/error, `tags`, `tokenSeparators`, `filterSelectedOptions`, `disabled`/`readonly`/`required`/`invalid`/`describedby`, `policy` (`outside`/`escape`), type-ahead, `closeAction`, `keydownAction`, `maxHeight` (60vh scroll guard). The row listbox is focusable (`aria-activedescendant`, roving selection via Arrow/Home/End/PageUp/PageDown, Enter/Space select, Escape close), disabled rows are skipped, Backspace removes the last chip and focused chips support Delete/Backspace/ArrowLeft/ArrowRight; DOM/TUI share the same selected index; multi chips follow host `values` order, keep last-known async labels, show tag values as chips, and collapse behind a focusable `+N` control that expands to `−`. TUI paints `✓` for selected rows independently of the `›` active row. `installSelectStyles` provides an opaque panel/rows skin (`.select-core` is hidden in DOM), and title/meta/chips/search/options paint in one reading order. `source` runs through `SelectionSourceController` (debounce/abort/stale-response guard/query cache/retry); `debounce` defaults to 0, `cacheSize` to 20, `searchAction(query)` fires on each query, and `filterOption` accepts a predicate or `false` (disable local filtering). Source errors render a focusable retry control, and the listbox exposes `aria-busy`. Loading/search/close/remove/empty/retry default labels resolve through `UI_I18N`. |
| `dialog-panel` | `DialogComponent` / `DialogModule` | Dialog chrome: `title` (auto-used as accessible name when no explicit `ariaLabel`/`ariaLabelledby`), `lines`, `hint`, `ariaLabel`/`ariaLabelledby`/`ariaDescribedby`, `modal`, `closable` (`closeLabel` glyph + `closeTitle` accessible name via `UI_I18N`, `closeAction`), `closeOnEscape`, `maxWidth`/`minWidth`, `horizontalChrome`; `overlayOpen` registers the shared overlay stack and `scrollLock` (default on) locks document scrolling while open; `policy` bundles backdrop/scrollLock/focusTrap/restoreFocus/exitMotion. |
| `ui-hover-card` | `HoverCardComponent` / `HoverCardModule` | Rich hover/focus preview (opencode `hover-card`). `open`, `placement` (`top`/`bottom`/`left`/`right`), `openDelay`, `closeDelay`, `disabled`, `focusable`, `ariaLabel`, `openChangeAction`; trigger is the default projection and the panel projects `slot="content"`; Escape and blur/leave close, and terminal hosts open it on focus. |
| `ui-tooltip` | `TooltipComponent` / `TooltipModule` | Trigger-anchored hint (Ant Design Tooltip). `content`, `visible`, `placement`, `flip` (default on) plus cross-axis viewport shifting, `portal` (fixed viewport coordinates) or `policy` (`portal`), `disabled`, `focusable`, `openDelay`/`closeDelay`, `visibleChange`. Opens on hover/focus (browsers) and focus (TUI); hover intent delays are opt-in and Escape closes immediately, links through `aria-describedby` + `role="tooltip"`, closes on Escape, and paints the same text inline in terminal hosts. |
| `ui-popover` | `PopoverComponent` / `PopoverModule` | Host-controlled panel (Ant Design Popover). `visible`, `title`, `lines`, `placement`, `flip` (default on) plus edge-aligned viewport shifting, `portal`, `closeOnOutside`, `closable`, `closeLabel` (via `UI_I18N`), `closeAction`, `ariaLabel`, `className`, `overlayOpen`/`scrollLock`, or a single `policy` object (`portal`/`outside`/`focusTrap`/`scrollLock`/`restoreFocus`); plain close button, `role="dialog"`, Escape handling; browsers position the panel above the anchor, terminal hosts paint title/lines inline. |
| `ui-drawer` | `DrawerComponent` / `DrawerModule` | Host-controlled side panel (Ant Design Drawer). `visible`, `title`, `lines`, `placement` (`left`/`right`/`bottom`), `size`, `closable`, `closeLabel` (via `UI_I18N`), `closeAction`, `ariaLabel`, `overlayOpen`/`scrollLock`/`backdrop`/`closeOnBackdrop`, or a single `policy` object including `exitMotion`. Fixed edge panel in browsers, inline panel in TUI; plain close button, `role="dialog"`, Escape close, projected body. |
| `ui-result` | `ResultComponent` / `ResultModule` | Operation result page (Ant Design Result). `status` (`success`/`error`/`info`/`warning`/`403`/`404`/`500`), `title`, `subTitle`, `lines`, `actionLabel`, `action`, `ariaLabel`. Status glyph/tone, focusable action with Enter/Space, identical text in DOM and TUI. |
| `ui-upload` | `UploadComponent` / `UploadModule` | Upload surface (Ant Design Upload) with host-owned file I/O. `label`, `hint`, `accept`, `multiple`, `files` (`{ name, size?, status? }` or strings), `pickAction`, `removeAction`, `removeLabel`, `disabled`, `ariaLabel`; upload/remove default labels resolve through `UI_I18N`. Focusable trigger + Enter/Space, plain remove buttons, identical file list in DOM/TUI. |
| `ui-image` | `ImageComponent` / `ImageModule` | Image with caption (Ant Design Image / MUI Image). `src`, `alt` (falls back to `fallback` when empty), `fallback`, `width`, `height`, `fit`, `className`. Browsers render `<img>` + caption; terminal hosts render the caption text. |
| `ui-qr-code` | `QrCodeComponent` / `QrCodeModule` | QR matrix display (host supplies the precomputed matrix). `matrix` (`boolean[][]` or `'1010'` rows), `on`/`off` module glyphs, `quietZone`, `ariaLabel`. Encoding stays host-side so common has no Node/QR dependency; browsers and TUI paint identical rows. |
| `alert-dialog` | `AlertDialogComponent` / `AlertDialogModule` (`AlertModule` alias) | Dialog with semantic tone and primary action: adds `tone` (`info`/`success`/`warning`/`error`), `actionLabel`, `acceptAction`, plus the same title-derived accessible name, `ariaLabelledby`/`ariaDescribedby`, `modal`, `closable` (`closeLabel` glyph + `closeTitle` accessible name via `UI_I18N`), `closeOnEscape` contract. |
| `ui-toast-provider` | `ToastProviderComponent` / `ToastModule` | Root-level provider that owns/uses `ToastService`, subscribes to entries and renders the shared `toast-stack`; `show`/`dismiss`/`clear`/`invoke`/`pause`/`resume`/`pauseAll`/`resumeAll`, `position` (`top-left`/`top-right`/`bottom-left`/`bottom-right`, fixed viewport corners), `maxVisible` + overflow `+N` count, `messageWidth`, `pauseOnHover`/`pauseAllOnHover`. |
| `toast-stack` | `ToastStackComponent` / `ToastModule` | Renders `ToastEntry[]`; the host provides `ToastService` (queue: `show`, `dismiss`, `clear`, `invoke`, `pause`/`resume`, `pauseAll`/`resumeAll`, `setMaxEntries`, `subscribe`) and feeds `items` to the stack. Entries may carry `actionLabel`/`action` (for example Undo), `priority: 'high'` (sorted ahead) and `dedupeKey` (refresh an existing toast instead of stacking); async actions expose `actionPending`/`actionError`, and the stack disables the action and renders the error while pending/failed; `setMaxEntries` caps the queue and evicts the oldest normal entry first (releasing its timer); the stack exposes the action as a focusable inline button with `aria-label` from `actionLabel` and calls `actionAction(id)` (host runs `service.invoke`); the close affordance is a focusable button named by `closeTitle` (Enter/Space dismisses; the name resolves through `UI_I18N`); opt-in `pauseOnHover` forwards `pauseAction`/`resumeAction` per row, while `pauseAllOnHover` forwards `pauseAllAction`/`resumeAllAction` for the whole stack (host wires `service.pauseAll/resumeAll`). Derived `rows` carry the padded display text (`entries` alias). |
| `status-list` | `StatusListComponent` / `StatusListModule` | `title`, `ariaLabel` (falls back to `title`), `hint`, `items` (`StatusListItem[]`) for compact key/value/status rows; the panel is a `role="list"` and each row is a `role="listitem"`. |
| `keymap-panel` | `KeymapPanelComponent` / `KeymapPanelModule` (`KeymapModule` alias) | Keyboard help: `items` or `groups`, `grouped`, `title`, `ariaLabel` (falls back to `title`), `hint`; the panel is a labelled `role="region"`. |
| `tabs` | `TabsComponent` / `TabsModule` | Tab strip + content host driven by `TabsSource`; `stripOnly` renders only the bar, `activeId`, `activationMode` (`automatic`/`manual`), `select`/`create`/`close`. Projected panes stay mounted and are exposed as `role="tabpanel"` with stable `id`/`aria-labelledby` and `aria-hidden`/`tabindex` following the active tab. |
| `ui-tab-context-menu` | `TabContextMenuComponent` / `TabBarModule` | Built-in tab context menu: `visible`, `x`/`y`, `tabId`, `actions` (`{id,label,disabled?,danger?}`), `actionAction(action, tabId)`, `closeAction`; fixed positioning, Escape and Arrow/Home/End focus. |
| `ui-data-table-columns` | `DataTableColumnChooserComponent` / `DataTableModule` | Column chooser: `columns`, `hiddenColumns`, `columnOrder`, `columnWidths`, `changeAction(state)`; checkbox visibility, up/down reorder and reset, with Enter/Space keyboard support; title/reset/move labels resolve through `UI_I18N`. |
| `tab-bar` | `TabBarComponent` / `TabBarModule` | Shared strip only. Data comes from a `TabBarSource` attribute or the `TAB_BAR_SOURCE` token; `items` carry `active`, `showClose` (`true`/`false`/`'hover'`), `disabled`, plus `state` (`running`/`blocked`/`error`/`done`) and `stateLabel` for the shared `ui-tab-state-indicator`. Roving `tabindex` (one reachable tab), Arrow/Home/End navigation, Enter/Space activation, pointer close affordance plus Delete/Backspace keyboard close (`tab-close` stays focusable in TUI), `createTitle` for the glyph-only create control, plus `aria-orientation` on the inner `role="tablist"`; tabs/close/create/more targets are focusable in TUI, tab ids/`aria-controls` link to panes, the tablist contains only tabs so auxiliary controls stay outside it, and `activationMode="manual"` focuses without selecting until Enter/Space. Overflow defaults to a single Ant Design-style `…` menu (`overflowMode='menu'`, `overflowItems` for hosts that window `items`) instead of showing paging arrows; `overflowMode='scroll'` opts back into the legacy arrows. Tabs support drag reorder via `reorderAction(ids, id, targetId)`, Alt+Left/Right keyboard reorder through the same callback, and context actions via `contextAction(id, event)`; when no `contextAction` is supplied, TabBar opens the built-in `ui-tab-context-menu` with Close/Close others/Close right; a host callback overrides it. |
| `menu-bar` | `MenuBarComponent` / `MenuBarModule` | Application menu with arbitrary-depth flyout submenus (one sibling flyout per open path level). `groups` (`MenuBarGroup[]`), `label`, `ariaLabel` (menubar accessible name; falls back to `triggerTitle`/`label`), `icon`, `caret`, `align`, `open`, `selectAction`, `openChange` (`EventEmitter<boolean>`). Menu items can set `type: 'checkbox' | 'radio'` for `menuitemcheckbox`/`menuitemradio` with `aria-checked`; `children` nests flyouts at any depth and ancestors stay open while a deeper level is pinned. Trigger ArrowDown/Up opens and focuses the menu; Arrow/Home/End rove, printable keys jump to the next matching enabled item (repeating one letter cycles), ArrowRight/Left enter/leave flyouts, Escape closes and returns focus, `aria-haspopup`/`aria-expanded`/`aria-controls` track flyouts, each submenu is labelled by its parent item, and the popup is labelled by the trigger. Opt-in `overlayEnabled` registers the open menu in `OverlayManager` so stacked overlays dismiss top-only and `beforeCloseAction` can veto. |
| `workspace-layout` | `WorkspaceLayoutComponent` / `WorkspaceLayoutModule` (`LayoutModule` alias) | Left/center/right/bottom panes with draggable splitters. `leftRatio`/`rightRatio`/`bottomRatio`, `min*`, `resizable`, `*Collapsed`, `resizeAction`/`collapseAction`, `resizePane`/`togglePane` helpers. Style with `installWorkspaceLayoutStyles(document)`. |
| `grid-layout` / `grid-item` | `GridLayoutComponent` / `GridLayoutModule` | CSS-grid container. `columns`, `rows`, `gap`, `rowGap`, `columnGap`, `autoFit`, `minItemWidth`, `areas`, `flow`, `alignItems`, `justifyItems`, `fill`; items accept `span`, `rowSpan`, `start`, `end`, `rowStart`/`rowEnd`, `area`. |
| `markdown-table` / `markdown-code` | `MarkdownTableComponent` / `MarkdownModule` | Semantic table/code shells consumed by both renderers. Table cells are `MarkdownToken[]` + align; code lines are `MarkdownToken[][]` with tone classes. |
| `ui-line-comment-editor` | `LineCommentEditorComponent` / `LineCommentModule` | Inline review-comment editor (opencode `line-comment` editor, simplified). `value`, `label`, `placeholder`, `rows`, `disabled`, `submitting`, `submitLabel`/`cancelLabel`/`sendingLabel`; `changeAction`, `submitAction`, `cancelAction`; Ctrl/Cmd+Enter submits, Escape cancels, Enter keeps a newline, and submitting locks the draft. Optional `mentionSource(query, signal)` opens an inline `@mention` list with Arrow/Enter/Tab insertion; Escape dismisses only the list. `maxLength`/`showCount` render the character counter, and `autoGrow`/`autoGrowMax` grow the DOM textarea while typing. |
| `ui-error-details` | `ErrorDetailsComponent` / `ErrorDetailsModule` | Collapsible error report (opencode `error-details`). `title` (default `Error`), `message`, `details` lines, `open`, `copyLabel`, `copyAction(text)`; composes the shared collapsible shell and only shows the copy button when the host supplies an action. |
| `ui-file-icon` | `FileIconComponent` / `FileIconModule` | File-type mark for trees/lists (opencode `file-icon`). `name`, `directory`, `size`, `ariaLabel`; `resolveFileIcon()` maps extensions and special names (`package.json`, `Cargo.toml`, `.gitignore`, …) to a stable kind + fixed-width glyph, with `data-kind` and tone classes shared by DOM/TUI. |
| `ui-truncated-text` | `TruncatedTextComponent` / `TruncatedTextModule` | Single-line name/path label (opencode `truncated-text`). `text`, `maxWidth` (terminal columns), `ellipsis`, `title`, `ariaLabel`; DOM and TUI truncate at the same display width, `data-truncated` reports state, and the full text stays in `title`/`aria-label` when shortened; only truncated labels are focusable and open the shared tooltip. |
| `ui-line-comment` | `LineCommentComponent` / `LineCommentModule` | Read-only review comment card (opencode `line-comment` display variant). `comment` or default projection, `selection` context, `ariaLabel`, `openAction` (click + Enter/Space, `tabindex` only when actionable); project tools through the `actions` slot. |
| `ui-diff-changes` | `DiffChangesComponent` / `DiffChangesModule` | Additions/deletions counter (opencode `diff-changes`). `changes` accepts one `{additions,deletions}` or a list to sum; `appearance` (`compact`/`standard`), `markEmpty` sets `data-empty` on a zero side, `ariaLabel`; a zero total renders no content (`data-visible="false"`). |
| `data-table` | `DataTableComponent` / `DataTableModule` | Async `source(request, signal)`, column `filters`/`setFilter`/`clearFilters`, `column.render`, and opt-in `virtual` windowing (`scrollTop`/`viewportHeight` + row-height spacers). |
| `typeahead` | `TypeaheadComponent` / `TypeaheadModule` | Async combobox: `source(query, signal)` with loading/empty/error/retry; stale requests aborted. |
| `search-list` | `SearchListComponent` / `SearchListModule` | Searchable list/command-palette base: `items` or async `source(query, signal)`, local filtering, groups, `recentIds`, roving active row (`aria-activedescendant`) with Arrow/Home/End skipping disabled rows, loading/error/retry, `policy` (`outside` opt-in), `selectAction`/`closeAction`; controlled mode `showInput=false` + `selectedId` lets hosts own focus/query; opencode-style `popover` placement, `footer` note, `topFade` toggle and a `keyDownAction` pre-hook that can claim keys. |
| `command-palette` | `CommandPaletteComponent` / `CommandPaletteModule` | Overlay composed from `ui-search-list` + `OverlayManager`: `open`, `title`, `hint`, `items`/`source`, `recentIds`, `closable` (`closeLabel` glyph + `closeTitle` accessible name), `beforeCloseAction`, `selectAction`/`closeAction`, `openChange`. Default-registers as a `palette` overlay with `overlayEnabled`/`scrollLock`; backdrop and Escape close when allowed. |
| `inline-input` | `InlineInputComponent` / `InlineInputModule` | Click/keyboard inline editor for tab/session/task titles: `value`, `editing`, `placeholder`, `maxLength`, `changeAction`/`submitAction`/`cancelAction`/`editAction`; Enter and blur commit, Escape cancels. |
| `field` | `FieldComponent` / `FieldModule` | `ui-field-group` wrapper: label/hint/error/required + `aria-describedby` linkage; `pending`/`valid` status (`data-status`, `aria-busy`) and a role="status" pending label; projected input/select/textarea is auto-wired with generated id, label association, and reactive `aria-describedby`/`invalid`/`required`/`busy` that follow hint/error/pending/required changes; `prefixText`/`suffixText` add plain-text affixes (projected `[slot=prefix]`/`[slot=suffix]` still work); project the control inside. |
| `dynamic-form` | `DynamicFormComponent` / `DynamicFormModule` | JSON-schema form with shared validation. Fields expose `aria-required`/`aria-invalid`; the live error (`role="alert"`) and description are linked through `aria-describedby` with stable per-field ids. Opt-in `showErrorSummary` renders a focusable error summary (`errorSummaryLabel`), and `errorSummary`/`focusError(key)` expose the same state to hosts. The form captures an initial snapshot after projection: `isDirty`/`isTouched`/`touchedFields`, `captureInitial()`, `resetToInitial()` and async `canLeave()` (`beforeLeaveAction`) support leave guards without losing the existing reset-to-default behavior. `select` fields with `multiple: true` render as a compact `ui-select-trigger` (chips/clear/overflow) with the shared `select-list` mounted on open (search/chips/overflow, comma-separated form value preserved); single selects keep the native `<select>` fallback. See the main `@tsdi/components` README for the full schema, validation and host API. |
| `icon` | `IconDirective` / `IconModule` | `<icon name="run" size="sm" label="…">` (or `icon` / `glyph`), registry lookups (`getIcon`, `resolveIcon`, `hasIcon`, `ICON_NAMES`), optional SVG helpers (`iconPathAttributes`, `iconGlyphText`). |
| `ui-button` | `ButtonComponent` / `ButtonModule` | Renderer-neutral action button. `label`, `icon`, `iconGlyph`, `tone`, `size` (`xs`/`sm`/`md`/`lg`), `variant` (`solid`/`outline`/`ghost`), `shape` (`default`/`round`/`circle`), `iconOnly`, `disabled`, `loading` (+ `loadingLabel`, shared-clock `spinner`, `spinnerFrames`, `spinnerInterval`), `pressed`, `block`, `action` (may return a Promise; pending state blocks repeats and `errorAction` receives failures). Loading keeps the original label width for a stable action surface. |
| `ui-link-button` | `LinkButtonComponent` / `ButtonModule` | Link-styled action (`href`, `target`, tone/size/variant/shape, pressed/disabled, iconOnly/block); disabled links keep link semantics but suppress activation and leave the tab order. |
| `ui-toggle-button-group` | `ToggleButtonGroupComponent` / `ButtonModule` | Single/multiple toggle group: `items` (`{ id,label,icon?,disabled? }`), `value`, `values`, `multiple`, `allowEmpty`, `size`, `changeAction(value, selected, values)`, `ariaLabel`; Arrow/Home/End focus, pressed state and tone/variant change. |
| `ui-split-button` | `SplitButtonComponent` / `SplitButtonModule` | Primary action with an attached menu (opencode `split-button`). `label`, `icon`, `tone`, `size`, `disabled`, `action`; `items` (`{ id,label,icon?,iconGlyph?,disabled? }`), `menuLabel`, `selectAction`, `openChangeAction`; trigger Arrow/Home/End/Enter/Space/Escape keys, active row, outside-pointer close and `aria-haspopup`/`aria-expanded`. |
| `ui-button-group` | `ButtonGroupComponent` / `ButtonModule` | Attached button group (`ButtonModule` also exports it). `ariaLabel`, `className`; shares borders/radii and supports Arrow/Home/End focus movement across enabled buttons. |
| `ui-badge` | `BadgeComponent` / `BadgeModule` | Status/count/filter pill. `label`, `ariaLabel` (required for icon/dot-only badges), `icon`, `tone`, `size`, `variant`, `dot`, `active`, `disabled`, optional `action` (turns it into a tabbable `role="button"`; Enter/Space activate in DOM and TUI). |
| `ui-chip` | `ChipComponent` / `ChipModule` | Removable/actionable compact entity (Ant Design Tag / MUI Chip). `label`, `avatar`, `icon`, `tone`, `size`, `variant`, `selected`, `disabled`, `closable`, `action`, `removeAction`, `closeLabel`, `ariaLabel`; `<chip-prepend>` projects leading content. The close affordance is a real `<button data-plain>` (inline `✕` in TUI); Enter/Space activate and remove in both renderers. |
| `ui-context-menu` | `ContextMenuComponent` / `ContextMenuModule` | Pointer-positioned action menu (opencode `context-menu`). `open`, viewport `x`/`y`, `items` (`{ id,label,disabled?,danger? }`), `ariaLabel`, `selectAction`, `closeAction`; roving active row with Arrow/Home/End/Enter/Space/Escape, outside-pointer dismissal, focus on open, and `position: fixed` placement; the element stays mounted via `v-show` so rows update in place. |
| `ui-collapsible` | `CollapsibleComponent` / `CollapsibleModule` | Disclosure section (opencode `collapsible`). `title`, `hint`, `open`, `disabled`, `ariaLabel`, `toggleAction(open)`; the header is a native button with `aria-expanded`, projected content stays mounted but hidden while closed, and DOM/TUI paint the same caret/title/hint. |
| `ui-card` | `CardComponent` / `CardModule` | Surface card with optional title/subtitle/meta and an `actions` projection slot. `tone`, `dense`, `divider`, `headingLevel` (1–6, default 3); default projection is the body. |
| `ui-empty` | `EmptyStateComponent` / `EmptyStateModule` | Empty/search placeholder. `icon`, `title`, `ariaLabel` (falls back to `title`), `hint`, `tone`, `actionLabel`, `action`; composes `ui-button` for the action. |
| `ui-divider` | `DividerComponent` / `DividerModule` | Separator with optional label; `orientation` (`horizontal`/`vertical`), `fill` renders a terminal-safe text rule, and the label becomes the separator's `aria-label`. |
| `ui-animated-number` | `AnimatedNumberComponent` / `AnimatedNumberModule` | Number that eases to a new value (opencode `animated-number`). `value`, `duration`, `decimals`, `prefix`, `suffix`, `reduceMotion`, `ariaLabel`; the initial value paints immediately, later writes animate from the shared `AnimationClock`, and reduced motion snaps without subscribing. |
| `ui-stat` | `StatComponent` / `StatModule` | Compact metric tile. `label`, `ariaLabel` (falls back to `label`), `value`, `hint`, `tone`, `trend` (`up`/`down`/`flat`), `trendLabel`; renders as a labelled `role="group"`. |
| `ui-progress` | `ProgressComponent` / `ProgressModule` | Progress indicator with a text bar (`█`/`░`) plus `role="progressbar"`/`aria-*`. `value`, `max`, `width`, `label`, `showValue`, `indeterminate`, `indeterminateLabel` (via `UI_I18N`), `interval`, `reduceMotion`, `tone`; `aria-busy` tracks the indeterminate state, custom labels stay localizable, and the sweep advances from the shared `AnimationClock` (or freezes with `reduceMotion`) while painting the same frames in DOM and TUI. |
| `ui-progress-circle` | `ProgressCircleComponent` / `ProgressCircleModule` | Circular progress (opencode `progress-circle`). `value`, `max`, `appearance` (`compact`/`indicator`), `size`, `strokeWidth`, `tone`, `showValue`, `label`, `ariaLabel`; `role="progressbar"` + clamped `aria-value*`, a conic-gradient ring in DOM and the same percentage label in TUI. |
| `ui-slider` | `SliderComponent` / `SliderModule` | Text-track slider with identical filled/thumb/empty glyphs in DOM and TUI. `value`, `min`, `max`, `step`, `width`, `label`, `unit`, `showValue`, `disabled`, `changeAction`; `role="slider"` + `aria-value*`, Arrow/PageUp/PageDown/Home/End keys and `setValue` for host pointer input. |
| `ui-loader` / `ui-activity-ring` | `LoaderComponent` / `LoaderModule` | Circular indeterminate loader (opencode `loader` / `activity-ring`). `label`, `ariaLabel`, `size`, `tone`, `frames`, `interval`, `reduceMotion`; DOM rotates a ring from `--ui-loader-angle`, terminal hosts paint the same spinner frame, and the shared `AnimationClock` drives both. |
| `ui-spinner` | `SpinnerComponent` / `SpinnerModule` | Loading indicator (Ant Design Spin / MUI CircularProgress) driven by the shared `AnimationClock`. `label`, `ariaLabel`, `frames`, `interval`, `size`, `tone`, `pause`; no component-owned timer, and DOM/TUI paint the same frame. |
| `ui-space` | `SpaceComponent` / `SpaceModule` | Inline/stack layout primitive (Ant Design Space / MUI Stack). `items` (strings or `{ label, icon?, iconGlyph? }`), `direction` (`horizontal`/`vertical`), `separator`, `size`, `wrap`, `itemsGap`, `ariaLabel`, optional `action`. Horizontal items join with the separator in both renderers; vertical items stack line by line; projected children remain supported. |
| `ui-descriptions` | `DescriptionsComponent` / `DescriptionsModule` | Read-only key/value detail list (Ant Design Descriptions). `items` (`{ label, value, hint?, span?, tone? }`), `groups` (`{ title?, extra?, items }[]` with separators), `title`/`extra`, `columns` (1–6, browser grid; terminal keeps one row per item), `layout` (`horizontal`/`vertical`), `separatorChar`/`separatorWidth`, `bordered`, `dense`, `size`, `emptyLabel`, `ariaLabel`. Both renderers paint headers, `label: value` and separators in the same order. |
| `ui-segmented` | `SegmentedComponent` / `SegmentedModule` | Single-choice segmented control (Ant Design Segmented / MUI ToggleButtonGroup). `options` (`{ label, value, icon?, iconGlyph?, disabled? }`), `value`, `size`, `disabled`, `ariaLabel`, `changeAction`; roving `tabindex`, Arrow/Home/End navigation, `role="radiogroup"`/`role="radio"`, shared selected skin and terminal separators hidden by the browser skin. |
| `ui-breadcrumb` | `BreadcrumbComponent` / `BreadcrumbModule` | Flat breadcrumb trail. `items` (`BreadcrumbItem[]`), `separator`, `ellipsis`, `maxItems` collapse, `action`. Ancestor crumbs are keyboard reachable (`tabindex=0`, Enter/Space) and the current crumb exposes `aria-current="page"`. |
| `ui-toolbar` | `ToolbarComponent` / `ToolbarModule` | Action strip with icon/label/separator items. `items` (`ToolbarItem[]`), `orientation`, `compact`, `ariaLabel`, `action`, `maxVisible` + `overflowLabel`/`overflowGlyph` (collapse extra commands into an overflow menu), `draggable`/`reorderAction`, `moveItem(key, delta)` + Alt+Left/Right keyboard reorder, `autoOverflow`. Roving `tabindex` keeps one command reachable; Arrow/Home/End move focus and skip disabled items, Enter/Space activate, and the overflow trigger/menu share the same keyboard model in DOM and TUI. |
| `ui-steps` | `StepsComponent` / `StepsModule` | Ordered steps/wizard header. `items` (`StepItem[]`), `current` (index or id), `orientation`, `connector`, `action`; explicit item status wins, the current step exposes `aria-current="step"`, and a supplied `action` turns steps into focusable buttons with Enter/Space (DOM and TUI). |
| `ui-timeline` | `TimelineComponent` / `TimelineModule` | Vertical activity list. `items` (`TimelineItem[]`) with `title`/`label`, `detail`, `time`, `tone`, `status` (`pending`/`running`/`done`/`error`). Running rows expose `aria-current` and `aria-live="polite"`; the root is a labelled list. |
| `ui-skeleton` | `SkeletonComponent` / `SkeletonModule` | Static loading placeholder. `lines`, `width`, `lineWidths`, `label`; uses `░` bars so TUI hosts render too. |
| `ui-search` | `SearchComponent` / `SearchModule` | Search/text field with leading icon, clear affordance and Enter submit. `value`, `label`, `placeholder`, `hint`, `error`, `inputId`/`name`, `clearable`, `disabled`, `readonly`, `changeAction`, `submitAction`, `clearAction`. Hint/error are wired through `aria-describedby`; the error is a `role="alert"`; Enter is ignored during IME composition; the clear affordance is a plain inline button in TUI. |
| `ui-avatar` | `AvatarComponent` / `AvatarModule` | Person/entity avatar. `label` (initials), `icon`, `src`, `ariaLabel`, `size`, `tone`, `shape` (`circle`/`square`), `status` (`online`/`offline`/`away`/`busy`), `statusLabel` (joined into the accessible name). |
| `ui-pagination` | `PaginationComponent` / `PaginationModule` | Page selector. `total` (items), `pageSize`, `page`, `maxButtons`, `pageLabel` (`{page}` placeholder), `changeAction`; middle range collapses to an ellipsis and the active page carries `aria-current="page"`. Optional `showSizeChanger` + `pageSizeOptions`/`pageSizeChangeAction` (cycles sizes in DOM/TUI) and `showQuickJumper` (Enter jumps); navigation/previous/next/size/jump/page labels resolve through `UI_I18N`. |
| `ui-data-table` | `DataTableComponent` / `DataTableModule` | Semantic columns/rows table. `columns` (`DataTableColumn[]`, optional `sortable`/`sortKey`), `rows`, `rowKey` (key or function), `selectedKey`, `selectable` + `selectedKeys`/`selectionAction` (tri-state `role="checkbox"` header and rows), `pagination` + `page`/`pageSize`/`pageChangeAction` (shared `ui-pagination` footer, sorting applies to the full set before slicing), `expandable` + `expandedKeys`/`expandAction`/`detailLines` (roving `▸`/`▾` expander and detail rows), `keyboardNavigation` (grid cell roving with Arrow/Home/End/PageUp/PageDown, Enter/Space), `editable` + `editAction(row, columnKey, value)` + `editValidateAction` (double-click/Enter, Enter commit, Escape cancel; validation errors keep the editor open), column `fixed`/`resizable` + `resizableColumns` (sticky left/right edges with stacked offsets, pointer column resizing), `columnOrder` / `hiddenColumns` / `columnWidths` (plus `maxColumns` + `column.priority`/`fixed` responsive limits) and `columnChangeAction(state)` for persisting `{ order, hidden, widths }`, plus `resetColumnLayout()` to restore the declarative layout and emit the reset, `striped`/`bordered`/`dense`, `stickyHeader`, `loading` + `loadingLabel`, `caption`, `emptyLabel`, `ariaLabel`, `sortKey`/`sortDirection`, `sortAction`, `rowAction`, plus `multiSort` + `sorts`/`sortsAction` (column priority order; repeated header activation cycles asc → desc → removed, mixed `aria-sort` states and visible `▲1`/`▼2` priority glyphs in DOM and TUI). Sortable headers expose `aria-sort` and toggle on click/Enter/Space. `state` accepts a controlled page/pageSize/sorts/filters/selectedKeys/column snapshot. Async `source(request, signal)` adds loading/error/retry/paging and forwards `sorts`, `selection` and `columns`; `filters`/`setFilter`/`clearFilters` and `column.render` are host-driven; `exportRows('csv'|'json', all?)` serializes the visible columns through their renderers; `virtual` + `scrollTop`/`viewportHeight` renders a row window with spacers and reports `windowAction(start,end,total)`; `groupBy(row)` inserts group header rows before each run; `treeRows` + `treeChildren` flatten hierarchical rows with depth indentation.  `ui-data-table-columns` provides visibility/order controls and emits the same `DataTableColumnState`. |
| `ui-tree` | `TreeComponent` / `TreeModule` | Flattened hierarchical tree. `items` (`TreeNode[]`), `expandedIds`, `selectedId`, `indent`, `selectionFollowsFocus` (default on), `wrapFocus` (opt-in edge wrapping for pickers), `checkable`/`multiple`/`checkedIds`/`checkAction` (checkbox + multi-select with cascade/half-checked parents), `cascade` (default on), `loadChildren`/`loadErrorAction` (lazy branches), `filter` (keeps ancestors of matches), `maxVisible` (windowed rendering around the active row), `draggable` + `reorderAction(ids, id, targetId)` (pointer drag and Alt+Arrow keyboard reorder), `selectAction`, `toggleAction`. `role="tree"`/`treeitem` with `aria-level`/`expanded`/`selected`, one active row (`is-active`/tab stop), and shared Arrow/Home/End/Enter navigation plus type-ahead on printable keys that also works on a focused TUI row; with `selectionFollowsFocus=false`, arrows rove without committing and Enter/click activate. |
| `ui-transfer` | `TransferComponent` / `TransferModule` | Two-pane transfer list (Ant Design Transfer). `items` (`{ key, label, description?, disabled? }`), `targetKeys`, `sourceTitle`/`targetTitle`, `emptyLabel`, move labels, `disabled`, `changeAction(next, direction, moved)`. Selection supports click and Enter/Space; browsers show side-by-side panes, terminal hosts stack source/actions/target with the same state. |
| `ui-autocomplete` | `AutoCompleteComponent` / `AutoCompleteModule` | Combobox with host-filtered suggestions (Ant Design AutoComplete). `value`, `options` (`{ label, value, description?, disabled? }`), `placeholder`, `emptyLabel`, `loading`, `ariaLabel`, `policy` (`portal`/`placement`/`outside`/`escape`), `changeAction(value)` (query), `selectAction(value)`, `removeAction(value)`, `valuesAction(values)`, `selectionChangeAction(SelectionChange)`, `multiple`/`values`, `readonly` (blocks typing/chip removal with `aria-readonly`), `maxTagCount`/`responsiveTagCount`/`maxTagPlaceholder`/`tagRender`; `ariaInvalid` adds the error border. Arrow keys and Home/End rove enabled options (skipping disabled), Enter selects, Escape closes, multi chips render inside the control box, Backspace removes the last chip, focused chips support Delete/Backspace, and `+N` expands to `−`. `aria-controls`/`aria-activedescendant` track the panel, and the input/panel work in DOM and TUI. |
| `ui-cascader` | `CascaderComponent` / `CascaderModule` | Hierarchical path picker (Ant Design Cascader). `options` (`{ label, value, children?, disabled? }`), `value` (`string[]`), `multiple`, `values` (`string[][]`), `maxTagCount`/`responsiveTagCount`/`maxTagPlaceholder`/`tagRender`, `placeholder`, `ariaLabel`, `disabled`, `policy` (`outside`/`escape`), `changeAction(path, nodes)`, `valuesChangeAction(paths)`, `selectionChangeAction(SelectionChange)`. Branch clicks append a column; leaf clicks commit the path (multiple mode toggles paths and keeps the panel open); multi chips collapse behind `+N`, Backspace removes the last chip and focused chips support Delete/Backspace; ArrowUp/Down + Home/End rove enabled options, ArrowRight enters/expands branches, ArrowLeft collapses a level (or closes at the root), Enter commits, and outside pointer-down/Escape close through the shared selection-panel policy, returning focus to the trigger. Browsers show columns side by side, terminal hosts stack the same columns. |
| `ui-tree-select` | `TreeSelectComponent` / `TreeSelectModule` | Tree-backed selection (Ant Design TreeSelect). `items` (`TreeNode[]`), `selectedId`, `expandedIds`, `placeholder`, `ariaLabel`, `disabled`, `changeAction(node)`, `checkable`/`multiple`/`checkedIds`/`checkAction`, `loadChildren`, `policy` (`outside`/`escape`), `maxTagCount`/`responsiveTagCount`/`maxTagPlaceholder`/`tagRender`, `selectionChangeAction(SelectionChange)`. Trigger opens the shared tree panel (inline in TUI, anchored panel in browsers); multi chips collapse behind `+N`, Backspace removes the last chip, focused chips support Delete/Backspace, Enter/Space/ArrowDown opens, Arrow/Home/End rove inside the tree (wrapping at the ends), Enter or click commits, and Escape closes and returns focus to the trigger. |
| `ui-input` | `InputComponent` / `InputModule` | Unified single-line input (`ui-input`) with `type` for text/password/email/url/tel/search/number/date/time/month/week/color, prefix/suffix/addons, clear/reveal/count, min/max/step, inline-edit mode; `TextareaComponent` (`ui-textarea`, `TextareaModule`) is the separate multiline field (also hosts the console composer mode), and `SearchComponent` (`ui-search`, `SearchModule`) remains separate. |
| `ui-input` | `InputComponent` / `TextFieldModule` | Text/textarea field with label/hint/error, clear, Enter submit and blur. `value`, `type`, `multiline`, `rows`, `required`, `disabled`, `readonly`, `pending`/`pendingLabel`/`valid` (status + `aria-busy`), `inputId`/`name`, `prefix`/`suffix`/`addonBefore`/`addonAfter`, `maxLength`, `showCount` (character counter, code-point aware), `inputMode`/`autocomplete`/`enterKeyHint`, `revealable` + password labels/glyphs, `changeAction`, `submitAction`, `blurAction`. Ctrl/Cmd+Backspace clears when clearable; Enter/Escape shortcuts are ignored during IME composition; clear/reveal are plain inline buttons in TUI. Label/hint/error keep `for`/`aria-describedby`/`role="alert"`. |
| `ui-checkbox` | `CheckboxComponent` / `CheckboxModule` | Semantic checkbox with visible `✓` state in DOM/TUI. `label`, `checked`, `disabled`, `changeAction`. Space/Enter toggle and the control is focusable in both renderers. |
| `ui-switch` | `SwitchComponent` / `SwitchModule` | On/off switch. `label`, `checked`, `onLabel`/`offLabel`, `disabled`, `changeAction`. Space/Enter toggle and the control is focusable in both renderers. |
| `ui-radio-group` | `RadioGroupComponent` / `RadioGroupModule` | Radio list with descriptions and keyboard navigation. `options` (`RadioOption[]`), `value`, `disabled`, `changeAction`. Roving tabindex keeps one radio tabbable; Arrow/Space/Enter and click share the same selection path in DOM and TUI. |
| `ui-rate` | `RateComponent` / `RateModule` | Star rating (Ant Design Rate / MUI Rating). `value`, `count` (1–10), `character`/`emptyCharacter`, `size`, `allowClear`, `readonly`, `disabled`, `ariaLabel`, `changeAction`. `role="slider"` + `aria-value*`; arrows/Home/End/Enter/Space and star clicks share one update path, and both renderers paint the same glyphs. |
| `ui-alert` | `AlertNoticeComponent` / `AlertNoticeModule` | Inline alert/callout (not a modal). `title`, `lines`, `tone`, `icon`, `actionLabel`/`action`, `dismissible`/`closeAction`; error tones use `role="alert"`. |
| `ui-select-trigger` | `SelectTriggerComponent` / `SelectTriggerModule` | Combobox trigger for a host-owned dropdown. Single: `value`/`label`, `placeholder`, `icon`, `open`, `disabled`, `clearable`, `action`, `clearAction`. Multi: `multiple`, `values`, `options` (`{value,label?}`), `maxTagCount`/`responsiveTagCount`, `maxTagPlaceholder`, `tagRender`, `removeAction`, `valuesAction`, `changeAction(SelectionChange)`, `readonly`/`required`/`invalid`/`describedby`; chips render inside the trigger, `+N` expands to `−`, Backspace removes the last chip, chip Delete/Backspace removes the focused chip, and Left/Right move between chip remove buttons. `installSelectTriggerStyles` installs the chip skin. |
| `ui-text-shimmer` | `TextShimmerComponent` / `TextShimmerModule` | Animated working label (opencode `text-shimmer`). `text`, `active`, `duration`, `reduceMotion`, `ariaLabel`; paints the text once in DOM/TUI, overlays a background-clip highlight driven by the shared `AnimationClock`, and renders plain text for inactive or reduced-motion states. |
| `ui-tab-state-indicator` | `TabStateIndicatorComponent` / `TabStateIndicatorModule` | Semantic tab state mark (opencode `tab-state-indicator`). `state` (`idle`/`running`/`blocked`/`error`/`done`), `ariaLabel`, `frames`, `interval`, `reduceMotion`; running cycles from the shared `AnimationClock`, other states are static, and the same glyph paints in DOM/TUI. |
| `ui-kbd` | `KbdComponent` / `KbdModule` | Keyboard shortcut hint (opencode `keybind`). `keys` (`string[]`), `separator`, `size`, `tone`, `variant` (`neutral`/`ghost`/`outline`), `ariaLabel`; DOM renders `<kbd>` boxes, terminal renders the same key run. |
| `ui-splitter` | `SplitterComponent` / `SplitterModule` | Generic draggable/keyboard panel splitter. `direction`/`layout` (`horizontal`/`vertical`), `pane` (`start`/`end`; `edge` compatibility alias), `value`, `min`, `max`, `step`, `pageStep`, `disabled`, `collapsible`, `collapsed`, `collapsedSize`, `resetValue`, `ariaLabel`, `ariaControls`, `resizeAction`, `resizeStartAction`, `resizeEndAction`, `collapseAction`. Uses pointer capture, rAF-coalesced drag, physical-direction Arrow/Page/Home/End keys, double-click collapse/reset, clamped values and separator ARIA. |
| `ui-scroll-view` | `ScrollViewComponent` / `ScrollViewModule` | Scroll container with shared keyboard/reporting (simplified opencode `scroll-view`). `orientation` (`vertical`/`horizontal`/`both`), `maxHeight`, `scrollTop`, `scrollLeft`, `keyboard`, `fade`, `ariaLabel`, `scrollAction(top,left)`; browser hosts use native overflow, terminal hosts keep the projected content and can forward scroll/key intents. |
| `ui-scrollbar` | `ScrollbarComponent` / `ScrollbarModule` | Renderer-neutral scrollbar track. `offset`, `visible`, `total`, `length`, `orientation` (`vertical`/`horizontal`), `trackChar`/`thumbChar`; vertical emits one cell per line for TUI. |

### Projection example (`panel`)

```html
<panel :items="detailItems">
  <panel-header>{{summary}}</panel-header>
  <panel-summary>
    <label v-for="line in summaryLines">{{line}}</label>
  </panel-summary>
  <panel-body>
    <label v-for="line in bodyLines">{{line}}</label>
  </panel-body>
</panel>
```

The slotted tags are resolved through `@ContentChildren(...)` (the renderers keep
the projected nodes in `PROJECTION_NODES`), so dynamic `v-for` / `v-if` content
is reflected without a platform flag. Query refreshes after structural changes
land in a microtask.

## Base UI primitives

`ui-button`, `ui-badge`, `ui-card`, `ui-empty`, `ui-divider`, `ui-stat`,
`ui-progress`, `ui-progress-circle`, `ui-breadcrumb`, `ui-toolbar`, `ui-steps`, `ui-timeline`,
`ui-skeleton`, `ui-search`, `ui-avatar`, `ui-pagination`,
`ui-data-table`, `ui-tree`, `ui-input`, `ui-checkbox`, `ui-switch`,
`ui-radio-group`, `ui-alert`, `ui-select-trigger`, `ui-kbd` and
`ui-scrollbar` form the shared base layer. They use the same
contract:

- `tone` (`default` / `info` / `success` / `warning` / `danger` / `error` /
  `accent` / `muted`) and `size` (`xs` / `sm` / `md` / `lg`) are normalized by
  `normalizeTone` / `normalizeSize` into safe `is-*` classes and `data-tone`.
- Boolean attributes accept `true`, `""`, `"true"` and `"false"` via
  `normalizeBoolean`.
- The widgets are skin-agnostic: emit stable `ui-*` classes and semantic ARIA,
  then call `installUiStyles(document)` for the neutral default skin. Every
  color is a `--ui-*` variable, so hosts keep their own theme.
- `ui-progress` uses block characters (`█`/`░`) so terminal and DOM hosts share
  the same value rendering; DOM skins can style over the text or hide it.

```html
<ui-card title="Routes" subtitle="2 staged" meta="v1" divider>
  <ui-button slot="actions" label="Apply" tone="accent"></ui-button>
  <ui-breadcrumb :items="trail" :maxItems="4"></ui-breadcrumb>
  <ui-progress label="Load" :value="load" :max="100"></ui-progress>
</ui-card>
<ui-empty icon="search" title="Nothing found" hint="Try another query"
  actionLabel="Clear" @action="clear"></ui-empty>
```

### Popup viewport guard

`select-list` and `list` apply an inline `max-height: 60vh` + `overflow-y: auto`
scroll box to their option/row area, so a long menu never grows past the
viewport in a DOM host. Set `maxHeight=""` to let the host own the constraint,
or pass a different value (`40vh`, `18rem`, ...). Terminal hosts keep their
existing windowing/`visibleCount` behavior.

## Styling

Widgets emit stable class names (`console-panel`, `dialog-panel`, `list-panel`,
`select-shell`, `tab-bar`, `markdown-table`, ...) and semantic attributes
(`data-tone`, `data-status`, `data-selected`, `aria-*`). DOM hosts install the
shared skins with the exported helpers — `installDynamicFormStyles`,
`installGridLayoutStyles`, `installIconStyles`, `installMenuBarStyles`,
`installTabBarStyles`, `installWorkspaceLayoutStyles`, `installUiStyles` — while the console
renderer resolves the same class names through the compiled console stylesheet
(`components/console/styles/console.scss`, shipped as
`default-styles.generated.ts`). All installers go through the shared
`installStyleSheet(doc, id, css)` helper and are idempotent. Widgets without an
`install*Styles` helper (`panel`, `list`, `select`, `dialog`, `alert`,
`toast-stack`, `status-list`, `keymap-panel`, `markdown`) only emit structure
classes; the host skin owns their colors. Do not hard-code colors in widget
templates — use the theme variables documented under each widget's styles
module.

Density is a shared token contract: `standard` / `compact` map to
`--ui-density-*` plus spacing/type tokens. Terminal hosts read
`resolveDensityTokens()` directly; DOM hosts apply it with
`applyDensityToDocument()` or `ThemeService.applyTo(doc, { density: true })`,
which sets `data-density` and `data-ui-density`. `ThemeService.density`,
`setDensity()`, `toggleDensity()` and `subscribeDensity()` keep both renderers
on the same state. Button, DataTable rows, Field rows/inputs, Tabs, MenuBar and
ToastProvider now consume the density tokens.

Semantic buttons that must read as inline text (the dialog `✕`, inline
acknowledgements) add `data-plain="true"` and the `ui-plain-button` class. The
console renderer paints those labels inline instead of the standalone `[ label ]`
affordance, and the shared `installUiStyles` skin strips native browser button
chrome while keeping the element a real `<button>` for focus and assistive
technology.

## Exports

```ts
// core helpers
export { BaseComponentsModule, ThemeService, applyThemeToDocument }
export { getDisplayWidth, sliceByDisplayWidth, padByDisplayWidth, fitByDisplayWidth }
export * from './input'          // shared prompt/select/history helpers
export { markElementRefRaw }
export { installStyleSheet }
export { installUiStyles, UI_CSS, UI_STYLE_ID }
export { normalizeTone, normalizeSize, normalizeBoolean, iconSizeFor }

// widgets are imported from their own entry points
export * from '@tsdi/components/ui/panel'   // etc.
```

## Testing

```bash
cd packages/components/ui
npm run test          # ts-node -r tsconfig-paths/register unit.ts
npm run playground    # generate docs/playground.html
npm run test:visual   # Playwright Chromium screenshot gate (3 themes)
```

`test:visual` compares Select/Autocomplete screenshots against
`scripts/visual-baseline/` across 3 themes and standard/compact density; set `VISUAL_UPDATE=1` to refresh baselines, or
`VISUAL_REQUIRED=1` to fail instead of skipping when Chromium cannot start. Screenshot comparison allows a 0.1% channel-noise tolerance for antialiasing.

Widget specs live in `test/`; they mount real components through `Application`
and assert the rendered DOM/console output. Keep new widgets covered by a
spec that mounts them with a real renderer instead of only calling methods.

## Playground

`npm run playground` writes `docs/playground.html`, an interactive preview built
from the same rendered state matrix. It supports component/state/theme/density
selection, accent/radius tokens and copyable markup. Toggle **TUI** to see the
same fixture rendered by the real console renderer instead of a mock.

The current selection is kept in the URL, for example:

```text
playground.html?component=autocomplete&state=readonly&theme=dark&density=compact&view=tui
```

Supported parameters: `component`, `state`, `theme`, `density`, `view`
(`dom` or `tui`), `preset`, `accent`, `radius`, `controlHeight`, `controlPad`.
Use **Copy tokens** to copy the active `--ui-*` overrides as a `:root` block.
The header **Examples** link follows the current component/state (falling back to
the nearest example tab), and each Examples state links back to that exact
playground selection.

## Examples

`npm run examples` writes `docs/examples.html`: one section per interactive
component with real DOM and terminal (TUI) snapshots, keyboard notes,
ARIA/surface notes and links back to the catalog and playground. Each section
has state tabs (default/selected/readonly/error/loading/empty where applicable)
that switch the embedded snapshots in place. The selected tab is written to the
URL hash (for example `examples.html#example-select-state-readonly`) and restored
on reload. The header theme switch (light/dark/high-contrast) is stored in the
`theme` query parameter and survives state changes. All snapshots come from the
same fixtures as the state matrix, so they do not drift from the tests.

## Documentation

- [`docs/migration-2026-12.md`](docs/migration-2026-12.md): additive API and
  token changes, selection/form/feedback compatibility notes.
- [`docs/quality-gates.md`](docs/quality-gates.md): test, visual, PTY, bench and
  source-size gates with the commands used in this package.
- [`docs/component-professionalization-plan-2026-12-01.md`](docs/component-professionalization-plan-2026-12-01.md):
  the implementation log and remaining roadmap.

## Bench and catalog

`npm run bench` exercises the data-table filter/sort/format/tree-flatten hot
paths, menu ancestor-path lookup and the spring integration loop with CPU
timing. Compare before/after numbers rather than using them as absolute budgets.

`npm run bench:check` applies calibration-scaled budgets. The unified gate runs
it by default (`SKIP_UI_BENCH=1` opts out).

`test/token-color-gate.spec.ts` enforces the color ratchet: existing component
skins are recorded in `scripts/color-baseline.json` and may only decrease; new
skin files must use `--ui-*` tokens instead of literal hex/rgb/hsl values.
`var(--ui-border, #cbd5e1)` fallbacks are allowed; only bare colors count.
`src/theme-tokens.ts` and `src/design-tokens.ts` are exempt because they define
the palettes themselves.

`npm run catalog` writes a static HTML catalog (attributes, keyboard contract,
surface notes and examples) to `docs/catalog.html`; pass a path as the first
argument to write it elsewhere.

`npm run catalog:states` renders the real Button/Checkbox/Tabs/MenuBar/DataTable/
Accordion/Toast components in six states under light, dark and high-contrast
themes, then writes the pre-rendered matrix to `docs/catalog-states.html` (with theme/state/density
filters and inline vanilla JS) and per-state structural hashes to `scripts/catalog-states-baseline.json`. The page
is static (no runtime bundle) and doubles as the visual acceptance baseline;
`test/catalog-states.spec.ts` fails when a state signature drifts.

## Design plans

- `docs/component-optimization.md` — Node-RED parity for dynamic-form/config.
- `docs/component-parity-plan-2026-11-26.md` — original gap audit and P0/P1/P2 plan.
- `docs/component-parity-plan-2026-11-27.md` — post-implementation audit:
  completed baseline, remaining professional gaps and Wave 2 roadmap.
- `docs/component-optimization-plan-2026-11-30.md` — MUI/AntD-aligned Wave 3
  plan: theme/density, overlay/selection policies, DataTable controlled model,
  Field composition, DOM/TUI parity contract and quality gates.
- `docs/component-library-optimization-plan-2026-12-01.md` — Selection/Form
  deep dive: shared value model/controller, multi-select chips and overflow,
  TUI/DOM selected-state parity, async contract and phased P0–P4 roadmap.
- `docs/component-professionalization-plan-2026-12-01.md` — design-system
  professionalization: style manifest, control anatomy, full state matrix,
  icon/motion/density tokens, responsive/RTL and interactive playground plan.
- `docs/catalog-examples-2026-11.md` — copy-ready examples for the new
  selection/table/form/overlay/progress capabilities.
- `docs/catalog-states.html` — generated six-state × three-theme visual matrix
  for the shared widgets.
- `docs/opencode-alignment-plan-2026-11.md` — quality alignment with latest
  opencode (catalog, a11y, overlays, motion, theme, bench).
- `docs/opencode-ui-deep-dive-2026-11-27.md` — UI deep-dive against opencode
  `449c128a5b`: interaction machines, search-list, field, theme, motion and
  phased migration plan.
