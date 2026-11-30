import { Provider, token } from '@tsdi/ioc';
import { ApiRateLimitOptions } from '@tsdi/service';
import { Pattern, Transport } from '@tsdi/common';
import { HttpAuthOptions, HmacSignatureOptions } from '@tsdi/security';
import type { GatewayRetryBudgetOptions } from './retry-budget';
import type { GatewayConfigStore } from './config.store';
import type { GatewaySecretResolver } from './secret-ref';
import type { GatewayControlPlaneOptions } from './control-plane';

export interface GatewayForwardHeadersOptions {
    /**
     * preserve inbound headers. default true.
     */
    enabled?: boolean;
    /**
     * propagate x-forwarded-* headers. default true.
     */
    proxy?: boolean;
    /**
     * remove inbound headers before forwarding.
     */
    exclude?: string[];
}

export interface GatewayRewriteOptions {
    /**
     * override path suffix or compute a rewritten path/pattern.
     */
    path?: string | ((request: any, route: GatewayRouteOptions) => string);
    /**
     * mutate downstream query payload.
     */
    query?: Record<string, string> | ((request: any) => Record<string, any>);
    /**
     * mutate downstream request body/payload.
     */
    body?: any | ((request: any) => any);
    /**
     * mutate downstream headers.
     */
    headers?: Record<string, string> | ((request: any) => Record<string, string>);
    /**
     * mutate outbound response headers.
     */
    responseHeaders?: Record<string, string> | ((payload: any, request: any) => Record<string, string>);
    /**
     * mutate outbound response body.
     */
    responseBody?: any | ((payload: any, request: any) => any);
}

export interface GatewayAccessControlOptions {
    /**
     * ip allowlist.
     */
    allowIps?: string[];
    /**
     * ip denylist.
     */
    denyIps?: string[];
}

export interface GatewayAuthorizeOptions {
    /**
     * required role names.
     */
    roles?: string[];
    /**
     * required scope names.
     */
    scopes?: string[];
    /**
     * required claim values.
     */
    claims?: Record<string, any>;
    /**
     * when true, any role/scope match is enough. default false.
     */
    matchAny?: boolean;
}

export interface GatewayApiKeyOptions {
    /**
     * api key header name. default x-api-key.
     */
    header?: string;
    /**
     * query parameter fallback.
     */
    query?: string;
    /**
     * accepted static keys.
     */
    keys: string[];
}

export interface GatewaySignatureOptions extends HmacSignatureOptions {
    /**
     * shared secret.
     */
    secret: string;
    /**
     * signature header name. default x-signature.
     */
    header?: string;
    /**
     * nonce header name for replay prevention. default x-nonce.
     */
    nonceHeader?: string;
    /**
     * timestamp header name. default x-timestamp.
     */
    timestampHeader?: string;
    /**
     * allowed timestamp skew in milliseconds.
     */
    maxSkew?: number;
    /**
     * enable replay protection using nonce cache.
     */
    preventReplay?: boolean;
}

export interface GatewayCanaryOptions {
    /**
     * route by explicit header value.
     */
    header?: {
        name: string;
        value?: string;
    };
    /**
     * traffic percentage 0-100.
     */
    percentage?: number;
    /**
     * route only to matching endpoint version.
     */
    version?: string;
    /**
     * route only to endpoints containing all tags.
     */
    tags?: string[];
    /**
     * route only to endpoints with matching metadata.
     */
    metadata?: Record<string, any>;
}

