import { randomBytes } from 'crypto';
import { promises as fs } from 'fs';
import * as path from 'path';
import { extractAgentWorkspaceSymbols, isAgentWorkspaceCodeFile } from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import { listHostWorkspaceRoots } from './workspace-roots';

interface WorkspaceFsRpcHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
}

const MAX_READ_BYTES = 512 * 1024;
const MAX_WRITE_BYTES = 1024 * 1024;
const PRIVATE_SEGMENTS = new Set(['.tsdi-agent']);

function resolveInsideRoot(root: string, requested: string): string {
    const target = path.resolve(root, requested || '.');
    const relative = path.relative(root, target);
    if (relative.startsWith('..') || path.isAbsolute(relative)) {
        throw new AppRpcError(-32602, 'Path escapes the workspace root.');
    }
    const segments = relative.split(/[\\/]+/).filter(Boolean);
    if (segments.some(segment => PRIVATE_SEGMENTS.has(segment))) {
        throw new AppRpcError(-32602, 'The agent storage directory is not available to the web console.');
    }
    return target;
}

async function resolveTarget(
    host: WorkspaceFsRpcHost,
    requested: string
): Promise<{ root: string; target: string; absolute: string }> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const absoluteRoot = path.resolve(root);
    const absolute = resolveInsideRoot(absoluteRoot, requested);
    const realRoot = await fs.realpath(absoluteRoot);
    const realTarget = await fs.realpath(absolute);
    resolveInsideRoot(realRoot, path.relative(realRoot, realTarget));
    return { root: realRoot, target: realTarget, absolute };
}

function kindOf(stats: { isDirectory(): boolean; isFile(): boolean }): 'file' | 'directory' | 'other' {
    if (stats.isDirectory()) return 'directory';
    if (stats.isFile()) return 'file';
    return 'other';
}

export async function statWorkspacePath(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '.');
    try {
        const { target } = await resolveTarget(host, relative);
        const stats = await fs.stat(target);
        return {
            path: relative,
            kind: kindOf(stats),
            size: stats.size,
            updatedAt: stats.mtimeMs
        };
    } catch (error: any) {
        if (error instanceof AppRpcError) throw error;
        if (error?.code === 'ENOENT') return null;
        throw error;
    }
}

export async function listWorkspacePath(host: WorkspaceFsRpcHost, params: any): Promise<any[]> {
    const relative = String(params?.path || '.');
    const { target } = await resolveTarget(host, relative);
    const entries = await fs.readdir(target, { withFileTypes: true });
    return entries.map(entry => ({
        name: entry.name,
        kind: entry.isDirectory() ? 'directory' : entry.isFile() ? 'file' : 'other'
    }));
}

/**
 * Browse one of the gateway's allowed workspace roots.
 *
 * Unlike `workspace.list` (scoped to the active workspace) this lets the Web
 * directory picker walk into sibling projects below any configured root, while
 * still refusing paths outside the roots, private agent storage and symlink
 * escapes. Only directories are returned: the picker selects project folders.
 */
export async function browseWorkspaceRoot(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const roots = listHostWorkspaceRoots(host as any);
    const requestedRoot = String(params?.root || '').trim();
    if (!requestedRoot) {
        throw new AppRpcError(-32602, 'A workspace root is required.');
    }
    const root = path.resolve(requestedRoot);
    if (!roots.includes(root)) {
        throw new AppRpcError(-32602, `Workspace root is outside the allowed roots: ${requestedRoot}`);
    }
    const relative = String(params?.path || '.');
    const target = resolveInsideRoot(root, relative);
    const realRoot = await fs.realpath(root);
    const realTarget = await fs.realpath(target);
    resolveInsideRoot(realRoot, path.relative(realRoot, realTarget));
    const stats = await fs.stat(realTarget);
    if (!stats.isDirectory()) {
        throw new AppRpcError(-32602, 'The requested path is not a directory.');
    }
    const current = path.relative(realRoot, realTarget).split(path.sep).filter(Boolean).join('/');
    const entries = (await fs.readdir(realTarget, { withFileTypes: true }))
        .filter(entry => entry.isDirectory() && !PRIVATE_SEGMENTS.has(entry.name))
        .map(entry => {
            const next = current ? `${current}/${entry.name}` : entry.name;
            return { name: entry.name, path: next };
        })
        .sort((left, right) => left.name.localeCompare(right.name));
    return { root, path: current, entries };
}

