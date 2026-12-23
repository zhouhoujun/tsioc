import { parseAgentConsoleRoute } from '../web-console/routing';

/** Workspace of a routed session, independent of catalog timing. */
export function resolveAgentWebProjectWorkspace(sessionWorkspace: string | undefined, path: string): string {
    const projectId = String(parseAgentConsoleRoute(path)?.projectId || '');
    const routed = projectId.startsWith('workspace:') ? projectId.slice('workspace:'.length) : '';
    return String(sessionWorkspace || routed || '').trim();
}

/** Project settings route stays workspace-scoped so it never edits the default project by accident. */
export function agentWebProjectSettingsUrl(workspace?: string): string {
    return workspace ? `/settings/project?workspace=${encodeURIComponent(workspace)}` : '/settings/project';
}
