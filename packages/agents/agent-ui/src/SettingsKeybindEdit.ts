import { isGlobalAction, normalizeKeySequence, type Keymap } from './Keymap';
import type { KeymapContext } from './KeymapValues';
import { formatKeymapActionLabel, formatPanelLabel, formatUiNotice, type UiTranslator } from './agent-ui.i18n';

/** Host used by the web settings page to change one effective binding. */
export interface SettingsKeybindEditHost {
    translator?: UiTranslator | null;
    globalKeymap?: Keymap | null;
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
    host: SettingsKeybindEditHost,
    context: KeymapContext,
    sequence: string,
    action: string,
    previousSequence?: string
): Promise<boolean> {
    const keymap = host.globalKeymap;
    if (!keymap || !isGlobalAction(action)) {
        return false;
    }
    const next = normalizeKeySequence(sequence);
    if (!next) {
        return false;
    }
    const previous = previousSequence ? normalizeKeySequence(previousSequence) : '';
    if (previous && previous !== next && keymap.resolve(previous, context) === action) {
        keymap.unset(previous, context);
    }
    if (!keymap.set(next, action, context)) {
        return false;
    }
    await host.persistGlobalKeymap?.();
    const conflicts = keymap.conflicts(next, action, context);
    const target = formatKeymapActionLabel(host.translator, action);
    if (conflicts.length) {
        const conflictText = formatPanelLabel(host.translator, 'keymap', 'conflictsWith', '  conflicts with {list}', {
            list: conflicts.map(conflict => `${conflict.context}:${conflict.action}`).join(', ')
        });
        host.notify(formatUiNotice(host.translator, 'keymapSetWithConflict', {
            key: next,
            target,
            conflictText
        }));
        return true;
    }
    host.notify(formatUiNotice(host.translator, 'keymapSetMappedBinding', {
        mappedKey: next,
        action: target,
        context
    }));
    return true;
}

/** Remove one sequence from a keymap context (settings page "Unbind"). */
export async function unbindSettingsKeybinding(
    host: SettingsKeybindEditHost,
    context: KeymapContext,
    sequence: string
): Promise<boolean> {
    const keymap = host.globalKeymap;
    if (!keymap) {
        return false;
    }
    const normalized = normalizeKeySequence(sequence);
    if (!keymap.unset(normalized, context)) {
        host.notify(formatUiNotice(host.translator, 'bindingKey', { key: normalized }));
        return false;
    }
    await host.persistGlobalKeymap?.();
    host.notify(formatUiNotice(host.translator, 'contextKeymapUnset', {
        context: context === 'global' ? 'Global' : context,
        key: normalized
    }));
    return true;
}
