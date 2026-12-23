import type { AgentOptions } from '@tsdi/agent';
import type { ConsoleTerminalSurfaceAccessor } from './console-ports';
import type { SettingsData } from './SettingsStore';
import type { StatuslineField, StatuslineStore } from './Statusline';
import type { TitleField, TitleStore } from './Title';
import { formatUiLabel, formatUiNotice } from './agent-ui.i18n';
import { IntegrationHost } from './IntegrationHost';
import { EffortLevel, setModelReasoningEffort } from './ModelHandlers';
import {
    openSettingsGeneralTab as openSettingsGeneralTabView,
    openSettingsKeybindsTab,
    openSettingsLanguage as openSettingsLanguageView,
    openSettingsProvidersTab as openSettingsProvidersTabView,
    runDisplayCommand,
    runLayoutCommand,
    runSettingsCommand as runSettingsCommandView,
    runTimelineModeCommand
} from './SettingsCommands';
import {
    runFastCommand,
    runRawModeCommand,
    runStatuslineCommand,
    runThemeCommand,
    runTitleCommand
} from './RuntimeCommands';
import {
    resolveProjectMemoryId as resolveProjectMemoryIdView,
    runDebugConfigCommand as runDebugConfigCommandView,
    runHooksCommand as runHooksCommandView,
    runMemoriesCommand as runMemoriesCommandView,
    runPersonalityCommand as runPersonalityCommandView
} from './PreferenceCommands';
import { runQueueCommand as runQueueCommandView } from './RpcCommands';
import { runSteerCommand as runSteerCommandView } from './SteerCommands';
import { closeSettingsPage, openSettings, openSettingsPage } from './SettingsCenter';
import { runStashCommand as runStashCommandView } from './StashCommands';
import {
    preferenceCommandHost,
    rpcCommandHost,
    runtimeHost,
    settingsPanelHost,
    stashCommandHost
} from './HostFactories';

/** Settings, preferences, display and title/statusline command projections. */
export abstract class SettingsHost extends IntegrationHost {
    protected abstract options: AgentOptions;
    protected abstract surfaceAccessor?: ConsoleTerminalSurfaceAccessor | null;
    protected abstract statuslineStore?: StatuslineStore | null;
    protected abstract titleStore?: TitleStore | null;
    abstract get workspace(): string;
    protected yoloMode = false;
    protected modelReasoningEffort: EffortLevel = 'medium';
    protected lastTerminalTitle = '';
    protected abstract persistSettings(patch: Partial<SettingsData>): Promise<void>;
    protected abstract resolveHistoryWorkspace(): string;
    protected abstract setModelReasoningEffort(next: EffortLevel): Promise<void>;
    protected abstract runKeymapCommand(args: string): Promise<void>;
    protected abstract get resolvedApprovalManager(): any;

    protected async runThemeCommand(args?: string): Promise<boolean> {
        return runThemeCommand(runtimeHost(this), args);
    }

    protected async runThinkingCommand(args?: string): Promise<boolean> {
        const requested = String(args || '').trim().toLowerCase();
        if (requested === 'on' || requested === 'show') {
            this.state.setShowThinking(true);
        } else if (requested === 'off' || requested === 'hide') {
            this.state.setShowThinking(false);
        } else {
            this.state.setShowThinking(!this.state.showThinking);
        }
        this.notify(this.state.showThinking ? formatUiNotice(this.translator, 'showingReasoningMessages') : formatUiNotice(this.translator, 'hidingReasoningMessages'));
        return true;
    }

    protected async runRawModeCommand(args?: string): Promise<boolean> {
        return runRawModeCommand(runtimeHost(this), args);
    }

    protected async runStashCommand(args?: string): Promise<boolean> {
        return runStashCommandView(stashCommandHost(this), args);
    }

    protected async runQueueCommand(args?: string): Promise<boolean> {
        return runQueueCommandView(rpcCommandHost(this), args);
    }

    protected async runTitleCommand(args?: string): Promise<boolean> {
        return runTitleCommand(runtimeHost(this), args);
    }

    protected async applyTitleFields(fields: TitleField[]): Promise<boolean> {
        this.state.setTitleFields(fields);
        this.updateTerminalTitle();
        try {
            await this.titleStore?.save(this.resolveHistoryWorkspace(), fields);
        } catch (error: any) {
            this.notify(error?.message || formatUiNotice(this.translator, 'windowTitleSaveFailed'));
            return true;
        }
        this.notify(fields.length ? formatUiNotice(this.translator, 'windowTitleSet', { fields: fields.join(', ') }) : formatUiNotice(this.translator, 'windowTitleCleared'));
        return true;
    }

