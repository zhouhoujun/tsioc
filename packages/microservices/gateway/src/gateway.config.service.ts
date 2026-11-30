import * as os from 'node:os';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { Logger } from '@tsdi/logger';
import { MetricsCollector } from '@tsdi/metrics';
import {
    GATEWAY_OPTIONS,
    GatewayOptions,
    GatewayRouteOptions,
    GatewayRuleOptions
} from './gateway.options';
import { GatewayRuntime } from './gateway.runtime';
import {
    GatewayConfigEvent,
    GatewayConfigEventType,
    GatewayConfigReplicaAck,
    GatewayConfigStoreSnapshot,
    GatewayConfigStore,
    GatewayConfigStoreConflictError,
    cloneGatewayConfig,
    gatewayConfigHash
} from './config.store';

export interface GatewayConfigDiff {
    routes: {
        added: string[];
        removed: string[];
        changed: string[];
        changedFields?: Record<string, string[]>;
        changedValues?: Record<string, Record<string, { before: any; after: any }>>;
    };
    rules: {
        added: string[];
        removed: string[];
        changed: string[];
        changedFields?: Record<string, string[]>;
        changedValues?: Record<string, Record<string, { before: any; after: any }>>;
    };
    options: string[];
}

export interface GatewayConfigApplyOptions {
    /**
     * optimistic concurrency guard. When provided it must match the current
     * version, otherwise a 409 is raised.
     */
    expectedVersion?: number;
    /**
     * compute and return the diff without applying it.
     */
    dryRun?: boolean;
    /**
     * merge routes by `path:service` instead of replacing the whole table.
     */
    mergeRoutes?: boolean;
    /**
     * allow mutation of security-sensitive global options (`auth`, `apiKey`,
     * `signature`, `authorize`, `accessControl`). Admin/API callers must leave
     * this false; trusted config-sync providers may opt in.
     */
    allowSensitive?: boolean;
    /**
     * trusted config-sync sources may include static-only options; they are
     * kept in the snapshot but only hot-reloadable keys affect the request
     * path. Admin callers must leave this false.
     */
    allowNonHot?: boolean;
    source?: string;
    actor?: string;
}

export interface GatewayConfigApplyResult {
    version: number;
    applied: boolean;
    dryRun: boolean;
    diff: GatewayConfigDiff;
    warnings: string[];
}

interface GatewayConfigPlan {
    version: number;
    next: Partial<GatewayOptions>;
    diff: GatewayConfigDiff;
    warnings: string[];
    /** Route paths whose cached responses must be dropped. */
    purgePaths: string[];
    /** Rules/global options changed: drop all derived state. */
    invalidateAll: boolean;
}

export interface GatewayConfigHistoryEntry {
    version: number;
    timestamp: string;
    source?: string;
    actor?: string;
    diff: GatewayConfigDiff;
    options: Partial<GatewayOptions>;
}

export class GatewayConfigValidationError extends Error {
    readonly statusCode = 400;
    readonly statusMessage = 'Bad Request';
    readonly expose = true;

    constructor(readonly errors: string[]) {
        super(errors.length === 1 ? errors[0] : `Invalid gateway config: ${errors.join('; ')}`);
        this.name = 'GatewayConfigValidationError';
    }
}

export class GatewayConfigVersionError extends Error {
    readonly statusCode = 409;
    readonly statusMessage = 'Conflict';
    readonly expose = true;

    constructor(readonly expected: number, readonly actual: number) {
        super(`Gateway config version conflict: expected ${expected}, actual ${actual}`);
        this.name = 'GatewayConfigVersionError';
    }
}

export class GatewayConfigNotFoundError extends Error {
    readonly statusCode = 404;
    readonly statusMessage = 'Not Found';
    readonly expose = true;

    constructor(readonly version: number) {
        super(`Gateway config version ${version} is not in history`);
        this.name = 'GatewayConfigNotFoundError';
    }
}

const ALLOWED_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'ANY'];

