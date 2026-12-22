# @tsdi/components/ui catalog

## accordion

- selector: `ui-accordion`
- Generic collapsible section with optional icon rows.

| attribute | type | default |
| --- | --- | --- |
| activeId |  | '' |
| ariaLabel |  | '' |
| className |  | '' |
| controlled | boolean |  |
| count | number \| string | '' |
| disabled | boolean |  |
| draggable | boolean |  |
| dragStartAction |  | new EventEmitter<[any, any]>() |
| expanded | boolean |  |
| expandedChange |  | new EventEmitter<boolean>() |
| expandedIds | string[] | [] |
| headingLevel | number \| string | 3 |
| items | AccordionItem[] | [] |
| multiple | boolean |  |
| selectAction |  | new EventEmitter<any>() |
| size | 'sm' \| 'md' |  |
| title |  | '' |
| toggleAction |  | new EventEmitter<boolean>() |
| variant | 'default' \| 'plain' \| 'card' |  |

## alert

- selector: `ui-alert-dialog`
- Renderer-neutral alert dialog. Uses the shared dialog chrome classes but

| attribute | type | default |
| --- | --- | --- |
| acceptAction |  | new EventEmitter<void>() |
| actionLabel |  | 'OK' |
| ariaDescribedby |  | '' |
| ariaLabel |  | '' |
| ariaLabelledby |  | '' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | '✕' |
| closeOnEscape | boolean |  |
| closeTitle |  | 'Close' |
| hint |  | '' |
| horizontalChrome |  | 6 |
| lines | string[] | [] |
| maxHeight |  | '60vh' |
| maxWidth |  | 88 |
| minWidth |  | 24 |
| modal | boolean |  |
| title |  | '' |
| tone | 'info' \| 'success' \| 'warning' \| 'error' | 'info' |

## alert-notice

- selector: `ui-alert`
- Inline alert/callout (not a modal). The host decides when it is visible;

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| actionLabel |  | '' |
| className |  | '' |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | 'Dismiss' |
| dismissible | boolean |  |
| icon |  | '' |
| iconGlyph |  | '' |
| lines | string[] | [] |
| title |  | '' |
| tone | UiTone |  |

## animated-number

