import type { AgentRpcContract } from './rpc-contracts-types';
import { readSessionToolPayload } from './session-tool-payload';
import { answerSideQuestion } from './side-question';
import { redoSessionTurn, undoSessionTurn } from './turn-undo';
import { listCrossSessionMessages } from './session-message-list';
import { sendSessionMessageFromRpc } from './session-message';
import { importSessionFromRpc } from './session-import';
import { applyConsoleUiSettings, patchConsoleUiPrefs, readConsoleStore, readConsoleUiSettings, resolveConsoleStoreWorkspace, writeConsoleStore } from './console-ui-settings';
import { resolveModelCatalog } from './modelCatalog';
import { requireSessionId } from './request-helpers';
import { getTodoPlan, getTodoPlans, listCodingTasks } from './session-aggregation';
import { replaySessionMessages, verifySessionEventProjection, verifySessionEventReplay } from '@tsdi/agent';
import { listAllSessionEvents } from './session-events-paging';
import { commitWorkspace, diffWorkspaceFiles, revertWorkspaceHunk, stageWorkspaceFile, stageWorkspaceHunk, unstageWorkspaceFile, unstageWorkspaceHunk } from './workspace-diff';
import { createWorkspaceDirectory, createWorkspaceFile, deleteWorkspaceFile, listWorkspacePath, listWorkspaceTrash, moveWorkspacePath, purgeWorkspaceTrash, readWorkspaceFile, renameWorkspaceFile, restoreWorkspaceTrash, searchWorkspaceContent, searchWorkspaceFiles, searchWorkspaceSymbols, statWorkspacePath, writeWorkspaceFile } from './workspace-rpc';
import { browseWorkspaceRoot } from './workspace-browse';
import { readWorkspaceProjectMetadata, workspaceInfo, writeWorkspaceProjectMetadata } from './workspace-info';
import { setSessionWorkspaceFromRpc } from './workspace-session';

export const CORE_EXTRA_CONTRACT_METHOD_IDS = [
    'app.ping',
    'app.capabilities',
    'app.state',
    'app.inputHistory.get',
    'app.inputHistory.put',
    'session.create',
    'session.exists',
    'session.fork',
    'session.set_workspace',
    'session.list',
    'session.list_projects',
    'session.list_threads',
    'workspace.stat',
    'workspace.list',
    'workspace.browse',
    'workspace.read',
    'workspace.write',
    'workspace.diff',
    'workspace.diff.revert_hunk',
    'workspace.diff.stage_hunk',
    'workspace.diff.stage_file',
    'workspace.diff.unstage_file',
    'workspace.diff.unstage_hunk',
    'workspace.create',
    'workspace.mkdir',
    'workspace.rename',
    'workspace.move',
    'workspace.delete',
    'workspace.trash.list',
    'workspace.trash.restore',
    'workspace.trash.purge',
    'workspace.search',
    'workspace.search_content',
    'workspace.search_symbols',
    'workspace.commit',
    'workspace.roots',
    'workspace.root.add',
    'workspace.root.remove',
    'workspace.info',
    'workspace.project.get',
    'workspace.project.set',
    'nav.query',
    'session.messages',
    'session.tool_payload',
    'session.search',
    'session.side_question',
    'session.undo_turn',
    'session.redo_turn',
    'session.delete',
    'session.export',
    'session.message.list',
    'session.message.send',
    'session.import',
    'settings.ui.set',
    'settings.ui.get',
    'settings.store.get',
    'settings.store.set',
    'run.turn',
    'run.cancel',
    'question.answer',
    'question.list',
    'model.catalog',
    'todo.get',
    'todo.get_many',
    'coding_task.list',
    'session.events.verify',
    'session.events.replay',
    'session.execution.state',
    'session.events.compact'
] as const;

type CoreExtraMethod = typeof CORE_EXTRA_CONTRACT_METHOD_IDS[number];

function contract(
    method: CoreExtraMethod,
    handler: AgentRpcContract['handler']
): AgentRpcContract {
    return {
        method,
        description: `Gateway contract for ${method}.`,
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler
    };
}