/**
 * Options that the request path actually reads from `GatewayRuntime`, i.e.
 * options that can be hot-reloaded without rebuilding the process.
 */
const HOT_OPTION_KEYS: ReadonlySet<string> = new Set([
    'routes',
    'rules',
    'routeMatching',
    'defaults',
    'rateLimit',
    'globalRateLimit',
    'auth',
    'accessControl',
    'apiKey',
    'signature',
    'authorize',
    'bulkhead',
    'observability',
    'workspaceHeader',
    'defaultWorkspace',
    'workspaceQuotas',
    'excludePaths'
]);

/** Global security policy: never writable through the admin API by default. */
const SENSITIVE_OPTION_KEYS: ReadonlySet<string> = new Set([
    'auth',
    'apiKey',
    'signature',
    'authorize',
    'accessControl',
    'excludePaths'
]);

/**
 * Transactional gateway configuration.
 *
 * All dynamic route/rule/option writes should go through this service:
 * validation → diff → atomic swap → version bump → audit/history.
 */
@Injectable()
export class GatewayConfigService {
    private version = 0;
    private current: Partial<GatewayOptions> = {};
    private readonly history: GatewayConfigHistoryEntry[] = [];
    private readonly maxHistory: number;
    private initialized = false;
    private initializing?: Promise<void>;
    private lastGood?: GatewayConfigStoreSnapshot;
    private readonly replicaId = `${os.hostname()}:${process.pid}`;
    private readonly events: GatewayConfigEvent[] = [];

    constructor(
        @Inject(GatewayRuntime) private readonly runtime: GatewayRuntime,
        @Inject(GATEWAY_OPTIONS, { nullable: true }) private readonly options?: GatewayOptions,
        @Optional() @Inject(Logger) private readonly logger?: Logger,
        @Optional() @Inject(GatewayConfigStore, { nullable: true }) private readonly store?: GatewayConfigStore | null,
        @Optional() @Inject(MetricsCollector, { nullable: true }) private readonly metrics?: MetricsCollector | null
    ) {
        this.maxHistory = 20;
    }

    get hasStore(): boolean {
        return !!this.store;
    }

    get isReady(): boolean {
        return this.initialized;
    }

    getReplicaId(): string {
        return this.replicaId;
    }

    async getReplicaAcks(): Promise<GatewayConfigReplicaAck[]> {
        return (await this.store?.acks?.() ?? []).sort((a, b) => a.replicaId.localeCompare(b.replicaId));
    }

    getEvents(limit = 100): GatewayConfigEvent[] {
        return this.events.slice(-Math.max(0, limit)).reverse();
    }

    /** Durable events when the store supports them, otherwise local memory. */
    async getStoredEvents(limit = 100): Promise<GatewayConfigEvent[]> {
        if (this.store?.events) {
            return this.store.events(limit);
        }
        return this.getEvents(limit);
    }

    /** Record an ACK/NACK from an external data plane (control-plane API). */
    async recordReplicaAck(ack: GatewayConfigReplicaAck): Promise<void> {
        if (!this.store?.ack) {
            throw new Error('Gateway config store does not support replica ACKs');
        }
        await this.store.ack(ack);
        this.recordEvent({
            timestamp: ack.ackAt,
            type: ack.status === 'error' ? 'nack' : 'ack',
            version: ack.version,
            replicaId: ack.replicaId,
            source: ack.source,
            error: ack.error
        });
    }

    getLastGoodSnapshot(): GatewayConfigStoreSnapshot | undefined {
        return this.lastGood ? cloneGatewayConfig(this.lastGood) : undefined;
    }

    /**
     * Load the durable snapshot once. Invalid/missing snapshots keep the
     * static bootstrap configuration instead of crashing the process.
     */
    async ready(): Promise<void> {
        if (this.initialized) {
            return;
        }
        this.initializing ??= this.loadFromStore();
        await this.initializing;
        this.initialized = true;
    }

