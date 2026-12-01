import expect = require('expect');
import { Application } from '@tsdi/core';
import { Suite, Test } from '@tsdi/unit';
import { AgentModule } from '../src/agent.module';
import { provideAgentOrm } from '../src/orm.module';
import { SessionStore } from '../src/memory/SessionStore';
import { TypeOrmSessionStore } from '../src/memory/TypeOrmSessionStore';
import { TypeOrmBackgroundTaskStore } from '../src/memory/TypeOrmBackgroundTaskStore';
import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentMessageEntity } from '../src/memory/entities';
import { AgentMediaBlobEntity } from '../src/memory/entities-media-blob';
import { projectSessionEvents, replaySessionMessages, verifySessionEventProjection, verifySessionEventReplay } from '../src/session/SessionEventProjector';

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

    @Test('appended messages project into the session event read model')
    async messageProjection() {
        const { sessions, close } = await store();
        try {
            await sessions.append('s4', { id: 'm1', role: 'user', content: 'hello', createdAt: 1 } as any);
            await sessions.append('s4', { id: 'm2', role: 'assistant', content: 'hi', createdAt: 2 } as any);
            const events = await sessions.listSessionEvents('s4');
            expect(events.map(event => event.type)).toEqual(['message.appended', 'message.appended']);
            const projection = projectSessionEvents('s4', events);
            expect(projection.messageCount).toEqual(2);
            expect(projection.roles).toEqual({ user: 1, assistant: 1 });
            expect(projection.lastMessageId).toEqual('m2');
            const verification = verifySessionEventProjection('s4', events, [
                { id: 'm1', role: 'user' },
                { id: 'm2', role: 'assistant' }
            ]);
            expect(verification.matches).toEqual(true);
            expect(verification.actual.roles).toEqual({ user: 1, assistant: 1 });

            const replayed = replaySessionMessages(events);
            expect(replayed.map(message => message.content)).toEqual(['hello', 'hi']);
            const replay = verifySessionEventReplay(replayed, (await sessions.get('s4')).messages);
            expect(replay.matches).toEqual(true);
            expect(replay.replayedCount).toEqual(2);
        } finally {
            await close();
        }
    }

    @Test('compacting old events into a snapshot keeps replay identical')
    async compactEvents() {
        const { sessions, close } = await store();
        try {
            for (let index = 1; index <= 5; index++) {
                await sessions.append('s5', { id: `m${index}`, role: index % 2 ? 'user' : 'assistant', content: `message ${index}`, createdAt: index } as any);
            }
            const actual = (await sessions.get('s5')).messages;
            const compacted = await sessions.compactSessionEvents('s5', 2);
            expect(compacted.removed).toEqual(5);
            expect(compacted.snapshotId).toBeTruthy();
            const events = await sessions.listSessionEvents('s5');
            expect(events.length).toEqual(1);
            expect(events[0].type).toEqual('session.snapshot');
            const replayed = replaySessionMessages(events);
            expect(replayed.map(message => message.id)).toEqual(actual.map(message => message.id));
            expect(verifySessionEventReplay(replayed, actual).matches).toEqual(true);
            const projection = projectSessionEvents('s5', events);
            expect(projection.messageCount).toEqual(actual.length);
            expect(await sessions.compactSessionEvents('s5', 2)).toMatchObject({ removed: 0 });
        } finally {
            await close();
        }
    }

    @Test('append auto-compacts the event log once it outgrows the retention threshold')
    async autoCompactEvents() {
        class SmallEventStore extends TypeOrmSessionStore {
            protected get autoCompactEventThreshold(): number { return 3; }
            protected get autoCompactKeepLast(): number { return 1; }
        }
        const ctx = await Application.run(AgentModule, {
            providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
        });
        try {
            const store = new SmallEventStore(ctx.get(TypeormAdapter));
            for (let index = 1; index <= 4; index++) {
                await store.append('s6', { id: `m${index}`, role: 'user', content: `message ${index}`, createdAt: index } as any);
            }
            const events = await store.listSessionEvents('s6');
            expect(events.length).toEqual(2);
            expect(events[0].type).toEqual('session.snapshot');
            expect(events[1].type).toEqual('message.appended');
            const replayed = replaySessionMessages(events);
            expect(replayed.map(message => message.id)).toEqual(['m1', 'm2', 'm3', 'm4']);
            expect(verifySessionEventReplay(replayed, (await store.get('s6')).messages).matches).toEqual(true);
        } finally {
            await ctx.close();
        }
    }

    @Test('media parts persist as content-addressed blobs and hydrate on read')
    async mediaBlobs() {
        const ctx = await Application.run(AgentModule, {
            providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
        });
        try {
            const store = ctx.get(TypeOrmSessionStore);
            const adapter = ctx.get(TypeormAdapter);
            const dataUrl = 'data:image/png;base64,' + 'A'.repeat(256);
            await store.append('s7', {
                id: 'm1', role: 'user', content: 'look',
                parts: [{ type: 'image', imageUrl: dataUrl, mediaType: 'image/png' }],
                createdAt: 1
            } as any);
            await store.append('s7', {
                id: 'm2', role: 'assistant', content: 'again',
                parts: [{ type: 'image', imageUrl: dataUrl, mediaType: 'image/png' }],
                createdAt: 2
            } as any);

            const hydrated = await store.get('s7');
            expect(hydrated.messages[0].parts?.[0]).toMatchObject({ type: 'image', imageUrl: dataUrl });
            const rows = await adapter.getRepository(AgentMessageEntity).find({ where: { sessionId: 's7' } as any, order: { sequence: 'ASC' } as any });
            expect((rows[0].parts as any[])[0].imageUrl).toMatch(/^blob:/);
            expect(await adapter.getRepository(AgentMediaBlobEntity).count()).toEqual(1);

            const page = await store.listMessagesPage('s7');
            expect((page.messages[0].parts?.[0] as any).imageUrl).toEqual(dataUrl);
            const events = await store.listSessionEvents('s7');
            expect((events[0].payload.message.parts[0].imageUrl)).toMatch(/^blob:/);
        } finally {
            await ctx.close();
        }
    }

    @Test('background task records round-trip durable job input')
    async backgroundTaskInput() {
        const ctx = await Application.run(AgentModule, {
            providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
        });
        try {
            const store = ctx.get(TypeOrmBackgroundTaskStore);
            await store.put({
                id: 'code-mode-job', sessionId: 's1', status: 'running', goal: 'code_mode',
                startedAt: 1, updatedAt: 1, input: { code: 'return 1;', timeoutMs: 50 }
            });
            expect((await store.get('code-mode-job'))?.input).toEqual({ code: 'return 1;', timeoutMs: 50 });
        } finally {
            await ctx.close();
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
