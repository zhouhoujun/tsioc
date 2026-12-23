import type { AgentReference, PermissionRule } from '@tsdi/agent';
import { TuiResolvedConfig } from './TuiConfig';

export interface UiSavedModelProfile {
    name: string;
    provider: string;
    flashModel: string;
    strongModel: string;
    baseUrl?: string;
    apiKey?: string;
}

export interface UiResolvedModelProfile {
    provider: string;
    model: string;
    baseUrl?: string;
    apiKey?: string;
    apiKeyEnv?: string;
    timeoutMs?: number;
    temperature?: number;
    maxTokens?: number;
    headers?: Record<string, string>;
    thinkingBudget?: number;
    reasoning?: boolean;
    defaultProfile?: string;
    profiles?: Record<string, UiResolvedModelProfile>;
    routes?: Array<Record<string, any>>;
    complexityRouting?: Partial<Record<'simple' | 'moderate' | 'complex', string | UiResolvedModelProfile>>;
    complexityThresholds?: {
        simpleMaxScore?: number;
        moderateMaxScore?: number;
    };
    savedProfiles?: Record<string, UiSavedModelProfile>;
    activeSavedProfile?: string;
}

export interface UiResolvedConfig {
    sessionId: string;
    root: string;
    settingsPath: string;
    workspace: string;
    skillRoots: string[];
    tools: Record<string, any>;
    channels: Record<string, any>;
    hooks?: Record<string, any>;
    ssh?: Record<string, any>;
    instructionDocs?: string[];
    providerProfile?: UiResolvedModelProfile;
    settingsModel?: Partial<UiResolvedModelProfile>;
    model: UiResolvedModelProfile;
    harnessProfile?: string;
    /** Deny-only policy rules from the agent root/workspace (`policies.json`). */
    policies?: PermissionRule[];
    /** Named local reference directories. */
    references?: Record<string, AgentReference>;
    tui?: TuiResolvedConfig;
}

export abstract class UiConfigReader {
    abstract resolve(options: Record<string, any>): UiResolvedConfig;
    abstract resolveTuiConfig(options: Record<string, any>): TuiResolvedConfig;
    abstract ensureWorkspaceConfig(root: string, workspaceDirName?: string): string;
    abstract writeModelProfile(root: string, profile: Partial<UiResolvedModelProfile>): string;
    abstract resolveProviderApiKeyEnv(provider: string): string | undefined;
    abstract resolveProviderBaseUrl(provider: string): string | undefined;
}
