import expect = require('expect');
import {
    DEFAULT_GATEWAY_ADMIN_ROLES,
    adminPermissions,
    hasAdminPermission,
    permissionForAdminRequest,
    resolveAdminRoles
} from '../src/rbac';

describe('gateway admin RBAC', () => {
    it('maps admin requests to resource/action permissions', () => {
        expect(permissionForAdminRequest('/api/gateway-admin/state', 'GET')).toEqual({ resource: 'state', action: 'read' });
        expect(permissionForAdminRequest('/api/gateway-admin/routes', 'PUT')).toEqual({ resource: 'routes', action: 'write' });
        expect(permissionForAdminRequest('/api/gateway-admin/rules/x/apply', 'POST')).toEqual({ resource: 'rules', action: 'write' });
        expect(permissionForAdminRequest('/api/gateway-admin/config/apply', 'POST')).toEqual({ resource: 'config', action: 'apply' });
        expect(permissionForAdminRequest('/api/gateway-admin/config/rollback', 'POST')).toEqual({ resource: 'config', action: 'rollback' });
        expect(permissionForAdminRequest('/api/gateway-admin/config/reload', 'POST')).toEqual({ resource: 'config', action: 'apply' });
        expect(permissionForAdminRequest('/api/gateway-admin/audit/history', 'GET')).toEqual({ resource: 'audit', action: 'read' });
        expect(permissionForAdminRequest('/api/gateway-admin/tokens', 'POST')).toEqual({ resource: 'tokens', action: 'write' });
        expect(permissionForAdminRequest('/api/gateway-admin/unknown', 'POST')).toEqual({ resource: 'admin', action: 'write' });
    });

    it('resolves roles from groups/roles with a safe viewer fallback', () => {
        expect(resolveAdminRoles({ groups: ['operator'] })).toEqual(['operator']);
        expect(resolveAdminRoles({ roles: ['admin'] })).toEqual(['admin']);
        expect(resolveAdminRoles({ groups: ['unknown'] })).toEqual(['viewer']);
        expect(resolveAdminRoles({ groups: ['platform'] }, {
            groupRoleMap: { platform: 'operator' }
        })).toEqual(['operator']);
        expect(resolveAdminRoles({ groups: ['unknown'] }, { defaultRole: 'operator' })).toEqual(['operator']);
        expect(resolveAdminRoles(undefined, { defaultRole: 'missing' })).toEqual([]);
    });

    it('checks viewer/operator/admin permissions and wildcards', () => {
        expect(hasAdminPermission(adminPermissions({ groups: ['viewer'] }), 'routes', 'read')).toBe(true);
        expect(hasAdminPermission(adminPermissions({ groups: ['viewer'] }), 'routes', 'write')).toBe(false);
        expect(hasAdminPermission(adminPermissions({ groups: ['operator'] }), 'config', 'apply')).toBe(true);
        expect(hasAdminPermission(adminPermissions({ groups: ['operator'] }), 'tokens', 'read')).toBe(false);
        expect(hasAdminPermission(adminPermissions({ groups: ['admin'] }), 'tokens', 'write')).toBe(true);
        expect(hasAdminPermission(['routes:*'], 'routes', 'write')).toBe(true);
        expect(hasAdminPermission(['*'], 'admin', 'write')).toBe(true);
        expect(DEFAULT_GATEWAY_ADMIN_ROLES.viewer.length).toBeGreaterThan(0);
    });
});
