/** One deferred toolset row for the settings card and `/tools compact`. */
export interface AgentConsoleSettingsToolCompactionRow {
    toolset: string;
    count: number;
    compacted: boolean;
}

/** Host surface needed to change and persist per-toolset schema compaction. */
export interface AgentConsoleToolCompactionHost {
    options: any;
    state?: any;
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    rpcRequestContext?(): any;
    persistSettings?(patch: Record<string, any>): Promise<void> | void;
    refreshTools?(): Promise<void>;
}

/** Trim/dedupe per-toolset compaction names (bounded, mirrors the gateway). */
export function sanitizeCompactToolsets(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const seen = new Set<string>();
    const names: string[] = [];
    for (const item of value) {
        const name = typeof item === 'string' ? item.trim() : '';
        if (!name || seen.has(name)) continue;
        seen.add(name);
        names.push(name);
        if (names.length >= 50) break;
    }
    return names;
}

/** Extra toolsets configured for schema compaction (MCP is implicit by default). */
export function readCompactToolsets(options: any): string[] {
    return sanitizeCompactToolsets(options?.tools?.compactToolsets);
}

/** Whether a deferred tool from this toolset loses its input schema in model requests. */
export function isToolsetCompacted(options: any, toolset: string): boolean {
    const defer = options?.tools?.deferToolSchemas;
    if (defer === true) return true;
    if (defer === false) return false;
    return toolset === 'mcp' || readCompactToolsets(options).includes(toolset);
}

/**
 * Deferred non-MCP toolsets present in the tool list (plus any already
 * configured toolset), with their compaction state. MCP is implicit and is
 * not offered as a switch.
 */
export function buildSettingsToolCompactionRows(options: any, tools: any[]): AgentConsoleSettingsToolCompactionRow[] {
    const counts = new Map<string, number>();
    for (const tool of Array.isArray(tools) ? tools : []) {
        if (String(tool?.activationKind || '') !== 'deferred') continue;
        const toolset = String(tool?.toolset || '').trim();
        if (!toolset || toolset === 'mcp') continue;
        counts.set(toolset, (counts.get(toolset) || 0) + 1);
    }
    for (const toolset of readCompactToolsets(options)) {
        if (toolset !== 'mcp' && !counts.has(toolset)) {
            counts.set(toolset, 0);
        }
    }
    return Array.from(counts.entries())
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([toolset, count]) => ({ toolset, count, compacted: isToolsetCompacted(options, toolset) }));
}

/** Rebuild the settings-page compaction rows from the current options/tool list. */
export function syncSettingsToolCompaction(state: any, options: any): void {
    if (!state) return;
    state.settingsToolCompaction = buildSettingsToolCompactionRows(options, state.tools);
}

/**
 * Toggle one toolset's schema compaction: update runtime options immediately,
 * persist to the workspace console settings (and the gateway when attached),
 * refresh the tool catalog/budget and the settings card.
 */
export async function applySettingsToolCompaction(
    host: AgentConsoleToolCompactionHost,
    toolset: string,
    compacted: boolean
): Promise<string[]> {
    const name = String(toolset || '').trim();
    if (!name) {
        return readCompactToolsets(host.options);
    }
    const current = readCompactToolsets(host.options);
    const next = compacted ? Array.from(new Set([...current, name])) : current.filter(item => item !== name);
    host.options.tools = { ...(host.options.tools || {}), compactToolsets: next };
    if (host.appRpc) {
        await host.appRpc.request('settings.ui.set', { compactToolsets: next }, host.rpcRequestContext?.()).catch(() => undefined);
    }
    await host.persistSettings?.({ compactToolsets: next });
    await host.refreshTools?.();
    syncSettingsToolCompaction(host.state, host.options);
    return next;
}
