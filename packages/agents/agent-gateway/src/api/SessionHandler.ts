import * as http from 'http';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { AgentRuntime, MemoryStore, SessionStore, AgentTurnStartedEvent, AgentTurnCompletedEvent, AgentStreamChunkEvent, AgentErrorEvent, AgentTurnCancelledEvent, deriveSectionInfos } from '@tsdi/agent';
import { EventHandler } from '@tsdi/core';
import { GatewayRoute } from '../contracts/GatewayRoute';
import { SessionInfo, SessionProjectGroup, SessionThreadGroup, AgentSessionSectionInfo } from '../contracts/SessionInfo';
import { getRequestPrincipalId } from '../auth/AuthMiddleware';
import { buildSessionRoutes } from './session-routes';
import { SessionOwnerStore } from '../auth/SessionOwnerStore';
import { QuestionStore } from '../app-rpc/QuestionStore';

/**
 * Session management API — GET /api/sessions, GET /api/sessions/projects, GET /api/sessions/:id/messages, DELETE /api/sessions/:id.
 * Mirrors zeroclaw-gateway's session management endpoints.
 */
@Injectable()
export class SessionHandler {
    private sessionIds = new Set<string>();
    private activeSessionIds = new Set<string>();

    constructor(
        private runtime: AgentRuntime,
        private sessions: SessionStore,
        private owners: SessionOwnerStore,
        @Optional() @Inject(MemoryStore) private memory?: MemoryStore | null,
        @Optional() @Inject(QuestionStore) private questionStore?: QuestionStore | null
    ) {
    }

    /** Track a session ID (called when a new session is created) */
    track(sessionId: string): void {
        this.sessionIds.add(sessionId);
    }

    @EventHandler(AgentTurnStartedEvent)
    onTurnStarted(event: AgentTurnStartedEvent): void {
        this.track(event.sessionId);
        this.activeSessionIds.add(event.sessionId);
        this.questionStore?.clearSession(event.sessionId);
    }

    @EventHandler(AgentTurnCompletedEvent)
    onTurnCompleted(event: AgentTurnCompletedEvent): void {
        this.track(event.sessionId);
        this.activeSessionIds.delete(event.sessionId);
    }

    @EventHandler(AgentStreamChunkEvent)
    onStreamChunk(event: AgentStreamChunkEvent): void {
        this.track(event.sessionId);
    }

    @EventHandler(AgentErrorEvent)
    onError(event: AgentErrorEvent): void {
        this.track(event.sessionId);
        this.activeSessionIds.delete(event.sessionId);
    }

    @EventHandler(AgentTurnCancelledEvent)
    onTurnCancelled(event: AgentTurnCancelledEvent): void {
        this.track(event.sessionId);
        this.activeSessionIds.delete(event.sessionId);
    }

    getRoutes(): GatewayRoute[] { return buildSessionRoutes(this); }

    async listSessionInfos(principalId?: string, includeArchived = false, includeAutomation = false): Promise<SessionInfo[]> {
        const infos: SessionInfo[] = [];
        const ids = Array.from(new Set([...(await this.sessions.listSessionIds()), ...this.sessionIds]));
        const ownedIds = await this.owners.listOwned(ids, principalId);
        // Facts carry the session row + message counts, so listing sessions no
        // longer deserializes every transcript in the library.
        const factById = new Map((await this.sessions.listSessionFacts(ownedIds)).map(fact => [fact.sessionId, fact]));
        for (const id of ownedIds) {
            const state = factById.get(id) ?? await this.sessions.get(id);
            if (!includeAutomation && state.sessionRole === 'automation') {
                continue;
            }
            if (state.archived && !includeArchived) {
                continue;
            }
            const projectKey = this.resolveProjectKey(state);
            infos.push({
                id,
                sessionId: id,
                createdAt: state.createdAt ?? 0,
                lastActiveAt: state.updatedAt ?? state.createdAt ?? 0,
                messageCount: 'messageCount' in state ? state.messageCount : state.messages.length,
                summary: state.summary,
                title: state.title,
                pinned: !!state.pinned,
                archived: !!state.archived,
                workspace: state.workspace,
                projectKey,
                projectId: state.projectId ?? undefined,
                primaryThreadId: state.primaryThreadId ?? undefined,
                originThreadId: state.originThreadId ?? undefined,
                sessionRole: state.sessionRole ?? undefined,
                rootRequest: state.rootRequest ?? undefined,
                focusSummary: state.focusSummary ?? undefined,
                threadStatus: state.threadStatus ?? undefined,
                sections: 'messageCount' in state ? deriveSectionInfos(state.sections, undefined, state.sectionMessageCounts) : deriveSectionInfos(state.sections, state.messages)
            });
        }
        return infos.sort((left, right) => {
            const pinnedDelta = Number(!!right.pinned) - Number(!!left.pinned);
            if (pinnedDelta !== 0) {
                return pinnedDelta;
            }
            const leftProjectKey = String(left.projectKey || '').trim();
            const rightProjectKey = String(right.projectKey || '').trim();
            if (leftProjectKey !== rightProjectKey) {
                return leftProjectKey.localeCompare(rightProjectKey);
            }
            const leftWorkspace = String(left.workspace || '').trim();
            const rightWorkspace = String(right.workspace || '').trim();
            if (leftWorkspace !== rightWorkspace) {
                return leftWorkspace.localeCompare(rightWorkspace);
            }
            const activityDelta = (right.lastActiveAt ?? 0) - (left.lastActiveAt ?? 0);
            if (activityDelta !== 0) {
                return activityDelta;
            }
            return left.id.localeCompare(right.id);
        });
    }

