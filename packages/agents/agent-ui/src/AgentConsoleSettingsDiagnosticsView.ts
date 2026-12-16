import { formatAgentPanelLabel as panelLabel, formatAgentPanelState } from './agent-ui.i18n';
import { syncSettingsToolCompaction } from './AgentConsoleToolCompaction';

/** One resolved runtime value shown by the diagnostics card and `/debug-config`. */
export interface AgentConsoleSettingsDiagnosticRow {
    key: string;
    label: string;
    value: string;
}

export interface AgentConsoleSettingsDiagnosticSource {
    options?: any;
    state?: any;
    workspace?: string;
    translator?: any;
}

/**
 * Effective runtime configuration (model/provider/profile/ui/session) shared by
 * `/debug-config` and the settings page Data section, so the browser card and
 * the terminal command can never drift apart.
 */
export function buildAgentConsoleSettingsDiagnosticRows(
    host: AgentConsoleSettingsDiagnosticSource
): AgentConsoleSettingsDiagnosticRow[] {
    const model = host.options?.model || {};
    const ui = host.options?.ui || {};
    const profiles = (model.profiles || {}) as Record<string, unknown>;
    const activeProfile = String(model.defaultProfile || host.state?.modelProfile || 'default');
    const experimental = (ui.experimental || {}) as Record<string, boolean>;
    const stateWord = (value: 'on' | 'off') => panelLabel(host.translator, 'debug', value, value);
    const fallbackWord = (value: 'none' | 'default') => formatAgentPanelState(host.translator, value);
    const profileNames = Object.keys(profiles);
    const label = (key: string, fallback: string) => panelLabel(host.translator, 'debug', key, fallback);
    return [
        {
            key: 'model',
            label: label('modelLabel', 'Model'),
            value: `${String(model.provider || '-')} / ${String(model.model || '-')}`
        },
        {
            key: 'profile',
            label: label('profileLabel', 'Profile'),
            value: `${activeProfile}${profileNames.length ? panelLabel(host.translator, 'debug', 'available', ' (available: {names})', { names: profileNames.join(', ') }) : ''}`
        },
        {
            key: 'ui.title',
            label: label('uiTitleLabel', 'UI title'),
            value: `${ui.title || fallbackWord('default')}`
        },
        {
            key: 'ui.statusline',
            label: label('uiStatuslineLabel', 'UI statusline'),
            value: Array.isArray(ui.statusline) ? ui.statusline.join(', ') : fallbackWord('default')
        },
        {
            key: 'ui.memoryInjection',
            label: label('uiMemoryInjectionLabel', 'Memory injection'),
            value: stateWord(ui.memoryInjection !== false ? 'on' : 'off')
        },
        {
            key: 'ui.personality',
            label: label('uiPersonalityLabel', 'Personality'),
            value: `${ui.personality || fallbackWord('none')}`
        },
        {
            key: 'ui.queueMode',
            label: label('uiQueueModeLabel', 'Queue mode'),
            value: `${ui.queueMode || stateWord('off')}`
        },
        {
            key: 'ui.planNudges',
            label: label('uiPlanNudgesLabel', 'Plan nudges'),
            value: stateWord(ui.planNudges !== false ? 'on' : 'off')
        },
        {
            key: 'experimental',
            label: label('experimentalLabel', 'Experimental'),
            value: Object.keys(experimental).length
                ? Object.entries(experimental).map(([name, enabled]) => `${name}=${stateWord(enabled ? 'on' : 'off')}`).join(', ')
                : fallbackWord('none')
        },
        {
            key: 'session',
            label: label('sessionLabel', 'Session / workspace'),
            value: panelLabel(
                host.translator,
                'debug',
                'sessionValue',
                '{sessionId} · {workspace}',
                {
                    sessionId: host.state?.sessionId || '-',
                    workspace: host.workspace || host.state?.workspace || fallbackWord('none')
                }
            )
        }
    ];
}

/** `model: …` lines printed by `/debug-config` (keys + values, localized words). */
export function formatAgentConsoleDebugConfigLines(host: AgentConsoleSettingsDiagnosticSource): string[] {
    return buildAgentConsoleSettingsDiagnosticRows(host).map(row => `${row.key}: ${row.value}`);
}

/** Keep `state.settingsDiagnostics` in sync whenever settings rows are rebuilt. */
export function syncAgentConsoleSettingsDiagnostics(host: AgentConsoleSettingsDiagnosticSource): void {
    if (!host?.state) return;
    host.state.settingsDiagnostics = buildAgentConsoleSettingsDiagnosticRows(host);
    syncSettingsToolCompaction(host.state, host.options);
}
