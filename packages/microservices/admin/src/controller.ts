import { Inject, Injectable, Optional, token } from '@tsdi/ioc';
import { BadRequestException, NotFoundException } from '@tsdi/common';
import { Logger } from '@tsdi/logger';
import { Controller, Delete, Get, Post, Put, RequestBody, RequestHeader, RequestPath, ServiceFeatureFn, ServiceFeatureKind, useStatics, Router, ROUTERS, MESSAGE_ROUTERS, SERVICE_CAPABILITIES, TransportCapabilityReport } from '@tsdi/service';
import { GatewayConfigApplyResult, GatewayConfigService, GatewayInterceptor, GatewayMatchPreviewRequest, GatewayOptions, GatewayRouteOptions, GatewayRuleOptions, GatewayRuntime, GATEWAY_LOCAL_PATHS, GATEWAY_OPTIONS, redactGatewaySecrets } from '@tsdi/gateway';
import {
    InMemoryWorkflowDefinitionStore,
    VisualWorkflowDefinition,
    WorkflowDefinitionStore
} from '@tsdi/activities';
import { ServiceDiscovery } from '@tsdi/discovery';
import { compileGatewayRules } from './rules';
import { mergeRedactedRouteSecrets, mergeRedactedRuleDefinition } from './secrets';
import { GATEWAY_ADMIN_AUDIT_STORE, GatewayAdminAuditStore } from './audit-store';
import { GATEWAY_ADMIN_TOKEN_STORE, GatewayAdminTokenStore } from './token-store';
import { GATEWAY_ADMIN_AUTH_OPTIONS, GatewayAdminAuthOptions } from './auth';

/**
 * Store used for visual gateway rule documents. Defaults to an in-memory store;
 * hosts can override it with a persistent implementation.
 */
export const GATEWAY_RULES_STORE = token<WorkflowDefinitionStore>('GATEWAY_RULES_STORE');

export type GatewayDoctorCheckStatus = 'ok' | 'warn';

export interface GatewayDoctorCheck {
    id: string;
    status: GatewayDoctorCheckStatus;
    message: string;
}

export interface GatewayAdminAuditEntry {
    timestamp: string;
    action: string;
    target?: string;
    details?: Record<string, any>;
}

export interface GatewayDoctorCapability {
    name: string;
    delivery: string;
    consumerIdempotency: boolean;
    ordering: string;
    warnings: string[];
}

export interface GatewayDoctorReport {
    status: GatewayDoctorCheckStatus;
    version: number;
    generatedAt: string;
    routes: number;
    services: string[];
    openCircuits: number;
    alerts: number;
    checks: GatewayDoctorCheck[];
    capabilities: GatewayDoctorCapability[];
}

export interface AdminServiceRouteTable {
    transport: string | number | null;
    revision?: number;
    routes: Array<{ path: string; method?: string | string[]; pattern?: any }>;
    conflicts?: Array<{ path: string; method: string }>;
}

export interface GatewayAdminState {
    routes: GatewayRouteOptions[];
    rules: GatewayRuleOptions[];
    services: string[];
    dynamic: Partial<GatewayOptions>;
    version?: number;
    auth: {
        enabled: boolean;
        mode: 'none' | 'oidc' | 'oauth2' | 'service';
    };
    /** Whether scoped admin token management is available. */
    tokensEnabled: boolean;
}

function uniqueServices(routes: GatewayRouteOptions[], rules: GatewayRuleOptions[]): string[] {
    const services = new Set<string>();
    routes.forEach(route => route.service && services.add(route.service));
    rules.forEach(rule => rule.action?.service && services.add(rule.action.service));
    return Array.from(services).sort();
}

/**
 * HTTP API for the visual microservice admin console.
 *
 * Mount this controller inside the gateway process so applying rules updates
 * the live `GatewayRuntime` immediately.
 */