    /**
     * Reload the durable snapshot (admin `/config/reload`, failover recovery).
     */
    async reload(): Promise<boolean> {
        if (!this.store) {
            this.initialized = true;
            return false;
        }
        const snapshot = await this.store.load();
        if (!snapshot) {
            return false;
        }
        try {
            this.restore(snapshot);
        } catch (error) {
            this.ackSnapshot(snapshot, 'error', (error as Error)?.message ?? String(error));
            throw error;
        }
        return true;
    }

    /**
     * Persist a patch before swapping the live table. On version conflict or
     * write failure the in-memory/runtime config is left untouched.
     */
    async applyPersistent(
        patch: Partial<GatewayOptions>,
        options: GatewayConfigApplyOptions = {}
    ): Promise<GatewayConfigApplyResult> {
        await this.ready();
        const plan = this.plan(patch, options);
        if (options.dryRun) {
            return {
                version: this.version,
                applied: false,
                dryRun: true,
                diff: plan.diff,
                warnings: plan.warnings
            };
        }
        if (!this.store) {
            return this.commit(plan, options);
        }
        const snapshot: GatewayConfigStoreSnapshot = {
            version: plan.version,
            hash: gatewayConfigHash(plan.next),
            options: cloneGatewayConfig(plan.next),
            updatedAt: new Date().toISOString(),
            actor: options.actor,
            source: options.source
        };
        try {
            await this.store.save(snapshot, this.version);
        } catch (error) {
            this.ackSnapshot(snapshot, 'error', (error as Error)?.message ?? String(error));
            if (error instanceof GatewayConfigStoreConflictError) {
                // Another replica won the race; adopt its snapshot so the local
                // table does not stay stale until the next broadcast.
                await this.reload().catch(() => undefined);
                throw new GatewayConfigVersionError(error.expected, error.actual);
            }
            throw error;
        }
        const result = this.commit(plan, options);
        this.lastGood = snapshot;
        return result;
    }

    /**
     * Roll back using durable history when the version is not in the local
     * in-memory window (e.g. after a restart).
     */
    async rollbackPersistent(
        version: number,
        options: GatewayConfigApplyOptions = {}
    ): Promise<GatewayConfigApplyResult> {
        await this.ready();
        const entry = this.history.find(item => item.version === version);
        if (entry) {
            return this.applyPersistent(entry.options, {
                ...options,
                source: options.source ?? `rollback:${version}`
            });
        }
        const snapshots = await this.store?.history?.(this.maxHistory) ?? [];
        const snapshot = snapshots.find(item => item.version === version);
        if (!snapshot) {
            throw new GatewayConfigNotFoundError(version);
        }
        return this.applyPersistent(snapshot.options, {
            ...options,
            source: options.source ?? `rollback:${version}`
        });
    }

    /**
     * Durable versions newest first (used by admin after restart).
     */
    async getStoredHistory(limit = this.maxHistory): Promise<GatewayConfigHistoryEntry[]> {
        const snapshots = await this.store?.history?.(limit) ?? [];
        return snapshots.map(snapshot => ({
            version: snapshot.version,
            timestamp: snapshot.updatedAt,
            source: snapshot.source,
            actor: snapshot.actor,
            diff: { routes: { added: [], removed: [], changed: [] }, rules: { added: [], removed: [], changed: [] }, options: [] },
            options: cloneGatewayConfig(snapshot.options)
        }));
    }

    /**
     * Subscribe to durable config changes (multi-replica convergence).
     * Returns an unsubscribe function; no-op without a store/watch support.
     */
    watchStore(listener?: (snapshot: GatewayConfigStoreSnapshot) => void): () => void {
        if (!this.store?.watch) {
            return () => undefined;
        }
        return this.store.watch(snapshot => {
            if (snapshot.version <= this.version) {
                return;
            }
            try {
                this.restore(snapshot);
                listener?.(snapshot);
            } catch (error) {
                this.ackSnapshot(snapshot, 'error', (error as Error)?.message ?? String(error));
                this.logger?.error?.('gateway.config.rejected', {
                    source: 'config-store',
                    version: snapshot.version,
                    error: (error as Error)?.message
                });
            }
        });
    }

