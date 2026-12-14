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

/**
 * Lifecycle hooks come from `hooks.list` (runtime summary) and
 * `hooks.trust.list` (declared `hooks.json` entries with trust state). The
 * detail overlay merges both; the settings card shows the same data as rows so
 * the browser no longer needs the terminal overlay to see them.
 */
export async function readSettingsHooks(
    host: AgentConsoleSettingsHookSource
): Promise<AgentConsoleSettingsHook[]> {
    let summary: any[] = [];
    let trust: any[] = [];
    if (host.appRpc) {
        const [listed, trusted] = await Promise.all([
            host.appRpc.request('hooks.list', {}, host.rpcRequestContext?.()).catch(() => null),
            host.appRpc.request('hooks.trust.list', {}, host.rpcRequestContext?.()).catch(() => null)
        ]);
        summary = hooksFrom(listed);
        trust = hooksFrom(trusted);
    }
    if (!summary.length) {
        summary = host.runtime?.getHookSummary?.() ?? [];
    }
    const rows: AgentConsoleSettingsHook[] = [];
    const declaredStages = new Set<string>();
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
