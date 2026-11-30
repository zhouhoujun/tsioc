import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { SessionExecutionCoordinator } from '../src/runtime/SessionExecutionCoordinator';

function sessions() {
    const leased = new Set<string>();
    return {
        leased,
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

        let secondReleased = false;
        const second = coordinator.enter('s1').then(release => {
            secondReleased = true;
            return release;
        });
        await tick();
        expect(secondReleased).toEqual(false);
        expect(coordinator.pendingDepth('s1')).toEqual(2);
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
        expect(store.leased.has('s1')).toEqual(false);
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