    getVersion(): number {
        return this.version;
    }

    getCurrent(): Partial<GatewayOptions> {
        return this.current;
    }

    getHistory(): GatewayConfigHistoryEntry[] {
        return this.history.slice().reverse();
    }

    /**
     * Validate a dynamic config patch without applying it.
     */
    validate(patch: Partial<GatewayOptions>, options: { allowSensitive?: boolean; allowNonHot?: boolean } = {}): string[] {
        const errors: string[] = [];
        for (const key of Object.keys(patch)) {
            if (!HOT_OPTION_KEYS.has(key)) {
                if (!options.allowNonHot) {
                    errors.push(`option '${key}' cannot be updated at runtime`);
                }
                continue;
            }
            if (!options.allowSensitive && SENSITIVE_OPTION_KEYS.has(key)) {
                errors.push(`option '${key}' requires an explicit trusted config source`);
            }
        }
        if (patch.routes !== undefined && patch.routes !== null && !Array.isArray(patch.routes)) {
            errors.push('routes must be an array');
        }
        if (Array.isArray(patch.routes)) {
            errors.push(...this.validateRoutes(patch.routes));
        }
        if (patch.rules !== undefined && patch.rules !== null && !Array.isArray(patch.rules)) {
            errors.push('rules must be an array');
        }
        if (Array.isArray(patch.rules)) {
            errors.push(...this.validateRules(patch.rules));
        }
        if (patch.routeMatching !== undefined && patch.routeMatching !== 'segment' && patch.routeMatching !== 'legacy') {
            errors.push("routeMatching must be 'segment' or 'legacy'");
        }
        return errors;
    }

    /**
     * Apply a validated patch atomically. Throws validation/version errors
     * without changing the live runtime.
     */
    apply(patch: Partial<GatewayOptions>, options: GatewayConfigApplyOptions = {}): GatewayConfigApplyResult {
        const plan = this.plan(patch, options);
        if (options.dryRun) {
            return {
                version: this.version,
                applied: false,
                dryRun: true,
                diff: plan.diff,
                warnings: plan.warnings
            };
        }
        return this.commit(plan, options);
    }

    private plan(patch: Partial<GatewayOptions>, options: GatewayConfigApplyOptions): GatewayConfigPlan {
        if (options.expectedVersion != null && options.expectedVersion !== this.version) {
            throw new GatewayConfigVersionError(options.expectedVersion, this.version);
        }
        const errors = this.validate(patch, {
            allowSensitive: options.allowSensitive === true,
            allowNonHot: options.allowNonHot === true
        });
        if (errors.length) {
            throw new GatewayConfigValidationError(errors);
        }
        const next = this.merge(this.current, patch, options.mergeRoutes === true);
        errors.push(...this.validateWorkspaceQuotas(next));
        if (errors.length) {
            throw new GatewayConfigValidationError(errors);
        }
        const diff = this.diff(this.current, next);
        const rulesChanged = diff.rules.added.length + diff.rules.removed.length + diff.rules.changed.length > 0;
        const invalidateAll = rulesChanged || diff.options.length > 0;
        return {
            version: this.version + 1,
            next,
            diff,
            warnings: this.warnings(next),
            invalidateAll,
            purgePaths: invalidateAll
                ? []
                : changedRoutePaths(this.current.routes ?? [], next.routes ?? [])
        };
    }

