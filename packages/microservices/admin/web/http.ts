import { Injectable } from '@tsdi/ioc';
import { HttpClient } from '@tsdi/common/http';
import { GatewayConfigApplyResult, GatewayConfigDiff, GatewayConfigHistoryEntry, GatewayMatchPreview, GatewayRuntimeSnapshot } from '@tsdi/gateway';
import { lastValueFrom, throwError } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { HttpInterceptorFn } from '@tsdi/common/http';
import { redirectToAdminLogin } from './routing';

/** Redirect to the login page whenever the admin API returns 401. */
export const adminUnauthorizedInterceptor: HttpInterceptorFn = (request, next, context) =>
    next(request, context).pipe(catchError(error => {
        if (Number(error?.status) === 401) {
            redirectToAdminLogin();
        }
        return throwError(() => error);
    }));

export interface AdminHttpResult<T = any> {
    ok: boolean;
    status: number;
    body?: T;
    error?: any;
}

/**
 * Thin typed wrapper around `@tsdi/common/http` for the admin API.
 *
 * Keeps URL/status/cookie handling in one place and lets the UI route guard
 * and rule store share the same HTTP backend.
 */
@Injectable()
export class GatewayAdminHttp {
    constructor(private http: HttpClient) { }

    state(): Promise<AdminHttpResult<any>> {
        return this.request('GET', '/api/gateway-admin/state');
    }

    diagnostics(): Promise<AdminHttpResult<GatewayRuntimeSnapshot>> {
        return this.request('GET', '/api/gateway-admin/diagnostics');
    }

    listTokens(): Promise<AdminHttpResult<Array<{
        id: string;
        name: string;
        scopes: string[];
        createdAt: string;
        expiresAt?: string;
        lastUsedAt?: string;
    }>>> {
        return this.request('GET', '/api/gateway-admin/tokens');
    }

    createToken(body: { name?: string; scopes: string[]; expiresAt?: string }): Promise<AdminHttpResult<{
        token: string;
        record: {
            id: string;
            name: string;
            scopes: string[];
            createdAt: string;
            expiresAt?: string;
            lastUsedAt?: string;
        };
    }>> {
        return this.request('POST', '/api/gateway-admin/tokens', body);
    }

    revokeToken(id: string): Promise<AdminHttpResult<{ removed: boolean }>> {
        return this.request('DELETE', `/api/gateway-admin/tokens/${encodeURIComponent(id)}`);
    }

    configEvents(): Promise<AdminHttpResult<Array<{
        timestamp: string;
        type: string;
        version: number;
        replicaId?: string;
        source?: string;
        actor?: string;
        error?: string;
    }>>> {
        return this.request('GET', '/api/gateway-admin/config/events');
    }

    listWorkspaces(): Promise<AdminHttpResult<Array<{
        workspace: string;
        routes: number;
        rules: number;
        quota?: { maxRoutes?: number; rateLimit?: { limit?: number; windowMs?: number } };
    }>>> {
        return this.request('GET', '/api/gateway-admin/workspaces');
    }

    updateWorkspaceQuota(workspace: string, body: { maxRoutes?: number | null; rateLimit?: any | null | false }): Promise<AdminHttpResult<any>> {
        return this.request('PUT', `/api/gateway-admin/workspaces/${encodeURIComponent(workspace)}/quota`, body);
    }

    auditHistory(): Promise<AdminHttpResult<Array<{
        timestamp: string;
        action: string;
        target?: string;
        details?: Record<string, any>;
    }>>> {
        return this.request('GET', '/api/gateway-admin/audit/history');
    }

    services(): Promise<AdminHttpResult<Array<{
        name: string;
        endpoints: Array<{
            id: string;
            address: string;
            protocol?: string;
            port?: number;
            status?: string;
            weight?: number;
            version?: string;
            tags?: string[];
        }>;
    }>>> {
        return this.request('GET', '/api/gateway-admin/services');
    }

    updateRoutes(routes: any[], expectedVersion?: number): Promise<AdminHttpResult<any>> {
        return this.request('PUT', '/api/gateway-admin/routes', { routes, expectedVersion });
    }

