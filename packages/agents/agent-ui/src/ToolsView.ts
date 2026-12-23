import { summarizeAgentToolSchemaBudget, type AgentToolSchemaBudget } from '@tsdi/agent';

/** Estimate the prompt cost of the active tool catalog (4 chars ≈ 1 token). */
export function summarizeToolSchema(definitions: any[]): { count: number; chars: number; estimatedTokens: number } {
    const budget = summarizeAgentToolSchemaBudget(definitions);
    return { count: budget.count, chars: budget.chars, estimatedTokens: budget.estimatedTokens };
}

export interface ToolsRefreshHost {
    state: any;
    appRpc?: any;
    toolRegistry?: any;
    loadTools(sessionId: string): Promise<any[]>;
    /** Model-facing budget reported by the registry/gateway (counts compacted schemas). */
    loadToolBudget?(sessionId: string): Promise<Partial<AgentToolSchemaBudget> | undefined>;
}

export async function refreshTools(host: ToolsRefreshHost, sessionId = host.state.sessionId): Promise<void> {
    const [definitions, budget] = await Promise.all([
        host.loadTools(sessionId),
        host.loadToolBudget ? host.loadToolBudget(sessionId).catch(() => undefined) : Promise.resolve(undefined)
    ]);
    if (sessionId === host.state.sessionId) {
        const chars = Number(budget?.chars);
        const usable = budget && typeof budget === 'object' && Number.isFinite(chars) && chars >= 0;
        host.state.toolSchemaReport = usable
            ? {
                total: Number(budget?.total) || definitions.length,
                count: Number(budget?.count) || 0,
                compacted: Number(budget?.compacted) || 0,
                chars,
                estimatedTokens: Number(budget?.estimatedTokens) || Math.ceil(chars / 4)
            }
            : summarizeAgentToolSchemaBudget(definitions, { total: definitions.length });
    }
    if (!definitions.length) {
        if (sessionId === host.state.sessionId) {
            host.state.setTools([]);
        }
        return;
    }
    const tools = await Promise.all(definitions.map(async (def: any) => {
        const active = host.appRpc
            ? def.activation?.activated ?? true
            : host.toolRegistry && typeof host.toolRegistry.isToolActive === 'function'
            ? await host.toolRegistry.isToolActive(sessionId, def.name)
            : def.activation?.activated ?? true;
        return host.state.toToolItem(def, active);
    }));
    tools.sort((a: any, b: any) => a.name.localeCompare(b.name));
    if (sessionId !== host.state.sessionId) {
        return;
    }
    host.state.setTools(tools);
}
