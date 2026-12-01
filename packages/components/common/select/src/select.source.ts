import { noReact } from '@tsdi/components';
import { SelectionSource, SelectionSourceController } from '../../src/selection-source';
import type { SelectOption } from './select';

export interface SelectSourceHost {
    source?: SelectionSource<SelectOption>;
    debounce?: number;
    cacheSize?: number;
    query: string;
    sourceItems: SelectOption[];
    loading: boolean;
    error: string;
    sourceController?: SelectionSourceController<SelectOption>;
}

export function ensureSelectSourceController(host: SelectSourceHost): SelectionSourceController<SelectOption> {
    if (!host.sourceController) {
        const controller = new SelectionSourceController<SelectOption>({
            source: () => host.source,
            debounce: () => Number(host.debounce) || 0,
            cacheSize: () => Number(host.cacheSize) || 20,
            onLoading: loading => { host.loading = loading; },
            onResult: (items, query) => {
                if (query === host.query) {
                    host.sourceItems = items;
                    host.error = '';
                }
            },
            onError: (message, query) => {
                if (query === host.query) {
                    host.sourceItems = [];
                    host.error = message;
                }
            }
        });
        (controller as any)[noReact] = true;
        host.sourceController = controller;
    }
    return host.sourceController;
}

export function loadSelectSource(host: SelectSourceHost, query: string): void {
    if (!host.source) {
        host.sourceItems = [];
        host.loading = false;
        host.error = '';
        return;
    }
    ensureSelectSourceController(host).load(query);
}

export function retrySelectSource(host: SelectSourceHost): void {
    ensureSelectSourceController(host).retry();
}
