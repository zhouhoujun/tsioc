import { Inject, Injectable } from '@tsdi/ioc';
import { WEB_CONFIG, WebConfig } from './web-config';
import { map, type Observable } from 'rxjs';
import { observeWebRpc, requestWebRpc, type WebRequestOptions } from './agent-web-client';
import { sanitizeProjectMetadata, type WorkspaceInfo } from '../src/ProjectMetadata';
import type { WorkspaceChange, WorkspaceDiff, WorkspaceEntry, WorkspaceFile, WorkspaceTrashEntry } from '../src/WorkspaceFilesAdapter';

export type WebWorkspaceEntry = WorkspaceEntry;

/** One directory returned by the workspace picker's root browser. */
export interface WebWorkspaceDirectory {
    name: string;
    /** Path relative to the root, using `/` separators. */
    path: string;
}

export interface WebWorkspaceBrowse {
    root: string;
    /** Path relative to the root; empty at the root. */
    path: string;
    entries: WebWorkspaceDirectory[];
}

export type WebWorkspaceFile = WorkspaceFile;

export type WebWorkspaceChange = WorkspaceChange;

export interface WebWorkspaceContentMatch {
    path: string;
    line: number;
    text: string;
}

export interface WebWorkspaceSymbol {
    path: string;
    line: number;
    kind: string;
    name: string;
}

export type WebWorkspaceDiff = WorkspaceDiff;

export type WebWorkspaceInfo = WorkspaceInfo;

export type WebWorkspaceTrashEntry = WorkspaceTrashEntry;

export interface WebTerminalResult {
    stdout: string;
    stderr: string;
    exitCode: number;
    timedOut: boolean;
    cwd: string;
}

const IGNORED_DIRECTORIES = new Set(['.tsdi-agent', '.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.turbo']);

/** Directories first, then a case-insensitive natural name order. */
export function compareWorkspaceEntries(a: WebWorkspaceEntry, b: WebWorkspaceEntry): number {
    const aDirectory = a.kind === 'directory' ? 0 : 1;
    const bDirectory = b.kind === 'directory' ? 0 : 1;
    if (aDirectory !== bDirectory) {
        return aDirectory - bDirectory;
    }
    const ordered = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    if (ordered !== 0) {
        return ordered;
    }
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
}

function normalizeWebWorkspaceInfo(result: any): WebWorkspaceInfo {
    return {
        workspace: String(result?.workspace || ''),
        git: {
            available: result?.git?.available === true,
            branch: result?.git?.branch ? String(result.git.branch) : undefined,
            modified: Number(result?.git?.modified || 0)
        },
        metadata: sanitizeProjectMetadata(result?.metadata)
    };
}

/** Browser workspace filesystem access through the gateway RPC. */
@Injectable()
export class WebWorkspaceService {
    constructor(@Inject(WEB_CONFIG) private readonly config: WebConfig) { }

    async list(directory: string): Promise<WebWorkspaceEntry[]> {
        const entries = await this.rpc('workspace.list', { path: directory });
        return (Array.isArray(entries) ? entries : [])
            .map((entry: any): WebWorkspaceEntry => ({
                name: String(entry?.name || ''),
                kind: entry?.kind === 'directory' ? 'directory' : entry?.kind === 'file' ? 'file' : 'other'
            }))
            .filter((entry: WebWorkspaceEntry) => !!entry.name && !(entry.kind === 'directory' && IGNORED_DIRECTORIES.has(entry.name)))
            .sort(compareWorkspaceEntries);
    }

    async read(path: string): Promise<WebWorkspaceFile> {
        const result = await this.rpc('workspace.read', { path });
        return {
            path,
            content: String(result?.content ?? ''),
            binary: result?.binary === true,
            truncated: result?.truncated === true,
            size: Number(result?.size || 0),
            updatedAt: Number(result?.updatedAt || 0)
        };
    }

    /** Save a text file; `expectedMtimeMs` prevents clobbering a concurrent edit. */
    async write(path: string, content: string, expectedMtimeMs?: number): Promise<void> {
        await this.rpc('workspace.write', { path, content, expectedMtimeMs });
    }

    async create(path: string): Promise<void> {
        await this.rpc('workspace.create', { path });
    }

    async mkdir(path: string): Promise<void> {
        await this.rpc('workspace.mkdir', { path });
    }