export interface GatewayLoadBalanceOptions {
    /**
     * endpoint selection strategy.
     */
    strategy?: 'random' | 'round-robin' | 'weighted' | 'weighted-round-robin' | 'consistent-hash' | 'least-connections';
    /**
     * use a request header as consistent hash key.
     */
    hashHeader?: string;
    /**
     * use a query parameter as consistent hash key.
     */
    hashQuery?: string;
    /**
     * number of additional endpoints tried after a retryable upstream failure.
     * Default 0 (no failover).
     */
    retries?: number;
    /**
     * HTTP status codes considered retryable. Default [502, 503, 504].
     */
    retryOn?: number[];
    /**
     * HTTP methods eligible for failover. Default GET/HEAD/OPTIONS.
     */
    retryMethods?: string[];
    /**
     * base backoff before the first retry in milliseconds. Default 0.
     */
    retryBackoffMs?: number;
    /**
     * maximum exponential backoff in milliseconds. Default 5000.
     */
    retryBackoffMaxMs?: number;
    /**
     * add jitter to retry backoff. Default true when backoff is enabled.
     */
    retryJitter?: boolean;
    /**
     * optional client-side retry budget. When set, retries are limited by a
     * success-relative budget to avoid retry storms during outages.
     */
    retryBudget?: GatewayRetryBudgetOptions;
    /** prefer endpoints whose `metadata.zone` matches. */
    zone?: string;
    /** fall back to all zones when the preferred zone has no endpoints. Default true. */
    zoneFallback?: boolean;
}

export interface GatewayConfigSyncOptions {
    /**
     * enable runtime config watch.
     */
    enabled?: boolean;
    /**
     * config key storing gateway options or partial gateway options.
     */
    key?: string;
    /**
     * replace full route table on update. default true.
     */
    replaceRoutes?: boolean;
    /**
     * provider style hint for config adapter.
     */
    provider?: 'default' | 'nacos' | 'apollo' | 'consul';
    /**
     * logical namespace / cluster.
     */
    namespace?: string;
    /**
     * logical config group.
     */
    group?: string;
}

export interface GatewayHealthProbeOptions {
    /**
     * enable active downstream health probing.
     */
    enabled?: boolean;
    /**
     * probe interval in milliseconds.
     */
    interval?: number;
    /**
     * unhealthy backoff duration in milliseconds.
     */
    evictFor?: number;
    /**
     * limit health probing to HTTP routes only.
     */
    httpOnly?: boolean;
}

export interface GatewayAggregateSource {
    /**
     * source response field name.
     */
    name: string;
    /**
     * target service name.
     */
    service: string;
    /**
     * source transport protocol. default route/default transport.
     */
    transport?: Transport;
    /**
     * source target url override.
     */
    targetUrl?: string;
    /**
     * source target path for http routes.
     */
    targetPath?: string;
    /**
     * source microservice pattern.
     */
    pattern?: Pattern;
    /**
     * source client alias.
     */
    clientName?: string;
    /**
     * source request timeout.
     */
    timeout?: number;
    /**
     * source path rewrite.
     */
    path?: string | ((request: any) => string);
    /**
     * source query override.
     */
    query?: Record<string, any> | ((request: any) => Record<string, any>);
    /**
     * source payload/body override.
     */
    body?: any | ((request: any) => any);
    /**
     * source request headers override.
     */
    headers?: Record<string, string> | ((request: any) => Record<string, string>);
}

export interface GatewayAggregateOptions {
    /**
     * enable request aggregation.
     */
    enabled?: boolean;
    /**
     * aggregate sources to invoke.
     */
    sources: GatewayAggregateSource[];
    /**
     * aggregate output mapper.
     */
    combine?: (results: Record<string, any>, request: any) => any;
}

export interface GatewayWebhookOptions {
    /**
     * enable webhook dispatch.
     */
    enabled?: boolean;
    /**
     * webhook target url.
     */
    url: string;
    /**
     * http method. default POST.
     */
    method?: 'POST' | 'PUT' | 'PATCH';
    /**
     * extra webhook headers.
     */
    headers?: Record<string, string> | ((request: any, response: any) => Record<string, string>);
    /**
     * webhook body mapper.
     */
    body?: any | ((request: any, response: any) => any);
    /**
     * fire webhook only when upstream succeeded.
     */
    onSuccess?: boolean;
    /**
     * fire webhook asynchronously. default true.
     */
    async?: boolean;
}

export interface GatewayMockOptions {
    /**
     * static mock data or mock factory.
     */
    data?: any | ((request: any) => any);
    /**
     * http status code for mock.
     */
    status?: number;
    /**
     * trigger mock on downstream failure.
     */
    onError?: boolean;
}

