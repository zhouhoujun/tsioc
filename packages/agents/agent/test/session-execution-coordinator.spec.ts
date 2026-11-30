import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { SessionExecutionCoordinator } from '../src/runtime/SessionExecutionCoordinator';

function sessions() {
    const leased = new Set<string>();
    const started: string[] = [];
    const settled: string[] = [];
    return {
        leased,
        started,
        settled,
        async acquireTurnLease(sessionId: string) {
            if (leased.has(sessionId)) return false;
            leased.add(sessionId);
            return true;
        },
        async renewTurnLease(sessionId: string) {
            return leased.has(sessionId);
        },
        async releaseTurnLease(sessionId: string) {
            leased.delete(sessionId);
        },
        async recordExecutionStarted(sessionId: string) {
            started.push(sessionId);
        },
        async settleExecution(sessionId: string, _ownerId: string, state: string) {
            settled.push(`${sessionId}:${state}`);
        },
        async recoverInterruptedExecutions() {
            return [{ sessionId: 'stale', ownerId: 'old', state: 'interrupted', startedAt: 1, updatedAt: 2 }];
        }
    } as any;
}

async function tick(): Promise<void> {
    for (let index = 0; index < 5; index++) await Promise.resolve();
}

@Suite('session execution coordinator')
export class SessionExecutionCoordinatorTest {
    @Test('serializes turns per session and settles to idle')
    async serializes() {
        const store = sessions();
        const coordinator = new SessionExecutionCoordinator(store, { ownerId: 'owner-a', maxPending: 2, leaseTtlMs: 1000 });
        const releaseFirst = await coordinator.enter('s1');
        expect(coordinator.isActive('s1')).toEqual(true);
        expect(store.leased.has('s1')).toEqual(true);
        expect(store.started).toEqual(['s1']);
        expect(coordinator.describe('s1')).toEqual({ active: true, pending: 1 });

        let secondReleased = false;
        const second = coordinator.enter('s1').then(release => {
            secondReleased = true;
            return release;
        });
        await tick();
        expect(secondReleased).toEqual(false);
        expect(coordinator.pendingDepth('s1')).toEqual(2);
        expect(coordinator.describe('s1')).toEqual({ active: true, pending: 2 });
        expect(coordinator.activeIds()).toEqual(['s1']);

        let idle = false;
        const waiting = coordinator.awaitIdle('s1').then(() => { idle = true; });
        releaseFirst();
        const releaseSecond = await second;
        expect(secondReleased).toEqual(true);
        expect(coordinator.isActive('s1')).toEqual(true);
        await tick();
        expect(idle).toEqual(false);

        releaseSecond();
        await waiting;
        expect(idle).toEqual(true);
        expect(coordinator.isActive('s1')).toEqual(false);
        expect(coordinator.describe('s1')).toEqual({ active: false, pending: 0 });
        expect(store.leased.has('s1')).toEqual(false);
        expect(store.settled).toEqual(['s1:completed']);
    }

    @Test('a second process cannot claim a session while the first owns the lease')
    async crossProcessClaim() {
        const store = sessions();
        const first = new SessionExecutionCoordinator(store, { ownerId: 'owner-a', leaseTtlMs: 1000 });
        const second = new SessionExecutionCoordinator(store, { ownerId: 'owner-b', leaseTtlMs: 1000 });
        const releaseFirst = await first.enter('s1');
        expect(first.isActive('s1')).toEqual(true);

        let message = '';
        try {
            await second.enter('s1');
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toContain('another process');
        expect(second.isActive('s1')).toEqual(false);
        expect(store.started).toEqual(['s1']);

        releaseFirst();
        const releaseSecond = await second.enter('s1');
        expect(second.isActive('s1')).toEqual(true);
        expect(store.started).toEqual(['s1', 's1']);
        releaseSecond();
        expect(store.leased.has('s1')).toEqual(false);
    }

    @Test('recovers stale executions from the store')
    async recovers() {
        const coordinator = new SessionExecutionCoordinator(sessions(), { ownerId: 'owner-a' });
        const stale = await coordinator.recover();
        expect(stale.map(item => item.sessionId)).toEqual(['stale']);
        expect(stale[0].state).toEqual('interrupted');
    }

    @Test('rejects beyond maxPending and releases the redundant lease')
    async limit() {
        const store = sessions();
        const coordinator = new SessionExecutionCoordinator(store, { ownerId: 'owner-a', maxPending: 1, leaseTtlMs: 1000 });
        const release = await coordinator.enter('s1');
        let message = '';
        try {
            await coordinator.enter('s1');
        } catch (error) {
            message = error instanceof Error ? error.message : String(error);
        }
        expect(message).toContain('queue limit');
        expect(store.leased.has('s1')).toEqual(true);
        release();
        expect(store.leased.has('s1')).toEqual(false);
    }

    @Test('awaitIdle is immediate when the session is not running')
    async idleImmediate() {
        const coordinator = new SessionExecutionCoordinator(sessions(), { ownerId: 'owner-a' });
        await coordinator.awaitIdle('idle');
        expect(coordinator.pendingDepth('idle')).toEqual(0);
    }
}
