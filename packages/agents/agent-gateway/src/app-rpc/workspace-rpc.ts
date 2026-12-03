import { promises as fs } from 'fs';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';

interface WorkspaceFsRpcHost {
    resolveWorkspace(): string;
}

const MAX_READ_BYTES = 512 * 1024;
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

async function resolveTarget(host: WorkspaceFsRpcHost, requested: string): Promise<{ root: string; target: string }> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const absoluteRoot = path.resolve(root);
    const target = resolveInsideRoot(absoluteRoot, requested);
    const realRoot = await fs.realpath(absoluteRoot);
    const realTarget = await fs.realpath(target);
    resolveInsideRoot(realRoot, path.relative(realRoot, realTarget));
    return { root: realRoot, target: realTarget };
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

export async function readWorkspaceFile(host: WorkspaceFsRpcHost, params: any): Promise<any> {
    const relative = String(params?.path || '');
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
        content: binary ? '' : slice.toString('utf8')
    };
}
