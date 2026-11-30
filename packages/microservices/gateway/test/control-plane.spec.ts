import expect = require('expect');
import { GatewayConfigService } from '../src/gateway.config.service';
import { GatewayRuntime } from '../src/gateway.runtime';
import { InMemoryGatewayConfigStore } from '../src/config.store';
import { GatewayControlPlaneController } from '../src/control-plane';

describe('GatewayControlPlaneController', () => {
    async function create(token?: string) {
        const store = new InMemoryGatewayConfigStore();
        const runtime = new GatewayRuntime();
        const config = new GatewayConfigService(runtime, { routes: [] }, undefined, store);
        const controller = new GatewayControlPlaneController(
            config,
            { routes: [], ...(token ? { controlPlane: { token } } : {}) }
        );
        return { controller, config };
    }

    it('serves the versioned snapshot and replica status', async () => {
        const { controller, config } = await create();
        await config.applyPersistent({ routes: [{ path: '/api', service: 'svc' }] }, { source: 'test' });

        const snapshot = await controller.snapshot();
        expect(snapshot.version).toBe(1);
        expect((snapshot.options.routes as any)[0].path).toBe('/api');

        const status = await controller.status();
        expect(status.version).toBe(1);
        expect(status.replicas?.[0]).toMatchObject({ replicaId: config.getReplicaId(), version: 1 });
    });

    it('supports long-poll watch, external ACK and events', async () => {
        const { controller, config } = await create();
        await config.applyPersistent({ routes: [{ path: '/api', service: 'svc' }] });

        expect((await controller.watch('0')).version).toBe(1);
        expect((await controller.watch('1', '10')).version).toBe(1);

        await controller.ack({
            replicaId: 'edge-2',
            version: 1,
            hash: 'h',
            ackAt: new Date().toISOString(),
            status: 'error',
            error: 'rejected for test'
        });
        const status = await controller.status();
        expect(status.replicas?.find(item => item.replicaId === 'edge-2')).toMatchObject({
            status: 'error',
            error: 'rejected for test'
        });
        const events = await controller.events();
        expect(events.some(event => event.type === 'nack' && event.replicaId === 'edge-2')).toBe(true);
    });

    it('enforces an optional bearer token', async () => {
        const { controller } = await create('cp-secret');
        await expect(controller.snapshot()).rejects.toThrow(/token/i);
        await expect(controller.snapshot('Bearer wrong')).rejects.toThrow(/token/i);
        const snapshot = await controller.snapshot('Bearer cp-secret');
        expect(snapshot).toBeTruthy();
    });
});
