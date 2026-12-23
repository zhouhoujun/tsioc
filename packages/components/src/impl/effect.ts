import { ReactiveEffect, ReactiveScope, noReact } from '../effect';

/**
 * Upper bound on deferred re-entrancy passes. A healthy synchronous cascade
 * settles in a single pass (triggered effects are not themselves running);
 * only a self-feeding write cycle needs extra passes, and those must be bounded
 * so a single `set` can never recurse without limit.
 */
const MAX_REENTRANCY_PASSES = 20;

let reactiveBatchDepth = 0;
const batchedEffects = new Set<DefaultReactiveEffect>();

export type EffectScheduleMode = 'sync' | 'microtask';

/**
 * Per-function run state. Stored on the binding function itself instead of a
 * WeakMap so the hot re-run path needs no extra hash lookups.
 */
const EFFECT_RUNNING = Symbol('__EFFECT_RUNNING');
const EFFECT_DEPS = Symbol('__EFFECT_DEPS');
const EFFECT_SCRATCH = Symbol('__EFFECT_SCRATCH');
const EFFECT_SCOPE = Symbol('__EFFECT_SCOPE');
const EFFECT_OBSERVABLE_DEPS = Symbol('__EFFECT_OBSERVABLE_DEPS');

interface ObservableLocation {
    target: object;
    key: string | symbol;
    source: ObservableSourceEntry;
    readers: Set<Function>;
}

interface ObservableSourceEntry {
    observable: any;
    latest: any;
    hasValue: boolean;
    subscribing: boolean;
    completed: boolean;
    subscription?: { unsubscribe(): void };
    locations: Set<ObservableLocation>;
}

export interface ReactiveEffectOptions {
    /** Custom runner used instead of the built-in synchronous pass. */
    scheduler?: (fn: Function) => void;
    /**
     * 'sync' (default) re-runs dependents inside the write.
     * 'microtask' queues them and flushes once before the next task; state
     * reads still observe the written value immediately.
     */
    schedule?: EffectScheduleMode;
}

/**
 * Coalesce reactive writes into one effect pass. Every trigger inside `fn`
 * queues its dependent effect functions; at the end each effect runs once.
 * This is for full-view swaps (tab switches) that assign many state fields in
 * one transaction; ordinary writes keep the existing synchronous semantics.
 */
export function batchReactiveUpdates<T>(fn: () => T): T {
    reactiveBatchDepth += 1;
    try {
        return fn();
    } finally {
        reactiveBatchDepth -= 1;
        if (reactiveBatchDepth === 0 && batchedEffects.size) {
            const effects = Array.from(batchedEffects);
            batchedEffects.clear();
            effects.forEach(effect => effect.flushBatchedEffects());
        }
    }
}

export class DefaultReactiveEffect implements ReactiveEffect {

    private depsMap = new WeakMap<any, Map<string | symbol, Set<Function>>>();
    private activeEffects = new Set<Function>();
    private pendingEffects = new Set<Function>();
    private runningDepth = 0;
    private flushing = false;
    private scheduler?: (fn: Function) => void;
    private isActive = true;
    readonly schedule: EffectScheduleMode;
    private microtaskQueued = false;

    // Bindings created for one embedded view run under that view's scope, so
    // their dependency functions can be removed when the view is destroyed.
    private currentScope?: ReactiveScope;

    // Innermost binding function currently running. A read belongs to this
    // function only: outer functions on the stack are re-entrant callers, not
    // the reader, so they must not be recorded into the inner view's scope.
    private currentEffectFn?: Function;

    // Allocated lazily: ordinary state never pays for external Observable
    // source bookkeeping. Values are latest emissions per source; locations
    // tie a source to a (target, key) dependency so branch changes and source
    // replacements can release readers and unsubscribe cleanly.
    private observableSources?: Map<object, ObservableSourceEntry>;
    private observableLocations?: Map<object, Map<string | symbol, ObservableLocation>>;

    [noReact] = true;

    constructor(options?: ReactiveEffectOptions) {
        this.scheduler = options?.scheduler;
        this.schedule = options?.schedule ?? 'sync';
    }

    createScope(): ReactiveScope {
        return new DefaultReactiveScope(this);
    }

