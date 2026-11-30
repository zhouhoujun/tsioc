import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { Observable, EMPTY, from } from 'rxjs';
import { mergeMap } from 'rxjs/operators';
import { Inject, Injectable, Optional, token } from '@tsdi/ioc';
import {
    ForbiddenException,
    RequestContext,
    RequestHandler,
    RequestInterceptor,
    RestfulRequestAdapter,
    UnauthorizedException,
    REQUEST
} from '@tsdi/common';
import {
    getServiceInterceptorsToken,
    makeServiceFeature,
    ServiceFeatureFn,
    ServiceFeatureKind
} from '@tsdi/service';
import { JWTService } from '@tsdi/security';
import { HttpRequestMessage } from '@tsdi/http-microservice';
import { GATEWAY_LOCAL_PATHS } from '@tsdi/gateway';
import { GATEWAY_ADMIN_TOKEN_STORE, GatewayAdminTokenStore } from './token-store';
import { GatewayAdminRbacOptions, adminPermissions, hasAdminPermission, permissionForAdminRequest } from './rbac';

export const GATEWAY_ADMIN_AUTH_OPTIONS = token<GatewayAdminAuthOptions>('GATEWAY_ADMIN_AUTH_OPTIONS');
export const GATEWAY_ADMIN_AUTH_USER = token<any>('GATEWAY_ADMIN_AUTH_USER');

/** Double-submit CSRF cookie/header used for cookie-authenticated mutations. */
export const GATEWAY_ADMIN_CSRF_COOKIE = 'tsdi-admin-csrf';
export const GATEWAY_ADMIN_CSRF_HEADER = 'x-csrf-token';

export function validateGatewayAdminAuth(options?: GatewayAdminAuthOptions | false): void {
    if (!options || options.mode === 'none' || options.mode === undefined) {
        return;
    }
    if (!options.sessionSecret) {
        throw new Error('Gateway admin authentication requires auth.sessionSecret');
    }
    if (options.mode === 'oidc') {
        const provider = options.provider && typeof options.provider === 'object' ? options.provider : undefined;
        if ((!options.issuer && !provider?.issuer) || !options.clientId || !options.clientSecret) {
            throw new Error('Gateway admin OIDC requires issuer, clientId and clientSecret');
        }
    }
    if (options.mode === 'oauth2') {
        const provider = options.provider && typeof options.provider === 'object' ? options.provider : undefined;
        if ((!options.authorizationURL && !provider?.authorizationEndpoint)
            || (!options.tokenURL && !provider?.tokenEndpoint)
            || !options.clientId || !options.clientSecret) {
            throw new Error('Gateway admin OAuth2 requires authorizationURL, tokenURL, clientId and clientSecret');
        }
    }
    if (options.mode === 'service' && !options.authServiceUrl && !options.loginUrl) {
        throw new Error('Gateway admin service auth requires auth.authServiceUrl or auth.loginUrl');
    }
}

export interface OidcProviderEndpoints {
    /** Provider issuer (used for ID token `iss` validation). */
    issuer?: string;
    authorizationEndpoint?: string;
    tokenEndpoint?: string;
    userinfoEndpoint?: string;
    jwksUri?: string;
    endSessionEndpoint?: string;
}

export interface GatewayAdminAuthOptions {
    /**
     * `none` keeps the local admin open. `oidc` enables authorization-code +
     * PKCE login and protects `/api/gateway-admin/*`.
     */
    mode?: 'none' | 'oidc' | 'oauth2' | 'service';
    /**
     * Configure the OIDC provider. `'oidc'` uses issuer discovery; an object
     * lets deployments point at explicit provider endpoints.
     */
    provider?: 'oidc' | OidcProviderEndpoints;
    /** OIDC issuer URL (discovery via /.well-known/openid-configuration). */
    issuer?: string;
    clientId?: string;
    clientSecret?: string;
    /** OAuth2 authorization endpoint (mode=oauth2). */
    authorizationURL?: string;
    /** OAuth2 token endpoint (mode=oauth2). */
    tokenURL?: string;
    /** OAuth2 userinfo/profile endpoint (mode=oauth2). */
    profileURL?: string;
    /** Enable PKCE for OAuth2. Default true. */
    pkce?: boolean;
    /** Default: `<public origin>/admin/oidc/callback`. */
    redirectUri?: string;
    /** Default: `openid profile email`. */
    scopes?: string[];
    /** HMAC secret for signed session/state cookies, and for `service` token verification. */
    sessionSecret?: string;
    /**
     * Separate `@tsdi/oidc-auth` service base URL. Used by `mode: 'service'`
     * for login/logout and as the default token issuer source.
     */
    authServiceUrl?: string;
    /** Expected issuer for `mode: 'service'` tokens. */
    sessionIssuer?: string;
    /** Session cookie name for `mode: 'service'`. Default `oidc_session`. */
    sessionCookie?: string;
    /** External login URL for `mode: 'service'`. Default `<authServiceUrl>/auth/login`. */
    loginUrl?: string;
    /**
     * OAuth2/OIDC userinfo endpoint used by `mode: 'service'` to resolve the
     * signed-in user from the access/session token. Defaults to
     * `<authServiceUrl>/auth/userinfo`.
     */
    userInfoUrl?: string;
    /** Browser login page redirected to when the session has no token/user. */
    loginPageUrl?: string;
    /** Static UI prefix whose HTML entry is protected (for example `/admin`). */
    uiPrefix?: string;
    /** Absolute path to the built `index.html`; the session is injected there. */
    uiIndexFile?: string;
    /** External logout URL for `mode: 'service'`. Default `<authServiceUrl>/auth/logout`. */
    logoutUrl?: string;
    /** Required local roles for `mode: 'service'`. */
    requiredRoles?: string[];
    /** Session lifetime. Default 8 hours. */
    sessionTtlMs?: number;
    /** Login route. Default `/admin/auth/login`. */
    loginPath?: string;
    /** Callback route. Default `/admin/oidc/callback`. */
    callbackPath?: string;
    /** Logout route. Default `/admin/auth/logout`. */
    logoutPath?: string;
    /** Protected API prefix. Default `/api/gateway-admin`. */
    apiPrefix?: string;
    /** Additional origins allowed to call state-changing admin APIs. */
    allowedOrigins?: string[];
    /** Email allowlist. */
    allowedEmails?: string[];
    /** Email domain allowlist (example.com). */
    allowedDomains?: string[];
    /** Required group names from the userinfo/ID token `groups` claim. */
    requiredGroups?: string[];
    /** Additional claim checks. String requires equality; array requires any overlap. */
    requiredClaims?: Record<string, string | string[]>;
    /** Force Secure cookies (otherwise derived from the request protocol). */
    secureCookies?: boolean;
    /**
     * Limit login/callback requests per client IP. Default 20 per 60s.
     * Set `false` to disable (not recommended for internet-facing admin).
     */
    loginRateLimit?: false | { limit?: number; windowMs?: number };
    /** Trust `x-forwarded-for` for login throttling (set behind a proxy). Default false. */
    trustProxy?: boolean;
    /** Per-resource authorization for admin API calls (opt-in). */
    rbac?: GatewayAdminRbacOptions;
    /** Injectable fetch for proxies/tests. */
    fetchImpl?: typeof fetch;
    /** Optional public path users return to after login. Default `/admin/`. */
    defaultReturnTo?: string;
}

