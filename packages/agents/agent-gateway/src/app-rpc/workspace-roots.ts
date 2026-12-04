import { promises as fs, mkdirSync, readFileSync, writeFileSync } from 'fs';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';

/** Normalized, de-duplicated workspace roots the gateway may open sessions in. */
export function collectWorkspaceRoots(defaultWorkspace: string | undefined, additional?: readonly string[]): string[] {
    const roots = new Set<string>();
    for (const value of [defaultWorkspace, ...(additional || [])]) {
        const root = String(value || '').trim();
        if (root) {
            roots.add(path.resolve(root));
        }
    }
    return [...roots];
}

/** Resolve a requested workspace when it is the root itself or inside it. */
export function matchWorkspaceRoot(requested: string, roots: readonly string[]): string | undefined {
    const value = String(requested || '').trim();
    if (!value) {
        return undefined;
    }
    const absolute = path.resolve(value);
    return roots.find(root => absolute === root || absolute.startsWith(`${root}${path.sep}`));
}

/** Additional roots persisted by `workspace.root.add` / `workspace.root.remove`. */
export function readWorkspaceRootsFile(file: string | undefined): string[] {
    if (!file) {
        return [];
    }
    try {
        const parsed = JSON.parse(readFileSync(file, 'utf8'));
        return Array.isArray(parsed)
            ? [...new Set(parsed.filter(value => typeof value === 'string').map(value => value.trim()).filter(Boolean).map(value => path.resolve(value)))]
            : [];
    } catch {
        return [];
    }
}

/** Persist additional roots; failures must not break the running gateway. */
export function writeWorkspaceRootsFile(file: string | undefined, roots: readonly string[]): void {
    if (!file) {
        return;
    }
    try {
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify([...new Set(roots.map(value => path.resolve(value)))], null, 2)}\n`, 'utf8');
    } catch {
        // Read-only roots or a removed config directory: keep the in-memory change.
    }
}

interface WorkspaceRootsHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
    saveWorkspaceRoots?(roots: string[]): void;
}

/** List every root the gateway accepts, including the default workspace. */
export function listHostWorkspaceRoots(host: WorkspaceRootsHost): string[] {
    return collectWorkspaceRoots(host.resolveWorkspace(), host.options?.workspaceRoots);
}

/** Persist additional roots only: the launch workspace is re-added on start. */
function persistRoots(host: WorkspaceRootsHost, roots: readonly string[]): void {
    const fallback = path.resolve(host.resolveWorkspace());
    host.saveWorkspaceRoots?.(roots.map(item => path.resolve(item)).filter(item => item !== fallback));
}

/** Add an existing directory as a runtime workspace root. */
export async function addHostWorkspaceRoot(host: WorkspaceRootsHost, requested: string): Promise<string[]> {
    const value = String(requested || '').trim();
    if (!value) {
        throw new AppRpcError(-32602, 'A workspace path is required.');
    }
    if (!path.isAbsolute(value)) {
        throw new AppRpcError(-32602, 'The workspace path must be absolute.');
    }
    const root = path.resolve(value);
    let stats;
    try {
        stats = await fs.stat(root);
    } catch {
        throw new AppRpcError(-32602, `Workspace '${root}' does not exist.`);
    }
    if (!stats.isDirectory()) {
        throw new AppRpcError(-32602, `Workspace '${root}' is not a directory.`);
    }
    const roots = listHostWorkspaceRoots(host);
    if (roots.includes(root)) {
        return roots;
    }
    const options = host.options || (host.options = {});
    const additional = [...new Set([...(options.workspaceRoots || []).map(item => path.resolve(item)), root])];
    options.workspaceRoots = additional;
    persistRoots(host, additional);
    return listHostWorkspaceRoots(host);
}

/** Remove an additional root; the gateway default workspace stays protected. */
export async function removeHostWorkspaceRoot(host: WorkspaceRootsHost, requested: string): Promise<string[]> {
    const value = String(requested || '').trim();
    if (!value) {
        throw new AppRpcError(-32602, 'A workspace path is required.');
    }
    const root = path.resolve(value);
    if (root === path.resolve(host.resolveWorkspace())) {
        throw new AppRpcError(-32602, 'The default workspace cannot be removed.');
    }
    const options = host.options || (host.options = {});
    const additional = (options.workspaceRoots || []).map(item => path.resolve(item)).filter(item => item !== root);
    options.workspaceRoots = additional;
    persistRoots(host, additional);
    return listHostWorkspaceRoots(host);
}
