import type { ScheduledAgentTask } from '@tsdi/agent';
import { AppRpcError, type AppRpcRequestContext } from '../contracts/AppRpc';
import { requireString } from './request-helpers';

/** The subset of `AgentScheduler` the gateway exposes over App RPC. */
export interface SchedulerRpcScheduler {
    getTasks(): ScheduledAgentTask[];
    pause?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    resume?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    cancel?(taskId: string): Promise<void>;
    recover?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    runNow?(taskId: string): Promise<ScheduledAgentTask | undefined>;
}

export interface SchedulerRpcHost {
    scheduler?: SchedulerRpcScheduler | null;
    owners: {
        listOwned(ids: string[], principalId?: string): Promise<string[]>;
        hasOwner?(sessionId: string): Promise<boolean>;
    };
    ensureSessionAccess(sessionId: string, context: AppRpcRequestContext): Promise<void>;
}

function requireScheduler(host: SchedulerRpcHost): SchedulerRpcScheduler {
    if (!host.scheduler) {
        throw new AppRpcError(-32004, 'Scheduler is not configured');
    }
    return host.scheduler;
}

/**
 * List scheduled jobs. A paired browser runs in the same workspace as the TUI,
 * so jobs are workspace-wide like `/jobs`; when a principal is present, jobs
 * from sessions that principal does not own are filtered out (same policy as
 * `approval.list`). Ownerless sessions stay visible because `authorize` lets
 * any principal claim them — that is what makes TUI-created jobs reachable from
 * the local web console.
 */
export async function listScheduledTasks(host: SchedulerRpcHost, _params: any, context: AppRpcRequestContext): Promise<any> {
    const scheduler = requireScheduler(host);
    const tasks = scheduler.getTasks();
    if (!context.principalId) {
        return { tasks };
    }
    const sessionIds = Array.from(new Set(tasks.map(task => String(task.sessionId))));
    const ownedIds = await host.owners.listOwned(sessionIds, context.principalId);
    const visible = new Set(ownedIds);
    if (typeof host.owners.hasOwner === 'function') {
        const ownerFlags = await Promise.all(sessionIds.map(sessionId => host.owners.hasOwner!(sessionId)));
        sessionIds.forEach((sessionId, index) => {
            if (!ownerFlags[index]) {
                visible.add(sessionId);
            }
        });
    }
    return { tasks: tasks.filter(task => visible.has(String(task.sessionId))) };
}

async function resolveTask(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<{ scheduler: SchedulerRpcScheduler; task: ScheduledAgentTask }> {
    const scheduler = requireScheduler(host);
    const taskId = requireString(params?.taskId ?? params?.id, 'taskId');
    const task = scheduler.getTasks().find(item => String(item.id) === taskId);
    if (!task) {
        throw new AppRpcError(-32004, `Scheduled job '${taskId}' not found`);
    }
    await host.ensureSessionAccess(String(task.sessionId), context);
    return { scheduler, task };
}

const ACTION_FAILURE_VERB: Record<'pause' | 'resume' | 'recover' | 'run_now', string> = {
    pause: 'paused',
    resume: 'resumed',
    recover: 'recovered',
    run_now: 'run'
};

async function applyAction(
    host: SchedulerRpcHost,
    params: any,
    context: AppRpcRequestContext,
    action: 'pause' | 'resume' | 'recover' | 'run_now'
): Promise<any> {
    const { scheduler, task } = await resolveTask(host, params, context);
    const method = action === 'run_now' ? 'runNow' : action;
    const fn = (scheduler as any)[method];
    if (typeof fn !== 'function') {
        throw new AppRpcError(-32004, `Scheduler does not support ${action}`);
    }
    const updated = await fn.call(scheduler, String(task.id));
    if (!updated) {
        throw new AppRpcError(-32004, `Scheduled job '${task.id}' could not be ${ACTION_FAILURE_VERB[action]}`);
    }
    return { task: updated };
}

export function pauseScheduledTask(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    return applyAction(host, params, context, 'pause');
}

export function resumeScheduledTask(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    return applyAction(host, params, context, 'resume');
}

export function recoverScheduledTask(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    return applyAction(host, params, context, 'recover');
}

export function runScheduledTaskNow(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    return applyAction(host, params, context, 'run_now');
}

export async function cancelScheduledTask(host: SchedulerRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const { scheduler, task } = await resolveTask(host, params, context);
    if (typeof scheduler.cancel !== 'function') {
        throw new AppRpcError(-32004, 'Scheduler does not support cancel');
    }
    await scheduler.cancel(String(task.id));
    return { cancelled: true, taskId: String(task.id) };
}
