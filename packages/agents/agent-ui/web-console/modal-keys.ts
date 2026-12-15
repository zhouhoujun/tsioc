import { routeAgentConsoleWebKey } from './key-routing';

/**
 * A modal text overlay or settings page owns Escape and approval keys even when
 * a hidden selection/menu panel still has a document-level key handler. Window
 * capture runs first, so the first key press reaches the visible modal.
 *
 * It also routes focus-owned panels and blocking select menus when the event did
 * not come from a text field: dialogs trap focus inside their own subtree —
 * sometimes on `<body>` — so a listener scoped to the console root never sees
 * those keys.
 */
export function bindModalKeyCapture(win: (Window & typeof globalThis) | null, state: any): () => void {
    if (!win?.addEventListener) {
        return () => undefined;
    }
    const handler = (event: KeyboardEvent): void => {
        const key = String(event.key || '');
        // The settings page is recording a key binding: the capture owns this
        // event (including Escape and shell shortcuts) until it is bound or
        // cancelled. Window capture runs before every shell/modal handler.
        if (state?.settingsKeybindRecordingId && state?.settingsKeybindCaptureAction?.(event)) {
            return;
        }
        // The project settings dialog is modal in the browser too: route every
        // key through the shared editor before the composer can see it.
        if (state?.projectSettingsOpen) {
            event.preventDefault();
            event.stopPropagation();
            void state.globalKeyInputAction?.(key, {
                ctrlKey: event.ctrlKey,
                metaKey: event.metaKey,
                shiftKey: event.shiftKey,
                altKey: event.altKey
            });
            return;
        }
        // Focus-owned panels and blocking menus reuse their TUI keys.
        if (routeAgentConsoleWebKey(state, event)) {
            return;
        }
        if (state?.approvalsFocused && state.pendingApprovals?.length
            && ['a', 'A', 'd', 'D', 'Escape', 'escape'].includes(key)) {
            const focusKey = state.focusLayers?.resolveShortcutKey?.(key);
            if (focusKey) {
                event.preventDefault();
                event.stopPropagation();
                void state.handleFocusKey?.(focusKey, { setFocused() { /* no-op */ } });
                return;
            }
        }
        if (key !== 'Escape' || (!state?.textOverlay && state?.settingsPageOpen !== true && state?.timelineEventInspectorOpen !== true)) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (state.textOverlay) {
            state.closeTextOverlay?.(true);
        } else if (state.settingsPageOpen === true) {
            void state.settingsPageCloseAction?.();
        } else if (state.timelineEventInspectorOpen) {
            state.closeTimelineEventInspector?.();
        }
    };
    win.addEventListener('keydown', handler, true);
    return () => win.removeEventListener('keydown', handler, true);
}
