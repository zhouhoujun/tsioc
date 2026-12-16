import { settingsCenterLabel, type AgentConsoleSettingsHost } from './AgentConsoleSettingsSchema';

/** Draft of one inline MCP server edit from the settings card. */
export interface AgentConsoleSettingsMcpServerDraft {
    id: string;
    title?: string;
    transport: 'http' | 'stdio';
    /** URL (http) or command line (stdio). */
    target?: string;
    allowedTools?: string[];
    /** New bearer token; empty preserves the stored auth on edit. */
    bearerToken?: string;
    /** Stdio working directory; empty clears it. */
    cwd?: string;
    /** Per-request timeout in milliseconds; undefined clears it. */
    timeoutMs?: number;
    /** Automatic reconnect switch; undefined keeps server default. */
    autoReconnect?: boolean;
    reconnectMaxAttempts?: number;
    reconnectBackoffBaseMs?: number;
    reconnectBackoffMaxMs?: number;
}

const MCP_SETTINGS_ERRORS: Record<string, { key: string; fallback: string }> = {
    invalidId: { key: 'agent.menu.settings.mcpErrorInvalidId', fallback: 'Server id must use letters, numbers, underscore, or dash.' },
    transportRequired: { key: 'agent.menu.settings.mcpErrorTransportRequired', fallback: 'Enter a URL or a stdio command.' },
    transportConflict: { key: 'agent.menu.settings.mcpErrorTransportConflict', fallback: 'A server cannot have both a URL and a command.' },
    invalidUrl: { key: 'agent.menu.settings.mcpErrorInvalidUrl', fallback: 'URL must be an absolute http(s) URL.' },
    invalidTimeout: { key: 'agent.menu.settings.mcpErrorInvalidTimeout', fallback: 'Timeout must be a positive number of milliseconds.' },
    invalidRetry: { key: 'agent.menu.settings.mcpErrorInvalidRetry', fallback: 'Reconnect attempts must be a positive whole number.' },
    invalidBackoff: { key: 'agent.menu.settings.mcpErrorInvalidBackoff', fallback: 'Reconnect backoff must be a positive number of milliseconds.' },
    notFound: { key: 'agent.menu.settings.mcpErrorNotFound', fallback: 'That MCP server is no longer configured; reload the list.' }
};

function mcpSettingsErrorLabel(host: AgentConsoleSettingsHost, error: any): string {
    const message = error instanceof Error ? error.message : String(error);
    const code = /mcp-settings:([A-Za-z]+)/.exec(message)?.[1] || '';
    const known = MCP_SETTINGS_ERRORS[code];
    return known ? settingsCenterLabel(host.translator, known.key, known.fallback) : message;
}

function positiveIntOrNull(value: unknown): number | null {
    const number = typeof value === 'number' ? value : Number.NaN;
    return Number.isFinite(number) && Number.isInteger(number) && number > 0 ? number : null;
}

/** Map the card draft onto the shared RPC draft shape (no secrets echoed). */
export function buildAgentConsoleMcpServerPayload(draft: AgentConsoleSettingsMcpServerDraft): Record<string, any> {
    const target = String(draft?.target || '').trim();
    const allowed = (draft?.allowedTools || []).map(tool => String(tool || '').trim()).filter(Boolean);
    const bearer = String(draft?.bearerToken || '').trim();
    const cwd = String(draft?.cwd || '').trim();
    return {
        id: String(draft?.id || '').trim(),
        title: String(draft?.title || '').trim(),
        ...(draft?.transport === 'http'
            ? { url: target, command: null }
            : { command: target, url: null }),
        allowedTools: allowed.length ? allowed : null,
        cwd: cwd || null,
        timeoutMs: typeof draft?.timeoutMs === 'number' && Number.isFinite(draft.timeoutMs) && draft.timeoutMs > 0
            ? Math.round(draft.timeoutMs)
            : null,
        autoReconnect: typeof draft?.autoReconnect === 'boolean' ? draft.autoReconnect : null,
        reconnectMaxAttempts: positiveIntOrNull(draft?.reconnectMaxAttempts),
        reconnectBackoffBaseMs: positiveIntOrNull(draft?.reconnectBackoffBaseMs),
        reconnectBackoffMaxMs: positiveIntOrNull(draft?.reconnectBackoffMaxMs),
        ...(bearer ? { bearerToken: bearer } : {})
    };
}

/** Web settings page: add or edit one MCP server (`mcp.server.save`). */
export async function saveAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    draft: AgentConsoleSettingsMcpServerDraft,
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const id = String(draft?.id || '').trim();
    const target = String(draft?.target || '').trim();
    if (!host.appRpc || !id || !target) {
        return false;
    }
    try {
        const result = await host.appRpc.request('mcp.server.save', {
            server: buildAgentConsoleMcpServerPayload({ ...draft, id, target }),
            preserveAuth: true
        }, host.rpcRequestContext?.());
        const restart = result?.restartRequired === true;
        host.notify(settingsCenterLabel(
            host.translator,
            restart ? 'agent.menu.settings.mcpServerSavedRestart' : 'agent.menu.settings.mcpServerSaved',
            restart
                ? 'Saved MCP server "{id}". Restart the gateway to load server tool changes.'
                : 'Saved MCP server "{id}".',
            { id }
        ));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerSaveFailed', 'Could not save MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: remove one MCP server (`mcp.server.remove`). */
export async function removeAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    id: string,
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const serverId = String(id || '').trim();
    if (!host.appRpc || !serverId) {
        return false;
    }
    try {
        const result = await host.appRpc.request('mcp.server.remove', { id: serverId }, host.rpcRequestContext?.());
        if (result?.removed === false) {
            host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerMissing', 'MCP server "{id}" is not configured.', { id: serverId }));
            await refresh?.();
            return true;
        }
        const restart = result?.restartRequired === true;
        host.notify(settingsCenterLabel(
            host.translator,
            restart ? 'agent.menu.settings.mcpServerRemovedRestart' : 'agent.menu.settings.mcpServerRemoved',
            restart
                ? 'Removed MCP server "{id}". Restart the gateway to unload its tools.'
                : 'Removed MCP server "{id}".',
            { id: serverId }
        ));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerRemoveFailed', 'Could not remove MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: drop live MCP client/tool caches so the next call reconnects. */
export async function reconnectAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    id?: string,
    refresh?: () => void | Promise<void>
): Promise<void> {
    if (!host.appRpc) {
        return;
    }
    const serverId = String(id || '').trim();
    try {
        const result = await host.appRpc.request('mcp.server.reconnect', serverId ? { id: serverId } : {}, host.rpcRequestContext?.());
        const count = Number(result?.reconnected) || 0;
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpReconnected', 'Reconnected {count} MCP server(s).', { count }));
        await refresh?.();
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpReconnectFailed', 'Could not reconnect MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
    }
}

