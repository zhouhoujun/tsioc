/** One deferred toolset row for the settings card and `/tools compact`. */
export interface AgentConsoleSettingsToolCompactionRow {
    toolset: string;
    count: number;
    compacted: boolean;
}

/** One deferred tool row for per-tool schema compaction switches. */
export interface AgentConsoleSettingsToolCompactionToolRow {
    name: string;
    toolset: string;
    compacted: boolean;
    /** Controlled by the toolset/global switch and not individually toggleable. */
    locked: boolean;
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

/** Individual tools configured for schema compaction (MCP is implicit by default). */
export function readCompactTools(options: any): string[] {
    return sanitizeCompactToolsets(options?.tools?.compactTools);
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

/** Deferred non-MCP tools with their individual compaction state. */
export function buildSettingsToolCompactionToolRows(options: any, tools: any[]): AgentConsoleSettingsToolCompactionToolRow[] {
    const entries = new Map<string, string>();
    for (const tool of Array.isArray(tools) ? tools : []) {
        if (String(tool?.activationKind || '') !== 'deferred') continue;
        const toolset = String(tool?.toolset || '').trim();
        const name = String(tool?.name || '').trim();
        if (!name || !toolset || toolset === 'mcp') continue;
        entries.set(name, toolset);
    }
    for (const name of readCompactTools(options)) {
        if (!entries.has(name)) entries.set(name, '');
    }
    const defer = options?.tools?.deferToolSchemas;
    const individual = readCompactTools(options);
    return Array.from(entries.entries())
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([name, toolset]) => {
            const toolsetCompacted = !!toolset && isToolsetCompacted(options, toolset);
            const compacted = defer === true ? true : defer === false ? false : toolsetCompacted || individual.includes(name);
            return {
                name,
                toolset,
                compacted,
                locked: defer === true || defer === false || toolsetCompacted
            };
        });
}

/** Rebuild the settings-page compaction rows from the current options/tool list. */
export function syncSettingsToolCompaction(state: any, options: any): void {
    if (!state) return;
    state.settingsToolCompaction = buildSettingsToolCompactionRows(options, state.tools);
    state.settingsToolCompactionTools = buildSettingsToolCompactionToolRows(options, state.tools);
}

/**
 * Toggle one toolset's schema compaction: update runtime options immediately,
 * persist to the workspace console settings (and the gateway when attached),
 * refresh the tool catalog/budget and the settings card.
 */
export async function applySettingsToolCompaction(
    host: AgentConsoleToolCompactionHost,
    target: string,
    compacted: boolean,
    kind: 'toolset' | 'tool' = 'toolset'
): Promise<string[]> {
    const name = String(target || '').trim();
    const field = kind === 'tool' ? 'compactTools' : 'compactToolsets';
    const reader = kind === 'tool' ? readCompactTools : readCompactToolsets;
    if (!name) {
        return reader(host.options);
    }
    const current = reader(host.options);
    const next = compacted ? Array.from(new Set([...current, name])) : current.filter(item => item !== name);
    host.options.tools = { ...(host.options.tools || {}), [field]: next };
    if (host.appRpc) {
        await host.appRpc.request('settings.ui.set', { [field]: next }, host.rpcRequestContext?.()).catch(() => undefined);
    }
    await host.persistSettings?.({ [field]: next });
    await host.refreshTools?.();
    syncSettingsToolCompaction(host.state, host.options);
    return next;
}
