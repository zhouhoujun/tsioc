import { resolveRecencyBucket, type SessionRecencyBucket } from './Formatters';

/** Minimal session data required by a workbench, independent of its renderer. */
export interface WorkbenchSession {
    id: string;
    title: string;
    projectId: string;
    lastActiveAt: number;
    /** Persisted thread status (`active`, `blocked`, `completed`, …). */
    status?: string;
    pinned?: boolean;
}

/** Attention counts shown above the session list. */
export interface WorkbenchSignals {
    total: number;
    pinned: number;
    blocked: number;
}

export interface WorkbenchProjectMetadata {
    name?: string;
    color?: string;
    icon?: string;
}

export type WorkbenchProjectMetadataMap = Readonly<Record<string, WorkbenchProjectMetadata | undefined>>;

export interface WorkbenchProject {
    id: string;
    label: string;
    initial: string;
    count: number;
    color?: string;
    icon?: string;
}

export interface WorkbenchSessionGroup<T extends WorkbenchSession> {
    label: SessionRecencyBucket;
    sessions: T[];
}

function projectIdentity(session: WorkbenchSession): string {
    return session.projectId || 'workspace';
}

/** Workspace directory that owns persisted project metadata for a session. */
export function agentWorkbenchProjectWorkspace(session: { projectId?: string; workspace?: string }): string {
    const id = String(session.projectId || '').trim();
    if (id.startsWith('workspace:')) {
        return id.slice('workspace:'.length).replace(/[\\/]+$/, '');
    }
    return String(session.workspace || '').trim().replace(/[\\/]+$/, '');
}

/** Distinct project id -> workspace map used to load persisted project metadata. */
export function agentWorkbenchProjectWorkspaces(
    sessions: readonly { projectId?: string; workspace?: string }[]
): Record<string, string> {
    const workspaces: Record<string, string> = {};
    for (const session of sessions) {
        const id = String(session.projectId || 'workspace');
        const workspace = agentWorkbenchProjectWorkspace(session);
        if (workspace && !workspaces[id]) {
            workspaces[id] = workspace;
        }
    }
    return workspaces;
}

export function projectWorkbenchProjects<T extends WorkbenchSession>(
    sessions: readonly T[],
    metadata: WorkbenchProjectMetadataMap = {}
): WorkbenchProject[] {
    const projects = new Map<string, WorkbenchProject>();
    for (const session of sessions) {
        const id = projectIdentity(session);
        const existing = projects.get(id);
        if (existing) {
            existing.count++;
        } else {
            const value = id.replace(/^workspace:/, '').replace(/[\\/]+$/, '');
            const parts = value.split(/[\\/]+/).filter(Boolean);
            const custom = metadata[id];
            const label = String(custom?.name || '').trim() || parts[parts.length - 1] || value || 'Workspace';
            projects.set(id, {
                id,
                label,
                initial: label.slice(0, 1).toUpperCase(),
                count: 1,
                ...(custom?.color ? { color: String(custom.color) } : {}),
                ...(custom?.icon ? { icon: String(custom.icon) } : {})
            });
        }
    }
    return [...projects.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
}

export function filterWorkbenchSessions<T extends WorkbenchSession>(sessions: readonly T[], projectId: string, query: string): T[] {
    const search = query.trim().toLowerCase();
    return sessions.filter(session => (!projectId || projectIdentity(session) === projectId)
        && (!search || `${session.title} ${session.id} ${session.projectId}`.toLowerCase().includes(search)));
}

export function groupWorkbenchSessions<T extends WorkbenchSession>(sessions: readonly T[], now = Date.now()): WorkbenchSessionGroup<T>[] {
    const groups = new Map<SessionRecencyBucket, T[]>();
    for (const session of sessions) {
        const label = resolveRecencyBucket(session.lastActiveAt, now);
        const group = groups.get(label);
        if (group) group.push(session);
        else groups.set(label, [session]);
    }
    const order: SessionRecencyBucket[] = ['today', 'yesterday', 'previous7Days', 'older'];
    return order.filter(label => groups.has(label)).map(label => ({ label, sessions: groups.get(label)! }));
}

/**
 * Aggregate attention signals for the workbench header. `blocked` is the
 * persisted thread status that means the session needs a human decision; the
 * browser adds live approval counts on top of this projection.
 */
export function summarizeWorkbenchSessions(sessions: readonly WorkbenchSession[]): WorkbenchSignals {
    let pinned = 0;
    let blocked = 0;
    for (const session of sessions) {
        if (session.pinned) pinned++;
        if (session.status === 'blocked') blocked++;
    }
    return { total: sessions.length, pinned, blocked };
}
