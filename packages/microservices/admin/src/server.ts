import * as fs from 'node:fs';
import * as path from 'node:path';
import { Application, ApplicationContext } from '@tsdi/core';
import { Module, Type } from '@tsdi/ioc';
import { LoggerModule } from '@tsdi/logger';
import { Controller, Get, RedirectResult, provideService, useCookie, useJson, useRouter } from '@tsdi/service';
import { useHttpTransport } from '@tsdi/http-microservice';
import { FileGatewayConfigStore, GatewayConfigStore, GatewayRouteOptions, useGateway } from '@tsdi/gateway';
import { InMemoryWorkflowDefinitionStore } from '@tsdi/activities';
import { FileWorkflowDefinitionStore } from './rule-store';
import { FileGatewayAdminAuditStore, GATEWAY_ADMIN_AUDIT_STORE } from './audit-store';
import { FileGatewayAdminTokenStore, GATEWAY_ADMIN_TOKEN_STORE } from './token-store';
import { useGatewayAdminSecurity } from './security';
import { GatewayAdminController, GATEWAY_RULES_STORE, useGatewayAdminUi } from './controller';
import { GatewayAdminAuthOptions, useGatewayAdminAuth, validateGatewayAdminAuth } from './auth';
import { GatewayAdminOidcServiceOptions } from './oidc-service';

export interface GatewayAdminServerOptions {
    /** HTTP listen host. Default `127.0.0.1`. */
    host?: string;
    /** HTTP listen port. Default `4318`. */
    port?: number;
    /** Static UI URL prefix. Default `/admin`. */
    prefix?: string;
    /** Built UI directory. Defaults to the nearest `web/` containing index.html. */
    uiRoot?: string | false;
    /** Initial routes shown/applied by the console. Default empty. */
    routes?: GatewayRouteOptions[];
    /** Optional login protection for the admin API/UI. */
    auth?: GatewayAdminAuthOptions | false;
    /** Optional child-process launch config for the separate oidc-auth service. */
    oidcService?: GatewayAdminOidcServiceOptions;
    /** Durable config store. When set, admin writes survive restarts. */
    configStore?: GatewayConfigStore;
    /** Convenience: persist config to this JSON file (ignored when `configStore` is set). */
    stateFile?: string;
    /** Persist visual rule workflows to this JSON file. Defaults next to `stateFile`. */
    rulesFile?: string;
    /** Persist admin audit entries to this JSONL file. Defaults next to `stateFile`. */
    auditFile?: string;
    /** Persist scoped admin tokens (hashed) to this JSON file. Defaults next to `stateFile`. */
    tokensFile?: string;
    /** Application base directory used for module resolution. */
    baseURL?: string;
}

export const DEFAULT_GATEWAY_ADMIN_PORT = 4318;
export const DEFAULT_GATEWAY_ADMIN_HOST = '127.0.0.1';
export const DEFAULT_GATEWAY_ADMIN_PREFIX = '/admin';

function createRootRedirectController(prefix: string): Type<any> {
    const location = prefix.endsWith('/') ? prefix : `${prefix}/`;
    @Controller('/')
    class GatewayAdminRootController {
        @Get('/')
        index() {
            return new RedirectResult(location);
        }
    }
    return GatewayAdminRootController;
}

/**
 * Resolve the built browser bundle directory.
 *
 * Source checkout: `npm start` runs from the package root (`./web`).
 * Compiled package: the caller can pass `--ui-root`; otherwise we still try the
 * current working directory and nearby package layouts.
 */
export function resolveGatewayAdminUiRoot(root?: string | false): string | undefined {
    if (root === false) {
        return undefined;
    }
    if (root) {
        return path.resolve(root);
    }
    const candidates = [
        path.resolve(process.cwd(), 'web'),
        path.resolve(__dirname, 'web'),
        path.resolve(__dirname, '../web'),
        path.resolve(__dirname, '../../microservices/admin/web')
    ];
    return candidates.find(dir => fs.existsSync(path.join(dir, 'index.html')));
}

/**
 * Build a standalone module serving the admin API and browser UI.
 *
 * Embed this module in a real gateway process if route/rule changes must affect
 * that gateway. The standalone module owns its own `GatewayRuntime`, so it is
 * useful as a console/config service and for local preview.
 */
