import type { AgentWebWorkspaceChange, AgentWebWorkspaceEntry } from '../web-console/workspace-service';
import { treeJoin } from '@tsdi/components/ui/file-tree-interaction';
import { extractAgentWorkspaceSymbols, type AgentWorkspaceSymbol } from '@tsdi/agent';

export {
    normalizeTreeMovePaths as normalizeWorkspaceMovePaths,
    normalizeTreePath as workspaceNormalizePath,
    resolveTreePath as workspaceAbsolutePath,
    treeAncestorPaths as workspaceAncestorPaths,
    treeBasename as workspaceBasename,
    treeJoin as workspaceJoin,
    treeParentPath as workspaceParentPath,
    treePathContains as workspacePathContains
} from '@tsdi/components/ui/file-tree-interaction';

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
            const path = treeJoin(directory, entry.name);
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

export function workspaceDisplayPath(path: string, root: string): string {
    return root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
}

export function workspaceRowStyle(depth: number): Record<string, string> {
    return { paddingLeft: `${8 + depth * 12}px` };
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

export type WorkspaceSymbol = AgentWorkspaceSymbol;

/** Lightweight declaration outline; shared with the gateway symbol search. */
export function extractWorkspaceSymbols(content: string, path: string): WorkspaceSymbol[] {
    return extractAgentWorkspaceSymbols(content, path);
}
