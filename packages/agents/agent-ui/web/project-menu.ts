import type { AgentWebSessionSummary } from '../web-console/session-catalog';
import type { AgentWebWorkspaceInfo } from '../web-console/workspace-service';
import { projectLabel } from './shell-model';

/** Project details heading: stored metadata wins, otherwise the project label. */
export function agentWebProjectLabel(metadataName: string | undefined, projectId: string): string {
    return String(metadataName || projectLabel(projectId));
}

/** Project settings route stays workspace-scoped so it never edits the default project by accident. */
export function agentWebProjectSettingsUrl(workspace?: string): string {
    return workspace ? `/settings/project?workspace=${encodeURIComponent(workspace)}` : '/settings/project';
}

/** Empty project details: shown when the gateway cannot read the workspace. */
export const EMPTY_AGENT_WEB_PROJECT_INFO: AgentWebWorkspaceInfo = { workspace: '', git: { available: false, modified: 0 }, metadata: {} };

/** Load project details without breaking the menu when the RPC fails. */
export async function loadAgentWebProjectInfo(
    load: (workspace?: string) => Promise<AgentWebWorkspaceInfo>,
    workspace?: string
): Promise<AgentWebWorkspaceInfo> {
    try {
        return await load(workspace);
    } catch {
        return EMPTY_AGENT_WEB_PROJECT_INFO;
    }
}

export interface AgentWebProjectMenuItem {
    id: string;
    label: string;
    workspace?: string;
    sessionCount: number;
    sessionId: string;
}

/** Build the project picker only from session catalog records trusted by the gateway. */
export function buildAgentWebProjectMenu(sessions: AgentWebSessionSummary[]): AgentWebProjectMenuItem[] {
    const groups = new Map<string, AgentWebProjectMenuItem>();
    for (const session of sessions) {
        const id = String(session.projectId || '').trim();
        if (!id) continue;
        const existing = groups.get(id);
        if (existing) {
            existing.sessionCount += 1;
            continue;
        }
        const raw = id.replace(/^workspace:/, '').replace(/[\\/]+$/, '');
        const parts = raw.split(/[\\/]+/).filter(Boolean);
        groups.set(id, {
            id,
            label: parts[parts.length - 1] || raw || id,
            workspace: String(session.workspace || '').trim() || undefined,
            sessionCount: 1,
            sessionId: session.id
        });
    }
    return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