    private commit(plan: GatewayConfigPlan, options: GatewayConfigApplyOptions): GatewayConfigApplyResult {
        // Single atomic swap: readers either see the old or the new table.
        this.current = plan.next;
        this.runtime.setDynamicOptions(plan.next);
        this.version = plan.version;

        const entry: GatewayConfigHistoryEntry = {
            version: this.version,
            timestamp: new Date().toISOString(),
            source: options.source,
            actor: options.actor,
            diff: plan.diff,
            options: this.clone(plan.next)
        };
        this.history.push(entry);
        while (this.history.length > this.maxHistory) {
            this.history.shift();
        }
        if (plan.invalidateAll) {
            this.runtime.invalidateConfigCaches?.();
        } else if (plan.purgePaths.length) {
            void this.runtime.purgeCache(plan.purgePaths);
        }

        this.recordEvent({
            timestamp: entry.timestamp,
            type: 'apply',
            version: this.version,
            replicaId: this.replicaId,
            source: options.source,
            actor: options.actor
        });
        this.logger?.info?.('gateway.config', {
            version: this.version,
            source: options.source,
            actor: options.actor,
            diff: plan.diff
        });
        this.ackSnapshot({
            version: this.version,
            hash: gatewayConfigHash(plan.next),
            options: cloneGatewayConfig(plan.next),
            updatedAt: entry.timestamp,
            actor: options.actor,
            source: options.source
        });

        return {
            version: this.version,
            applied: true,
            dryRun: false,
            diff: plan.diff,
            warnings: plan.warnings
        };
    }

    /**
     * Roll back to a historical version. The rollback itself becomes a new
     * version so clients can still reason about monotonic versions.
     */
    rollback(version: number, options: GatewayConfigApplyOptions = {}): GatewayConfigApplyResult {
        const entry = this.history.find(item => item.version === version);
        if (!entry) {
            throw new GatewayConfigNotFoundError(version);
        }
        return this.apply(entry.options, {
            ...options,
            source: options.source ?? `rollback:${version}`
        });
    }

    private ackSnapshot(
        snapshot: GatewayConfigStoreSnapshot,
        status: 'ok' | 'error' = 'ok',
        error?: string
    ): void {
        if (!this.store?.ack) {
            return;
        }
        this.recordEvent({
            timestamp: new Date().toISOString(),
            type: status === 'error' ? 'nack' : 'ack',
            version: snapshot.version,
            replicaId: this.replicaId,
            source: snapshot.source,
            error
        });
        void this.ackSnapshotRaw({
            replicaId: this.replicaId,
            version: snapshot.version,
            hash: snapshot.hash,
            ackAt: new Date().toISOString(),
            source: snapshot.source,
            status,
            error
        }).catch(error => {
            this.logger?.error?.('gateway.config.ack.failed', {
                version: snapshot.version,
                error: (error as Error)?.message
            });
        });
    }

    private ackSnapshotRaw(ack: GatewayConfigReplicaAck): Promise<void> {
        if (!this.store?.ack) {
            return Promise.resolve();
        }
        return Promise.resolve(this.store.ack(ack));
    }

    private recordEvent(event: GatewayConfigEvent): void {
        if (this.metrics) {
            const source = event.source ?? 'unknown';
            if (event.type === 'apply') {
                this.metrics.increment('gateway_config_apply_total', 1, { result: 'ok', source });
            } else if (event.type === 'nack') {
                this.metrics.increment('gateway_config_apply_total', 1, { result: 'error', source });
                this.metrics.increment('gateway_config_nack_total', 1, { source });
            } else if (event.type === 'ack') {
                this.metrics.increment('gateway_config_ack_total', 1, { status: 'ok' });
            }
        }
        this.events.push(event);
        if (this.events.length > 200) {
            this.events.splice(0, this.events.length - 200);
        }
        if (this.store?.appendEvent) {
            void this.store.appendEvent(event).catch(error => {
                this.logger?.error?.('gateway.config.event.persist.failed', {
                    error: (error as Error)?.message
                });
            });
        }
    }

    private async loadFromStore(): Promise<void> {
        if (!this.store) {
            return;
        }
        let snapshot: GatewayConfigStoreSnapshot | undefined;
        try {
            snapshot = await this.store.load();
            if (!snapshot) {
                return;
            }
            this.restore(snapshot);
            this.lastGood = snapshot;
            this.logger?.info?.('gateway.config.loaded', {
                version: snapshot.version,
                source: 'config-store'
            });
        } catch (error) {
            // A corrupt/offline store must not take the gateway down: keep the
            // static bootstrap config and keep serving.
            if (snapshot) {
                this.ackSnapshot(snapshot, 'error', (error as Error)?.message ?? String(error));
            }
            this.logger?.error?.('gateway.config.load.failed', {
                source: 'config-store',
                error: (error as Error)?.message
            });
        }
    }