    groupSessionInfos(infos: SessionInfo[]): SessionProjectGroup[] {
        const buckets = new Map<string, SessionInfo[]>();
        for (const info of infos) {
            const projectKey = this.resolveProjectKey(info);
            const bucket = buckets.get(projectKey) ?? [];
            bucket.push(info);
            buckets.set(projectKey, bucket);
        }

        return Array.from(buckets.entries())
            .map(([projectKey, sessions]) => {
                const orderedSessions = sessions.slice().sort((left, right) => {
                    const pinnedDelta = Number(!!right.pinned) - Number(!!left.pinned);
                    if (pinnedDelta !== 0) {
                        return pinnedDelta;
                    }
                    const activityDelta = (right.lastActiveAt ?? 0) - (left.lastActiveAt ?? 0);
                    if (activityDelta !== 0) {
                        return activityDelta;
                    }
                    return left.id.localeCompare(right.id);
                });
                const representative = orderedSessions[0];
                const workspace = String(representative?.workspace || '').trim();
                const projectId = String(representative?.projectId || '').trim() || undefined;
                const primaryThreadId = String(representative?.primaryThreadId || '').trim() || undefined;
                const sessionRole = String(representative?.sessionRole || '').trim() || undefined;
                const rootRequest = String(representative?.rootRequest || '').trim() || undefined;
                const focusSummary = String(representative?.focusSummary || '').trim() || undefined;
                return {
                    projectKey,
                    projectId,
                    workspace,
                    primaryThreadId,
                    sessionRole,
                    rootRequest,
                    focusSummary,
                    label: this.resolveProjectLabel(representative),
                    sessions: orderedSessions,
                    sessionCount: sessions.length,
                    lastActiveAt: Math.max(...sessions.map(session => session.lastActiveAt ?? 0), 0)
                };
            })
            .sort((left, right) => {
                const leftLabel = String(left.label || left.projectId || left.workspace || '').trim();
                const rightLabel = String(right.label || right.projectId || right.workspace || '').trim();
                if (leftLabel !== rightLabel) {
                    return leftLabel.localeCompare(rightLabel);
                }
                const leftProjectKey = String(left.projectKey || '').trim();
                const rightProjectKey = String(right.projectKey || '').trim();
                if (leftProjectKey !== rightProjectKey) {
                    return leftProjectKey.localeCompare(rightProjectKey);
                }
                const activityDelta = right.lastActiveAt - left.lastActiveAt;
                if (activityDelta !== 0) {
                    return activityDelta;
                }
                return left.workspace.localeCompare(right.workspace);
            });
    }

    groupThreadInfos(infos: SessionInfo[]): SessionThreadGroup[] {
        const buckets = new Map<string, SessionInfo[]>();
        for (const info of infos) {
            const threadId = this.resolveThreadId(info);
            const bucket = buckets.get(threadId) ?? [];
            bucket.push(info);
            buckets.set(threadId, bucket);
        }

        return Array.from(buckets.entries())
            .map(([threadId, sessions]) => {
                const orderedSessions = sessions.slice().sort((left, right) => {
                    const pinnedDelta = Number(!!right.pinned) - Number(!!left.pinned);
                    if (pinnedDelta !== 0) {
                        return pinnedDelta;
                    }
                    const activityDelta = (right.lastActiveAt ?? 0) - (left.lastActiveAt ?? 0);
                    if (activityDelta !== 0) {
                        return activityDelta;
                    }
                    return left.id.localeCompare(right.id);
                });
                const representative = orderedSessions[0];
                const role = String(representative?.sessionRole || '').trim() || undefined;
                return {
                    threadId,
                    projectId: String(representative?.projectId || '').trim() || undefined,
                    workspace: String(representative?.workspace || '').trim(),
                    title: String(representative?.focusSummary || representative?.rootRequest || '').trim() || undefined,
                    rootRequest: String(representative?.rootRequest || '').trim() || undefined,
                    status: representative?.threadStatus ?? (role === 'review' ? 'completed' : 'active'),
                    stage: role === 'review' ? 'review'
                        : role === 'worker' ? 'implementation'
                        : role === 'branch' ? 'discovery' : undefined,
                    originThreadId: String(representative?.originThreadId || '').trim() || undefined,
                    currentSessionId: representative?.id,
                    sections: representative?.sections,
                    sessionCount: sessions.length,
                    createdAt: Math.min(...sessions.map(session => session.createdAt ?? 0), 0) || undefined,
                    updatedAt: Math.max(...sessions.map(session => session.lastActiveAt ?? 0), 0) || undefined,
                    lastActiveAt: Math.max(...sessions.map(session => session.lastActiveAt ?? 0), 0),
                    sessions: orderedSessions
                };
            })
            .sort((left, right) => {
                const activityDelta = right.lastActiveAt - left.lastActiveAt;
                if (activityDelta !== 0) {
                    return activityDelta;
                }
                return left.threadId.localeCompare(right.threadId);
            });
    }

