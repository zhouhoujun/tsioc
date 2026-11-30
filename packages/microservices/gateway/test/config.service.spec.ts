import expect = require('expect');
import {
    GatewayConfigService,
    GatewayConfigValidationError,
    GatewayConfigVersionError
} from '../src/gateway.config.service';
import { GatewayRuntime } from '../src/gateway.runtime';
import { InMemoryGatewayConfigStore, gatewayConfigHash } from '../src/config.store';

describe('GatewayConfigService', () => {
    function expectThrowsType(fn: () => void, type: new (...args: any[]) => Error) {
        let thrown: unknown;
        try {
            fn();
        } catch (err) {
            thrown = err;
        }
        expect(thrown).toBeInstanceOf(type);
    }

    function create() {
        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] });
        return { runtime, service };
    }

    it('applies a valid patch atomically and bumps the version', () => {
        const { runtime, service } = create();
        const routes = [{ path: '/api/users', service: 'users' }];

        const result = service.apply({ routes }, { source: 'test' });

        expect(result.applied).toBe(true);
        expect(result.version).toBe(1);
        expect(result.diff.routes.added).toEqual(['/api/users:users']);
        expect(service.getVersion()).toBe(1);
        expect(runtime.getRoutes([])).toEqual(routes);
        expect(service.getHistory()[0].version).toBe(1);
    });

    it('returns a diff without applying when dryRun is set', () => {
        const { runtime, service } = create();
        const result = service.apply({
            routes: [{ path: '/api/users', service: 'users' }]
        }, { dryRun: true });

        expect(result.applied).toBe(false);
        expect(result.dryRun).toBe(true);
        expect(result.version).toBe(0);
        expect(service.getVersion()).toBe(0);
        expect(runtime.getRoutes([])).toEqual([]);
    });

    it('rejects invalid routes without touching the live runtime', () => {
        const { runtime, service } = create();
        service.apply({ routes: [{ path: '/ok', service: 's' }] });
        const before = runtime.getRoutes([]);

        expectThrowsType(() => service.apply({
            routes: [
                { path: 'bad', service: 's' },
                { path: '/ok', service: 's' }
            ]
        }), GatewayConfigValidationError);
        expect(service.getVersion()).toBe(1);
        expect(runtime.getRoutes([])).toEqual(before);
    });

    it('validates canary routing configuration', () => {
        const { service } = create();
        expect(() => service.apply({
            routes: [{
                path: '/api/canary',
                service: 'users',
                canary: { percentage: 120 }
            } as any]
        })).toThrow(/canary.percentage/);
        expect(() => service.apply({
            routes: [{
                path: '/api/canary',
                service: 'users',
                canary: { header: {} }
            } as any]
        })).toThrow(/canary.header.name/);
        expect(() => service.apply({
            routes: [{
                path: '/api/canary',
                service: 'users',
                canary: { tags: 'blue' }
            } as any]
        })).toThrow(/canary.tags/);

        expect(service.apply({
            routes: [{
                path: '/api/canary',
                service: 'users',
                canary: {
                    header: { name: 'x-canary', value: 'yes' },
                    percentage: 25,
                    version: 'v2',
                    tags: ['blue']
                }
            } as any]
        }).applied).toBe(true);
    });

    it('detects duplicate path and method combinations', () => {
        const { service } = create();
        expect(() => service.apply({
            routes: [
                { path: '/api/users', service: 'a', methods: ['GET'] },
                { path: '/api/users', service: 'b', methods: ['get'] }
            ]
        })).toThrow(/duplicates route/);
    });

    it('rejects invalid rules', () => {
        const { service } = create();
        expect(() => service.apply({
            rules: [{ id: 'r1', when: [], action: { type: 'deny' } } as any]
        })).toThrow(/when must contain/);

        expect(() => service.apply({
            rules: [{ id: 'r1', when: [{ field: 'path', operator: 'prefix', value: '/x' }], action: { type: 'route' } } as any]
        })).toThrow(/action requires/);
    });

    it('enforces optimistic concurrency with expectedVersion', () => {
        const { service } = create();
        service.apply({ routes: [{ path: '/a', service: 's' }] });

        expectThrowsType(() => service.apply(
            { routes: [{ path: '/b', service: 's' }] },
            { expectedVersion: 0 }
        ), GatewayConfigVersionError);
        expect(service.getVersion()).toBe(1);

        const result = service.apply(
            { routes: [{ path: '/b', service: 's' }] },
            { expectedVersion: 1 }
        );
        expect(result.version).toBe(2);
    });

    it('merges routes by path and service when requested', () => {
        const { runtime, service } = create();
        service.apply({ routes: [{ path: '/a', service: 's' }] });
        service.apply({
            routes: [
                { path: '/a', service: 's', enabled: false },
                { path: '/b', service: 's' }
            ]
        }, { mergeRoutes: true });

        const routes = runtime.getRoutes([]);
        expect(routes.length).toBe(2);
        expect(routes.find(route => route.path === '/a')?.enabled).toBe(false);
    });

    it('removes a key when the patch value is null', () => {
        const { runtime, service } = create();
        const staticRoutes = [{ path: '/static', service: 's' }];
        service.apply({ routes: [{ path: '/dynamic', service: 's' }] });
        expect(runtime.getRoutes(staticRoutes).length).toBe(1);

        service.apply({ routes: null } as any);
        expect(runtime.getRoutes(staticRoutes)).toEqual(staticRoutes);
    });

    it('rolls back to a history version as a new version', () => {
        const { runtime, service } = create();
        service.apply({ routes: [{ path: '/v1', service: 's' }] });
        service.apply({ routes: [{ path: '/v2', service: 's' }] });
        expect(runtime.getRoutes([])[0].path).toBe('/v2');

        const result = service.rollback(1);
        expect(result.version).toBe(3);
        expect(runtime.getRoutes([])[0].path).toBe('/v1');
        expect(service.getHistory()[0].source).toBe('rollback:1');
    });

    it('reports changed fields for modified routes', () => {
        const { service } = create();
        service.apply({ routes: [{ path: '/a', service: 's' }] });
        const result = service.apply({
            routes: [{ path: '/a', service: 's', enabled: false, timeout: 100 }]
        }, { mergeRoutes: true });

        expect(result.diff.routes.changed).toContain('/a:s');
        expect(result.diff.routes.changedFields?.['/a:s']).toEqual(['enabled', 'timeout']);
        expect(result.diff.routes.changedValues?.['/a:s']).toEqual({
            enabled: { before: undefined, after: false },
            timeout: { before: undefined, after: 100 }
        });
    });

    it('flattens nested policy changes in the diff', () => {
        const { service } = create();
        service.apply({
            routes: [{
                path: '/nested',
                service: 's',
                rateLimit: { limit: 1, windowMs: 1000 },
                cache: { enabled: true }
            }]
        });
        const result = service.apply({
            routes: [{
                path: '/nested',
                service: 's',
                rateLimit: { limit: 5, windowMs: 1000 },
                cache: { enabled: false }
            }]
        }, { mergeRoutes: true });

        expect(result.diff.routes.changedFields?.['/nested:s']).toContain('rateLimit.limit');
        expect(result.diff.routes.changedFields?.['/nested:s']).toContain('cache.enabled');
        expect(result.diff.routes.changedValues?.['/nested:s']?.['rateLimit.limit']).toEqual({
            before: 1,
            after: 5
        });
    });

    it('purges only caches for changed routes', async () => {
        const { runtime, service } = create();
        service.apply({
            routes: [
                { path: '/api', service: 'svc', targetUrl: 'http://api' },
                { path: '/other', service: 'svc', targetUrl: 'http://other' }
            ]
        });
        await runtime.setCached('/api:GET:/api', { value: 1 }, 60_000);
        await runtime.setCached('/other:GET:/other', { value: 2 }, 60_000);

        service.apply({
            routes: [
                { path: '/api', service: 'svc', targetUrl: 'http://api', timeout: 500 },
                { path: '/other', service: 'svc', targetUrl: 'http://other' }
            ]
        }, { mergeRoutes: true });

        expect(await runtime.getCached('/api:GET:/api')).toBeUndefined();
        expect(await runtime.getCached('/other:GET:/other')).toBeDefined();
    });

    it('tracks option changes in the diff', () => {
        const { service } = create();
        const result = service.apply({ routeMatching: 'legacy' });
        expect(result.diff.options).toContain('routeMatching');
    });

    it('enforces workspace maxRoutes quotas', () => {
        const { service } = create();
        expect(() => service.apply({
            workspaceQuotas: { 'team-a': { maxRoutes: 1 } },
            routes: [
                { path: '/a', service: 'svc', workspace: 'team-a' },
                { path: '/b', service: 'svc', workspace: 'team-a' }
            ]
        })).toThrow(/exceeds maxRoutes/);

        expect(service.apply({
            workspaceQuotas: { 'team-a': { maxRoutes: 1 } },
            routes: [{ path: '/a', service: 'svc', workspace: 'team-a' }]
        }).applied).toBe(true);
    });

    it('keeps an explicitly empty dynamic route table instead of the static fallback', () => {
        const { runtime, service } = create();
        service.apply({ routes: [] });
        expect(runtime.getRoutes([{ path: '/static', service: 's' }])).toEqual([]);
    });

    it('rejects options that cannot be hot-reloaded', () => {
        const { service } = create();
        expect(() => service.apply({ healthProbe: { enabled: true } } as any))
            .toThrow(/cannot be updated at runtime/);
        expect(() => service.apply({ httpPool: { connections: 10 } } as any))
            .toThrow(/cannot be updated at runtime/);
    });

    it('loads a durable snapshot and persists applyPersistent writes', async () => {
        const store = new InMemoryGatewayConfigStore();
        const routes = [{ path: '/durable', service: 'svc' }];
        await store.save({
            version: 3,
            hash: gatewayConfigHash({ routes }),
            options: { routes },
            updatedAt: new Date().toISOString(),
            actor: 'bootstrap'
        }, 0);

        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        await service.ready();
        expect(service.getVersion()).toBe(3);
        expect(runtime.getRoutes([])).toEqual(routes);

        await service.applyPersistent({ routes: [{ path: '/next', service: 'svc' }] }, { source: 'admin' });
        expect(service.getVersion()).toBe(4);
        expect((await store.load())?.version).toBe(4);
        expect((await service.getReplicaAcks())[0]).toMatchObject({
            replicaId: service.getReplicaId(),
            version: 4
        });

        const runtime2 = new GatewayRuntime();
        const service2 = new GatewayConfigService(runtime2, { routes: [] }, undefined, store);
        await service2.ready();
        expect(service2.getVersion()).toBe(4);
        expect(runtime2.getRoutes([])[0].path).toBe('/next');
    });

    it('adopts the winning snapshot when the store rejects a stale version', async () => {
        const store = new InMemoryGatewayConfigStore();
        const routes = [{ path: '/current', service: 'svc' }];
        await store.save({
            version: 1,
            hash: gatewayConfigHash({ routes }),
            options: { routes },
            updatedAt: new Date().toISOString()
        }, 0);
        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        await service.ready();

        // Another replica wins the race.
        await store.save({
            version: 2,
            hash: gatewayConfigHash({ routes: [{ path: '/other', service: 'svc' }] }),
            options: { routes: [{ path: '/other', service: 'svc' }] },
            updatedAt: new Date().toISOString()
        }, 1);

        await expect(service.applyPersistent({ routes: [{ path: '/mine', service: 'svc' }] }))
            .rejects.toBeInstanceOf(GatewayConfigVersionError);
        expect(service.getVersion()).toBe(2);
        expect(runtime.getRoutes([])[0].path).toBe('/other');
    });

    it('watches newer store snapshots and ignores its own version', async () => {
        const store = new InMemoryGatewayConfigStore();
        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        await service.ready();
        const off = service.watchStore();

        await service.applyPersistent({ routes: [{ path: '/self', service: 'svc' }] });
        await store.save({
            version: 2,
            hash: gatewayConfigHash({ routes: [{ path: '/remote', service: 'svc' }] }),
            options: { routes: [{ path: '/remote', service: 'svc' }] },
            updatedAt: new Date().toISOString()
        }, 1);

        expect(service.getVersion()).toBe(2);
        expect(runtime.getRoutes([])[0].path).toBe('/remote');
        off();
    });

    it('records a NACK when a watched snapshot is invalid', async () => {
        const store = new InMemoryGatewayConfigStore();
        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        await service.ready();
        const off = service.watchStore();
        await store.save({
            version: 1,
            hash: 'bad',
            options: { routes: [{ path: 'bad', service: 'svc' } as any] },
            updatedAt: new Date().toISOString()
        }, 0);
        const acks = await service.getReplicaAcks();
        expect(acks[0]).toMatchObject({ replicaId: service.getReplicaId(), version: 1, status: 'error' });
        expect(acks[0].error).toContain('path must start');
        expect((await service.getStoredEvents())[0]).toMatchObject({ type: 'nack', version: 1 });
        off();
    });

    it('keeps durable history after a restart', async () => {
        const store = new InMemoryGatewayConfigStore();
        const runtime = new GatewayRuntime();
        const service = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        await service.ready();
        await service.applyPersistent({ routes: [{ path: '/v1', service: 'svc' }] });
        await service.applyPersistent({ routes: [{ path: '/v2', service: 'svc' }] });

        const service2 = new GatewayConfigService(new GatewayRuntime(), { routes: [] }, undefined, store);
        await service2.ready();
        expect((await service2.getStoredHistory()).map(entry => entry.version)).toEqual([2, 1]);
    });

    it('requires an explicit trusted source for global security options', () => {
        const { service } = create();
        expect(() => service.apply({ auth: { bearerToken: 'secret' } }))
            .toThrow(/explicit trusted config source/);
        expect(() => service.apply({ apiKey: { keys: ['k'] } }))
            .toThrow(/explicit trusted config source/);
        expect(service.apply({ auth: { bearerToken: 'secret' } }, { allowSensitive: true }).applied).toBe(true);
    });
});
