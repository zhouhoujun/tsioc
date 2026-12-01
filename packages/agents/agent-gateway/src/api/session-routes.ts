import { GatewayRoute, RouteHandler } from '../contracts/GatewayRoute';
import { getRequestPrincipalId } from '../auth/AuthMiddleware';

/** Session REST routes; kept out of SessionHandler to keep both files bounded. */
export function buildSessionRoutes(api: any): GatewayRoute[] {
        const listSessions: RouteHandler = async (req, res) => {
            const includeAutomation = new URL(req.url || '/', 'http://gateway.local').searchParams.get('includeAutomation') === 'true';
            const infos = await api.listSessionInfos(getRequestPrincipalId(req), false, includeAutomation);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(infos));
        };

        const listProjects: RouteHandler = async (req, res) => {
            const includeAutomation = new URL(req.url || '/', 'http://gateway.local').searchParams.get('includeAutomation') === 'true';
            const groups = api.groupSessionInfos(await api.listSessionInfos(getRequestPrincipalId(req), false, includeAutomation));
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(groups));
        };

        const listThreads: RouteHandler = async (req, res) => {
            const includeAutomation = new URL(req.url || '/', 'http://gateway.local').searchParams.get('includeAutomation') === 'true';
            const groups = api.groupThreadInfos(await api.listSessionInfos(getRequestPrincipalId(req), false, includeAutomation));
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(groups));
        };

        const getMessages: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            try {
                const messages = await api.runtime.getMessages(sessionId);
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify(messages));
            } catch {
                res.writeHead(404).end(JSON.stringify({ error: 'session not found' }));
            }
        };

        const exportSession: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const host = req.headers?.host ?? 'localhost';
            const url = new URL(req.url ?? `/api/sessions/${sessionId}/export`, `http://${host}`);
            const format = url.searchParams.get('format')?.trim().toLowerCase() === 'jsonl'
                ? 'jsonl'
                : 'json';
            try {
                const state = await api.sessions.get(sessionId);
                const messages = await api.runtime.getMessages(sessionId);
                const toolCalls = api.collectExportToolCalls(messages);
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
                res.writeHead(200, {
                    'Content-Type': format === 'jsonl'
                        ? 'application/x-ndjson; charset=utf-8'
                        : 'application/json; charset=utf-8',
                    'Content-Disposition': `attachment; filename="${api.buildExportFileName(sessionId, exportedAt, format)}"`
                }).end(api.serializeSessionExport(format, exportedAt, session, messages, toolCalls));
            } catch {
                res.writeHead(404).end(JSON.stringify({ error: 'session not found' }));
            }
        };

        const deleteSession: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            await api.owners.unbind(sessionId);
            await api.sessions.delete(sessionId);
            if (api.memory) {
                await api.memory.deleteBySession(sessionId);
            }
            api.questionStore?.clearSession(sessionId);
            api.sessionIds.delete(sessionId);
            api.activeSessionIds.delete(sessionId);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify({ status: 'deleted' }));
        };

        const runningSessions: RouteHandler = async (req, res) => {
            const principalId = getRequestPrincipalId(req);
            const running = await api.owners.listOwned(api.activeSessionIds, principalId);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(running));
        };

        const setTitle: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const title = typeof body?.title === 'string' ? body.title : undefined;
            await api.sessions.setTitle(sessionId, title);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify({ status: 'updated', title }));
        };

        const setPinned: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const pinned = !!body?.pinned;
            await api.sessions.setPinned(sessionId, pinned);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify({ status: 'updated', pinned }));
        };

        const createSnapshot: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            try {
                const label = typeof body?.label === 'string' ? body.label : undefined;
                const snapshotId = await api.sessions.snapshot(sessionId, label);
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify({ snapshotId }));
            } catch (err: any) {
                res.writeHead(500).end(JSON.stringify({ error: err?.message ?? 'snapshot failed' }));
            }
        };

        const listSnapshots: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const snapshots = await api.sessions.listSnapshots(sessionId);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(snapshots));
        };

        const restoreSnapshot: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            const snapshotId = params['snapshotId'];
            if (!sessionId || !snapshotId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id and snapshot id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            try {
                await api.sessions.restoreSnapshot(sessionId, snapshotId);
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify({ status: 'restored' }));
            } catch (err: any) {
                res.writeHead(404).end(JSON.stringify({ error: err?.message ?? 'snapshot not found' }));
            }
        };

        const deleteSnapshot: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            const snapshotId = params['snapshotId'];
            if (!sessionId || !snapshotId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id and snapshot id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            await api.sessions.deleteSnapshot(sessionId, snapshotId);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify({ status: 'deleted' }));
        };

        const listGitStepSnapshots: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const snapshots = await api.runtime.listGitStepSnapshots(sessionId);
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(snapshots));
        };

        const createGitStepSnapshot: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            try {
                const state = await api.sessions.get(sessionId);
                const workspace = String(state.workspace || '').trim();
                if (!workspace) {
                    res.writeHead(400).end(JSON.stringify({ error: 'session has no workspace configured' }));
                    return;
                }
                const messageId = typeof body?.messageId === 'string' ? body.messageId.trim() : '';
                const snapshot = await api.runtime.captureGitStepSnapshot(sessionId, workspace, messageId);
                if (!snapshot) {
                    res.writeHead(200, { 'Content-Type': 'application/json' })
                        .end(JSON.stringify({ captured: false, reason: 'workspace is not a git repo or has no tracked changes' }));
                    return;
                }
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify({ captured: true, snapshot }));
            } catch (err: any) {
                res.writeHead(500).end(JSON.stringify({ error: err?.message ?? 'git snapshot failed' }));
            }
        };

        const diffGitStepSnapshot: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const ref = String(body?.ref || body?.snapshotId || body?.messageId || '').trim();
            if (!ref) {
                res.writeHead(400).end(JSON.stringify({ error: 'ref (messageId or snapshotId) required' }));
                return;
            }
            const diff = await api.runtime.diffGitStepSnapshot(sessionId, ref);
            if (!diff) {
                res.writeHead(404).end(JSON.stringify({ error: `no git step snapshot found for ${ref}` }));
                return;
            }
            res.writeHead(200, { 'Content-Type': 'application/json' })
                .end(JSON.stringify(diff));
        };

        const revertGitStepSnapshot: RouteHandler = async (req, res, params, body) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            const messageId = String(body?.messageId || body?.ref || '').trim();
            if (!messageId) {
                res.writeHead(400).end(JSON.stringify({ error: 'messageId required' }));
                return;
            }
            try {
                const result = await api.runtime.revertGitStepSnapshot(sessionId, messageId);
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify(result));
            } catch (err: any) {
                res.writeHead(500).end(JSON.stringify({ error: err?.message ?? 'revert failed' }));
            }
        };

        const unrevertGitStepSnapshot: RouteHandler = async (req, res, params) => {
            const sessionId = params['id'];
            if (!sessionId) {
                res.writeHead(400).end(JSON.stringify({ error: 'session id required' }));
                return;
            }
            if (!await api.ensureAccess(req, res, sessionId)) {
                return;
            }
            try {
                const result = await api.runtime.unrevertGitStepSnapshot(sessionId);
                res.writeHead(200, { 'Content-Type': 'application/json' })
                    .end(JSON.stringify(result));
            } catch (err: any) {
                res.writeHead(500).end(JSON.stringify({ error: err?.message ?? 'unrevert failed' }));
            }
        };

        return [
            { method: 'GET', path: '/api/sessions', handler: listSessions },
            { method: 'GET', path: '/api/sessions/projects', handler: listProjects },
            { method: 'GET', path: '/api/sessions/threads', handler: listThreads },
            { method: 'GET', path: '/api/sessions/running', handler: runningSessions },
            { method: 'GET', path: '/api/sessions/:id/messages', handler: getMessages },
            { method: 'GET', path: '/api/sessions/:id/export', handler: exportSession },
            { method: 'PUT', path: '/api/sessions/:id/title', handler: setTitle },
            { method: 'PUT', path: '/api/sessions/:id/pinned', handler: setPinned },
            { method: 'GET', path: '/api/sessions/:id/snapshots', handler: listSnapshots },
            { method: 'POST', path: '/api/sessions/:id/snapshots', handler: createSnapshot },
            { method: 'POST', path: '/api/sessions/:id/snapshots/:snapshotId/restore', handler: restoreSnapshot },
            { method: 'DELETE', path: '/api/sessions/:id/snapshots/:snapshotId', handler: deleteSnapshot },
            { method: 'GET', path: '/api/sessions/:id/git-snapshots', handler: listGitStepSnapshots },
            { method: 'POST', path: '/api/sessions/:id/git-snapshots', handler: createGitStepSnapshot },
            { method: 'POST', path: '/api/sessions/:id/git-snapshots/diff', handler: diffGitStepSnapshot },
            { method: 'POST', path: '/api/sessions/:id/git-snapshots/revert', handler: revertGitStepSnapshot },
            { method: 'POST', path: '/api/sessions/:id/git-snapshots/unrevert', handler: unrevertGitStepSnapshot },
            { method: 'DELETE', path: '/api/sessions/:id', handler: deleteSession }
        ];
    }