    /**
     * Track an external Observable read by the active binding and return its
     * latest emitted value. Reads outside a running binding return the source
     * unchanged and never subscribe.
     */
    readObservable(target: object, key: string | symbol, observable: any): any {
        const reader = this.currentEffectFn;
        if (!reader || this.activeEffects.size === 0) {
            return observable;
        }
        let locations = this.observableLocations;
        if (!locations) {
            locations = new Map();
            this.observableLocations = locations;
        }
        let keys = locations.get(target);
        let location = keys?.get(key);
        if (location && location.source.observable !== observable) {
            this.removeObservableLocation(location);
            location = undefined;
        }
        if (location) {
            location.readers.add(reader);
            this.recordObservableDependency(reader, target, key);
            return location.source.hasValue ? location.source.latest : undefined;
        }
        let sources = this.observableSources;
        if (!sources) {
            sources = new Map();
            this.observableSources = sources;
        }
        let source = sources.get(observable);
        let created = false;
        if (!source) {
            source = {
                observable,
                latest: undefined,
                hasValue: false,
                subscribing: false,
                completed: false,
                locations: new Set()
            };
            sources.set(observable, source);
            created = true;
        }
        location = { target, key, source, readers: new Set() };
        source.locations.add(location);
        if (!keys) {
            keys = new Map();
            locations.set(target, keys);
        }
        keys.set(key, location);
        location.readers.add(reader);
        this.recordObservableDependency(reader, target, key);
        if (created && !source.completed) {
            source.subscribing = true;
            try {
                const subscription = observable.subscribe({
                    next: (value: any) => this.onObservableValue(source!, value),
                    error: () => this.completeObservableSource(source!),
                    complete: () => this.completeObservableSource(source!)
                });
                if (source.completed || source.locations.size === 0) {
                    subscription?.unsubscribe?.();
                } else {
                    source.subscription = subscription;
                }
            } catch {
                source.subscription = undefined;
                this.removeObservableLocation(location);
            } finally {
                source.subscribing = false;
            }
        }
        return source.hasValue ? source.latest : undefined;
    }

    private onObservableValue(source: ObservableSourceEntry, value: any): void {
        source.latest = value;
        source.hasValue = true;
        if (source.subscribing || source.locations.size === 0) {
            return;
        }
        let readers: Set<Function> | undefined;
        for (const location of source.locations) {
            for (const reader of location.readers) {
                if (!readers) {
                    readers = new Set();
                }
                readers.add(reader);
            }
        }
        if (readers) {
            this.scheduleEffectDeps(readers);
        }
    }

    private completeObservableSource(source: ObservableSourceEntry): void {
        if (source.completed) {
            return;
        }
        source.completed = true;
        const subscription = source.subscription;
        source.subscription = undefined;
        if (!source.subscribing) {
            subscription?.unsubscribe?.();
        }
    }

    private recordObservableDependency(fn: Function, target: object, key: string | symbol): void {
        let record = (fn as any)[EFFECT_OBSERVABLE_DEPS] as any[] | undefined;
        if (!record) {
            record = [];
            (fn as any)[EFFECT_OBSERVABLE_DEPS] = record;
        }
        for (let i = 0; i < record.length; i += 2) {
            if (record[i] === target && record[i + 1] === key) {
                return;
            }
        }
        record.push(target, key);
    }

    private removeObservableLocation(location: ObservableLocation): void {
        const source = location.source;
        source.locations.delete(location);
        location.readers.clear();
        const locations = this.observableLocations;
        const keys = locations?.get(location.target);
        if (keys?.get(location.key) === location) {
            keys.delete(location.key);
            if (keys.size === 0) {
                locations!.delete(location.target);
            }
        }
        if (source.locations.size === 0) {
            this.observableSources?.delete(source.observable);
            const subscription = source.subscription;
            source.subscription = undefined;
            subscription?.unsubscribe?.();
        }
    }

    private releaseObservableReader(fn: Function, target: object, key: string | symbol): void {
        const location = this.observableLocations?.get(target)?.get(key);
        if (!location) {
            return;
        }
        location.readers.delete(fn);
        if (location.readers.size === 0) {
            this.removeObservableLocation(location);
        }
    }

    private appendObservableDeps(record: any[], extra: any[]): void {
        for (let i = 0; i < extra.length; i += 2) {
            const target = extra[i];
            const key = extra[i + 1];
            let present = false;
            for (let j = 0; j < record.length; j += 2) {
                if (record[j] === target && record[j + 1] === key) {
                    present = true;
                    break;
                }
            }
            if (!present) {
                record.push(target, key);
            }
        }
    }

