import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { buildAgentAppRpcCapabilities } from '../src/app-rpc/capabilities';
import { resolveAgentRpcContract } from '../src/app-rpc/rpc-contracts';
import {
    cancelScheduledTask,
    listScheduledTasks,
    pauseScheduledTask,
    recoverScheduledTask,
    resumeScheduledTask,
    runScheduledTaskNow
} from '../src/app-rpc/scheduler-rpc';
import { AppRpcServer } from '../src/app-rpc/AppRpcServer';
import { AgentAppServerModule } from '../src/agent-app-server.module';
import { provideAgentOrmStorage } from '@tsdi/agent';

const TASKS = [
    { id: 'job-1', sessionId: 's1', prompt: 'ping', scheduleType: 'cron', cronExpr: '5,35 * * * *' },
    { id: 'job-2', sessionId: 's2', prompt: 'pong', scheduleType: 'once', runAt: 1 }
];

function schedulerStub(overrides: Record<string, any> = {}) {
    const calls: Array<{ action: string; id: string }> = [];
    const base: any = {
        getTasks: () => TASKS,
        async pause(id: string) {
            calls.push({ action: 'pause', id });
            return { ...TASKS[0], id, paused: true };
        },
        async resume(id: string) {
            calls.push({ action: 'resume', id });
            return { ...TASKS[0], id, paused: false };
        },
        async recover(id: string) {
            calls.push({ action: 'recover', id });
            return { ...TASKS[0], id, manualRecoveryRequired: false };
        },
        async runNow(id: string) {
            calls.push({ action: 'runNow', id });
            return { ...TASKS[0], id, runCount: 3, nextRunAt: 99 };
        },
        async cancel(id: string) {
            calls.push({ action: 'cancel', id });
        }
    };
    return { scheduler: { ...base, ...overrides }, calls };
}

function host(scheduler: any, owned: string[] = ['s1', 's2'], overrides: Record<string, any> = {}) {
    const authorized: string[] = [];
    // Every session the stub knows about is owned; `unowned` marks the
    // ownerless ones a principal may claim.
    const unowned: string[] = [];
    return {
        scheduler,
        owners: {
            listOwned: async (ids: string[]) => ids.filter(id => owned.includes(id)),
            hasOwner: async (id: string) => !unowned.includes(id)
        },
        ensureSessionAccess: async (sessionId: string) => {
            authorized.push(sessionId);
            if (!owned.includes(sessionId)) {
                const error = new Error('Forbidden');
                (error as any).code = 'forbidden';
                throw error;
            }
        },
        authorized,
        ...overrides
    };
}

@Suite('Gateway scheduler.* RPCs')
export class SchedulerRpcTest {

    @Test('registers the six scheduler capabilities')
    async capabilities() {
        const methods: string[] = buildAgentAppRpcCapabilities().methods;
        for (const method of ['scheduler.list', 'scheduler.pause', 'scheduler.resume', 'scheduler.cancel', 'scheduler.run_now', 'scheduler.recover']) {
            expect(methods).toContain(method);
        }
    }

    @Test('lists workspace jobs and filters sessions the principal does not own')
    async listFiltered() {
        const fake = host(schedulerStub().scheduler, ['s1']);
        const all = await listScheduledTasks(fake as any, {}, { principalId: undefined as any });
        expect(all.tasks.map((task: any) => task.id)).toEqual(['job-1', 'job-2']);

        const scoped = await listScheduledTasks(fake as any, {}, { principalId: 'user-1' } as any);
        expect(scoped.tasks.map((task: any) => task.id)).toEqual(['job-1']);
    }

    @Test('ownerless sessions stay visible so TUI-created jobs reach the local browser')
    async ownerlessVisible() {
        const fake = host(schedulerStub().scheduler, []);
        (fake as any).owners.hasOwner = async () => false;
        const scoped = await listScheduledTasks(fake as any, {}, { principalId: 'local-system' } as any);
        expect(scoped.tasks.map((task: any) => task.id)).toEqual(['job-1', 'job-2']);
    }