@Controller('/api/gateway-admin')
@Injectable()
export class GatewayAdminController {
    constructor(
        private runtime: GatewayRuntime,
        @Inject(GATEWAY_OPTIONS, { nullable: true }) private options?: GatewayOptions,
        @Inject(GATEWAY_RULES_STORE, { nullable: true }) private store?: WorkflowDefinitionStore,
        @Inject(GATEWAY_ADMIN_AUTH_OPTIONS, { nullable: true }) private authOptions?: GatewayAdminAuthOptions,
        @Inject(GatewayInterceptor, { nullable: true }) private gateway?: GatewayInterceptor,
        @Inject(ServiceDiscovery, { nullable: true }) private discovery?: ServiceDiscovery,
        @Inject(GatewayConfigService, { nullable: true }) private configService?: GatewayConfigService,
        @Inject(ROUTERS, { nullable: true }) private routers?: Router[],
        @Inject(MESSAGE_ROUTERS, { nullable: true }) private messageRouters?: Router[],
        @Inject(SERVICE_CAPABILITIES, { nullable: true }) private serviceCapabilities?: TransportCapabilityReport[],
        @Inject(Logger, { nullable: true }) private logger?: Logger | null,
        @Inject(GATEWAY_ADMIN_AUDIT_STORE, { nullable: true }) private auditStore?: GatewayAdminAuditStore | null,
        @Inject(GATEWAY_ADMIN_TOKEN_STORE, { nullable: true }) private tokenStore?: GatewayAdminTokenStore | null
    ) {
        this.store = store ?? new InMemoryWorkflowDefinitionStore();
        // Start loading the durable snapshot immediately so the first admin
        // request usually sees live data; the lifecycle performs the same
        // idempotent load for hosts without the admin controller.
        void this.configService?.ready().catch(error => {
            this.logger?.error?.('gateway.admin.config.ready.failed', {
                error: (error as Error)?.message
            });
        });
    }

    private auditEntries: GatewayAdminAuditEntry[] = [];

    private audit(action: string, target?: string, details?: Record<string, any>): void {
        const entry: GatewayAdminAuditEntry = {
            timestamp: new Date().toISOString(),
            action,
            target,
            details
        };
        this.auditEntries.push(entry);
        if (this.auditEntries.length > 200) {
            this.auditEntries.splice(0, this.auditEntries.length - 200);
        }
        if (this.auditStore) {
            Promise.resolve(this.auditStore.append(entry)).catch(error => {
                this.logger?.error?.('gateway.admin.audit.persist.failed', {
                    action: entry.action,
                    error: (error as Error)?.message
                });
            });
        }
        this.logger?.info?.('gateway.admin.audit', entry);
    }

    @Get('/')
    state(@Optional() @RequestHeader('x-tsdi-workspace') workspace?: string): GatewayAdminState {
        return this.snapshot(workspace);
    }

    @Get('/state')
    getState(@Optional() @RequestHeader('x-tsdi-workspace') workspace?: string): GatewayAdminState {
        return this.snapshot(workspace);
    }

    /** Recent admin mutations (newest first) for operations/audit. */
    @Get('/audit')
    getAudit(): GatewayAdminAuditEntry[] {
        return redactGatewaySecrets(this.auditEntries.slice().reverse());
    }

    /** Durable audit history (survives restarts), newest first. */
    @Get('/audit/history')
    async getAuditHistory(): Promise<GatewayAdminAuditEntry[]> {
        const entries = this.auditStore
            ? await this.auditStore.list(200)
            : this.auditEntries.slice().reverse();
        return redactGatewaySecrets(entries);
    }

    /** Discovered services and their endpoints for the admin overview. */
    @Get('/services')
    async serviceDetails() {
        const routes = this.runtime.getRoutes(this.options?.routes ?? []);
        const rules = this.runtime.getRules(this.options?.rules ?? []);
        const names = uniqueServices(routes, rules);
        if (!this.discovery) {
            return names.map(name => ({ name, endpoints: [] }));
        }
        return Promise.all(names.map(async name => {
            const endpoints = await this.discovery!.discover(name).catch(() => []);
            return {
                name,
                endpoints: endpoints.map(endpoint => ({
                    id: endpoint.id,
                    address: endpoint.address,
                    protocol: endpoint.protocol,
                    port: endpoint.port,
                    status: endpoint.status,
                    weight: endpoint.weight,
                    version: endpoint.version,
                    tags: endpoint.tags
                }))
            };
        }));
    }

    /**
     * Service-router tables (REST + message transports) for diagnostics.
     * Consumes the router `snapshot()`/`revision`/`conflicts` APIs.
     */
    @Get('/service-routes')
    serviceRouteTables(): AdminServiceRouteTable[] {
        const routers = [...(this.routers ?? []), ...(this.messageRouters ?? [])];
        return routers.map(router => {
            const snapshot = (router as any).snapshot?.();
            const routes = snapshot?.routes ?? router.routes ?? [];
            return {
                transport: router.transport ?? null,
                revision: snapshot?.revision,
                routes: routes.map((route: any) => ({
                    path: route.path,
                    method: route.method,
                    pattern: route.pattern instanceof RegExp ? String(route.pattern) : route.pattern
                })),
                conflicts: snapshot?.conflicts?.map((conflict: any) => ({
                    path: conflict.path,
                    method: conflict.method
                }))
            };
        });
    }

    /** Runtime counters for the admin overview. */
    @Get('/diagnostics')
    diagnostics() {
        return this.runtime.snapshot();
    }

