import { formatKeymapActionLabel, type UiTranslator } from './agent-ui.i18n';
import { CONSOLE_KEYMAP_CONTEXTS, type KeymapContext } from './KeymapValues';

/** One effective binding row rendered by the web settings page. */
export interface SettingsKeybinding {
    /** Stable v-for key: `<context>:<sequence>`. */
    id: string;
    context: KeymapContext | 'vim';
    key: string;
    /** Localized action label (what the row shows). */
    action: string;
    /** Raw keymap action; empty for vim bindings (they are not persisted). */
    actionId: string;
    /** Global keymap contexts can be rebound from the page; vim stays read-only. */
    editable: boolean;
}

/**
 * Effective key bindings for the settings page: every keymap context plus the
 * vim bindings, already localized. Read-only projection of the same
 * `globalKeymap` / `effectiveVimBindings` the terminal `/keymap list` uses.
 */
export function readSettingsKeybindings(
    globalKeymap: { effectiveBindings(context: KeymapContext): Record<string, string> } | null | undefined,
    vimBindings: Record<string, string> | null | undefined,
    translator?: UiTranslator | null
): SettingsKeybinding[] {
    const entries: SettingsKeybinding[] = [];
    if (globalKeymap) {
        for (const context of CONSOLE_KEYMAP_CONTEXTS) {
            const bindings = globalKeymap.effectiveBindings(context) || {};
            for (const [key, action] of Object.entries(bindings)) {
                entries.push({
                    id: `${context}:${key}`,
                    context,
                    key,
                    action: formatKeymapActionLabel(translator, String(action)),
                    actionId: String(action),
                    editable: true
                });
            }
        }
    }
    for (const [key, action] of Object.entries(vimBindings || {})) {
        entries.push({
            id: `vim:${key}`,
            context: 'vim',
            key,
            action: String(action),
            actionId: String(action),
            editable: false
        });
    }
    return entries;
}