export async function readWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {    const relative = String(params?.path || '');
    if (!relative) {
        throw new AppRpcError(-32602, 'A workspace file path is required.');
    }
    const requested = typeof params?.maxBytes === 'number' && params.maxBytes > 0
        ? Math.min(Math.floor(params.maxBytes), MAX_READ_BYTES)
        : MAX_READ_BYTES;
    const { target } = await resolveTarget(host, relative);
    const stats = await fs.stat(target);
    if (!stats.isFile()) {
        throw new AppRpcError(-32602, 'The requested path is not a file.');
    }
    const buffer = await fs.readFile(target);
    const truncated = buffer.length > requested;
    const slice = truncated ? buffer.subarray(0, requested) : buffer;
    const binary = slice.subarray(0, 8192).includes(0);
    return {
        path: relative,
        size: stats.size,
        truncated,
        binary,
        updatedAt: stats.mtimeMs,
        content: binary ? '' : slice.toString('utf8')
    };
}

/** Save a text file. Optional `expectedMtimeMs` guards against clobbering a concurrent edit. */
export async function writeWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '');
    if (!relative) {
        throw new AppRpcError(-32602, 'A workspace file path is required.');
    }
    const content = typeof params?.content === 'string' ? params.content : '';
    if (Buffer.byteLength(content, 'utf8') > MAX_WRITE_BYTES) {
        throw new AppRpcError(-32602, 'The file is too large to save from the web console.');
    }
    const { target, absolute } = await resolveTarget(host, relative);
    const link = await fs.lstat(absolute);
    if (link.isSymbolicLink()) {
        throw new AppRpcError(-32602, 'Refusing to write through a symbolic link.');
    }
    const stats = await fs.stat(target);
    if (!stats.isFile()) {
        throw new AppRpcError(-32602, 'The requested path is not a file.');
    }
    const expected = Number(params?.expectedMtimeMs);
    if (Number.isFinite(expected) && expected > 0 && Math.abs(stats.mtimeMs - expected) > 1) {
        throw new AppRpcError(-32602, 'The file changed on disk. Reload it before saving.');
    }
    await fs.writeFile(target, content, 'utf8');
    const updated = await fs.stat(target);
    return { path: relative, size: updated.size, updatedAt: updated.mtimeMs, written: true };
}

const SEARCH_IGNORED_DIRECTORIES = new Set(['.tsdi-agent', '.git', 'node_modules', 'dist', 'build', 'coverage', '.next', '.turbo']);
const SEARCH_MAX_ENTRIES = 5000;
const SEARCH_MAX_RESULTS = 40;
const SEARCH_MAX_DEPTH = 12;

/** Fuzzy-ish path search for the browser command palette. */
export async function searchWorkspaceFiles(host: WorkspaceFsRpcHost, params: any): Promise<string[]> {
    const query = String(params?.query || '').trim().toLowerCase();
    if (!query) {
        return [];
    }
    const requested = Number(params?.limit);
    const limit = Number.isFinite(requested) && requested > 0
        ? Math.min(Math.floor(requested), SEARCH_MAX_RESULTS)
        : SEARCH_MAX_RESULTS;
    const { target: root } = await resolveTarget(host, '.');
    const results: string[] = [];
    let scanned = 0;
    const walk = async (directory: string, relative: string, depth: number): Promise<void> => {
        if (depth > SEARCH_MAX_DEPTH || results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
            return;
        }
        const entries = await fs.readdir(directory, { withFileTypes: true });
        for (const entry of entries) {
            if (results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
                return;
            }
            scanned += 1;
            const path = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (SEARCH_IGNORED_DIRECTORIES.has(entry.name)) {
                    continue;
                }
                await walk(`${directory}/${entry.name}`, path, depth + 1);
                continue;
            }
            if (entry.isFile() && path.toLowerCase().includes(query)) {
                results.push(path);
            }
        }
    };
    await walk(root, '', 0);
    return results;
}

async function resolveNewTarget(
    host: WorkspaceFsRpcHost,
    requested: string
): Promise<{ root: string; target: string }> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const absoluteRoot = path.resolve(root);
    const absolute = resolveInsideRoot(absoluteRoot, requested);
    const realRoot = await fs.realpath(absoluteRoot);
    let realParent: string;
    try {
        realParent = await fs.realpath(path.dirname(absolute));
    } catch (error: any) {
        if (error?.code === 'ENOENT') {
            throw new AppRpcError(-32602, 'The parent directory does not exist.');
        }
        throw error;
    }
    resolveInsideRoot(realRoot, path.relative(realRoot, realParent));
    return { root: realRoot, target: path.join(realParent, path.basename(absolute)) };
}

