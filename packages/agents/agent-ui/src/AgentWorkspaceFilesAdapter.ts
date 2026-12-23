import { InjectToken, type Type } from '@tsdi/ioc';

/** One entry returned by the workspace directory listing. */
export interface AgentWorkspaceEntry {
    name: string;
    kind: 'file' | 'directory' | 'other';
}

/** One workspace file read through the host filesystem adapter. */
export interface AgentWorkspaceFile {
    path: string;
    content: string;
    binary: boolean;
    truncated: boolean;
    size: number;
    updatedAt: number;
}

/** One changed file in the workspace diff view. */
export interface AgentWorkspaceChange {
    path: string;
    status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
    additions: number;
    deletions: number;
    diff: string;
}

/** Worktree diff returned by the host. */
export interface AgentWorkspaceDiff {
    available: boolean;
    staged: boolean;
    files: AgentWorkspaceChange[];
    text: string;
}

/** One soft-deleted workspace entry shown in the trash view. */
export interface AgentWorkspaceTrashEntry {
    id: string;
    name: string;
    originalPath: string;
    kind: 'file' | 'directory';
    deletedAt: number;
}

/** Persisted editor tab selection for one workspace root. */
export interface AgentWorkspaceEditorTabsState {
    openPaths: string[];
    activePath: string;
}

/** Pending file reveal request queued by a host console command. */
export interface AgentWorkspacePendingFile {
    path: string;
    line: number;
}

/**
 * Platform-neutral workspace files data/layout adapter.
 *
 * Web supplies gateway RPC + CodeMirror components + browser prefs; console/TUI
 * hosts can bind the same shared component to their local workspace service and
 * text editor/preview components.
 */
export interface AgentWorkspaceFilesAdapter {
    /** Default workspace when the host does not pass `workspacePath`. */
    readonly workspace?: string;
    /** Optional platform editor/preview components rendered by the shared view. */
    readonly editorComponent?: Type<any>;
    readonly previewComponent?: Type<any>;
    text(key: string, params?: Record<string, unknown>): string;
    relativeTime(timestamp: number): string;
    list(directory: string): Promise<AgentWorkspaceEntry[]>;
    read(path: string): Promise<AgentWorkspaceFile>;
    write(path: string, content: string, expectedMtimeMs?: number): Promise<void>;
    create(path: string): Promise<void>;
    mkdir(path: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    remove(path: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    trash(): Promise<AgentWorkspaceTrashEntry[]>;
    restoreTrash(id: string): Promise<void>;
    purgeTrash(id?: string): Promise<void>;
    diff(staged: boolean): Promise<AgentWorkspaceDiff>;
    revertHunk(path: string, hunk: string): Promise<void>;
    stageHunk(path: string, hunk: string): Promise<void>;
    unstageHunk(path: string, hunk: string): Promise<void>;
    stageFile(path: string): Promise<void>;
    unstageFile(path: string): Promise<void>;
    commit(message: string): Promise<{ hash: string; summary: string }>;
    search?(query: string, limit?: number): Promise<string[]>;
    loadEditorTabs?(root: string): Promise<AgentWorkspaceEditorTabsState | undefined>;
    saveEditorTabs?(root: string, state: AgentWorkspaceEditorTabsState): Promise<void>;
    /** Register a console file-open handler; returns a cleanup callback. */
    onFileOpenRequest?(handler: (path: string, line?: number) => void): (() => void) | void;
    takePendingFileRequest?(): AgentWorkspacePendingFile | undefined;
    openDiff?(): void;
    close?(): void;
}

export const AGENT_WORKSPACE_FILES_ADAPTER = new InjectToken<AgentWorkspaceFilesAdapter>('AGENT_WORKSPACE_FILES_ADAPTER');
