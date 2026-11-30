import expect = require('expect');
import { lastValueFrom, of } from 'rxjs';
import { GATEWAY_ADMIN_CSRF_COOKIE, GATEWAY_ADMIN_CSRF_HEADER, GatewayAdminAuthInterceptor, GatewayAdminAuthService } from '../src/auth';

describe('admin CSRF origin checks', () => {
    function authService(options: any = {}) {
        return new GatewayAdminAuthService({
            mode: 'service',
            sessionSecret: 'secret',
            authServiceUrl: 'http://auth.local',
            ...options
        });
    }

    function request(headers: Record<string, string>, overrides: any = {}) {
        return {
            url: '/api/gateway-admin/routes',
            method: 'PUT',
            headers,
            cookies: new Map<string, string>(),
            socket: { remoteAddress: '127.0.0.1' },
            ...overrides
        } as any;
    }

    it('allows same-origin and origin-less API clients', () => {
        const auth = authService();
        expect(auth.isSameOrigin(request({ 'host': 'admin.local', 'origin': 'http://admin.local' }))).toBe(true);
        expect(auth.isSameOrigin(request({ host: 'admin.local' }))).toBe(true);
        expect(auth.isSameOrigin(request({
            host: 'admin.local',
            origin: 'https://admin.local',
            'x-forwarded-proto': 'https'
        }))).toBe(true);
    });

    it('rejects cross-origin and malformed origins', () => {
        const auth = authService();
        expect(auth.isSameOrigin(request({ host: 'admin.local', origin: 'http://evil.local' }))).toBe(false);
        expect(auth.isSameOrigin(request({ host: 'admin.local', origin: 'http://admin.local', 'x-forwarded-proto': 'https' }))).toBe(false);
        expect(auth.isSameOrigin(request({ host: 'admin.local', origin: 'not a url' }))).toBe(false);
    });

    it('supports explicit reverse-proxy origins', () => {
        const auth = authService({ allowedOrigins: ['https://console.example.com'] });
        expect(auth.isSameOrigin(request({
            host: 'internal.local',
            origin: 'https://console.example.com'
        }))).toBe(true);
    });



    it('throttles login attempts per client IP', () => {
        const auth = authService({ loginRateLimit: { limit: 2, windowMs: 60_000 } });
        const req = request({}, { method: 'GET', url: '/admin/auth/login' });
        auth.checkLoginRate(req);
        auth.checkLoginRate(req);
        expect(() => auth.checkLoginRate(req)).toThrow(/Too many login attempts/);
    });

    it('sets and validates the double-submit CSRF cookie', () => {
        const auth = authService();
        const req = request({});
        auth.ensureCsrfCookie(req);
        const token = req.cookies.get(GATEWAY_ADMIN_CSRF_COOKIE);
        expect(token).toBeTruthy();
        expect(auth.validateCsrf(req)).toBe(false);

        req.headers[GATEWAY_ADMIN_CSRF_HEADER] = token;
        expect(auth.validateCsrf(req)).toBe(true);

        req.headers[GATEWAY_ADMIN_CSRF_HEADER] = `${token}-wrong`;
        expect(auth.validateCsrf(req)).toBe(false);
    });

    it('requires CSRF for cookie-authenticated mutations but not bearer tokens', async () => {
        const base = {
            enabled: true,
            apiPrefix: '/api/gateway-admin',
            loginPath: '/admin/auth/login',
            callbackPath: '/admin/oidc/callback',
            logoutPath: '/admin/auth/logout',
            isUiEntry: () => false,
            isSameOrigin: () => true,
            checkLoginRate: () => undefined,
            authenticate: async () => ({ sub: 'user' }),
            ensureCsrfCookie: () => undefined
        };
        const cookieAuth = new GatewayAdminAuthInterceptor({
            ...base,
            usesBearer: () => false,
            validateCsrf: () => false
        } as any);
        await expect(lastValueFrom(cookieAuth.intercept(
            request({ host: 'admin.local' }),
            { handle: () => of({ ok: true }) } as any,
            {} as any
        ))).rejects.toThrow(/CSRF/);

        const bearerAuth = new GatewayAdminAuthInterceptor({
            ...base,
            usesBearer: () => true,
            validateCsrf: () => false
        } as any);
        await expect(lastValueFrom(bearerAuth.intercept(
            request({ host: 'admin.local', authorization: 'Bearer token' }),
            { handle: () => of({ ok: true }) } as any,
            {} as any
        ))).resolves.toEqual({ ok: true });
    });

    it('blocks cross-origin mutations in the interceptor', () => {
        const stub = {
            enabled: true,
            apiPrefix: '/api/gateway-admin',
            loginPath: '/admin/auth/login',
            callbackPath: '/admin/oidc/callback',
            logoutPath: '/admin/auth/logout',
            isUiEntry: () => false,
            isSameOrigin: () => false,
            authenticate: async () => ({ sub: 'user' })
        } as any;
        const interceptor = new GatewayAdminAuthInterceptor(stub);

        expect(() => interceptor.intercept(
            request({ host: 'admin.local', origin: 'http://evil.local' }),
            { handle: () => null } as any,
            {} as any
        )).toThrow(/Cross-origin admin mutation/);

        expect(() => interceptor.intercept(
            request({ host: 'admin.local', origin: 'http://evil.local' }, { method: 'GET' }),
            { handle: () => null } as any,
            {} as any
        )).not.toThrow();
    });
});