export function createGatewayAdminServerModule(options: GatewayAdminServerOptions = {}): Type<any> {
    validateGatewayAdminAuth(options.auth);
    const host = options.host ?? DEFAULT_GATEWAY_ADMIN_HOST;
    const port = options.port ?? DEFAULT_GATEWAY_ADMIN_PORT;
    const prefix = options.prefix ?? DEFAULT_GATEWAY_ADMIN_PREFIX;
    const uiRoot = resolveGatewayAdminUiRoot(options.uiRoot);
    const adminApiPrefix = options.auth && options.auth.apiPrefix ? options.auth.apiPrefix : '/api/gateway-admin';
    const configStore = options.configStore
        ?? (options.stateFile ? new FileGatewayConfigStore(path.resolve(options.stateFile)) : undefined);
    const rulesFile = options.rulesFile
        ?? (options.stateFile ? `${path.resolve(options.stateFile)}.rules.json` : undefined);
    const auditFile = options.auditFile
        ?? (options.stateFile ? `${path.resolve(options.stateFile)}.audit.jsonl` : undefined);
    const tokensFile = options.tokensFile
        ?? (options.stateFile ? `${path.resolve(options.stateFile)}.tokens.json` : undefined);
    const ruleStore = rulesFile
        ? new FileWorkflowDefinitionStore(path.resolve(rulesFile))
        : new InMemoryWorkflowDefinitionStore();
    const auditStore = auditFile ? new FileGatewayAdminAuditStore(path.resolve(auditFile)) : undefined;
    const tokenStore = tokensFile ? new FileGatewayAdminTokenStore(path.resolve(tokensFile)) : undefined;
    const features: any[] = [
        useRouter(),
        useJson(),
        useCookie(),
        useGatewayAdminSecurity(),
        useGateway({
            routes: options.routes ?? [],
            ...(configStore ? { configStore } : {}),
            // A broad user route such as `/api` must not swallow the admin
            // API/UI; otherwise the upstream's auth (401/403) is returned.
            excludePaths: [adminApiPrefix, prefix]
        })
    ];
    const auth = options.auth && options.auth.mode && options.auth.mode !== 'none'
        ? options.auth
        : undefined;
    if (uiRoot) {
        features.push(useGatewayAdminUi({ root: uiRoot, prefix }));
    }
    features.push(useHttpTransport({
        listenOpts: { host, port },
        asDefault: true
    }));
    if (auth || uiRoot) {
        // Register last: the interceptor list is ordered by `multiOrder`
        // insertion index, so a negative order now lands before the static
        // content interceptor and can gate the HTML entry.
        const authOptions: GatewayAdminAuthOptions = {
            ...(auth ?? { mode: 'none' }),
            uiPrefix: auth?.uiPrefix ?? prefix,
            uiIndexFile: auth?.uiIndexFile ?? (uiRoot ? path.join(uiRoot, 'index.html') : undefined),
            loginPageUrl: auth?.loginPageUrl ?? `${prefix}/login.html`,
            defaultReturnTo: auth?.defaultReturnTo ?? `${prefix}/`
        };
        features.push(useGatewayAdminAuth(authOptions));
    }
    const controllers: Type<any>[] = [GatewayAdminController];
    if (uiRoot) {
        controllers.push(createRootRedirectController(prefix));
    }

    @Module({
        imports: [LoggerModule],
        declarations: controllers,
        providers: [
            { provide: GATEWAY_RULES_STORE, useValue: ruleStore },
            ...(auditStore ? [{ provide: GATEWAY_ADMIN_AUDIT_STORE, useValue: auditStore }] : []),
            ...(tokenStore ? [{ provide: GATEWAY_ADMIN_TOKEN_STORE, useValue: tokenStore }] : []),
            provideService(...features)
        ]
    })
    class GatewayAdminServerModule { }

    return GatewayAdminServerModule;
}

/**
 * Start the standalone visual microservice admin service.
 */
export function startGatewayAdminServer(options: GatewayAdminServerOptions = {}): Promise<ApplicationContext> {
    return Application.run(createGatewayAdminServerModule(options), options.baseURL
        ? { baseURL: options.baseURL }
        : undefined);
}