export interface GatewayCircuitBreakerOptions {
    /**
     * open breaker after N failures.
     */
    failureThreshold?: number;
    /**
     * open state duration in milliseconds.
     */
    resetTimeout?: number;
    /**
     * track breaker state separately for each discovered endpoint.
     * Default true when an endpoint is available.
     */
    perEndpoint?: boolean;
    /**
     * upstream status codes counted as failures (open the breaker).
     * Defaults to every 5xx and 429.
     */
    failureStatuses?: number[];
    /**
     * fallback response payload.
     */
    fallback?: any | ((request: any, error?: any) => any);
}

export interface GatewaySloOptions {
    /** alert when errors / requests exceeds this ratio (0-1). */
    errorRateThreshold?: number;
    /** alert when p95 latency exceeds this value in milliseconds. */
    p95ThresholdMs?: number;
}

export interface GatewayBulkheadOptions {
    /**
     * maximum concurrent in-flight requests. Omit for unlimited.
     */
    maxConcurrent?: number;
    /**
     * maximum queued requests while saturated. Default 0 (fail fast).
     */
    maxQueue?: number;
    /**
     * maximum time a queued request may wait in milliseconds. Default 0.
     */
    queueTimeoutMs?: number;
    /**
     * error message when the bulkhead is full.
     */
    message?: string;
    /**
     * apply an additional per-endpoint concurrency limit.
     * Default false (route-level bulkhead only).
     */
    perEndpoint?: boolean;
    /**
     * adapt the concurrency limit at runtime (AIMD): shrink on saturation,
     * grow after a short run of idle successes.
     */
    adaptive?: boolean;
    /**
     * initial concurrency when adaptive is enabled. Default maxConcurrent.
     */
    initialConcurrent?: number;
    /**
     * minimum concurrency when adaptive is enabled. Default 1.
     */
    minConcurrent?: number;
}

export interface GatewayCacheOptions {
    /**
     * enable cache.
     */
    enabled?: boolean;
    /**
     * cache ttl in milliseconds.
     */
    ttl?: number;
    /**
     * cache key builder.
     */
    key?: (request: any, route: GatewayRouteOptions) => string;
    /**
     * request headers that participate in the cache key.
     */
    vary?: string[];
    /**
     * cache responses for requests carrying Authorization/Cookie. Default false
     * so per-user responses are never shared across callers.
     */
    allowAuth?: boolean;
    /**
     * maximum number of cached responses.
     */
    maxEntries?: number;
    /**
     * approximate maximum total payload size in bytes.
     */
    maxBytes?: number;
}

export interface GatewayResponseCacheOptions {
    /**
     * cache-control header value or max-age seconds.
     */
    cacheControl?: string | number;
    /**
     * generate weak etag for successful responses.
     */
    etag?: boolean;
    /**
     * vary header values.
     */
    vary?: string[];
}

export interface GatewayCompressionOptions {
    /**
     * enable response compression.
     */
    enabled?: boolean;
    /**
     * supported algorithms. default ['br', 'gzip'].
     */
    algorithms?: Array<'br' | 'gzip'>;
    /**
     * minimum payload size in bytes before compression.
     */
    minSize?: number;
    /**
     * maximum payload size in bytes to compress. Larger payloads are sent
     * uncompressed to bound CPU/memory. Omitted means no upper bound.
     */
    maxSize?: number;
}

export interface GatewayAccessLogOptions {
    /**
     * enable gateway access log output.
     */
    enabled?: boolean;
    /**
     * include selected inbound headers.
     */
    includeHeaders?: string[];
    /**
     * include inbound query object.
     */
    includeQuery?: boolean;
}

export interface GatewayMetricsOptions {
    /**
     * enable gateway metrics emission. default true when metrics collector exists.
     */
    enabled?: boolean;
    /**
     * attach upstream endpoint label.
     */
    includeEndpoint?: boolean;
    /**
     * attach cache status label. default true.
     */
    includeCacheStatus?: boolean;
    /**
     * attach routing outcome label. default true.
     */
    includeOutcome?: boolean;
    /**
     * attach canary routing label. default true.
     */
    includeCanary?: boolean;
    /** attach workspace/tenant label. default true. */
    includeWorkspace?: boolean;
    /**
     * attach classified gateway error label. default true.
     */
    includeErrorType?: boolean;
}