export async function createWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '');
    if (!relative) {
        throw new AppRpcError(-32602, 'A workspace file path is required.');
    }
    const { target } = await resolveNewTarget(host, relative);
    try {
        await fs.writeFile(target, '', { encoding: 'utf8', flag: 'wx' });
    } catch (error: any) {
        if (error?.code === 'EEXIST') {
            throw new AppRpcError(-32602, 'The file already exists.');
        }
        throw error;
    }
    const stats = await fs.stat(target);
    return { path: relative, size: stats.size, updatedAt: stats.mtimeMs, created: true };
}

export async function renameWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const from = String(params?.from || '');
    const to = String(params?.to || '');
    if (!from || !to) {
        throw new AppRpcError(-32602, 'Both source and destination paths are required.');
    }
    const source = await resolveTarget(host, from);
    const link = await fs.lstat(source.absolute);
    if (link.isSymbolicLink()) {
        throw new AppRpcError(-32602, 'Refusing to rename a symbolic link.');
    }
    const stats = await fs.stat(source.target);
    if (!stats.isFile()) {
        throw new AppRpcError(-32602, 'The requested path is not a file.');
    }
    const destination = await resolveNewTarget(host, to);
    try {
        await fs.lstat(destination.target);
        throw new AppRpcError(-32602, 'The destination already exists.');
    } catch (error: any) {
        if (error instanceof AppRpcError) throw error;
        if (error?.code !== 'ENOENT') throw error;
    }
    await fs.rename(source.target, destination.target);
    const updated = await fs.stat(destination.target);
    return { path: to, size: updated.size, updatedAt: updated.mtimeMs, renamed: true };
}

export interface WorkspaceTrashEntry {
    id: string;
    name: string;
    originalPath: string;
    kind: 'file' | 'directory';
    deletedAt: number;
}

const TRASH_SEGMENTS = ['.tsdi-agent', 'trash'] as const;

function trashDirectory(root: string): string {
    return path.join(root, ...TRASH_SEGMENTS);
}

function assertTrashId(value: unknown): string {
    const id = String(value || '').trim();
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(id) || id.includes('..')) {
        throw new AppRpcError(-32602, 'A valid trash entry id is required.');
    }
    return id;
}

async function readTrashEntry(entryDir: string): Promise<WorkspaceTrashEntry | undefined> {
    try {
        const parsed = JSON.parse(await fs.readFile(path.join(entryDir, 'meta.json'), 'utf8'));
        const id = String(parsed?.id || '').trim();
        const originalPath = String(parsed?.originalPath || '').trim();
        if (!id || !originalPath) {
            return undefined;
        }
        return {
            id,
            name: String(parsed?.name || path.basename(originalPath)),
            originalPath,
            kind: parsed?.kind === 'directory' ? 'directory' : 'file',
            deletedAt: Number(parsed?.deletedAt) || 0
        };
    } catch {
        return undefined;
    }
}

/** Move a file or directory to the workspace trash instead of unlinking it. */
export async function deleteWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '');
    if (!relative) {
        throw new AppRpcError(-32602, 'A workspace path is required.');
    }
    const { root, target, absolute } = await resolveTarget(host, relative);
    if (path.resolve(target) === path.resolve(root)) {
        throw new AppRpcError(-32602, 'The workspace root cannot be deleted.');
    }
    const link = await fs.lstat(absolute);
    if (link.isSymbolicLink()) {
        throw new AppRpcError(-32602, 'Refusing to delete a symbolic link.');
    }
    const stats = await fs.stat(target);
    const kind = stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : undefined;
    if (!kind) {
        throw new AppRpcError(-32602, 'The requested path is not a file or directory.');
    }
    const id = `${Date.now().toString(36)}-${randomBytes(4).toString('hex')}`;
    const entryDir = path.join(trashDirectory(root), id);
    await fs.mkdir(entryDir, { recursive: true });
    const payload = path.join(entryDir, 'payload');
    let moved = false;
    try {
        await fs.rename(target, payload);
        moved = true;
        const entry: WorkspaceTrashEntry = {
            id,
            name: path.basename(target),
            originalPath: relative,
            kind,
            deletedAt: Date.now()
        };
        await fs.writeFile(path.join(entryDir, 'meta.json'), `${JSON.stringify(entry, null, 2)}\n`, 'utf8');
        return { path: relative, deleted: true, kind, trashId: id };
    } catch (error) {
        if (moved) {
            try {
                await fs.rename(payload, target);
                await fs.rm(entryDir, { recursive: true, force: true });
            } catch {
                // Keep the payload if rollback fails so it remains recoverable.
            }
        } else {
            await fs.rm(entryDir, { recursive: true, force: true }).catch(() => undefined);
        }
        throw error;
    }
}