interface OidcDiscovery {
    issuer: string;
    authorization_endpoint: string;
    token_endpoint: string;
    userinfo_endpoint?: string;
    jwks_uri: string;
    end_session_endpoint?: string;
}

interface BrowserSession {
    sub: string;
    email?: string;
    name?: string;
    picture?: string;
    groups?: string[];
    roles?: string[];
    /** Scoped permissions for a personal access token. */
    tokenScopes?: string[];
    /** Workspace bound to a personal access token. */
    tokenWorkspace?: string;
    exp: number;
}

const STATE_COOKIE = 'tsdi_gateway_admin_state';
const SESSION_COOKIE = 'tsdi_gateway_admin_session';
const STATE_TTL_SECONDS = 300;

function base64url(input: Buffer | string): string {
    return Buffer.from(input).toString('base64url');
}

function fromBase64url(value: string): Buffer {
    return Buffer.from(value, 'base64url');
}

function sign(secret: string, value: string): string {
    return crypto.createHmac('sha256', secret).update(value).digest('base64url');
}

function encodeSigned(secret: string, value: any): string {
    const payload = base64url(JSON.stringify(value));
    return `${payload}.${sign(secret, payload)}`;
}

function decodeSigned<T = any>(secret: string, tokenValue?: string): T | undefined {
    if (!tokenValue) {
        return undefined;
    }
    const [payload, signature] = String(tokenValue).split('.');
    if (!payload || !signature) {
        return undefined;
    }
    const expected = sign(secret, payload);
    const left = Buffer.from(signature);
    const right = Buffer.from(expected);
    if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
        return undefined;
    }
    try {
        return JSON.parse(fromBase64url(payload).toString('utf-8')) as T;
    } catch {
        return undefined;
    }
}

function randomValue(bytes = 32): string {
    return crypto.randomBytes(bytes).toString('base64url');
}

function sha256(value: string): string {
    return crypto.createHash('sha256').update(value).digest('base64url');
}

function localReturnPath(value: string | undefined, fallback = '/admin/'): string {
    return value && value.startsWith('/') && !value.startsWith('//') ? value : fallback;
}

@Injectable()
export class GatewayAdminAuthService {
    private readonly options: GatewayAdminAuthOptions;
    private discoveryCache?: { value: OidcDiscovery; expiresAt: number };
    private jwksCache?: { keys: any[]; expiresAt: number };
    private readonly fetchImpl: typeof fetch;
    /** Short-lived userinfo cache; avoids one OAuth round-trip per API call. */
    private readonly userInfoCache = new Map<string, { session: BrowserSession; expiresAt: number }>();
    private readonly loginAttempts = new Map<string, { count: number; resetAt: number }>();

    constructor(
        @Optional() @Inject(GATEWAY_ADMIN_AUTH_OPTIONS) options?: GatewayAdminAuthOptions,
        @Optional() private jwt?: JWTService,
        @Optional() @Inject(GATEWAY_ADMIN_TOKEN_STORE) private tokenStore?: GatewayAdminTokenStore
    ) {
        this.options = options ?? { mode: 'none' };
        this.fetchImpl = this.options.fetchImpl ?? ((globalThis as any).fetch?.bind(globalThis));
        validateGatewayAdminAuth(this.options);
    }

    get enabled(): boolean {
        return this.options.mode === 'oidc' || this.options.mode === 'oauth2' || this.options.mode === 'service';
    }

    get oidcEnabled(): boolean {
        return this.options.mode === 'oidc';
    }

    get oauth2Enabled(): boolean {
        return this.options.mode === 'oauth2';
    }

    get serviceEnabled(): boolean {
        return this.options.mode === 'service';
    }

    /**
     * Normalized UI prefix without a trailing slash (empty when mounted at /).
     * Login/callback/logout paths derive from it so a custom `--prefix` works
     * end to end.
     */
    get uiBasePath(): string {
        const value = `/${String(this.options.uiPrefix ?? '/admin').replace(/^\/+|\/+$/g, '')}`;
        return value === '/' ? '' : value;
    }

    get loginPath(): string {
        return this.options.loginPath ?? `${this.uiBasePath}/auth/login`;
    }

    get callbackPath(): string {
        return this.options.callbackPath ?? `${this.uiBasePath}/oidc/callback`;
    }

    get logoutPath(): string {
        return this.options.logoutPath ?? `${this.uiBasePath}/auth/logout`;
    }

