import { formatAgentKeymapActionLabel, type AgentUiTranslator } from './agent-ui.i18n';
import { AGENT_CONSOLE_KEYMAP_CONTEXTS, type AgentConsoleKeymapContext } from './AgentConsoleKeymapValues';

/** One effective binding row rendered by the web settings page. */
export interface AgentConsoleSettingsKeybinding {
    /** Stable v-for key: `<context>:<sequence>`. */
    id: string;
    context: AgentConsoleKeymapContext | 'vim';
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
    globalKeymap: { effectiveBindings(context: AgentConsoleKeymapContext): Record<string, string> } | null | undefined,
    vimBindings: Record<string, string> | null | undefined,
    translator?: AgentUiTranslator | null
): AgentConsoleSettingsKeybinding[] {
    const entries: AgentConsoleSettingsKeybinding[] = [];
    if (globalKeymap) {
        for (const context of AGENT_CONSOLE_KEYMAP_CONTEXTS) {
            const bindings = globalKeymap.effectiveBindings(context) || {};
            for (const [key, action] of Object.entries(bindings)) {
                entries.push({
                    id: `${context}:${key}`,
                    context,
                    key,
                    action: formatAgentKeymapActionLabel(translator, String(action)),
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