    private restore(snapshot: GatewayConfigStoreSnapshot): void {
        const errors = this.validate(snapshot.options, { allowSensitive: true });
        if (errors.length) {
            throw new GatewayConfigValidationError(errors);
        }
        this.current = this.clone(snapshot.options);
        this.version = snapshot.version;
        this.runtime.setDynamicOptions(this.current);
        this.runtime.invalidateConfigCaches?.();
        this.lastGood = snapshot;
        this.ackSnapshot(snapshot);
    }

    private validateRoutes(routes: GatewayRouteOptions[]): string[] {
        const errors: string[] = [];
        const seen = new Set<string>();
        routes.forEach((route, index) => {
            const at = `routes[${index}]`;
            if (!route || typeof route !== 'object') {
                errors.push(`${at} must be an object`);
                return;
            }
            const path = String(route.path ?? '').trim();
            if (!path) {
                errors.push(`${at}.path is required`);
            } else if (!path.startsWith('/')) {
                errors.push(`${at}.path must start with /`);
            } else if (/\s/.test(path)) {
                errors.push(`${at}.path must not contain whitespace`);
            }
            if (!route.service && !route.targetUrl) {
                errors.push(`${at} requires service or targetUrl`);
            }
            if (route.targetUrl && !/^(https?:\/\/|\/)/i.test(String(route.targetUrl))) {
                errors.push(`${at}.targetUrl must be an http(s) URL or path`);
            }
            if (route.targetPath && !String(route.targetPath).startsWith('/')) {
                errors.push(`${at}.targetPath must start with /`);
            }
            if (route.canary) {
                const canary: any = route.canary;
                if (canary.percentage != null) {
                    const percentage = Number(canary.percentage);
                    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
                        errors.push(`${at}.canary.percentage must be between 0 and 100`);
                    }
                }
                if (canary.header) {
                    if (!canary.header.name || typeof canary.header.name !== 'string') {
                        errors.push(`${at}.canary.header.name is required`);
                    }
                    if (canary.header.value != null && typeof canary.header.value !== 'string') {
                        errors.push(`${at}.canary.header.value must be a string`);
                    }
                }
                if (canary.version != null && typeof canary.version !== 'string') {
                    errors.push(`${at}.canary.version must be a string`);
                }
                if (canary.tags != null && !Array.isArray(canary.tags)) {
                    errors.push(`${at}.canary.tags must be an array`);
                }
            }
            if (route.timeout != null) {
                const timeout = Number(route.timeout);
                if (!Number.isFinite(timeout) || timeout < 0 || timeout > 600_000) {
                    errors.push(`${at}.timeout must be between 0 and 600000`);
                }
            }
            const methods = (route.methods ?? []).map(method => String(method).trim().toUpperCase()).filter(Boolean);
            if (methods.some(method => !ALLOWED_METHODS.includes(method))) {
                errors.push(`${at}.methods contains an unsupported method`);
            }
            if (path) {
                const key = `${path}|${methods.slice().sort().join(',') || 'ANY'}`;
                if (seen.has(key)) {
                    errors.push(`${at} duplicates route ${path} (${methods.join(',') || 'ANY'})`);
                }
                seen.add(key);
            }
        });
        return errors;
    }

    private validateWorkspaceQuotas(options: Partial<GatewayOptions>): string[] {
        const quotas = options.workspaceQuotas;
        if (!quotas) {
            return [];
        }
        const routes = options.routes ?? this.options?.routes ?? [];
        const counts = new Map<string, number>();
        routes.forEach(route => {
            const workspace = route.workspace ?? 'default';
            counts.set(workspace, (counts.get(workspace) ?? 0) + 1);
        });
        const errors: string[] = [];
        Object.entries(quotas).forEach(([workspace, quota]) => {
            if (quota?.maxRoutes == null) {
                return;
            }
            const max = Number(quota.maxRoutes);
            if (!Number.isFinite(max) || max < 0) {
                errors.push(`workspaceQuotas.${workspace}.maxRoutes must be a non-negative number`);
                return;
            }
            if ((counts.get(workspace) ?? 0) > max) {
                this.runtime.recordWorkspaceQuota(workspace, 'max_routes');
                errors.push(`workspace '${workspace}' exceeds maxRoutes ${max}`);
            }
        });
        return errors;
    }

    private validateRules(rules: GatewayRuleOptions[]): string[] {
        const errors: string[] = [];
        const seen = new Set<string>();
        rules.forEach((rule, index) => {
            const at = `rules[${index}]`;
            if (!rule || typeof rule !== 'object') {
                errors.push(`${at} must be an object`);
                return;
            }
            if (!rule.id) {
                errors.push(`${at}.id is required`);
            } else if (seen.has(rule.id)) {
                errors.push(`${at}.id duplicates '${rule.id}'`);
            } else {
                seen.add(rule.id);
            }
            if (!Array.isArray(rule.when) || !rule.when.length) {
                errors.push(`${at}.when must contain at least one condition`);
            }
            if (!rule.action || (rule.action.type !== 'route' && rule.action.type !== 'deny')) {
                errors.push(`${at}.action.type must be 'route' or 'deny'`);
            } else if (rule.action.type === 'route' && !rule.action.service && !rule.action.targetUrl) {
                errors.push(`${at}.action requires service or targetUrl`);
            }
            if (rule.priority != null && !Number.isFinite(Number(rule.priority))) {
                errors.push(`${at}.priority must be a number`);
            }
        });
        return errors;
    }

    private warnings(options: Partial<GatewayOptions>): string[] {
        const warnings: string[] = [];
        const routes = options.routes;
        if (routes?.some(route => route.targetUrl && /^http:\/\//i.test(route.targetUrl))) {
            warnings.push('route targetUrl uses plain http');
        }
        if (routes?.some(route => route.auth === false)) {
            warnings.push('some routes disable authentication');
        }
        return warnings;
    }

    private merge(
        current: Partial<GatewayOptions>,
        patch: Partial<GatewayOptions>,
        mergeRoutes: boolean
    ): Partial<GatewayOptions> {
        const next: Partial<GatewayOptions> = this.clone(current);
        for (const key of Object.keys(patch) as Array<keyof GatewayOptions>) {
            const value = patch[key];
            if (value === null) {
                delete next[key];
                continue;
            }
            if (value === undefined) {
                continue;
            }
            if (key === 'routes' && mergeRoutes && Array.isArray(value)) {
                next.routes = this.mergeRouteTables(next.routes ?? [], value as GatewayRouteOptions[]);
            } else {
                next[key] = this.clone(value) as any;
            }
        }
        return next;
    }

    private mergeRouteTables(current: GatewayRouteOptions[], incoming: GatewayRouteOptions[]): GatewayRouteOptions[] {
        const map = new Map<string, GatewayRouteOptions>();
        current.forEach(route => map.set(`${route.path}:${route.service ?? ''}`, route));
        incoming.forEach(route => {
            const key = `${route.path}:${route.service ?? ''}`;
            map.set(key, { ...(map.get(key) ?? {}), ...route } as GatewayRouteOptions);
        });
        return Array.from(map.values());
    }

    private diff(current: Partial<GatewayOptions>, next: Partial<GatewayOptions>): GatewayConfigDiff {
        const currentRoutes = new Map((current.routes ?? []).map(route => [routeKey(route), route]));
        const nextRoutes = new Map((next.routes ?? []).map(route => [routeKey(route), route]));
        const currentRules = new Map((current.rules ?? []).map(rule => [rule.id ?? '', rule]));
        const nextRules = new Map((next.rules ?? []).map(rule => [rule.id ?? '', rule]));

        const options: string[] = [];
        const keys = new Set([...Object.keys(current), ...Object.keys(next)]);
        for (const key of keys) {
            if (key === 'routes' || key === 'rules') {
                continue;
            }
            if (JSON.stringify((current as any)[key]) !== JSON.stringify((next as any)[key])) {
                options.push(key);
            }
        }

        return {
            routes: compareMap(currentRoutes, nextRoutes),
            rules: compareMap(currentRules, nextRules),
            options
        };
    }

    private clone<T>(value: T): T {
        if (Array.isArray(value)) {
            return value.map(item => this.clone(item)) as any;
        }
        if (value && typeof value === 'object') {
            const out: any = {};
            for (const key of Object.keys(value as any)) {
                out[key] = this.clone((value as any)[key]);
            }
            return out;
        }
        return value;
    }
}