export interface GatewayObservabilityOptions {
    /**
     * structured access logging.
     */
    accessLog?: boolean | GatewayAccessLogOptions;
    /**
     * gateway metrics labels / switches.
     */
    metrics?: GatewayMetricsOptions;
}

export interface GatewaySensitiveFieldRule {
    field: string;
    mask?: string;
}

export interface GatewayRouteOptions {
    /**
     * optional tenant/workspace. Omitted routes are global and match every
     * workspace.
     */
    workspace?: string;
    /**
     * inbound path prefix, such as /api/users.
     */
    path: string;
    /**
     * target service name in discovery.
     */
    service: string;
    /**
     * downstream transport protocol. default http.
     */
    transport?: Transport;
    /**
     * explicit client alias/name for resolving client token.
     */
    clientName?: string;
    /**
     * target url prefix on downstream service.
     */
    targetPath?: string;
    /**
     * downstream microservice pattern for non-http transports.
     */
    pattern?: Pattern;
    /**
     * static downstream url override. If omitted, discovery is used.
     */
    targetUrl?: string;
    /**
     * allowed methods. Omit for all methods.
     */
    methods?: string[];
    /**
     * per-route rate limit.
     */
    rateLimit?: ApiRateLimitOptions | false;
    /**
     * add/override request headers before forwarding.
     */
    headers?: Record<string, string>;
    /**
     * strip the incoming prefix before appending to targetPath.
     */
    stripPrefix?: boolean;
    /**
     * route-level forwarded header behavior.
     */
    forwardHeaders?: GatewayForwardHeadersOptions;
    /**
     * map incoming request to downstream payload for non-http transports.
     */
    payload?: (request: any) => any;
    /**
     * route timeout in milliseconds.
     */
    timeout?: number;
    /**
     * response headers appended by gateway.
     */
    responseHeaders?: Record<string, string>;
    /**
     * enable route.
     */
    enabled?: boolean;
    /**
     * host matchers for routing.
     */
    hosts?: string[];
    /**
     * required header matchers.
     */
    matchHeaders?: Record<string, string>;
    /**
     * gray/canary rule.
     */
    canary?: GatewayCanaryOptions;
    /**
     * request/response rewrite rules.
     */
    rewrite?: GatewayRewriteOptions;
    /**
     * route access control.
     */
    accessControl?: GatewayAccessControlOptions;
    /**
     * route auth config.
     */
    auth?: HttpAuthOptions | false;
    /**
     * route api key validation.
     */
    apiKey?: GatewayApiKeyOptions | false;
    /**
     * route request signature validation.
     */
    signature?: GatewaySignatureOptions | false;
    /**
     * route claims-based authorization.
     */
    authorize?: GatewayAuthorizeOptions | false;
    /**
     * route mock fallback.
     */
    mock?: GatewayMockOptions;
    /**
     * route circuit breaker.
     */
    circuitBreaker?: GatewayCircuitBreakerOptions | false;
    /**
     * route concurrency bulkhead.
     */
    bulkhead?: GatewayBulkheadOptions | false;
    /**
     * route cache.
     */
    cache?: GatewayCacheOptions | false;
    /**
     * route response masking rules.
     */
    maskFields?: GatewaySensitiveFieldRule[];
    /**
     * response caching semantics.
     */
    responseCache?: GatewayResponseCacheOptions;
    /**
     * per-route SLO alert thresholds.
     */
    slo?: GatewaySloOptions;
    /**
     * stream the upstream response instead of buffering it. Automatically
     * enabled for `text/event-stream` responses.
     */
    stream?: boolean;
    /**
     * maximum request body size in bytes. 0 disables the check.
     */
    maxBodyBytes?: number;
    /**
     * response compression.
     */
    compression?: GatewayCompressionOptions;
    /**
     * request aggregation.
     */
    aggregate?: GatewayAggregateOptions;
    /**
     * webhook notification.
     */
    webhook?: GatewayWebhookOptions;
    /**
     * static route weight.
     */
    weight?: number;
    /**
     * per-route load-balancing behavior.
     */
    loadBalance?: GatewayLoadBalanceOptions;
}

