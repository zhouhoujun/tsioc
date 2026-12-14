/**
 * Project identity for browser routing, Home grouping and the shell chrome.
 *
 * Session records carry `projectKey` for the project/thread grouping of the
 * console. Branch/side sessions use `thread:<origin>` there, but a thread is
 * not a project: in the browser they still belong to the origin workspace
 * project, so Home and the URL must not invent a `thread:…` project.
 */
export interface AgentWebSessionProjectFields {
    projectId?: string;
    projectKey?: string;
    workspace?: string;
}

export function resolveAgentWebSessionProjectId(
    session: AgentWebSessionProjectFields | null | undefined,
    fallback = 'workspace'
): string {
    const projectId = String(session?.projectId || '').trim();
    if (projectId) {
        return projectId;
    }
    const projectKey = String(session?.projectKey || '').trim();
    if (projectKey && !projectKey.startsWith('thread:')) {
        return projectKey;
    }
    const workspace = String(session?.workspace || '').trim();
    if (workspace) {
        return workspace.startsWith('workspace:') ? workspace : `workspace:${workspace}`;
    }
    return projectKey || fallback;
}
