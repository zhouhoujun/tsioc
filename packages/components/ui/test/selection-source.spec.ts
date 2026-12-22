import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { SelectionSourceController } from '../common/selection-source';

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

interface Item {
    value: string;
}

@Suite('common selection source controller')
export class SelectionSourceControllerTest {
    @Test('debounces rapid queries and only publishes the latest result')
    async debounces() {
        const calls: string[] = [];
        const results: string[][] = [];
        let loading: boolean[] = [];
        const controller = new SelectionSourceController<Item>({
            source: () => async (query: string) => {
                calls.push(query);
                await wait(10);
                return [{ value: query }];
            },
            debounce: () => 8,
            onLoading: value => { loading.push(value); },
            onResult: items => { results.push(items.map(item => item.value)); }
        });
        controller.load('a');
        controller.load('ab');
        await wait(40);
        expect(calls).toEqual(['ab']);
        expect(results).toEqual([['ab']]);
        expect(loading[loading.length - 1]).toEqual(false);
        controller.dispose();
    }

    @Test('aborts the previous request and ignores its stale result')
    async stale() {
        const aborted: string[] = [];
        const results: string[][] = [];
        const controller = new SelectionSourceController<Item>({
            source: () => (query: string, signal: AbortSignal) => new Promise((resolve, reject) => {
                const timer = setTimeout(() => resolve([{ value: query }]), query === 'old' ? 30 : 5);
                signal.addEventListener('abort', () => {
                    aborted.push(query);
                    clearTimeout(timer);
                    reject(new Error('aborted'));
                });
            }),
            debounce: () => 0,
            onResult: items => { results.push(items.map(item => item.value)); }
        });
        controller.load('old', true);
        await wait(2);
        controller.load('new', true);
        await wait(40);
        expect(aborted).toEqual(['old']);
        expect(results).toEqual([['new']]);
        controller.dispose();
    }

    @Test('caches successful queries and serves cache hits immediately')
    async caches() {
        let calls = 0;
        const results: string[][] = [];
        const controller = new SelectionSourceController<Item>({
            source: () => async (query: string) => {
                calls += 1;
                return [{ value: query }];
            },
            debounce: () => 0,
            cacheSize: () => 2,
            onResult: items => { results.push(items.map(item => item.value)); }
        });
        controller.load('x', true);
        await wait(10);
        controller.load('x');
        expect(calls).toEqual(1);
        expect(results).toEqual([['x'], ['x']]);
        controller.dispose();
    }

    @Test('reports errors and retries the last query')
    async retries() {
        let fail = true;
        const errors: string[] = [];
        const results: string[][] = [];
        const controller = new SelectionSourceController<Item>({
            source: () => async (query: string) => {
                if (fail) {
                    throw new Error('boom');
                }
                return [{ value: query }];
            },
            debounce: () => 0,
            onError: message => { errors.push(message); },
            onResult: items => { results.push(items.map(item => item.value)); }
        });
        controller.load('x', true);
        await wait(10);
        fail = false;
        controller.retry();
        await wait(10);
        expect(errors).toEqual(['boom']);
        expect(results).toEqual([['x']]);
        controller.dispose();
    }
}
