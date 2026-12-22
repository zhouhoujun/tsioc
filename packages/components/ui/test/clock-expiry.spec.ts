import expect = require('expect');
import { ClockExpiry } from '../common/clock-expiry';

function fakeClock() {
    const listeners = new Set<() => void>();
    return {
        listeners,
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        unsubscribe(listener: () => void) {
            listeners.delete(listener);
        },
        tick() {
            for (const listener of [...listeners]) {
                listener();
            }
        }
    };
}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

describe('ClockExpiry', () => {
    it('clears once the animation clock passes the deadline', async () => {
        const clock = fakeClock();
        let cleared = 0;
        const expiry = new ClockExpiry(() => { cleared += 1; }, clock as any);

        expiry.schedule(20);
        clock.tick();
        expect(cleared).toBe(0);

        await wait(35);
        clock.tick();
        expect(cleared).toBe(1);
        expect(clock.listeners.size).toBe(0);

        clock.tick();
        expect(cleared).toBe(1);
    });

    it('cancels without clearing', async () => {
        const clock = fakeClock();
        let cleared = 0;
        const expiry = new ClockExpiry(() => { cleared += 1; }, clock as any);

        expiry.schedule(20);
        expiry.cancel();
        await wait(35);
        clock.tick();
        expect(cleared).toBe(0);
        expect(clock.listeners.size).toBe(0);
    });

    it('disposes like cancel and keeps the clock idle', async () => {
        const clock = fakeClock();
        let cleared = 0;
        const expiry = new ClockExpiry(() => { cleared += 1; }, clock as any);

        expiry.schedule(10);
        expiry.dispose();
        await wait(25);
        clock.tick();
        expect(cleared).toBe(0);
        expect(clock.listeners.size).toBe(0);
    });

    it('never subscribes without a clock or a positive duration', () => {
        const clock = fakeClock();
        let cleared = 0;
        const noClock = new ClockExpiry(() => { cleared += 1; }, null);
        noClock.schedule(10);
        expect(clock.listeners.size).toBe(0);

        const expiry = new ClockExpiry(() => { cleared += 1; }, clock as any);
        expiry.schedule(0);
        expect(clock.listeners.size).toBe(0);
        expect(cleared).toBe(0);
    });
});
