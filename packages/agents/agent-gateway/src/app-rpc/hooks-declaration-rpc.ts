import { removeAgentHookDeclaration, resolveAgentHooksDeclarations, saveAgentHookDeclaration } from '@tsdi/agent';
import { applyHooksToRuntime, resolveHooksTrustRoot, type HooksTrustRpcHost } from './hooks-trust-rpc';

/**
 * `hooks.json` editing for remote (browser/attach) settings surfaces.
 *
 * Writes go through the shared `@tsdi/agent` declaration helpers, so the
 * trust manifest is pruned and edited hooks lose their grant exactly like the
 * CLI; the live runtime is reloaded on every successful write.
 */

function requireRoot(host: HooksTrustRpcHost): string {
    const root = resolveHooksTrustRoot(host);
    if (!root) {
        throw new Error('Hook root is not configured for this host.');
    }
    return root;
}

/** Declared hooks with their stable stage/index positions and trust state. */
export function listHooksDeclarationsFromRpc(host: HooksTrustRpcHost): any {
    const root = resolveHooksTrustRoot(host);
    return { hooks: root ? resolveAgentHooksDeclarations(root) : [] };
}

/** Add (`index` omitted) or replace one declaration, then reload the runtime. */
export function saveHooksDeclarationFromRpc(host: HooksTrustRpcHost, params?: any): any {
    const root = requireRoot(host);
    const index = typeof params?.index === 'number' ? params.index : undefined;
    const saved = saveAgentHookDeclaration(root, {
        stage: String(params?.stage || '').trim(),
        ...(index === undefined ? {} : { index }),
        patch: params?.patch && typeof params.patch === 'object' ? params.patch : {}
    });
    applyHooksToRuntime(host, root);
    return { hooks: saved.hooks, path: saved.path };
}

/** Remove one declaration (the last one drops the stage), then reload. */
export function removeHooksDeclarationFromRpc(host: HooksTrustRpcHost, params?: any): any {
    const root = requireRoot(host);
    const removed = removeAgentHookDeclaration(root, String(params?.stage || '').trim(), params?.index);
    applyHooksToRuntime(host, root);
    return { hooks: removed.hooks, path: removed.path };
}
