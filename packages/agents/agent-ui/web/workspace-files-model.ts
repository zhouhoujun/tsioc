import type { AgentWebWorkspaceChange, AgentWebWorkspaceEntry } from '../web-console/workspace-service';

export interface WorkspaceRow extends AgentWebWorkspaceEntry {
    path: string;
    depth: number;
    expanded: boolean;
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