- selector: `ui-animated-number`
- Number that eases to a new value (opencode `animated-number`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| decimals |  | 0 |
| duration |  | 400 |
| prefix |  | '' |
| reduceMotion | boolean |  |
| suffix |  | '' |
| value | number |  |

## autocomplete

- selector: `ui-autocomplete`
- Combobox with host/async filtered suggestions, grouped options, multi-select chips and full keyboard/ARIA wiring.

| attribute | type | default |
| --- | --- | --- |
| ariaDescribedby |  | '' |
| ariaInvalid |  | '' |
| ariaLabel |  | 'Search' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| disabled | boolean |  |
| emptyLabel |  | 'No suggestions' |
| loading | boolean |  |
| loadingLabel |  | 'Loading…' |
| loadOptions | AutoCompleteOptionLoader |  |
| maxTagCount | number \| 'responsive' \| undefined |  |
| maxTagPlaceholder | (omitted: SelectionChip[]) => string |  |
| multiple | boolean |  |
| open | boolean |  |
| options | AutoCompleteOption[] | [] |
| placeholder |  | '' |
| policy | SelectionPanelPolicy \| undefined |  |
| readonly | boolean |  |
| removeAction |  | new EventEmitter<string>() |
| removeLabel |  | 'Remove' |
| responsiveTagCount |  | 3 |
| selectAction |  | new EventEmitter<string>() |
| selected | number |  |
| selectionChangeAction |  | new EventEmitter<SelectionChange>() |
| showLessLabel |  | UI_GLYPHS.minus |
| showLessTitle |  | 'Show fewer' |
| showMoreTitle |  | 'Show all selected' |
| tagRender | (chip: SelectionChip) => string |  |
| value |  | '' |
| values | string[] | [] |
| valuesAction |  | new EventEmitter<string[]>() |

Keyboard:

- Type: filter locally or call loadOptions(query)
- ArrowUp/ArrowDown: move the active suggestion
- Enter: choose the active suggestion
- Escape: close the panel
- Backspace in multi mode: chips are removed through their buttons

## avatar

- selector: `ui-avatar`
- Compact person/entity avatar. Uses `src` when the renderer supports images;

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| icon |  | '' |
| iconGlyph |  | '' |
| label |  | '' |
| shape | AvatarShape | 'circle' |
| size | UiSize |  |
| src |  | '' |
| status | AvatarStatus \| '' | '' |
| statusLabel |  | '' |
| tone | UiTone |  |

## badge

- selector: `ui-badge`
- Compact semantic label/pill. Use it for statuses, counts and filter chips.

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| active | boolean |  |
| ariaLabel |  | '' |
| className |  | '' |
| disabled | boolean |  |
| dot | boolean |  |
| icon |  | '' |
| iconGlyph |  | '' |
| label |  | '' |
| size | UiSize |  |
| tone | UiTone |  |
| variant | BadgeVariant | 'subtle' |

## breadcrumb

- selector: `ui-breadcrumb`
- Flat breadcrumb trail. `maxItems > 0` collapses the middle into a single

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<[BreadcrumbItem, number]>() |
| ariaLabel |  | 'Breadcrumb' |
| className |  | '' |
| ellipsis |  | '…' |
| items | BreadcrumbItem[] | [] |
| maxItems | number |  |
| separator |  | '›' |

## button

- selector: `ui-button`
- Renderer-neutral action button.

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| allowEmpty | boolean |  |
| ariaLabel |  | 'Options' |
| block | boolean |  |
| changeAction |  | new EventEmitter<[string, boolean, string[]]>() |
| className |  | '' |
| dangerConfirm | boolean |  |
| dangerConfirmLabel |  | '' |
| disabled | boolean |  |
| errorAction |  | new EventEmitter<any>() |
| href |  | '' |
| icon |  | '' |
| iconClass |  | '' |
| iconGlyph |  | '' |
| iconOnly | boolean |  |
| iconPosition | 'left' \| 'right' |  |
| items | ToggleButtonOption[] | [] |
| label |  | '' |
| loading | boolean |  |
| loadingLabel |  | '' |
| multiple | boolean |  |
| pressed | boolean |  |
| shape | 'default' \| 'round' \| 'circle' |  |
| size | UiSize |  |
| spinner | boolean |  |
| spinnerFrames | string[] | ['◐', '◓', '◑', '◒'] |
| spinnerInterval |  | 100 |
| target |  | '' |
| tone | UiTone |  |
| type | 'button' \| 'submit' \| 'reset' | 'button' |
| value |  | '' |
| values | string[] | [] |
| variant | 'solid' \| 'outline' \| 'ghost' |  |

## card

- selector: `ui-card`
- Generic surface card with an optional heading and action slot.

| attribute | type | default |
| --- | --- | --- |
| className |  | '' |
| dense | boolean |  |
| divider | boolean |  |
| headingLevel | number \| string | 3 |
| meta |  | '' |
| subtitle |  | '' |
| title |  | '' |
| tone | UiTone |  |

## cascader

- selector: `ui-cascader`
- Hierarchical path picker (Ant Design Cascader).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Cascader' |
| changeAction |  | new EventEmitter<[string[], CascaderOption[]]>() |
| className |  | '' |
| disabled | boolean |  |
| invalid | boolean |  |
| maxTagCount | number \| 'responsive' \| undefined |  |
| maxTagPlaceholder | (omitted: SelectionChip[]) => string |  |
| multiple | boolean |  |
| options | CascaderOption[] | [] |
| placeholder |  | 'Select…' |
| policy | SelectionPanelPolicy |  |
| readonly | boolean |  |
| removeLabel |  | 'Remove' |
| responsiveTagCount |  | 3 |
| selectionChangeAction |  | new EventEmitter<SelectionChange>() |
| showLessLabel |  | UI_GLYPHS.minus |
| showLessTitle |  | 'Show fewer' |
| showMoreTitle |  | 'Show all selected' |
| tagRender | (chip: SelectionChip) => string |  |
| value | string[] |  |
| values | string[][] |  |
| valuesChangeAction |  | new EventEmitter<string[][]>() |

## checkbox

- selector: `ui-checkbox`
- Renderer-neutral checkbox. Uses a semantic `role="checkbox"` control instead

| attribute | type | default |
| --- | --- | --- |
| changeAction |  | new EventEmitter<boolean>() |
| checked | boolean |  |
| className |  | '' |
| disabled | boolean |  |
| label |  | '' |

## chip

- selector: `ui-chip`
- Removable/actionable compact entity (Ant Design Tag closable / MUI Chip).

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| ariaLabel |  | '' |
| avatar |  | '' |
| className |  | '' |
| closable | boolean |  |
| closeLabel |  | 'Remove' |
| disabled | boolean |  |
| icon |  | '' |
| iconGlyph |  | '' |
| label |  | '' |
| removeAction |  | new EventEmitter<void>() |
| selected | boolean |  |
| size | UiSize |  |
| tone | UiTone |  |
| variant | ChipVariant |  |

## collapsible

- selector: `ui-collapsible`
- Disclosure section (opencode `collapsible`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| disabled | boolean |  |
| hint |  | '' |
| open | boolean |  |
| title |  | '' |
| toggleAction |  | new EventEmitter<boolean>() |

## command-palette

- selector: `ui-command-palette`
- Overlay command palette composed from ui-search-list and the shared overlay stack.

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Command palette' |
| beforeCloseAction | (() => boolean \| Promise<boolean>) \| undefined | undefined |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | '✕' |
| closeOnSelect | boolean |  |
| closeTitle |  | 'Close' |
| emptyLabel |  | 'No matching commands' |
| hint |  | '' |
| items | SearchListItem[] | [] |
| loadingLabel |  | 'Searching…' |
| maxVisible |  | 12 |
| minChars |  | 0 |
| open | boolean |  |
| openChange |  | new EventEmitter<boolean>() |
| overlayEnabled | boolean |  |
| placeholder |  | 'Type a command…' |
| recentIds | string[] | [] |
| recentLabel |  | 'Recent' |
| retryLabel |  | 'Retry' |
| scrollLock | boolean |  |
| selectAction |  | new EventEmitter<SearchListItem>() |
| source | SearchListSource \| undefined | undefined |
| title |  | '' |

Keyboard:

- Type: filter commands locally or call source(query, signal)
- Arrow/Home/End: move the active command
- Enter: run the active command
- Escape/backdrop: close unless beforeCloseAction vetoes

## context-menu

- selector: `ui-context-menu`
- Pointer-positioned action menu (opencode `context-menu`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| closeAction |  | new EventEmitter<ContextMenuCloseReason>() |
| items | ContextMenuItem[] | [] |
| open | boolean |  |
| selectAction |  | new EventEmitter<ContextMenuItem>() |
| x | number |  |
| y | number |  |

## data-table

- selector: `ui-data-table`
- Accessible table with sorting, pagination, selection, expandable rows, sticky/resizable columns, async page source and opt-in virtual windowing.

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Table' |
| bordered | boolean |  |
| caption |  | '' |
| changeAction |  | new EventEmitter<DataTableColumnState>() |
| className |  | '' |
| clearFiltersLabel |  | 'Clear filters' |
| collapseLabel |  | 'Collapse row' |
| columnChangeAction |  | new EventEmitter<DataTableColumnState>() |
| columnOrder | string[] | [] |
| columns | DataTableColumn[] | [] |
| columnsLabel |  | 'Columns' |
| columnWidths | Record<string, number> | {} |
| dense | boolean |  |
| detailLines | (row: DataTableRow, index: number) => string[] |  |
| editable | boolean |  |
| editAction |  | new EventEmitter<[DataTableRow, string, string]>() |
| editValidateAction | (row: DataTableRow, columnKey: string, value: string) => string \| undefined \| Promise<string \| undefined> |  |
| emptyLabel |  | '' |
| error |  | '' |
| errorLabel |  | 'Failed to load table data' |
| expandable | boolean |  |
| expandAction |  | new EventEmitter<[string, boolean, DataTableRow]>() |
| expandedKeys | Array<string \| number> | [] |
| expandLabel |  | 'Expand row' |
| filterAction |  | new EventEmitter<Record<string, string>>() |
| filters | Record<string, string> | {} |
| groupBy | (row: DataTableRow) => string |  |
| hiddenColumns | string[] | [] |
| keyboardNavigation | boolean |  |
| label |  | 'Columns' |
| loading | boolean |  |
| loadingLabel |  | 'Loading…' |
| maxColumns | number \| string | 0 |
| moveDownLabel |  | 'Move down' |
| moveUpLabel |  | 'Move up' |
| multiSort | boolean |  |
| page | number \| string | 1 |
| pageChangeAction |  | new EventEmitter<number>() |
| pageSize | number \| string | 10 |
| pagination | boolean |  |
| paginationLabel |  | 'Table pagination' |
| resetLabel |  | 'Reset' |
| resizableColumns | boolean |  |
| retryLabel |  | 'Retry' |
| rowAction |  | new EventEmitter<[DataTableRow, number]>() |
| rowKey | string \| ((row: DataTableRow, index: number) => string \| number) | 'id' |
| rows | DataTableRow[] | [] |
| scrollTop |  | 0 |
| selectable | boolean |  |
| selectAllLabel |  | 'Select all rows' |
| selectedKey |  | '' |
| selectedKeys | Array<string \| number> | [] |
| selectionAction |  | new EventEmitter<[string[], DataTableRow[]]>() |
| selectRowLabel |  | 'Select row' |
| showColumnChooser | boolean |  |
| sortAction |  | new EventEmitter<[string, DataTableSortDirection]>() |
| sortDirection | DataTableSortDirection \| '' | '' |
| sortKey |  | '' |
| sorts | DataTableSort[] | [] |
| sortsAction |  | new EventEmitter<DataTableSort[]>() |
| source | DataTableSource |  |
| state | DataTableState |  |
| stickyHeader | boolean |  |
| striped | boolean |  |
| title |  | 'Columns' |
| treeChildren |  | 'children' |
| treeRows | boolean |  |
| viewportHeight |  | 0 |
| virtual |  | false |
| virtualOverscan |  | 2 |
| virtualRowHeight |  | 32 |
| windowAction |  | new EventEmitter<[number, number, number]>() |

Keyboard:

- Tab/Shift+Tab: move between interactive headers/cells
- Enter/Space: sort header, select row, expand row
- Home/End: first/last interactive column

## descriptions

- selector: `ui-descriptions`
- Read-only key/value detail list (Ant Design Descriptions / MUI DescriptionList).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Details' |
| bordered | boolean |  |
| className |  | '' |
| columns | number |  |
| dense | boolean |  |
| emptyLabel |  | '' |
| extra |  | '' |
| groups | DescriptionGroup[] | [] |
| items | DescriptionItem[] | [] |
| layout | 'horizontal' \| 'vertical' |  |
| separatorChar |  | '─' |
| separatorWidth | number \| string | 12 |
| size | UiSize |  |
| title |  | '' |

## dialog

- selector: `ui-dialog-panel`
- Renderer-neutral dialog shell with fixed title/hint and a single scrolling body.

| attribute | type | default |
| --- | --- | --- |
| ariaDescribedby |  | '' |
| ariaLabel |  | '' |
| ariaLabelledby |  | '' |
| backdrop | boolean |  |
| beforeCloseAction | () => boolean \| Promise<boolean> |  |
| className |  | '' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | UI_GLYPHS.close |
| closeOnBackdrop | boolean |  |
| closeOnEscape | boolean |  |
| closeTitle |  | 'Close' |
| fullWidth |  | false |
| hint |  | '' |
| horizontalChrome |  | 6 |
| initialFocus |  | '' |
| lineAction |  | new EventEmitter<[string, number]>() |
| lineOptionIndexes | Array<number \| undefined> | [] |
| lines | string[] | [] |
| maxHeight |  | '60vh' |
| maxWidth |  | 88 |
| minWidth |  | 24 |
| modal | boolean |  |
| overlayOpen | boolean |  |
| policy | OverlayPolicy |  |
| restoreFocus | boolean \| string | true |
| scrollLock | boolean |  |
| title |  | '' |
| trapFocus | boolean \| string | true |

Keyboard:

- Escape: close/dismiss (host may map to deny/reject)
- Tab/Shift+Tab: move within projected content (host focus trap)
- Enter: activate the highlighted/primary action
- Arrow/PageUp/PageDown: scroll only the dialog body

## diff-changes

- selector: `ui-diff-changes`
- Compact additions/deletions counter (opencode `diff-changes`).

| attribute | type | default |
| --- | --- | --- |
| appearance | 'compact' \| 'standard' |  |
| ariaLabel |  | '' |
| changes | DiffChangeCount \| DiffChangeCount[] | { additions: 0, deletions: 0 } |
| className |  | '' |
| markEmpty | boolean |  |

## divider

- selector: `ui-divider`
- Semantic separator with an optional inline label.

| attribute | type | default |
| --- | --- | --- |
| className |  | '' |
| fill | boolean |  |
| label |  | '' |
| orientation | DividerOrientation | 'horizontal' |

## drawer

- selector: `ui-drawer`
- Host-controlled side panel (Ant Design Drawer).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| backdrop | boolean |  |
| beforeCloseAction | () => boolean \| Promise<boolean> |  |
| className |  | '' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | 'Close' |
| closeOnBackdrop | boolean |  |
| initialFocus |  | '' |
| lines | string[] | [] |
| overlayOpen | boolean |  |
| placement | DrawerPlacement | 'right' |
| policy | OverlayPolicy |  |
| restoreFocus | boolean \| string | true |
| scrollLock | boolean |  |
| size | number \| string | 32 |
| title |  | '' |
| trapFocus | boolean \| string | true |
| visible | boolean |  |

## dynamic-form

- selector: `ui-dynamic-form`
- Schema-driven form with typed values, groups, visibility, validation and custom widgets.

| attribute | type | default |
| --- | --- | --- |
| actionAction |  | new EventEmitter<[DynamicFormField, string]>() |
| beforeLeaveAction | () => boolean \| Promise<boolean> |  |
| blurAction |  | new EventEmitter<DynamicFormField>() |
| changeAction |  | new EventEmitter<DynamicFormChange>() |
| classPrefix |  | 'df' |
| component | Type<any> \| undefined |  |
| describedBy |  | '' |
| emptyLabel |  | 'No fields' |
| errorId |  | '' |
| errorSummaryLabel |  | 'Please fix the following fields' |
| focusFieldAction |  | new EventEmitter<string>() |
| hintId |  | '' |
| itemIndex | number |  |
| label |  | '' |
| listItemActionAction |  | new EventEmitter<[DynamicFormField, DynamicFormField, number, string]>() |
| messages | Record<string, string> | {} |
| pendingLabel |  | 'Checking…' |
| required | boolean \| string | false |
| resetAction |  | new EventEmitter<Record<string, any>>() |
| resetFieldLabel |  | 'Reset to default' |
| resetLabel |  | '' |
| showActions |  | false |
| showErrorSummary |  | false |
| submitAction |  | new EventEmitter<DynamicFormResult>() |
| submitLabel |  | '' |
| typedSourceLabel |  | 'Value source' |
| validateOn | 'none' \| 'change' \| 'blur' \| 'submit' | 'none' |
| validationDelay |  | 250 |
| validityAction |  | new EventEmitter<[boolean, Record<string, any> \| null]>() |
| validLabel |  | 'Valid' |
| widgets | DynamicFormWidget[] | [] |

Keyboard:

- Tab/Shift+Tab: move between fields
- Enter: submit when the field does not consume it
- Escape: cancel/close host dialog
- Arrow keys: select options/segmented values

## empty-state

- selector: `ui-empty`
- Empty/search-result placeholder with an optional primary action.

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| actionLabel |  | '' |
| ariaLabel |  | '' |
| className |  | '' |
| hint |  | '' |
| icon |  | '' |
| iconGlyph |  | '' |
| title |  | '' |
| tone | UiTone |  |

## error-details

- selector: `ui-error-details`
- Collapsible error report (opencode `error-details`).

| attribute | type | default |
| --- | --- | --- |
| copyAction |  | new EventEmitter<string>() |
| copyLabel |  | '' |
| details | string[] | [] |
| message |  | '' |
| open | boolean |  |
| title |  | '' |

## field

- selector: `ui-field-group`
- Form-field wrapper with label, hint, error, required marker and aria linkage.

| attribute | type | default |
| --- | --- | --- |
| className |  | '' |
| controlId |  | '' |
| error | string |  |
| errorId |  | '' |
| hint | string |  |
| hintId |  | '' |
| invalid | boolean |  |
| label |  | '' |
| labelId |  | '' |
| labelTooltip |  | '' |
| pending | boolean |  |
| pendingLabel |  | '' |
| prefixId |  | '' |
| prefixText | string |  |
| required | boolean |  |
| suffixId |  | '' |
| suffixText | string |  |
| tooltipId |  | '' |
| valid |  | false |

Keyboard:

- Tab/Shift+Tab: enter/leave the projected control
- Host control keeps its native keyboard semantics

## file-icon

- selector: `ui-file-icon`
- File-type mark for trees and lists (opencode `file-icon`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| directory | boolean |  |
| name |  | '' |
| size | UiSize |  |

## grid

- selector: `ui-grid-layout`
- Generic CSS grid layout for common pages and editors.

| attribute | type | default |
| --- | --- | --- |
| alignItems | string |  |
| area | string |  |
| areas | string \| string[] |  |
| autoFit |  | false |
| columnGap | number \| string |  |
| columns | number \| string | 1 |
| end | number \| string |  |
| fill |  | false |
| flow | 'row' \| 'column' \| 'dense' \| string |  |
| gap | number \| string | 12 |
| justifyItems | string |  |
| minItemWidth | number \| string | 200 |
| rowEnd | number \| string |  |
| rowGap | number \| string |  |
| rows | number \| string |  |
| rowSpan | number \| string |  |
| rowStart | number \| string |  |
| span | number \| string |  |
| start | number \| string |  |

## hover-card

- selector: `ui-hover-card`
- Rich hover/focus preview (opencode `hover-card`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| closeDelay | number \| string | 80 |
| disabled | boolean |  |
| focusable | boolean |  |
| open | boolean |  |
| openChangeAction |  | new EventEmitter<boolean>() |
| openDelay | number \| string | 120 |
| placement | HoverCardPlacement |  |

## icon

- selector: `ui-icon`
- icon component

## image

- selector: `ui-image`
- Image with an accessible caption (Ant Design Image / MUI Image).

| attribute | type | default |
| --- | --- | --- |
| alt |  | '' |
| className |  | '' |
| fallback |  | '' |
| fit | 'cover' \| 'contain' \| 'fill' \| 'none' \| 'scale-down' | 'cover' |
| height | number \| string | '' |
| src |  | '' |
| width | number \| string | '' |

## input

- selector: `ui-input`
- Renderer-neutral text field with clear button and

| attribute | type | default |
| --- | --- | --- |
| addonAfter |  | '' |
| addonBefore |  | '' |
| ariaLabel |  | '' |
| autocomplete |  | '' |
| blurAction |  | new EventEmitter<void>() |
| cancelAction |  | new EventEmitter<void>() |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| clearable | boolean |  |
| clearAction |  | new EventEmitter<void>() |
| clearLabel |  | 'Clear' |
| disabled | boolean |  |
| editAction |  | new EventEmitter<void>() |
| editGlyph |  | '✎' |
| editing | boolean |  |
| editLabel |  | '' |
| enterKeyHint |  | '' |
| error |  | '' |
| hideGlyph |  | UI_GLYPHS.circle |
| hidePasswordLabel |  | 'Hide password' |
| hint |  | '' |
| inline | boolean |  |
| inputId |  | '' |
| inputMode |  | '' |
| label |  | '' |
| max | number \| string | '' |
| maxLength | number \| string | 0 |
| min | number \| string | '' |
| name |  | '' |
| pending | boolean |  |
| pendingLabel |  | 'Checking…' |
| placeholder |  | '' |
| prefix |  | '' |
| readonly | boolean |  |
| required | boolean |  |
| revealable | boolean |  |
| selectOnFocus | boolean |  |
| showCount | boolean |  |
| showGlyph |  | '◉' |
| showPasswordLabel |  | 'Show password' |
| step | number \| string | '' |
| submitAction |  | new EventEmitter<string>() |
| submitOnBlur | boolean |  |
| suffix |  | '' |
| type | InputType | 'text' |
| valid | boolean |  |
| value |  | '' |

## kbd

- selector: `ui-kbd`
- Keyboard shortcut hint (`Ctrl + K`). Renders `<kbd>` boxes in DOM and the

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| keys | string[] | [] |
| label |  | '' |
| separator |  | '+' |
| size | UiSize |  |
| tone | UiTone |  |
| variant | KbdVariant |  |

## keymap

- selector: `ui-keymap-panel`
- Renderer-neutral keymap overlay. Hosts own key binding semantics, grouping

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| grouped |  | false |
| groups | KeymapGroup[] | [] |
| hint |  | '' |
| items | KeymapItem[] | [] |
| maxHeight |  | '60vh' |
| title |  | '' |

## layout

- selector: `ui-workspace-layout`
- Generic workspace layout used by editors and consoles.

| attribute | type | default |
| --- | --- | --- |
| bottomCollapsed |  | false |
| bottomRatio |  | 0.26 |
| collapseAction |  | new EventEmitter<[WorkspacePane, boolean]>() |
| leftCollapsed |  | false |
| leftRatio |  | 0.2 |
| minBottom |  | 80 |
| minLeft |  | 160 |
| minRight |  | 180 |
| resizable |  | true |
| resizeAction |  | new EventEmitter<[WorkspacePane, number]>() |
| rightCollapsed |  | false |
| rightRatio |  | 0.24 |

## line-comment

- selector: `ui-line-comment`
- Read-only line comment card (opencode `line-comment` display variant).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| autoGrow | boolean |  |
| autoGrowMax |  | 240 |
| cancelAction |  | new EventEmitter<void>() |
| cancelLabel |  | '' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| comment |  | '' |
| disabled |  | false |
| label |  | '' |
| maxLength |  | 0 |
| mentionDebounce |  | 120 |
| mentionLabel |  | '' |
| mentionLimit |  | 8 |
| mentionMinChars |  | 1 |
| mentionSource | (query: string, signal: AbortSignal) => Promise<string[]> |  |
| mentionTimeout |  | 5_000 |
| openAction |  | new EventEmitter<void>() |
| placeholder |  | '' |
| rows |  | 3 |
| selection |  | '' |
| sendingLabel |  | '' |
| showCount | boolean |  |
| submitAction |  | new EventEmitter<string>() |
| submitLabel |  | '' |
| submitting | boolean |  |
| value |  | '' |

## list

- selector: `ui-list`
- Shared list surface with paged, windowed drawing. TUI and DOM renderers own

| attribute | type | default |
| --- | --- | --- |
| activeChangeAction |  | new EventEmitter<string>() |
| activeOptionId |  | '' |
| ariaLabel |  | 'List' |
| autoLoad |  | false |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | '✕' |
| closeTitle |  | 'Close' |
| context |  | '' |
| contextLines | string[] | [] |
| cursor | string |  |
| detailLines | string[] | [] |
| empty | string |  |
| emptyLabel |  | '' |
| error |  | '' |
| hasMore |  | true |
| hasPrevious |  | false |
| header |  | '' |
| hint |  | '' |
| items | ListItem[] | [] |
| listLabel |  | '' |
| loading |  | false |
| loadingLabel |  | 'Loading…' |
| loadPage | ListLoader |  |
| loadPreviousPage | ListPreviousLoader |  |
| maxHeight |  | '60vh' |
| meta |  | '' |
| moreLabel |  | 'Load more' |
| olderLabel |  | 'Load older' |
| panelClass |  | '' |
| previousCursor | string |  |
| scrollbarLength |  | 16 |
| secondaryHint |  | '' |
| selectAction |  | new EventEmitter<ListItem>() |
| selectValueAction |  | new EventEmitter<string>() |
| showClose |  | false |
| showScrollbar | boolean |  |
| title |  | '' |
| visibleItems |  | 0 |
| windowOffset |  | 0 |

## loader

- selector: `ui-loader`
- Circular indeterminate loader (opencode `loader` / `activity-ring`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| frames |  | '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏' |
| interval | number \| string | 100 |
| label |  | '' |
| reduceMotion | boolean |  |
| size | UiSize |  |
| tone | UiTone |  |

## markdown

- selector: `ui-markdown-table`
- Semantic table shell shared by DOM hosts. The terminal renderer can consume

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| header | MarkdownTableCell[] | [] |
| lines | MarkdownToken[][] | [] |
| rows | MarkdownTableCell[][] | [] |

## menu-bar

- selector: `ui-menu-bar`
- Renderer-neutral menu dropdown.

| attribute | type | default |
| --- | --- | --- |
| align | 'left' \| 'right' | 'right' |
| ariaLabel |  | '' |
| beforeCloseAction | () => boolean \| Promise<boolean> |  |
| caret |  | UI_GLYPHS.chevronDown |
| disabled |  | false |
| groups | MenuBarGroup[] | [] |
| icon |  | 'menu' |
| label |  | 'Menu' |
| open | boolean |  |
| openChange |  | new EventEmitter<boolean>() |
| overlayEnabled | boolean |  |
| selectAction |  | new EventEmitter<string>() |
| triggerTitle |  | '' |

## message-row

- selector: `ui-message-row`
- Renderer-neutral message row: status marker, role, prefix, token content,

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| hoverable |  | false |
| meta |  | '' |
| prefix |  | '' |
| role |  | '' |
| status |  | '' |
| toggleAction |  | new EventEmitter<void>() |
| toggleContent |  | '' |
| tokens | MessageToken[] | [] |

## pagination

- selector: `ui-pagination`
- Page selector bar. `total` is the number of items (not pages); the component

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Pagination' |
| changeAction |  | new EventEmitter<number>() |
| className |  | '' |
| ellipsis |  | '…' |
| jumpLabel |  | 'Go to page' |
| maxButtons |  | 7 |
| nextLabel |  | 'Next page' |
| nextText |  | '›' |
| page |  | 1 |
| pageLabel |  | 'Go to page {page}' |
| pageSize |  | 10 |
| pageSizeChangeAction |  | new EventEmitter<number>() |
| pageSizeLabel |  | 'Items per page' |
| pageSizeOptions | Array<number \| string> | [10, 20, 50, 100] |
| previousLabel |  | 'Previous page' |
| previousText |  | '‹' |
| showQuickJumper | boolean |  |
| showSizeChanger | boolean |  |
| total |  | 0 |

## panel

- selector: `ui-panel`
- Optional per-part inline skin, supplied by DOM/TUI hosts.

| attribute | type | default |
| --- | --- | --- |
| collapseText | string |  |
| expanded | boolean |  |
| expandedChange |  | new EventEmitter<boolean>() |
| expandText | string |  |
| hint |  | '' |
| items | PanelItem[] | [] |
| locale | 'zh-CN' \| 'en' |  |
| meta |  | '' |
| selection |  | '' |
| styles | PanelStyles |  |
| summary |  | '' |

## popover

- selector: `ui-popover`
- Renderer-neutral popover (Ant Design Popover / MUI Popover).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| beforeCloseAction | () => boolean \| Promise<boolean> |  |
| className |  | '' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | 'Close' |
| flip | boolean |  |
| initialFocus |  | '' |
| lines | string[] | [] |
| overlayOpen | boolean |  |
| placement | PopoverPlacement |  |
| policy | OverlayPolicy |  |
| restoreFocus | boolean \| string | true |
| scrollLock | boolean |  |
| title |  | '' |
| trapFocus | boolean \| string | true |
| visible | boolean |  |

## progress

- selector: `ui-progress`
- Renderer-neutral progress indicator.

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| indeterminate | boolean |  |
| indeterminateLabel |  | 'Loading' |
| interval | number |  |
| label |  | '' |
| max |  | 100 |
| reduceMotion | boolean |  |
| showValue | boolean |  |
| tone | UiTone |  |
| value |  | 0 |
| width |  | 20 |

## progress-circle

- selector: `ui-progress-circle`
- Renderer-neutral circular progress indicator (opencode `progress-circle`).

| attribute | type | default |
| --- | --- | --- |
| appearance | 'compact' \| 'indicator' |  |
| ariaLabel |  | '' |
| className |  | '' |
| label |  | '' |
| max |  | 100 |
| showValue | boolean |  |
| size |  | 0 |
| strokeWidth |  | 0 |
| tone | UiTone |  |
| value |  | 0 |

## qr-code

- selector: `ui-qr-code`
- QR matrix renderer (Ant Design QRCode display half).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'QR code' |
| className |  | '' |
| matrix | Array<Array<boolean \| number \| string>> \| string[] | [] |
| off |  | '  ' |
| on |  | '██' |
| quietZone | number \| string | 0 |

## radio-group

- selector: `ui-radio-group`
- Renderer-neutral radio group. Uses semantic `role="radio"` rows so the

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Options' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| disabled | boolean |  |
| options | RadioOption[] | [] |
| value |  | '' |

## rate

- selector: `ui-rate`
- Star rating (Ant Design Rate / MUI Rating).

| attribute | type | default |
| --- | --- | --- |
| allowClear | boolean |  |
| ariaLabel |  | 'Rating' |
| changeAction |  | new EventEmitter<number>() |
| character |  | '★' |
| className |  | '' |
| count | number \| string | 5 |
| disabled | boolean |  |
| emptyCharacter |  | '☆' |
| readonly | boolean |  |
| size | UiSize |  |
| value | number \| string | 0 |

## result

- selector: `ui-result`
- Full-page operation result (Ant Design Result).

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| actionLabel |  | '' |
| ariaLabel |  | '' |
| className |  | '' |
| lines | string[] | [] |
| status | ResultStatus | 'info' |
| subTitle |  | '' |
| title |  | '' |

## scroll-view

- selector: `ui-scroll-view`
- Scroll container with shared keyboard and scroll reporting

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| fade |  | true |
| keyboard | boolean |  |
| maxHeight |  | 0 |
| orientation | ScrollViewOrientation |  |
| scrollAction |  | new EventEmitter<[number, number]>() |
| scrollLeft | number |  |
| scrollTop | number |  |
| viewportRole |  | 'region' |

## scrollbar

- selector: `ui-scrollbar`
- Renderer-neutral scrollbar track. Vertical mode emits one cell per line for

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Scrollbar' |
| className |  | '' |
| length |  | 10 |
| offset |  | 0 |
| orientation | ScrollbarOrientation | 'vertical' |
| thumbChar |  | '█' |
| total |  | 0 |
| trackChar |  | '░' |
| visible |  | 0 |

## search

- selector: `ui-search`
- Renderer-neutral search/text field with optional leading icon, clear action

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| clearable | boolean |  |
| clearAction |  | new EventEmitter<void>() |
| clearLabel |  | 'Clear' |
| disabled | boolean |  |
| error |  | '' |
| hint |  | '' |
| icon |  | 'search' |
| iconGlyph |  | '' |
| inputId |  | '' |
| label |  | '' |
| name |  | '' |
| placeholder |  | '' |
| readonly | boolean |  |
| submitAction |  | new EventEmitter<string>() |
| value |  | '' |

## search-list

- selector: `ui-search-list`
- Searchable list/command palette with local filtering, grouped rows, recent items and an abortable async source.

| attribute | type | default |
| --- | --- | --- |
| activeChangeAction |  | new EventEmitter<SearchListItem \| null>() |
| ariaLabel |  | '' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| closeAction |  | new EventEmitter<void>() |
| debounce |  | 0 |
| disabled | boolean |  |
| dragStartAction |  | new EventEmitter<[any, SearchListItem]>() |
| emptyLabel |  | '' |
| fade | boolean |  |
| footer |  | '' |
| items | SearchListItem[] | [] |
| keyDownAction | (event: any, item: SearchListItem \| null) => boolean \| void |  |
| loadingLabel |  | '' |
| maxVisible |  | 12 |
| minChars |  | 0 |
| open | boolean |  |
| placeholder |  | '' |
| policy | SelectionPanelPolicy \| undefined |  |
| popover |  | false |
| probe |  | false |
| query |  | '' |
| recentIds | string[] | [] |
| recentLabel |  | '' |
| requestTimeout |  | 15_000 |
| retryLabel |  | '' |
| rowLayout | 'stacked' \| 'inline' | 'stacked' |
| scrollAction |  | new EventEmitter<number>() |
| scrollTop | number |  |
| selectAction |  | new EventEmitter<SearchListItem>() |
| selectedId |  | '' |
| showInput | boolean |  |
| source | SearchListSource |  |
| topFade | boolean |  |

Keyboard:

- ArrowDown/ArrowUp: move the active option
- Home/End: first/last option
- Enter: choose the active option
- Escape: request close
- Typing: filters locally or calls source(query, signal)

## segmented

- selector: `ui-segmented`
- Renderer-neutral segmented control (Ant Design Segmented / MUI ToggleButtonGroup).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Segmented control' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| disabled | boolean |  |
| options | SegmentedOption[] | [] |
| size | UiSize |  |
| value |  | '' |

## select

- selector: `ui-select-list`
- Windowed single/multi selection list with search, detail lines and a fixed title/hint.

| attribute | type | default |
| --- | --- | --- |
| accessibilityLabel | string |  |
| ariaLabel |  | 'Selection menu' |
| cacheSize |  | 20 |
| changeAction |  | new EventEmitter<SelectionChange>() |
| clearable | boolean |  |
| clearLabel |  | 'Clear' |
| closable | boolean |  |
| closeAction |  | new EventEmitter<void>() |
| closeLabel |  | UI_GLYPHS.close |
| closeTitle |  | 'Close' |
| debounce |  | 0 |
| describedby |  | '' |
| detailLines | string[] | [] |
| disabled | boolean |  |
| emptyText |  | '' |
| filterOption | ((option: SelectOption, query: string) => boolean) \| false |  |
| filterPlaceholder |  | 'Search…' |
| filterSelectedOptions | boolean |  |
| fitContent |  | false |
| highlightAction | (value: string) => void \| (() | > void) |
| hint |  | '' |
| invalid | boolean |  |
| keydownAction |  | new EventEmitter<KeyboardEvent>() |
| loadingLabel |  | 'Loading…' |
| maxHeight |  | '60vh' |
| maxTagCount | number \| 'responsive' \| undefined |  |
| maxTagPlaceholder | (omitted: SelectionChip[]) => string |  |
| maxWidth |  | 88 |
| meta |  | '' |
| minWidth |  | 28 |
| multiple | boolean |  |
| open | boolean |  |
| optionRender | (option: SelectOption) => string |  |
| options | SelectOption[] | [] |
| policy | SelectionPanelPolicy \| undefined |  |
| readonly | boolean |  |
| removeAction |  | new EventEmitter<string>() |
| removeGlyph |  | UI_GLYPHS.close |
| removeValueTitle |  | 'Remove' |
| required | boolean |  |
| responsiveTagCount |  | 3 |
| retryLabel |  | 'Retry' |
| searchable | boolean |  |
| searchAction |  | new EventEmitter<string>() |
| selectAction |  | new EventEmitter<string>() |
| selectedIndex |  | 0 |
| showLessLabel |  | UI_GLYPHS.minus |
| showLessTitle |  | 'Show fewer' |
| showMoreTitle |  | 'Show all selected' |
| source | SelectSource |  |
| suggestion |  | false |
| tagRender | (chip: SelectionChip) => string |  |
| tags | boolean |  |
| title |  | '' |
| tokenSeparators | string[] |  |
| values | string[] | [] |
| valuesAction |  | new EventEmitter<string[]>() |
| visibleCount |  | 0 |
| widthOptions | SelectOption[] |  |
| widthTitle |  | '' |

Keyboard:

- Arrow/Home/End: move selection
- PageUp/PageDown: move by a page
- Enter: accept the highlighted option
- Backspace: remove the last chip when the query is empty
- Delete/Backspace: remove a focused chip; Left/Right move between chips
- Escape: close without selection
- Typing: filters/creates when the host enables search
- Retry: re-run the last source query after an error

## select-trigger

- selector: `ui-select-trigger`
- Combobox trigger for host-owned dropdowns; supports single value and multi-value chips with overflow.

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| ariaLabel |  | '' |
| changeAction |  | new EventEmitter<SelectionChange>() |
| className |  | '' |
| clearable | boolean |  |
| clearAction |  | new EventEmitter<void>() |
| clearLabel |  | 'Clear' |
| describedby |  | '' |
| disabled | boolean |  |
| icon |  | '' |
| iconGlyph |  | '' |
| invalid | boolean |  |
| label |  | '' |
| maxTagCount | number \| 'responsive' \| undefined |  |
| maxTagPlaceholder | (omitted: SelectionChip[]) => string |  |
| multiple | boolean |  |
| open | boolean |  |
| options | SelectTriggerOption[] | [] |
| placeholder |  | 'Select…' |
| readonly | boolean |  |
| removeAction |  | new EventEmitter<string>() |
| removeLabel |  | 'Remove' |
| required | boolean |  |
| responsiveTagCount |  | 3 |
| showLessLabel |  | UI_GLYPHS.minus |
| showLessTitle |  | 'Show fewer' |
| showMoreTitle |  | 'Show all selected' |
| tagRender | (chip: SelectionChip) => string |  |
| value |  | '' |
| values | string[] | [] |
| valuesAction |  | new EventEmitter<string[]>() |

Keyboard:

- Enter/Space: open the host menu
- Backspace: remove the last chip in multi mode
- Delete/Backspace: remove a focused chip; Left/Right move between chips
- Escape: clear when clearable

## skeleton

- selector: `ui-skeleton`
- Static loading placeholder. Renders text blocks (`░`) so terminal hosts show

| attribute | type | default |
| --- | --- | --- |
| className |  | '' |
| label |  | 'Loading' |
| lines |  | 3 |
| lineWidths | number[] |  |
| width |  | 24 |

## slider

- selector: `ui-slider`
- Renderer-neutral slider (Ant Design Slider / MUI Slider).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Slider' |
| changeAction |  | new EventEmitter<number>() |
| className |  | '' |
| disabled | boolean |  |
| label |  | '' |
| max | number \| string | 100 |
| min | number \| string | 0 |
| showValue | boolean |  |
| step | number \| string | 1 |
| unit |  | '' |
| value | number \| string | 0 |
| width | number \| string | 10 |

## space

- selector: `ui-space`
- Inline/stack layout primitive (Ant Design Space / MUI Stack).

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<[SpaceItem \| string, number]>() |
| ariaLabel |  | 'Space' |
| className |  | '' |
| direction | 'horizontal' \| 'vertical' | 'horizontal' |
| items | Array<SpaceItem \| string> | [] |
| itemsGap |  | '' |
| separator |  | ' ' |
| size | UiSize |  |
| wrap | boolean |  |

## spinner

- selector: `ui-spinner`
- Renderer-neutral loading spinner (Ant Design Spin / MUI CircularProgress).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| frames |  | '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏' |
| interval | number \| string | 100 |
| label |  | '' |
| pause | boolean |  |
| size | UiSize |  |
| tone | UiTone |  |

## split-button

- selector: `ui-split-button`
- Primary action with an attached menu trigger (opencode `split-button`).

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<void>() |
| ariaLabel |  | '' |
| className |  | '' |
| disabled | boolean |  |
| icon |  | '' |
| iconGlyph |  | '' |
| items | SplitButtonItem[] | [] |
| label |  | '' |
| menuLabel |  | '' |
| openChangeAction |  | new EventEmitter<boolean>() |
| selectAction |  | new EventEmitter<SplitButtonItem>() |
| size | UiSize |  |
| tone | UiTone |  |

## splitter

- selector: `ui-splitter`
- Generic panel splitter/separator.

| attribute | type | default |
| --- | --- | --- |
| ariaControls |  | '' |
| ariaLabel |  | '' |
| className |  | '' |
| collapseAction |  | new EventEmitter<boolean>() |
| collapsed | boolean |  |
| collapsedSize |  | 0 |
| collapsible | boolean |  |
| direction | SplitterDirection |  |
| disabled | boolean |  |
| edge | 'start' \| 'end' |  |
| layout | SplitterDirection |  |
| max |  | 1000 |
| min |  | 0 |
| pageStep |  | 0 |
| pane | SplitterPane |  |
| resetValue | number \| string |  |
| resizeAction |  | new EventEmitter<number>() |
| resizeEndAction |  | new EventEmitter<void>() |
| resizeStartAction |  | new EventEmitter<void>() |
| step |  | 10 |
| value | number |  |

## stat

- selector: `ui-stat`
- Compact metric tile (label + value + hint/trend), used by dashboards and

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| hint |  | '' |
| label |  | '' |
| tone | UiTone |  |
| trend | StatTrend | 'flat' |
| trendLabel |  | '' |
| value | string \| number | '' |

## status-list

- selector: `ui-status-list`
- Renderer-neutral status list: title, semantic state rows and a hint. Hosts

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| hint |  | '' |
| items | StatusListItem[] | [] |
| title |  | '' |

## steps

- selector: `ui-steps`
- Ordered progress steps (wizard headers, task pipelines).

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<[StepItem, number]>() |
| ariaLabel |  | 'Steps' |
| className |  | '' |
| connector |  | '─' |
| current | number \| string | 0 |
| items | StepItem[] | [] |
| orientation | StepsOrientation | 'horizontal' |

## switch

- selector: `ui-switch`
- Renderer-neutral on/off switch. The state label (`On`/`Off`) is part of the

| attribute | type | default |
| --- | --- | --- |
| changeAction |  | new EventEmitter<boolean>() |
| checked | boolean |  |
| className |  | '' |
| disabled | boolean |  |
| label |  | '' |
| offLabel |  | 'Off' |
| onLabel |  | 'On' |

## tab-bar

- selector: `ui-tab-bar`
- Shared tab strip used by console surfaces (agent-ui session tabs included).

| attribute | type | default |
| --- | --- | --- |
| actionAction |  | new EventEmitter<[string, string]>() |
| activationMode | 'automatic' \| 'manual' | 'automatic' |
| ariaLabel |  | 'Tab actions' |
| className |  | '' |
| closeAction |  | new EventEmitter<void>() |
| contextAction |  | new EventEmitter<[string, Event]>() |
| reorderAction |  | new EventEmitter<[string[], string, string]>() |
| source | TabBarSource |  |
| tabId |  | '' |
| visible |  | false |
| x |  | 0 |
| y |  | 0 |

## tab-state-indicator

- selector: `ui-tab-state-indicator`
- Small semantic tab state mark (opencode `tab-state-indicator`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| frames |  | '◐◓◑◒' |
| interval | number \| string | 120 |
| reduceMotion | boolean |  |
| state | TabState |  |

## tabs

- selector: `ui-tabs`
- Generic tabs: the shared {@link TabBarComponent} strip plus a pane container

| attribute | type | default |
| --- | --- | --- |
| activationMode | 'automatic' \| 'manual' | 'automatic' |
| activeId |  | '' |
| source | TabsSource |  |
| stripOnly |  | false |

## text-shimmer

- selector: `ui-text-shimmer`
- Animated "working" label (opencode `text-shimmer`).

| attribute | type | default |
| --- | --- | --- |
| active | boolean |  |
| ariaLabel |  | '' |
| className |  | '' |
| duration |  | 1200 |
| reduceMotion | boolean |  |
| text |  | '' |

## textarea

- selector: `ui-textarea`
- Renderer-neutral textarea field with label/hint/error, counter and status.

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| autocomplete |  | '' |
| blurAction |  | new EventEmitter<void>() |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| clearable | boolean |  |
| clearAction |  | new EventEmitter<void>() |
| clearLabel |  | 'Clear' |
| composer | boolean |  |
| continuationPrompt |  | '  ' |
| cursorAction |  | new EventEmitter<Event>() |
| cursorPos |  | 0 |
| disabled | boolean |  |
| enterKeyHint |  | '' |
| error |  | '' |
| focused |  | true |
| hint |  | '' |
| inputAction |  | new EventEmitter<Event>() |
| inputId |  | '' |
| inputMode |  | '' |
| keydownAction |  | new EventEmitter<KeyboardEvent>() |
| label |  | '' |
| mask |  | false |
| maxLength | number \| string | 0 |
| name |  | '' |
| pending | boolean |  |
| pendingLabel |  | 'Checking…' |
| placeholder |  | '' |
| prompt |  | '' |
| readonly | boolean |  |
| required | boolean |  |
| rows |  | 3 |
| showCount | boolean |  |
| submitAction |  | new EventEmitter<string>() |
| valid | boolean |  |
| value |  | '' |

## timeline

- selector: `ui-timeline`
- Vertical activity timeline. Status drives the marker glyph and the semantic

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Timeline' |
| className |  | '' |
| items | TimelineItem[] | [] |

## toast

- selector: `ui-toast-provider`
- Root-level toast provider: owns/uses a ToastService and renders the shared

| attribute | type | default |
| --- | --- | --- |
| actionAction |  | new EventEmitter<string>() |
| closeAction |  | new EventEmitter<string>() |
| closeLabel |  | '✕' |
| closeTitle |  | 'Dismiss notification' |
| items | readonly ToastEntry[] | [] |
| maxVisible | number \| string | 0 |
| messageWidth |  | 0 |
| pauseAction |  | new EventEmitter<string>() |
| pauseAllAction |  | new EventEmitter<void>() |
| pauseAllOnHover | boolean |  |
| pauseOnHover | boolean |  |
| position | 'top-left' \| 'top-right' \| 'bottom-left' \| 'bottom-right' | 'bottom-right' |
| resumeAction |  | new EventEmitter<string>() |
| resumeAllAction |  | new EventEmitter<void>() |

## toolbar

- selector: `ui-toolbar`
- Renderer-neutral action strip. Items are data, not projected markup, so the

| attribute | type | default |
| --- | --- | --- |
| action |  | new EventEmitter<[ToolbarItem, number]>() |
| ariaLabel |  | 'Toolbar' |
| autoOverflow | boolean |  |
| className |  | '' |
| compact | boolean |  |
| draggable | boolean |  |
| items | ToolbarItem[] | [] |
| maxVisible | number \| string | 0 |
| orientation | ToolbarOrientation | 'horizontal' |
| overflowGlyph |  | '…' |
| overflowLabel |  | 'More' |
| reorderAction |  | new EventEmitter<[ToolbarItem[], string, string]>() |

## tooltip

- selector: `ui-tooltip`
- Renderer-neutral tooltip (Ant Design Tooltip / MUI Tooltip).

| attribute | type | default |
| --- | --- | --- |
| closeDelay | number \| string | 0 |
| content |  | '' |
| disabled | boolean |  |
| flip | boolean |  |
| focusable | boolean |  |
| openDelay | number \| string | 0 |
| placement | TooltipPlacement |  |
| policy | OverlayPolicy |  |
| portal | boolean |  |
| visible | boolean |  |
| visibleChange |  | new EventEmitter<boolean>() |

## transfer

- selector: `ui-transfer`
- Two-pane transfer list (Ant Design Transfer).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Transfer' |
| changeAction |  | new EventEmitter<[string[], TransferDirection, string[]]>() |
| className |  | '' |
| disabled | boolean |  |
| emptyLabel |  | 'No items' |
| items | TransferItem[] | [] |
| moveAllLeftLabel |  | 'Move all to source' |
| moveAllRightLabel |  | 'Move all to target' |
| moveLeftLabel |  | 'Move to source' |
| moveRightLabel |  | 'Move to target' |
| sourceTitle |  | 'Source' |
| targetKeys | Array<string \| number> | [] |
| targetTitle |  | 'Target' |

## tree

- selector: `ui-tree`
- Hierarchical tree with flattened rendering. Expansion state is owned by the

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Tree' |
| cascade | boolean |  |
| checkable | boolean |  |
| checkAction |  | new EventEmitter<[string[], TreeNode]>() |
| checkedIds | Array<string \| number> | [] |
| checkLabel |  | 'Select node' |
| className |  | '' |
| draggable | boolean |  |
| expandedIds | string[] | [] |
| filter |  | '' |
| highlightFilter | boolean |  |
| indent |  | 2 |
| indentChar |  | ' ' |
| items | TreeNode[] | [] |
| loadChildren | (node: TreeNode) => TreeNode[] \| Promise<TreeNode[]> |  |
| loadErrorAction |  | new EventEmitter<[any, TreeNode]>() |
| maxVisible | number \| string | 0 |
| multiple | boolean |  |
| reorderAction |  | new EventEmitter<[string[], string, string]>() |
| selectAction |  | new EventEmitter<TreeNode>() |
| selectedId |  | '' |
| selectionFollowsFocus | boolean |  |
| toggleAction |  | new EventEmitter<[TreeNode, boolean]>() |
| wrapFocus | boolean |  |

## tree-select

- selector: `ui-tree-select`
- Tree-backed single selection field (Ant Design TreeSelect).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | 'Tree select' |
| cascade | boolean \| string | true |
| changeAction |  | new EventEmitter<TreeNode>() |
| checkable | boolean |  |
| checkAction |  | new EventEmitter<[string[], TreeNode]>() |
| checkedIds | Array<string \| number> | [] |
| className |  | '' |
| disabled | boolean |  |
| expandedIds | string[] | [] |
| filter |  | '' |
| invalid | boolean |  |
| items | TreeNode[] | [] |
| loadChildren | (node: TreeNode) => TreeNode[] \| Promise<TreeNode[]> | undefined |
| maxTagCount | number \| 'responsive' \| undefined |  |
| maxTagPlaceholder | (omitted: SelectionChip[]) => string |  |
| multiple | boolean |  |
| placeholder |  | 'Select…' |
| policy | SelectionPanelPolicy |  |
| readonly | boolean |  |
| removeAction |  | new EventEmitter<[string, TreeNode \| undefined]>() |
| removeLabel |  | 'Remove' |
| responsiveTagCount |  | 3 |
| selectedId |  | '' |
| selectionChangeAction |  | new EventEmitter<SelectionChange>() |
| showLessLabel |  | UI_GLYPHS.minus |
| showLessTitle |  | 'Show fewer' |
| showMoreTitle |  | 'Show all selected' |
| tagRender | (chip: SelectionChip) => string |  |

## truncated-text

- selector: `ui-truncated-text`
- Single-line name/path label with a stable ellipsis (opencode `truncated-text`).

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| className |  | '' |
| ellipsis |  | '…' |
| maxWidth |  | 0 |
| text |  | '' |
| title |  | '' |

## typeahead

- selector: `ui-typeahead`
- Async combobox over the shared autocomplete input with abortable source, loading/error/retry.

| attribute | type | default |
| --- | --- | --- |
| ariaLabel |  | '' |
| changeAction |  | new EventEmitter<string>() |
| className |  | '' |
| debounce |  | 0 |
| emptyLabel |  | '' |
| loadingLabel |  | '' |
| minChars |  | 1 |
| placeholder |  | '' |
| requestTimeout |  | TYPEAHEAD_REQUEST_TIMEOUT_MS |
| retryLabel |  | '' |
| selectAction |  | new EventEmitter<string>() |
| source | TypeaheadSource |  |
| value |  | '' |

Keyboard:

- Arrow/Home/End: move the active option
- Enter: accept the active option
- Escape: close suggestions
- Typing: calls source(query, signal); stale responses are ignored

## upload

- selector: `ui-upload`
- Upload surface (Ant Design Upload).

| attribute | type | default |
| --- | --- | --- |
| accept |  | '' |
| ariaLabel |  | 'Upload' |
| className |  | '' |
| disabled | boolean |  |
| files | Array<UploadFile \| string> | [] |
| hint |  | '' |
| label |  | 'Upload' |
| multiple | boolean |  |
| pickAction |  | new EventEmitter<void>() |
| removeAction |  | new EventEmitter<string>() |
| removeLabel |  | 'Remove file' |

