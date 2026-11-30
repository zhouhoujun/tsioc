import { GatewayConfigDiff, GatewayRouteOptions } from '@tsdi/gateway';

export interface GatewayAdminRuleCondition {
    field?: string;
    name?: string;
    operator?: string;
    value?: unknown;
}

export interface GatewayAdminRuleSummary {
    id?: string;
    name?: string;
    priority?: number;
    when?: GatewayAdminRuleCondition[];
    action?: { type?: string };
}

export interface GatewayAdminApiState {
    routes?: GatewayRouteOptions[];
    rules?: GatewayAdminRuleSummary[];
    services?: string[];
    dynamic?: { routes?: unknown[]; rules?: unknown[] };
    version?: number;
    auth?: { enabled: boolean; mode: 'none' | 'oidc' | 'oauth2' | 'service' };
    /** Whether scoped admin token management is available. */
    tokensEnabled?: boolean;
}

export interface GatewayAdminConfigEntry {
    version: number;
    timestamp: string;
    source?: string;
    actor?: string;
    diff?: GatewayConfigDiff;
}

export interface GatewayAdminServiceSummary {
    name: string;
    routes: number;
    enabled: number;
}

export interface GatewayAdminServiceEndpoint {
    id: string;
    address: string;
    protocol?: string;
    port?: number;
    status?: string;
    weight?: number;
    version?: string;
    tags?: string[];
}

export interface GatewayAdminServiceDetail {
    name: string;
    endpoints: GatewayAdminServiceEndpoint[];
}

export interface GatewayAdminAuditEntry {
    timestamp: string;
    action: string;
    target?: string;
    details?: Record<string, any>;
}

export interface GatewayAdminTokenSummary {
    id: string;
    name: string;
    scopes: string[];
    createdAt: string;
    expiresAt?: string;
    lastUsedAt?: string;
}

export interface GatewayAdminTokenCreated {
    token: string;
    record: GatewayAdminTokenSummary;
}

export interface GatewayAdminWorkspaceSummary {
    workspace: string;
    routes: number;
    rules: number;
    quota?: {
        maxRoutes?: number;
        rateLimit?: { limit?: number; windowMs?: number };
    };
}

export interface GatewayAdminConfigEvent {
    timestamp: string;
    type: 'apply' | 'ack' | 'nack' | 'load' | 'reload';
    version: number;
    replicaId?: string;
    source?: string;
    actor?: string;
    error?: string;
}
