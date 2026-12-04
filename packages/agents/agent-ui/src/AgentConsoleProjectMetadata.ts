/** Project/workspace metadata shared by the Web and TUI adapters. */
export interface AgentConsoleProjectMetadata {
    name?: string;
    color?: string;
    icon?: string;
    startup?: string;
}

export interface AgentConsoleWorkspaceInfo {
    workspace: string;
    git: { available: boolean; branch?: string; modified: number };
    metadata: AgentConsoleProjectMetadata;
}

export function sanitizeAgentConsoleProjectMetadata(value: unknown): AgentConsoleProjectMetadata {
    const input = value && typeof value === 'object' ? value as any : {};
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, 120) : undefined;
    const color = typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color.trim()) ? input.color.trim().toLowerCase() : undefined;
    const icon = typeof input.icon === 'string' ? input.icon.trim().slice(0, 120) : undefined;
    const startup = typeof input.startup === 'string' ? input.startup.slice(0, 32 * 1024) : undefined;
    return {
        ...(name ? { name } : {}), ...(color ? { color } : {}),
        ...(icon ? { icon } : {}), ...(startup ? { startup } : {})
    };
}