    async rename(from: string, to: string): Promise<void> {
        await this.rpc('workspace.rename', { from, to });
    }

    async remove(path: string): Promise<void> {
        await this.rpc('workspace.delete', { path });
    }

    async move(from: string, to: string): Promise<void> {
        await this.rpc('workspace.move', { from, to });
    }

    async trash(): Promise<WebWorkspaceTrashEntry[]> {
        const entries = await this.rpc('workspace.trash.list', {});
        return (Array.isArray(entries) ? entries : [])
            .map((entry: any): WebWorkspaceTrashEntry => ({
                id: String(entry?.id || ''),
                name: String(entry?.name || ''),
                originalPath: String(entry?.originalPath || ''),
                kind: entry?.kind === 'directory' ? 'directory' : 'file',
                deletedAt: Number(entry?.deletedAt) || 0
            }))
            .filter(entry => !!entry.id && !!entry.originalPath);
    }

    async restoreTrash(id: string): Promise<void> {
        await this.rpc('workspace.trash.restore', { id });
    }

    async purgeTrash(id?: string): Promise<void> {
        await this.rpc('workspace.trash.purge', id ? { id } : {});
    }

    /** Workspace roots the gateway allows the browser to open. */
    async roots(): Promise<string[]> {
        const roots = await this.rpc('workspace.roots', {});
        return (Array.isArray(roots) ? roots : []).map(String).filter(Boolean);
    }

    /** List project directories below one allowed workspace root. */
    async browse(root: string, path = ''): Promise<WebWorkspaceBrowse> {
        const result = await this.rpc('workspace.browse', { root, path });
        return {
            root: String(result?.root || root),
            path: String(result?.path || ''),
            entries: (Array.isArray(result?.entries) ? result.entries : [])
                .map((entry: any): WebWorkspaceDirectory => ({
                    name: String(entry?.name || ''),
                    path: String(entry?.path || '')
                }))
                .filter((entry: WebWorkspaceDirectory) => !!entry.name && !!entry.path && !IGNORED_DIRECTORIES.has(entry.name))
        };
    }

    /** Register an existing absolute directory as a project root. */
    async addRoot(path: string): Promise<string[]> {
        return this.mutateRoot('workspace.root.add', path);
    }

    /** Remove an additional root; the gateway's default workspace stays protected. */
    async removeRoot(path: string): Promise<string[]> {
        return this.mutateRoot('workspace.root.remove', path);
    }

    private async mutateRoot(method: string, path: string): Promise<string[]> {
        const roots = await this.rpc(method, { path });
        return (Array.isArray(roots) ? roots : []).map(String).filter(Boolean);
    }

    async info(workspace?: string): Promise<WebWorkspaceInfo> {
        const result = await this.rpc('workspace.info', workspace ? { workspace } : {});
        return normalizeWebWorkspaceInfo(result);
    }

    /** Cold Observable data source for reactive project-info bindings. */
    info$(workspace?: string): Observable<WebWorkspaceInfo> {
        return this.observeRpc('workspace.info', workspace ? { workspace } : {})
            .pipe(map(normalizeWebWorkspaceInfo));
    }

    async projectMetadata(workspace?: string): Promise<WebWorkspaceInfo['metadata']> {
        const result = await this.rpc('workspace.project.get', workspace ? { workspace } : {});
        return sanitizeProjectMetadata(result);
    }

    projectMetadata$(workspace?: string): Observable<WebWorkspaceInfo['metadata']> {
        return this.observeRpc('workspace.project.get', workspace ? { workspace } : {})
            .pipe(map(result => sanitizeProjectMetadata(result)));
    }

    async saveProjectMetadata(metadata: WebWorkspaceInfo['metadata'], workspace?: string): Promise<WebWorkspaceInfo['metadata']> {
        const result = await this.rpc('workspace.project.set', { metadata: sanitizeProjectMetadata(metadata), ...(workspace ? { workspace } : {}) });
        return sanitizeProjectMetadata(result);
    }