    /**
     * Startup/ops health summary for `curl /api/gateway-admin/doctor`.
     *
     * Reports configuration gaps that do not crash the gateway but usually
     * mean traffic is silently falling through (no routes, no discovery,
     * open circuits, active SLO alerts).
     */
    @Get('/doctor')
    async doctor(): Promise<GatewayDoctorReport> {
        await this.configService?.ready();
        const snapshot = await this.runtime.snapshot();
        const routes = this.runtime.getRoutes(this.options?.routes ?? []);
        const rules = this.runtime.getRules(this.options?.rules ?? []);
        const services = uniqueServices(routes, rules);
        const openCircuits = snapshot.circuits.filter(circuit => circuit.open).length;
        const checks: GatewayDoctorCheck[] = [
            {
                id: 'routes',
                status: routes.length ? 'ok' : 'warn',
                message: routes.length ? `${routes.length} route(s) configured` : 'no routes configured'
            },
            {
                id: 'discovery',
                status: !services.length || this.discovery ? 'ok' : 'warn',
                message: !services.length
                    ? 'no downstream services'
                    : this.discovery ? 'discovery provider configured' : 'no discovery provider for configured services'
            },
            {
                id: 'circuits',
                status: openCircuits ? 'warn' : 'ok',
                message: openCircuits ? `${openCircuits} circuit(s) open` : 'no open circuits'
            },
            {
                id: 'slo',
                status: snapshot.alerts.length ? 'warn' : 'ok',
                message: snapshot.alerts.length ? `${snapshot.alerts.length} SLO alert(s)` : 'no active SLO alerts'
            }
        ];
        return {
            status: checks.some(check => check.status === 'warn') ? 'warn' : 'ok',
            version: this.configService?.getVersion() ?? this.runtime.configRevision,
            capabilities: (this.serviceCapabilities ?? []).map(report => ({
                name: report.capabilities.name,
                delivery: report.capabilities.delivery,
                consumerIdempotency: report.capabilities.consumerIdempotency,
                ordering: report.capabilities.ordering,
                warnings: report.warnings
            })),
            generatedAt: new Date().toISOString(),
            routes: routes.length,
            services,
            openCircuits,
            alerts: snapshot.alerts.length,
            checks
        };
    }

    @Put('/routes')
    updateRoutes(
        @RequestBody() body: { routes?: GatewayRouteOptions[]; expectedVersion?: number; mergeRoutes?: boolean } | GatewayRouteOptions[],
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        const routes = Array.isArray(body) ? body : body?.routes;
        if (!Array.isArray(routes)) {
            throw new BadRequestException('routes array is required');
        }
        const restored = mergeRedactedRouteSecrets(
            routes,
            this.runtime.getRoutes(this.options?.routes ?? [])
        );
        if (restored.errors.length) {
            throw new BadRequestException(restored.errors.join('; '));
        }
        const nextRoutes = workspace
            ? this.mergeScopedRoutes(restored.routes, workspace)
            : restored.routes;
        const options = {
            expectedVersion: Array.isArray(body) ? undefined : body?.expectedVersion,
            mergeRoutes: Array.isArray(body) ? false : body?.mergeRoutes === true,
            source: 'admin'
        };
        const applied = this.configService
            ? this.applyConfigPatch({ routes: nextRoutes }, options)
            : (() => {
                this.runtime.setDynamicOptions({
                    ...this.runtime.getDynamicOptions(),
                    routes: nextRoutes
                });
                return undefined;
            })();
        const finish = () => {
            this.audit('routes.update', `${nextRoutes.length} route(s)`, { source: 'admin' });
            return this.snapshot();
        };
        return applied instanceof Promise ? applied.then(finish) : finish();
    }

    /** Current transactional config version and dynamic options. */
    @Get('/config')
    getConfig() {
        return {
            version: this.configService?.getVersion() ?? 0,
            options: redactGatewaySecrets(this.runtime.getDynamicOptions())
        };
    }

    /** Durable config version/readiness (no secrets). */
    @Get('/config/status')
    async getConfigStatus() {
        await this.configService?.ready();
        const lastGood = this.configService?.getLastGoodSnapshot();
        return {
            ready: this.configService?.isReady ?? true,
            hasStore: this.configService?.hasStore ?? false,
            version: this.configService?.getVersion() ?? 0,
            replicaId: this.configService?.getReplicaId(),
            replicas: await this.configService?.getReplicaAcks() ?? [],
            lastGood: lastGood ? {
                version: lastGood.version,
                hash: lastGood.hash,
                updatedAt: lastGood.updatedAt,
                source: lastGood.source,
                actor: lastGood.actor
            } : undefined
        };
    }

