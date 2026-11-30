import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import { FileGatewayConfigStore, GatewayConfigService, GatewayRuntime } from '@tsdi/gateway';
import { InMemoryWorkflowDefinitionStore } from '@tsdi/activities';
import { GatewayAdminController } from '../src';

describe('GatewayAdminController durable config', () => {
    let dir: string;
    let file: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-gw-admin-'));
        file = path.join(dir, 'gateway.json');
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    function create(store: FileGatewayConfigStore) {
        const runtime = new GatewayRuntime();
        const configService = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        const controller = new GatewayAdminController(
            runtime,
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            configService
        );
        return { runtime, configService, controller };
    }

    it('persists admin route changes and reloads them after restart', async () => {
        const store = new FileGatewayConfigStore(file);
        const first = create(store);
        await first.controller.updateRoutes({
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { keys: ['real-key'] },
                signature: { secret: 'real-secret' }
            }]
        });

        const stored = await store.load();
        expect(stored?.version).toBe(1);
        expect((stored?.options.routes?.[0] as any).apiKey.keys).toEqual(['real-key']);

        // Admin responses stay redacted even though the durable file has the
        // real values.
        const state = first.controller.getState();
        expect((state.routes[0] as any).apiKey.keys).toEqual(['***']);

        const second = create(new FileGatewayConfigStore(file));
        const status = await second.controller.getConfigStatus();
        expect(status).toMatchObject({ hasStore: true, version: 1 });
        expect(status.lastGood?.version).toBe(1);
        expect(status.replicas?.[0]).toMatchObject({ version: 1, replicaId: second.configService.getReplicaId() });
        expect(second.runtime.getRoutes([])[0].path).toBe('/api');
        expect(second.controller.getState().routes.length).toBe(1);

        const history = await second.controller.getDurableConfigHistory();
        expect(history.map(entry => entry.version)).toEqual([1]);
    });

    it('persists edits of redacted responses without losing secrets', async () => {
        const store = new FileGatewayConfigStore(file);
        const { controller, runtime } = create(store);
        await controller.updateRoutes({
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { keys: ['keep-me'] },
                headers: { authorization: 'Bearer keep-me' }
            }]
        });

        const state = controller.getState();
        state.routes[0].timeout = 500;
        await controller.updateRoutes({ routes: state.routes });

        const applied = runtime.getRoutes([])[0] as any;
        expect(applied.timeout).toBe(500);
        expect(applied.apiKey.keys).toEqual(['keep-me']);
        expect(applied.headers.authorization).toBe('Bearer keep-me');
        expect((await store.load())?.version).toBe(2);
    });

    it('reloads an externally persisted snapshot', async () => {
        const store = new FileGatewayConfigStore(file);
        await store.save({
            version: 1,
            hash: 'seed',
            options: { routes: [{ path: '/seed', service: 'svc' }] },
            updatedAt: new Date().toISOString(),
            source: 'external'
        }, 0);

        const { controller, configService, runtime } = create(new FileGatewayConfigStore(file));
        const status = await controller.getConfigStatus();
        expect(status.version).toBe(1);
        // Constructor kicked off ready(); getConfigStatus awaits it.
        expect(runtime.getRoutes([])[0].path).toBe('/seed');

        await store.save({
            version: 2,
            hash: 'next',
            options: { routes: [{ path: '/next', service: 'svc' }] },
            updatedAt: new Date().toISOString(),
            source: 'external'
        }, 1);
        const reloaded = await controller.reloadConfig();
        expect(reloaded).toMatchObject({ loaded: true, version: 2 });
        expect(configService.getVersion()).toBe(2);
        expect(runtime.getRoutes([])[0].path).toBe('/next');
    });
});
