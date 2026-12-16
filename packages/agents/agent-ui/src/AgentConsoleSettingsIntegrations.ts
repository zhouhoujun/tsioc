/** Read-only projection of an installed plugin for the settings page. */
export interface AgentConsoleSettingsPlugin {
    id: string;
    name: string;
    description: string;
    scope: string;
}

/** Read-only projection of an installed skill for the settings page. */
export interface AgentConsoleSettingsSkill {
    id: string;
    summary: string;
}

export interface AgentConsoleSettingsIntegrationSource {
    invokeTool?(name: string, input: any): Promise<any>;
}

/** Read-only projection of a lifecycle hook (declared or runtime-registered). */
export interface AgentConsoleSettingsHook {
    id: string;
    stage: string;
    detail: string;
    /** `true`/`false` for declared hooks with trust state; `null` when unknown. */
    trusted: boolean | null;
    /** Declared hook name (falls back to the target when unnamed). */
    name?: string;
    /** Position in the `hooks.json` stage list; absent for runtime-only hooks. */
    index?: number;
    /** Declared transport (`command` when the file omits it). */
    type?: string;
    /** Editable target of the declared transport (command/url/tool/prompt/agent). */
    target?: string;
    timeoutMs?: number;
    args?: string[];
    cwd?: string;
    method?: 'GET' | 'POST';
    server?: string;
    /** `true` when the row can be edited/removed through `hooks.declaration.*`. */
    declared?: boolean;
}

export interface AgentConsoleSettingsHookSource {
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    runtime?: { getHookSummary?(): Array<{ stage: string; commands: string[]; functions: string[] }> } | null;
    rpcRequestContext?(): any;
}

function hooksFrom(value: any): any[] {
    if (Array.isArray(value)) return value;
    if (Array.isArray(value?.hooks)) return value.hooks;
    return [];
}

/** Target field of a declared transport, used by the inline editor. */
export function hookDeclarationTarget(entry: any): string {
    const type = String(entry?.type || 'command').trim() || 'command';
    const value = type === 'http' ? entry?.url
        : type === 'mcp' ? entry?.tool
            : type === 'prompt' ? entry?.prompt
                : type === 'subagent' ? entry?.agent
                    : entry?.command;
    return String(value || '').trim();
}

/**
 * Lifecycle hooks come from `hooks.declaration.list` (editable `hooks.json`
 * rows with stable positions and trust state), falling back to
 * `hooks.trust.list` when a host predates it. `hooks.list` adds the
 * runtime-registered hooks that are not declared in the file. The detail
 * overlay merges the same sources; the settings card shows the rows so the
 * browser can edit declarations without the terminal overlay.
 */
export interface AgentConsoleSettingsMcpServer {
    id: string;
    title?: string;
    transport: 'http' | 'stdio';
    /** URL for remote servers, `<command> <args…>` for stdio servers. */
    target: string;
    auth: 'none' | 'bearer' | 'oauth';
    /** OAuth token present in the config root's credential store. */
    authenticated: boolean;
    allowedTools: string[];
    /** Server declares static `tools` registered as `mcp.<id>.<tool>` at startup. */
    hasStaticTools?: boolean;
    cwd?: string;
    timeoutMs?: number;
    autoReconnect?: boolean;
    reconnectMaxAttempts?: number;
    reconnectBackoffBaseMs?: number;
    reconnectBackoffMaxMs?: number;
}

export interface AgentConsoleSettingsMcpServerSource {
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    rpcRequestContext?(): any;
}

/**
 * Configured MCP servers come from the gateway (`mcp.server.list`), a safe
 * projection without bearer tokens/headers/env. Older hosts without the RPC
 * render an empty list; the card then points at the CLI.
 */
export async function readSettingsMcpServers(
    host: AgentConsoleSettingsMcpServerSource
): Promise<AgentConsoleSettingsMcpServer[]> {
    if (!host.appRpc) {
        return [];
    }
    const listed = await host.appRpc.request('mcp.server.list', {}, host.rpcRequestContext?.()).catch(() => null);
    const servers = Array.isArray(listed?.servers) ? listed.servers : [];
    return (servers as any[])
        .map((server: any): AgentConsoleSettingsMcpServer => ({
            id: String(server?.id || '').trim(),
            ...(String(server?.title || '').trim() ? { title: String(server.title).trim() } : {}),
            transport: server?.transport === 'http' ? 'http' : 'stdio',
            target: String(server?.target || server?.url || server?.command || '').trim(),
            auth: server?.auth === 'bearer' || server?.auth === 'oauth' ? server.auth : 'none',
            authenticated: server?.authenticated === true,
            allowedTools: Array.isArray(server?.allowedTools) ? server.allowedTools.map(String) : [],
            ...(server?.hasStaticTools === true ? { hasStaticTools: true } : {}),
            ...(typeof server?.cwd === 'string' && server.cwd.trim() ? { cwd: server.cwd.trim() } : {}),
            ...(typeof server?.timeoutMs === 'number' ? { timeoutMs: server.timeoutMs } : {}),
            ...(typeof server?.autoReconnect === 'boolean' ? { autoReconnect: server.autoReconnect } : {}),
            ...(typeof server?.reconnectMaxAttempts === 'number' ? { reconnectMaxAttempts: server.reconnectMaxAttempts } : {}),
            ...(typeof server?.reconnectBackoffBaseMs === 'number' ? { reconnectBackoffBaseMs: server.reconnectBackoffBaseMs } : {}),
            ...(typeof server?.reconnectBackoffMaxMs === 'number' ? { reconnectBackoffMaxMs: server.reconnectBackoffMaxMs } : {})
        }))
        .filter((server: AgentConsoleSettingsMcpServer) => !!server.id);
}