    /** Force a reload from the durable store. */
    @Post('/config/reload')
    async reloadConfig() {
        if (!this.configService?.hasStore) {
            throw new BadRequestException('No durable gateway config store is configured');
        }
        const loaded = await this.configService.reload();
        return { loaded, version: this.configService.getVersion() };
    }

    /** Recent config versions and their diffs. */
    @Get('/config/history')
    getConfigHistory() {
        return redactGatewaySecrets(this.configService?.getHistory() ?? []);
    }

    /** Workspace summary derived from live routes/rules and configured quotas. */
    @Get('/workspaces')
    workspaces() {
        const routes = this.runtime.getRoutes(this.options?.routes ?? []);
        const rules = this.runtime.getRules(this.options?.rules ?? []);
        const quotas = this.runtime.getOption('workspaceQuotas', this.options?.workspaceQuotas) ?? {};
        const summary = new Map<string, { workspace: string; routes: number; rules: number; quota?: any }>();
        const ensure = (workspace: string) => {
            let item = summary.get(workspace);
            if (!item) {
                item = { workspace, routes: 0, rules: 0 };
                summary.set(workspace, item);
            }
            return item;
        };
        routes.forEach(route => ensure(route.workspace ?? 'default').routes += 1);
        rules.forEach(rule => ensure(rule.workspace ?? 'default').rules += 1);
        Object.entries(quotas).forEach(([workspace, quota]) => {
            ensure(workspace).quota = quota;
        });
        return Array.from(summary.values()).sort((a, b) => a.workspace.localeCompare(b.workspace));
    }

    /** Update a workspace quota (maxRoutes / rateLimit), or remove it. */
    @Put('/workspaces/:workspace/quota')
    updateWorkspaceQuota(
        @RequestPath('workspace') workspace: string,
        @RequestBody() body: { maxRoutes?: number | null; rateLimit?: any | null | false }
    ) {
        if (!workspace || typeof workspace !== 'string') {
            throw new BadRequestException('workspace is required');
        }
        if (body?.maxRoutes != null && (!Number.isFinite(Number(body.maxRoutes)) || Number(body.maxRoutes) < 0)) {
            throw new BadRequestException('maxRoutes must be a non-negative number');
        }
        const quotas = {
            ...(this.runtime.getOption('workspaceQuotas', this.options?.workspaceQuotas) ?? {})
        } as Record<string, any>;
        const next: Record<string, any> = {
            ...(quotas[workspace] ?? {})
        };
        if (body?.maxRoutes === null) {
            delete next.maxRoutes;
        } else if (body?.maxRoutes != null) {
            next.maxRoutes = Number(body.maxRoutes);
        }
        if (body?.rateLimit === null || body?.rateLimit === false) {
            delete next.rateLimit;
        } else if (body?.rateLimit != null) {
            if (!Number.isFinite(Number(body.rateLimit.limit)) || !Number.isFinite(Number(body.rateLimit.windowMs))) {
                throw new BadRequestException('rateLimit requires numeric limit and windowMs');
            }
            next.rateLimit = {
                ...body.rateLimit,
                limit: Number(body.rateLimit.limit),
                windowMs: Number(body.rateLimit.windowMs)
            };
        }
        if (Object.keys(next).length) {
            quotas[workspace] = next;
        } else {
            delete quotas[workspace];
        }
        const applied = this.configService
            ? this.applyConfigPatch({ workspaceQuotas: quotas }, { source: 'admin' })
            : (() => {
                this.runtime.setDynamicOptions({
                    ...this.runtime.getDynamicOptions(),
                    workspaceQuotas: quotas
                });
                return undefined;
            })();
        const finish = () => {
            this.audit('workspace.quota.update', workspace);
            return { workspace, quota: quotas[workspace] };
        };
        return applied instanceof Promise ? applied.then(finish) : finish();
    }

    /** Recent apply/ACK/NACK events (newest first, in-memory per replica). */
    @Get('/config/events')
    async getConfigEvents() {
        if (!this.configService) {
            return [];
        }
        return this.configService.getStoredEvents(200);
    }

    /** Durable history (survives restarts), newest first. */
    @Get('/config/history/durable')
    async getDurableConfigHistory() {
        if (!this.configService?.hasStore) {
            return [];
        }
        await this.configService.ready();
        return redactGatewaySecrets(await this.configService.getStoredHistory());
    }

