export type GatewayAdminAction = 'read' | 'write' | 'apply' | 'rollback' | 'delete';
export type GatewayAdminResource =
    | 'state' | 'routes' | 'rules' | 'config' | 'services' | 'diagnostics'
    | 'doctor' | 'audit' | 'openapi' | 'match' | 'tokens' | 'admin';

export interface GatewayAdminRbacOptions {
    /** Enable per-resource authorization. Default false for backward compatibility. */
    enabled?: boolean;
    /** Role used when no configured role matches the user. Default `viewer`. */
    defaultRole?: string;
    /** role name -> permissions (`*`, `resource:*`, `resource:action`). */
    roles?: Record<string, string[]>;
    /** OIDC group/role -> admin role mapping. */
    groupRoleMap?: Record<string, string>;
}

export const DEFAULT_GATEWAY_ADMIN_ROLES: Record<string, string[]> = {
    viewer: [
        'state:read',
        'routes:read',
        'rules:read',
        'config:read',
        'services:read',
        'diagnostics:read',
        'doctor:read',
        'audit:read',
        'openapi:read',
        'match:read'
    ],
    operator: [
        'state:read',
        'routes:read',
        'routes:write',
        'rules:read',
        'rules:write',
        'config:read',
        'config:apply',
        'config:rollback',
        'services:read',
        'diagnostics:read',
        'doctor:read',
        'audit:read',
        'openapi:read',
        'match:read'
    ],
    admin: ['*']
};

export interface GatewayAdminPermissionRequest {
    resource: GatewayAdminResource;
    action: GatewayAdminAction;
}

/**
 * Map an admin API request to a resource/action. Unknown endpoints require
 * `admin:read`, so custom endpoints are deny-by-default once RBAC is enabled.
 */
export function permissionForAdminRequest(path: string, method: string): GatewayAdminPermissionRequest {
    const normalized = String(path || '').split('?')[0].replace(/\/+$/, '');
    const segments = normalized.split('/').filter(Boolean);
    const index = segments.lastIndexOf('gateway-admin');
    const rest = index >= 0 ? segments.slice(index + 1) : segments;
    const head = rest[0] || 'state';
    const verb = String(method || 'GET').toUpperCase();
    const write = verb !== 'GET' && verb !== 'HEAD' && verb !== 'OPTIONS';

    if (head === 'config') {
        if (rest[1] === 'apply' && verb === 'POST') {
            return { resource: 'config', action: 'apply' };
        }
        if (rest[1] === 'rollback' && verb === 'POST') {
            return { resource: 'config', action: 'rollback' };
        }
        if (rest[1] === 'reload' && verb === 'POST') {
            return { resource: 'config', action: 'apply' };
        }
        return { resource: 'config', action: write ? 'write' : 'read' };
    }
    if (head === 'routes') {
        return { resource: 'routes', action: write ? 'write' : 'read' };
    }
    if (head === 'rules') {
        return { resource: 'rules', action: write ? 'write' : 'read' };
    }
    if (head === 'tokens') {
        return { resource: 'tokens', action: tokenAction(verb) };
    }
    if (head === 'workspaces') {
        return { resource: 'config', action: write ? 'apply' : 'read' };
    }
    if (head === 'cache') {
        return { resource: 'routes', action: 'write' };
    }
    if (head === 'circuits' || head === 'drain') {
        return { resource: 'config', action: 'apply' };
    }
    if (head === 'state' || head === 'services' || head === 'diagnostics'
        || head === 'doctor' || head === 'audit' || head === 'openapi'
        || head === 'service-routes' || head === 'match') {
        const resource = head === 'service-routes' ? 'state' : head as GatewayAdminResource;
        return { resource, action: 'read' };
    }
    return { resource: 'admin', action: write ? 'write' : 'read' };
}

function tokenAction(method: string): GatewayAdminAction {
    switch (method) {
        case 'POST': return 'write';
        case 'DELETE': return 'delete';
        default: return 'read';
    }
}

/** Resolve the admin roles granted by OIDC groups/roles. */
export function resolveAdminRoles(
    user: { groups?: string[]; roles?: string[] } | undefined,
    options: GatewayAdminRbacOptions = {}
): string[] {
    const candidates = new Set<string>([
        ...(user?.groups ?? []),
        ...(user?.roles ?? [])
    ].map(String));
    const roles = new Set<string>();
    const configured = options.roles ?? DEFAULT_GATEWAY_ADMIN_ROLES;
    const groupRoleMap = options.groupRoleMap ?? {};
    candidates.forEach(candidate => {
        const mapped = groupRoleMap[candidate] ?? candidate;
        if (configured[mapped]) {
            roles.add(mapped);
        }
    });
    if (!roles.size) {
        const fallback = options.defaultRole ?? 'viewer';
        if (configured[fallback]) {
            roles.add(fallback);
        }
    }
    return Array.from(roles);
}

export function adminPermissions(
    user: { groups?: string[]; roles?: string[] } | undefined,
    options: GatewayAdminRbacOptions = {}
): Set<string> {
    const configured = options.roles ?? DEFAULT_GATEWAY_ADMIN_ROLES;
    const permissions = new Set<string>();
    resolveAdminRoles(user, options).forEach(role => {
        (configured[role] ?? []).forEach(permission => permissions.add(permission));
    });
    return permissions;
}

export function hasAdminPermission(
    permissions: Iterable<string>,
    resource: GatewayAdminResource,
    action: GatewayAdminAction
): boolean {
    const set = permissions instanceof Set ? permissions : new Set(permissions);
    return set.has('*') || set.has(`${resource}:*`) || set.has(`${resource}:${action}`);
}