    protected updateTerminalTitle(): void {
        if (this.options.ui?.terminalTitle === false) {
            return;
        }
        const title = this.state.formatTerminalTitle();
        if (!title || title === this.lastTerminalTitle) {
            return;
        }
        this.lastTerminalTitle = title;
        this.surfaceAccessor?.writeRawTerminalData?.(`\x1b]0;${title}\x07`);
        const doc = (globalThis as { document?: { title: string } }).document;
        // A browser routed settings page owns the tab title while open; the
        // console still emits OSC titles for terminal-like hosts.
        const pageSettingsOpen = this.state.consoleOptions?.settingsSurface === 'page' && this.state.settingsPageOpen === true;
        if (doc && !pageSettingsOpen) {
            doc.title = title;
        }
    }

    protected async runStatuslineCommand(args?: string): Promise<boolean> {
        return runStatuslineCommand(runtimeHost(this), args);
    }

    protected async applyStatusline(fields: StatuslineField[]): Promise<boolean> {
        this.state.setStatusline(fields);
        try {
            await this.statuslineStore?.save(this.resolveHistoryWorkspace(), fields);
        } catch (error: any) {
            this.notify(error?.message || formatUiNotice(this.translator, 'statuslineSaveFailed'));
            return true;
        }
        this.notify(fields.length ? formatUiNotice(this.translator, 'statuslineSet', { fields: fields.join(', ') }) : formatUiNotice(this.translator, 'statuslineCleared'));
        return true;
    }

    protected async resolveGitBranch(): Promise<void> {
        const workspace = this.workspace;
        if (!workspace) return;
        const fileAdapter = this.resolveFileAdapter();
        if (!fileAdapter) return;
        try {
            const headPath = fileAdapter.join(workspace, '.git', 'HEAD');
            if (!fileAdapter.existsSync(headPath)) {
                this.state.setGitBranch('');
                this.updateTerminalTitle();
                return;
            }
            const head = fileAdapter.readTextSync(headPath).trim();
            const match = /^ref:\s*refs\/heads\/(.+)$/.exec(head);
            this.state.setGitBranch(match ? match[1] : head.slice(0, 7));
            this.updateTerminalTitle();
        } catch {
            this.state.setGitBranch('');
            this.updateTerminalTitle();
        }
    }

    protected async runHooksCommand(args?: string): Promise<boolean> {
        return runHooksCommandView(preferenceCommandHost(this), args);
    }

    protected async runMemoriesCommand(args?: string): Promise<boolean> {
        return runMemoriesCommandView(preferenceCommandHost(this), args);
    }

    protected resolveProjectMemoryId(): string {
        return resolveProjectMemoryIdView(preferenceCommandHost(this));
    }

    protected async runFastCommand(args?: string): Promise<boolean> {
        return runFastCommand(runtimeHost(this), args);
    }

    protected async runPersonalityCommand(args?: string): Promise<boolean> {
        return runPersonalityCommandView(preferenceCommandHost(this), args);
    }

    protected async runDebugConfigCommand(): Promise<boolean> {
        return runDebugConfigCommandView(preferenceCommandHost(this));
    }

    protected async runSettingsCommand(args?: string): Promise<boolean> {
        const raw = String(args || '').trim();
        if (raw.toLowerCase() === 'menu') {
            return runSettingsCommandView(settingsPanelHost(this));
        }
        // Browser hosts mount the card page; the terminal keeps the
        // composer-anchored center (single overlay surface per platform).
        if (this.state.consoleOptions?.settingsSurface === 'page') {
            openSettingsPage(this as any, raw);
            return true;
        }
        openSettings(this as any, raw);
        return true;
    }

    /** Browser entry: full-page settings (terminal keeps the overlay). */
    async openSettingsPage(): Promise<boolean> {
        openSettingsPage(this as any);
        return true;
    }

    async closeSettingsPage(): Promise<boolean> {
        closeSettingsPage(this as any);
        return true;
    }

    /** Data/tooling rows of the settings center delegate to the existing commands. */
    protected async runInternalCommand(command: string): Promise<boolean> {
        return (this as any).handleCommand(command);
    }