/**
 * Paths whose compiled route differs between two tables. Route order-only
 * changes do not invalidate cached responses.
 */
function changedRoutePaths(previous: GatewayRouteOptions[], next: GatewayRouteOptions[]): string[] {
    const before = new Map(previous.map(route => [routeKey(route), route]));
    const after = new Map(next.map(route => [routeKey(route), route]));
    const keys = new Set([...before.keys(), ...after.keys()]);
    const paths = new Set<string>();
    keys.forEach(key => {
        const oldRoute = before.get(key);
        const newRoute = after.get(key);
        if (JSON.stringify(oldRoute) === JSON.stringify(newRoute)) {
            return;
        }
        const route = newRoute ?? oldRoute;
        if (route?.path) {
            paths.add(route.path);
        }
    });
    return Array.from(paths);
}

function routeKey(route: GatewayRouteOptions): string {
    return `${route.path}:${route.service ?? ''}`;
}

function compareMap<T>(current: Map<string, T>, next: Map<string, T>) {
    const added: string[] = [];
    const removed: string[] = [];
    const changed: string[] = [];
    const changedFields: Record<string, string[]> = {};
    const changedValues: Record<string, Record<string, { before: any; after: any }>> = {};
    next.forEach((value, key) => {
        if (!current.has(key)) {
            added.push(key);
        } else if (JSON.stringify(current.get(key)) !== JSON.stringify(value)) {
            changed.push(key);
            changedFields[key] = fieldDiff(current.get(key), value);
            changedValues[key] = fieldValues(current.get(key), value);
        }
    });
    current.forEach((_value, key) => {
        if (!next.has(key)) {
            removed.push(key);
        }
    });
    return { added, removed, changed, changedFields, changedValues };
}

