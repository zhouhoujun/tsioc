import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { listPermissionRules } from './permission-rules';
import { getArtifactFromRpc, listArtifactsFromRpc } from './artifacts-rpc';
import { requireString } from './request-helpers';
import { clearRevertFromRpc, commitRevertFromRpc, stageRevertFromRpc } from './revert-rpc';
import { listPluginsFromRpc, setPluginEnabledFromRpc } from './plugins-rpc';
import { appendSessionInbox, getSessionInbox, replaceSessionInbox } from './session-inbox';
import { getSessionApprovalRules, setSessionApprovalRules } from './session-approval-rules';
import { resolveAgentHooksTrustState } from '@tsdi/agent';
import { projectSessionEvents } from '@tsdi/agent';

/**
 * P0.4: descriptor-based RPC contracts.
 *
 * Each contract owns its params/result shape and handler; the method id list is
 * derived from the registry so capabilities, typed clients and dispatch stay in
 * lockstep. Legacy methods remain in the AppRpcServer switch and are migrated
 * incrementally (new methods must be added here).
 */
/** Narrow runtime surface used by descriptor handlers (no `any` ctx bag). */
export interface AgentRpcRuntime {
    listPermissionRules?(sessionId?: string): any[];
    inspectPermission?(toolName: string, input: any, sessionId?: string): any;
    listArtifacts?(sessionId: string): Promise<any[]>;
    getArtifact?(sessionId: string, id: string): Promise<any>;
    stageSessionRevert?(sessionId: string, messageId: string, paths?: string[]): any;
    clearStagedSessionRevert?(sessionId: string): any;
    commitStagedSessionRevert?(sessionId: string): any;
    plugins?: { list?(): any[]; setEnabled?(id: string, enabled: boolean): Promise<boolean> };
}

export interface AgentRpcContractContext {
    params: any;
    context: AppRpcRequestContext;
    runtime: AgentRpcRuntime;
    /** Server host for contracts that need session access/inbox/approval surfaces. */
    host?: any;
    authorize(sessionId: string): Promise<void>;
}

export interface AgentRpcSchema {
    type: 'object';
    properties?: Record<string, { type: string; description?: string }>;
    required?: string[];
}

export interface AgentRpcContract {
    method: string;
    /** Short description for capabilities/inspection. */
    description: string;
    /** P3.2: machine-readable params/result schemas (generated into app.capabilities). */
    paramsSchema?: AgentRpcSchema;
    resultSchema?: AgentRpcSchema;
    handler(input: AgentRpcContractContext): Promise<any> | any;
}

/** Literal ids keep `AgentAppRpcMethod` narrow for typed clients. */
export const AGENT_RPC_CONTRACT_METHOD_IDS = [
    'permission.rules.list',
    'artifact.list',
    'artifact.get',
    'session.revert.stage',
    'session.revert.clear',
    'session.revert.commit',
    'plugin.list',
    'plugin.set_enabled',
    'session.inbox.get',
    'session.inbox.replace',
    'session.inbox.append',
    'session.approval_rules.get',
    'session.approval_rules.set',
    'command_output.list',
    'command_output.append',
    'command_output.get',
    'command_output.replay',
    'command_output.clear',
    'events.history',
    'timeline.query',
    'timeline.replay',
    'approval.list',
    'approval.approve',
    'approval.reject',
    'model.list',
    'model.add',
    'model.activate',
    'provider.test',
    'memory.list',
    'memory.put',
    'memory.search',
    'project_memory.list',
    'project_memory.add',
    'project_memory.remove',
    'tools.list',
    'session.plan_mode.set',
    'session.plan_mode.get',
    'session.archetype.set',
    'session.archetype.get',
    'session.archetype.list',
    'session.sandbox_mode.set',
    'session.sandbox_mode.get',
    'session.delegation_mode.set',
    'session.delegation_mode.get',
    'hooks.list',
    'hooks.trust.list',
    'audit.list',
    'usage.stats',
    'session.events.list',
    'session.events.state',
    'session.file_snapshot.list',
    'session.undo_file',
    'session.redo_file',
    'session.set_title',
    'session.set_pinned',
    'session.set_archived',
    'session.section.list',
    'session.section.create',
    'session.section.rename',
    'session.section.move',
    'session.section.delete',
    'session.snapshot.create',
    'session.snapshot.list',
    'session.snapshot.restore',
    'session.snapshot.delete',
    'session.git_snapshot.create',
    'session.git_snapshot.list',
    'session.git_snapshot.diff',
    'session.git_snapshot.revert',
    'session.git_snapshot.unrevert',
    'session.compact',
    'session.share.create',
    'session.share.revoke',
    'session.share.list',
    'goal.create',
    'goal.get',
    'goal.list',
    'goal.link',
    'goal.complete',
    'goal.reopen',
] as const;

