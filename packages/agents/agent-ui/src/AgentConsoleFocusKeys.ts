import type { AgentConsoleFocusLayers } from './AgentConsoleFocusLayers';

/**
 * Map a browser key event onto the focus-layer key vocabulary.
 *
 * Browser events name arrows `ArrowDown`/`PageUp`; the shared focus layers use
 * the terminal decoder vocabulary (`down`, `pageup`, `enter`, …). Keeping the
 * mapping in one place lets both the composer and the document-level router
 * feed the same handlers.
 */
export function resolveAgentConsoleFocusKey(
    focusLayers: Pick<AgentConsoleFocusLayers, 'resolveShortcutKey'> | null | undefined,
    event: { key?: string } | null | undefined
): string {
    const key = String(event?.key || '');
    const controlKey = key.startsWith('Arrow') ? key.slice(5).toLowerCase()
        : key === 'PageUp' ? 'pageup'
            : key === 'PageDown' ? 'pagedown'
                : key === 'Home' ? 'home'
                    : key === 'End' ? 'end'
                        : key === 'Enter' ? 'return'
                            : key === 'Escape' ? 'escape'
                                : key === 'Backspace' ? 'backspace'
                                    : undefined;
    return focusLayers?.resolveShortcutKey(controlKey ?? key, controlKey) ?? '';
}

/**
 * True when the event target is a text field that owns typing.
 *
 * Panels keep the composer usable in the browser; a focused input inside a
 * dialog (search field, editor) must not be hijacked by focus-layer routing.
 */
export function isAgentConsoleTextEntryTarget(target: EventTarget | null | undefined): boolean {
    const element = target as {
        tagName?: string;
        isContentEditable?: boolean;
        closest?: (selector: string) => unknown;
    } | null | undefined;
    if (!element) {
        return false;
    }
    if (element.isContentEditable) {
        return true;
    }
    const tag = String(element.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        return true;
    }
    return typeof element.closest === 'function' && !!element.closest('[contenteditable="true"]');
}
