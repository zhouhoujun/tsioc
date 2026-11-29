import type { AgentPluginManifest, AgentReference, AgentWarmingOptions, PermissionRule } from '@tsdi/agent';
import { prepareAgentReferences } from '@tsdi/agent-tools';
import { loadAgentPlugins } from './plugin-loader';
import { readWorkspacePlugins } from './plugin-config';
import { resolveWarmingConfig } from './warming-config';

export interface AgentRuntimeContextConfig {
    workspace: string;
    root: string;
    policies?: PermissionRule[];
    references?: Record<string, AgentReference>;
}

export interface AgentRuntimeContextOptions {
    policy?: { policies: PermissionRule[] };
    references?: Record<string, AgentReference>;
    plugins?: AgentPluginManifest[];
    warming?: AgentWarmingOptions;
}

/**
 * Shared per-turn context: prepare reference checkouts, load plugin entry
 * modules and return the runtime option fragment used by run/chat/serve.
 */
export async function resolveRuntimeContextOptions(resolved: AgentRuntimeContextConfig): Promise<AgentRuntimeContextOptions> {
    await prepareAgentReferences(resolved.references);
    const plugins = await loadAgentPlugins(readWorkspacePlugins(resolved.workspace), resolved.workspace);
    const warming = resolveWarmingConfig(resolved.root);
    return {
        ...(resolved.policies?.length ? { policy: { policies: resolved.policies } } : {}),
        ...(Object.keys(resolved.references || {}).length ? { references: resolved.references } : {}),
        ...(plugins.length ? { plugins } : {}),
        ...(warming ? { warming } : {})
    };
}
