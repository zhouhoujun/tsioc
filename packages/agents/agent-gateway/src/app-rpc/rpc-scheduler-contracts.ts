import type { AgentRpcContract } from './rpc-contracts-types';
import {
    cancelScheduledTask,
    listScheduledTasks,
    pauseScheduledTask,
    recoverScheduledTask,
    resumeScheduledTask,
    runScheduledTaskNow
} from './scheduler-rpc';

/**
 * Scheduler RPCs.
 *
 * Kept out of `rpc-contract-definitions.ts` so that file stays inside the
 * source-size budget; handlers route through `scheduler-rpc.ts` and use the
 * host's scheduler/owners/session-access seams directly.
 */
export const SCHEDULER_CONTRACT_METHOD_IDS = [
    'scheduler.list',
    'scheduler.pause',
    'scheduler.resume',
    'scheduler.cancel',
    'scheduler.run_now',
    'scheduler.recover'
] as const;

type SchedulerContractMethod = typeof SCHEDULER_CONTRACT_METHOD_IDS[number];

function contract(method: SchedulerContractMethod, definition: Omit<AgentRpcContract, 'method'>): AgentRpcContract {
    return { method, ...definition };
}

const taskParamSchema = {
    type: 'object' as const,
    properties: { taskId: { type: 'string' } },
    required: ['taskId']
};

export const SCHEDULER_CONTRACTS: AgentRpcContract[] = [
    contract('scheduler.list', {
        description: 'List scheduled jobs in the gateway workspace (owner-filtered).',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { tasks: { type: 'array' } }, required: ['tasks'] },
        handler: ({ params, context, host }) => listScheduledTasks(host, params, context)
    }),
    contract('scheduler.pause', {
        description: 'Pause one scheduled job.',
        paramsSchema: taskParamSchema,
        resultSchema: { type: 'object', properties: { task: { type: 'object' } } },
        handler: ({ params, context, host }) => pauseScheduledTask(host, params, context)
    }),
    contract('scheduler.resume', {
        description: 'Resume one paused scheduled job.',
        paramsSchema: taskParamSchema,
        resultSchema: { type: 'object', properties: { task: { type: 'object' } } },
        handler: ({ params, context, host }) => resumeScheduledTask(host, params, context)
    }),
    contract('scheduler.cancel', {
        description: 'Cancel one scheduled job.',
        paramsSchema: taskParamSchema,
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => cancelScheduledTask(host, params, context)
    }),
    contract('scheduler.run_now', {
        description: 'Run one scheduled job immediately without moving its next run.',
        paramsSchema: taskParamSchema,
        resultSchema: { type: 'object', properties: { task: { type: 'object' } } },
        handler: ({ params, context, host }) => runScheduledTaskNow(host, params, context)
    }),
    contract('scheduler.recover', {
        description: 'Recover one failed scheduled job.',
        paramsSchema: taskParamSchema,
        resultSchema: { type: 'object', properties: { task: { type: 'object' } } },
        handler: ({ params, context, host }) => recoverScheduledTask(host, params, context)
    })
];