/**
 * Route with global defaults merged in, ready for request handling.
 *
 * Compilation happens once per config revision (see `GatewayRouteTable`), not
 * per request.
 */
export type ResolvedGatewayRoute = GatewayRouteOptions & {
    transport?: Transport;
    clientName?: string;
    timeout?: number;
    headers?: Record<string, string>;
    responseHeaders?: Record<string, string>;
    stripPrefix?: boolean;
    payload?: (request: any) => any;
    forwardHeaders?: GatewayForwardHeadersOptions;
    auth?: HttpAuthOptions | false;
    accessControl?: GatewayAccessControlOptions;
    rewrite?: GatewayRewriteOptions;
    canary?: GatewayCanaryOptions;
    cache?: GatewayCacheOptions | false;
    webhook?: GatewayWebhookOptions;
    apiKey?: GatewayRouteOptions['apiKey'];
    signature?: GatewayRouteOptions['signature'];
    responseCache?: GatewayRouteOptions['responseCache'];
    authorize?: GatewayRouteOptions['authorize'];
    compression?: GatewayRouteOptions['compression'];
    bulkhead?: GatewayRouteOptions['bulkhead'];
};

export interface GatewayWorkspaceQuotaOptions {
    /** per-workspace aggregate rate limit (shared across replicas when state store exists). */
    rateLimit?: ApiRateLimitOptions | false;
    /** maximum configured routes for this workspace (`default` key counts global routes). */
    maxRoutes?: number;
}

export interface GatewayDefaults {
    /**
     * global inbound prefix, stripped before route match.
     */
    prefix?: string;
    /**
     * default downstream transport.
     */
    transport?: Transport;
    /**
     * default client alias.
     */
    clientName?: string;
    /**
     * default route timeout.
     */
    timeout?: number;
    /**
     * default request headers appended to downstream requests.
     */
    headers?: Record<string, string>;
    /**
     * default response headers appended by gateway.
     */
    responseHeaders?: Record<string, string>;
    /**
     * default route-level stripPrefix behavior.
     */
    stripPrefix?: boolean;
    /**
     * default forwarded headers behavior.
     */
    forwardHeaders?: GatewayForwardHeadersOptions;
    /**
     * default payload mapper for non-http routes.
     */
    payload?: (request: any) => any;
    /**
     * global auth config.
     */
    auth?: HttpAuthOptions | false;
    /**
     * global route access control.
     */
    accessControl?: GatewayAccessControlOptions;
    /**
     * global api key validation.
     */
    apiKey?: GatewayApiKeyOptions | false;
    /**
     * global request signature validation.
     */
    signature?: GatewaySignatureOptions | false;
    /**
     * global claims-based authorization.
     */
    authorize?: GatewayAuthorizeOptions | false;
    /**
     * default mock fallback.
     */
    mock?: GatewayMockOptions;
    /**
     * default circuit breaker.
     */
    circuitBreaker?: GatewayCircuitBreakerOptions | false;
    /**
     * default cache behavior.
     */
    cache?: GatewayCacheOptions | false;
    /**
     * default response masking rules.
     */
    maskFields?: GatewaySensitiveFieldRule[];
    /**
     * default response caching semantics.
     */
    responseCache?: GatewayResponseCacheOptions;
    /**
     * default response compression.
     */
    compression?: GatewayCompressionOptions;
    /**
     * default request aggregation behavior.
     */
    aggregate?: GatewayAggregateOptions;
    /**
     * default webhook notification behavior.
     */
    webhook?: GatewayWebhookOptions;
    /**
     * default gray/canary rule.
     */
    canary?: GatewayCanaryOptions;
    /**
     * default request/response rewrite rules.
     */
    rewrite?: GatewayRewriteOptions;
    /**
     * default load-balancing behavior.
     */
    loadBalance?: GatewayLoadBalanceOptions;
    /**
     * default concurrency bulkhead.
     */
    bulkhead?: GatewayBulkheadOptions | false;
}

