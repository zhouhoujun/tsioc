import { Abstract } from '@tsdi/ioc';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { GatewayOptions } from './gateway.options';

/**
 * Versioned gateway configuration snapshot.
 *
 * `options` contains only JSON-serializable dynamic options; programmatic
 * functions (`payload`, `cache.key`, ...) are intentionally not persisted.
 */
export interface GatewayConfigStoreSnapshot {
    version: number;
    hash: string;
    options: Partial<GatewayOptions>;
    updatedAt: string;
    actor?: string;
    source?: string;
}

/** Per-replica acknowledgement of an applied snapshot. */
export type GatewayConfigEventType = 'apply' | 'ack' | 'nack' | 'load' | 'reload';

export interface GatewayConfigEvent {
    timestamp: string;
    type: GatewayConfigEventType;
    version: number;
    replicaId?: string;
    source?: string;
    actor?: string;
    error?: string;
}

export interface GatewayConfigReplicaAck {
    replicaId: string;
    version: number;
    hash: string;
    ackAt: string;
    source?: string;
    /** ok = applied; error = rejected (NACK) with a reason. */
    status?: 'ok' | 'error';
    error?: string;
}

/** Thrown when an optimistic version guard does not match the stored version. */
export class GatewayConfigStoreConflictError extends Error {
    readonly statusCode = 409;
    readonly statusMessage = 'Conflict';
    readonly expose = true;

    constructor(readonly expected: number, readonly actual: number) {
        super(`gateway config version conflict: expected ${expected}, actual ${actual}`);
        this.name = 'GatewayConfigStoreConflictError';
    }
}

/**
 * Durable config backend used by `GatewayConfigService` and the admin console.
 *
 * Implementations own their atomicity/consistency strategy. `expectedVersion`
 * is the version the caller read before applying its patch (0 for an empty
 * store); implementations must reject mismatches instead of overwriting.
 */
@Abstract()
export abstract class GatewayConfigStore {
    abstract load(): Promise<GatewayConfigStoreSnapshot | undefined>;
    abstract save(snapshot: GatewayConfigStoreSnapshot, expectedVersion?: number): Promise<void>;
    /** Optional cross-replica invalidation (Redis pub/sub, file watch, ...). */
    watch?(listener: (snapshot: GatewayConfigStoreSnapshot) => void): () => void;
    /** Optional durable version history, newest first. */
    history?(limit?: number): Promise<GatewayConfigStoreSnapshot[]>;
    /** Record that this replica applied a snapshot (multi-replica status). */
    ack?(ack: GatewayConfigReplicaAck): Promise<void>;
    /** List currently known replica acknowledgements. */
    acks?(): Promise<GatewayConfigReplicaAck[]>;
    /** Optional durable config event log (apply/ACK/NACK). */
    appendEvent?(event: GatewayConfigEvent): Promise<void>;
    events?(limit?: number): Promise<GatewayConfigEvent[]>;
    close?(): Promise<void>;
}

function isPlainObject(value: any): value is Record<string, any> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return false;
    }
    const prototype = Object.getPrototypeOf(value);
    return prototype === Object.prototype || prototype === null;
}

/** JSON-safe clone used before a snapshot is persisted. */
export function cloneGatewayConfig<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function stableValue(value: any): any {
    if (Array.isArray(value)) {
        return value.map(stableValue);
    }
    if (isPlainObject(value)) {
        const next: Record<string, any> = {};
        Object.keys(value).sort().forEach(key => {
            const current = value[key];
            if (typeof current === 'function' || current === undefined) {
                return;
            }
            next[key] = stableValue(current);
        });
        return next;
    }
    if (typeof value === 'function') {
        return undefined;
    }
    return value;
}

/** Stable SHA-256 fingerprint of the JSON-serializable config. */
export function gatewayConfigHash(options: Partial<GatewayOptions>): string {
    return crypto
        .createHash('sha256')
        .update(JSON.stringify(stableValue(options)) ?? '')
        .digest('hex');
}

export function normalizeGatewayConfigSnapshot(value: any): GatewayConfigStoreSnapshot {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error('invalid gateway config snapshot: expected an object');
    }
    const version = Number(value.version);
    if (!Number.isInteger(version) || version < 0) {
        throw new Error(`invalid gateway config snapshot version: ${value.version}`);
    }
    if (!isPlainObject(value.options)) {
        throw new Error('invalid gateway config snapshot: options must be an object');
    }
    return {
        version,
        hash: typeof value.hash === 'string' && value.hash ? value.hash : gatewayConfigHash(value.options),
        options: value.options,
        updatedAt: typeof value.updatedAt === 'string' ? value.updatedAt : new Date(0).toISOString(),
        actor: typeof value.actor === 'string' ? value.actor : undefined,
        source: typeof value.source === 'string' ? value.source : undefined
    };
}

