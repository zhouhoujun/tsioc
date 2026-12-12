import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { runScheduledTaskNow } from '../src/AgentConsoleScheduledTaskHandlers';

function context(overrides: Record<string, any> = {}) {
    const notices: string[] = [];
    const tasks: any[] = [];
    const calls: string[] = [];
    const scheduler = {
        getTasks: () => tasks,
        async runNow(taskId: string) {
            calls.push(taskId);
            return { id: taskId, sessionId: 's1', prompt: 'p', runCount: 1, lastRunAt: 1 } as any;
        },
        ...overrides.scheduler
    };
    const ctx: any = {
        translator: undefined,
        scheduler,
        state: {
            selectedScheduledTask: { id: 'job-1' },
            setScheduledTasks: (next: any[]) => tasks.splice(0, tasks.length, ...next),
            setTasksCount: (count: number) => { (ctx.state as any).tasksCount = count; },
            setSelectedScheduledTaskId: (id: string) => { (ctx.state as any).selectedId = id; }
        },
        notify: (message: string) => notices.push(message),
        ...overrides
    };
    return { ctx, notices, calls, tasks };
}

@Suite('scheduled task run now')
export class ScheduledTaskRunNowTest {
    @Test('runs the selected task through the scheduler and refreshes the panel')
    async runsSelected() {
        const { ctx, notices, calls, tasks } = context();
        expect(await runScheduledTaskNow(ctx)).toEqual(true);
        expect(calls).toEqual(['job-1']);
        expect((ctx.state as any).selectedId).toEqual('job-1');
        expect(notices[0]).toContain('job-1');
    }

    @Test('reports an unavailable scheduler without throwing')
    async unavailable() {
        const { ctx, notices } = context({ scheduler: undefined });
        expect(await runScheduledTaskNow(ctx, 'job-2')).toEqual(true);
        expect(notices[0]).toContain('not available');
    }

    @Test('reports a task that cannot run now')
    async cannotRun() {
        const { ctx, notices } = context({ scheduler: { getTasks: () => [], runNow: async () => undefined } });
        expect(await runScheduledTaskNow(ctx, 'job-3')).toEqual(true);
        expect(notices[0]).toContain('job-3');
    }
}
