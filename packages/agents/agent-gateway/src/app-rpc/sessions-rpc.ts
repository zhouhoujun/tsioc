import {
    applyNavFilter,
    buildNavTree,
    NavFilter,
    NavSessionSource,
    projectSessionEvents,
    verifySessionEventProjection
} from '@tsdi/agent';
import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { requireSessionId, requireString } from './request-helpers';
import { listAllSessionEvents } from './session-events-paging';
import { normalizeDelegationModeValue, normalizeSandboxMode } from './session-mode';
import {
    buildExportFileName,
    collectExportToolCalls,
    resolveExportContentType,
    resolveExportFormat,
    serializeSessionExport
} from './session-export';

interface SessionsRpcHost {
    sessionHandler: {
        listSessionInfos(principalId?: string, includeArchived?: boolean, includeAutomation?: boolean): Promise<any[]>;
        groupSessionInfos(infos: any[]): any[];
        groupThreadInfos(infos: any[]): any[];
        track(sessionId: string): void;
    };
    sessions: any;
    owners: { listOwned(ids: string[], principalId?: string): Promise<string[]>; unbind(sessionId: string): Promise<void> };
    memory: { deleteBySession(sessionId: string): Promise<any> };
    runtime: any;
    shares?: any;
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
}

export async function listSessions(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any[]> {
    return host.sessionHandler.listSessionInfos(context.principalId, params?.includeArchived === true, params?.includeAutomation === true);
}

export async function listSessionProjects(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any[]> {
    return host.sessionHandler.groupSessionInfos(await host.sessionHandler.listSessionInfos(context.principalId, false, params?.includeAutomation === true));
}

export async function listSessionThreads(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any[]> {
    return host.sessionHandler.groupThreadInfos(await host.sessionHandler.listSessionInfos(context.principalId, false, params?.includeAutomation === true));
}

export async function queryNav(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const infos = await host.sessionHandler.listSessionInfos(context.principalId, params?.includeArchived === true, params?.includeAutomation === true);
    const ownedIds = new Set(infos.map(info => info.id));
    const sessions: NavSessionSource[] = infos.map(info => ({
        id: info.id,
        workspace: info.workspace,
        projectId: info.projectId,
        primaryThreadId: info.primaryThreadId,
        sessionRole: info.sessionRole,
        status: info.threadStatus,
        title: info.title,
        summary: info.summary,
        messageCount: info.messageCount,
        pinned: info.pinned,
        archived: info.archived,
        lastActiveAt: info.lastActiveAt,
        createdAt: info.createdAt
    }));
    const [projects, threads] = await Promise.all([
        host.sessions.listProjects(),
        host.sessions.listThreads()
    ]);
    const ownedProjects = projects
        .filter((project: any) => project.sessionIds.some((id: string) => ownedIds.has(id)))
        .map((project: any) => ({ ...project, sessionIds: project.sessionIds.filter((id: string) => ownedIds.has(id)) }));
    const ownedThreads = threads
        .filter((thread: any) => thread.sessionIds.some((id: string) => ownedIds.has(id)))
        .map((thread: any) => ({ ...thread, sessionIds: thread.sessionIds.filter((id: string) => ownedIds.has(id)) }));
    const filter = params?.filter && typeof params.filter === 'object' ? params.filter as NavFilter : undefined;
    return applyNavFilter(buildNavTree(ownedProjects, ownedThreads, sessions, Date.now()), filter);
}

export async function getSessionMessages(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const page = await host.sessions.listMessagesPage(
        sessionId,
        {
            limit: typeof params?.limit === 'number' ? params.limit : undefined,
            cursor: typeof params?.cursor === 'string' ? params.cursor : undefined,
            before: !!params?.before
        },
        (cursor: string) => new AppRpcError(-32602, `Invalid params: cursor message '${cursor}' not found`)
    );
    const sections = (await host.sessions.listSections(sessionId))
        .map((section: any) => ({ ...section }));
    const goalSummary = typeof host.runtime.getSessionGoal === 'function'
        ? await host.runtime.getSessionGoal(sessionId)
        : undefined;
    const result: Record<string, any> = {
        sessionId,
        messages: page.messages,
        sections,
        goalSummary,
        nextCursor: page.nextCursor,
        hasMore: page.hasMore
    };
    if (params?.projection === true) {
        try {
            const events = await listAllSessionEvents(host.sessions, sessionId);
            result.projection = projectSessionEvents(sessionId, events);
            const state = await host.sessions.get(sessionId);
            result.verification = verifySessionEventProjection(
                sessionId,
                events,
                (state?.messages || []).map((message: any) => ({ id: message.id, role: message.role }))
            );
        } catch {
            // Event projection is a shadow read; the transcript remains authoritative.
            result.projection = undefined;
        }
    }
    return result;
}

export async function listSessionSections(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.sessions.listSections(sessionId);
}

export async function createSessionSection(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
    host.sessionHandler.track(sessionId);
    const label = requireString(params?.label, 'section label');
    const beforeId = typeof params?.beforeId === 'string' && params.beforeId.trim() ? params.beforeId.trim() : undefined;
    const section = await host.sessions.addSection(sessionId, label, beforeId);
    return { sessionId, section };
}

export async function renameSessionSection(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const sectionId = requireString(params?.sectionId, 'sectionId');
    const label = requireString(params?.label, 'section label');
    await host.sessions.renameSection(sessionId, sectionId, label);
    return { updated: true, sessionId, sectionId, label };
}

export async function moveSessionSection(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const sectionId = requireString(params?.sectionId, 'sectionId');
    const beforeId = typeof params?.beforeId === 'string' && params.beforeId.trim() ? params.beforeId.trim() : undefined;
    await host.sessions.moveSection(sessionId, sectionId, beforeId);
    return { updated: true, sessionId, sectionId, beforeId };
}

export async function deleteSessionSection(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const sectionId = requireString(params?.sectionId, 'sectionId');
    await host.sessions.deleteSection(sessionId, sectionId);
    return { deleted: true, sessionId, sectionId };
}

export async function searchSessions(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const query = requireString(params?.query, 'session.search query');
    const requestedLimit = typeof params?.limit === 'number' && params.limit > 0 ? Math.floor(params.limit) : undefined;
    const limit = requestedLimit ? Math.min(requestedLimit, 100) : undefined;
    const results = await host.runtime.searchSessions(query, { limit });
    if (!context.principalId) {
        return results;
    }
    const ownedIds = await host.owners.listOwned(results.map((result: any) => result.sessionId), context.principalId);
    const owned = new Set(ownedIds);
    return results.filter((result: any) => owned.has(result.sessionId));
}

export async function deleteSession(host: SessionsRpcHost, sessionId: string, context: AppRpcRequestContext): Promise<any> {
    await host.ensureSessionAccess(sessionId, context);
    await host.owners.unbind(sessionId);
    await host.sessions.delete(sessionId);
    await host.memory.deleteBySession(sessionId);
    return { deleted: true, sessionId };
}

export async function setSessionTitle(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const title = typeof params?.title === 'string' ? params.title : undefined;
    await host.sessions.setTitle(sessionId, title);
    return { updated: true, sessionId, title };
}

export async function setSessionPinned(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const pinned = !!params?.pinned;
    await host.sessions.setPinned(sessionId, pinned);
    return { updated: true, sessionId, pinned };
}

export async function setSessionArchived(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const archived = !!params?.archived;
    await host.sessions.setArchived(sessionId, archived);
    return { updated: true, sessionId, archived };
}

export async function createSessionShare(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    if (!host.shares) {
        throw new AppRpcError(-32603, 'Session sharing is not available in this gateway.');
    }
    const state = await host.sessions.get(sessionId);
    const snapshot = host.shares.create({
        sessionId,
        title: state.title,
        summary: state.summary,
        messages: await host.runtime.getMessages(sessionId)
    }, state.workspace);
    return { id: snapshot.id, token: snapshot.token, url: `/api/share/${snapshot.token}`, createdAt: snapshot.createdAt };
}

export async function revokeSessionShare(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const token = String(params?.token || '').trim();
    if (!token) {
        throw new AppRpcError(-32602, 'token required');
    }
    const snapshot = host.shares?.get(token);
    if (!snapshot) {
        return { revoked: false, reason: 'share not found' };
    }
    await host.ensureSessionAccess(snapshot.sessionId, context);
    host.shares?.revoke(token);
    return { revoked: true, token };
}

export async function listSessionShares(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.shares?.listBySession(sessionId) || [];
}

export async function createSessionSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const label = typeof params?.label === 'string' ? params.label : undefined;
    const snapshotId = await host.sessions.snapshot(sessionId, label);
    return { snapshotId, sessionId };
}

export async function listSessionSnapshots(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.sessions.listSnapshots(sessionId);
}

export async function restoreSessionSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const snapshotId = String(params?.snapshotId || '').trim();
    if (!snapshotId) {
        throw new Error('snapshotId required');
    }
    await host.sessions.restoreSnapshot(sessionId, snapshotId);
    return { restored: true, sessionId, snapshotId };
}

export async function deleteSessionSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const snapshotId = String(params?.snapshotId || '').trim();
    if (!snapshotId) {
        throw new Error('snapshotId required');
    }
    await host.sessions.deleteSnapshot(sessionId, snapshotId);
    return { deleted: true, sessionId, snapshotId };
}

