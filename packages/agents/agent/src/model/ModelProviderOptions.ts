import type { AgentRetryPolicy } from './RetryPolicy';
import { BUILTIN_AGENT_PROVIDERS } from './provider-registry';

function findBuiltinProvider(providerId: string) {
    return BUILTIN_AGENT_PROVIDERS.find(provider => provider.id === providerId);
}

/** Single source of truth for the runtime default provider/model/endpoint; adapters must consume these, not inline vendor literals. */
export const DEFAULT_AGENT_PROVIDER_ID = 'deepseek';
export const DEFAULT_AGENT_MODEL_ID = 'deepseek-v4-flash';
export const DEFAULT_OPENAI_COMPATIBLE_BASE_URL = findBuiltinProvider('deepseek')?.baseUrl ?? 'https://api.deepseek.com';
export const DEFAULT_OPENAI_COMPATIBLE_API_KEY_ENV = findBuiltinProvider('deepseek')?.apiKeyEnv ?? 'DEEPSEEK_API_KEY';
export const DEFAULT_ANTHROPIC_MODEL_ID = 'claude-sonnet-4-20250514';
export const DEFAULT_ANTHROPIC_BASE_URL = findBuiltinProvider('anthropic')?.baseUrl ?? 'https://api.anthropic.com';
export const DEFAULT_ANTHROPIC_API_KEY_ENV = findBuiltinProvider('anthropic')?.apiKeyEnv ?? 'ANTHROPIC_API_KEY';

export type AgentModelComplexity = 'simple' | 'moderate' | 'complex';

export type AgentPromptCacheStrategy = 'auto' | 'ephemeral' | 'persistent';
export type AgentPromptCacheScope = 'system' | 'summary' | 'memory';

export interface AgentPromptCachePolicy {
    enabled?: boolean;
    strategy?: AgentPromptCacheStrategy;
    scopes?: AgentPromptCacheScope[];
    minContentChars?: number;
    ttlSeconds?: number;
}

export interface ResolvedAgentPromptCachePolicy {
    enabled: boolean;
    strategy: AgentPromptCacheStrategy;
    scopes: AgentPromptCacheScope[];
    minContentChars?: number;
    ttlSeconds?: number;
}

export type AgentPromptCacheConfig = boolean | AgentPromptCachePolicy;

export interface PromptCacheRuntimeMetadata {
    requested: ResolvedAgentPromptCachePolicy;
    provider: string;
    supported: 'full' | 'partial' | 'observe_only' | 'none';
    applied: boolean;
    appliedStrategy?: AgentPromptCacheStrategy;
    appliedScopes?: AgentPromptCacheScope[];
    observedCachedPromptTokens?: number;
    observedCreatedPromptTokens?: number;
    /** True when this request's static prefix (system prompt + tools) differs from the previous request's, i.e. the provider cache prefix was broken by a mid-session change. */
    prefixBroken?: boolean;
}

export interface AgentModelConfig {
    provider?: string;
    model?: string;
    apiKey?: string;
    apiKeyEnv?: string;
    baseUrl?: string;
    timeoutMs?: number;
    /** A6: model retry backoff overrides (falls back to the schema-default retry policy when unset). */
    retry?: AgentRetryPolicy;
    temperature?: number;
    maxTokens?: number;
    headers?: Record<string, string>;
    thinkingBudget?: number;
    reasoning?: boolean;
    /** G32: default reasoning effort for reasoning-capable models ('low' | 'medium' | 'high'). */
    reasoningEffort?: 'low' | 'medium' | 'high' | 'max';
    promptCache?: AgentPromptCacheConfig;
}

export interface AgentModelRouteWhen {
    complexity?: AgentModelComplexity | AgentModelComplexity[];
    inputPattern?: string;
    containsAny?: string[];
    minInputLength?: number;
    maxInputLength?: number;
    /**
     * B6: route when the current turn's falsification rate (fraction of
     * measured tool evidence falsified by the verification gate, 0-1) is
     * strictly greater than this threshold. Requests without ledger evidence
     * (no tool calls yet this turn) never match this condition, so this route
     * only fires on high-failure trajectories. Typically used to switch to a
     * stronger profile or to declare low confidence on degraded runs.
     */
    falsifyRateGt?: number;
}

export interface AgentModelRoute extends AgentModelConfig {
    name?: string;
    profile?: string;
    when?: AgentModelRouteWhen;
}

export interface AgentModelOptions extends AgentModelConfig {
    defaultProfile?: string;
    profiles?: Record<string, AgentModelConfig>;
    routes?: AgentModelRoute[];
    /** Explicitly selected named route; wins over `when` matching. */
    route?: string;
    complexityRouting?: Partial<Record<AgentModelComplexity, string | AgentModelConfig>>;
    complexityThresholds?: {
        simpleMaxScore?: number;
        moderateMaxScore?: number;
    };
}

const DEFAULT_PROMPT_CACHE_SCOPES: AgentPromptCacheScope[] = ['system', 'summary', 'memory'];

export function resolvePromptCachePolicy(config?: AgentPromptCacheConfig): ResolvedAgentPromptCachePolicy {
    if (typeof config === 'boolean') {
        return {
            enabled: config,
            strategy: 'auto',
            scopes: DEFAULT_PROMPT_CACHE_SCOPES.slice()
        };
    }
    const normalizedScopes = Array.isArray(config?.scopes) && config!.scopes.length
        ? Array.from(new Set(config!.scopes))
        : DEFAULT_PROMPT_CACHE_SCOPES.slice();
    return {
        enabled: config?.enabled !== false,
        strategy: config?.strategy || 'auto',
        scopes: normalizedScopes,
        minContentChars: config?.minContentChars,
        ttlSeconds: config?.ttlSeconds
    };
}

export function buildPromptCacheRuntimeMetadata(
    config: AgentPromptCacheConfig | undefined,
    metadata: {
        provider: string;
        supported: PromptCacheRuntimeMetadata['supported'];
        applied: boolean;
        appliedStrategy?: AgentPromptCacheStrategy;
        appliedScopes?: AgentPromptCacheScope[];
        observedCachedPromptTokens?: number;
        observedCreatedPromptTokens?: number;
        prefixBroken?: boolean;
    }
): PromptCacheRuntimeMetadata {
    return {
        requested: resolvePromptCachePolicy(config),
        provider: metadata.provider,
        supported: metadata.supported,
        applied: metadata.applied,
        appliedStrategy: metadata.appliedStrategy,
        appliedScopes: metadata.appliedScopes,
        observedCachedPromptTokens: metadata.observedCachedPromptTokens,
        observedCreatedPromptTokens: metadata.observedCreatedPromptTokens,
        prefixBroken: metadata.prefixBroken
    };
}
