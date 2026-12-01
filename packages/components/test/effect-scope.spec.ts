import expect = require('expect');
import { reactive } from '../src/reactive';
import { DefaultReactiveEffect } from '../src/impl/effect';

describe('ReactiveEffect scope', () => {

    it('removes binding dependencies when the scope is disposed', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ value: 0, other: 0 }, effect);
        const scope = effect.createScope();
        let runs = 0;

        scope.run(() => {
            effect.run(() => {
                void state.value;
                runs += 1;
            });
        });
        expect(runs).toBe(1);

        state.value = 1;
        expect(runs).toBe(2);

        scope.dispose();

        state.value = 2;
        state.other = 2;
        expect(runs).toBe(2);
    });

    it('removes deps first discovered on a later re-run', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ flag: false, left: 0, right: 0 }, effect);
        const scope = effect.createScope();
        let runs = 0;

        scope.run(() => {
            effect.run(() => {
                void (state.flag ? state.left : state.right);
                runs += 1;
            });
        });
        expect(runs).toBe(1);

        state.flag = true;
        expect(runs).toBe(2);

        scope.dispose();

        state.left = 1;
        state.right = 1;
        expect(runs).toBe(2);
    });

    it('isolates proxies per effect', () => {
        const first = new DefaultReactiveEffect();
        const second = new DefaultReactiveEffect();
        const raw = { value: 0 };

        const firstState: any = reactive(raw, first);
        const secondState: any = reactive(raw, second);
        expect(firstState).not.toBe(secondState);

        let firstRuns = 0;
        let secondRuns = 0;
        first.run(() => { void firstState.value; firstRuns += 1; });
        second.run(() => { void secondState.value; secondRuns += 1; });

        firstState.value = 1;
        expect(firstRuns).toBe(2);
        expect(secondRuns).toBe(2);
        expect(secondState.value).toBe(1);

        secondState.value = 2;
        expect(firstRuns).toBe(3);
        expect(secondRuns).toBe(3);
        expect(firstState.value).toBe(2);
        expect(secondState.value).toBe(2);
    });

    it('keeps a binding subscribed to its own scope when another view re-runs it', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ value: 0, data: 0 }, effect);
        let outerRuns = 0;
        let innerRuns = 0;

        const outerScope = effect.createScope();
        const innerScope = effect.createScope();

        const innerFn = () => {
            void state.data;
            innerRuns += 1;
        };
        outerScope.run(() => {
            effect.run(() => {
                void state.value;
                outerRuns += 1;
            });
        });
        innerScope.run(() => effect.run(innerFn));

        expect(outerRuns).toBe(1);
        expect(innerRuns).toBe(1);

        // Re-running the outer binding while the inner view is being built must
        // not move it into the inner scope.
        innerScope.run(() => {
            effect.run(() => {
                state.value = 1;
            });
        });
        expect(outerRuns).toBe(2);

        innerScope.dispose();
        state.value = 2;
        expect(outerRuns).toBe(3);
        state.data = 1;
        expect(innerRuns).toBe(1);

        outerScope.dispose();
        state.value = 3;
        expect(outerRuns).toBe(3);
    });

    it('does not record an outer binding into the scope of a nested run', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ trigger: 0, data: 0 }, effect);
        let outerRuns = 0;
        let innerRuns = 0;

        const outerScope = effect.createScope();
        const innerScope = effect.createScope();

        const innerFn = () => {
            void state.data;
            innerRuns += 1;
        };

        innerScope.run(() => effect.run(innerFn));
        outerScope.run(() => {
            effect.run(() => {
                void state.trigger;
                outerRuns += 1;
                // A binding that synchronously runs another binding: the inner
                // run must keep the inner view's scope.
                effect.run(innerFn);
            });
        });

        expect(outerRuns).toBe(1);
        expect(innerRuns).toBe(2);

        // Disposing the outer view must not unsubscribe the inner binding.
        outerScope.dispose();
        state.data = 1;
        expect(innerRuns).toBe(3);
        state.trigger = 1;
        expect(outerRuns).toBe(1);

        innerScope.dispose();
        state.data = 2;
        expect(innerRuns).toBe(3);
    });

    it('keeps dependency cleanup for nested targets', () => {
        const effect = new DefaultReactiveEffect();
        const state: any = reactive({ nested: { count: 0 } }, effect);
        const scope = effect.createScope();
        let runs = 0;

        scope.run(() => {
            effect.run(() => {
                void state.nested.count;
                runs += 1;
            });
        });

        state.nested.count = 1;
        expect(runs).toBe(2);

        scope.dispose();

        state.nested.count = 2;
        expect(runs).toBe(2);
    });
});