    /** Validate/apply a config patch. `dryRun` returns the diff only. */
    @Post('/config/apply')
    applyConfig(
        @RequestBody() body: {
            routes?: GatewayRouteOptions[];
            rules?: GatewayRuleOptions[];
            expectedVersion?: number;
            dryRun?: boolean;
            mergeRoutes?: boolean;
        },
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        if (!body || typeof body !== 'object') {
            throw new BadRequestException('config patch body is required');
        }
        if (!this.configService) {
            throw new BadRequestException('Transactional gateway config is unavailable in this process');
        }
        const { expectedVersion, dryRun, mergeRoutes, ...rest } = body;
        const patch = { ...rest } as typeof rest;
        if (Array.isArray(patch.routes)) {
            const restored = mergeRedactedRouteSecrets(
                patch.routes,
                this.runtime.getRoutes(this.options?.routes ?? [])
            );
            if (restored.errors.length) {
                throw new BadRequestException(restored.errors.join('; '));
            }
            patch.routes = workspace
                ? this.mergeScopedRoutes(restored.routes, workspace)
                : restored.routes;
        }
        if (workspace && Array.isArray(patch.rules)) {
            patch.rules = this.mergeScopedRules(patch.rules, workspace);
        }
        const applied = this.applyConfigPatch(patch, {
            expectedVersion,
            dryRun,
            mergeRoutes,
            source: 'admin'
        });
        const finish = (result: any) => {
            if (!dryRun) {
                this.audit('config.apply', `v${result.version}`, { source: 'admin', mergeRoutes: mergeRoutes === true });
            }
            return redactGatewaySecrets(result);
        };
        return applied instanceof Promise ? applied.then(finish) : finish(applied);
    }

    /** Roll back to a historical version as a new version. */
    @Post('/config/rollback')
    rollbackConfig(@RequestBody() body: { version: number; expectedVersion?: number }) {
        if (!body || typeof body.version !== 'number') {
            throw new BadRequestException('version is required');
        }
        if (!this.configService) {
            throw new BadRequestException('Transactional gateway config is unavailable in this process');
        }
        const applied = this.configService.hasStore
            ? this.configService.rollbackPersistent(body.version, {
                expectedVersion: body.expectedVersion,
                source: 'admin'
            })
            : this.configService.rollback(body.version, {
                expectedVersion: body.expectedVersion,
                source: 'admin'
            });
        const finish = (result: any) => {
            this.audit('config.rollback', `v${body.version}`, { source: 'admin', version: result.version });
            return redactGatewaySecrets(result);
        };
        return applied instanceof Promise ? applied.then(finish) : finish(applied);
    }

    /** Current drain state and in-flight request count. */
    @Get('/drain')
    drainStatus() {
        return {
            draining: this.runtime.isDraining,
            inFlightRequests: this.runtime.activeRequestCount
        };
    }

    /**
     * Stop accepting new gateway traffic (503 + connection: close) and wait for
     * in-flight requests to finish, or resume accepting traffic.
     */
    @Post('/drain')
    async drain(@RequestBody() body: { enabled?: boolean; timeoutMs?: number }) {
        const enabled = body?.enabled !== false;
        this.runtime.setDraining(enabled);
        let idle: boolean | undefined;
        if (enabled) {
            idle = await this.runtime.waitForIdle(
                Math.min(Math.max(Number(body?.timeoutMs) || 30_000, 0), 300_000)
            );
        }
        this.audit('gateway.drain', enabled ? 'on' : 'off', {
            inFlightRequests: this.runtime.activeRequestCount
        });
        return {
            draining: this.runtime.isDraining,
            inFlightRequests: this.runtime.activeRequestCount,
            idle
        };
    }

    /** Purge cached responses for one route path, or the whole cache. */
    @Post('/cache/purge')
    async purgeCache(@RequestBody() body: { route?: string; all?: boolean }) {
        const all = body?.all === true;
        const route = typeof body?.route === 'string' ? body.route.trim() : undefined;
        if (!all && !route) {
            throw new BadRequestException('route or all=true is required');
        }
        if (route && !route.startsWith('/')) {
            throw new BadRequestException('route must start with /');
        }
        await this.runtime.purgeCache(all ? undefined : [route!]);
        this.audit('cache.purge', all ? 'all' : route);
        return { purged: all ? 'all' : route };
    }

    /** Reset one circuit (route/endpoint key) or all circuits. */
    @Post('/circuits/reset')
    async resetCircuits(@RequestBody() body: { routeKey?: string }) {
        const routeKey = typeof body?.routeKey === 'string' ? body.routeKey.trim() : undefined;
        await this.runtime.resetCircuits(routeKey || undefined);
        this.audit('circuits.reset', routeKey || 'all');
        return { reset: routeKey || 'all' };
    }

    /** Preview which rule/route matches a request (does not forward it). */
    @Post('/match')
    match(@RequestBody() body: GatewayMatchPreviewRequest) {
        const request = {
            method: String(body?.method || 'GET').toUpperCase(),
            path: String(body?.path || '/'),
            host: body?.host,
            headers: body?.headers
        };
        if (!this.gateway) {
            throw new BadRequestException('Gateway matching is unavailable in this process');
        }
        return this.gateway.previewMatch(request);
    }

