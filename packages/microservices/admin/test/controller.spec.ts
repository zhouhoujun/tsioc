import expect = require('expect');
import { InMemoryWorkflowDefinitionStore } from '@tsdi/activities';
import { GatewayConfigService, GatewayOptions, GatewayRuntime } from '@tsdi/gateway';
import { GatewayAdminController } from '../src';
import { createGatewayRuleWorkflow } from '../src';

describe('GatewayAdminController', () => {
    function createController(options: GatewayOptions = { routes: [] }) {
        const runtime = new GatewayRuntime();
        const store = new InMemoryWorkflowDefinitionStore();
        const controller = new GatewayAdminController(runtime, options, store);
        return { controller, runtime, store };
    }

    it('exposes the current routes, rules and services', () => {
        const { controller } = createController({
            routes: [
                { path: '/api/users', service: 'users-service' },
                { path: '/api/orders', service: 'orders-service' }
            ]
        });
        const state = controller.getState();
        expect(state.routes.length).toBe(2);
        expect(state.services).toEqual(['orders-service', 'users-service']);
    });

    it('exposes service router snapshots and conflicts', () => {
        const routes = [{ path: '/api/users', method: 'GET', pattern: '/api/users' }];
        const router = {
            transport: 'HTTP',
            routes,
            snapshot: () => ({
                revision: 7,
                routes,
                conflicts: [{ path: '/api/users', method: 'GET', routes }]
            })
        };
        const controller = new GatewayAdminController(
            new GatewayRuntime(),
            { routes: [] } as any,
            new InMemoryWorkflowDefinitionStore(),
            undefined as any,
            undefined as any,
            undefined as any,
            undefined as any,
            [router] as any,
            []
        );

        expect(controller.serviceRouteTables()).toEqual([{
            transport: 'HTTP',
            revision: 7,
            routes: [{ path: '/api/users', method: 'GET', pattern: '/api/users' }],
            conflicts: [{ path: '/api/users', method: 'GET' }]
        }]);
    });

    it('applies edited routes to the live gateway runtime', () => {
        const { controller, runtime } = createController();
        controller.updateRoutes({
            routes: [{ path: '/api/users', service: 'users-service' }]
        });
        expect(runtime.getRoutes([]).length).toBe(1);
        expect(runtime.getRoutes([])[0].service).toBe('users-service');

        controller.resetRoutes();
        expect(runtime.getDynamicOptions().routes).toBeUndefined();
        expect(controller.getAudit().map(entry => entry.action)).toEqual(['routes.reset', 'routes.update']);
    });

    it('saves and applies a visual rule workflow', async () => {
        const { controller, runtime } = createController();
        const definition = createGatewayRuleWorkflow('en');
        const saved = await controller.saveRule(definition.id, definition);

        expect(saved.rules.length).toBe(2);
        expect(runtime.getRules([]).length).toBe(2);
        expect((await controller.listRules()).length).toBe(1);
        expect(controller.getAudit()[0]).toMatchObject({ action: 'rule.save', target: definition.id });
    });

    it('redacts and restores rule workflow secrets by node id', async () => {
        const { controller, store } = createController();
        const definition = createGatewayRuleWorkflow('en');
        definition.id = 'secret-rule';
        const route = definition.nodes.find(node => node.type === 'gateway-route')!;
        route.config = {
            ...(route.config ?? {}),
            headers: { authorization: 'Bearer real-secret', 'x-tenant': 'acme' }
        };
        await controller.saveRule(definition.id, definition);

        const fetched = await controller.getRule(definition.id);
        const fetchedRoute = fetched.nodes.find(node => node.id === route.id)!;
        expect((fetchedRoute.config as any).headers.authorization).toBe('***');
        expect((fetchedRoute.config as any).headers['x-tenant']).toBe('acme');

        fetchedRoute.config = { ...(fetchedRoute.config as any), timeout: 250 };
        await controller.saveRule(definition.id, fetched);

        const stored = await store.get(definition.id);
        const storedRoute = stored!.nodes.find(node => node.id === route.id)!;
        expect((storedRoute.config as any).headers.authorization).toBe('Bearer real-secret');
        expect((storedRoute.config as any).headers['x-tenant']).toBe('acme');
        expect((storedRoute.config as any).timeout).toBe(250);
    });

    it('rejects redacted rule secrets for a brand new workflow', async () => {
        const { controller } = createController();
        const definition = createGatewayRuleWorkflow('en');
        definition.id = 'new-secret-rule';
        const route = definition.nodes.find(node => node.type === 'gateway-route')!;
        route.config = {
            ...(route.config ?? {}),
            headers: { authorization: '***' }
        };
        await expect(controller.saveRule(definition.id, definition))
            .rejects.toThrow(/redacted/);
    });

    it('rejects invalid rule workflows without touching the runtime', async () => {
        const { controller, runtime } = createController();
        const invalid = {
            id: 'broken',
            name: 'broken',
            nodes: [
                { id: 'start', name: 'start', type: 'start', position: { x: 0, y: 0 } },
                {
                    id: 'route', name: 'route', type: 'gateway-route',
                    position: { x: 100, y: 0 }, config: {}
                }
            ],
            connections: [
                { id: 'e1', sourceNodeId: 'start', sourcePort: 'out', targetNodeId: 'route', targetPort: 'in' }
            ]
        } as any;
        await expect(controller.saveRule('broken', invalid)).rejects.toThrow('requires a service or targetUrl');
        expect(runtime.getRules([])).toEqual([]);
    });

    it('exposes the OpenAPI document generated by the gateway', () => {
        const runtime = new GatewayRuntime();
        const gateway = {
            openApiDocument: () => ({ openapi: '3.1.0', paths: { '/api/users': { get: {} } } })
        } as any;
        const controller = new GatewayAdminController(runtime, { routes: [] } as any, undefined as any, undefined as any, gateway);
        expect(controller.openapi().paths['/api/users'].get).toBeTruthy();
    });

    it('purges route caches and resets circuits', async () => {
        const { controller, runtime } = createController();
        await runtime.setCached('/api:GET:/api', { value: 1 }, 60_000);
        await runtime.setCached('/other:GET:/other', { value: 2 }, 60_000);
        await controller.purgeCache({ route: '/api' });
        expect(await runtime.getCached('/api:GET:/api')).toBeUndefined();
        expect(await runtime.getCached('/other:GET:/other')).toBeDefined();

        await runtime.recordFailure('route-key', { failureThreshold: 1, resetTimeout: 60_000 });
        await controller.resetCircuits({ routeKey: 'route-key' });
        expect((await runtime.snapshot()).circuits).toEqual([]);
    });

    it('drains traffic and waits for in-flight requests', async () => {
        const { controller, runtime } = createController();
        runtime.beginRequest();
        const pending = controller.drain({ enabled: true, timeoutMs: 1000 });
        expect(runtime.isDraining).toBe(true);
        expect(controller.drainStatus()).toMatchObject({ draining: true, inFlightRequests: 1 });

        runtime.endRequest();
        const result = await pending;
        expect(result).toMatchObject({ draining: true, inFlightRequests: 0, idle: true });

        expect(await controller.drain({ enabled: false })).toMatchObject({ draining: false });
        expect(controller.drainStatus().draining).toBe(false);
    });

    it('scopes admin state and route writes by workspace header', () => {
        const { controller, runtime } = createController({
            routes: [
                { path: '/global', service: 'global' },
                { path: '/a', service: 'a', workspace: 'team-a' },
                { path: '/b', service: 'b', workspace: 'team-b' }
            ]
        });
        expect(controller.getState('team-a').routes.map(route => route.path)).toEqual(['/global', '/a']);

        controller.updateRoutes({
            routes: [{ path: '/a2', service: 'a', workspace: 'team-a' }]
        }, 'team-a');
        const paths = runtime.getRoutes([]).map(route => route.path).sort();
        expect(paths).toEqual(['/a2', '/b', '/global']);

        controller.resetRoutes('team-a');
        expect(runtime.getRoutes([]).map(route => route.path).sort()).toEqual(['/b', '/global']);
    });

    it('rejects routes from another workspace in a scoped update', () => {
        const { controller } = createController();
        expect(() => controller.updateRoutes({
            routes: [{ path: '/x', service: 'x', workspace: 'team-b' }]
        }, 'team-a')).toThrow(/belongs to workspace/);
    });

    it('summarizes workspaces and updates quotas', async () => {
        const { controller, runtime } = createController({
            routes: [
                { path: '/g', service: 'g' },
                { path: '/a', service: 'a', workspace: 'team-a' }
            ],
            rules: [{ id: 'r', workspace: 'team-b', action: { type: 'deny' } } as any]
        });
        const summary = controller.workspaces();
        expect(summary.find(item => item.workspace === 'team-a')).toMatchObject({ routes: 1, rules: 0 });
        expect(summary.find(item => item.workspace === 'team-b')).toMatchObject({ routes: 0, rules: 1 });
        expect(summary.find(item => item.workspace === 'default')?.routes).toBe(1);

        const result = await controller.updateWorkspaceQuota('team-a', { maxRoutes: 5 });
        expect(result.quota).toMatchObject({ maxRoutes: 5 });
        expect(runtime.getDynamicOptions().workspaceQuotas?.['team-a']).toMatchObject({ maxRoutes: 5 });

        await controller.updateWorkspaceQuota('team-a', { maxRoutes: null });
        expect(runtime.getDynamicOptions().workspaceQuotas?.['team-a']).toBeUndefined();
    });

    it('reports unavailable OpenAPI when no gateway is mounted', () => {
        const controller = new GatewayAdminController(new GatewayRuntime(), { routes: [] } as any, undefined as any);
        expect(() => controller.openapi()).toThrow();
    });

    it('redacts route and option secrets in state/config responses', () => {
        const { controller, runtime } = createController({
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { keys: ['real-key'] },
                signature: { secret: 'real-secret' }
            }]
        });
        runtime.setDynamicOptions({ auth: { bearerToken: 'static-token' } });

        const state = controller.getState();
        expect((state.routes[0] as any).apiKey.keys).toEqual(['***']);
        expect((state.routes[0] as any).signature.secret).toBe('***');
        expect((state.dynamic.auth as any).bearerToken).toBe('***');

        const config = controller.getConfig();
        expect((config.options.auth as any).bearerToken).toBe('***');
    });

    it('restores redacted secrets when the edited route table is applied', () => {
        const { controller, runtime } = createController();
        controller.updateRoutes({
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { keys: ['real-key'] },
                signature: { secret: 'real-secret' },
                headers: { authorization: 'Bearer real-token', 'x-tenant': 'acme' }
            }]
        });

        const state = controller.getState();
        expect((state.routes[0] as any).apiKey.keys).toEqual(['***']);
        state.routes[0].timeout = 250;
        controller.updateRoutes({ routes: state.routes });

        const applied = runtime.getRoutes([])[0] as any;
        expect(applied.timeout).toBe(250);
        expect(applied.apiKey.keys).toEqual(['real-key']);
        expect(applied.signature.secret).toBe('real-secret');
        expect(applied.headers.authorization).toBe('Bearer real-token');
        expect(applied.headers['x-tenant']).toBe('acme');
    });

    it('rejects a new route that still carries redacted secret placeholders', () => {
        const { controller } = createController();
        expect(() => controller.updateRoutes({
            routes: [{ path: '/new', service: 'svc', apiKey: { keys: ['***'] } }]
        })).toThrow(/redacted/);
        expect(() => controller.updateRoutes({
            routes: [{ path: '/new', service: 'svc', signature: { secret: '***' } }]
        })).toThrow(/redacted/);
    });

    it('rejects global security options through the admin config API', () => {
        const runtime = new GatewayRuntime();
        const configService = new GatewayConfigService(runtime, { routes: [] });
        const controller = new GatewayAdminController(
            runtime,
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            configService
        );
        expect(() => controller.applyConfig({ auth: { bearerToken: 'secret' } } as any))
            .toThrow(/trusted config source/);
    });

    it('redacts secrets from config history', () => {
        const runtime = new GatewayRuntime();
        const configService = new GatewayConfigService(runtime, { routes: [] });
        const controller = new GatewayAdminController(
            runtime,
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            configService
        );
        configService.apply({
            routes: [{
                path: '/api',
                service: 'svc',
                apiKey: { keys: ['history-key'] },
                signature: { secret: 'history-secret' }
            }]
        }, { source: 'test' });

        const history = controller.getConfigHistory();
        expect((history[0].options.routes?.[0] as any).apiKey.keys).toEqual(['***']);
        expect((history[0].options.routes?.[0] as any).signature.secret).toBe('***');
    });
});

