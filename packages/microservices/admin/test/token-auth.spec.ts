import expect = require('expect');
import { REQUEST } from '@tsdi/common';
import { InMemoryWorkflowDefinitionStore } from '@tsdi/activities';
import { GatewayRuntime } from '@tsdi/gateway';
import { GatewayAdminAuthService } from '../src/auth';
import { GatewayAdminController } from '../src/controller';
import { InMemoryGatewayAdminTokenStore } from '../src/token-store';

describe('gateway admin scoped tokens', () => {
    it('creates, lists and revokes tokens through the controller', async () => {
        const tokenStore = new InMemoryGatewayAdminTokenStore();
        const controller = new GatewayAdminController(
            new GatewayRuntime(),
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            tokenStore
        );

        const created = await controller.createToken({
            name: 'ci',
            scopes: ['routes:read', 'config:apply']
        });
        expect(created.token.startsWith('gwa_')).toBe(true);
        expect((await controller.listTokens())[0]).toMatchObject({ id: created.record.id, name: 'ci' });
        expect(await controller.revokeToken(created.record.id)).toEqual({ removed: true });
        expect(await controller.listTokens()).toEqual([]);
    });

    it('authenticates PATs and enforces their scopes', async () => {
        const tokenStore = new InMemoryGatewayAdminTokenStore();
        const created = await tokenStore.create('ci', ['routes:read']);
        const auth = new GatewayAdminAuthService({ mode: 'none' }, undefined, tokenStore);
        const state: Record<any, any> = {
            [REQUEST]: {
                url: '/api/gateway-admin/routes',
                method: 'GET',
                headers: { authorization: `Bearer ${created.token}` },
                cookies: new Map()
            }
        };
        const context = {
            get: (key: any) => state[key],
            set: (key: any, value: any) => { state[key] = value; }
        } as any;

        const user = await auth.authenticate(context);
        expect(user?.sub).toBe(`token:${created.record.id}`);
        expect(auth.canAccess(user, 'routes', 'read')).toBe(true);
        expect(auth.canAccess(user, 'routes', 'write')).toBe(false);
    });

    it('enforces token workspace bindings', async () => {
        const tokenStore = new InMemoryGatewayAdminTokenStore();
        const created = await tokenStore.create('ci', ['routes:read'], undefined, 'team-a');
        const auth = new GatewayAdminAuthService({ mode: 'none' }, undefined, tokenStore);
        const state: Record<any, any> = {
            [REQUEST]: {
                url: '/api/gateway-admin/routes',
                method: 'GET',
                headers: { authorization: `Bearer ${created.token}` },
                cookies: new Map()
            }
        };
        const context = {
            get: (key: any) => state[key],
            set: (key: any, value: any) => { state[key] = value; }
        } as any;
        const user = await auth.authenticate(context);
        expect(user?.tokenWorkspace).toBe('team-a');
        expect(auth.canAccess(user, 'routes', 'read', 'team-a')).toBe(true);
        expect(auth.canAccess(user, 'routes', 'read', 'team-b')).toBe(false);
    });

    it('enforces opt-in RBAC roles for session users', () => {
        const auth = new GatewayAdminAuthService({
            mode: 'none',
            rbac: { enabled: true }
        });
        expect(auth.canAccess({ groups: ['viewer'] }, 'routes', 'read')).toBe(true);
        expect(auth.canAccess({ groups: ['viewer'] }, 'routes', 'write')).toBe(false);
        expect(auth.canAccess({ groups: ['operator'] }, 'config', 'apply')).toBe(true);
        expect(auth.canAccess({ groups: ['admin'] }, 'tokens', 'write')).toBe(true);
    });
});
