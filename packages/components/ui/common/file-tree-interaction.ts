/** Normalize a file-tree path to `/` separators. */
export function normalizeTreePath(path: string): string {
    return String(path || '').replace(/\\/g, '/');
}

/** Resolve a relative tree path against a root while preserving external absolutes. */
export function resolveTreePath(root: string, path: string): string {
    const normalizedRoot = normalizeTreePath(root).replace(/\/+$/, '');
    const target = normalizeTreePath(path);
    if (!target) {
        return normalizedRoot;
    }
    if (normalizedRoot && target !== normalizedRoot && !target.startsWith(`${normalizedRoot}/`)) {
        return target.startsWith('/') ? target : `${normalizedRoot}/${target}`;
    }
    return target;
}

/** Parent directory using `/` separators; root-level paths resolve to `/`. */
export function treeParentPath(path: string): string {
    const value = normalizeTreePath(path).replace(/\/+$/, '');
    const slash = value.lastIndexOf('/');
    if (slash > 0) {
        return value.slice(0, slash);
    }
    return slash === 0 || value.startsWith('/') ? '/' : '';
}

/** True when `path` is `parent` itself or one of its descendants. */
export function treePathContains(parent: string, path: string): boolean {
    const base = normalizeTreePath(parent).replace(/\/+$/, '');
    const target = normalizeTreePath(path).replace(/\/+$/, '');
    if (!base || !target) {
        return false;
    }
    return target === base || target.startsWith(`${base}/`);
}

/** Ancestor directories below `root`, outermost first (root excluded). */
export function treeAncestorPaths(root: string, path: string): string[] {
    const normalizedRoot = normalizeTreePath(root).replace(/\/+$/, '');
    const target = resolveTreePath(root, path);
    const ancestors: string[] = [];
    let index = target.lastIndexOf('/');
    while (index > 0) {
        const parent = target.slice(0, index);
        if (normalizedRoot && parent.length <= normalizedRoot.length) {
            break;
        }
        ancestors.unshift(parent);
        index = parent.lastIndexOf('/');
    }
    return ancestors;
}

/** Preserve order while dropping duplicate and descendant move sources. */
export function normalizeTreeMovePaths(root: string, paths: readonly string[]): string[] {
    const byAbsolute = new Map<string, string>();
    for (const path of paths) {
        const absolute = path ? resolveTreePath(root, path) : '';
        if (path && absolute && !byAbsolute.has(absolute)) {
            byAbsolute.set(absolute, path);
        }
    }
    const entries = [...byAbsolute.entries()].map(([absolute, path]) => ({ absolute, path }));
    return entries
        .filter(entry => !entries.some(parent => parent.absolute !== entry.absolute && treePathContains(parent.absolute, entry.absolute)))
        .map(entry => entry.path);
}

/** Basename without pulling Node's path module into browser bundles. */
export function treeBasename(path: string): string {
    const value = String(path || '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value;
}

export function treeJoin(directory: string, name: string): string {
    return directory ? `${directory}/${name}` : name;
}