    /** OpenAPI document generated from the compiled gateway route table. */
    @Get('/openapi')
    openapi() {
        if (!this.gateway) {
            throw new BadRequestException('Gateway matching is unavailable in this process');
        }
        return this.gateway.openApiDocument();
    }

    @Delete('/routes')
    resetRoutes(@Optional() @RequestHeader('x-tsdi-workspace') workspace?: string) {
        const resetPatch: { routes: GatewayRouteOptions[] | null } = workspace
            ? { routes: this.runtime.getRoutes(this.options?.routes ?? [])
                .filter(route => route.workspace !== workspace) }
            : { routes: null };
        const applied = this.configService
            ? this.applyConfigPatch(resetPatch as any, { source: 'admin' })
            : (() => {
                if (workspace) {
                    this.runtime.setDynamicOptions({
                        ...this.runtime.getDynamicOptions(),
                        routes: resetPatch.routes as GatewayRouteOptions[]
                    });
                    return undefined;
                }
                const dynamic = { ...this.runtime.getDynamicOptions() };
                delete dynamic.routes;
                this.runtime.setDynamicOptions(dynamic);
                return undefined;
            })();
        const finish = () => {
            this.audit('routes.reset');
            return this.snapshot();
        };
        return applied instanceof Promise ? applied.then(finish) : finish();
    }

    /** List scoped admin tokens (metadata only). */
    @Get('/tokens')
    async listTokens() {
        // Token management is optional; an absent store is an empty list
        // (the UI hides the page via state.tokensEnabled).
        if (!this.tokenStore) {
            return [];
        }
        return this.tokenStore.list();
    }

    /** Create a scoped admin token; the plaintext is returned exactly once. */
    @Post('/tokens')
    async createToken(@RequestBody() body: {
        name?: string;
        scopes?: string[];
        expiresAt?: string;
        workspace?: string;
    }) {
        if (!this.tokenStore) {
            throw new BadRequestException('Admin token store is not configured');
        }
        if (!body || !Array.isArray(body.scopes) || !body.scopes.length
            || body.scopes.some(scope => typeof scope !== 'string' || !scope.trim())) {
            throw new BadRequestException('scopes must be a non-empty string array');
        }
        let expiresAt: string | undefined;
        if (body.expiresAt != null) {
            const parsed = Date.parse(body.expiresAt);
            if (!Number.isFinite(parsed)) {
                throw new BadRequestException('expiresAt must be an ISO timestamp');
            }
            expiresAt = new Date(parsed).toISOString();
        }
        const created = await this.tokenStore.create(
            String(body.name || `token-${Date.now().toString(36)}`),
            body.scopes.map(scope => scope.trim()),
            expiresAt,
            typeof body.workspace === 'string' && body.workspace.trim() ? body.workspace.trim() : undefined
        );
        this.audit('token.create', created.record.id, { scopes: created.record.scopes });
        return created;
    }

    /** Revoke a scoped admin token. */
    @Delete('/tokens/:id')
    async revokeToken(@RequestPath('id') id: string) {
        if (!this.tokenStore) {
            throw new BadRequestException('Admin token store is not configured');
        }
        const removed = await this.tokenStore.revoke(id);
        if (!removed) {
            throw new NotFoundException(`Admin token not found: ${id}`);
        }
        this.audit('token.revoke', id);
        return { removed: true };
    }

    @Get('/rules')
    async listRules(@Optional() @RequestHeader('x-tsdi-workspace') workspace?: string) {
        const summaries = await this.store!.list();
        if (!workspace) {
            return summaries;
        }
        const filtered = [];
        for (const summary of summaries) {
            const definition = await this.store!.get(summary.id);
            const storedWorkspace = (definition as any)?.metadata?.workspace;
            if (!storedWorkspace || storedWorkspace === workspace) {
                filtered.push({ ...summary, workspace: storedWorkspace } as any);
            }
        }
        return filtered;
    }

    @Get('/rules/:id')
    async getRule(
        @RequestPath('id') id: string,
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        const definition = await this.store!.get(id);
        if (!definition) {
            throw new NotFoundException(`Gateway rule workflow not found: ${id}`);
        }
        this.assertRuleWorkspace(definition, workspace);
        return redactGatewaySecrets(definition);
    }