    private resolveThreadId(state: { sessionId?: string; id?: string; primaryThreadId?: string | null }): string {
        const primaryThreadId = String(state.primaryThreadId || '').trim();
        if (primaryThreadId) {
            return primaryThreadId;
        }
        return `session:${String(state.sessionId || state.id || '').trim()}`;
    }

    private resolveProjectKey(state: { sessionId?: string; id?: string; projectId?: string | null; workspace?: string | null; primaryThreadId?: string | null }): string {
        const projectId = String(state.projectId || '').trim();
        if (projectId) {
            return `project:${projectId}`;
        }
        const primaryThreadId = String(state.primaryThreadId || '').trim();
        if (primaryThreadId) {
            return `thread:${primaryThreadId}`;
        }
        const workspace = String(state.workspace || '').trim();
        if (workspace) {
            return `workspace:${workspace}`;
        }
        return `session:${String(state.sessionId || state.id || '').trim()}`;
    }

    private resolveProjectLabel(state?: { projectId?: string | null; workspace?: string | null; primaryThreadId?: string | null; rootRequest?: string | null; focusSummary?: string | null; sessionId?: string; id?: string }): string {
        if (!state) {
            return 'session';
        }
        const projectId = String(state.projectId || '').trim();
        if (projectId) {
            return projectId;
        }
        const focusSummary = String(state.focusSummary || '').trim();
        if (focusSummary) {
            return focusSummary;
        }
        const workspace = String(state.workspace || '').trim();
        if (workspace) {
            return workspace;
        }
        const primaryThreadId = String(state.primaryThreadId || '').trim();
        if (primaryThreadId) {
            return primaryThreadId;
        }
        const rootRequest = String(state.rootRequest || '').trim();
        if (rootRequest) {
            return rootRequest;
        }
        return state.sessionId || state.id || 'session';
    }

    private async ensureAccess(req: http.IncomingMessage, res: http.ServerResponse, sessionId: string): Promise<boolean> {
        const principalId = getRequestPrincipalId(req);
        if (await this.owners.isAuthorized(sessionId, principalId)) {
            return true;
        }
        res.writeHead(403, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ error: 'forbidden' }));
        return false;
    }

    private buildExportFileName(sessionId: string, exportedAt: number, format: 'json' | 'jsonl'): string {
        const ext = format === 'jsonl' ? 'jsonl' : 'json';
        const stamp = new Date(exportedAt).toISOString().replace(/[:.]/g, '-');
        const safeSessionId = String(sessionId || 'session').replace(/[^a-zA-Z0-9._-]+/g, '-');
        return `agent-session-${safeSessionId}-${stamp}.${ext}`;
    }

    private serializeSessionExport(
        format: 'json' | 'jsonl',
        exportedAt: number,
        session: Record<string, any>,
        messages: Array<Record<string, any>>,
        toolCalls: Array<Record<string, any>>
    ): string {
        if (format === 'jsonl') {
            const lines = [
                JSON.stringify({ type: 'session', exportedAt, session }),
                ...messages.map(message => JSON.stringify({ type: 'message', message })),
                ...toolCalls.map(toolCall => JSON.stringify({ type: 'tool_call', toolCall }))
            ];
            return `${lines.join('\n')}\n`;
        }
        return JSON.stringify({
            type: 'session_export',
            format,
            exportedAt,
            session,
            messages,
            toolCalls
        }, null, 2);
    }

    private collectExportToolCalls(messages: Array<Record<string, any>>): Array<Record<string, any>> {
        const records: Array<Record<string, any>> = [];
        for (const message of messages || []) {
            const toolCalls = Array.isArray(message?.metadata?.toolCalls)
                ? message.metadata.toolCalls
                : [];
            for (const toolCall of toolCalls) {
                if (!toolCall || typeof toolCall !== 'object') {
                    continue;
                }
                const id = typeof toolCall.id === 'string' ? toolCall.id : '';
                const name = typeof toolCall.name === 'string' ? toolCall.name : '';
                if (!id && !name) {
                    continue;
                }
                records.push({
                    id: id || null,
                    name: name || null,
                    input: toolCall.input ?? null,
                    messageId: message.id,
                    createdAt: message.createdAt
                });
            }
        }
        return records;
    }
}
