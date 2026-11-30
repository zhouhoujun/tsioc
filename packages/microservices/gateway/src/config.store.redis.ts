import {
    GatewayConfigEvent,
    GatewayConfigReplicaAck,
    GatewayConfigStoreSnapshot,
    GatewayConfigStore,
    GatewayConfigStoreConflictError,
    normalizeGatewayConfigSnapshot
} from './config.store';

export interface RedisGatewayConfigStoreOptions {
    /** existing ioredis client. */
    client?: any;
    /** redis url, used when `client` is omitted. */
    url?: string;
    /** key/channel prefix. Default `tsdi:gateway:`. */
    prefix?: string;
    /** close an internally-created client on `close()`. */
    ownsClient?: boolean;
    /** number of history entries kept in a Redis list. Default 20. */
    history?: number;
}

const DEFAULT_PREFIX = 'tsdi:gateway:';

const SAVE_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local expected = tonumber(ARGV[1])
if expected and expected >= 0 then
  local actual = 0
  if current then
    local decoded = cjson.decode(current)
    actual = tonumber(decoded.version) or 0
  end
  if actual ~= expected then
    return {0, actual}
  end
end
redis.call('SET', KEYS[1], ARGV[2])
redis.call('LPUSH', KEYS[2], ARGV[2])
redis.call('LTRIM', KEYS[2], 0, tonumber(ARGV[3]) - 1)
redis.call('PUBLISH', KEYS[3], ARGV[2])
return {1, 0}
`;

/**
 * Redis-backed versioned config store for multi-replica gateways.
 *
 * `save` is atomic (Lua compare-and-set) and publishes the new snapshot on a
 * channel; `watch` subscribers reload it. This is a lightweight control-plane
 * sync, not a full xDS implementation.
 */
export class RedisGatewayConfigStore extends GatewayConfigStore {
    private readonly prefix: string;
    private readonly historyLimit: number;
    private clientPromise?: Promise<any>;
    private subscriber?: any;
    private ownsSubscriber = false;
    private readonly listeners = new Set<(snapshot: GatewayConfigStoreSnapshot) => void>();
    private subscribedChannel?: string;

    constructor(private readonly options: RedisGatewayConfigStoreOptions = {}) {
        super();
        this.prefix = options.prefix ?? DEFAULT_PREFIX;
        this.historyLimit = Math.max(0, options.history ?? 20);
    }

    async load(): Promise<GatewayConfigStoreSnapshot | undefined> {
        const raw = await (await this.client()).get(this.key('config'));
        return raw ? normalizeGatewayConfigSnapshot(JSON.parse(raw)) : undefined;
    }

    async save(snapshot: GatewayConfigStoreSnapshot, expectedVersion?: number): Promise<void> {
        const next = normalizeGatewayConfigSnapshot(snapshot);
        const result = await (await this.client()).eval(
            SAVE_SCRIPT,
            3,
            this.key('config'),
            this.key('config:history'),
            this.channel(),
            expectedVersion == null ? -1 : expectedVersion,
            JSON.stringify(next),
            Math.max(1, this.historyLimit)
        ) as [number | string, number | string];
        if (Number(result?.[0]) !== 1) {
            throw new GatewayConfigStoreConflictError(
                expectedVersion ?? -1,
                Number(result?.[1] ?? 0)
            );
        }
    }

    async history(limit = this.historyLimit): Promise<GatewayConfigStoreSnapshot[]> {
        if (!this.historyLimit || limit <= 0) {
            return [];
        }
        const raw = await (await this.client()).lrange(this.key('config:history'), 0, Math.max(0, limit) - 1) as string[];
        return raw.map(item => normalizeGatewayConfigSnapshot(JSON.parse(item)));
    }

    watch(listener: (snapshot: GatewayConfigStoreSnapshot) => void): () => void {
        this.listeners.add(listener);
        void this.ensureSubscriber();
        return () => {
            this.listeners.delete(listener);
            if (!this.listeners.size) {
                this.stopSubscriber();
            }
        };
    }

    async ack(ack: GatewayConfigReplicaAck): Promise<void> {
        const client = await this.client();
        await client.set(this.key(`config:ack:${ack.replicaId}`), JSON.stringify(ack));
    }

    async acks(): Promise<GatewayConfigReplicaAck[]> {
        const client = await this.client();
        const keys = await this.scanKeys(`${this.key('config:ack:')}*`);
        if (!keys.length) {
            return [];
        }
        const values = await client.mget(...keys) as Array<string | null>;
        return values
            .filter((value): value is string => !!value)
            .map(value => JSON.parse(value) as GatewayConfigReplicaAck)
            .sort((a, b) => a.replicaId.localeCompare(b.replicaId));
    }

    async appendEvent(event: GatewayConfigEvent): Promise<void> {
        const client = await this.client();
        await client.lpush(this.key('config:events'), JSON.stringify(event));
        await client.ltrim(this.key('config:events'), 0, 199);
    }

    async events(limit = 100): Promise<GatewayConfigEvent[]> {
        const client = await this.client();
        const raw = await client.lrange(this.key('config:events'), 0, Math.max(0, limit) - 1) as string[];
        return raw.map(item => JSON.parse(item) as GatewayConfigEvent);
    }

    async close(): Promise<void> {
        this.stopSubscriber();
        if (this.options.ownsClient && this.options.url) {
            const client = await this.clientPromise?.catch(() => undefined);
            await client?.quit?.()?.catch?.(() => undefined);
            this.clientPromise = undefined;
        }
    }

    private async ensureSubscriber(): Promise<void> {
        if (this.subscriber) {
            return;
        }
        const main = await this.client();
        const duplicated = typeof main.duplicate === 'function';
        const subscriber = duplicated ? main.duplicate() : main;
        this.subscriber = subscriber;
        this.ownsSubscriber = duplicated;
        this.subscribedChannel = this.channel();
        subscriber.on('message', (channel: string, message: string) => {
            if (channel !== this.subscribedChannel) {
                return;
            }
            try {
                const snapshot = normalizeGatewayConfigSnapshot(JSON.parse(message));
                this.listeners.forEach(listener => listener(snapshot));
            } catch {
                // Ignore malformed broadcasts; the next load() still reads the
                // authoritative snapshot.
            }
        });
        await subscriber.subscribe(this.subscribedChannel);
    }

    private stopSubscriber(): void {
        const subscriber = this.subscriber;
        this.subscriber = undefined;
        if (subscriber && this.subscribedChannel) {
            void subscriber.unsubscribe?.(this.subscribedChannel)?.catch?.(() => undefined);
        }
        this.subscribedChannel = undefined;
        if (subscriber && this.ownsSubscriber) {
            void subscriber.quit?.()?.catch?.(() => undefined);
        }
        this.ownsSubscriber = false;
    }

    private client(): Promise<any> {
        if (this.options.client) {
            return Promise.resolve(this.options.client);
        }
        if (!this.clientPromise) {
            this.clientPromise = import('ioredis').then(mod => {
                const Redis = (mod as any).default ?? mod;
                const client = new Redis(this.options.url ?? 'redis://127.0.0.1:6379');
                // Store operations surface errors via rejected promises; the
                // event listener prevents an unhandled ioredis 'error' crash.
                client.on?.('error', () => undefined);
                return client;
            });
        }
        return this.clientPromise;
    }

    private key(kind: string): string {
        return `${this.prefix}${kind}`;
    }

    private async scanKeys(pattern: string): Promise<string[]> {
        const client = await this.client();
        const keys: string[] = [];
        let cursor = '0';
        do {
            const [next, batch] = await client.scan(cursor, 'MATCH', pattern, 'COUNT', 200);
            cursor = next;
            keys.push(...batch);
        } while (cursor !== '0');
        return keys;
    }

    private channel(): string {
        return this.key('config:changed');
    }
}

/** Convenience factory mirroring `createRedisGatewayStateStore`. */
export function createRedisGatewayConfigStore(
    url: string,
    options: Omit<RedisGatewayConfigStoreOptions, 'url' | 'client'> = {}
): RedisGatewayConfigStore {
    return new RedisGatewayConfigStore({ ...options, url, ownsClient: true });
}