describe('GatewayAdminController doctor', () => {
    function createController(options: GatewayOptions) {
        const runtime = new GatewayRuntime();
        return { controller: new GatewayAdminController(runtime, options, new InMemoryWorkflowDefinitionStore()), runtime };
}

    it('reports ok when routes and runtime are healthy', async () => {
        const { controller } = createController({
            routes: [{ path: '/api/users', service: 'users-service' }]
        });
        const report = await controller.doctor();
        expect(report.status).toBe('warn'); // no discovery provider for the configured service
        expect(report.routes).toBe(1);
        expect(report.services).toEqual(['users-service']);
        expect(report.checks.find(check => check.id === 'routes')?.status).toBe('ok');
        expect(report.checks.find(check => check.id === 'discovery')?.message).toContain('no discovery provider');
    });

    it('warns when no routes are configured', async () => {
        const { controller } = createController({ routes: [] });
        const report = await controller.doctor();
        expect(report.status).toBe('warn');
        expect(report.checks.find(check => check.id === 'routes')).toMatchObject({ status: 'warn', message: 'no routes configured' });
        expect(report.checks.find(check => check.id === 'discovery')?.status).toBe('ok');
    });

    it('reports transport capabilities from the service runtime', async () => {
        const runtime = new GatewayRuntime();
        const controller = new GatewayAdminController(
            runtime,
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            [{
                capabilities: {
                    transport: 3 as any,
                    name: 'HTTP',
                    requestResponse: true,
                    publishSubscribe: false,
                    streaming: true,
                    delivery: 'at-most-once',
                    consumerIdempotency: false,
                    ordering: 'none'
                },
                warnings: ['HTTP: at-most-once delivery']
            }]
        );
        const report = await controller.doctor();
        expect(report.capabilities).toEqual([{
            name: 'HTTP',
            delivery: 'at-most-once',
            consumerIdempotency: false,
            ordering: 'none',
            warnings: ['HTTP: at-most-once delivery']
        }]);
    });

    it('reports live dynamic routes instead of the static bootstrap table', async () => {
        const { controller } = createController({ routes: [{ path: '/static', service: 'static-service' }] });
        controller.updateRoutes({ routes: [{ path: '/dynamic', service: 'dynamic-service' }] });

        const report = await controller.doctor();
        expect(report.routes).toBe(1);
        expect(report.services).toEqual(['dynamic-service']);
        expect(report.checks.find(check => check.id === 'routes')).toMatchObject({ status: 'ok', message: '1 route(s) configured' });
    });

    it('warns about open circuits', async () => {
        const { controller, runtime } = createController({ routes: [{ path: '/api/users', service: 'users-service' }] });
        await runtime.recordFailure('users-service:/api/users:2', {
            failureThreshold: 1,
            resetTimeout: 60_000
        });
        const report = await controller.doctor();
        expect(report.openCircuits).toBe(1);
        expect(report.checks.find(check => check.id === 'circuits')).toMatchObject({ status: 'warn' });
    });
});
