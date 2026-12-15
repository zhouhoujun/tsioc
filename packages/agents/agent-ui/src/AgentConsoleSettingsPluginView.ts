import type { AgentConsoleSettingsPlugin } from './AgentConsoleSettingsIntegrations';
import type { AgentConsoleSettingsPluginAction } from './AgentConsoleSettingsIntegrationActions';

export interface AgentConsoleSettingsPluginRow {
    id: string;
    name: string;
    detail: string;
    lines: string[];
    activate: () => Promise<void>;
    remove: () => Promise<void>;
    inspect: () => Promise<void>;
}

interface PluginViewState {
    settingsPlugins: AgentConsoleSettingsPlugin[];
    settingsPluginDetail: { id: string; lines: string[] } | null;
    settingsPagePluginAction?: (plugin: AgentConsoleSettingsPlugin, action: AgentConsoleSettingsPluginAction) => Promise<{ id: string; lines: string[] } | null>;
}

/**
 * Web settings page: plugin card rows with activate/remove/inspect actions.
 * The expanded detail lives in shared settings state so refreshes collapse it.
 */
export function settingsPluginRows(state: PluginViewState): AgentConsoleSettingsPluginRow[] {
    const expanded = state.settingsPluginDetail;
    return (state.settingsPlugins || []).map(plugin => ({
        id: plugin.id,
        name: plugin.name || plugin.id,
        detail: plugin.description || plugin.scope,
        lines: expanded?.id === plugin.id ? expanded.lines : [],
        activate: async () => { await state.settingsPagePluginAction?.(plugin, 'activate'); },
        remove: async () => { await state.settingsPagePluginAction?.(plugin, 'remove'); },
        inspect: () => inspectSettingsPlugin(state, plugin)
    }));
}

export async function inspectSettingsPlugin(state: PluginViewState, plugin: AgentConsoleSettingsPlugin): Promise<void> {
    if (state.settingsPluginDetail?.id === plugin.id) {
        state.settingsPluginDetail = null;
        return;
    }
    const detail = await state.settingsPagePluginAction?.(plugin, 'inspect');
    state.settingsPluginDetail = detail ?? null;
}
