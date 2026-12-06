import { promises as fs } from 'fs';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';
import { PRIVATE_SEGMENTS, resolveInsideRoot } from './workspace-rpc';
import { listHostWorkspaceRoots } from './workspace-roots';

interface WorkspaceBrowseHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
}

/**
 * Browse one of the gateway's allowed workspace roots.
 *
 * Unlike `workspace.list` (scoped to the active workspace) this lets the Web
 * directory picker walk into sibling projects below any configured root, while
 * still refusing paths outside the roots, private agent storage and symlink
 * escapes. Only directories are returned: the picker selects project folders.
 */
export async function browseWorkspaceRoot(host: WorkspaceBrowseHost, params: any): Promise<any> {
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