    @Put('/rules/:id')
    async saveRule(
        @RequestPath('id') id: string,
        @RequestBody() body: VisualWorkflowDefinition,
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        if (!body || typeof body !== 'object') {
            throw new BadRequestException('workflow definition body is required');
        }
        const existing = await this.store!.get(id);
        this.assertRuleWorkspace(existing, workspace);
        const merged = mergeRedactedRuleDefinition({ ...body, id }, existing);
        if (merged.errors.length) {
            throw new BadRequestException(merged.errors.join('; '));
        }
        const effectiveWorkspace = workspace
            ?? (existing as any)?.metadata?.workspace
            ?? (body as any)?.metadata?.workspace;
        const definition: VisualWorkflowDefinition = {
            ...merged.definition,
            metadata: {
                ...(merged.definition.metadata ?? {}),
                ...(effectiveWorkspace ? { workspace: effectiveWorkspace } : {})
            }
        };
        const compiled = compileGatewayRules(definition);
        if (compiled.errors.length) {
            throw new BadRequestException(compiled.errors.join('; '));
        }
        const summary = await this.store!.save(definition);
        await this.applyRules(compiled.rules, effectiveWorkspace);
        this.audit('rule.save', id, { rules: compiled.rules.length });
        return {
            summary,
            definition: redactGatewaySecrets(definition),
            rules: redactGatewaySecrets(compiled.rules)
        };
    }

    @Post('/rules/:id/apply')
    async applyRule(
        @RequestPath('id') id: string,
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        const definition = await this.store!.get(id);
        if (!definition) {
            throw new NotFoundException(`Gateway rule workflow not found: ${id}`);
        }
        this.assertRuleWorkspace(definition, workspace);
        const effectiveWorkspace = workspace ?? (definition as any)?.metadata?.workspace;
        return await this.compileAndApply(definition, effectiveWorkspace);
    }

    @Post('/rules/apply')
    async compileOnly(
        @RequestBody() body: VisualWorkflowDefinition,
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        if (!body || typeof body !== 'object') {
            throw new BadRequestException('workflow definition body is required');
        }
        const existing = body.id ? await this.store!.get(body.id) : undefined;
        const merged = mergeRedactedRuleDefinition(body, existing);
        if (merged.errors.length) {
            throw new BadRequestException(merged.errors.join('; '));
        }
        const compiled = compileGatewayRules(merged.definition);
        if (compiled.errors.length) {
            throw new BadRequestException(compiled.errors.join('; '));
        }
        const rules = workspace
            ? compiled.rules.map(rule => ({ ...rule, workspace }))
            : compiled.rules;
        return { rules: redactGatewaySecrets(rules) };
    }

    @Delete('/rules/:id')
    async removeRule(
        @RequestPath('id') id: string,
        @Optional() @RequestHeader('x-tsdi-workspace') workspace?: string
    ) {
        const existing = await this.store!.get(id);
        this.assertRuleWorkspace(existing, workspace);
        const removed = await this.store!.remove(id);
        if (!removed) {
            throw new NotFoundException(`Gateway rule workflow not found: ${id}`);
        }
        this.audit('rule.remove', id);
        return { removed: true };
    }

    private async compileAndApply(definition: VisualWorkflowDefinition, workspace?: string) {
        const compiled = compileGatewayRules(definition);
        if (compiled.errors.length) {
            throw new BadRequestException(compiled.errors.join('; '));
        }
        const rules = workspace
            ? compiled.rules.map(rule => ({ ...rule, workspace }))
            : compiled.rules;
        await this.applyRules(rules, workspace);
        this.audit('rule.apply', definition.id, { rules: compiled.rules.length });
        return {
            definition: redactGatewaySecrets(definition),
            rules: redactGatewaySecrets(rules)
        };
    }

    private assertRuleWorkspace(definition: VisualWorkflowDefinition | undefined, workspace?: string): void {
        const stored = (definition as any)?.metadata?.workspace;
        if (workspace && stored && stored !== workspace) {
            throw new NotFoundException('Gateway rule workflow not found in this workspace');
        }
    }

    private applyRules(rules: GatewayRuleOptions[], workspace?: string): void | Promise<void> {
        const nextRules = workspace ? this.mergeScopedRules(rules, workspace) : rules;
        if (this.configService) {
            if (this.configService.hasStore) {
                return this.configService.applyPersistent({ rules: nextRules }, { source: 'admin:rules' }).then(() => undefined);
            }
            this.configService.apply({ rules: nextRules }, { source: 'admin:rules' });
            return;
        }
        this.runtime.setDynamicOptions({
            ...this.runtime.getDynamicOptions(),
            rules: nextRules
        });
    }

    private applyConfigPatch(
        patch: Partial<GatewayOptions>,
        options: { expectedVersion?: number; dryRun?: boolean; mergeRoutes?: boolean; source?: string }
    ): GatewayConfigApplyResult | Promise<GatewayConfigApplyResult> {
        if (this.configService!.hasStore) {
            return this.configService!.applyPersistent(patch, options);
        }
        return this.configService!.apply(patch, options);
    }

