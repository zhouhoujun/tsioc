import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import Redis from 'ioredis';
import {
    FileGatewayConfigStore,
    GatewayConfigStoreConflictError,
    InMemoryGatewayConfigStore,
    RedisGatewayConfigStore,
    gatewayConfigHash
} from '../src';

const describeRedis = process.env.TSIO_TEST_REDIS === '1'
    ? describe
    : ((_name: string, _fn: () => void) => undefined) as unknown as typeof describe;

function snapshot(version: number, routes: any[]) {
    const options = { routes };
    return {
        version,
        hash: gatewayConfigHash(options),
        options,
        updatedAt: new Date(version * 1000).toISOString(),
        actor: 'test'
    };
}

describe('gateway config store', () => {
    let dir: string;
    let file: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-gw-config-'));
        file = path.join(dir, 'gateway.json');
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    it('round-trips snapshots atomically and keeps version history', async () => {
        const store = new FileGatewayConfigStore(file, { history: 2 });
        expect(await store.load()).toBeUndefined();

        await store.save(snapshot(1, [{ path: '/a', service: 'svc' }]), 0);
        expect((await store.load())?.version).toBe(1);
        expect((await store.history()).map(item => item.version)).toEqual([1]);

        await store.save(snapshot(2, [{ path: '/b', service: 'svc' }]), 1);
        await store.save(snapshot(3, [{ path: '/c', service: 'svc' }]), 2);

        expect((await store.load())?.options.routes?.[0].path).toBe('/c');
        expect((await store.history()).map(item => item.version)).toEqual([3, 2]);
        const left = (await fs.promises.readdir(dir)).filter(name => name.endsWith('.tmp'));
        expect(left).toEqual([]);
    });

    it('persists config events in the file store', async () => {
        const store = new FileGatewayConfigStore(file);
        await store.appendEvent({ timestamp: 't1', type: 'apply', version: 1, source: 'admin' });
        await store.appendEvent({ timestamp: 't2', type: 'nack', version: 1, error: 'bad' });

        const reopened = new FileGatewayConfigStore(file);
        const events = await reopened.events();
        expect(events.map(event => event.type)).toEqual(['nack', 'apply']);
        expect(events[0].error).toBe('bad');
    });

    it('rejects stale expectedVersion writes', async () => {
        const store = new FileGatewayConfigStore(file);
        await store.save(snapshot(1, [{ path: '/a', service: 'svc' }]), 0);
        await expect(store.save(snapshot(2, [{ path: '/b', service: 'svc' }]), 0))
            .rejects.toBeInstanceOf(GatewayConfigStoreConflictError);
        expect((await store.load())?.version).toBe(1);
    });

    it('in-memory store supports watch and history', async () => {
        const store = new InMemoryGatewayConfigStore(2);
        const seen: number[] = [];
        const off = store.watch(item => seen.push(item.version));
        await store.save(snapshot(1, [{ path: '/a', service: 'svc' }]), 0);
        await store.save(snapshot(2, [{ path: '/b', service: 'svc' }]), 1);
        off();
        await store.save(snapshot(3, [{ path: '/c', service: 'svc' }]), 2);
        expect(seen).toEqual([1, 2]);
        expect((await store.history()).map(item => item.version)).toEqual([3, 2]);
    });
});

describeRedis('RedisGatewayConfigStore (real Redis)', () => {
    const prefix = `tsdi:gateway:test:${process.pid}:${Date.now().toString(36)}:`;
    const url = process.env.REDIS_URL ?? 'redis://127.0.0.1:6379';
    let client: Redis;
    let store: RedisGatewayConfigStore;

    before(async () => {
        client = new Redis(url, {
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            retryStrategy: () => null
        });
        await client.connect();
        store = new RedisGatewayConfigStore({ client, prefix, history: 3 });
    });

    after(async () => {
        const keys = await client.keys(`${prefix}*`);
        if (keys.length) {
            await client.del(...keys);
        }
        await store.close().catch(() => undefined);
        await client.quit().catch(() => undefined);
    });

    it('persists, watches and enforces version conflicts', async () => {
        await store.save(snapshot(1, [{ path: '/redis', service: 'svc' }]), 0);
        expect((await store.load())?.options.routes?.[0].path).toBe('/redis');
        expect((await store.history()).map(item => item.version)).toEqual([1]);

        const seen: number[] = [];
        const off = store.watch(item => seen.push(item.version));
        await new Promise(resolve => setTimeout(resolve, 100));
        await store.save(snapshot(2, [{ path: '/redis2', service: 'svc' }]), 1);
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(seen).toContain(2);
        off();

        await expect(store.save(snapshot(3, [{ path: '/redis3', service: 'svc' }]), 0))
            .rejects.toBeInstanceOf(GatewayConfigStoreConflictError);
        expect((await store.load())?.version).toBe(2);
    });
});