export interface GatewayHttpPoolOptions {
    /**
     * maximum concurrent connections per origin.
     */
    connections?: number;
    /**
     * HTTP pipelining factor.
     */
    pipelining?: number;
    /**
     * keep-alive timeout in milliseconds.
     */
    keepAliveTimeout?: number;
    /**
     * maximum keep-alive timeout accepted from upstream, milliseconds.
     */
    keepAliveMaxTimeout?: number;
    /**
     * response headers timeout in milliseconds.
     */
    headersTimeout?: number;
    /**
     * response body timeout in milliseconds.
     */
    bodyTimeout?: number;
    /** negotiate HTTP/2 with HTTPS upstreams (undici `allowH2`). */
    allowH2?: boolean;
    /** undici connect options, e.g. `{ rejectUnauthorized: false }` for tests. */
    connect?: Record<string, any>;
}

/**
 * A single condition in a visual gateway rule.
 *
 * Conditions are evaluated against the normalized inbound request and must
 * all match (logical AND) for the rule action to run.
 */
export interface GatewayRuleConditionOptions {
    /**
     * request field to inspect.
     */
    field: 'path' | 'method' | 'host' | 'header' | 'query' | 'workspace';
    /**
     * header/query parameter name. Required for `header`/`query`.
     */
    name?: string;
    /**
     * comparison operator. Default `equals`.
     */
    operator?: 'equals' | 'not-equals' | 'prefix' | 'not-prefix' | 'exists' | 'not-exists';
    /**
     * comparison value.
     */
    value?: string;
}

/**
 * Action executed when all conditions of a gateway rule match.
 */
export interface GatewayRuleActionOptions {
    /**
     * route the request downstream or reject it at the gateway.
     */
    type: 'route' | 'deny';
    /**
     * inbound path used for prefix stripping/forwarding. Defaults to the
     * first path condition of the rule, then `/`.
     */
    path?: string;
    /**
     * target service name in discovery.
     */
    service?: string;
    transport?: Transport;
    clientName?: string;
    targetPath?: string;
    pattern?: Pattern;
    targetUrl?: string;
    stripPrefix?: boolean;
    headers?: Record<string, string>;
    responseHeaders?: Record<string, string>;
    timeout?: number;
    rateLimit?: ApiRateLimitOptions | false;
    bulkhead?: GatewayBulkheadOptions | false;
    circuitBreaker?: GatewayCircuitBreakerOptions | false;
    cache?: GatewayCacheOptions | false;
    rewrite?: GatewayRewriteOptions;
    accessControl?: GatewayAccessControlOptions;
    auth?: HttpAuthOptions | false;
    apiKey?: GatewayApiKeyOptions | false;
    signature?: GatewaySignatureOptions | false;
    authorize?: GatewayAuthorizeOptions | false;
    mock?: GatewayMockOptions;
    /**
     * HTTP status for `deny` actions. Default 403.
     */
    status?: number;
    /**
     * error message for `deny` actions.
     */
    message?: string;
    /**
     * response body for `deny` actions. Defaults to `{ statusCode, message }`.
     */
    body?: any;
}

/**
 * Visual/declarative gateway rule. Rules are evaluated in priority order before
 * the static/dynamic route table.
 */
export interface GatewayRuleOptions {
    id?: string;
    name?: string;
    /** optional tenant/workspace. Omitted rules are global. */
    workspace?: string;
    enabled?: boolean;
    /**
     * lower values run first. Default 0.
     */
    priority?: number;
    /**
     * all conditions must match. An empty/omitted list matches every request.
     */
    when?: GatewayRuleConditionOptions[];
    action: GatewayRuleActionOptions;
}