    get loginPageUrl(): string {
        return this.options.loginPageUrl ?? `${this.uiBasePath}/login.html`;
    }

    get defaultReturnTo(): string {
        return this.options.defaultReturnTo ?? `${this.uiBasePath}/`;
    }

    /** Render index.html with the session user injected for the browser guard. */
    renderUiEntry(user: { sub?: string; email?: string; name?: string; groups?: string[] } | undefined): string | undefined {
        const file = this.options.uiIndexFile;
        if (!file) {
            return undefined;
        }
        try {
            let html = fs.readFileSync(file, 'utf8');
            const mainFile = path.join(path.dirname(file), 'main.js');
            let version = '';
            try {
                version = fs.statSync(mainFile).mtimeMs.toString(36);
            } catch {
                version = fs.statSync(file).mtimeMs.toString(36);
            }
            html = html.replace(/(src=["']\.\/main\.js)(["'])/, `$1?v=${version}$2`);
            const session = {
                authenticated: true,
                authEnabled: this.enabled,
                user: user
                    ? { sub: user.sub, email: user.email, name: user.name, groups: user.groups }
                    : null
            };
            const json = JSON.stringify(session).replace(/</g, '\\u003c');
            // Non-executable JSON data block: strict CSP (`script-src 'self'`)
            // allows it, and session.js copies it onto the global for main.js.
            const script = `<script type="application/json" id="__TSDI_ADMIN_SESSION__">${json}</script><script src="./session.js"></script>`;
            return html.includes('</head>')
                ? html.replace('</head>', `${script}</head>`)
                : `${script}${html}`;
        } catch {
            return undefined;
        }
    }

    /** HTML entry paths that require a session before the SPA is served. */
    isUiEntry(path: string): boolean {
        const prefix = this.uiBasePath;
        return path === prefix
            || path === `${prefix}/`
            || path === `${prefix}/index.html`;
    }

    get apiPrefix(): string {
        return this.options.apiPrefix ?? '/api/gateway-admin';
    }

    async authenticate(context: RequestContext): Promise<any | undefined> {
        const request = context.get(REQUEST) as HttpRequestMessage;
        const bearer = this.bearerToken(request);
        const pat = bearer ? await this.tokenStore?.verify(bearer) : undefined;
        if (pat) {
            const session: BrowserSession = {
                sub: `token:${pat.id}`,
                name: pat.name,
                groups: [],
                tokenScopes: pat.scopes.slice(),
                tokenWorkspace: pat.workspace,
                exp: Date.now() + 60_000
            };
            context.set(GATEWAY_ADMIN_AUTH_USER, session);
            return session;
        }
        if (!this.enabled) {
            return { anonymous: true };
        }
        const session = this.serviceEnabled
            ? await this.verifyServiceSession(request)
            : this.readSession(request);
        if (!session) {
            return undefined;
        }
        context.set(GATEWAY_ADMIN_AUTH_USER, session);
        return session;
    }

    async login(context: RequestContext): Promise<void> {
        const request = context.get(REQUEST) as HttpRequestMessage;
        if (this.serviceEnabled) {
            const adapter = context.get(RestfulRequestAdapter);
            const query = adapter?.query ?? {};
            const returnTo = localReturnPath(query.redirect, this.options.defaultReturnTo ?? '/admin/');
            const base = this.options.loginUrl
                || (this.options.authServiceUrl ? `${this.options.authServiceUrl.replace(/\/+$/, '')}/auth/login` : '');
            if (!base) {
                throw new Error('Gateway admin service auth requires auth.loginUrl or auth.authServiceUrl');
            }
            const url = new URL(base);
            url.searchParams.set('redirect', returnTo);
            adapter?.redirect(url.toString());
            return;
        }
        if (this.oauth2Enabled) {
            const endpoints = this.oauth2Endpoints();
            const adapter = context.get(RestfulRequestAdapter);
            const query = adapter?.query ?? {};
            const state = randomValue();
            const verifier = randomValue();
            const returnTo = localReturnPath(query.redirect, this.options.defaultReturnTo ?? '/admin/');
            this.setCookie(request, STATE_COOKIE, encodeSigned(this.options.sessionSecret!, {
                state,
                nonce: '',
                verifier,
                returnTo,
                exp: Date.now() + STATE_TTL_SECONDS * 1000
            }), {
                path: this.callbackPath,
                maxAge: STATE_TTL_SECONDS,
                httpOnly: true,
                sameSite: 'Lax',
                secure: this.secure(request)
            });
            const url = new URL(endpoints.authorizationURL);
            url.searchParams.set('response_type', 'code');
            url.searchParams.set('client_id', this.options.clientId!);
            url.searchParams.set('redirect_uri', this.resolveRedirectUri(request));
            url.searchParams.set('scope', (this.options.scopes ?? ['profile', 'email']).join(' '));
            url.searchParams.set('state', state);
            if (this.options.pkce !== false) {
                url.searchParams.set('code_challenge', sha256(verifier));
                url.searchParams.set('code_challenge_method', 'S256');
            }
            adapter?.redirect(url.toString());
            return;
        }
        const discovery = await this.discovery();
        const state = randomValue();
        const nonce = randomValue();
        const verifier = randomValue();
        const redirectUri = this.resolveRedirectUri(request);
        const adapter = context.get(RestfulRequestAdapter);
        const query = adapter?.query ?? {};
        const returnTo = localReturnPath(query.redirect, this.options.defaultReturnTo ?? '/admin/');
        this.setCookie(request, STATE_COOKIE, encodeSigned(this.options.sessionSecret!, {
            state,
            nonce,
            verifier,
            returnTo,
            exp: Date.now() + STATE_TTL_SECONDS * 1000
        }), {
            path: this.callbackPath,
            maxAge: STATE_TTL_SECONDS,
            httpOnly: true,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
        const url = new URL(discovery.authorization_endpoint);
        url.searchParams.set('response_type', 'code');
        url.searchParams.set('client_id', this.options.clientId!);
        url.searchParams.set('redirect_uri', redirectUri);
        url.searchParams.set('scope', (this.options.scopes ?? ['openid', 'profile', 'email']).join(' '));
        url.searchParams.set('state', state);
        url.searchParams.set('nonce', nonce);
        url.searchParams.set('code_challenge', sha256(verifier));
        url.searchParams.set('code_challenge_method', 'S256');
        adapter?.redirect(url.toString());
    }

    async callback(context: RequestContext): Promise<void> {
        if (this.oauth2Enabled) {
            return this.oauth2Callback(context);
        }
        if (!this.oidcEnabled) {
            throw new UnauthorizedException('OIDC callback is not enabled');
        }
        const request = context.get(REQUEST) as HttpRequestMessage;
        const adapter = context.get(RestfulRequestAdapter);
        const query = adapter?.query ?? {};
        const stateCookie = decodeSigned<any>(this.options.sessionSecret!, this.getCookie(request, STATE_COOKIE));
        if (!stateCookie || stateCookie.exp < Date.now() || stateCookie.state !== query.state) {
            throw new UnauthorizedException('Invalid or expired OIDC state');
        }
        if (!query.code) {
            throw new UnauthorizedException('Missing OIDC authorization code');
        }
        const discovery = await this.discovery();
        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code: query.code,
            client_id: this.options.clientId!,
            client_secret: this.options.clientSecret!,
            redirect_uri: this.resolveRedirectUri(request),
            code_verifier: stateCookie.verifier
        });
        const tokenResponse = await this.fetchImpl(discovery.token_endpoint, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
            body: body.toString()
        });
        if (!tokenResponse.ok) {
            throw new UnauthorizedException(`OIDC token exchange failed: HTTP ${tokenResponse.status}`);
        }
        const tokens = await tokenResponse.json() as any;
        if (!tokens.id_token) {
            throw new UnauthorizedException('OIDC token response has no id_token');
        }
        const claims = await this.verifyIdToken(tokens.id_token, stateCookie.nonce);
        let user: any = claims;
        if (tokens.access_token && discovery.userinfo_endpoint) {
            try {
                const userInfo = await this.fetchImpl(discovery.userinfo_endpoint, {
                    headers: { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json' }
                });
                if (userInfo.ok) {
                    user = { ...claims, ...(await userInfo.json() as any) };
                }
            } catch {
                // Userinfo is optional; the verified ID token is authoritative.
            }
        }
        this.authorize(user);
        const session: BrowserSession = {
            sub: String(user.sub || ''),
            email: user.email,
            name: user.name || user.preferred_username || user.email,
            picture: user.picture,
            groups: this.groupsOf(user),
            exp: Date.now() + (this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000)
        };
        this.setCookie(request, SESSION_COOKIE, encodeSigned(this.options.sessionSecret!, session), {
            path: '/',
            maxAge: Math.floor((this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000) / 1000),
            httpOnly: true,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
        this.ensureCsrfCookie(request);
        this.setCookie(request, STATE_COOKIE, '', {
            path: this.callbackPath,
            maxAge: 0,
            httpOnly: true,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
        adapter?.redirect(localReturnPath(stateCookie.returnTo, this.options.defaultReturnTo ?? '/admin/'));
    }

    private oauth2Endpoints(): { authorizationURL: string; tokenURL: string; profileURL?: string } {
        const provider = this.explicitProvider();
        const authorizationURL = this.options.authorizationURL || provider?.authorizationEndpoint;
        const tokenURL = this.options.tokenURL || provider?.tokenEndpoint;
        const profileURL = this.options.profileURL || provider?.userinfoEndpoint;
        if (!authorizationURL || !tokenURL) {
            throw new Error('Gateway admin OAuth2 endpoints are not configured');
        }
        return { authorizationURL, tokenURL, profileURL };
    }

    private async oauth2Callback(context: RequestContext): Promise<void> {
        const request = context.get(REQUEST) as HttpRequestMessage;
        const adapter = context.get(RestfulRequestAdapter);
        const query = adapter?.query ?? {};
        const stateCookie = decodeSigned<any>(this.options.sessionSecret!, this.getCookie(request, STATE_COOKIE));
        if (!stateCookie || stateCookie.exp < Date.now() || stateCookie.state !== query.state) {
            throw new UnauthorizedException('Invalid or expired OAuth2 state');
        }
        if (!query.code) {
            throw new UnauthorizedException('Missing OAuth2 authorization code');
        }
        const endpoints = this.oauth2Endpoints();
        const body = new URLSearchParams({
            grant_type: 'authorization_code',
            code: query.code,
            client_id: this.options.clientId!,
            client_secret: this.options.clientSecret!,
            redirect_uri: this.resolveRedirectUri(request)
        });
        if (this.options.pkce !== false) {
            body.set('code_verifier', stateCookie.verifier);
        }
        const tokenResponse = await this.fetchImpl(endpoints.tokenURL, {
            method: 'POST',
            headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
            body: body.toString()
        });
        if (!tokenResponse.ok) {
            throw new UnauthorizedException(`OAuth2 token exchange failed: HTTP ${tokenResponse.status}`);
        }
        const tokens = await tokenResponse.json() as any;
        if (!tokens.access_token) {
            throw new UnauthorizedException('OAuth2 token response has no access_token');
        }
        let user: any = {};
        if (endpoints.profileURL) {
            const profile = await this.fetchImpl(endpoints.profileURL, {
                headers: { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json' }
            });
            if (!profile.ok) {
                throw new UnauthorizedException(`OAuth2 profile request failed: HTTP ${profile.status}`);
            }
            user = await profile.json() as any;
        }
        this.authorize(user);
        const session: BrowserSession = {
            sub: String(user.sub || user.id || user.username || ''),
            email: user.email,
            name: user.name || user.displayName || user.username || user.email,
            picture: user.picture || user.avatar_url,
            groups: this.groupsOf(user),
            exp: Date.now() + (this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000)
        };
        this.setCookie(request, SESSION_COOKIE, encodeSigned(this.options.sessionSecret!, session), {
            path: '/',
            maxAge: Math.floor((this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000) / 1000),
            httpOnly: true,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
        this.ensureCsrfCookie(request);
        this.setCookie(request, STATE_COOKIE, '', {
            path: this.callbackPath,
            maxAge: 0,
            httpOnly: true,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
        adapter?.redirect(localReturnPath(stateCookie.returnTo, this.options.defaultReturnTo ?? '/admin/'));
    }

    logout(context: RequestContext): void {
        const request = context.get(REQUEST) as HttpRequestMessage;
        if (this.oidcEnabled) {
            this.setCookie(request, SESSION_COOKIE, '', {
                path: '/',
                maxAge: 0,
                httpOnly: true,
                sameSite: 'Lax',
                secure: this.secure(request)
            });
        }
        const logoutUrl = this.options.logoutUrl
            || (this.options.authServiceUrl ? `${this.options.authServiceUrl.replace(/\/+$/, '')}/auth/logout` : undefined);
        context.get(RestfulRequestAdapter)?.redirect(logoutUrl || this.options.defaultReturnTo || '/admin/');
    }

    getSession(context: RequestContext): BrowserSession | undefined {
        return context.get(GATEWAY_ADMIN_AUTH_USER, undefined) as BrowserSession | undefined;
    }

    private async verifyServiceSession(request: HttpRequestMessage): Promise<BrowserSession | undefined> {
        const cookieName = this.options.sessionCookie || 'oidc_session';
        const header = this.header(request, 'authorization');
        const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : this.getCookie(request, cookieName);
        if (!token) {
            return undefined;
        }
        const userInfoUrl = this.serviceUserInfoUrl();
        if (userInfoUrl) {
            const cached = this.userInfoCache.get(token);
            if (cached && cached.expiresAt > Date.now()) {
                return cached.session;
            }
            const info = await this.fetchUserInfo(userInfoUrl, token);
            if (!info) {
                return undefined;
            }
            const user = {
                sub: String(info.sub || info.email || ''),
                email: typeof info.email === 'string' ? info.email : undefined,
                name: typeof info.name === 'string' ? info.name : undefined,
                roles: Array.isArray(info.roles) ? info.roles : [],
                groups: Array.isArray(info.groups) ? info.groups : (Array.isArray(info.roles) ? info.roles : [])
            };
            try {
                this.authorize(user);
            } catch {
                return undefined;
            }
            const session: BrowserSession = {
                sub: user.sub,
                email: user.email,
                name: user.name,
                groups: this.groupsOf(user),
                exp: Date.now() + 60_000
            };
            if (this.userInfoCache.size > 200) {
                const oldest = this.userInfoCache.keys().next().value;
                if (oldest !== undefined) {
                    this.userInfoCache.delete(oldest);
                }
            }
            this.userInfoCache.set(token, { session, expiresAt: Date.now() + 30_000 });
            return session;
        }
        if (!this.jwt) {
            return undefined;
        }
        try {
            const claims = await this.jwt.verify(token, {
                issuer: this.options.sessionIssuer || 'tsioc-oidc-auth',
                algorithms: ['HS256', 'HS384', 'HS512'],
                publicKey: this.options.sessionSecret,
                clockTolerance: 60
            }) as any;
            if (claims.typ && claims.typ !== 'session' && claims.typ !== 'access') {
                return undefined;
            }
            const user = {
                sub: String(claims.sub || ''),
                email: claims.email,
                name: claims.name || claims.username || claims.email,
                roles: claims.roles || [],
                groups: claims.roles || []
            };
            this.authorize(user);
            return {
                sub: user.sub,
                email: user.email,
                name: user.name,
                groups: this.groupsOf(user),
                exp: Number(claims.exp ? claims.exp * 1000 : Date.now() + 60_000)
            };
        } catch {
            return undefined;
        }
    }

    /** Resolve the OAuth2/OIDC userinfo endpoint for service-mode tokens. */
    private serviceUserInfoUrl(): string | undefined {
        if (this.options.userInfoUrl) {
            return this.options.userInfoUrl;
        }
        if (this.options.authServiceUrl) {
            return `${this.options.authServiceUrl.replace(/\/+$/, '')}/auth/userinfo`;
        }
        if (this.options.loginUrl) {
            try {
                return new URL('/auth/userinfo', this.options.loginUrl).toString();
            } catch {
                return undefined;
            }
        }
        return undefined;
    }

    private async fetchUserInfo(url: string, token: string): Promise<{ sub?: string; email?: string; name?: string; roles?: string[]; groups?: string[] } | undefined> {
        try {
            const response = await this.fetchImpl(url, {
                headers: {
                    authorization: `Bearer ${token}`,
                    accept: 'application/json'
                }
            });
            if (!response.ok) {
                return undefined;
            }
            const body = await response.json() as Record<string, unknown>;
            if (!body || body.error || (!body.sub && !body.email)) {
                return undefined;
            }
            return {
                sub: typeof body.sub === 'string' ? body.sub : undefined,
                email: typeof body.email === 'string' ? body.email : undefined,
                name: typeof body.name === 'string' ? body.name : undefined,
                roles: Array.isArray(body.roles) ? body.roles.map(String) : undefined,
                groups: Array.isArray(body.groups) ? body.groups.map(String) : undefined
            };
        } catch {
            return undefined;
        }
    }

    private readSession(request: HttpRequestMessage): BrowserSession | undefined {
        const session = decodeSigned<BrowserSession>(this.options.sessionSecret!, this.getCookie(request, SESSION_COOKIE));
        if (!session || session.exp <= Date.now()) {
            return undefined;
        }
        return session;
    }

    private explicitProvider(): OidcProviderEndpoints | undefined {
        return this.options.provider && typeof this.options.provider === 'object'
            ? this.options.provider
            : undefined;
    }

    private async discovery(): Promise<OidcDiscovery> {
        if (this.discoveryCache && this.discoveryCache.expiresAt > Date.now()) {
            return this.discoveryCache.value;
        }
        const explicit = this.explicitProvider();
        if (explicit?.authorizationEndpoint && explicit?.tokenEndpoint && explicit?.jwksUri) {
            const value: OidcDiscovery = {
                issuer: explicit.issuer || this.options.issuer || '',
                authorization_endpoint: explicit.authorizationEndpoint,
                token_endpoint: explicit.tokenEndpoint,
                userinfo_endpoint: explicit.userinfoEndpoint,
                jwks_uri: explicit.jwksUri,
                end_session_endpoint: explicit.endSessionEndpoint
            };
            this.discoveryCache = { value, expiresAt: Date.now() + 10 * 60 * 1000 };
            return value;
        }
        const issuer = String(this.options.issuer || explicit?.issuer).replace(/\/+$/, '');
        const response = await this.fetchImpl(`${issuer}/.well-known/openid-configuration`, {
            headers: { accept: 'application/json' }
        });
        if (!response.ok) {
            throw new Error(`OIDC discovery failed: HTTP ${response.status}`);
        }
        const value = await response.json() as OidcDiscovery;
        this.discoveryCache = { value, expiresAt: Date.now() + 10 * 60 * 1000 };
        return value;
    }

    private async verifyIdToken(idToken: string, nonce: string): Promise<any> {
        if (!this.jwt) {
            throw new Error('JWTService is required for OIDC ID token verification');
        }
        const header = this.jwt.decodeHeader(idToken);
        const keys = await this.jwks();
        const jwk = keys.find(key => !header.kid || key.kid === header.kid) ?? keys[0];
        if (!jwk) {
            throw new Error('OIDC JWKS has no usable key');
        }
        const publicKey = this.jwt.importKey(jwk);
        const expectedIssuer = this.explicitProvider()?.issuer || this.options.issuer;
        const claims = await this.jwt.verify(idToken, {
            issuer: expectedIssuer,
            audience: this.options.clientId,
            algorithms: [header.alg || 'RS256'],
            publicKey,
            clockTolerance: 60
        });
        if (nonce && claims.nonce !== nonce) {
            throw new UnauthorizedException('OIDC nonce mismatch');
        }
        return claims;
    }

    private async jwks(): Promise<any[]> {
        if (this.jwksCache && this.jwksCache.expiresAt > Date.now()) {
            return this.jwksCache.keys;
        }
        const discovery = await this.discovery();
        const response = await this.fetchImpl(discovery.jwks_uri, { headers: { accept: 'application/json' } });
        if (!response.ok) {
            throw new Error(`OIDC JWKS failed: HTTP ${response.status}`);
        }
        const body = await response.json() as { keys?: any[] };
        const keys = body.keys ?? [];
        this.jwksCache = { keys, expiresAt: Date.now() + 10 * 60 * 1000 };
        return keys;
    }

    private authorize(user: any): void {
        const email = String(user?.email || '').toLowerCase();
        const emails = (this.options.allowedEmails ?? []).map(value => value.toLowerCase());
        if (emails.length && !emails.includes(email)) {
            throw new ForbiddenException('Email is not allowed to access the gateway admin');
        }
        const domains = (this.options.allowedDomains ?? []).map(value => value.toLowerCase());
        if (domains.length && !domains.some(domain => email.endsWith(`@${domain}`))) {
            throw new ForbiddenException('Email domain is not allowed to access the gateway admin');
        }
        const groups = this.groupsOf(user);
        const requiredGroups = this.options.requiredGroups ?? [];
        if (requiredGroups.length && !requiredGroups.every(group => groups.includes(group))) {
            throw new ForbiddenException('OIDC group membership is required for the gateway admin');
        }
        const roles = Array.isArray(user?.roles) ? user.roles.map(String) : [];
        const requiredRoles = this.options.requiredRoles ?? [];
        if (requiredRoles.length && !requiredRoles.every(role => roles.includes(role))) {
            throw new ForbiddenException('Required role is missing for the gateway admin');
        }
        Object.entries(this.options.requiredClaims ?? {}).forEach(([key, expected]) => {
            const actual = user?.[key];
            const actualList = Array.isArray(actual) ? actual.map(String) : [String(actual ?? '')];
            const expectedList = Array.isArray(expected) ? expected.map(String) : [String(expected)];
            const ok = Array.isArray(expected)
                ? expectedList.some(value => actualList.includes(value))
                : actualList.includes(expectedList[0]);
            if (!ok) {
                throw new ForbiddenException(`OIDC claim '${key}' is required for the gateway admin`);
            }
        });
    }

    private groupsOf(user: any): string[] {
        const groups = user?.groups ?? user?.roles ?? [];
        if (Array.isArray(groups)) {
            return groups.map(String);
        }
        return String(groups || '').split(/[\s,]+/).filter(Boolean);
    }

    /** Whether the authenticated user/token may perform a resource action. */
    canAccess(
        user: any,
        resource: Parameters<typeof hasAdminPermission>[1],
        action: Parameters<typeof hasAdminPermission>[2],
        workspace?: string
    ): boolean {
        if (user?.tokenWorkspace && workspace && user.tokenWorkspace !== workspace) {
            return false;
        }
        if (Array.isArray(user?.tokenScopes)) {
            return hasAdminPermission(user.tokenScopes, resource, action);
        }
        if (!this.options.rbac?.enabled) {
            return true;
        }
        return hasAdminPermission(adminPermissions(user, this.options.rbac), resource, action);
    }

    /**
     * Fixed-window login/callback throttle per client IP. Throws 429 when the
     * budget is exhausted; callers should never reach the IdP on that path.
     */
    checkLoginRate(request: HttpRequestMessage): void {
        if (this.options.loginRateLimit === false) {
            return;
        }
        const limit = Math.max(1, this.options.loginRateLimit?.limit ?? 20);
        const windowMs = Math.max(1000, this.options.loginRateLimit?.windowMs ?? 60_000);
        const key = this.clientIp(request);
        const now = Date.now();
        const current = this.loginAttempts.get(key);
        if (!current || current.resetAt <= now) {
            this.loginAttempts.set(key, { count: 1, resetAt: now + windowMs });
            this.pruneLoginAttempts(now);
            return;
        }
        current.count += 1;
        if (current.count > limit) {
            throw Object.assign(new Error('Too many login attempts'), {
                statusCode: 429,
                statusMessage: 'Too Many Requests',
                expose: true
            });
        }
    }

    /** True when the request authenticates with an Authorization: Bearer token. */
    usesBearer(request: HttpRequestMessage): boolean {
        const header = this.header(request, 'authorization');
        return !!header && /^Bearer\s+/i.test(header);
    }

    /**
     * Create/refresh the double-submit CSRF cookie for cookie-authenticated
     * browsers. The cookie is readable by JS by design; the server compares it
     * with the `x-csrf-token` header on mutations.
     */
    ensureCsrfCookie(request: HttpRequestMessage): void {
        if (!this.enabled || this.usesBearer(request)) {
            return;
        }
        if (this.getCookie(request, GATEWAY_ADMIN_CSRF_COOKIE)) {
            return;
        }
        const token = crypto.randomBytes(24).toString('base64url');
        this.setCookie(request, GATEWAY_ADMIN_CSRF_COOKIE, token, {
            path: '/',
            maxAge: Math.floor((this.options.sessionTtlMs ?? 8 * 60 * 60 * 1000) / 1000),
            httpOnly: false,
            sameSite: 'Lax',
            secure: this.secure(request)
        });
    }

    /** Verify the double-submit CSRF token (constant-time comparison). */
    validateCsrf(request: HttpRequestMessage): boolean {
        const header = this.header(request, GATEWAY_ADMIN_CSRF_HEADER);
        const cookie = this.getCookie(request, GATEWAY_ADMIN_CSRF_COOKIE);
        if (!header || !cookie || header.length !== cookie.length) {
            return false;
        }
        return crypto.timingSafeEqual(Buffer.from(header), Buffer.from(cookie));
    }

    /**
     * Reject cross-origin state-changing API calls when the browser supplies an
     * `Origin` header. Requests without Origin (CLI/curl/tests) are allowed;
     * `allowedOrigins` covers reverse-proxy/alternate-host deployments.
     */
    isSameOrigin(request: HttpRequestMessage): boolean {
        const origin = this.header(request, 'origin');
        if (!origin) {
            return true;
        }
        const allowed = this.options.allowedOrigins ?? [];
        if (allowed.includes(origin)) {
            return true;
        }
        try {
            const parsed = new URL(origin);
            const host = this.header(request, 'x-forwarded-host') || this.header(request, 'host');
            const proto = this.header(request, 'x-forwarded-proto') || (this.secure(request) ? 'https' : 'http');
            return !!host && parsed.host === host && parsed.protocol === `${proto.split(',')[0].trim()}:`;
        } catch {
            return false;
        }
    }

    private resolveRedirectUri(request: HttpRequestMessage): string {
        if (this.options.redirectUri) {
            return this.options.redirectUri;
        }
        const host = this.header(request, 'x-forwarded-host') || this.header(request, 'host') || 'localhost';
        const proto = this.header(request, 'x-forwarded-proto') || (this.secure(request) ? 'https' : 'http');
        return `${proto}://${host}${this.callbackPath}`;
    }

    private clientIp(request: HttpRequestMessage): string {
        if (this.options.trustProxy) {
            const forwarded = this.header(request, 'x-forwarded-for');
            if (forwarded) {
                return forwarded.split(',')[0].trim();
            }
        }
        return String((request.socket as any)?.remoteAddress || 'unknown');
    }

    private pruneLoginAttempts(now: number): void {
        if (this.loginAttempts.size < 1000) {
            return;
        }
        for (const [key, entry] of this.loginAttempts) {
            if (entry.resetAt <= now) {
                this.loginAttempts.delete(key);
            }
        }
    }

    private getCookie(request: HttpRequestMessage, name: string): string | undefined {
        return request.cookies?.get(name);
    }

    private setCookie(request: HttpRequestMessage, name: string, value: string, options: Record<string, any>): void {
        request.cookies?.set(name, value, options as any);
    }

    private header(request: HttpRequestMessage, name: string): string | undefined {
        const value = request.headers?.[name];
        return Array.isArray(value) ? value[0] : value;
    }

    private bearerToken(request: HttpRequestMessage): string | undefined {
        const header = this.header(request, 'authorization');
        return header && /^Bearer\s+/i.test(header) ? header.replace(/^Bearer\s+/i, '').trim() : undefined;
    }

    private secure(request: HttpRequestMessage): boolean {
        if (this.options.secureCookies !== undefined) {
            return this.options.secureCookies;
        }
        const proto = this.header(request, 'x-forwarded-proto');
        if (proto) {
            return proto.split(',')[0].trim() === 'https';
        }
        return !!(request.socket as any)?.encrypted;
    }
}

/**
 * Protects admin API calls and implements login/callback/logout routes.
 */
@Injectable()
export class GatewayAdminAuthInterceptor implements RequestInterceptor<HttpRequestMessage, any, RequestContext> {
    constructor(private auth: GatewayAdminAuthService) { }

    intercept(
        input: HttpRequestMessage,
        next: RequestHandler<HttpRequestMessage, any, RequestContext>,
        context: RequestContext
    ): Observable<any> {
        const path = String(input.url || '').split('?')[0] || '/';
        const method = String((input as { method?: string }).method || 'GET').toUpperCase();
        if ((method === 'GET' || method === 'HEAD') && this.auth.isUiEntry(path)) {
            if (!this.auth.enabled) {
                return this.writeUiEntry(context, undefined)
                    ? EMPTY
                    : next.handle(input, context);
            }
            return from(this.auth.authenticate(context)).pipe(mergeMap(user => {
                if (!user) {
                    this.redirectToLogin(context);
                    return EMPTY;
                }
                this.auth.ensureCsrfCookie(input);
                return this.writeUiEntry(context, user)
                    ? EMPTY
                    : next.handle(input, context);
            }));
        }
        if (!this.auth.enabled) {
            // No sign-in is required, but the login/logout routes should still
            // land on the console instead of a JSON 404 (the login page is
            // reachable even when auth is disabled).
            if (path === this.auth.loginPath || path === this.auth.logoutPath) {
                context.get(RestfulRequestAdapter)?.redirect(this.auth.defaultReturnTo);
                this.finishRedirect(context);
                return EMPTY;
            }
            return next.handle(input, context);
        }
        if (path === this.auth.loginPath) {
            this.auth.checkLoginRate(input);
            return from(this.auth.login(context)).pipe(mergeMap(() => {
                this.finishRedirect(context);
                return EMPTY;
            }));
        }
        if (path === this.auth.callbackPath) {
            this.auth.checkLoginRate(input);
            return from(this.auth.callback(context)).pipe(mergeMap(() => {
                this.finishRedirect(context);
                return EMPTY;
            }));
        }
        if (path === this.auth.logoutPath) {
            this.auth.logout(context);
            this.finishRedirect(context);
            return EMPTY;
        }
        if (!path.startsWith(this.auth.apiPrefix)) {
            return next.handle(input, context);
        }
        if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && !this.auth.isSameOrigin(input)) {
            throw new ForbiddenException('Cross-origin admin mutation is not allowed');
        }
        return from(this.auth.authenticate(context)).pipe(
            mergeMap(user => {
                if (!user) {
                    throw new UnauthorizedException('Sign in is required for the gateway admin', 401);
                }
                if (method === 'GET' || method === 'HEAD') {
                    this.auth.ensureCsrfCookie(input);
                } else if (method !== 'OPTIONS' && !this.auth.usesBearer(input) && !this.auth.validateCsrf(input)) {
                    throw new ForbiddenException('Invalid CSRF token');
                }
                const permission = permissionForAdminRequest(path, method);
                const canAccess = (this.auth as any).canAccess;
                const workspaceHeader = 'x-tsdi-workspace';
                const rawWorkspace = input.headers?.[workspaceHeader];
                const workspace = (Array.isArray(rawWorkspace) ? rawWorkspace[0] : rawWorkspace) || (user as any)?.tokenWorkspace;
                if (typeof canAccess === 'function'
                    && !canAccess.call(this.auth, user, permission.resource, permission.action, workspace)) {
                    throw new ForbiddenException(
                        `Missing permission ${permission.resource}:${permission.action}`
                    );
                }
                return next.handle(input, context);
            })
        );
    }

    private finishRedirect(context: RequestContext): void {
        const adapter = context.get(RestfulRequestAdapter);
        adapter?.sendResponse('');
    }

    /** Respond with the built index.html plus the bootstrapped session user. */
    private writeUiEntry(context: RequestContext, user: { sub?: string; email?: string; name?: string; groups?: string[] } | undefined): boolean {
        const html = this.auth.renderUiEntry(user);
        if (html === undefined) {
            return false;
        }
        const adapter = context.get(RestfulRequestAdapter);
        if (!adapter) {
            return false;
        }
        adapter.setStatus(200);
        adapter.setHeader('content-type', 'text/html; charset=utf-8');
        adapter.setHeader('cache-control', 'no-store');
        adapter.setPayload(html);
        adapter.sendResponse(html);
        return true;
    }

    /** Redirect a missing token/user to the browser login page. */
    private redirectToLogin(context: RequestContext): void {
        const adapter = context.get(RestfulRequestAdapter);
        if (!adapter) {
            return;
        }
        const redirect = encodeURIComponent(this.auth.defaultReturnTo);
        adapter.setStatus(302);
        adapter.setHeader('location', `${this.auth.loginPageUrl}?redirect=${redirect}`);
        adapter.setPayload('');
        adapter.sendResponse('');
    }

    private writeJson(context: RequestContext, status: number, body: any): void {
        const adapter = context.get(RestfulRequestAdapter) as any;
        if (!adapter) {
            return;
        }
        adapter.setStatus(status);
        adapter.setHeader('content-type', 'application/json');
        adapter.setPayload(body);
        adapter.sendResponse(body);
    }
}

/**
 * Register OIDC protection for the microservice admin.
 */
export function useGatewayAdminAuth(
    options: GatewayAdminAuthOptions
): ServiceFeatureFn<ServiceFeatureKind.Interceptors> {
    return (config) => makeServiceFeature(
        ServiceFeatureKind.Interceptors,
        [
            { provide: GATEWAY_ADMIN_AUTH_OPTIONS, useValue: options },
            {
                provide: GATEWAY_LOCAL_PATHS,
                useValue: [
                    options.apiPrefix ?? '/api/gateway-admin',
                    ...(options.uiPrefix && options.uiPrefix !== '/' ? [options.uiPrefix] : [])
                ],
                multi: true
            } as any,
            JWTService,
            GatewayAdminAuthService,
            GatewayAdminAuthInterceptor,
            {
                provide: getServiceInterceptorsToken(config),
                useExisting: GatewayAdminAuthInterceptor,
                multi: true,
                multiOrder: -350
            } as any
        ],
        config
    );
}
