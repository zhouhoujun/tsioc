import { isAgentConsoleGlobalAction, normalizeAgentConsoleKeySequence, type AgentConsoleKeymap } from './AgentConsoleKeymap';
import type { AgentConsoleKeymapContext } from './AgentConsoleKeymapValues';
import { formatAgentKeymapActionLabel, formatAgentPanelLabel, formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';

/** Host used by the web settings page to change one effective binding. */
export interface AgentConsoleSettingsKeybindEditHost {
    translator?: AgentUiTranslator | null;
    globalKeymap?: AgentConsoleKeymap | null;
    persistGlobalKeymap?(): Promise<void>;
    notify(message: string): void;
}

/**
 * Rebind one keymap sequence from the settings page.
 *
 * The page captures a browser key and passes it here; the previous sequence is
 * unbound only when it still maps to the same action, so changing a binding
 * replaces it instead of leaving a second shortcut behind. Persistence happens
 * once per edit (unlike two `/keymap` commands), and conflicts in the other
 * contexts are reported the same way the terminal does.
 */
export async function bindSettingsKeybinding(
    host: AgentConsoleSettingsKeybindEditHost,
    context: AgentConsoleKeymapContext,
    sequence: string,
    action: string,
    previousSequence?: string
): Promise<boolean> {
    const keymap = host.globalKeymap;
    if (!keymap || !isAgentConsoleGlobalAction(action)) {
        return false;
    }
    const next = normalizeAgentConsoleKeySequence(sequence);
    if (!next) {
        return false;
    }
    const previous = previousSequence ? normalizeAgentConsoleKeySequence(previousSequence) : '';
    if (previous && previous !== next && keymap.resolve(previous, context) === action) {
        keymap.unset(previous, context);
    }
    if (!keymap.set(next, action, context)) {
        return false;
    }
    await host.persistGlobalKeymap?.();
    const conflicts = keymap.conflicts(next, action, context);
    const target = formatAgentKeymapActionLabel(host.translator, action);
    if (conflicts.length) {
        const conflictText = formatAgentPanelLabel(host.translator, 'keymap', 'conflictsWith', '  conflicts with {list}', {
            list: conflicts.map(conflict => `${conflict.context}:${conflict.action}`).join(', ')
        });
        host.notify(formatAgentUiNotice(host.translator, 'keymapSetWithConflict', {
            key: next,
            target,
            conflictText
        }));
        return true;
    }
    host.notify(formatAgentUiNotice(host.translator, 'keymapSetMappedBinding', {
        mappedKey: next,
        action: target,
        context
    }));
    return true;
}

/** Remove one sequence from a keymap context (settings page "Unbind"). */
export async function unbindSettingsKeybinding(
    host: AgentConsoleSettingsKeybindEditHost,
    context: AgentConsoleKeymapContext,
    sequence: string
): Promise<boolean> {
    const keymap = host.globalKeymap;
    if (!keymap) {
        return false;
    }
    const normalized = normalizeAgentConsoleKeySequence(sequence);
    if (!keymap.unset(normalized, context)) {
        host.notify(formatAgentUiNotice(host.translator, 'bindingKey', { key: normalized }));
        return false;
    }
    await host.persistGlobalKeymap?.();
    host.notify(formatAgentUiNotice(host.translator, 'contextKeymapUnset', {
        context: context === 'global' ? 'Global' : context,
        key: normalized
    }));
    return true;
}
