import type { AgentRpcContract } from './rpc-contracts-types';
import {
    createWorkspaceWorktree,
    listWorkspaceWorktrees,
    mergeWorkspaceWorktree,
    removeWorkspaceWorktree
} from './workspace-worktree-rpc';

/** Workspace git worktree RPCs (browser `/worktree`, same manager as the TUI/CLI). */
export const WORKSPACE_WORKTREE_CONTRACT_METHOD_IDS = [
    'workspace.worktree.list',
    'workspace.worktree.create',
    'workspace.worktree.merge',
    'workspace.worktree.remove'
] as const;

const workspaceParam = {
    workspace: { type: 'string', description: 'Workspace root (defaults to the gateway launch workspace).' }
};

export const WORKSPACE_WORKTREE_CONTRACTS: AgentRpcContract[] = [
    {
        method: 'workspace.worktree.list',
        description: 'List managed git worktrees in the workspace.',
        paramsSchema: { type: 'object', properties: { ...workspaceParam } },
        resultSchema: { type: 'object', properties: { items: { type: 'array' } }, required: ['items'] },
        handler: ({ params, host }) => listWorkspaceWorktrees(host, params)
    },
    {
        method: 'workspace.worktree.create',
        description: 'Create a managed git worktree and optionally switch the session workspace to it.',
        paramsSchema: {
            type: 'object',
            properties: {
                ...workspaceParam,
                name: { type: 'string' },
                sessionId: { type: 'string' },
                activate: { type: 'boolean' }
            },
            required: ['name']
        },
        resultSchema: { type: 'object', properties: { action: { type: 'string' }, path: { type: 'string' }, branch: { type: 'string' } } },
        handler: ({ params, context, host }) => createWorkspaceWorktree(host, params, context)
    },
    {
        method: 'workspace.worktree.merge',
        description: 'Merge a managed worktree branch back into the workspace branch.',
        paramsSchema: { type: 'object', properties: { ...workspaceParam, name: { type: 'string' } }, required: ['name'] },
        resultSchema: { type: 'object', properties: { action: { type: 'string' } } },
        handler: ({ params, host }) => mergeWorkspaceWorktree(host, params)
    },
    {
        method: 'workspace.worktree.remove',
        description: 'Remove a managed git worktree.',
        paramsSchema: {
            type: 'object',
            properties: { ...workspaceParam, name: { type: 'string' }, force: { type: 'boolean' } },
            required: ['name']
        },
        resultSchema: { type: 'object', properties: { action: { type: 'string' } } },
        handler: ({ params, host }) => removeWorkspaceWorktree(host, params)
    }
];
