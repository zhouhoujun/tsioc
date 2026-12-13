import { isAgentConsoleTextEntryTarget, resolveAgentConsoleFocusKey } from '../src/AgentConsoleFocusKeys';
import { routeAgentConsoleMenuKey } from '../src/AgentConsoleMenuKeys';

/**
 * Browser key routing for console overlays.
 *
 * Dialogs trap DOM focus inside their own subtree (sometimes on `<body>`), so
 * keys never reach the composer's handler. Both the window-capture router and
 * the console-root listener use this function to feed the same focus layers and
 * blocking menus the terminal uses. Text fields always keep their own typing,
 * and settings surfaces have their own key semantics.
 */
export function routeAgentConsoleWebKey(state: any, event: KeyboardEvent): boolean {
    if (event.defaultPrevented || isAgentConsoleTextEntryTarget(event.target)) {
        return false;
    }
    if (state?.settingsPageOpen === true || state?.settingsCenterOpen === true) {
        return false;
    }
    const key = String(event.key || '');
    if (state?.selectMenu) {
        event.preventDefault();
        event.stopPropagation();
        void routeAgentConsoleMenuKey(state, event, key === 'Enter');
        return true;
    }
    if (!state?.focusLayers?.isAnyFocusActive?.()) {
        return false;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) {
        return false;
    }
    const focusKey = resolveAgentConsoleFocusKey(state.focusLayers, event);
    if (!focusKey) {
        return false;
    }
    if (key.length === 1 || key.startsWith('Arrow')
        || ['PageUp', 'PageDown', 'Home', 'End', 'Enter', 'Escape'].includes(key)) {
        event.preventDefault();
        event.stopPropagation();
    }
    void state.handleFocusKey?.(focusKey, { setFocused() { /* no-op */ } });
    return true;
}
