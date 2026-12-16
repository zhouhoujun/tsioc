import type { AgentMcpServerApplyResult } from '@tsdi/agent';
import {
    AgentMcpSettingsError,
    listAgentMcpServers,
    removeAgentMcpServer,
    saveAgentMcpServer,
    type AgentMcpServerDraft
} from '@tsdi/agent-tools';
import { resolveHooksTrustRoot, type HooksTrustRpcHost } from './hooks-trust-rpc';

type AppliedServers = AgentMcpServerApplyResult & { applied: boolean; restartRequired: boolean };

/** Subset of the gateway host the MCP server RPCs need. */
export interface McpServersRpcHost {
    options?: { workspace?: string; hooksRoot?: string };
    resolveWorkspace?(): string;
    runtime?: {
        reconnectMcpServer?(serverId?: string): number;
        applyMcpServers?(servers: any[]): AppliedServers;
    };
}

function resolveMcpSettingsRoot(host: McpServersRpcHost): string {
    // `hooksRoot` carries the CLI config root (`--root`), which owns
    // `settings.json` next to `hooks.json`; older hosts fall back to workspace.
    return resolveHooksTrustRoot(host as unknown as HooksTrustRpcHost);
}

function requireRoot(host: McpServersRpcHost): string {
    const root = resolveMcpSettingsRoot(host);
    if (!root) {
        throw new Error('MCP settings root is not configured for this host.');
    }
    return root;
}

function applyServers(host: McpServersRpcHost, servers: any[]): AppliedServers {
    try {
        const result = host.runtime?.applyMcpServers?.(servers);
        if (result && typeof result === 'object') {
            return {
                applied: result.applied === true,
                added: Array.isArray(result.added) ? result.added : [],
                removed: Array.isArray(result.removed) ? result.removed : [],
                changed: Array.isArray(result.changed) ? result.changed : [],
                staticToolsChanged: result.staticToolsChanged === true,
                restartRequired: result.restartRequired === true
            };
        }
    } catch {
        // The config is already persisted; a failed live apply only means the
        // running process must be restarted to pick it up.
    }
    return { applied: false, added: [], removed: [], changed: [], staticToolsChanged: false, restartRequired: true };
}

/** Configured MCP servers (safe projection, no secrets). */
export function listMcpServersFromRpc(host: McpServersRpcHost): any {
    const root = resolveMcpSettingsRoot(host);
    return { servers: root ? listAgentMcpServers(root) : [], root };
}

/** Add or edit one server in `settings.json`, then apply it to the live runtime when possible. */
export function saveMcpServerFromRpc(host: McpServersRpcHost, params?: any): any {
    const root = requireRoot(host);
    const draft = (params?.server && typeof params.server === 'object' ? params.server : params) as AgentMcpServerDraft;
    const saved = saveAgentMcpServer(root, draft, { preserveAuth: params?.preserveAuth !== false });
    const applied = applyServers(host, saved.serversRaw);
    return {
        server: saved.server,
        servers: saved.servers,
        path: saved.path,
        created: saved.created,
        live: applied.applied,
        restartRequired: applied.restartRequired,
        added: applied.added,
        removed: applied.removed,
        changed: applied.changed
    };
}

/** Remove one server by id, then apply the remaining list to the live runtime. */
export function removeMcpServerFromRpc(host: McpServersRpcHost, params?: any): any {
    const root = requireRoot(host);
    const id = String(params?.id || '').trim();
    if (!id) {
        throw new AgentMcpSettingsError('invalidId');
    }
    const removed = removeAgentMcpServer(root, id);
    if (!removed.removed) {
        return { removed: false, servers: removed.servers, path: removed.path, live: true, restartRequired: false };
    }
    const applied = applyServers(host, removed.serversRaw);
    return {
        removed: true,
        servers: removed.servers,
        path: removed.path,
        live: applied.applied,
        restartRequired: applied.restartRequired,
        added: applied.added,
        removedIds: applied.removed,
        changed: applied.changed
    };
}

/** Drop live MCP client/tool caches so the next call reconnects. */
export function reconnectMcpServerFromRpc(host: McpServersRpcHost, params?: any): any {
    const id = params?.id === undefined || params?.id === null || params?.id === ''
        ? undefined
        : String(params.id).trim();
    const root = resolveMcpSettingsRoot(host);
    if (id && root && !listAgentMcpServers(root).some(server => server.id === id)) {
        throw new AgentMcpSettingsError('notFound');
    }
    if (typeof host.runtime?.reconnectMcpServer !== 'function') {
        throw new Error('MCP server runtime is not available in this process.');
    }
    const reconnected = host.runtime.reconnectMcpServer(id);
    return { id, reconnected };
}
