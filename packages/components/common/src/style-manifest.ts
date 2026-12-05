import { installStyleSheet } from './styles';
import { UI_CSS } from './ui.styles';
import { ACCORDION_CSS } from '../accordion/src/accordion.styles';
import { ANIMATED_NUMBER_CSS } from '../animated-number/src/animated-number.styles';
import { AUTOCOMPLETE_CSS } from '../autocomplete/src/autocomplete.styles';
import { CASCADER_CSS } from '../cascader/src/cascader.styles';
import { CHIP_CSS } from '../chip/src/chip.styles';
import { COLLAPSIBLE_CSS } from '../collapsible/src/collapsible.styles';
import { CONTEXT_MENU_CSS } from '../context-menu/src/context-menu.styles';
import { COMMAND_PALETTE_CSS } from '../command-palette/src/command-palette.styles';
import { DATA_TABLE_COLUMNS_BUTTON_CSS } from '../data-table/src/data-table.columns-button.styles';
import { DESCRIPTIONS_CSS } from '../descriptions/src/descriptions.styles';
import { DIFF_CHANGES_CSS } from '../diff-changes/src/diff-changes.styles';
import { DRAWER_CSS } from '../drawer/src/drawer.styles';
import { DYNAMIC_FORM_CSS } from '../dynamic-form/src/dynamic-form.styles';
import { ERROR_DETAILS_CSS } from '../error-details/src/error-details.styles';
import { FIELD_CSS } from '../field/src/field.styles';
import { FILE_ICON_CSS } from '../file-icon/src/file-icon.styles';
import { GRID_LAYOUT_CSS } from '../grid/src/grid-layout.styles';
import { HOVER_CARD_CSS } from '../hover-card/src/hover-card.styles';
import { ICON_CSS } from '../icon/src/icon.styles';
import { IMAGE_CSS } from '../image/src/image.styles';
import { KBD_CSS } from '../kbd/src/kbd.styles';
import { LINE_COMMENT_CSS } from '../line-comment/src/line-comment.styles';
import { LINE_COMMENT_EDITOR_CSS } from '../line-comment/src/line-comment-editor.styles';
import { LOADER_CSS } from '../loader/src/loader.styles';
import { INLINE_INPUT_CSS } from '../inline-input/src/inline-input.styles';
import { MENU_BAR_CSS } from '../menu-bar/src/menu-bar.styles';
import { POPOVER_CSS } from '../popover/src/popover.styles';
import { PROGRESS_CIRCLE_CSS } from '../progress-circle/src/progress-circle.styles';
import { QR_CODE_CSS } from '../qr-code/src/qr-code.styles';
import { RATE_CSS } from '../rate/src/rate.styles';
import { RESIZE_HANDLE_CSS } from '../resize-handle/src/resize-handle.styles';
import { RESULT_CSS } from '../result/src/result.styles';
import { SCROLL_VIEW_CSS } from '../scroll-view/src/scroll-view.styles';
import { SEARCH_LIST_CSS } from '../search-list/src/search-list.styles';
import { SEGMENTED_CSS } from '../segmented/src/segmented.styles';
import { SELECT_CSS } from '../select/src/select.styles';
import { SELECT_TRIGGER_CSS } from '../select-trigger/src/select-trigger.styles';
import { SLIDER_CSS } from '../slider/src/slider.styles';
import { SPACE_CSS } from '../space/src/space.styles';
import { SPLIT_BUTTON_CSS } from '../split-button/src/split-button.styles';
import { SPINNER_CSS } from '../spinner/src/spinner.styles';
import { TAB_BAR_CSS } from '../tab-bar/src/tab-bar.styles';
import { TAB_STATE_INDICATOR_CSS } from '../tab-state-indicator/src/tab-state-indicator.styles';
import { TOAST_PROVIDER_CSS } from '../toast/src/toast-provider.styles';
import { TOAST_STACK_CSS } from '../toast/src/toast-stack.styles';
import { TOOLTIP_CSS } from '../tooltip/src/tooltip.styles';
import { TRANSFER_CSS } from '../transfer/src/transfer.styles';
import { TEXT_SHIMMER_CSS } from '../text-shimmer/src/text-shimmer.styles';
import { TRUNCATED_TEXT_CSS } from '../truncated-text/src/truncated-text.styles';
import { TREE_SELECT_CSS } from '../tree-select/src/tree-select.styles';
import { TYPEAHEAD_CSS } from '../typeahead/src/typeahead.styles';
import { UPLOAD_CSS } from '../upload/src/upload.styles';
import { WORKSPACE_LAYOUT_CSS } from '../layout/src/workspace-layout.styles';

export interface CommonStyleEntry {
    /** Stable widget/style id used by the manifest test and docs. */
    id: string;
    css: string;
}

