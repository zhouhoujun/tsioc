import type { AgentConsoleSettingsCenterHost } from './AgentConsoleSettingsCenter';
import { grantAgentConsoleWorkspaceTrust } from './AgentConsoleSettingsWorkspaceTrust';

/**
 * Workspace-trust refresh for the settings surface.
 *
 * The gateway owns `trusted-projects.json`; the browser has no resolver, so
 * the state mirrors `project.trust_status`. Hosts without the RPC keep the
 * row on its resolver-based value (`null` = unknown).
 */
export async function refreshAgentConsoleWorkspaceTrust(
    host: AgentConsoleSettingsCenterHost,
    rebuild: () => void
): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    if (!host.readSettingsWorkspaceTrust || !host.appRpc) return;
    let trusted: boolean | null = null;
    try {
        const value = await host.readSettingsWorkspaceTrust();
        trusted = typeof value === 'boolean' ? value : null;
    } catch {
        trusted = null;
    }
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    if (state.settingsWorkspaceTrusted === trusted) return;
    state.settingsWorkspaceTrusted = trusted;
    // The row snapshots its value at build time; rebuild so the permissions
    // row reflects the gateway answer immediately.
    rebuild();
}

/** Grant workspace trust from the page card, then refresh the trust state. */
export async function applyAgentConsoleWorkspaceTrust(
    host: AgentConsoleSettingsCenterHost,
    rebuild: () => void
): Promise<void> {
    await grantAgentConsoleWorkspaceTrust(host);
    await refreshAgentConsoleWorkspaceTrust(host, rebuild);
    // The row snapshots its value at build time and the grant already wrote
    // `true`, so `refresh` short-circuits on the equal value; rebuild anyway.
    rebuild();
}
