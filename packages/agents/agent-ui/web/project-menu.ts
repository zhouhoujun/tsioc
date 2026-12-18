import type { AgentWebSessionSummary } from '../web-console/session-catalog';
import type { AgentWebWorkspaceInfo } from '../web-console/workspace-service';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { describeAgentConsoleProjectSummary, type AgentConsoleProjectSummary } from '../src/AgentConsoleProjectSettings';
import type { AgentConsoleProjectMetadata } from '../src/AgentConsoleProjectMetadata';
import { agentWorkbenchProjectWorkspaces, type AgentWorkbenchProjectMetadataMap } from '../src/AgentWorkbenchSessionProjection';
import { projectLabel } from './shell-model';
import type { AgentWebTranslator } from './web-i18n';

/** Workspace of a routed session, independent of catalog timing. */
export function resolveAgentWebProjectWorkspace(sessionWorkspace: string | undefined, path: string): string {
    const projectId = String(parseAgentConsoleRoute(path)?.projectId || '');
    const routed = projectId.startsWith('workspace:') ? projectId.slice('workspace:'.length) : '';
    return String(sessionWorkspace || routed || '').trim();
}

/** Same formatted project rows the terminal `/project info` prints. */
export function agentWebProjectSummary(info: AgentWebWorkspaceInfo, translator: AgentWebTranslator): AgentConsoleProjectSummary {
    return describeAgentConsoleProjectSummary(info, webProjectText(translator));
}

/** Project details heading: stored metadata wins, otherwise the project label. */
export function agentWebProjectLabel(metadataName: string | undefined, projectId: string): string {
    return String(metadataName || projectLabel(projectId));
}

function webProjectText(translator: AgentWebTranslator): (key: string, fallback: string) => string {
    return (key, fallback) => {
        const webKey = key.replace(/^agent\.web\./, '');
        const value = translator.text(webKey);
        return value && value !== webKey ? value : fallback;
    };
}

/** Small project badge shared by the header trigger, details card and project switcher. */
export interface AgentWebProjectAvatar {
    glyph: string;
    style: string;
    iconUrl: string;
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

export function agentWebProjectDetails(
    info: AgentWebWorkspaceInfo | null | undefined,
    label: string,
    projectId: string,
    translator: AgentWebTranslator
): AgentWebProjectDetailsView {
    const text = webProjectText(translator);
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
    color?: string;
    icon?: string;
    avatar: AgentWebProjectAvatar;
}

/** Load persisted project metadata for every distinct project workspace once. */
export async function loadAgentWebProjectMetadata(
    sessions: readonly AgentWebSessionSummary[],
    load: (workspace: string) => Promise<AgentConsoleProjectMetadata>
): Promise<Record<string, AgentConsoleProjectMetadata>> {
    const workspaces = agentWorkbenchProjectWorkspaces(sessions);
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

/** Load persisted metadata plus scoped git hover details from `workspace.info` once per workspace. */
export async function loadAgentWebProjectOverview(
    sessions: readonly AgentWebSessionSummary[],
    load: (workspace: string) => Promise<AgentWebWorkspaceInfo>
): Promise<AgentWebProjectOverview> {
    const workspaces = agentWorkbenchProjectWorkspaces(sessions);
    const ids = Object.keys(workspaces);
    const metadata: Record<string, AgentConsoleProjectMetadata> = {};
    const details: Record<string, AgentWebProjectGitDetail> = {};
    if (!ids.length) {
        return { metadata, details };
    }
    const pending = new Map<string, Promise<AgentWebWorkspaceInfo | undefined>>();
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
    sessions: AgentWebSessionSummary[],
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
            sessionId: session.id,
            ...(color ? { color } : {}),
            ...(icon ? { icon } : {}),
            avatar: agentWebProjectAvatar(label, id, color, icon)
        });
    }
    return [...groups.values()].sort((a, b) => a.label.localeCompare(b.label));
}
