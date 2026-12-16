import {
    applyAgentHooksTrust,
    readAgentHooks,
    readAgentHooksTrust,
    resolveAgentHooksTrustState,
    revokeAgentHooksTrust,
    writeAgentHooksTrust
} from '@tsdi/agent';

/** Subset of the gateway host the hooks trust RPCs need. */
export interface HooksTrustRpcHost {
    options?: { workspace?: string; hooksRoot?: string; hooks?: any };
    resolveWorkspace?(): string;
    runtime?: { reloadHooks?(hooks: any): void };
}

/**
 * Directory that owns `hooks.json`/`hooks.trusted.json`: the CLI config root
 * when the host provides one (`--root`), falling back to the workspace for
 * older embeddings/tests.
 */
export function resolveHooksTrustRoot(host: HooksTrustRpcHost): string {
    return String(host?.options?.hooksRoot || host?.options?.workspace || host?.resolveWorkspace?.() || '').trim();
}

export function listHooksTrustFromRpc(host: HooksTrustRpcHost): any {
    return resolveAgentHooksTrustState(resolveHooksTrustRoot(host));
}

/**
 * Grant trust for every hook currently declared in `hooks.json` and apply the
 * annotated hooks to the live runtime so the next turn honors them without a
 * gateway restart.
 */
export function writeHooksTrustFromRpc(host: HooksTrustRpcHost, params?: any): any {
    const root = resolveHooksTrustRoot(host);
    if (!root) {
        throw new Error('Hook trust root is not configured for this host.');
    }
    const revoke = params?.untrust === true;
    const written = revoke ? revokeAgentHooksTrust(root) : writeAgentHooksTrust(root);
    applyHooksToRuntime(host, root);
    return { hooks: resolveAgentHooksTrustState(root), count: written.count, path: written.path };
}

/**
 * Re-read `hooks.json`, annotate it with the trust manifest and hand it to the
 * running runtime so edits (declaration or trust) apply to the next turn
 * without a gateway restart.
 */
export function applyHooksToRuntime(host: HooksTrustRpcHost, root: string): void {
    const hooks = readAgentHooks(root);
    if (!hooks || !host.options) {
        return;
    }
    const annotated = applyAgentHooksTrust(hooks, readAgentHooksTrust(root));
    host.options.hooks = annotated;
    host.runtime?.reloadHooks?.(annotated);
}
