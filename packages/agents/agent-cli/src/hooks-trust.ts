import * as path from 'path';
import { AgentHooksOptions } from '@tsdi/agent';
import { resolveAgentToolDiscovery } from '@tsdi/agent-tools';
import {
    AGENT_HOOKS_FILE,
    AGENT_HOOKS_TRUST_FILE,
    AGENT_HOOK_STAGES,
    AgentHooksTrustFile,
    applyAgentHooksTrust,
    hashAgentHook,
    readAgentHooks,
    readAgentHooksTrust,
    revokeAgentHooksTrust,
    writeAgentHooksTrust
} from '@tsdi/agent';

export {
    AGENT_HOOKS_FILE,
    AGENT_HOOKS_TRUST_FILE,
    AGENT_HOOK_STAGES,
    hashAgentHook,
    readAgentHooksTrust
};
export type { AgentHooksTrustFile };

/** Write a trust manifest for every hook currently declared in `hooks.json`. */
export function writeAgentHookTrust(root?: string): { path: string; count: number } {
    const resolvedRoot = path.resolve(root || resolveAgentToolDiscovery(root).root);
    return writeAgentHooksTrust(resolvedRoot);
}

/** Revoke all hook trust while keeping the manifest gate active. */
export function revokeAgentHookTrust(root?: string): { path: string; count: number } {
    const resolvedRoot = path.resolve(root || resolveAgentToolDiscovery(root).root);
    return revokeAgentHooksTrust(resolvedRoot);
}

/** Enforce a trust manifest when present (shared implementation). */
export function applyAgentHookTrust(hooks: AgentHooksOptions, root?: string): AgentHooksOptions {
    const resolvedRoot = path.resolve(root || resolveAgentToolDiscovery(root).root);
    return applyAgentHooksTrust(hooks as any, readAgentHooksTrust(resolvedRoot)) as AgentHooksOptions;
}

/** Load hooks.json and apply the trust manifest when one exists. */
export function resolveCliHooks(root?: string): AgentHooksOptions | undefined {
    const resolvedRoot = path.resolve(root || resolveAgentToolDiscovery(root).root);
    const parsed = readAgentHooks(resolvedRoot);
    return parsed ? applyAgentHookTrust(parsed as AgentHooksOptions, resolvedRoot) : undefined;
}