    protected async openSettingsGeneralTab(): Promise<boolean> {
        return openSettingsGeneralTabView(settingsPanelHost(this));
    }

    protected async setYoloMode(enabled: boolean, notify = true, persist = true): Promise<void> {
        this.yoloMode = enabled; this.state.setYoloMode(enabled);
        if (this.state.securityLevel === 'ask' || this.state.securityLevel === 'auto') {
            this.state.securityLevel = enabled ? 'auto' : 'ask';
        }
        (this.resolvedApprovalManager as any)?.setAutoApprove?.(enabled);
        this.options.tools = { ...(this.options.tools || {}), autoApprove: enabled } as any;
        if (persist) {
            await this.persistSettings({ yoloMode: enabled });
        }
        if (notify) this.notify(enabled ? formatUiNotice(this.translator, 'yoloModeEnabled') : formatUiNotice(this.translator, 'yoloModeDisabled'));
    }

    protected async runYoloCommand(args?: string): Promise<boolean> {
        const value = String(args || '').trim().toLowerCase();
        if (value && value !== 'on' && value !== 'off') {
            this.notify(formatUiNotice(this.translator, 'yoloUsage'));
            return true;
        }
        await this.setYoloMode(value ? value === 'on' : !this.yoloMode);
        return true;
    }

    protected async openSettingsLanguage(): Promise<boolean> {
        return openSettingsLanguageView(settingsPanelHost(this));
    }

    protected async openSettingsKeybindsTab(): Promise<boolean> {
        return openSettingsKeybindsTab(
            (title: string, options: any[], index: number, hint?: string) => this.select(title, options, index, hint),
            (args: string) => this.runKeymapCommand(args), this.translator
        );
    }

    protected async openSettingsProvidersTab(): Promise<boolean> {
        return openSettingsProvidersTabView(settingsPanelHost(this));
    }

    protected async openSettingsThinkingLevel(): Promise<boolean> {
        const tiers: EffortLevel[] = ['low', 'medium', 'high', 'max'];
        const selected = await this.select(formatUiLabel(this.translator, 'agent.menu.settings.thinkingLevelTitle', 'Settings · Thinking Level'), tiers.map(tier => ({
            label: `${tier === this.modelReasoningEffort ? '● ' : '  '}${tier}`,
            value: tier,
            description: formatUiNotice(this.translator, tier === this.modelReasoningEffort ? 'currentLevel' : 'setReasoningEffort')
        })), Math.max(0, tiers.indexOf(this.modelReasoningEffort)), formatUiLabel(this.translator, 'agent.hint.enterApplyClose', 'enter apply   esc close')) as EffortLevel | undefined;
        if (!selected) return true;
        await this.applySettingsThinkingLevel(selected);
        return true;
    }

    /**
     * Shared by the terminal picker and the web settings `<select>`: apply one
     * reasoning-effort tier and persist it as `thinkingLevel`.
     */
    async applySettingsThinkingLevel(level: EffortLevel | string): Promise<void> {
        await this.setModelReasoningEffort(level as EffortLevel);
    }

    protected async runDisplayCommand(args?: string): Promise<boolean> {
        return runDisplayCommand(args, this.state, (message: string) => this.notify(message), (patch: Record<string, any>) => this.persistSettings(patch), this.translator);
    }

    protected async runSteerCommand(args?: string): Promise<boolean> {
        return runSteerCommandView({
            state: this.state,
            translator: this.translator,
            notify: (message: string) => this.notify(message),
            persistSettings: (patch: Record<string, any>) => this.persistSettings(patch),
            isTurnInProgress: () => this.isTurnInProgress(),
            appRpc: this.appRpc,
            runtime: (this as any).runtime,
            rpcRequestContext: () => this.rpcRequestContext()
        }, args);
    }

    protected async runLayoutCommand(args?: string): Promise<boolean> {
        return runLayoutCommand(args, this.state, (message: string) => this.notify(message), (patch: Record<string, any>) => this.persistSettings(patch), this.translator, () => this.surfaceAccessor?.restartRendering?.(), (title, options, index, hint) => this.select(title, options, index, hint));
    }

    protected async runTimelineModeCommand(args?: string): Promise<boolean> {
        return runTimelineModeCommand(args, this.state, (message: string) => this.notify(message), (patch: Record<string, any>) => this.persistSettings(patch), this.translator);
    }
}
