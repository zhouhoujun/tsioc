import { refreshSettingsHealthAndDiagnostics } from './AgentConsoleSettingsDiagnosticsRefresh';
import { refreshSettingsIntegrations } from './AgentConsoleSettingsIntegrationActions';
import { refreshAgentConsoleWorkspaceTrust } from './AgentConsoleSettingsTrust';

export { refreshSettingsHealthAndDiagnostics } from './AgentConsoleSettingsDiagnosticsRefresh';

/** Host surface the settings section refreshers need. */
export interface AgentConsoleSettingsSectionRefreshHost {
    state: any;
    translator?: any;
    appRpc?: any;
    sessionService?: any;
    readSettingsKeybindings?(): Promise<any[]>;
    rpcRequestContext?(): any;
}

export async function refreshSettingsKeybindsFromHost(host: AgentConsoleSettingsSectionRefreshHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    state.settingsKeybinds = host.readSettingsKeybindings
        ? await host.readSettingsKeybindings().catch(() => [])
        : [];
}

/** Section-switch refreshers for the settings overlay/page (keybinds, integrations, trust, data). */
export function refreshSettingsSectionChange(
    host: AgentConsoleSettingsSectionRefreshHost,
    id: string,
    rerender?: () => void
): void {
    void refreshSettingsKeybindsFromHost(host);
    if (id === 'mcp' || id === 'plugins' || id === 'skills' || id === 'hooks') {
        void refreshSettingsIntegrations(host as any);
    }
    if (id === 'permissions' && rerender) {
        void refreshAgentConsoleWorkspaceTrust(host as any, rerender);
    }
    if (id === 'data') {
        void refreshSettingsHealthAndDiagnostics(host);
    }
}

/** Refresh the currently active section when the settings overlay/page opens. */
export function refreshSettingsOpenSection(host: AgentConsoleSettingsSectionRefreshHost): void {
    void refreshSettingsKeybindsFromHost(host);
    const section = host.state.settingsCenterSection;
    if (section === 'mcp' || section === 'plugins' || section === 'skills' || section === 'hooks') {
        void refreshSettingsIntegrations(host as any);
    }
    if (section === 'data') {
        void refreshSettingsHealthAndDiagnostics(host);
    }
}
