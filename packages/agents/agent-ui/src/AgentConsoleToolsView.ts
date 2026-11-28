/** Estimate the prompt cost of the active tool catalog (4 chars ≈ 1 token). */
export function summarizeToolSchema(definitions: any[]): { count: number; chars: number; estimatedTokens: number } {
    const list = Array.isArray(definitions) ? definitions : [];
    const chars = list.reduce((sum, definition) => {
        try {
            return sum + JSON.stringify({
                name: definition?.name,
                description: definition?.description,
                inputSchema: definition?.inputSchema,
                outputSchema: definition?.outputSchema,
                toolset: definition?.toolset,
                source: definition?.source
            }).length;
        } catch {
            return sum;
        }
    }, 0);
    return { count: list.length, chars, estimatedTokens: Math.ceil(chars / 4) };
}

export interface ToolsRefreshHost {
    state: any;
    appRpc?: any;
    toolRegistry?: any;
    loadTools(sessionId: string): Promise<any[]>;
}

export async function refreshTools(host: ToolsRefreshHost, sessionId = host.state.sessionId): Promise<void> {
    const definitions = await host.loadTools(sessionId);
    if (sessionId === host.state.sessionId) {
        host.state.toolSchemaReport = summarizeToolSchema(definitions);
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