/**
 * Every component skin that is normally injected by `install*Styles` at mount
 * time. Static catalogs, screenshot fixtures and offline docs must use this
 * manifest instead of hand-maintaining import lists.
 */
export const COMMON_STYLE_ENTRIES: CommonStyleEntry[] = [
    { id: 'ui', css: UI_CSS },
    { id: 'accordion', css: ACCORDION_CSS },
    { id: 'animated-number', css: ANIMATED_NUMBER_CSS },
    { id: 'autocomplete', css: AUTOCOMPLETE_CSS },
    { id: 'cascader', css: CASCADER_CSS },
    { id: 'chip', css: CHIP_CSS },
    { id: 'collapsible', css: COLLAPSIBLE_CSS },
    { id: 'context-menu', css: CONTEXT_MENU_CSS },
    { id: 'command-palette', css: COMMAND_PALETTE_CSS },
    { id: 'data-table-columns-button', css: DATA_TABLE_COLUMNS_BUTTON_CSS },
    { id: 'descriptions', css: DESCRIPTIONS_CSS },
    { id: 'diff-changes', css: DIFF_CHANGES_CSS },
    { id: 'drawer', css: DRAWER_CSS },
    { id: 'dynamic-form', css: DYNAMIC_FORM_CSS },
    { id: 'error-details', css: ERROR_DETAILS_CSS },
    { id: 'field', css: FIELD_CSS },
    { id: 'file-icon', css: FILE_ICON_CSS },
    { id: 'grid-layout', css: GRID_LAYOUT_CSS },
    { id: 'hover-card', css: HOVER_CARD_CSS },
    { id: 'icon', css: ICON_CSS },
    { id: 'image', css: IMAGE_CSS },
    { id: 'kbd', css: KBD_CSS },
    { id: 'line-comment', css: LINE_COMMENT_CSS },
    { id: 'line-comment-editor', css: LINE_COMMENT_EDITOR_CSS },
    { id: 'loader', css: LOADER_CSS },
    { id: 'inline-input', css: INLINE_INPUT_CSS },
    { id: 'menu-bar', css: MENU_BAR_CSS },
    { id: 'popover', css: POPOVER_CSS },
    { id: 'progress-circle', css: PROGRESS_CIRCLE_CSS },
    { id: 'qr-code', css: QR_CODE_CSS },
    { id: 'rate', css: RATE_CSS },
    { id: 'resize-handle', css: RESIZE_HANDLE_CSS },
    { id: 'result', css: RESULT_CSS },
    { id: 'scroll-view', css: SCROLL_VIEW_CSS },
    { id: 'search-list', css: SEARCH_LIST_CSS },
    { id: 'segmented', css: SEGMENTED_CSS },
    { id: 'select', css: SELECT_CSS },
    { id: 'select-trigger', css: SELECT_TRIGGER_CSS },
    { id: 'slider', css: SLIDER_CSS },
    { id: 'space', css: SPACE_CSS },
    { id: 'split-button', css: SPLIT_BUTTON_CSS },
    { id: 'spinner', css: SPINNER_CSS },
    { id: 'tab-bar', css: TAB_BAR_CSS },
    { id: 'tab-state-indicator', css: TAB_STATE_INDICATOR_CSS },
    { id: 'toast', css: TOAST_PROVIDER_CSS },
    { id: 'toast-stack', css: TOAST_STACK_CSS },
    { id: 'tooltip', css: TOOLTIP_CSS },
    { id: 'transfer', css: TRANSFER_CSS },
    { id: 'text-shimmer', css: TEXT_SHIMMER_CSS },
    { id: 'truncated-text', css: TRUNCATED_TEXT_CSS },
    { id: 'tree-select', css: TREE_SELECT_CSS },
    { id: 'typeahead', css: TYPEAHEAD_CSS },
    { id: 'upload', css: UPLOAD_CSS },
    { id: 'workspace-layout', css: WORKSPACE_LAYOUT_CSS }
];

export const COMMON_WIDGET_STYLE_ID = 'tsdi-common-widget-styles';

/**
 * Complete widget skin, built lazily.
 *
 * The catalog/docs scripts read this directly, while browser bundles only need
 * the styles of the widgets they actually mount. Concatenating at module scope
 * would make every consumer of `@tsdi/components/common` (through the barrel)
 * keep every widget stylesheet, so the join stays behind a function.
 */
export const COMMON_WIDGET_CSS = /* @__PURE__ */ buildCommonWidgetCss();

function buildCommonWidgetCss(): string {
    return COMMON_STYLE_ENTRIES.map(entry => entry.css).join('\n');
}

export function commonWidgetCssText(): string {
    return COMMON_WIDGET_CSS;
}

/** Install the complete static widget skin once per document. */
export function installCommonWidgetStyles(doc?: Document | null): void {
    installStyleSheet(doc, COMMON_WIDGET_STYLE_ID, COMMON_WIDGET_CSS);
}