    @Test('pause/resume/recover/run-now round-trip the updated task')
    async actions() {
        const stub = schedulerStub();
        const fake = host(stub.scheduler);
        expect((await pauseScheduledTask(fake as any, { taskId: 'job-1' }, {} as any)).task.paused).toEqual(true);
        expect((await resumeScheduledTask(fake as any, { taskId: 'job-1' }, {} as any)).task.paused).toEqual(false);
        expect((await recoverScheduledTask(fake as any, { taskId: 'job-1' }, {} as any)).task.manualRecoveryRequired).toEqual(false);
        const run = await runScheduledTaskNow(fake as any, { taskId: 'job-1' }, {} as any);
        expect(run.task.runCount).toEqual(3);
        expect(stub.calls.map(call => call.action)).toEqual(['pause', 'resume', 'recover', 'runNow']);
        // Mutations authorize the task's own session before touching it.
        expect(fake.authorized).toEqual(['s1', 's1', 's1', 's1']);
    }

    @Test('cancel authorizes and reports the cancelled job')
    async cancel() {
        const stub = schedulerStub();
        const fake = host(stub.scheduler);
        expect(await cancelScheduledTask(fake as any, { taskId: 'job-2' }, {} as any)).toEqual({ cancelled: true, taskId: 'job-2' });
        expect(stub.calls).toEqual([{ action: 'cancel', id: 'job-2' }]);
        expect(fake.authorized).toEqual(['s2']);
    }

    @Test('unknown jobs, unsupported actions and missing schedulers are diagnosable')
    async errors() {
        const fake = host(schedulerStub().scheduler);
        await expect(pauseScheduledTask(fake as any, { taskId: 'nope' }, {} as any)).rejects.toThrow(/not found/);
        await expect(pauseScheduledTask(fake as any, {}, {} as any)).rejects.toThrow(/taskId/);

        const unsupported = host(schedulerStub({ pause: undefined }).scheduler);
        await expect(pauseScheduledTask(unsupported as any, { taskId: 'job-1' }, {} as any)).rejects.toThrow(/does not support pause/);

        const failing = host(schedulerStub({ runNow: async () => undefined }).scheduler);
        await expect(runScheduledTaskNow(failing as any, { taskId: 'job-1' }, {} as any)).rejects.toThrow(/could not be run/);

        await expect(listScheduledTasks({ scheduler: undefined } as any, {}, {} as any)).rejects.toThrow(/not configured/);
    }

    @Test('forbidden sessions are rejected before the scheduler mutates')
    async forbidden() {
        const stub = schedulerStub();
        const fake = host(stub.scheduler, []);
        await expect(pauseScheduledTask(fake as any, { taskId: 'job-1' }, { principalId: 'user-1' } as any)).rejects.toThrow(/Forbidden/);
        expect(stub.calls).toEqual([]);
    }

    @Test('contract handlers resolve to the scheduler seams')
    async contractsWired() {
        const stub = schedulerStub();
        const fake = host(stub.scheduler);
        const contract = resolveAgentRpcContract('scheduler.pause')!;
        const result = await contract.handler({
            params: { taskId: 'job-1' },
            context: {} as any,
            runtime: {} as any,
            host: fake,
            authorize: async () => undefined
        } as any);
        expect(result.task.paused).toEqual(true);
        expect(stub.calls).toEqual([{ action: 'pause', id: 'job-1' }]);
    }

    @Test('a booted gateway answers scheduler.list and rejects unknown jobs')
    async gatewayEndToEnd() {
        const root = mkdtempSync(join(tmpdir(), 'tsdi-scheduler-rpc-'));
        const ctx = await Application.run(AgentAppServerModule, {
            providers: [...provideAgentOrmStorage(root)]
        });
        try {
            const rpc = ctx.get(AppRpcServer) as AppRpcServer;
            const listed = await rpc.handle({ jsonrpc: '2.0', id: 1, method: 'scheduler.list', params: {} }, { principalId: 'local-system' });
            expect(Array.isArray((listed as any).result?.tasks)).toEqual(true);

            const missing = await rpc.handle({ jsonrpc: '2.0', id: 2, method: 'scheduler.pause', params: { taskId: 'missing-job' } }, { principalId: 'local-system' });
            expect((missing as any).error?.message).toContain("Scheduled job 'missing-job' not found");
        } finally {
            await ctx.close();
            rmSync(root, { recursive: true, force: true });
        }
    }
}
