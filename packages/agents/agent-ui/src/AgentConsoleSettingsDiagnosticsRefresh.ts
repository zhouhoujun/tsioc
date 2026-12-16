import { formatTurnDiagnosticsAggregate } from './AgentConsoleFormatters';
import { collectHealthItems } from './AgentConsoleHealthView';

/** Host surface the Data-section diagnostics refresh needs. */
export interface AgentConsoleSettingsDiagnosticsRefreshHost {
    state: any;
    translator?: any;
    appRpc?: any;
    sessionService?: any;
    rpcRequestContext?(): any;
}

async function readTurnDiagnosticsLines(host: AgentConsoleSettingsDiagnosticsRefreshHost): Promise<string[]> {
    try {
        const service = host.sessionService;
        if (!service || typeof service.getTurnDiagnosticsStats !== 'function') {
            return [];
        }
        const sessionId = String(host.state.sessionId || '');
        const aggregate = await service.getTurnDiagnosticsStats(sessionId || undefined);
        if (!aggregate || !Number(aggregate.totalTurns)) {
            return [];
        }
        return formatTurnDiagnosticsAggregate(aggregate, sessionId || undefined, host.translator)
            .split('\n')
            .map(line => line.trim())
            .filter(Boolean);
    } catch {
        return [];
    }
}

/**
 * Refresh the Data section's inline diagnostics: platform health items (the
 * same projection the terminal health popover uses) plus the session's turn
 * diagnostics aggregate (the `/diagnostics` command's summary line).
 */
export async function refreshSettingsHealthAndDiagnostics(host: AgentConsoleSettingsDiagnosticsRefreshHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    const [health, turnDiagnostics] = await Promise.all([
        collectHealthItems(host.appRpc, () => host.rpcRequestContext?.(), state, host.translator).catch(() => []),
        readTurnDiagnosticsLines(host)
    ]);
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    state.settingsHealthItems = health;
    state.settingsTurnDiagnostics = turnDiagnostics;
}
