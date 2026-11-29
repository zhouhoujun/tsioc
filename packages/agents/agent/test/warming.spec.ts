import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import {
    DEFAULT_WARMING_DURATION_MS,
    DEFAULT_WARMING_INTERVAL_MS,
    DEFAULT_WARMING_PROMPT,
    SessionWarmingController,
    normalizeWarmingOptions
} from '../src/runtime/SessionWarmingController';

class FakeClock {
    time = 0;
    private sequence = 1;
    private timers = new Map<number, { at: number; run: () => void }>();

    now(): number { return this.time; }

    setTimeout(run: () => void, ms: number): any {
        const id = this.sequence++;
        this.timers.set(id, { at: this.time + ms, run });
        return id;
    }

    clearTimeout(handle: any): void { this.timers.delete(handle); }

    async advance(ms: number): Promise<void> {
        this.time += ms;
        for (;;) {
            const due = [...this.timers.entries()].filter(([, timer]) => timer.at <= this.time);
            if (!due.length) {
                return;
            }
            for (const [id, timer] of due) {
                this.timers.delete(id);
                timer.run();
                await Promise.resolve();
                await Promise.resolve();
            }
        }
    }

    get pending(): number { return this.timers.size; }
}

@Suite('session warming')
export class SessionWarmingTest {
    @Test('normalizes defaults and explicit options')
    normalizes() {
        expect(normalizeWarmingOptions(false)).toBeUndefined();
        expect(normalizeWarmingOptions(undefined)).toBeUndefined();
        expect(normalizeWarmingOptions(true)).toEqual({
            prompt: DEFAULT_WARMING_PROMPT,
            intervalMs: DEFAULT_WARMING_INTERVAL_MS,
            durationMs: DEFAULT_WARMING_DURATION_MS
        });
        expect(normalizeWarmingOptions({ prompt: ' keep ', intervalMs: 1000, durationMs: 5000 })).toEqual({
            prompt: 'keep',
            intervalMs: 1000,
            durationMs: 5000
        });
    }

    @Test('warms every interval and stops at the duration window')
    async warmsUntilWindowEnds() {
        const clock = new FakeClock();
        const calls: string[] = [];
        const controller = new SessionWarmingController({
            warm: async (sessionId, prompt) => { calls.push(`${sessionId}:${prompt}`); }
        }, { prompt: 'keep', intervalMs: 60_000, durationMs: 300_000 }, clock);
        controller.recordActivity('s1');
        for (let minute = 1; minute <= 4; minute++) {
            await clock.advance(60_000);
            expect(calls.length).toEqual(minute);
        }
        // 5 minutes elapsed: the window is over, the next tick must not warm.
        await clock.advance(60_000);
        expect(calls.length).toEqual(4);
        expect(clock.pending).toEqual(0);
        controller.dispose();
    }

    @Test('waits for a running turn and retries shortly after')
    async waitsWhileBusy() {
        const clock = new FakeClock();
        const calls: string[] = [];
        let busy = true;
        const controller = new SessionWarmingController({
            warm: async () => { calls.push('warm'); },
            isBusy: () => busy
        }, { intervalMs: 60_000, durationMs: 300_000 }, clock);
        controller.recordActivity('s1');
        await clock.advance(60_000);
        expect(calls).toEqual([]);
        busy = false;
        await clock.advance(15_000);
        expect(calls).toEqual(['warm']);
        controller.dispose();
    }

    @Test('reports failures and retries on the next interval')
    async reportsFailures() {
        const clock = new FakeClock();
        const errors: string[] = [];
        let calls = 0;
        const controller = new SessionWarmingController({
            warm: async () => { calls++; if (calls === 1) throw new Error('offline'); },
            onError: error => errors.push(String((error as Error).message))
        }, { intervalMs: 60_000, durationMs: 300_000 }, clock);
        controller.recordActivity('s1');
        await clock.advance(60_000);
        expect(errors).toEqual(['offline']);
        await clock.advance(60_000);
        expect(calls).toEqual(2);
        expect(errors).toEqual(['offline']);
        controller.dispose();
    }

    @Test('a new normal request restarts the window and dispose stops timers')
    async restartsAndDisposes() {
        const clock = new FakeClock();
        const calls: string[] = [];
        const controller = new SessionWarmingController({
            warm: async () => { calls.push('warm'); }
        }, { intervalMs: 60_000, durationMs: 300_000 }, clock);
        controller.recordActivity('s1');
        for (let index = 0; index < 3; index++) {
            await clock.advance(60_000);
        }
        expect(calls.length).toEqual(3);
        controller.recordActivity('s1');
        await clock.advance(60_000);
        expect(calls.length).toEqual(4);
        controller.dispose();
        expect(clock.pending).toEqual(0);
        await clock.advance(600_000);
        expect(calls.length).toEqual(4);
    }
}
