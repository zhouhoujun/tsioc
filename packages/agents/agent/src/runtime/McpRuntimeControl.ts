import type { ApplicationContext } from '@tsdi/core';
import { AGENT_MCP_CONTROL, type AgentMcpControl } from '../tokens';

/** Host surface needed to reach the optional MCP runtime bridge. */
export interface McpControlRuntimeHost {
    app?: ApplicationContext;
}

function resolveMcpControl(host: McpControlRuntimeHost): AgentMcpControl | null {
    try {
        return (host.app as any)?.get?.(AGENT_MCP_CONTROL, null) ?? null;
    } catch {
        return null;
    }
}

/** Reconnect one (or every) MCP server through the live registry. */
export function reconnectRuntimeMcpServer(host: McpControlRuntimeHost, serverId?: string): number {
    const control = resolveMcpControl(host);
    if (!control) {
        throw new Error('MCP server runtime is not available in this process.');
    }
    return control.reconnect(serverId);
}

/** Apply edited server configs to the live registry and report restart needs. */
export function applyRuntimeMcpServers(
    host: McpControlRuntimeHost,
    servers: any[]
): { applied: boolean; added: string[]; removed: string[]; changed: string[]; restartRequired: boolean } {
    const control = resolveMcpControl(host);
    if (!control || typeof control.replaceServers !== 'function') {
        return { applied: false, added: [], removed: [], changed: [], restartRequired: true };
    }
    const result = control.replaceServers(servers);
    return {
        applied: true,
        added: result.added,
        removed: result.removed,
        changed: result.changed,
        restartRequired: result.staticToolsChanged === true
    };
}
