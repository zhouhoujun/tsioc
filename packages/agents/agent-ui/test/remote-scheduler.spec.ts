import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AgentScheduler } from '@tsdi/agent';
import { AgentConsoleRemoteScheduler } from '../web-console/remote-runtime';
import { openScheduledJobsDashboard, refreshScheduledTasks } from '../src/AgentConsoleScheduledTaskHandlers';

function rpcStub(overrides: Record<string, (params: any) => Promise<any>> = {}) {
    const calls: Array<{ method: string; params: any }> = [];
    const rpc = {
        request: async (method: string, params?: any) => {
            calls.push({ method, params });
            const handler = overrides[method];
            if (handler) {
                return handler(params ?? {});
            }
            switch (method) {
                case 'scheduler.list':
                    return { tasks: [{ id: 'job-1', sessionId: 's1', prompt: 'ping' }] };
                case 'scheduler.pause':
                case 'scheduler.resume':
                case 'scheduler.recover':
                case 'scheduler.run_now':
                    return { task: { id: params.taskId, sessionId: 's1', prompt: 'ping', runCount: 1 } };
                case 'scheduler.cancel':
                    return { cancelled: true, taskId: params.taskId };
                default:
                    throw new Error(`unexpected method ${method}`);
            }
        }
    };
    return { rpc, calls };
}

@Suite('browser scheduler backed by the gateway')
export class RemoteSchedulerTest {

    @Test('is a scheduler that declares a remote refresh seam')
    async isScheduler() {
        const scheduler = new AgentConsoleRemoteScheduler();
        expect(scheduler instanceof AgentScheduler).toEqual(true);
        expect(typeof scheduler.refreshTasks).toEqual('function');
        expect(scheduler.getTasks()).toEqual([]);
    }

    @Test('refreshTasks caches the gateway list and getTasks stays a copy')
    async refresh() {
        const { rpc, calls } = rpcStub();
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        expect((await scheduler.refreshTasks()).map(task => task.id)).toEqual(['job-1']);
        expect(calls).toEqual([{ method: 'scheduler.list', params: {} }]);
        expect(scheduler.getTasks().map(task => task.id)).toEqual(['job-1']);

        const copy = scheduler.getTasks();
        copy.push({ id: 'local-only' } as any);
        expect(scheduler.getTasks().map(task => task.id)).toEqual(['job-1']);
    }

    @Test('pause/resume/recover/run-now round-trip the task and update the cache')
    async actions() {
        const { rpc, calls } = rpcStub({
            'scheduler.run_now': async (params: any) => ({
                task: { id: params.taskId, sessionId: 's1', prompt: 'ping', runCount: 7, nextRunAt: 42 }
            })
        });
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        await scheduler.refreshTasks();

        expect((await scheduler.pause('job-1'))?.id).toEqual('job-1');
        expect((await scheduler.resume('job-1'))?.id).toEqual('job-1');
        expect((await scheduler.recover('job-1'))?.id).toEqual('job-1');
        await scheduler.runNow('job-1');
        expect(calls.map(call => call.method)).toEqual([
            'scheduler.list',
            'scheduler.pause',
            'scheduler.resume',
            'scheduler.recover',
            'scheduler.run_now'
        ]);
        expect(calls.slice(1).every(call => call.params.taskId === 'job-1')).toEqual(true);
        expect(scheduler.getTasks()[0].runCount).toEqual(7);
        expect(scheduler.getTasks()[0].nextRunAt).toEqual(42);
    }

    @Test('cancel drops the job from the cache')
    async cancel() {
        const { rpc, calls } = rpcStub();
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        await scheduler.refreshTasks();
        await scheduler.cancel('job-1');
        expect(calls[1]).toEqual({ method: 'scheduler.cancel', params: { taskId: 'job-1' } });
        expect(scheduler.getTasks()).toEqual([]);
    }

    @Test('without a gateway transport the scheduler stays empty instead of throwing')
    async noTransport() {
        const scheduler = new AgentConsoleRemoteScheduler();
        expect(await scheduler.refreshTasks()).toEqual([]);
        expect(await scheduler.pause('job-1')).toEqual(undefined);
        await scheduler.cancel('job-1');
        expect(scheduler.getTasks()).toEqual([]);
    }

    @Test('an older gateway without scheduler RPCs boots with an empty list')
    async olderGateway() {
        const rpc = {
            request: async () => {
                throw Object.assign(new Error('Unknown method: scheduler.list'), { code: -32601 });
            }
        };
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        expect(await scheduler.refreshTasks()).toEqual([]);
        expect(await scheduler.pause('job-1')).toEqual(undefined);
        expect(scheduler.getTasks()).toEqual([]);
    }

    @Test('real scheduler failures still surface instead of reading as no jobs')
    async failuresSurface() {
        const rpc = {
            request: async () => {
                throw Object.assign(new Error('boom'), { code: -32004 });
            }
        };
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        await expect(scheduler.refreshTasks()).rejects.toThrow('boom');
    }

    @Test('the jobs handlers await the remote refresh instead of the cache')
    async handlersRefresh() {
        const { rpc, calls } = rpcStub();
        const scheduler = new AgentConsoleRemoteScheduler(rpc);
        const state: any = {
            tasks: [] as any[],
            tasksCount: 0,
            focused: false,
            selection: undefined as string | undefined,
            setScheduledTasks(next: any[]) { this.tasks = next; },
            setTasksCount(count: number) { this.tasksCount = count; },
            setSessionsFocused(value: boolean) { this.focused = value; },
            setTasksFocused(value: boolean) { this.focused = value; },
            setToolsFocused(value: boolean) { this.focused = value; },
            setApprovalsFocused(value: boolean) { this.focused = value; },
            setJobsFocused(value: boolean) { this.focused = value; },
            closeMessageDetail() { /* noop */ },
            closeReview() { /* noop */ },
            closeGitSnapshotDetail() { /* noop */ },
            setSelectedScheduledTaskId(id: string) { this.selection = id; },
            setNotice() { /* noop */ },
            setLastError() { /* noop */ }
        };
        const ctx: any = {
            scheduler,
            state,
            translator: undefined,
            notify: () => undefined,
            transcriptNavigationController: { setFocused: () => undefined }
        };

        await refreshScheduledTasks(ctx);
        expect(state.tasks.map((task: any) => task.id)).toEqual(['job-1']);
        expect(state.tasksCount).toEqual(1);

        await openScheduledJobsDashboard(ctx, 'job-1');
        expect(state.focused).toEqual(true);
        expect(state.selection).toEqual('job-1');
        // Both handlers read the gateway, never the stale local cache.
        expect(calls.map(call => call.method)).toEqual(['scheduler.list', 'scheduler.list']);
    }
}
