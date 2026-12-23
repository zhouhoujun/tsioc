import { initAgentsDoc } from '@tsdi/agent';
import { formatUiNotice } from './agent-ui.i18n';
import { ModelHost } from './ModelHost';
import { runPlanCommand as runPlanCommandView } from './RpcCommands';
import {
    runAgentDelegationModeCommand as runDelegationModeCommandView,
    runPermissionsCommand as runPermissionsCommandView,
    showSandboxCapabilities as showSandboxCapabilitiesView
} from './PolicyCommands';
import { runVimCommand } from './SettingsCommands';
import {
    resolveKeymapContext as resolveKeymapContextView,
    runKeymapCommand as runKeymapCommandView
} from './KeymapCommands';
import {
    bindSettingsKeybinding as bindSettingsKeybindingView,
    unbindSettingsKeybinding as unbindSettingsKeybindingView
} from './SettingsKeybindEdit';
import { detachSshShell, runSshCommand } from './SshCommands';
import { runCdCommandView } from './CdCommand';
import { keymapCommandHost, policyCommandHost, rpcCommandHost } from './HostFactories';
import type { KeymapContext } from './Keymap';
import type { SshHost } from './SshCommands';
import { runAgentsCommandView, type ProfileHost } from './Profiles';

/** Session policy, keymap, SSH and workspace navigation commands. */
export abstract class PolicyHost extends ModelHost {
    protected abstract sshHost(): SshHost;
    protected abstract persistInputHistory(): Promise<void>;
    protected abstract restoreInputHistory(): Promise<void>;

    protected async runInitCommand(args: string): Promise<void> {
        const force = String(args || '').trim().split(/\s+/).includes('--force');
        try {
            const result = await initAgentsDoc({ force, root: this.workspace || this.options.ui?.console?.workspace, fileAdapter: this.resolveFileAdapter() ?? undefined });
            if (result.created) {
                this.pushCommandOutput('/init', formatUiNotice(this.translator, 'agentsDocCreatedOutput', { file: result.file }));
            } else {
                this.pushCommandOutput('/init', formatUiNotice(this.translator, 'agentsDocStatusOutput', { reason: result.reason }));
            }
        } catch (error) {
            this.notify(formatUiNotice(this.translator, 'failedCreateAgents', { error: error instanceof Error ? error.message : String(error) }));
        }
    }

    protected async runPlanCommand(args: string): Promise<void> {
        return runPlanCommandView(rpcCommandHost(this), args);
    }

    protected async runArchetypeCommand(args: string): Promise<void> {
        const host: ProfileHost = {
            translator: this.translator,
            state: this.state,
            appRpc: this.appRpc,
            runtime: this.runtime,
            notify: (message: string) => this.notify(message),
            rpcRequestContext: () => this.rpcRequestContext(),
            getDefaultProfile: () => String(this.options.policy?.defaultArchetype || this.options.defaultArchetype || 'build'),
            setDefaultProfile: async (name: string) => {
                const normalized = String(name || '').trim().toLowerCase();
                if (!normalized) return;
                this.options.policy = { ...(this.options.policy || {}), defaultArchetype: normalized };
                this.options.defaultArchetype = normalized;
                if (this.appRpc) {
                    await this.appRpc.request('settings.ui.set', { defaultArchetype: normalized }, this.rpcRequestContext()).catch(() => undefined);
                }
                await this.persistSettings({ defaultArchetype: normalized });
            }
        };
        return runAgentsCommandView(host, args);
    }

    protected async runAgentDelegationModeCommand(args: string): Promise<void> {
        return runDelegationModeCommandView(policyCommandHost(this), args);
    }

    protected async runVimCommand(args: string): Promise<void> {
        return runVimCommand(args, this.state, (message: string) => this.notify(message), this.translator);
    }

    protected resolveKeymapContext(): KeymapContext {
        return resolveKeymapContextView(keymapCommandHost(this));
    }

    protected async runKeymapCommand(args: string): Promise<void> {
        return runKeymapCommandView(keymapCommandHost(this), args);
    }

    /**
     * Web settings page: rebind one effective keymap sequence. The terminal
     * keeps `/keymap record`; this path persists once per edit so the page can
     * replace a binding without emitting an extra "unbound" notice.
     */
    async bindSettingsKeybinding(
        context: KeymapContext,
        sequence: string,
        action: string,
        previousSequence?: string
    ): Promise<boolean> {
        return bindSettingsKeybindingView(keymapCommandHost(this), context, sequence, action, previousSequence);
    }

    /** Web settings page: remove one effective keymap sequence. */
    async unbindSettingsKeybinding(context: KeymapContext, sequence: string): Promise<boolean> {
        return unbindSettingsKeybindingView(keymapCommandHost(this), context, sequence);
    }

    /**
     * Web settings page: workspace trust state from the gateway.
     *
     * The browser has no `AGENT_WORKSPACE_TRUST` resolver (that lives in the
     * gateway process), so the permissions card reads `project.trust_status`;
     * `null` keeps the row at "unknown" when the RPC is unavailable.
     */
    async readSettingsWorkspaceTrust(): Promise<boolean | null> {
        if (!this.appRpc) {
            return null;
        }
        const result = await this.appRpc.request(
            'project.trust_status',
            { workspace: this.workspace },
            this.rpcRequestContext()
        );
        // A gateway without a trusted-projects root answers `trusted: false`
        // with no `storePath`; that is "unknown", not a workspace that the
        // user could grant trust to.
        if (result?.trusted !== true && !result?.storePath) {
            return null;
        }
        return result.trusted === true;
    }

    /** Web settings page: grant trust through the gateway (`trusted-projects.json`). */
    async trustSettingsWorkspace(): Promise<boolean> {
        if (!this.appRpc) {
            return false;
        }
        const result = await this.appRpc.request(
            'project.trust',
            { workspace: this.workspace },
            this.rpcRequestContext()
        );
        return result?.trusted === true;
    }

    /** Web settings page: revoke trust through the gateway (`trusted-projects.json`). */
    async untrustSettingsWorkspace(): Promise<boolean> {
        if (!this.appRpc) {
            return false;
        }
        const result = await this.appRpc.request(
            'project.trust',
            { workspace: this.workspace, untrust: true },
            this.rpcRequestContext()
        );
        return result?.trusted === false;
    }

    protected async runSshCommand(args: string): Promise<void> {
        return runSshCommand(this.sshHost(), args);
    }

    protected async detachSshShell(reason: 'detached' | 'closed'): Promise<void> {
        return detachSshShell(this.sshHost(), reason);
    }

    protected async runPermissionsCommand(args: string): Promise<void> {
        return runPermissionsCommandView(policyCommandHost(this), args);
    }

    protected async showSandboxCapabilities(): Promise<void> {
        return showSandboxCapabilitiesView(policyCommandHost(this));
    }

    protected async runCdCommand(args: string): Promise<void> {
        return runCdCommandView({
            workspace: this.workspace,
            translator: this.translator,
            state: this.state,
            resolveFileAdapter: () => this.resolveFileAdapter(),
            persistInputHistory: () => this.persistInputHistory(),
            restoreInputHistory: () => this.restoreInputHistory(),
            notify: (message: string) => this.notify(message),
            switchWorkspace: (workspace) => this.state.workspaceSwitchAction?.(workspace)
        }, args);
    }
}