/** Process-local store for tests and explicit single-process wiring. */
export class InMemoryGatewayConfigStore extends GatewayConfigStore {
    private snapshot?: GatewayConfigStoreSnapshot;
    private readonly listeners = new Set<(snapshot: GatewayConfigStoreSnapshot) => void>();
    private readonly historyEntries: GatewayConfigStoreSnapshot[] = [];
    private readonly replicaAcks = new Map<string, GatewayConfigReplicaAck>();
    private readonly configEvents: GatewayConfigEvent[] = [];

    constructor(private readonly maxHistory = 20) {
        super();
    }

    async load(): Promise<GatewayConfigStoreSnapshot | undefined> {
        return this.snapshot ? cloneGatewayConfig(this.snapshot) : undefined;
    }

    async save(snapshot: GatewayConfigStoreSnapshot, expectedVersion?: number): Promise<void> {
        const actual = this.snapshot?.version ?? 0;
        if (expectedVersion != null && expectedVersion !== actual) {
            throw new GatewayConfigStoreConflictError(expectedVersion, actual);
        }
        this.snapshot = cloneGatewayConfig(snapshot);
        this.historyEntries.unshift(cloneGatewayConfig(snapshot));
        while (this.historyEntries.length > this.maxHistory) {
            this.historyEntries.pop();
        }
        this.listeners.forEach(listener => {
            try {
                listener(cloneGatewayConfig(snapshot));
            } catch {
                // A watcher must not roll back an already-persisted snapshot.
            }
        });
    }

    watch(listener: (snapshot: GatewayConfigStoreSnapshot) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    async history(limit = 20): Promise<GatewayConfigStoreSnapshot[]> {
        return this.historyEntries.slice(0, limit).map(item => cloneGatewayConfig(item));
    }

    async ack(ack: GatewayConfigReplicaAck): Promise<void> {
        this.replicaAcks.set(ack.replicaId, { ...ack });
    }

    async acks(): Promise<GatewayConfigReplicaAck[]> {
        return Array.from(this.replicaAcks.values()).map(item => ({ ...item }));
    }

    async appendEvent(event: GatewayConfigEvent): Promise<void> {
        this.configEvents.push({ ...event });
        if (this.configEvents.length > 200) {
            this.configEvents.splice(0, this.configEvents.length - 200);
        }
    }

    async events(limit = 100): Promise<GatewayConfigEvent[]> {
        return this.configEvents.slice(-Math.max(0, limit)).map(item => ({ ...item })).reverse();
    }
}

export interface FileGatewayConfigStoreOptions {
    /** number of versioned backups to keep. Default 20, 0 disables history. */
    history?: number;
}

/**
 * Atomic single-node file store.
 *
 * Writes go to a temporary file, are fsynced and renamed over the snapshot.
 * Runs one writer per file: use `RedisGatewayConfigStore` for multiple gateway
 * replicas sharing a control plane.
 */
export class FileGatewayConfigStore extends GatewayConfigStore {
    private readonly historyLimit: number;
    private readonly historyDir: string;
    private watcher?: fs.FSWatcher;
    private readonly listeners = new Set<(snapshot: GatewayConfigStoreSnapshot) => void>();
    private readonly replicaAcks = new Map<string, GatewayConfigReplicaAck>();
    private readonly configEvents: GatewayConfigEvent[] = [];
    private watchTimer?: ReturnType<typeof setTimeout>;

    constructor(private readonly file: string, options: FileGatewayConfigStoreOptions = {}) {
        super();
        this.historyLimit = Math.max(0, options.history ?? 20);
        this.historyDir = `${file}.history`;
    }

    async load(): Promise<GatewayConfigStoreSnapshot | undefined> {
        try {
            const text = await fs.promises.readFile(this.file, 'utf-8');
            return normalizeGatewayConfigSnapshot(JSON.parse(text));
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return undefined;
            }
            throw error;
        }
    }

    async save(snapshot: GatewayConfigStoreSnapshot, expectedVersion?: number): Promise<void> {
        const current = await this.load().catch(() => undefined);
        const actual = current?.version ?? 0;
        if (expectedVersion != null && expectedVersion !== actual) {
            throw new GatewayConfigStoreConflictError(expectedVersion, actual);
        }
        const next = normalizeGatewayConfigSnapshot(snapshot);
        await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
        const temp = `${this.file}.${process.pid}.${Date.now().toString(36)}.tmp`;
        const handle = await fs.promises.open(temp, 'w');
        try {
            await handle.writeFile(JSON.stringify(next, null, 2), 'utf-8');
            await handle.sync();
        } finally {
            await handle.close();
        }
        await fs.promises.rename(temp, this.file);
        if (this.historyLimit > 0) {
            await this.writeHistory(next);
        }
    }

