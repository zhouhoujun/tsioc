import { promises as fs } from 'fs';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';

interface WorkspaceFsRpcHost {
    resolveWorkspace(): string;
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
