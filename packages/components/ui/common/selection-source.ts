export type SelectionSource<T> = (query: string, signal: AbortSignal) => T[] | Promise<T[]>;

export interface SelectionSourceControllerOptions<T> {
    /** Read the host source lazily so hosts can swap it. */
    source: () => SelectionSource<T> | undefined;
    debounce?: number | (() => number);
    cacheSize?: number | (() => number);
    onLoading?: (loading: boolean) => void;
    onResult?: (items: T[], query: string) => void;
    onError?: (message: string, query: string) => void;
}

/**
 * Shared async-source lifecycle for selection widgets.
 *
 * Owns debounce, abort, stale-response guarding and a small query cache. The
 * component keeps the reactive state (`loading`, `error`, items) and passes it
 * through callbacks, so DOM/TUI bindings keep working without extra listeners.
 */
export class SelectionSourceController<T> {
    private timer?: ReturnType<typeof setTimeout>;
    private abort?: AbortController;
    private request = 0;
    private lastQuery = '';
    private readonly cache = new Map<string, T[]>();
    private disposed = false;

    constructor(private readonly options: SelectionSourceControllerOptions<T>) { }

    load(query: string, immediate = false): void {
        if (this.disposed) {
            return;
        }
        const text = String(query ?? '');
        this.lastQuery = text;
        this.clearTimer();
        this.abortCurrent();
        this.request += 1;
        if (!this.options.source()) {
            this.options.onLoading?.(false);
            return;
        }
        const cached = this.cache.get(text);
        if (cached) {
            // Refresh insertion order for a tiny LRU.
            this.cache.delete(text);
            this.cache.set(text, cached);
            this.options.onLoading?.(false);
            this.options.onResult?.(cached.slice(), text);
            return;
        }
        const wait = Math.max(0, Number(this.resolve(this.options.debounce)) || 0);
        this.options.onLoading?.(true);
        if (!immediate && wait > 0) {
            this.timer = setTimeout(() => {
                this.timer = undefined;
                void this.run(text);
            }, wait);
            return;
        }
        void this.run(text);
    }

    retry(): void {
        if (this.disposed) {
            return;
        }
        this.cache.delete(this.lastQuery);
        this.load(this.lastQuery, true);
    }

    invalidate(): void {
        this.cache.clear();
    }

    cancel(): void {
        this.clearTimer();
        this.abortCurrent();
        this.request += 1;
        this.options.onLoading?.(false);
    }

    dispose(): void {
        this.disposed = true;
        this.clearTimer();
        this.abortCurrent();
        this.cache.clear();
    }

    protected async run(query: string): Promise<void> {
        const source = this.options.source();
        if (!source || this.disposed) {
            return;
        }
        const abort = new AbortController();
        this.abort = abort;
        const request = ++this.request;
        this.options.onLoading?.(true);
        try {
            const result = await source(query, abort.signal);
            if (this.disposed || request !== this.request) {
                return;
            }
            const items = Array.isArray(result) ? result.slice() : [];
            this.remember(query, items);
            this.options.onResult?.(items, query);
        } catch (error) {
            if (this.disposed || request !== this.request) {
                return;
            }
            this.options.onError?.(
                error instanceof Error ? error.message : String(error),
                query
            );
        } finally {
            if (!this.disposed && request === this.request) {
                this.options.onLoading?.(false);
            }
        }
    }

    protected remember(query: string, items: T[]): void {
        this.cache.set(query, items);
        const size = Math.max(1, Math.floor(Number(this.resolve(this.options.cacheSize)) || 20));
        while (this.cache.size > size) {
            const oldest = this.cache.keys().next().value;
            if (oldest === undefined) {
                break;
            }
            this.cache.delete(oldest);
        }
    }

    protected resolve(value: number | (() => number) | undefined): number | undefined {
        return typeof value === 'function' ? value() : value;
    }

    protected abortCurrent(): void {
        this.abort?.abort();
        this.abort = undefined;
    }

    protected clearTimer(): void {
        if (this.timer !== undefined) {
            clearTimeout(this.timer);
            this.timer = undefined;
        }
    }
}
