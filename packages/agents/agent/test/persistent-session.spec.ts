import expect = require('expect');
import { Application, DefaultModuleLoader, ModuleLoader } from '@tsdi/core';
import { Module } from '@tsdi/ioc';
import { AgentOrmModule } from '../src/orm.module';
import { TypeOrmSessionStore } from '../src/memory/TypeOrmSessionStore';
import { replaySessionMessages, verifySessionEventReplay } from '../src/session/SessionEventProjector';

@Module({
    imports: [
        AgentOrmModule.withConnection({
            type: 'sqljs' as any,
            autoLoadEntities: false as any,
            synchronize: true,
            autoSave: false,
            entities: []
        } as any)
    ],
    providers: [
        { provide: ModuleLoader, useValue: new DefaultModuleLoader() },
        TypeOrmSessionStore
    ]
})
class PersistentSessionTestModule {
}

describe('Persistent session store', () => {
    it('persists ordered messages and summary', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-1', { id: '1', role: 'user', content: 'hi', createdAt: 1 });
            await store.append('session-1', { id: '2', role: 'assistant', content: 'hello', createdAt: 2, metadata: { model: 'm1' } });
            await store.setSummary('session-1', 'summary');
            const state = await store.get('session-1');
            expect(state.sessionId).toEqual('session-1');
            expect(state.summary).toEqual('summary');
            expect(state.messages.length).toEqual(2);
            expect(state.messages[0].content).toEqual('hi');
            expect(state.messages[1].content).toEqual('hello');
            expect(state.messages[1].metadata?.model).toEqual('m1');
        } finally {
            await ctx.close();
        }
    });

    it('lists session facts without loading message bodies', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('facts-1', { id: 'm1', role: 'user', content: 'a', createdAt: 1, sectionId: 's1' } as any);
            await store.append('facts-1', { id: 'm2', role: 'assistant', content: 'b', createdAt: 2, sectionId: 's1' } as any);
            await store.append('facts-1', { id: 'm3', role: 'assistant', content: 'c', createdAt: 3 } as any);
            await store.append('facts-2', { id: 'm1', role: 'user', content: 'd', createdAt: 4 } as any);
            // Session lists run on the TUI startup path; reading every transcript
            // made listing cost grow with total history. Facts must use the
            // aggregate query instead of `get`.
            (store as any).get = () => { throw new Error('listSessionFacts must not load transcripts'); };
            const facts = await store.listSessionFacts(['facts-1', 'facts-2']);
            const first = facts.find(fact => fact.sessionId === 'facts-1');
            expect(first?.messageCount).toEqual(3);
            expect(first?.sectionMessageCounts?.s1).toEqual(2);
            expect(facts.find(fact => fact.sessionId === 'facts-2')?.messageCount).toEqual(1);
        } finally {
            await ctx.close();
        }
    });

    it('reads one tool payload by toolCallId without loading the transcript', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            const stdout = Array.from({ length: 200 }, (_value, index) => `line ${index + 1}`).join('\n');
            await store.append('payload-1', { id: 'u1', role: 'user', content: 'run it', createdAt: 1 });
            await store.append('payload-1', {
                id: 't1', role: 'tool', name: 'terminal', toolCallId: 'call-1',
                content: JSON.stringify({ stdout, stderr: '', exitCode: 0 }), createdAt: 2
            } as any);
            (store as any).get = () => { throw new Error('getToolPayload must not load transcripts'); };
            const payload = await store.getToolPayload('payload-1', 'call-1');
            expect(payload).toContain('line 200');
            expect(payload).not.toContain('stdout');
            expect(await store.getToolPayload('payload-1', 'missing')).toBeUndefined();
        } finally {
            await ctx.close();
        }
    });

    it('reloads persisted transcript from the same store', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-2', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.append('session-2', { id: '2', role: 'tool', content: '{"ok":true}', name: 'echo', toolCallId: 'tool-1', createdAt: 2 });
            const first = await store.get('session-2');
            const second = await store.get('session-2');
            expect(first.messages.length).toEqual(2);
            expect(second.messages.length).toEqual(2);
            expect(second.messages[1].role).toEqual('tool');
            expect(second.messages[1].toolCallId).toEqual('tool-1');
        } finally {
            await ctx.close();
        }
    });

    it('persists owner metadata and session id listing', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-3', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setOwner('session-3', 'user-3');
            const state = await store.get('session-3');
            expect(state.ownerPrincipalId).toEqual('user-3');
            expect(await store.listSessionIds()).toContain('session-3');
        } finally {
            await ctx.close();
        }
    });

    it('clears owner without recreating deleted session', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-4', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setOwner('session-4', 'user-4');
            await store.delete('session-4');
            await store.setOwner('session-4', undefined);
            expect(await store.has('session-4')).toEqual(false);
        } finally {
            await ctx.close();
        }
    });

    it('persists project metadata and project indexes', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-5', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setWorkspace('session-5', '/tmp/project-a');
            await store.setProjectMetadata('session-5', {
                projectId: 'exam-system',
                primaryThreadId: 'thread-5',
                sessionRole: 'main',
                rootRequest: 'Build an exam system',
                focusSummary: 'Group related sessions'
            });

            const state = await store.get('session-5');
            expect(state.projectId).toEqual('exam-system');
            expect(state.primaryThreadId).toEqual('thread-5');
            expect(state.sessionRole).toEqual('main');
            expect(state.rootRequest).toEqual('Build an exam system');
            expect(state.focusSummary).toEqual('Group related sessions');

            const projects = await store.listProjects();
            expect(projects).toContainEqual(expect.objectContaining({
                projectKey: 'project:exam-system',
                projectId: 'exam-system',
                workspace: '/tmp/project-a',
                sessionRole: 'main',
                rootRequest: 'Build an exam system',
                focusSummary: 'Group related sessions',
                sessionIds: ['session-5']
            }));
        } finally {
            await ctx.close();
        }
    });

    it('persists thread status and derives thread index status', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-7', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setWorkspace('session-7', '/tmp/project-a');
            await store.setProjectMetadata('session-7', {
                projectId: 'exam-system',
                primaryThreadId: 'thread-7',
                sessionRole: 'worker',
                threadStatus: 'blocked',
                focusSummary: 'worker focus'
            });

            const state = await store.get('session-7');
            expect(state.threadStatus).toEqual('blocked');

            const threads = await store.listThreads();
            expect(threads).toContainEqual(expect.objectContaining({
                threadId: 'thread-7',
                status: 'blocked',
                stage: 'implementation',
                sessionIds: ['session-7']
            }));

            await store.setProjectMetadata('session-7', { sessionRole: 'worker', threadStatus: 'abandoned' });
            expect((await store.get('session-7')).threadStatus).toEqual('abandoned');
        } finally {
            await ctx.close();
        }
    });

    it('listProjects prefers latest active session metadata for grouped projects', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        const originalNow = Date.now;
        let now = 100;
        Date.now = () => ++now;
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-a', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setWorkspace('session-a', '/tmp/project-a');
            await store.setProjectMetadata('session-a', {
                projectId: 'exam-system',
                primaryThreadId: 'thread-a'
            });
            await store.append('session-b', { id: '2', role: 'user', content: 'two', createdAt: 2 });
            await store.setWorkspace('session-b', '/tmp/project-b');
            await store.setProjectMetadata('session-b', {
                projectId: 'exam-system',
                primaryThreadId: 'thread-b'
            });

            const projects = await store.listProjects();
            expect(projects).toContainEqual(expect.objectContaining({
                projectKey: 'project:exam-system',
                projectId: 'exam-system',
                workspace: '/tmp/project-b',
                primaryThreadId: 'thread-b',
                sessionRole: undefined,
                rootRequest: undefined,
                focusSummary: undefined,
                sessionIds: ['session-b', 'session-a']
            }));
        } finally {
            Date.now = originalNow;
            await ctx.close();
        }
    });

    it('persists origin thread id and lists thread indexes', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-6', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setWorkspace('session-6', '/tmp/project-a');
            await store.setProjectMetadata('session-6', {
                projectId: 'exam-system',
                primaryThreadId: 'thread-6',
                originThreadId: 'root-0',
                sessionRole: 'branch',
                rootRequest: 'Build an exam system',
                focusSummary: 'Thread branch work'
            });

            const state = await store.get('session-6');
            expect(state.projectId).toEqual('exam-system');
            expect(state.primaryThreadId).toEqual('thread-6');
            expect(state.originThreadId).toEqual('root-0');
            expect(state.sessionRole).toEqual('branch');
            expect(state.rootRequest).toEqual('Build an exam system');
            expect(state.focusSummary).toEqual('Thread branch work');

            const threads = await store.listThreads();
            expect(threads).toContainEqual(expect.objectContaining({
                threadId: 'thread-6',
                projectId: 'exam-system',
                workspace: '/tmp/project-a',
                title: 'Thread branch work',
                rootRequest: 'Build an exam system',
                status: 'active',
                stage: 'discovery',
                originThreadId: 'root-0',
                currentSessionId: 'session-6',
                sessionIds: ['session-6']
            }));
        } finally {
            await ctx.close();
        }
    });

    it('searches message content across sessions honoring maxSessions and returning metadata', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-1', { id: '1', role: 'user', content: 'pipeline analysis', createdAt: 1 });
            await store.setSummary('session-1', 'router pipeline');
            await store.setWorkspace('session-1', '/tmp/project-a');
            await store.append('session-2', { id: '2', role: 'user', content: 'cache design', createdAt: 2 });
            await store.setSummary('session-2', 'cache layer');
            await store.setWorkspace('session-2', '/tmp/project-b');
            await store.append('session-3', { id: '3', role: 'user', content: 'pipeline retry', createdAt: 3 });

            const results = await store.search('pipeline');
            const ids = results.map((r: any) => r.sessionId).sort();
            expect(ids).toEqual(['session-1', 'session-3']);
            const first = results.find((r: any) => r.sessionId === 'session-1');
            expect(first).toBeTruthy();
            expect(first!.count).toEqual(1);
            expect(first!.summary).toEqual('router pipeline');
            expect(first!.workspace).toEqual('/tmp/project-a');
            expect(first!.snippet).toContain('pipeline analysis');

            const limited = await store.search('pipeline', { limit: 1 });
            expect(limited.length).toEqual(1);

            expect(await store.search('missing')).toEqual([]);
            expect(await store.search('   ')).toEqual([]);
        } finally {
            await ctx.close();
        }
    });

    it('persists title and pinned flags', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-t', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setTitle('session-t', 'My session');
            await store.setPinned('session-t', true);

            const state = await store.get('session-t');
            expect(state.title).toEqual('My session');
            expect(state.pinned).toEqual(true);
        } finally {
            await ctx.close();
        }
    });

    it('clears title with blank input and unpins', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-t', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.setTitle('session-t', 'My session');
            await store.setPinned('session-t', true);

            await store.setTitle('session-t', '   ');
            await store.setPinned('session-t', false);

            const state = await store.get('session-t');
            expect(state.title).toBeUndefined();
            expect(state.pinned).toEqual(false);
        } finally {
            await ctx.close();
        }
    });

    it('persists snapshots and restores transcript', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-s', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await store.append('session-s', { id: '2', role: 'assistant', content: 'two', createdAt: 2, metadata: { model: 'm1' } });
            await store.setSummary('session-s', 'summary');

            const snapshotId = await store.snapshot('session-s', 'checkpoint');
            expect(snapshotId).toMatch(/^snap_/);

            const snapshots = await store.listSnapshots('session-s');
            expect(snapshots).toEqual([{
                snapshotId,
                label: 'checkpoint',
                messageCount: 2,
                summary: 'summary',
                createdAt: expect.any(Number)
            }]);

            await store.append('session-s', { id: '3', role: 'user', content: 'three', createdAt: 3 });
            await store.restoreSnapshot('session-s', snapshotId);

            const state = await store.get('session-s');
            expect(state.messages.length).toEqual(2);
            expect(state.messages.map(message => message.content)).toEqual(['one', 'two']);
            expect(state.messages[1].metadata?.model).toEqual('m1');
            expect(state.summary).toEqual('summary');

            const replayed = replaySessionMessages(await store.listSessionEvents('session-s'));
            expect(replayed.map(message => message.id)).toEqual(['1', '2']);
            expect(verifySessionEventReplay(replayed, state.messages).matches).toEqual(true);
        } finally {
            await ctx.close();
        }
    });

    it('throws when restoring an unknown snapshot', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-s', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            await expect(store.restoreSnapshot('session-s', 'missing')).rejects.toThrow('snapshot not found: missing');
        } finally {
            await ctx.close();
        }
    });

    it('deletes snapshots and removes them on session delete', async () => {
        const ctx = await Application.run(PersistentSessionTestModule);
        try {
            const store = ctx.get(TypeOrmSessionStore) as TypeOrmSessionStore;
            await store.append('session-s', { id: '1', role: 'user', content: 'one', createdAt: 1 });
            const snapshotId = await store.snapshot('session-s');
            await store.deleteSnapshot('session-s', snapshotId);
            expect(await store.listSnapshots('session-s')).toEqual([]);

            await store.snapshot('session-s');
            await store.delete('session-s');
            expect(await store.listSnapshots('session-s')).toEqual([]);
        } finally {
            await ctx.close();
        }
    });
});