export const CORE_EXTRA_CONTRACTS: AgentRpcContract[] = [
    contract('app.ping', () => ({ ok: true, transport: 'json-rpc', timestamp: Date.now() })),
    contract('app.capabilities', ({ host }) => host.buildCapabilities()),
    contract('app.state', ({ params, context, host }) => host.getAppState(params, context)),
    contract('app.inputHistory.get', ({ params, context, host }) => host.getInputHistory(params, context)),
    contract('app.inputHistory.put', ({ params, context, host }) => host.putInputHistory(params, context)),
    contract('session.create', ({ params, context, host }) => host.createSession(params, context)),
    contract('session.exists', async ({ params, host }) => {
        const sessionId = requireSessionId(params);
        return { sessionId, exists: await host.sessions.has(sessionId) };
    }),
    contract('session.fork', ({ params, context, host }) => host.forkSession(params, context)),
    contract('session.set_workspace', ({ params, context, host }) => setSessionWorkspaceFromRpc(host, params, context)),
    contract('session.list', ({ params, context, host }) => host.listSessions(params, context)),
    contract('session.list_projects', ({ params, context, host }) => host.listSessionProjects(params, context)),
    contract('session.list_threads', ({ params, context, host }) => host.listSessionThreads(params, context)),
    contract('workspace.stat', ({ params, host }) => statWorkspacePath(host, params)),
    contract('workspace.list', ({ params, host }) => listWorkspacePath(host, params)),
    contract('workspace.browse', ({ params, host }) => browseWorkspaceRoot(host, params)),
    contract('workspace.read', ({ params, host }) => readWorkspaceFile(host, params)),
    contract('workspace.write', ({ params, host }) => writeWorkspaceFile(host, params)),
    contract('workspace.diff', ({ params, host }) => diffWorkspaceFiles(host, params)),
    contract('workspace.diff.revert_hunk', ({ params, host }) => revertWorkspaceHunk(host, params)),
    contract('workspace.diff.stage_hunk', ({ params, host }) => stageWorkspaceHunk(host, params)),
    contract('workspace.diff.stage_file', ({ params, host }) => stageWorkspaceFile(host, params)),
    contract('workspace.diff.unstage_file', ({ params, host }) => unstageWorkspaceFile(host, params)),
    contract('workspace.diff.unstage_hunk', ({ params, host }) => unstageWorkspaceHunk(host, params)),
    contract('workspace.create', ({ params, host }) => createWorkspaceFile(host, params)),
    contract('workspace.mkdir', ({ params, host }) => createWorkspaceDirectory(host, params)),
    contract('workspace.rename', ({ params, host }) => renameWorkspaceFile(host, params)),
    contract('workspace.move', ({ params, host }) => moveWorkspacePath(host, params)),
    contract('workspace.delete', ({ params, host }) => deleteWorkspaceFile(host, params)),
    contract('workspace.trash.list', ({ host }) => listWorkspaceTrash(host)),
    contract('workspace.trash.restore', ({ params, host }) => restoreWorkspaceTrash(host, params)),
    contract('workspace.trash.purge', ({ params, host }) => purgeWorkspaceTrash(host, params)),
    contract('workspace.search', ({ params, host }) => searchWorkspaceFiles(host, params)),
    contract('workspace.search_content', ({ params, host }) => searchWorkspaceContent(host, params)),
    contract('workspace.search_symbols', ({ params, host }) => searchWorkspaceSymbols(host, params)),
    contract('workspace.commit', ({ params, host }) => commitWorkspace(host, params)),
    contract('workspace.roots', ({ host }) => host.listWorkspaceRoots()),
    contract('workspace.root.add', ({ params, host }) => host.addWorkspaceRoot(String(params?.path || ''))),
    contract('workspace.root.remove', ({ params, host }) => host.removeWorkspaceRoot(String(params?.path || ''))),
    contract('workspace.info', ({ params, host }) => workspaceInfo(host, params)),
    contract('workspace.project.get', ({ params, host }) => readWorkspaceProjectMetadata(host, params)),
    contract('workspace.project.set', ({ params, host }) => writeWorkspaceProjectMetadata(host, params?.metadata, params)),
    contract('nav.query', ({ params, context, host }) => host.queryNav(params, context)),
    contract('session.messages', ({ params, context, host }) => host.getSessionMessages(params, context)),
    contract('session.tool_payload', ({ params, context, host }) => readSessionToolPayload(host.sessions, host, params, context)),
    contract('session.search', ({ params, context, host }) => host.searchSessions(params, context)),
    contract('session.side_question', ({ params, context, host }) => answerSideQuestion(host, params, context)),
    contract('session.undo_turn', ({ params, context, host }) => undoSessionTurn(host, params, context)),
    contract('session.redo_turn', ({ params, context, host }) => redoSessionTurn(host, params, context)),
    contract('session.delete', ({ params, context, host }) => host.deleteSession(String(params?.sessionId || ''), context)),
    contract('session.export', ({ params, context, host }) => host.exportSession(params, context)),
    contract('session.message.list', ({ params, context, host }) => listCrossSessionMessages({
        sessions: host.sessions,
        listOwned: (ids: string[], principalId?: string) => host.owners.listOwned(ids, principalId),
        principalId: context.principalId,
        limit: params?.limit,
        offset: params?.offset
    })),
    contract('session.message.send', ({ params, context, host }) => sendSessionMessageFromRpc({
        params,
        context,
        runtime: host.runtime,
        sessions: host.sessions,
        uuid: host.uuid,
        authorize: (id: string) => host.ensureSessionAccess(id, context),
        track: (id: string) => host.sessionHandler.track(id),
        setWorkspace: (id: string) => host.setSessionWorkspace(id)
    })),
    contract('session.import', ({ params, context, host }) => importSessionFromRpc({
        params,
        context,
        sessions: host.sessions,
        uuid: host.uuid,
        authorize: (id: string) => host.ensureSessionAccess(id, context, { createIfMissing: true }),
        createOwner: (id: string, principalId: string) => host.owners.create(id, principalId),
        track: (id: string) => host.sessionHandler.track(id),
        setWorkspace: (id: string) => host.setSessionWorkspace(id)
    })),
    contract('settings.ui.set', ({ params, host }) => {
        const applied = applyConsoleUiSettings(host.options, params || {});
        if (applied.approvalTimeoutMs) {
            host.runtime.setApprovalTimeout?.(applied.approvalTimeoutMs);
        }
        if (Array.isArray(applied.approvalAllowRules)) {
            host.runtime.approvalManager?.setAllowRules?.(applied.approvalAllowRules);
        }
        return applied;
    }),
    contract('settings.ui.get', ({ host }) => readConsoleUiSettings(host.options.workspace || host.resolveWorkspace())),
    contract('settings.store.get', ({ params, host }) => readConsoleStore(resolveConsoleStoreWorkspace(host, params), String(params?.name || ''))),
    contract('settings.store.set', ({ params, host }) => {
        const workspace = resolveConsoleStoreWorkspace(host, params);
        if (params?.name === 'ui.json') {
            patchConsoleUiPrefs(workspace, params.data);
        } else {
            writeConsoleStore(workspace, String(params?.name || ''), params?.data);
        }
        return { ok: true };
    }),
    contract('run.turn', ({ params, context, host }) => host.runTurn(params, context)),
    contract('run.cancel', ({ params, context, host }) => host.cancelTurn(params, context)),
    contract('question.answer', ({ params, context, host }) => host.answerQuestion(params, context)),
    contract('question.list', ({ params, context, host }) => host.listQuestionResponses(params, context)),
    contract('model.catalog', ({ params, host }) => resolveModelCatalog(host.options, params?.provider)),
    contract('todo.get', ({ params, context, host }) => getTodoPlan(params, host.aggregationDeps(context))),
    contract('todo.get_many', ({ params, context, host }) => getTodoPlans(params, host.aggregationDeps(context))),
    contract('coding_task.list', ({ params, context, host }) => listCodingTasks(params, host.aggregationDeps(context))),
    contract('session.events.verify', async ({ params, host }) => {
        const sessionId = String(params?.sessionId || '');
        const [events, state] = await Promise.all([
            listAllSessionEvents(host.sessions, sessionId),
            host.sessions.get(sessionId)
        ]);
        return {
            verification: verifySessionEventProjection(
                sessionId,
                events,
                (state.messages || []).map((message: any) => ({ id: message.id, role: message.role }))
            )
        };
    }),
    contract('session.events.replay', async ({ params, host }) => {
        const sessionId = String(params?.sessionId || '');
        const events = await listAllSessionEvents(host.sessions, sessionId);
        const messages = replaySessionMessages(events);
        const state = await host.sessions.get(sessionId);
        return { messages, verification: verifySessionEventReplay(messages, state.messages || []) };
    }),
    contract('session.execution.state', async ({ params, context, host }) => {
        const sessionId = requireSessionId(params);
        await host.ensureSessionAccess(sessionId, context);
        return typeof host.runtime.getSessionExecutionState === 'function'
            ? host.runtime.getSessionExecutionState(sessionId)
            : { sessionId, active: false, pending: 0 };
    }),
    contract('session.events.compact', async ({ params, context, host }) => {
        const sessionId = requireSessionId(params);
        await host.ensureSessionAccess(sessionId, context);
        const keepLast = Number(params?.keepLast);
        return { sessionId, ...await host.sessions.compactSessionEvents(sessionId, Number.isFinite(keepLast) && keepLast > 0 ? keepLast : 100) };
    })
];