    config(): Promise<AdminHttpResult<{ version: number; options: any }>> {
        return this.request('GET', '/api/gateway-admin/config');
    }

    configHistory(): Promise<AdminHttpResult<GatewayConfigHistoryEntry[]>> {
        return this.request('GET', '/api/gateway-admin/config/history');
    }

    applyConfig(patch: any): Promise<AdminHttpResult<GatewayConfigApplyResult>> {
        return this.request('POST', '/api/gateway-admin/config/apply', patch);
    }

    rollbackConfig(version: number, expectedVersion?: number): Promise<AdminHttpResult<GatewayConfigApplyResult>> {
        return this.request('POST', '/api/gateway-admin/config/rollback', { version, expectedVersion });
    }

    resetRoutes(): Promise<AdminHttpResult<any>> {
        return this.request('DELETE', '/api/gateway-admin/routes');
    }

    match(method: string, path: string): Promise<AdminHttpResult<GatewayMatchPreview>> {
        return this.request('POST', '/api/gateway-admin/match', { method, path });
    }

    listRules(): Promise<AdminHttpResult<any>> {
        return this.request('GET', '/api/gateway-admin/rules');
    }

    getRule(id: string): Promise<AdminHttpResult<any>> {
        return this.request('GET', `/api/gateway-admin/rules/${encodeURIComponent(id)}`);
    }

    saveRule(definition: any): Promise<AdminHttpResult<any>> {
        return this.request('PUT', `/api/gateway-admin/rules/${encodeURIComponent(definition.id)}`, definition);
    }

    removeRule(id: string): Promise<AdminHttpResult<any>> {
        return this.request('DELETE', `/api/gateway-admin/rules/${encodeURIComponent(id)}`);
    }

    applyRule(id: string): Promise<AdminHttpResult<any>> {
        return this.request('POST', `/api/gateway-admin/rules/${encodeURIComponent(id)}/apply`);
    }

    async request<T = any>(method: string, url: string, body?: any): Promise<AdminHttpResult<T>> {
        try {
            const headers: Record<string, string> = {};
            const workspace = readAdminWorkspace();
            if (workspace) {
                headers['x-tsdi-workspace'] = workspace;
            }
            if (method !== 'GET' && method !== 'HEAD') {
                const csrf = readCsrfToken();
                if (csrf) {
                    headers['x-csrf-token'] = csrf;
                }
            }
            const response = await lastValueFrom(this.http.request(method as any, url, {
                body,
                headers,
                observe: 'response',
                responseType: 'json',
                withCredentials: true
            } as any)) as any;
            return {
                ok: response.status >= 200 && response.status < 300,
                status: response.status,
                body: response.body as T
            };
        } catch (error: any) {
            return {
                ok: false,
                status: Number(error?.status) || 0,
                body: error?.error,
                error
            };
        }
    }
}


/** Double-submit CSRF token set by the admin auth callback. */
function readCsrfToken(): string | undefined {
    try {
        const cookie = (globalThis as { document?: { cookie?: string } }).document?.cookie ?? '';
        const match = /(?:^|;\s*)tsdi-admin-csrf=([^;]+)/.exec(cookie);
        return match ? decodeURIComponent(match[1]) : undefined;
    } catch {
        return undefined;
    }
}


/** Workspace selected in the admin header (persisted in localStorage). */
export function readAdminWorkspace(): string {
    try {
        return String((globalThis as { localStorage?: Storage }).localStorage?.getItem('tsdi-admin-workspace') || '').trim();
    } catch {
        return '';
    }
}

export function writeAdminWorkspace(workspace: string): void {
    try {
        const storage = (globalThis as { localStorage?: Storage }).localStorage;
        if (!storage) {
            return;
        }
        if (workspace) {
            storage.setItem('tsdi-admin-workspace', workspace);
        } else {
            storage.removeItem('tsdi-admin-workspace');
        }
    } catch {
        // private mode / storage disabled
    }
}