export interface GatewayOptions {
    /**
     * gateway route definitions.
     */
    routes: GatewayRouteOptions[];
    /**
     * Local application paths that must bypass gateway rules/routes.
     *
     * Use this for co-hosted endpoints such as the admin API/UI
     * (`/api/gateway-admin`, `/admin`) so a broad route like `/api` does not
     * forward them upstream.
     */
    excludePaths?: string[];
    /**
     * ordered gateway rules evaluated before the route table.
     */
    rules?: GatewayRuleOptions[];
    /**
     * default SLO alert thresholds for routes without explicit `slo`.
     */
    slo?: GatewaySloOptions;
    /**
     * shared state store for cache/circuit/nonce (multi-replica).
     */
    stateStore?: any;
    /**
     * Header used to resolve the tenant/workspace for route/rule matching.
     * Default `x-tsdi-workspace`; omit/empty disables workspace matching.
     */
    workspaceHeader?: string;
    /** Workspace used when the request has no workspace header. */
    defaultWorkspace?: string;
    /** Optional per-workspace quotas/limits. */
    workspaceQuotas?: Record<string, GatewayWorkspaceQuotaOptions>;
    /**
     * route path matching strategy.
     *
     * - `segment` (default): segment-aware prefix match with `:param` support,
     *   so `/api/users` no longer matches `/api/users2`, and the most specific
     *   route wins.
     * - `legacy`: previous raw `startsWith` behavior.
     */
    routeMatching?: 'segment' | 'legacy';
    /**
     * global gateway defaults.
     */
    defaults?: GatewayDefaults;
    /**
     * default rate limit for routes without explicit override.
     */
    rateLimit?: ApiRateLimitOptions | false;
    /**
     * gateway-wide rate limit before route-level overrides.
     */
    globalRateLimit?: ApiRateLimitOptions | false;
    /**
     * gateway-wide auth.
     */
    auth?: HttpAuthOptions | false;
    /**
     * gateway-wide access control.
     */
    accessControl?: GatewayAccessControlOptions;
    /**
     * gateway-wide api key validation.
     */
    apiKey?: GatewayApiKeyOptions | false;
    /**
     * gateway-wide request signature validation.
     */
    signature?: GatewaySignatureOptions | false;
    /**
     * gateway-wide claims-based authorization.
     */
    authorize?: GatewayAuthorizeOptions | false;
    /**
     * gateway-wide concurrency bulkhead.
     */
    bulkhead?: GatewayBulkheadOptions | false;
    /**
     * runtime config synchronization.
     */
    configSync?: GatewayConfigSyncOptions | false;
    /** Optional snapshot control-plane API settings. */
    controlPlane?: GatewayControlPlaneOptions;
    /**
     * Resolver for `vault:` secret references (env:/file: are built in).
     * Called when the route table is compiled, not per request.
     */
    secretResolver?: GatewaySecretResolver;
    /**
     * durable versioned config store (File/Redis). When set, admin writes are
     * persisted before they replace the live table and replicas can watch for
     * changes.
     */
    configStore?: GatewayConfigStore;
    /**
     * downstream health probing.
     */
    healthProbe?: GatewayHealthProbeOptions | false;
    /**
     * outbound HTTP connection pool. Omit to use the runtime global fetch.
     */
    httpPool?: GatewayHttpPoolOptions | false;
    /**
     * Enable service discovery integration.
     *
     * - `true`: use built-in `DiscoveryModule` providers (in-memory registry).
     * - provider(s): register a custom ServiceDiscovery implementation.
     * - omitted: host application must provide ServiceDiscovery separately.
     */
    discovery?: boolean | Provider | Provider[];
    /**
     * extra providers for gateway runtime.
     */
    providers?: Provider[];
    /**
     * gateway observability config.
     */
    observability?: GatewayObservabilityOptions | false;
}

export const GATEWAY_OPTIONS = token<GatewayOptions>('GATEWAY_OPTIONS');

/**
 * Co-hosted local paths that must bypass gateway forwarding.
 *
 * Admin features register their API/UI prefixes here so `/api`-style gateway
 * routes cannot swallow gateway-owned endpoints. Multi-provider values may be
 * strings or arrays of strings.
 */
export const GATEWAY_LOCAL_PATHS = token<string | string[]>('GATEWAY_LOCAL_PATHS');