function fieldValues(current: any, next: any): Record<string, { before: any; after: any }> {
    return collectFieldChanges(current, next).reduce((values, change) => {
        values[change.path] = { before: change.before, after: change.after };
        return values;
    }, {} as Record<string, { before: any; after: any }>);
}

function fieldDiff(current: any, next: any): string[] {
    return collectFieldChanges(current, next).map(change => change.path);
}

interface FieldChange {
    path: string;
    before: any;
    after: any;
}

function collectFieldChanges(current: any, next: any, prefix = '', depth = 0): FieldChange[] {
    if (!current || !next || typeof current !== 'object' || typeof next !== 'object') {
        return [];
    }
    const changes: FieldChange[] = [];
    for (const key of new Set([...Object.keys(current), ...Object.keys(next)])) {
        const path = prefix ? `${prefix}.${key}` : key;
        const before = current[key];
        const after = next[key];
        if (isPlainRecord(before) && isPlainRecord(after) && depth < 3) {
            changes.push(...collectFieldChanges(before, after, path, depth + 1));
            continue;
        }
        if (JSON.stringify(before) !== JSON.stringify(after)) {
            changes.push({ path, before, after });
        }
    }
    return changes.sort((a, b) => a.path.localeCompare(b.path));
}

function isPlainRecord(value: any): boolean {
    return !!value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date);
}
