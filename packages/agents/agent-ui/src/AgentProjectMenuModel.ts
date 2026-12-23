import { catchError, defer, from, of, type Observable } from 'rxjs';
import { describeAgentConsoleProjectSummary, type AgentConsoleProjectSummary } from './AgentConsoleProjectSettings';
import type { AgentConsoleProjectMetadata, AgentConsoleWorkspaceInfo } from './AgentConsoleProjectMetadata';
import { agentWorkbenchProjectWorkspaces, type AgentWorkbenchProjectMetadataMap } from './AgentWorkbenchSessionProjection';

/** Human project label (workspace paths collapse to a name). */
export function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}

/** Minimal structural session shape the project projections depend on. */
export interface AgentProjectSessionSummary {
    id?: string;
    title?: string;
    projectId?: string;
    workspace?: string;
    lastActiveAt?: number;
    status?: string;
    pinned?: boolean;
    archived?: boolean;
}

/** Workspace details shared by web/console hosts. */
export type AgentProjectWorkspaceInfo = AgentConsoleWorkspaceInfo;

/** Minimal translator contract accepted by the shared project menu model. */
export interface AgentProjectMenuTranslator {
    text(key: string, params?: Record<string, unknown>): string;
}

/** Small project badge shared by the header trigger, details card and project switcher. */
export interface AgentWebProjectAvatar {
    glyph: string;
    style: string;
    iconUrl: string;
}

/** Renderer-neutral view model for the opencode-style project card. */
export interface AgentWebProjectDetailsView {
    label: string;
    workspace: string;
    workspaceUnavailable: string;
    gitAvailable: boolean;
    branch: string;
    changes: string;
    gitUnavailable: string;
    avatar: AgentWebProjectAvatar;
}

export interface AgentWebProjectMenuItem {
    id: string;
    label: string;
    workspace?: string;
    sessionCount: number;
    sessionId: string;
    color?: string;
    icon?: string;
    avatar: AgentWebProjectAvatar;
}

export interface AgentWebProjectGitDetail {
    workspace: string;
    gitAvailable: boolean;
    branch?: string;
    modified: number;
}

export interface AgentWebProjectOverview {
    metadata: Record<string, AgentConsoleProjectMetadata>;
    details: Record<string, AgentWebProjectGitDetail>;
}

/** Empty project details: shown when the gateway cannot read the workspace. */
export const EMPTY_AGENT_WEB_PROJECT_INFO: AgentProjectWorkspaceInfo = { workspace: '', git: { available: false, modified: 0 }, metadata: {} };

function projectText(translator: AgentProjectMenuTranslator): (key: string, fallback: string) => string {
    return (key, fallback) => {
        const webKey = key.replace(/^agent\.web\./, '');
        const value = translator?.text(webKey);
        return value && value !== webKey ? value : fallback;
    };
}

/** Same formatted project rows the terminal `/project info` prints. */
export function agentWebProjectSummary(info: AgentProjectWorkspaceInfo, translator: AgentProjectMenuTranslator): AgentConsoleProjectSummary {
    return describeAgentConsoleProjectSummary(info, projectText(translator));
}

/** Project details heading: stored metadata wins, otherwise the project label. */
export function agentWebProjectLabel(metadataName: string | undefined, projectId: string): string {
    return String(metadataName || projectLabel(projectId));
}

/** Match Home's project badges: a persisted color or a stable key-derived hue plus a glyph or image. */
export function agentWebProjectAvatar(label: string, id: string, color?: string, icon?: string): AgentWebProjectAvatar {
    const rawIcon = String(icon || '').trim();
    const iconUrl = /^(?:https?:\/\/|\/|data:image\/|\.{1,2}\/)/i.test(rawIcon) ? rawIcon : '';
    const fallback = Array.from(String(label || '').trim() || '?')[0] || '?';
    const glyph = rawIcon && !iconUrl ? (Array.from(rawIcon)[0] || fallback).toUpperCase() : fallback.toUpperCase();
    const match = /^#([0-9a-f]{6})$/i.exec(String(color || '').trim());
    if (match) {
        const value = parseInt(match[1], 16);
        const luminance = (0.299 * ((value >> 16) & 255) + 0.587 * ((value >> 8) & 255) + 0.114 * (value & 255)) / 255;
        return { glyph, iconUrl, style: `background:${match[0]};color:${luminance > 0.6 ? '#101010' : '#ffffff'}` };
    }
    let hash = 2166136261;
    for (const char of String(id || label || '')) {
        hash ^= char.charCodeAt(0);
        hash = Math.imul(hash, 16777619);
    }
    const hue = Math.abs(hash) % 360;
    return { glyph, iconUrl, style: `background:hsl(${hue} 42% 28%);color:hsl(${hue} 72% 80%)` };
}

