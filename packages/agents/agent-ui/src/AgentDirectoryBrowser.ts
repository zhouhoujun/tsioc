import { InjectToken } from '@tsdi/ioc';

/** One subdirectory returned by the workspace directory browser. */
export interface AgentDirectoryEntry {
    name: string;
    /** Path relative to the root, using `/` separators. */
    path: string;
}

export interface AgentDirectoryBrowseResult {
    root: string;
    /** Path relative to the root; empty at the root. */
    path: string;
    entries: AgentDirectoryEntry[];
}

/**
 * Platform-neutral workspace directory browser contract.
 *
 * Web supplies the gateway RPC implementation; console/TUI hosts can supply
 * their own workspace filesystem implementation through the same token.
 */
export interface AgentDirectoryBrowser {
    roots(): Promise<string[]>;
    browse(root: string, path?: string): Promise<AgentDirectoryBrowseResult>;
    addRoot(path: string): Promise<string[]>;
    removeRoot(root: string): Promise<string[]>;
}

export const AGENT_DIRECTORY_BROWSER = new InjectToken<AgentDirectoryBrowser>('AGENT_DIRECTORY_BROWSER');
