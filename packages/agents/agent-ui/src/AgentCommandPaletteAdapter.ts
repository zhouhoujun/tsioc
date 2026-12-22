/** Platform adapter for the shared command palette (Ctrl/Cmd+K). */
export interface AgentPaletteSession {
    id: string;
    title: string;
    projectId: string;
    pinned?: boolean;
    lastActiveAt?: number;
}

export interface AgentPaletteSearchMatch {
    sessionId: string;
    projectId: string;
    snippet: string;
    title?: string;
    count?: number;
    updatedAt?: number;
}

export interface AgentPaletteContentMatch {
    path: string;
    line: number;
    text: string;
}

export interface AgentPaletteSymbol {
    path: string;
    line: number;
    kind: string;
    name: string;
}

export interface AgentPaletteSearchOptions {
    signal?: AbortSignal;
}

/**
 * Platform-neutral palette data/navigation contract.
 * Web supplies catalog/workspace RPC + router/console actions; console/TUI hosts
 * can provide their own search and navigation implementations.
 */
export interface AgentCommandPaletteAdapter {
    listSessions(): Promise<AgentPaletteSession[]>;
    searchSessions(query: string, options?: AgentPaletteSearchOptions): Promise<AgentPaletteSearchMatch[]>;
    searchFiles(query: string, limit: number, options?: AgentPaletteSearchOptions): Promise<string[]>;
    searchContent(query: string, limit: number, options?: AgentPaletteSearchOptions): Promise<AgentPaletteContentMatch[]>;
    searchSymbols(query: string, limit: number, options?: AgentPaletteSearchOptions): Promise<AgentPaletteSymbol[]>;
    route(projectId: string, sessionId: string): string;
    openUrl(url: string): void;
    runCommand(command: string): Promise<void> | void;
    hasSessionRoute(): boolean;
    openFile(file: string, line?: number): void;
    createSession(): Promise<void> | void;
    goHome(): void;
    copySessionValue?(kind: 'session-id' | 'project-id'): boolean;
    navigateMessage?(direction: -1 | 1): void;
    showToast?(message: string): void;
}