    private reconcileObservableDeps(fn: Function, previous: any[], current: any[] | undefined): void {
        for (let i = 0; i < previous.length; i += 2) {
            const target = previous[i];
            const key = previous[i + 1];
            let retained = false;
            if (current) {
                for (let j = 0; j < current.length; j += 2) {
                    if (current[j] === target && current[j + 1] === key) {
                        retained = true;
                        break;
                    }
                }
            }
            if (!retained) {
                this.releaseObservableReader(fn, target, key);
            }
        }
    }

    track(target: any, key: string | symbol): void {
        // Reads outside any running effect cannot be dependents; skip so plain
        // state traversal never allocates dependency maps.
        if (this.activeEffects.size === 0) {
            return;
        }
        // Only the innermost running binding is the reader. Outer functions on
        // the stack merely triggered this run; subscribing them to the inner
        // reads leaves them registered against another view's scope, so
        // destroying that view would silently unsubscribe them.
        const reader = this.currentEffectFn;
        if (reader === undefined) {
            return;
        }
        if (!this.depsMap.has(target)) {
            this.depsMap.set(target, new Map());
        }

        const targetMap = this.depsMap.get(target);
        if (!targetMap) {
            return;
        }

        let deps = targetMap.get(key);
        if (!deps) {
            deps = new Set<Function>();
            targetMap.set(key, deps);
        }

        // 添加当前激活的effect
        const size = deps.size;
        deps.add(reader);
        // Record only the first registration in this run (Set guarantees
        // duplicates are no-ops), which keeps branch-change cleanup cheap.
        if (deps.size !== size) {
            const record = (reader as any)[EFFECT_DEPS] as any[] | undefined;
            if (record) {
                record.push(target, key);
            }
        }
        const scope = this.currentScope;
        if (scope) {
            scope.record(target, key, reader);
        }
    }

    // 增强trigger方法支持生命周期标记
    trigger(target: any, key: string | symbol, isLifecycleHook = false): void {
        const targetMap = this.depsMap.get(target);
        if (!targetMap) return;

        const deps = targetMap.get(key);
        if (deps) {
            this.scheduleEffectDeps(deps, isLifecycleHook);
        }
    }

    private scheduleEffectDeps(deps: Set<Function>, isLifecycleHook = false): void {
        if (reactiveBatchDepth > 0 && !isLifecycleHook) {
            deps.forEach(effectFn => this.pendingEffects.add(effectFn));
            batchedEffects.add(this);
            return;
        }
        if (this.schedule === 'microtask' && !isLifecycleHook) {
            deps.forEach(effectFn => this.pendingEffects.add(effectFn));
            this.scheduleMicrotaskFlush();
            return;
        }
        // 如果是生命周期钩子变化，立即执行
        // 必须经由 run() 执行，以便重跑期间 activeEffects 生效，
        // 使重跑过程中首次读取的依赖也能被 track 收集。
        if (!isLifecycleHook && this.scheduler) {
            this.scheduler(() => this.runDependents(deps));
            return;
        }
        if (deps.size === 1) {
            const effectFn = deps.values().next().value as Function;
            if (this.activeEffects.has(effectFn)) {
                this.pendingEffects.add(effectFn);
            } else {
                this.run(effectFn);
            }
            return;
        }
        this.runDependents(deps);
    }

    private runDependents(deps: Set<Function>): void {
        Array.from(deps).forEach(effectFn => {
            if (this.activeEffects.has(effectFn)) {
                this.pendingEffects.add(effectFn);
            } else {
                this.run(effectFn);
            }
        });
    }

    private scheduleMicrotaskFlush(): void {
        if (this.microtaskQueued) {
            return;
        }
        this.microtaskQueued = true;
        Promise.resolve().then(() => {
            this.microtaskQueued = false;
            if (this.pendingEffects.size > 0) {
                this.flushPendingEffects();
            }
        });
    }