export function agentWebProjectDetails(
    info: AgentProjectWorkspaceInfo | null | undefined,
    label: string,
    projectId: string,
    translator: AgentProjectMenuTranslator
): AgentWebProjectDetailsView {
    const text = projectText(translator);
    const workspace = String(info?.workspace || '').trim();
    const git = info?.git || { available: false, modified: 0 };
    const gitAvailable = git.available === true;
    const modified = Number(git.modified || 0);
    return {
        label,
        workspace,
        workspaceUnavailable: text('agent.web.workspaceUnavailable', 'Workspace unavailable'),
        gitAvailable,
        branch: String(git.branch || '').trim() || text('agent.web.gitBranchUnavailable', 'Unavailable'),
        changes: modified > 0
            ? `${modified} ${text('agent.web.gitChanges', 'changed files')}`
            : text('agent.web.projectNoChanges', 'No changes'),
        gitUnavailable: text('agent.web.gitUnavailable', 'Not a Git workspace'),
        avatar: agentWebProjectAvatar(label, projectId || workspace, info?.metadata?.color, info?.metadata?.icon)
    };
}

/** Load project details without breaking the menu when the RPC fails. */
export async function loadAgentWebProjectInfo(
    load: (workspace?: string) => Promise<AgentProjectWorkspaceInfo>,
    workspace?: string
): Promise<AgentProjectWorkspaceInfo> {
    try {
        return await load(workspace);
    } catch {
        return EMPTY_AGENT_WEB_PROJECT_INFO;
    }
}

/** Cold Observable projection of project details; failures render empty details. */
export function observeAgentWebProjectInfo(
    workspace: string | undefined,
    load: (workspace?: string) => Promise<AgentProjectWorkspaceInfo>,
    load$?: (workspace?: string) => Observable<AgentProjectWorkspaceInfo>
): Observable<AgentProjectWorkspaceInfo> {
    const source = load$ ? load$(workspace) : defer(() => from(loadAgentWebProjectInfo(load, workspace)));
    return source.pipe(catchError(() => of(EMPTY_AGENT_WEB_PROJECT_INFO)));
}

/** Load persisted project metadata for every distinct project workspace once. */
export async function loadAgentWebProjectMetadata(
    sessions: readonly AgentProjectSessionSummary[],
    load: (workspace: string) => Promise<AgentConsoleProjectMetadata>
): Promise<Record<string, AgentConsoleProjectMetadata>> {
    const workspaces = agentWorkbenchProjectWorkspaces(sessions as any);
    const ids = Object.keys(workspaces);
    if (!ids.length) {
        return {};
    }
    const pending = new Map<string, Promise<AgentConsoleProjectMetadata>>();
    const metadata: Record<string, AgentConsoleProjectMetadata> = {};
    const entries = await Promise.all(ids.map(async id => {
        const workspace = workspaces[id];
        let request = pending.get(workspace);
        if (!request) {
            request = Promise.resolve().then(() => load(workspace)).catch(() => ({}));
            pending.set(workspace, request);
        }
        return [id, await request] as const;
    }));
    for (const [id, value] of entries) {
        if (value && (value.name || value.color || value.icon)) {
            metadata[id] = value;
        }
    }
    return metadata;
}

/** Load persisted metadata plus scoped git hover details from `workspace.info` once per workspace. */
export async function loadAgentWebProjectOverview(
    sessions: readonly AgentProjectSessionSummary[],
    load: (workspace: string) => Promise<AgentProjectWorkspaceInfo>
): Promise<AgentWebProjectOverview> {
    const workspaces = agentWorkbenchProjectWorkspaces(sessions as any);
    const ids = Object.keys(workspaces);
    const metadata: Record<string, AgentConsoleProjectMetadata> = {};
    const details: Record<string, AgentWebProjectGitDetail> = {};
    if (!ids.length) {
        return { metadata, details };
    }
    const pending = new Map<string, Promise<AgentProjectWorkspaceInfo | undefined>>();
    const entries = await Promise.all(ids.map(async id => {
        const workspace = workspaces[id];
        let request = pending.get(workspace);
        if (!request) {
            request = Promise.resolve().then(() => load(workspace)).catch(() => undefined);
            pending.set(workspace, request);
        }
        return [id, workspace, await request] as const;
    }));
    for (const [id, workspace, info] of entries) {
        if (!info) continue;
        const value = info.metadata;
        if (value && (value.name || value.color || value.icon)) {
            metadata[id] = value;
        }
        details[id] = {
            workspace: String(info.workspace || workspace),
            gitAvailable: info.git?.available === true,
            ...(info.git?.branch ? { branch: String(info.git.branch) } : {}),
            modified: Number(info.git?.modified || 0)
        };
    }
    return { metadata, details };
}

/** Build the project picker only from session catalog records trusted by the gateway. */
export function buildAgentWebProjectMenu(
    sessions: AgentProjectSessionSummary[],
    metadataByProject: AgentWorkbenchProjectMetadataMap = {}
): AgentWebProjectMenuItem[] {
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
        const metadata = metadataByProject[id];
        const label = String(metadata?.name || '').trim() || parts[parts.length - 1] || raw || id;
        const color = metadata?.color ? String(metadata.color) : '';
        const icon = metadata?.icon ? String(metadata.icon) : '';
        groups.set(id, {
            id,
            label,
            workspace: String(session.workspace || '').trim() || undefined,
            sessionCount: 1,
            sessionId: session.id || '',
            ...(color ? { color } : {}),
            ...(icon ? { icon } : {}),
            avatar: agentWebProjectAvatar(label, id, color, icon)
        });
    }
    return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
