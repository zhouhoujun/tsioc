import expect = require('expect');
import { Observable, Subject, throwError } from 'rxjs';
import { canReactive, isReactive, reactive } from '../src/reactive';
import { DefaultReactiveEffect } from '../src/impl/effect';

describe('Reactive Observable data sources', () => {

    it('subscribes to an Observable state source and re-runs bindings on emissions', () => {
        const effect = new DefaultReactiveEffect();
        const source = new Subject<number>();
        const state: any = reactive({ stream: source }, effect);
        const seen: any[] = [];

        effect.run(() => {
            seen.push(state.stream);
        });

        expect(seen).toEqual([undefined]);
        expect(source.observed).toBe(true);

        source.next(1);
        source.next(2);
        expect(seen).toEqual([undefined, 1, 2]);
    });

    it('returns the raw source and does not subscribe outside a running binding', () => {
        const effect = new DefaultReactiveEffect();
        const source = new Subject<string>();
        const state: any = reactive({ stream: source }, effect);

        expect(state.stream).toBe(source);
        expect(source.observed).toBe(false);
        expect(isReactive(source)).toBe(false);
        expect(canReactive(source)).toBe(false);
    });

    it('unsubscribes the previous source when a binding replaces it', () => {
        const effect = new DefaultReactiveEffect();
        const first = new Subject<number>();
        const second = new Subject<number>();
        const state: any = reactive({ stream: first }, effect);
        const seen: any[] = [];

        effect.run(() => {
            seen.push(state.stream);
        });
        expect(first.observed).toBe(true);

        first.next(1);
        expect(seen).toEqual([undefined, 1]);

        state.stream = second;
        expect(first.observed).toBe(false);
        expect(second.observed).toBe(true);

        first.next(2);
        expect(seen).toEqual([undefined, 1, undefined]);

        second.next(3);
        expect(seen).toEqual([undefined, 1, undefined, 3]);
    });

    it('unsubscribes when a branch stops reading the Observable and resubscribes when it returns', () => {
        const effect = new DefaultReactiveEffect();
        const source = new Subject<number>();
        const state: any = reactive({ enabled: true, stream: source }, effect);
        let runs = 0;

        effect.run(() => {
            runs += 1;
            if (state.enabled) {
                void state.stream;
            }
        });
        expect(runs).toBe(1);
        expect(source.observed).toBe(true);

        state.enabled = false;
        expect(runs).toBe(2);
        expect(source.observed).toBe(false);

        source.next(1);
        expect(runs).toBe(2);

        state.enabled = true;
        expect(runs).toBe(3);
        expect(source.observed).toBe(true);
        source.next(2);
        expect(runs).toBe(4);
    });

    it('keeps one subscription for duplicate reads and unrelated re-runs', () => {
        const effect = new DefaultReactiveEffect();
        let subscriptions = 0;
        let teardowns = 0;
        const subject = new Subject<number>();
        const shared = new Observable<number>(subscriber => {
            subscriptions += 1;
            const sub = subject.subscribe(subscriber);
            return () => {
                teardowns += 1;
                sub.unsubscribe();
            };
        });
        const state: any = reactive({ stream: shared, other: 0 }, effect);
        let runs = 0;

        effect.run(() => {
            runs += 1;
            void state.stream;
            void state.stream;
            void state.other;
        });
        expect(subscriptions).toBe(1);
        expect(runs).toBe(1);

        state.other = 1;
        expect(runs).toBe(2);
        expect(subscriptions).toBe(1);

        subject.next(4);
        expect(runs).toBe(3);
        expect(subscriptions).toBe(1);

        state.stream = new Subject<number>();
        expect(teardowns).toBe(1);
    });

    it('shares one subscription across bindings and releases it after the last reader leaves', () => {
        const effect = new DefaultReactiveEffect();
        const source = new Subject<number>();
        const state: any = reactive({ left: true, right: true, stream: source }, effect);
        let leftRuns = 0;
        let rightRuns = 0;

        const left = () => {
            leftRuns += 1;
            if (state.left) void state.stream;
        };
        const right = () => {
            rightRuns += 1;
            if (state.right) void state.stream;
        };
        effect.run(left);
        effect.run(right);
        expect(source.observed).toBe(true);

        source.next(1);
        expect(leftRuns).toBe(2);
        expect(rightRuns).toBe(2);

        state.left = false;
        expect(source.observed).toBe(true);
        source.next(2);
        expect(leftRuns).toBe(3);
        expect(rightRuns).toBe(3);

        state.right = false;
        expect(source.observed).toBe(false);
        source.next(3);
        expect(leftRuns).toBe(3);
        expect(rightRuns).toBe(4);
    });

    it('deduplicates one emission when the same Observable is read at two keys', () => {
        const effect = new DefaultReactiveEffect();
        const source = new Subject<number>();
        const state: any = reactive({ first: source, second: source }, effect);
        let runs = 0;

        effect.run(() => {
            runs += 1;
            void state.first;
            void state.second;
        });
        expect(runs).toBe(1);
        source.next(1);
        expect(runs).toBe(2);
    });

    it('caches synchronous emissions from a completing source without resubscribing', () => {
        const effect = new DefaultReactiveEffect();
        let subscriptions = 0;
        const source = new Observable<number>(subscriber => {
            subscriptions += 1;
            subscriber.next(1);
            subscriber.next(2);
            subscriber.complete();
        });
        const state: any = reactive({ stream: source, other: 0 }, effect);
        const seen: any[] = [];

        effect.run(() => {
            seen.push(state.stream);
            void state.other;
        });
        expect(seen).toEqual([2]);
        expect(subscriptions).toBe(1);

        state.other = 1;
        expect(seen).toEqual([2, 2]);
        expect(subscriptions).toBe(1);
    });

    it('cleans up when an Observable errors without crashing the binding', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ stream: throwError(() => new Error('boom')) }, effect);
        const seen: any[] = [];

        expect(() => effect.run(() => { seen.push(state.stream); })).not.toThrow();
        expect(seen).toEqual([undefined]);
        expect(() => effect.run(() => { seen.push(state.stream); })).not.toThrow();
        expect(seen).toEqual([undefined, undefined]);
    });

    it('unsubscribes on scope dispose and on effect stop', () => {
        const effect = new DefaultReactiveEffect();
        const scopedSource = new Subject<number>();
        const state: any = reactive({ stream: scopedSource }, effect);
        const scope = effect.createScope();

        scope.run(() => effect.run(() => { void state.stream; }));
        expect(scopedSource.observed).toBe(true);
        scope.dispose();
        expect(scopedSource.observed).toBe(false);

        const stoppedSource = new Subject<number>();
        const secondState: any = reactive({ stream: stoppedSource }, effect);
        effect.run(() => { void secondState.stream; });
        expect(stoppedSource.observed).toBe(true);
        effect.stop();
        expect(stoppedSource.observed).toBe(false);
    });
});
