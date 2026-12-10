import { PartialObserver, Subscription } from 'rxjs';

type EventHandler<T> = PartialObserver<T | undefined>;

/**
 * Framework output stream: `emit(value)` pushes to every subscriber.
 *
 * Deliberately a small synchronous emitter instead of an rxjs `Subject`: host
 * handlers run inline (like the callbacks they replace), so a throwing handler
 * propagates back to the emitting component and `try/finally` cleanup keeps
 * working. `subscribe` still returns an rxjs `Subscription` for teardown.
 */
export class EventEmitter<T = any> {
    private readonly subscribers = new Map<Subscription, EventHandler<T>>();
    private _closed = false;

    constructor(public async = false) { }

    /** True while at least one handler is subscribed. */
    get observed(): boolean {
        return this.subscribers.size > 0;
    }

    /** True after `error()`/`complete()`; later values are dropped. */
    get closed(): boolean {
        return this._closed;
    }

    /**
     * Emits an event containing a given value.
     *
     * Returns each handler's return value in subscription order so components
     * that drive async work (for example a button whose click handler returns a
     * promise) can observe pending work without a second side channel. Handlers
     * still run synchronously; callers that do not care can ignore the array.
     *
     * @param value The value to emit.
     */
    emit(value?: T): any[] {
        if (this._closed) {
            return [];
        }
        const results: any[] = [];
        for (const handler of Array.from(this.subscribers.values())) {
            results.push(this.invoke(handler.next, value));
        }
        return results;
    }

    next(value?: T): void {
        this.emit(value);
    }

    error(err: any): void {
        if (this._closed) {
            return;
        }
        this._closed = true;
        const handlers = Array.from(this.subscribers.values());
        this.subscribers.clear();
        for (const handler of handlers) {
            this.invoke(handler.error, err);
        }
    }

    complete(): void {
        if (this._closed) {
            return;
        }
        this._closed = true;
        const handlers = Array.from(this.subscribers.values());
        this.subscribers.clear();
        for (const handler of handlers) {
            this.invoke(handler.complete);
        }
    }

    subscribe(next?: (value: T) => void, error?: (error: any) => void, complete?: () => void): Subscription;
    subscribe(observer: PartialObserver<T | undefined>): Subscription;
    subscribe(next?: any, error?: any, complete?: any): Subscription {
        const handler: EventHandler<T> = next && typeof next === 'object'
            ? { next: next.next, error: next.error, complete: next.complete }
            : { next, error, complete };

        let subscription: Subscription;
        subscription = new Subscription(() => {
            this.subscribers.delete(subscription);
        });
        this.subscribers.set(subscription, handler);

        if (next instanceof Subscription) {
            next.add(subscription);
        }
        return subscription;
    }

    private invoke(fn: ((value?: any) => any) | undefined, value?: any): any {
        if (!fn) {
            return undefined;
        }
        if (this.async) {
            setTimeout(() => fn(value));
            return undefined;
        }
        return fn(value);
    }
}