/** Move a file or directory to a new path inside the workspace. */
export async function moveWorkspacePath(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const from = String(params?.from || '');
    const to = String(params?.to || '');
    if (!from || !to) {
        throw new AppRpcError(-32602, 'Both source and destination paths are required.');
    }
    const source = await resolveTarget(host, from);
    if (path.resolve(source.target) === path.resolve(source.root)) {
        throw new AppRpcError(-32602, 'The workspace root cannot be moved.');
    }
    const link = await fs.lstat(source.absolute);
    if (link.isSymbolicLink()) {
        throw new AppRpcError(-32602, 'Refusing to move a symbolic link.');
    }
    const stats = await fs.stat(source.target);
    const kind = stats.isDirectory() ? 'directory' : stats.isFile() ? 'file' : undefined;
    if (!kind) {
        throw new AppRpcError(-32602, 'The requested path is not a file or directory.');
    }
    const destination = await resolveNewTarget(host, to);
    if (path.resolve(destination.target) === path.resolve(source.target)) {
        return { from, path: to, kind, moved: false };
    }
    if (kind === 'directory' && path.resolve(destination.target).startsWith(`${path.resolve(source.target)}${path.sep}`)) {
        throw new AppRpcError(-32602, 'A directory cannot be moved inside itself.');
    }
    try {
        await fs.lstat(destination.target);
        throw new AppRpcError(-32602, 'The destination already exists.');
    } catch (error: any) {
        if (error instanceof AppRpcError) throw error;
        if (error?.code !== 'ENOENT') throw error;
    }
    await fs.rename(source.target, destination.target);
    const updated = await fs.stat(destination.target);
    return { from, path: to, kind, moved: true, updatedAt: updated.mtimeMs };
}

/** Trash entries, newest first. */
export async function listWorkspaceTrash(host: WorkspaceFsRpcHost): Promise<WorkspaceTrashEntry[]> {
    const { root } = await resolveTarget(host, '.');
    let entries;
    try {
        entries = await fs.readdir(trashDirectory(root), { withFileTypes: true });
    } catch (error: any) {
        if (error?.code === 'ENOENT') {
            return [];
        }
        throw error;
    }
    const result: WorkspaceTrashEntry[] = [];
    for (const entry of entries) {
        if (!entry.isDirectory()) {
            continue;
        }
        const meta = await readTrashEntry(path.join(trashDirectory(root), entry.name));
        if (meta) {
            result.push(meta);
        }
    }
    return result.sort((a, b) => b.deletedAt - a.deletedAt).slice(0, 200);
}

/** Restore a trashed entry to its original workspace path. */
export async function restoreWorkspaceTrash(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const id = assertTrashId(params?.id);
    const { root } = await resolveTarget(host, '.');
    const entryDir = path.join(trashDirectory(root), id);
    const entry = await readTrashEntry(entryDir);
    if (!entry) {
        throw new AppRpcError(-32602, 'Trash entry not found.');
    }
    const destination = await resolveNewTarget(host, entry.originalPath);
    try {
        await fs.lstat(destination.target);
        throw new AppRpcError(-32602, `'${entry.originalPath}' already exists.`);
    } catch (error: any) {
        if (error instanceof AppRpcError) throw error;
        if (error?.code !== 'ENOENT') throw error;
    }
    await fs.rename(path.join(entryDir, 'payload'), destination.target);
    await fs.rm(entryDir, { recursive: true, force: true });
    return { restored: true, path: entry.originalPath, kind: entry.kind };
}

/** Permanently delete one trash entry, or empty the whole trash. */
export async function purgeWorkspaceTrash(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const { root } = await resolveTarget(host, '.');
    const requested = String(params?.id || '').trim();
    if (!requested) {
        await fs.rm(trashDirectory(root), { recursive: true, force: true });
        return { purged: true, all: true };
    }
    const id = assertTrashId(requested);
    await fs.rm(path.join(trashDirectory(root), id), { recursive: true, force: true });
    return { purged: true, id };
}

const CONTENT_MAX_FILE_BYTES = 256 * 1024;

