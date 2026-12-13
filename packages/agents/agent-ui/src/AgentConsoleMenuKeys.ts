import { isAgentConsoleSuggestionMenu } from './AgentConsoleSuggestions';

/** Minimal state surface needed to route one key into a blocking select menu. */
export interface AgentConsoleMenuKeyState {
    selectMenu?: { kind?: string; title?: string } | null;
    focusLayers: {
        handleMenuInput(key: string, raw: string): boolean;
        handleSelectKey(key: string): boolean;
    };
    processRawChunk(chunk: string, options?: {
        submitOnEnter?: boolean;
        ctrlKey?: boolean;
        altKey?: boolean;
        hasSelectMenu?: boolean;
    }): Promise<unknown>;
}

interface MenuKeyEvent {
    key?: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    preventDefault?: () => void;
}

/**
 * Route one browser key into an open select menu.
 *
 * The composer keeps DOM focus while a blocking dialog is open, so its key
 * handler owns menus. Dialogs that trap focus elsewhere send keys through the
 * document-level router instead; both paths share this function so filtering,
 * selection and Enter always behave the same. Returns true when consumed.
 */
export async function routeAgentConsoleMenuKey(
    state: AgentConsoleMenuKeyState | null | undefined,
    event: MenuKeyEvent,
    isEnter: boolean
): Promise<boolean> {
    const menu = state?.selectMenu;
    if (!menu || !state) {
        return false;
    }
    const key = String(event?.key || '');
    if (isEnter) {
        event.preventDefault?.();
        await state.processRawChunk('\r', {
            submitOnEnter: true,
            ctrlKey: event.ctrlKey,
            altKey: event.altKey,
            hasSelectMenu: true
        });
        return true;
    }
    // Type-to-filter for blocking dialogs: printable keys feed the menu filter.
    // Suggestion menus keep filtering the draft instead.
    if (!isAgentConsoleSuggestionMenu(menu)) {
        const filtering = key === 'Backspace'
            ? state.focusLayers.handleMenuInput('backspace', '\b')
            : (!event.ctrlKey && !event.metaKey && !event.altKey && key.length === 1
                && state.focusLayers.handleMenuInput(key, key));
        if (filtering) {
            event.preventDefault?.();
            return true;
        }
    }
    if (state.focusLayers.handleSelectKey(key)) {
        event.preventDefault?.();
        return true;
    }
    // The blocking menu owns the keyboard; printable keys must not slip into
    // the draft behind it.
    if (!isAgentConsoleSuggestionMenu(menu)
        && !event.ctrlKey && !event.metaKey && !event.altKey
        && key.length === 1) {
        event.preventDefault?.();
        return true;
    }
    return false;
}
