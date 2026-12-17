import type { AgentWebWorkspaceChange, AgentWebWorkspaceEntry } from '../web-console/workspace-service';

export interface WorkspaceRow extends AgentWebWorkspaceEntry {
    path: string;
    depth: number;
    expanded: boolean;
    /** Synthetic "show more" row for a truncated directory listing. */
    more?: boolean;
    /** Directory the synthetic row expands (only set when `more` is true). */
    directory?: string;
    /** Entries still hidden behind the synthetic row. */
    remaining?: number;
}

/** Entries rendered per directory before the tree collapses the tail. */
export const WORKSPACE_TREE_PAGE_SIZE = 200;

export interface WorkspaceTreeBuildOptions {
    root: string;
    entries: Record<string, AgentWebWorkspaceEntry[]>;
    expanded: readonly string[];
    /** Per-directory visible count; missing means one page. */
    limits?: Record<string, number>;
    pageSize?: number;
}

/**
 * Flatten the lazy directory map into visible rows.
 *
 * A directory with more entries than its visible limit gets a synthetic
 * `more` row, so a huge directory never renders thousands of DOM nodes at
 * once. Expansion lookups use a Set (the previous `Array.includes` made this
 * O(n^2) for wide trees).
 */
export function buildWorkspaceTreeRows(options: WorkspaceTreeBuildOptions): WorkspaceRow[] {
    const expanded = new Set(options.expanded);
    const pageSize = Math.max(1, Math.floor(Number(options.pageSize) || WORKSPACE_TREE_PAGE_SIZE));
    const rows: WorkspaceRow[] = [];
    const walk = (directory: string, depth: number): void => {
        const entries = options.entries[directory] || [];
        const limit = Math.max(pageSize, Math.floor(Number(options.limits?.[directory]) || 0));
        const visible = entries.slice(0, limit);
        for (const entry of visible) {
            const path = workspaceJoin(directory, entry.name);
            const isExpanded = entry.kind === 'directory' && expanded.has(path);
            rows.push({ ...entry, path, depth, expanded: isExpanded });
            if (isExpanded) {
                walk(path, depth + 1);
            }
        }
        const remaining = entries.length - visible.length;
        if (remaining > 0) {
            rows.push({
                name: String(remaining),
                kind: 'other',
                path: `${directory}\u0000more`,
                depth,
                expanded: false,
                more: true,
                directory,
                remaining
            });
        }
    };
    walk(options.root, 0);
    return rows;
}

/** Normalize a workspace path to the `/`-separated form the gateway returns. */
export function workspaceNormalizePath(path: string): string {
    return String(path || '').replace(/\\/g, '/');
}

/** Resolve a possibly relative workspace path against the tree root. */
export function workspaceAbsolutePath(root: string, path: string): string {
    const normalizedRoot = workspaceNormalizePath(root).replace(/\/+$/, '');
    const target = workspaceNormalizePath(path);
    if (!target) {
        return normalizedRoot;
    }
    if (normalizedRoot && target !== normalizedRoot && !target.startsWith(`${normalizedRoot}/`)) {
        return target.startsWith('/') ? target : `${normalizedRoot}/${target}`;
    }
    return target;
}

/** Ancestor directories of `path` inside `root`, outermost first (root excluded). */
export function workspaceAncestorPaths(root: string, path: string): string[] {
    const normalizedRoot = workspaceNormalizePath(root).replace(/\/+$/, '');
    const target = workspaceAbsolutePath(root, path);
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

/** Basename without pulling Node's path into the browser. */
export function workspaceBasename(path: string): string {
    const value = String(path || '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value;
}

export function workspaceJoin(directory: string, name: string): string {
    return directory ? `${directory}/${name}` : name;
}

export function workspaceDisplayPath(path: string, root: string): string {
    return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}

export function workspaceRowStyle(depth: number): Record<string, string> {
    return { paddingLeft: `${8 + depth * 12}px` };
}

export function workspaceRowGlyph(row: WorkspaceRow): string {
    if (row.kind !== 'directory') return '·';
    return row.expanded ? '▾' : '▸';
}

export function workspaceChangeGlyph(change: AgentWebWorkspaceChange): string {
    switch (change.status) {
        case 'added': return 'A';
        case 'deleted': return 'D';
        case 'renamed': return 'R';
        case 'untracked': return 'U';
        default: return 'M';
    }
}
