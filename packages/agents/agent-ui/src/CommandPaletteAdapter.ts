/** Platform adapter for the shared command palette (Ctrl/Cmd+K). */
export interface PaletteSession {
    id: string;
    title: string;
    projectId: string;
    pinned?: boolean;
    lastActiveAt?: number;
}

export interface PaletteSearchMatch {
    sessionId: string;
    projectId: string;
    snippet: string;
    title?: string;
    count?: number;
    updatedAt?: number;
}

export interface PaletteContentMatch {
    path: string;
    line: number;
    text: string;
}

export interface PaletteSymbol {
    path: string;
    line: number;
    kind: string;
    name: string;
}

export interface PaletteSearchOptions {
    signal?: AbortSignal;
}

/**
 * Platform-neutral palette data/navigation contract.
 * Web supplies catalog/workspace RPC + router/console actions; console/TUI hosts
 * can provide their own search and navigation implementations.
 */
export interface CommandPaletteAdapter {
    listSessions(): Promise<PaletteSession[]>;
    searchSessions(query: string, options?: PaletteSearchOptions): Promise<PaletteSearchMatch[]>;
    searchFiles(query: string, limit: number, options?: PaletteSearchOptions): Promise<string[]>;
    searchContent(query: string, limit: number, options?: PaletteSearchOptions): Promise<PaletteContentMatch[]>;
    searchSymbols(query: string, limit: number, options?: PaletteSearchOptions): Promise<PaletteSymbol[]>;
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
