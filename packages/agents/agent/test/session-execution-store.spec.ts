import expect = require('expect');
import { Application } from '@tsdi/core';
import { Suite, Test } from '@tsdi/unit';
import { AgentModule } from '../src/agent.module';
import { provideAgentOrm } from '../src/orm.module';
import { SessionStore } from '../src/memory/SessionStore';

async function store(): Promise<{ sessions: SessionStore; close(): Promise<void> }> {
    const ctx = await Application.run(AgentModule, {
        providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
    });
    return { sessions: ctx.get(SessionStore), close: () => ctx.close() };
}

@Suite('session execution store')
export class SessionExecutionStoreTest {
    @Test('running claims survive until their lease expires, then recover as interrupted')
    async recoverStale() {
        const { sessions, close } = await store();
        try {
            await sessions.acquireTurnLease('s1', 'owner-a', 10_000);
            await sessions.recordExecutionStarted('s1', 'owner-a');
            expect((await sessions.listRunningExecutions()).map(row => row.sessionId)).toEqual(['s1']);
            expect((await sessions.listSessionEvents('s1')).map(event => event.type)).toEqual(['execution.started']);
            expect(await sessions.recoverInterruptedExecutions()).toEqual([]);

            await sessions.releaseTurnLease('s1', 'owner-a');
            const stale = await sessions.recoverInterruptedExecutions();
            expect(stale.map(row => [row.sessionId, row.state])).toEqual([['s1', 'interrupted']]);
            expect(await sessions.listRunningExecutions()).toEqual([]);
            expect((await sessions.listSessionEvents('s1')).map(event => event.type)).toEqual([
                'execution.started',
                'execution.interrupted'
            ]);
        } finally {
            await close();
        }
    }

    @Test('settled executions leave the running set and keep their error')
    async settle() {
        const { sessions, close } = await store();
        try {
            await sessions.recordExecutionStarted('s2', 'owner-b');
            await sessions.settleExecution('s2', 'owner-b', 'failed', 'boom');
            expect(await sessions.listRunningExecutions()).toEqual([]);
            expect((await sessions.listSessionEvents('s2')).map(event => event.type)).toEqual([
                'execution.started',
                'execution.failed'
            ]);
            await sessions.recordExecutionStarted('s3', 'owner-c');
            await sessions.settleExecution('s3', 'owner-c', 'completed');
            expect(await sessions.listRunningExecutions()).toEqual([]);
        } finally {
            await close();
        }
    }
}
