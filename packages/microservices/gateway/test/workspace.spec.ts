import expect = require('expect');
import { GatewayInterceptor } from '../src/gateway.interceptor';

describe('gateway workspace routing', () => {
    function create(routes: any[], rules: any[] = []) {
        return new GatewayInterceptor(
            { routes, rules },
            null as any,
            null as any,
            undefined as any,
            null,
            null,
            null as any
        );
    }

    it('matches workspace routes and global routes', () => {
        const interceptor = create([
            { path: '/api', service: 'global' },
            { path: '/api', service: 'team-a', workspace: 'team-a' }
        ]);
        expect(interceptor.previewMatch({ path: '/api', workspace: 'team-a' }).route?.service).toBe('team-a');
        expect(interceptor.previewMatch({ path: '/api', workspace: 'team-b' }).route?.service).toBe('global');
        expect(interceptor.previewMatch({ path: '/other', workspace: 'team-b' }).matchedBy).toBe('none');
    });

    it('matches workspace rules and exposes workspace conditions', () => {
        const interceptor = create([], [{
            id: 'tenant-rule',
            workspace: 'team-a',
            when: [{ field: 'workspace', operator: 'equals', value: 'team-a' }],
            action: { type: 'deny', status: 403, message: 'blocked' }
        }, {
            id: 'global-rule',
            when: [{ field: 'path', operator: 'prefix', value: '/x' }],
            action: { type: 'deny', status: 401, message: 'global' }
        }]);
        expect(interceptor.previewMatch({ path: '/x', workspace: 'team-a' }).rule?.id).toBe('tenant-rule');
        expect(interceptor.previewMatch({ path: '/x', workspace: 'team-b' }).rule?.id).toBe('global-rule');
    });
});
