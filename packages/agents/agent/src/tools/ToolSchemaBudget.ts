/**
 * Prompt-cost accounting for the model-facing tool catalog.
 *
 * Kept node-free (and exported through `web-entry`) so the terminal, the
 * gateway and the browser `/tools budget` view measure the same payload.
 */
export interface AgentToolSchemaBudget {
    /** Tools registered for the session (listed by `/tools`). */
    total: number;
    /** Definitions actually sent to the model in this session's request. */
    count: number;
    /** Callable deferred tools whose input schema is omitted and served by `tool_search`. */
    compacted: number;
    chars: number;
    estimatedTokens: number;
}

/**
 * Estimate the prompt cost of the given definitions (4 chars ≈ 1 token).
 * `total`/`compacted` come from the registry when the caller has visibility
 * beyond the model-facing definition list.
 */
export function summarizeAgentToolSchemaBudget(
    definitions: any[],
    options?: { total?: number; compacted?: number }
): AgentToolSchemaBudget {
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
    const count = list.length;
    return {
        total: Math.max(Number(options?.total) || 0, count),
        count,
        compacted: Math.max(0, Number(options?.compacted) || 0),
        chars,
        estimatedTokens: Math.ceil(chars / 4)
    };
}