export async function createGitStepSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = await host.sessions.get(sessionId);
    const workspace = String(state.workspace || '').trim();
    if (!workspace) {
        throw new Error('session has no workspace configured');
    }
    const messageId = typeof params?.messageId === 'string' ? params.messageId.trim() : '';
    const snapshot = await host.runtime.captureGitStepSnapshot(sessionId, workspace, messageId);
    if (!snapshot) {
        return { captured: false, sessionId, reason: 'workspace is not a git repo or has no tracked changes' };
    }
    return { captured: true, sessionId, snapshot };
}

export async function listGitStepSnapshots(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return await host.runtime.listGitStepSnapshots(sessionId);
}

export async function diffGitStepSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const ref = String(params?.ref || params?.snapshotId || params?.messageId || '').trim();
    if (!ref) {
        throw new Error('ref (messageId or snapshotId) required');
    }
    const diff = await host.runtime.diffGitStepSnapshot(sessionId, ref);
    if (!diff) {
        throw new Error(`no git step snapshot found for ${ref}`);
    }
    return diff;
}

export async function revertGitStepSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const messageId = String(params?.messageId || params?.ref || '').trim();
    if (!messageId) {
        throw new Error('messageId required');
    }
    return host.runtime.revertGitStepSnapshot(sessionId, messageId);
}