    // 添加effect函数
    run(fn: Function, scope?: ReactiveScope) {
        const state = fn as any;
        // A binding keeps the scope of the view that created it. Falling back
        // to the ambient scope first would let a re-run triggered while another
        // view is being built adopt (and later inherit) that foreign scope, so
        // destroying the other view would unsubscribe this binding.
        const resolvedScope = scope ?? state[EFFECT_SCOPE] ?? this.currentScope;
        if (resolvedScope && state[EFFECT_SCOPE] !== resolvedScope) {
            state[EFFECT_SCOPE] = resolvedScope;
        }
        const previousScope = this.currentScope;
        const previousEffectFn = this.currentEffectFn;
        this.currentScope = resolvedScope;
        this.currentEffectFn = fn;

        const owned = !state[EFFECT_RUNNING];
        let previousDeps: any[] | undefined;
        let runRecord: any[] | undefined;
        let previousObservableDeps: any[] | undefined;
        if (owned) {
            previousDeps = state[EFFECT_DEPS];
            if (previousDeps?.length) {
                // Drop last run's dependencies first; reads below re-register
                // only the keys the current branch still uses.
                this.removeDeps(fn, previousDeps);
            }
            const record: any[] = state[EFFECT_SCRATCH] ?? [];
            state[EFFECT_SCRATCH] = undefined;
            record.length = 0;
            runRecord = record;
            state[EFFECT_DEPS] = record;
            // Observable dependencies are reconciled after a successful run:
            // releasing at run start would unsubscribe and resubscribe a cold
            // source on every unrelated state change. New reads lazily create
            // the next record, so plain bindings allocate nothing here.
            if (this.observableLocations) {
                previousObservableDeps = state[EFFECT_OBSERVABLE_DEPS];
                if (previousObservableDeps) {
                    state[EFFECT_OBSERVABLE_DEPS] = undefined;
                }
            }
            state[EFFECT_RUNNING] = true;
        }

        this.runningDepth += 1;
        this.activeEffects.add(fn);
        let failed = true;
        try {
            const result = fn();
            failed = false;
            return result;
        } finally {
            this.activeEffects.delete(fn);
            this.currentScope = previousScope;
            this.currentEffectFn = previousEffectFn;
            this.runningDepth -= 1;
            if (owned && runRecord) {
                if (failed) {
                    // A throwing binding must keep its previous dependencies so
                    // later writes can retry it. Merge keys discovered before
                    // the throw so the next run can drop them too.
                    if (previousDeps?.length) {
                        this.addDeps(fn, previousDeps);
                    }
                    state[EFFECT_DEPS] = previousDeps ? previousDeps.concat(runRecord) : runRecord.slice();
                    state[EFFECT_SCRATCH] = previousDeps ?? runRecord;
                    if (this.observableLocations) {
                        const failedObservableDeps = state[EFFECT_OBSERVABLE_DEPS];
                        if (previousObservableDeps) {
                            if (failedObservableDeps) {
                                this.appendObservableDeps(previousObservableDeps, failedObservableDeps);
                            }
                            state[EFFECT_OBSERVABLE_DEPS] = previousObservableDeps;
                        }
                    }
                } else {
                    state[EFFECT_DEPS] = runRecord;
                    // Reuse the previous array as scratch on the next run.
                    state[EFFECT_SCRATCH] = previousDeps;
                    if (previousObservableDeps) {
                        this.reconcileObservableDeps(fn, previousObservableDeps, state[EFFECT_OBSERVABLE_DEPS]);
                    }
                }
                state[EFFECT_RUNNING] = false;
            }
            if (this.runningDepth === 0 && !this.flushing && this.pendingEffects.size > 0) {
                this.flushPendingEffects();
            }
        }
    }

    private removeDeps(fn: Function, record: any[]): void {
        for (let i = 0; i < record.length; i += 2) {
            const target = record[i];
            const key = record[i + 1];
            const targetMap = this.depsMap.get(target);
            const deps = targetMap?.get(key);
            if (!deps) {
                continue;
            }
            deps.delete(fn);
            // Leave empty sets in place: the binding usually re-adds the same
            // key on its next run, and removing map entries costs more than it
            // saves for transient branch changes.
        }
    }

    private addDeps(fn: Function, record: any[]): void {
        for (let i = 0; i < record.length; i += 2) {
            const target = record[i];
            const key = record[i + 1];
            let targetMap = this.depsMap.get(target);
            if (!targetMap) {
                targetMap = new Map();
                this.depsMap.set(target, targetMap);
            }
            let deps = targetMap.get(key);
            if (!deps) {
                deps = new Set();
                targetMap.set(key, deps);
            }
            deps.add(fn);
        }
    }

