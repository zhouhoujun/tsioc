import { InjectToken } from '@tsdi/ioc';

/** One subdirectory returned by the workspace directory browser. */
export interface DirectoryEntry {
    name: string;
    /** Path relative to the root, using `/` separators. */
    path: string;
}

export interface DirectoryBrowseResult {
    root: string;
    /** Path relative to the root; empty at the root. */
    path: string;
    entries: DirectoryEntry[];
}

/**
 * Platform-neutral workspace directory browser contract.
 *
 * Web supplies the gateway RPC implementation; console/TUI hosts can supply
 * their own workspace filesystem implementation through the same token.
 */
export interface DirectoryBrowser {
    roots(): Promise<string[]>;
    browse(root: string, path?: string): Promise<DirectoryBrowseResult>;
    addRoot(path: string): Promise<string[]>;
    removeRoot(root: string): Promise<string[]>;
}

export const DIRECTORY_BROWSER = new InjectToken<DirectoryBrowser>('DIRECTORY_BROWSER');
