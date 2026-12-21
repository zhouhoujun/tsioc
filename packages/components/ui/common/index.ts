/**
 * Shared renderer-neutral helpers and widget infrastructure for
 * @tsdi/components/ui widgets.
 *
 * Widget entry points import shared helpers from this narrow public entry
 * instead of reaching into internal ../../src/* files.
 */
export { BaseComponentsModule } from '../src/components';
export { getDisplayWidth, sliceByDisplayWidth } from '../src/display-width';
export { focusNth, trapFocusTab } from '../src/focus';
export { UI_GLYPHS } from '../src/glyphs';
export { clampSelectIndex, resolveSelectWindow } from '../src/input';
export { attachOverlayBackdrop, attachPassiveBackdrop } from '../src/overlay-backdrop';
export { OverlayManager } from '../src/overlay-manager';
export { bindOverlayOutside } from '../src/overlay-outside';
export { UiPlacement, resolveFlippedPlacement, resolveOverlayShift, resolvePortalStyle } from '../src/overlay-placement';
export { OverlayPolicy, resolveOverlayPolicy, runOverlayExit } from '../src/overlay-policy';
export { lockDocumentScroll } from '../src/overlay-scroll-lock';
export { markElementRefRaw } from '../src/raw-element';
export { clampUiOverlayPosition } from '../src/responsive';
export { resolveScrollbarThumb } from '../src/scrollbar';
export { SelectionCore } from '../src/selection-core';
export { SelectionChange, SelectionChangeAction, SelectionChangeOption, SelectionChangeSource, SelectionChip, SelectionOptionLike, createSelectionChange, formatSelectionOverflowLabel, normalizeMaxTagCount, normalizeSelectionValues, resolveChipWindow, resolveSelectedChips, toggleSelectionValue } from '../src/selection-value';
export { SelectionPanelPolicy, bindSelectionPanel, resolveSelectionPanelPolicy } from '../src/selection-panel';
export { SelectionSource, SelectionSourceController } from '../src/selection-source';
export { installStyleSheet } from '../src/styles';
export { TreeTypeahead } from '../src/tree-interaction';
export { UiSize, UiTone, iconSizeFor, nextUiId, normalizeBoolean, normalizeSize, normalizeTone } from '../src/ui';
export { UI_I18N, UiI18n, uiText } from '../src/ui-i18n';
export { installPlainButtonStyles } from '../src/ui.styles';