/** Text search across workspace files for the global palette. */
export async function searchWorkspaceContent(host: WorkspaceFsRpcHost, params: any): Promise<any[]> {
    const query = String(params?.query || '').trim();
    if (!query) {
        return [];
    }
    const requested = Number(params?.limit);
    const limit = Number.isFinite(requested) && requested > 0
        ? Math.min(Math.floor(requested), 50)
        : 20;
    const { target: root } = await resolveTarget(host, '.');
    const needle = query.toLowerCase();
    const results: Array<{ path: string; line: number; text: string }> = [];
    let scanned = 0;
    const walk = async (directory: string, relative: string, depth: number): Promise<void> => {
        if (depth > SEARCH_MAX_DEPTH || results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
            return;
        }
        const entries = await fs.readdir(directory, { withFileTypes: true });
        for (const entry of entries) {
            if (results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
                return;
            }
            scanned += 1;
            const path = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (SEARCH_IGNORED_DIRECTORIES.has(entry.name)) {
                    continue;
                }
                await walk(`${directory}/${entry.name}`, path, depth + 1);
                continue;
            }
            if (!entry.isFile()) {
                continue;
            }
            try {
                const stats = await fs.stat(`${directory}/${entry.name}`);
                if (stats.size > CONTENT_MAX_FILE_BYTES) {
                    continue;
                }
                const buffer = await fs.readFile(`${directory}/${entry.name}`);
                if (buffer.subarray(0, 8192).includes(0)) {
                    continue;
                }
                const lines = buffer.toString('utf8').split(/\r?\n/);
                for (let index = 0; index < lines.length; index += 1) {
                    if (lines[index].toLowerCase().includes(needle)) {
                        results.push({ path, line: index + 1, text: lines[index].trim().slice(0, 200) });
                        if (results.length >= limit) {
                            return;
                        }
                    }
                }
            } catch {
                // Unreadable files are skipped; the rest of the palette stays usable.
            }
        }
    };
    await walk(root, '', 0);
    return results;
}

const SYMBOL_MAX_FILE_BYTES = 256 * 1024;

/**
 * Cross-file declaration search for the global palette. Only code files are
 * parsed, the same ignored directories as content search are skipped, and the
 * walk shares the palette budgets so a large workspace cannot stall the RPC.
 */
export async function searchWorkspaceSymbols(host: WorkspaceFsRpcHost, params: any): Promise<any[]> {
    const query = String(params?.query || '').trim();
    if (!query) {
        return [];
    }
    const requested = Number(params?.limit);
    const limit = Number.isFinite(requested) && requested > 0
        ? Math.min(Math.floor(requested), SEARCH_MAX_RESULTS)
        : SEARCH_MAX_RESULTS;
    const { target: root } = await resolveTarget(host, '.');
    const needle = query.toLowerCase();
    const results: Array<{ path: string; line: number; kind: string; name: string }> = [];
    let scanned = 0;
    const walk = async (directory: string, relative: string, depth: number): Promise<void> => {
        if (depth > SEARCH_MAX_DEPTH || results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
            return;
        }
        const entries = await fs.readdir(directory, { withFileTypes: true });
        for (const entry of entries) {
            if (results.length >= limit || scanned >= SEARCH_MAX_ENTRIES) {
                return;
            }
            scanned += 1;
            const path = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                if (SEARCH_IGNORED_DIRECTORIES.has(entry.name)) {
                    continue;
                }
                await walk(`${directory}/${entry.name}`, path, depth + 1);
                continue;
            }
            if (!entry.isFile() || !isAgentWorkspaceCodeFile(path)) {
                continue;
            }
            try {
                const stats = await fs.stat(`${directory}/${entry.name}`);
                if (stats.size > SYMBOL_MAX_FILE_BYTES) {
                    continue;
                }
                const buffer = await fs.readFile(`${directory}/${entry.name}`);
                if (buffer.subarray(0, 8192).includes(0)) {
                    continue;
                }
                for (const symbol of extractAgentWorkspaceSymbols(buffer.toString('utf8'), path)) {
                    if (!symbol.name.toLowerCase().includes(needle)) {
                        continue;
                    }
                    results.push({ path, line: symbol.line, kind: symbol.kind, name: symbol.name });
                    if (results.length >= limit) {
                        return;
                    }
                }
            } catch {
                // Unreadable files are skipped; the rest of the palette stays usable.
            }
        }
    };
    await walk(root, '', 0);
    return results;
}

export async function createWorkspaceDirectory(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '');
    if (!relative) {
        throw new AppRpcError(-32602, 'A workspace directory path is required.');
    }
    const { target } = await resolveNewTarget(host, relative);
    try {
        await fs.mkdir(target);
    } catch (error: any) {
        if (error?.code === 'EEXIST') {
            throw new AppRpcError(-32602, 'The directory already exists.');
        }
        throw error;
    }
    const stats = await fs.stat(target);
    return { path: relative, created: true, updatedAt: stats.mtimeMs };
}