    /** Run arbitrary setup work under a scope without registering it as an effect. */
    runInScope<T>(scope: ReactiveScope, fn: () => T): T {
        const previousScope = this.currentScope;
        const previousEffectFn = this.currentEffectFn;
        this.currentScope = scope;
        // Reads performed while building the view but outside a binding run
        // must not be attributed to the caller's binding.
        this.currentEffectFn = undefined;
        try {
            return fn();
        } finally {
            this.currentScope = previousScope;
            this.currentEffectFn = previousEffectFn;
        }
    }

    /** Flush effects queued by {@link batchReactiveUpdates}. */
    flushBatchedEffects(): void {
        if (!this.flushing && this.pendingEffects.size > 0) {
            this.flushPendingEffects();
        }
    }

    private flushPendingEffects(): void {
        if (this.flushing) {
            return;
        }
        this.flushing = true;
        try {
            for (let pass = 0; pass < MAX_REENTRANCY_PASSES && this.pendingEffects.size > 0; pass++) {
                const jobs = Array.from(this.pendingEffects);
                this.pendingEffects.clear();
                jobs.forEach(fn => {
                    if (!this.activeEffects.has(fn)) {
                        this.run(fn);
                    }
                });
            }
            this.pendingEffects.clear();
        } finally {
            this.flushing = false;
        }
    }

    untrack<R>(fn: () => R): R {
        // Swap the active set instead of copying it: collect nothing while
        // `fn` runs, then restore the outer set as-is.
        const active = this.activeEffects;
        this.activeEffects = new Set<Function>();
        try {
            return fn();
        } finally {
            this.activeEffects = active;
        }
    }

    /**
     * Remove one binding function from a target/key dependency set. Called by a
     * view scope on destroy; safe to call after the effect was stopped.
     */
    removeDependency(target: object, key: string | symbol, fn: Function): void {
        delete (fn as any)[EFFECT_SCOPE];
        this.releaseObservableReader(fn, target, key);
        const targetMap = this.depsMap.get(target);
        const deps = targetMap?.get(key);
        if (!deps) {
            return;
        }
        deps.delete(fn);
        if (deps.size === 0) {
            targetMap!.delete(key);
            if (targetMap!.size === 0) {
                this.depsMap.delete(target);
            }
        }
    }

    // 清理特定target的依赖
    cleanup(target: any) {
        this.depsMap.delete(target);
        const keys = this.observableLocations?.get(target);
        if (keys) {
            for (const location of Array.from(keys.values())) {
                this.removeObservableLocation(location);
            }
        }
    }

    // 清理所有依赖
    cleanupAll() {
        this.depsMap = new WeakMap();
        this.disposeObservableSources();
    }

    private disposeObservableSources(): void {
        const sources = this.observableSources;
        if (!sources) {
            return;
        }
        this.observableSources = undefined;
        this.observableLocations = undefined;
        for (const source of sources.values()) {
            source.locations.forEach(location => location.readers.clear());
            source.locations.clear();
            const subscription = source.subscription;
            source.subscription = undefined;
            subscription?.unsubscribe?.();
        }
        sources.clear();
    }

    stop(): void {
        if (this.isActive) {
            this.cleanupAll();
            this.isActive = false;
        }
    }

    /** App injector teardown hook: release every dependency held by this effect. */
    onDestroy(): void {
        this.stop();
    }

    get active(): boolean {
        return this.isActive;
    }
}

/**
 * Dependency ownership for one embedded view. It records only the functions
 * that were actually registered while the view was being created/re-run; no
 * values are cached here.
 */
export class DefaultReactiveScope implements ReactiveScope {
    private deps = new Map<object, Map<string | symbol, Set<Function>>>();
    private disposed = false;

    constructor(private effect: DefaultReactiveEffect) { }

    run<T>(fn: () => T): T {
        return this.effect.runInScope(this, fn);
    }

    record(target: object, key: string | symbol, fn: Function): void {
        if (this.disposed) {
            return;
        }
        let keys = this.deps.get(target);
        if (!keys) {
            keys = new Map<string | symbol, Set<Function>>();
            this.deps.set(target, keys);
        }
        let fns = keys.get(key);
        if (!fns) {
            fns = new Set<Function>();
            keys.set(key, fns);
        }
        fns.add(fn);
    }

    dispose(): void {
        if (this.disposed) {
            return;
        }
        this.disposed = true;
        this.deps.forEach((keys, target) => {
            keys.forEach((fns, key) => {
                fns.forEach(fn => this.effect.removeDependency(target, key, fn));
            });
        });
        this.deps.clear();
    }
}