export async function readSettingsHooks(
    host: AgentConsoleSettingsHookSource
): Promise<AgentConsoleSettingsHook[]> {
    let summary: any[] = [];
    let trust: any[] = [];
    let declarations: any[] = [];
    if (host.appRpc) {
        const [listed, trusted, declared] = await Promise.all([
            host.appRpc.request('hooks.list', {}, host.rpcRequestContext?.()).catch(() => null),
            host.appRpc.request('hooks.trust.list', {}, host.rpcRequestContext?.()).catch(() => null),
            host.appRpc.request('hooks.declaration.list', {}, host.rpcRequestContext?.()).catch(() => null)
        ]);
        summary = hooksFrom(listed);
        trust = hooksFrom(trusted);
        declarations = hooksFrom(declared);
    }
    if (!summary.length) {
        summary = host.runtime?.getHookSummary?.() ?? [];
    }
    const rows: AgentConsoleSettingsHook[] = [];
    const declaredStages = new Set<string>();
    for (const entry of declarations) {
        const stage = String(entry?.stage || '').trim();
        if (!stage) continue;
        declaredStages.add(stage);
        const index = Number.isInteger(entry?.index) ? Number(entry.index) : 0;
        const target = hookDeclarationTarget(entry);
        const name = String(entry?.name || '').trim();
        rows.push({
            id: `decl:${stage}:${index}`,
            stage,
            detail: name || target,
            trusted: entry?.trusted === true,
            ...(name ? { name } : {}),
            index,
            type: String(entry?.type || 'command'),
            target,
            ...(typeof entry?.timeoutMs === 'number' ? { timeoutMs: entry.timeoutMs } : {}),
            ...(Array.isArray(entry?.args) && entry.args.length ? { args: entry.args.map(String) } : {}),
            ...(String(entry?.cwd || '').trim() ? { cwd: String(entry.cwd).trim() } : {}),
            ...(entry?.method === 'GET' || entry?.method === 'POST' ? { method: entry.method } : {}),
            ...(String(entry?.server || '').trim() ? { server: String(entry.server).trim() } : {}),
            declared: true
        });
    }
    if (!declarations.length) {
        trust.forEach((entry, index) => {
            const stage = String(entry?.stage || '').trim();
            if (!stage) return;
            declaredStages.add(stage);
            rows.push({
                id: `trust:${stage}:${index}`,
                stage,
                detail: String(entry?.name || '').trim(),
                trusted: entry?.trusted === true
            });
        });
    }
    for (const entry of summary) {
        const stage = String(entry?.stage || '').trim();
        if (!stage || declaredStages.has(stage)) continue;
        const commands: string[] = Array.isArray(entry?.commands) ? entry.commands.map(String) : [];
        const functions: string[] = Array.isArray(entry?.functions) ? entry.functions.map(String) : [];
        const parts: string[] = [];
        if (commands.length) parts.push(`cmd: ${commands.join('; ')}`);
        if (functions.length) parts.push(`fn: ${functions.join(', ')}`);
        if (!parts.length) continue;
        rows.push({ id: `runtime:${stage}`, stage, detail: parts.join('  '), trusted: null });
    }
    return rows;
}

/**
 * Plugins are owned by the `plugins` tool (same call `manageAgentConsolePlugins`
 * uses); the page renders them read-only and keeps the picker for actions.
 */
export async function readSettingsPlugins(
    host: AgentConsoleSettingsIntegrationSource
): Promise<AgentConsoleSettingsPlugin[]> {
    if (!host.invokeTool) {
        return [];
    }
    const listed = await host.invokeTool('plugins', { action: 'list' }).catch(() => undefined);
    const plugins: any[] = Array.isArray(listed?.plugins) ? listed.plugins : [];
    return plugins
        .map(plugin => ({
            id: String(plugin?.id || plugin?.manifest?.name || '').trim(),
            name: String(plugin?.manifest?.name || plugin?.id || '').trim(),
            description: String(plugin?.manifest?.description || '').trim(),
            scope: String(plugin?.scope || '').trim()
        }))
        .filter(plugin => !!plugin.id || !!plugin.name);
}

/** Skills come from the shared `skill_list` tool. */
export async function readSettingsSkills(
    host: AgentConsoleSettingsIntegrationSource
): Promise<AgentConsoleSettingsSkill[]> {
    if (!host.invokeTool) {
        return [];
    }
    const listed = await host.invokeTool('skill_list', {}).catch(() => undefined);
    const skills: any[] = Array.isArray(listed?.skills) ? listed.skills : [];
    return skills
        .map(skill => ({
            id: String(skill?.id || '').trim(),
            summary: String(skill?.summary || '').trim()
        }))
        .filter(skill => !!skill.id);
}