    async history(limit = this.historyLimit): Promise<GatewayConfigStoreSnapshot[]> {
        if (!this.historyLimit) {
            return [];
        }
        let entries: string[];
        try {
            entries = await fs.promises.readdir(this.historyDir);
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return [];
            }
            throw error;
        }
        const versions = entries
            .map(name => /^(\d+)\.json$/.exec(name))
            .filter((match): match is RegExpExecArray => !!match)
            .map(match => Number(match[1]))
            .sort((a, b) => b - a)
            .slice(0, Math.max(0, limit));
        const result: GatewayConfigStoreSnapshot[] = [];
        for (const version of versions) {
            const text = await fs.promises.readFile(path.join(this.historyDir, `${version}.json`), 'utf-8');
            result.push(normalizeGatewayConfigSnapshot(JSON.parse(text)));
        }
        return result;
    }

    /**
     * Best-effort file watch for out-of-process edits. Gateways that share a
     * control plane should use the Redis store instead.
     */
    watch(listener: (snapshot: GatewayConfigStoreSnapshot) => void): () => void {
        this.listeners.add(listener);
        if (!this.watcher) {
            try {
                const target = path.basename(this.file);
                this.watcher = fs.watch(path.dirname(this.file), (_event, filename) => {
                    if (!filename || String(filename) === target) {
                        this.scheduleReload();
                    }
                });
                this.watcher.on('error', () => undefined);
            } catch {
                this.watcher = undefined;
            }
        }
        return () => {
            this.listeners.delete(listener);
            if (!this.listeners.size) {
                this.watcher?.close();
                this.watcher = undefined;
                if (this.watchTimer) {
                    clearTimeout(this.watchTimer);
                    this.watchTimer = undefined;
                }
            }
        };
    }

    private async writeHistory(snapshot: GatewayConfigStoreSnapshot): Promise<void> {
        await fs.promises.mkdir(this.historyDir, { recursive: true });
        const target = path.join(this.historyDir, `${snapshot.version}.json`);
        await fs.promises.writeFile(target, JSON.stringify(snapshot, null, 2), 'utf-8');
        const names = await fs.promises.readdir(this.historyDir);
        const versions = names
            .map(name => /^(\d+)\.json$/.exec(name))
            .filter((match): match is RegExpExecArray => !!match)
            .map(match => Number(match[1]))
            .sort((a, b) => b - a);
        for (const version of versions.slice(this.historyLimit)) {
            await fs.promises.unlink(path.join(this.historyDir, `${version}.json`)).catch(() => undefined);
        }
    }

    async ack(ack: GatewayConfigReplicaAck): Promise<void> {
        this.replicaAcks.set(ack.replicaId, { ...ack });
    }

    async acks(): Promise<GatewayConfigReplicaAck[]> {
        return Array.from(this.replicaAcks.values()).map(item => ({ ...item }));
    }

    async appendEvent(event: GatewayConfigEvent): Promise<void> {
        this.configEvents.push({ ...event });
        if (this.configEvents.length > 200) {
            this.configEvents.splice(0, this.configEvents.length - 200);
        }
        const file = `${this.file}.events.jsonl`;
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.appendFile(file, `${JSON.stringify(event)}\n`, 'utf-8');
    }

    async events(limit = 100): Promise<GatewayConfigEvent[]> {
        const file = `${this.file}.events.jsonl`;
        try {
            const text = await fs.promises.readFile(file, 'utf-8');
            return text.split('\n')
                .filter(line => line.trim())
                .map(line => {
                    try {
                        return JSON.parse(line) as GatewayConfigEvent;
                    } catch {
                        return undefined;
                    }
                })
                .filter((event): event is GatewayConfigEvent => !!event)
                .slice(-Math.max(0, limit))
                .reverse();
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return this.configEvents.slice(-Math.max(0, limit)).reverse();
            }
            throw error;
        }
    }

    private scheduleReload(): void {
        if (this.watchTimer) {
            clearTimeout(this.watchTimer);
        }
        this.watchTimer = setTimeout(() => {
            this.watchTimer = undefined;
            void this.load().then(snapshot => {
                if (!snapshot) {
                    return;
                }
                this.listeners.forEach(listener => {
                    try {
                        listener(snapshot);
                    } catch {
                        // ignore watcher failures; the snapshot is already durable
                    }
                });
            }).catch(() => undefined);
        }, 50);
    }
}