export async function unrevertGitStepSnapshot(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.runtime.unrevertGitStepSnapshot(sessionId);
}

export async function exportSession(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const state = await host.sessions.get(sessionId);
    const format = resolveExportFormat(params?.format);
    const messages = Array.isArray(state.messages) ? state.messages.slice() : await host.runtime.getMessages(sessionId);
    const toolCalls = collectExportToolCalls(messages);
    const exportedAt = Date.now();
    const session = {
        id: sessionId,
        createdAt: state.createdAt ?? null,
        updatedAt: state.updatedAt ?? null,
        summary: state.summary ?? null,
        workspace: state.workspace ?? null,
        projectId: state.projectId ?? null,
        primaryThreadId: state.primaryThreadId ?? null,
        originThreadId: state.originThreadId ?? null,
        sessionRole: state.sessionRole ?? null,
        rootRequest: state.rootRequest ?? null,
        focusSummary: state.focusSummary ?? null,
        threadStatus: state.threadStatus ?? null,
        messageCount: messages.length,
        toolCallCount: toolCalls.length
    };
    return {
        sessionId,
        format,
        exportedAt,
        fileName: buildExportFileName(sessionId, exportedAt, format),
        contentType: resolveExportContentType(format),
        content: serializeSessionExport(format, exportedAt, session, messages, toolCalls),
        session,
        messages,
        toolCalls
    };
}

export async function setSessionPlanMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const enabled = params?.enabled === true;
    host.runtime.setPlanMode(sessionId, enabled);
    return { sessionId, enabled };
}

export async function getSessionPlanMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return { sessionId, enabled: host.runtime.isPlanMode(sessionId) };
}

export function listSessionArchetypes(host: SessionsRpcHost): any {
    const profiles = host.runtime.listAgentProfiles?.() || [];
    return {
        profiles: profiles.map((profile: any) => ({
            name: String(profile?.name || ''),
            description: profile?.description ? String(profile.description) : undefined,
            mode: profile?.mode ? String(profile.mode) : undefined,
            model: profile?.model ? String(profile.model) : undefined,
            readOnly: profile?.readOnly === true,
            permissions: profile?.permissions || undefined
        })).filter((profile: any) => !!profile.name)
    };
}

export async function setSessionArchetype(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const archetype = params?.archetype ? String(params.archetype) : undefined;
    host.runtime.setSessionArchetype(sessionId, archetype);
    return { sessionId, archetype: host.runtime.getSessionArchetype(sessionId) };
}

export async function getSessionArchetype(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return {
        sessionId,
        archetype: host.runtime.getSessionArchetype(sessionId),
        available: host.runtime.listArchetypes()
    };
}

export async function setSessionSandboxMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const mode = normalizeSandboxMode(params?.mode);
    host.runtime.setSessionSandboxMode(sessionId, mode);
    return { sessionId, mode: mode ?? 'default' };
}

export async function getSessionSandboxMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return { sessionId, mode: host.runtime.getSessionSandboxMode(sessionId) ?? 'default' };
}

export async function setSessionDelegationMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const mode = normalizeDelegationModeValue(params?.mode);
    host.runtime.setSessionDelegationMode(sessionId, mode);
    return { sessionId, mode: mode ?? host.runtime.getSessionDelegationMode(sessionId) };
}

export async function getSessionDelegationMode(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return { sessionId, mode: host.runtime.getSessionDelegationMode(sessionId) };
}

export async function listFileSnapshots(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    const snapshots = host.runtime.listFileSnapshots(sessionId).map((snapshot: any) => ({
        filePath: snapshot.filePath,
        timestamp: snapshot.timestamp,
        toolName: snapshot.toolName,
        toolCallId: snapshot.toolCallId,
        files: (snapshot.files || []).map((part: any) => part.filePath)
    }));
    return { sessionId, snapshots };
}

export async function undoFile(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.runtime.undoFileChange(sessionId);
}

export async function redoFile(host: SessionsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = requireSessionId(params);
    await host.ensureSessionAccess(sessionId, context);
    return host.runtime.redoFileChange(sessionId);
}