    /** Worktree diff for the review tab. */
    async diff(staged = false): Promise<WebWorkspaceDiff> {
        const result = await this.rpc('workspace.diff', { staged });
        return {
            available: result?.available === true,
            staged: result?.staged === true,
            files: Array.isArray(result?.files)
                ? result.files.map((file: any): WebWorkspaceChange => ({
                    path: String(file?.path || ''),
                    status: ['added', 'deleted', 'renamed', 'untracked'].includes(file?.status) ? file.status : 'modified',
                    additions: Number(file?.additions || 0),
                    deletions: Number(file?.deletions || 0),
                    diff: String(file?.diff || '')
                })).filter((file: WebWorkspaceChange) => !!file.path)
                : [],
            text: String(result?.text || '')
        };
    }

    async revertHunk(path: string, hunk: string): Promise<void> {
        await this.rpc('workspace.diff.revert_hunk', { path, hunk });
    }

    async stageHunk(path: string, hunk: string): Promise<void> {
        await this.rpc('workspace.diff.stage_hunk', { path, hunk });
    }

    async unstageHunk(path: string, hunk: string): Promise<void> {
        await this.rpc('workspace.diff.unstage_hunk', { path, hunk });
    }

    async stageFile(path: string): Promise<void> {
        await this.rpc('workspace.diff.stage_file', { path });
    }

    async unstageFile(path: string): Promise<void> {
        await this.rpc('workspace.diff.unstage_file', { path });
    }

    async commit(message: string): Promise<{ hash: string; summary: string }> {
        const result = await this.rpc('workspace.commit', { message });
        return { hash: String(result?.hash || ''), summary: String(result?.summary || '') };
    }

    /** Content search across workspace text files for the palette. */
    async searchContent(query: string, limit = 12, options?: WebRequestOptions): Promise<WebWorkspaceContentMatch[]> {
        const value = String(query || '').trim();
        if (!value) {
            return [];
        }
        const results = await this.rpc('workspace.search_content', { query: value, limit }, options);
        return (Array.isArray(results) ? results : [])
            .map((item: any): WebWorkspaceContentMatch => ({
                path: String(item?.path || ''),
                line: Number(item?.line || 0),
                text: String(item?.text || '')
            }))
            .filter(item => !!item.path && !!item.text);
    }

    /** Cross-file declaration search for the palette. */
    async searchSymbols(query: string, limit = 12, options?: WebRequestOptions): Promise<WebWorkspaceSymbol[]> {
        const value = String(query || '').trim();
        if (!value) {
            return [];
        }
        const results = await this.rpc('workspace.search_symbols', { query: value, limit }, options);
        return (Array.isArray(results) ? results : [])
            .map((item: any): WebWorkspaceSymbol => ({
                path: String(item?.path || ''),
                line: Number(item?.line || 0),
                kind: String(item?.kind || ''),
                name: String(item?.name || '')
            }))
            .filter(item => !!item.path && !!item.name && item.line > 0);
    }

    /** File path search for the global palette. */
    async search(query: string, limit = 20, options?: WebRequestOptions): Promise<string[]> {
        const value = String(query || '').trim();
        if (!value) {
            return [];
        }
        const results = await this.rpc('workspace.search', { query: value, limit }, options);
        return (Array.isArray(results) ? results : []).map(String);
    }

    /** AppRpc-compatible request so shared agent-ui controllers reuse the gateway client. */
    request(method: string, params: Record<string, unknown>, options?: WebRequestOptions): Promise<any> {
        return this.rpc(method, params, options);
    }

    /** Run one foreground command through the same terminal tool as `!cmd`. */
    async runTerminal(command: string, sessionId: string, workspace = ''): Promise<WebTerminalResult> {
        await this.rpc('tools.activate', { sessionId, name: 'terminal' }).catch(() => undefined);
        const result = await this.rpc('tools.invoke', {
            sessionId,
            name: 'terminal',
            input: { command },
            ...(workspace ? { workspace } : {})
        }, { timeoutMs: 190000 });
        const output = result?.output || {};
        return {
            stdout: String(output.stdout ?? ''),
            stderr: String(output.stderr ?? ''),
            exitCode: Number(output.exitCode ?? 0) || 0,
            timedOut: !!output.timedOut,
            cwd: String(output.cwd ?? '')
        };
    }

    protected rpc(method: string, params: Record<string, unknown>, options?: WebRequestOptions): Promise<any> {
        return requestWebRpc(this.config, method, params, options);
    }

    protected observeRpc(method: string, params: Record<string, unknown>, options?: WebRequestOptions): Observable<any> {
        return observeWebRpc(this.config, method, params, options);
    }
}
