import { AGENT_WORKSPACE_TRUST, type AgentWorkspaceTrustResolver } from '@tsdi/agent';
import { settingsCenterLabel, type SettingsHost } from './SettingsSchema';

/** Resolve the workspace-trust resolver from the host application context. */
export function resolveWorkspaceTrust(host: SettingsHost): AgentWorkspaceTrustResolver | undefined {
    const app = (host as { app?: any }).app;
    if (!app?.get) {
        return undefined;
    }
    try {
        // `Injector.get(token, notFoundValue)` returns `notFoundValue` itself
        // when the token is absent; an options-like sentinel object would leak
        // into the resolver slot and crash `isTrusted()`.
        const resolver = app.get(AGENT_WORKSPACE_TRUST, null) as AgentWorkspaceTrustResolver | null;
        return resolver && typeof resolver.isTrusted === 'function' ? resolver : undefined;
    } catch {
        return undefined;
    }
}

/** `trusted` / `untrusted` / `unknown` for the current workspace. */
export function describeWorkspaceTrust(host: SettingsHost): string {
    const resolver = resolveWorkspaceTrust(host);
    const workspace = String(host.state?.workspace || '').trim();
    if (!workspace) {
        return settingsCenterLabel(host.translator, 'agent.menu.settings.trustUnknown', 'unknown');
    }
    if (resolver) {
        return resolver.isTrusted(workspace)
            ? settingsCenterLabel(host.translator, 'agent.menu.settings.trustYes', 'trusted')
            : settingsCenterLabel(host.translator, 'agent.menu.settings.trustNo', 'untrusted');
    }
    // Browser/gateway hosts have no resolver; the settings center mirrors the
    // RPC result into state so the row and the trust card agree.
    const remote = host.state?.settingsWorkspaceTrusted;
    if (typeof remote === 'boolean') {
        return remote
            ? settingsCenterLabel(host.translator, 'agent.menu.settings.trustYes', 'trusted')
            : settingsCenterLabel(host.translator, 'agent.menu.settings.trustNo', 'untrusted');
    }
    return settingsCenterLabel(host.translator, 'agent.menu.settings.trustUnknown', 'unknown');
}

interface WorkspaceTrustTarget {
    resolver: AgentWorkspaceTrustResolver | undefined;
    workspace: string;
    /** Local resolver `trust()`, or the gateway RPC when only `appRpc` exists. */
    grant?(): Promise<void>;
    /** Local resolver `untrust()`, or the gateway `project.trust` untrust flag. */
    revoke?(): Promise<void>;
}

/**
 * Shared precondition for trust entry points: the host must own a workspace and
 * either a local trust resolver or a gateway RPC (`project.trust`).
 */
function resolveWorkspaceTrustTarget(host: SettingsHost): WorkspaceTrustTarget | undefined {
    const resolver = resolveWorkspaceTrust(host);
    const remoteGrant = !!host.appRpc && typeof host.trustSettingsWorkspace === 'function';
    const remoteRevoke = !!host.appRpc && typeof host.untrustSettingsWorkspace === 'function';
    const workspace = String(host.state?.workspace || '').trim();
    if (!workspace) {
        return undefined;
    }
    const grant = resolver
        ? (resolver.trust ? async () => { resolver.trust!(workspace); } : undefined)
        : (remoteGrant ? async () => {
            const granted = await host.trustSettingsWorkspace!();
            if (!granted) {
                throw new Error('the gateway did not confirm the workspace trust');
            }
            // Mirror the gateway result so the browser row/card update without
            // another round trip; TUI keeps reading its local resolver.
            host.state.settingsWorkspaceTrusted = true;
        } : undefined);
    const revoke = resolver
        ? (resolver.untrust ? async () => { resolver.untrust!(workspace); } : undefined)
        : (remoteRevoke ? async () => {
            const revoked = await host.untrustSettingsWorkspace!();
            if (!revoked) {
                throw new Error('the gateway did not confirm revoking the workspace trust');
            }
            host.state.settingsWorkspaceTrusted = false;
        } : undefined);
    if (!grant && !revoke) {
        return undefined;
    }
    return { resolver, workspace, grant, revoke };
}

function isWorkspaceTrusted(target: WorkspaceTrustTarget, host: SettingsHost): boolean {
    return target.resolver
        ? target.resolver.isTrusted(target.workspace)
        : host.state?.settingsWorkspaceTrusted === true;
}

/** Internal helper: grant workspace trust via the target's grant function. */
async function doGrantWorkspaceTrust(host: SettingsHost, target: WorkspaceTrustTarget): Promise<void> {
    try {
        await target.grant!();
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustGranted', 'Workspace trusted: {workspace}', { workspace: target.workspace }));
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustFailed', 'Failed to trust workspace: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
}

/** Internal helper: revoke workspace trust via the target's revoke function. */
async function doRevokeWorkspaceTrust(host: SettingsHost, target: WorkspaceTrustTarget): Promise<void> {
    try {
        await target.revoke!();
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustRevoked', 'Revoked workspace trust: {workspace}', { workspace: target.workspace }));
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.untrustFailed', 'Failed to revoke workspace trust: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
}

/**
 * Trust the current workspace after an explicit confirmation. Trust is only
 * granted here (there is no untrust API); already-trusted workspaces just
 * report their state.
 */
export async function trustWorkspace(host: SettingsHost): Promise<void> {
    const target = resolveWorkspaceTrustTarget(host);
    if (!target || !target.grant) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustUnavailable', 'Workspace trust is not available in this host.'));
        return;
    }
    if (isWorkspaceTrusted(target, host)) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustAlready', 'This workspace is already trusted.'));
        return;
    }
    const confirmed = await host.select(
        settingsCenterLabel(host.translator, 'agent.menu.settings.trustTitle', 'Trust this workspace?'),
        [
            { label: settingsCenterLabel(host.translator, 'agent.menu.settings.trustConfirmYes', 'Trust workspace'), value: 'yes', description: target.workspace },
            { label: settingsCenterLabel(host.translator, 'agent.menu.settings.trustConfirmNo', 'Cancel'), value: 'no' }
        ],
        0,
        settingsCenterLabel(host.translator, 'agent.hint.enterSelectClose', 'enter select   esc close')
    );
    if (confirmed !== 'yes') {
        return;
    }
    await doGrantWorkspaceTrust(host, target);
}

/**
 * Browser settings page: the card's two-click confirm already asked the user,
 * so grant straight away instead of stacking the terminal confirmation picker
 * on top of the routed page.
 */
export async function grantWorkspaceTrust(host: SettingsHost): Promise<void> {
    const target = resolveWorkspaceTrustTarget(host);
    if (!target || !target.grant) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustUnavailable', 'Workspace trust is not available in this host.'));
        return;
    }
    if (isWorkspaceTrusted(target, host)) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustAlready', 'This workspace is already trusted.'));
        return;
    }
    await doGrantWorkspaceTrust(host, target);
}

/** Revoke workspace trust (two-click confirm on the page card). */
export async function revokeWorkspaceTrust(host: SettingsHost): Promise<void> {
    const target = resolveWorkspaceTrustTarget(host);
    if (!target || !target.revoke) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustUnavailable', 'Workspace trust is not available in this host.'));
        return;
    }
    if (!isWorkspaceTrusted(target, host)) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.trustAlreadyUntrusted', 'This workspace is not trusted.'));
        return;
    }
    await doRevokeWorkspaceTrust(host, target);
}