type AgentRpcContractMethod = typeof AGENT_RPC_CONTRACT_METHOD_IDS[number];

const CONTRACT_DEFINITIONS: Record<AgentRpcContractMethod, Omit<AgentRpcContract, 'method'>> = {
    'permission.rules.list': {
        description: 'V3 permission rules plus the effective decision for an optional tool probe.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, tool: { type: 'string' }, resource: { type: 'string' }, input: { type: 'object' } } },
        resultSchema: { type: 'object', properties: { rules: { type: 'array' }, decision: { type: 'object' } }, required: ['rules'] },
        handler: ({ params, runtime }) => listPermissionRules(runtime, params)
    },
    'artifact.list': {
        description: 'List artifacts published for a session workspace.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { artifacts: { type: 'array' } }, required: ['artifacts'] },
        handler: ({ params, runtime, authorize }) => listArtifactsFromRpc({ params, runtime, authorize })
    },
    'artifact.get': {
        description: 'Read one artifact manifest.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, id: { type: 'string' } }, required: ['sessionId', 'id'] },
        resultSchema: { type: 'object', properties: { artifact: { type: 'object' } } },
        handler: ({ params, runtime, authorize }) => getArtifactFromRpc({
            params, runtime, authorize, id: requireString(params?.id ?? params?.artifactId, 'id')
        })
    },
    'session.revert.stage': {
        description: 'Stage a message-level revert and return the files it would restore.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, messageId: { type: 'string' }, paths: { type: 'array' } }, required: ['sessionId', 'messageId'] },
        resultSchema: { type: 'object', properties: { staged: { type: 'object' } } },
        handler: ({ params, runtime, authorize }) => stageRevertFromRpc({ params, runtime, authorize })
    },
    'session.revert.clear': {
        description: 'Clear the staged message-level revert.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { cleared: { type: 'boolean' } }, required: ['cleared'] },
        handler: ({ params, runtime, authorize }) => clearRevertFromRpc({ params, runtime, authorize })
    },
    'session.revert.commit': {
        description: 'Apply the staged message-level revert.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { result: { type: 'object' } } },
        handler: ({ params, runtime, authorize }) => commitRevertFromRpc({ params, runtime, authorize })
    },
    'plugin.list': {
        description: 'List plugin manifests and their enabled state for the workspace runtime.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { plugins: { type: 'array' } }, required: ['plugins'] },
        handler: ({ params, runtime }) => listPluginsFromRpc({ params, runtime })
    },
    'command_output.list': {
        description: 'List command output entries for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object', properties: { entries: { type: 'array' } } },
        handler: ({ params, context, host }) => host.listCommandOutput(params, context)
    },
    'command_output.append': {
        description: 'Append a command output entry.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, command: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.appendCommandOutput(params, context)
    },
    'command_output.get': {
        description: 'Read one command output entry.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, id: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getCommandOutput(params, context)
    },
    'command_output.replay': {
        description: 'Replay a stored command output entry.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, id: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.replayCommandOutput(params, context)
    },
    'command_output.clear': {
        description: 'Clear command output for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.clearCommandOutput(params, context)
    },
    'events.history': {
        description: 'Read durable agent event history for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { events: { type: 'array' } } },
        handler: ({ params, context, host }) => host.getEventHistory(String(params?.sessionId || ''), context)
    },
    'timeline.query': {
        description: 'Query the projected timeline.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.queryTimeline(params, context)
    },
    'timeline.replay': {
        description: 'Replay projected timeline events.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.replayTimeline(params, context)
    },
    'approval.list': {
        description: 'List pending approvals.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { approvals: { type: 'array' } } },
        handler: ({ params, context, host }) => host.listApprovals(params, context)
    },
    'approval.approve': {
        description: 'Approve a pending request.',
        paramsSchema: { type: 'object', properties: { requestId: { type: 'string' } }, required: ['requestId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.decideApproval(params, context, true)
    },
    'approval.reject': {
        description: 'Reject a pending request with optional feedback.',
        paramsSchema: { type: 'object', properties: { requestId: { type: 'string' }, feedback: { type: 'string' } }, required: ['requestId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.decideApproval(params, context, false)
    },
    'model.list': {
        description: 'List configured model profiles.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { profiles: { type: 'array' } } },
        handler: ({ host }) => host.listModelProfiles()
    },
    'model.add': {
        description: 'Add or update a model provider.',
        paramsSchema: { type: 'object', properties: { provider: { type: 'object' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, host }) => host.addModelProvider(params)
    },
    'model.activate': {
        description: 'Activate a model profile for the session.',
        paramsSchema: { type: 'object', properties: { profile: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.activateModelProfile(params, context)
    },
    'provider.test': {
        description: 'Probe a provider connection.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.testProvider(params, context)
    },
    'memory.list': {
        description: 'List stored memories for a session/workspace.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { memories: { type: 'array' } } },
        handler: ({ params, context, host }) => host.listMemory(params, context)
    },
    'memory.put': {
        description: 'Store one memory entry.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.putMemory(params, context)
    },
    'memory.search': {
        description: 'Search stored memories.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { memories: { type: 'array' } } },
        handler: ({ params, context, host }) => host.searchMemory(params, context)
    },
    'project_memory.list': {
        description: 'List project memories.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { memories: { type: 'array' } } },
        handler: ({ params, context, host }) => host.listProjectMemory(params, context)
    },
    'project_memory.add': {
        description: 'Add one project memory.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.addProjectMemory(params, context)
    },
    'project_memory.remove': {
        description: 'Remove one project memory.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.removeProjectMemory(params, context)
    },
    'tools.list': {
        description: 'List tool definitions, optionally scoped to a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object', properties: { definitions: { type: 'array' } } },
        handler: ({ params, host }) => host.tools.getToolDefinitions(params?.sessionId || undefined)
    },
    'session.plan_mode.set': {
        description: 'Enable or disable plan mode for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, enabled: { type: 'boolean' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionPlanMode(params, context)
    },
    'session.plan_mode.get': {
        description: 'Read plan mode for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getSessionPlanMode(params, context)
    },
    'session.archetype.set': {
        description: 'Select the session archetype.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, archetype: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionArchetype(params, context)
    },
    'session.archetype.get': {
        description: 'Read the session archetype.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getSessionArchetype(params, context)
    },
    'session.archetype.list': {
        description: 'List available session archetypes.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { archetypes: { type: 'array' } } },
        handler: ({ host }) => host.listSessionArchetypes()
    },
    'session.sandbox_mode.set': {
        description: 'Set the session sandbox mode.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, mode: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionSandboxMode(params, context)
    },
    'session.sandbox_mode.get': {
        description: 'Read the session sandbox mode.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getSessionSandboxMode(params, context)
    },
    'session.delegation_mode.set': {
        description: 'Set the session delegation mode.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, mode: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionDelegationMode(params, context)
    },
    'session.delegation_mode.get': {
        description: 'Read the session delegation mode.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getSessionDelegationMode(params, context)
    },
    'hooks.list': {
        description: 'List hook definitions and trust state.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' } } },
        handler: ({ host }) => host.runtime.getHookSummary?.() ?? []
    },
    'hooks.trust.list': {
        description: 'List declared hooks with trust state.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' } } },
        handler: ({ host }) => resolveAgentHooksTrustState(String(host.options.workspace || host.resolveWorkspace() || ''))
    },
    'audit.list': {
        description: 'List audit records for a session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object', properties: { records: { type: 'array' } } },
        handler: ({ params, context, host }) => host.listAudit(params, context)
    },
    'usage.stats': {
        description: 'Read token usage statistics.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getUsageStats(params, context)
    },
    'session.events.list': {
        description: 'Read durable session events after an id.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, afterId: { type: 'number' }, limit: { type: 'number' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { events: { type: 'array' } } },
        handler: async ({ params, host }) => ({
            events: await host.sessions.listSessionEvents(String(params?.sessionId || ''), Number(params?.afterId) || 0, Number(params?.limit) || 500)
        })
    },
    'session.events.state': {
        description: 'Project durable session events into a read model.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, afterId: { type: 'number' }, limit: { type: 'number' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { projection: { type: 'object' } } },
        handler: async ({ params, host }) => {
            const sessionId = String(params?.sessionId || '');
            const events = await host.sessions.listSessionEvents(sessionId, Number(params?.afterId) || 0, Number(params?.limit) || 500);
            return { projection: projectSessionEvents(sessionId, events) };
        }
    },
    'session.file_snapshot.list': {
        description: 'Gateway contract for session.file_snapshot.list.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.listFileSnapshots(params, context)
    },
    'session.undo_file': {
        description: 'Gateway contract for session.undo_file.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.undoFile(params, context)
    },
    'session.redo_file': {
        description: 'Gateway contract for session.redo_file.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.redoFile(params, context)
    },
    'session.set_title': {
        description: 'Gateway contract for session.set_title.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionTitle(params, context)
    },
    'session.set_pinned': {
        description: 'Gateway contract for session.set_pinned.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionPinned(params, context)
    },
    'session.set_archived': {
        description: 'Gateway contract for session.set_archived.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.setSessionArchived(params, context)
    },
    'session.section.list': {
        description: 'Gateway contract for session.section.list.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.listSessionSections(params, context)
    },
    'session.section.create': {
        description: 'Gateway contract for session.section.create.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.createSessionSection(params, context)
    },
    'session.section.rename': {
        description: 'Gateway contract for session.section.rename.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.renameSessionSection(params, context)
    },
    'session.section.move': {
        description: 'Gateway contract for session.section.move.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.moveSessionSection(params, context)
    },
    'session.section.delete': {
        description: 'Gateway contract for session.section.delete.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.deleteSessionSection(params, context)
    },
    'session.snapshot.create': {
        description: 'Gateway contract for session.snapshot.create.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.createSessionSnapshot(params, context)
    },
    'session.snapshot.list': {
        description: 'Gateway contract for session.snapshot.list.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.listSessionSnapshots(params, context)
    },
    'session.snapshot.restore': {
        description: 'Gateway contract for session.snapshot.restore.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.restoreSessionSnapshot(params, context)
    },
    'session.snapshot.delete': {
        description: 'Gateway contract for session.snapshot.delete.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.deleteSessionSnapshot(params, context)
    },
    'session.git_snapshot.create': {
        description: 'Gateway contract for session.git_snapshot.create.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.createGitStepSnapshot(params, context)
    },
    'session.git_snapshot.list': {
        description: 'Gateway contract for session.git_snapshot.list.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.listGitStepSnapshots(params, context)
    },
    'session.git_snapshot.diff': {
        description: 'Gateway contract for session.git_snapshot.diff.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.diffGitStepSnapshot(params, context)
    },
    'session.git_snapshot.revert': {
        description: 'Gateway contract for session.git_snapshot.revert.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.revertGitStepSnapshot(params, context)
    },
    'session.git_snapshot.unrevert': {
        description: 'Gateway contract for session.git_snapshot.unrevert.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.unrevertGitStepSnapshot(params, context)
    },
    'session.compact': {
        description: 'Gateway contract for session.compact.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.compactSession(params, context)
    },
    'session.share.create': {
        description: 'Gateway contract for session.share.create.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.createSessionShare(params, context)
    },
    'session.share.revoke': {
        description: 'Gateway contract for session.share.revoke.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.revokeSessionShare(params, context)
    },
    'session.share.list': {
        description: 'Gateway contract for session.share.list.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.listSessionShares(params, context)
    },
    'goal.create': {
        description: 'Create a session goal.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.createGoal(params, context)
    },
    'goal.get': {
        description: 'Read one goal.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.getGoal(params, context)
    },
    'goal.list': {
        description: 'List goals by status.',
        paramsSchema: { type: 'object', properties: { status: { type: 'string' } } },
        resultSchema: { type: 'object', properties: { goals: { type: 'array' } } },
        handler: ({ params, host }) => host.runtime.listGoals(params?.status)
    },
    'goal.link': {
        description: 'Link a goal to a session/thread.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.linkGoal(params, context)
    },
    'goal.complete': {
        description: 'Mark a goal completed.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.updateGoalStatus(params, context, 'completed')
    },
    'goal.reopen': {
        description: 'Reopen a completed goal.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => host.updateGoalStatus(params, context, 'active')
    },
    'session.inbox.get': {
        description: 'List the durable session inbox.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { items: { type: 'array' } }, required: ['items'] },
        handler: ({ params, context, host }) => getSessionInbox(host, params, context)
    },
    'session.inbox.replace': {
        description: 'Replace the durable session inbox in one ordered batch.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, items: { type: 'array' } }, required: ['sessionId', 'items'] },
        resultSchema: { type: 'object', properties: { items: { type: 'array' } }, required: ['items'] },
        handler: ({ params, context, host }) => replaceSessionInbox(host, params, context)
    },
    'session.inbox.append': {
        description: 'Append one item to the durable session inbox.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, item: { type: 'object' } }, required: ['sessionId', 'item'] },
        resultSchema: { type: 'object', properties: { item: { type: 'object' } }, required: ['item'] },
        handler: ({ params, context, host }) => appendSessionInbox(host, params, context)
    },
    'session.approval_rules.get': {
        description: 'Read the session approval rules.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' } }, required: ['sessionId'] },
        resultSchema: { type: 'object', properties: { rules: { type: 'array' } } },
        handler: ({ params, context, host }) => getSessionApprovalRules(host, params, context)
    },
    'session.approval_rules.set': {
        description: 'Replace the session approval rules.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, rules: { type: 'array' } }, required: ['sessionId', 'rules'] },
        resultSchema: { type: 'object', properties: { rules: { type: 'array' } } },
        handler: ({ params, context, host }) => setSessionApprovalRules(host, params, context)
    },
    'plugin.set_enabled': {
        description: 'Enable or disable a plugin and re-apply hooks/tool transforms.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' }, enabled: { type: 'boolean' } }, required: ['id', 'enabled'] },
        resultSchema: { type: 'object', properties: { id: { type: 'string' }, enabled: { type: 'boolean' }, applied: { type: 'boolean' } } },
        handler: ({ params, runtime }) => setPluginEnabledFromRpc({ params, runtime })
    }
};

export const AGENT_RPC_CONTRACTS: AgentRpcContract[] = AGENT_RPC_CONTRACT_METHOD_IDS.map(method => ({
    method,
    ...CONTRACT_DEFINITIONS[method]
}));
