import { InjectToken, type Type } from '@tsdi/ioc';

/** One entry returned by the workspace directory listing. */
export interface WorkspaceEntry {
    name: string;
    kind: 'file' | 'directory' | 'other';
}

/** One workspace file read through the host filesystem adapter. */
export interface WorkspaceFile {
    path: string;
    content: string;
    binary: boolean;
    truncated: boolean;
    size: number;
    updatedAt: number;
}

/** One changed file in the workspace diff view. */
export interface WorkspaceChange {
    path: string;
    status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
    additions: number;
    deletions: number;
    diff: string;
}

/** Worktree diff returned by the host. */
export interface WorkspaceDiff {
    available: boolean;
    staged: boolean;
    files: WorkspaceChange[];
    text: string;
}

/** One soft-deleted workspace entry shown in the trash view. */
export interface WorkspaceTrashEntry {
    id: string;
    name: string;
    originalPath: string;
    kind: 'file' | 'directory';
    deletedAt: number;
}

/** Persisted editor tab selection for one workspace root. */
export interface WorkspaceEditorTabsState {
    openPaths: string[];
    activePath: string;
}

/** Pending file reveal request queued by a host console command. */
export interface WorkspacePendingFile {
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
export interface WorkspaceFilesAdapter {
    /** Default workspace when the host does not pass `workspacePath`. */
    readonly workspace?: string;
    /** Optional platform editor/preview components rendered by the shared view. */
    readonly editorComponent?: Type<any>;
    readonly previewComponent?: Type<any>;
    text(key: string, params?: Record<string, unknown>): string;
    relativeTime(timestamp: number): string;
    list(directory: string): Promise<WorkspaceEntry[]>;
    read(path: string): Promise<WorkspaceFile>;
    write(path: string, content: string, expectedMtimeMs?: number): Promise<void>;
    create(path: string): Promise<void>;
    mkdir(path: string): Promise<void>;
    rename(from: string, to: string): Promise<void>;
    remove(path: string): Promise<void>;
    move(from: string, to: string): Promise<void>;
    trash(): Promise<WorkspaceTrashEntry[]>;
    restoreTrash(id: string): Promise<void>;
    purgeTrash(id?: string): Promise<void>;
    diff(staged: boolean): Promise<WorkspaceDiff>;
    revertHunk(path: string, hunk: string): Promise<void>;
    stageHunk(path: string, hunk: string): Promise<void>;
    unstageHunk(path: string, hunk: string): Promise<void>;
    stageFile(path: string): Promise<void>;
    unstageFile(path: string): Promise<void>;
    commit(message: string): Promise<{ hash: string; summary: string }>;
    search?(query: string, limit?: number): Promise<string[]>;
    loadEditorTabs?(root: string): Promise<WorkspaceEditorTabsState | undefined>;
    saveEditorTabs?(root: string, state: WorkspaceEditorTabsState): Promise<void>;
    /** Register a console file-open handler; returns a cleanup callback. */
    onFileOpenRequest?(handler: (path: string, line?: number) => void): (() => void) | void;
    takePendingFileRequest?(): WorkspacePendingFile | undefined;
    openDiff?(): void;
    close?(): void;
}

export const WORKSPACE_FILES_ADAPTER = new InjectToken<WorkspaceFilesAdapter>('WORKSPACE_FILES_ADAPTER');