    private scopedRoutes(workspace?: string): GatewayRouteOptions[] {
        const routes = this.runtime.getRoutes(this.options?.routes ?? []);
        return workspace ? routes.filter(route => !route.workspace || route.workspace === workspace) : routes;
    }

    private scopedRules(workspace?: string): GatewayRuleOptions[] {
        const rules = this.runtime.getRules(this.options?.rules ?? []);
        return workspace ? rules.filter(rule => !rule.workspace || rule.workspace === workspace) : rules;
    }

    private mergeScopedRoutes(incoming: GatewayRouteOptions[], workspace: string): GatewayRouteOptions[] {
        incoming.forEach(route => {
            if (route.workspace && route.workspace !== workspace) {
                throw new BadRequestException(`route ${route.path} belongs to workspace '${route.workspace}'`);
            }
        });
        const current = this.runtime.getRoutes(this.options?.routes ?? []);
        const others = current.filter(route => !route.workspace || route.workspace !== workspace);
        return [
            ...others,
            ...incoming.map(route => ({ ...route, workspace }))
        ];
    }

    private mergeScopedRules(incoming: GatewayRuleOptions[], workspace: string): GatewayRuleOptions[] {
        incoming.forEach(rule => {
            if (rule.workspace && rule.workspace !== workspace) {
                throw new BadRequestException(`rule ${rule.id ?? ''} belongs to workspace '${rule.workspace}'`);
            }
        });
        const current = this.runtime.getRules(this.options?.rules ?? []);
        const others = current.filter(rule => !rule.workspace || rule.workspace !== workspace);
        return [
            ...others,
            ...incoming.map(rule => ({ ...rule, workspace }))
        ];
    }

    private snapshot(workspace?: string): GatewayAdminState {
        const routes = this.scopedRoutes(workspace);
        const rules = this.scopedRules(workspace);
        return {
            routes: redactGatewaySecrets(routes),
            rules: redactGatewaySecrets(rules),
            services: uniqueServices(routes, rules),
            dynamic: redactGatewaySecrets(this.runtime.getDynamicOptions()),
            version: this.configService?.getVersion() ?? 0,
            auth: {
                enabled: this.authOptions?.mode === 'oidc' || this.authOptions?.mode === 'oauth2' || this.authOptions?.mode === 'service',
                mode: this.authOptions?.mode === 'oidc' ? 'oidc' : this.authOptions?.mode === 'oauth2' ? 'oauth2' : this.authOptions?.mode === 'service' ? 'service' : 'none'
            },
            tokensEnabled: !!this.tokenStore
        };
    }
}

export interface GatewayAdminUiOptions {
    /** Directory containing the built admin UI (index.html + assets). */
    root: string;
    /** Static URL prefix. Default `/admin`. */
    prefix?: string;
}

/**
 * Serve the built admin UI from a gateway application.
 *
 * ```ts
 * provideService(
 *   useRouter(),
 *   useJson(),
 *   useGateway({ routes }),
 *   useGatewayAdminUi({ root: path.join(__dirname, 'admin-ui') }),
 *   useHttpTransport({ listenOpts: { port: 3000 }, asDefault: true })
 * )
 * ```
 */
export function useGatewayAdminUi(options: GatewayAdminUiOptions): ServiceFeatureFn<ServiceFeatureKind.Content> {
    const prefix = (options.prefix ?? '/admin').replace(/^\/+/, '');
    const feature = useStatics({
        root: options.root,
        prefix,
        // Serve the absolute `root` as-is; inheriting the app baseURL would
        // prepend it to the absolute path and break file resolution.
        baseUrl: false,
        // Run after the auth interceptor so the HTML entry can be gated /
        // session-bootstrapped before static content is served.
        multiOrder: 1000,
        // Local admin assets change on every build; never let a browser keep
        // an older bundle graph after a rebuild.
        setHeaders: (adapter: { setHeader(name: string, value: string): void }, file: string) => {
            if (/\.(?:html|js|css)$/i.test(file)) {
                adapter.setHeader('cache-control', 'no-store');
            }
        }
    });
    return (config) => {
        const created = feature(config);
        const features = Array.isArray(created) ? created : [created];
        const localPaths = ['/api/gateway-admin'];
        if (prefix) {
            localPaths.push(`/${prefix}`);
        }
        features.forEach(item => {
            item.providers.push({
                provide: GATEWAY_LOCAL_PATHS,
                useValue: localPaths,
                multi: true
            } as any);
        });
        return created;
    };
}
