import * as path from 'path';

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
