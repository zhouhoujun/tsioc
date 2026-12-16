import { Component, OnDestroy } from '@tsdi/components';
import { Module, Optional } from '@tsdi/ioc';
import { BadgeModule } from '@tsdi/components/ui/badge';
import { ButtonModule } from '@tsdi/components/ui/button';
import { EmptyStateModule } from '@tsdi/components/ui/empty-state';
import { KbdModule } from '@tsdi/components/ui/kbd';
import { SearchFieldModule } from '@tsdi/components/ui/search-field';
import { SwitchModule } from '@tsdi/components/ui/switch';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { normalizeAgentConsoleBrowserKey } from './AgentConsoleKeyNormalization';
import { AGENT_CONSOLE_SETTINGS_SECTIONS, settingsCenterLabel } from './AgentConsoleSettingsSchema';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleSettingsRow } from './AgentConsoleSettingsCenter';
import type { AgentConsoleSettingsKeybinding } from './AgentConsoleSettingsKeybinds';
import { settingsTrustView, type AgentConsoleSettingsTrustView } from './AgentConsoleSettingsTrustView';
import type { AgentConsoleSettingsHook } from './AgentConsoleSettingsIntegrations';
import { settingsPluginRows, type AgentConsoleSettingsPluginRow } from './AgentConsoleSettingsPluginView';
import { settingsSkillRows, type AgentConsoleSettingsSkillRow } from './AgentConsoleSettingsSkillView';
import { AgentConsoleSettingsApprovalRulesCardComponent } from './AgentConsoleSettingsApprovalRulesCard';

interface AgentConsoleSettingsPageRow extends AgentConsoleSettingsRow {
    action: () => void;
    reset: () => void;
    toggle: () => void;
    select: (event: any) => void;
}

interface AgentConsoleSettingsPageKeybinding extends AgentConsoleSettingsKeybinding {
    recording: boolean;
    change: () => void;
    unbind: () => void;
}

interface AgentConsoleSettingsPageSection {
    id: string;
    label: string;
    active: boolean;
    action: () => void;
}

/**
 * Web settings route page: the same schema rows as the terminal settings
 * center, rendered with the shared `components/ui` widgets.
 *
 * The TUI keeps its composer-anchored dialog (`settingsCenterOpen`); the
 * browser owns `/settings` and lays the same rows out as a page inside the
 * routed surface, so the shell header, tabs and breadcrumb stay visible.
 *
 * The console host mounts it only when `settingsPageOpen` is set. It never
 * opens in the terminal.
 */
@Component({
    selector: 'agent-console-settings-page',
    imports: [
        BadgeModule,
        ButtonModule,
        EmptyStateModule,
        KbdModule,
        SearchFieldModule,
        SwitchModule
    ],
    template: `
    <div class="console-panel settings-page" role="region" aria-label="{{title}}" data-settings-page="true" data-settings-surface="page"
        v-show="open" @keydown="onKeydown($event)">
        <div class="settings-page-shell">
            <header class="settings-page-head">
                <div class="settings-page-heading">
                    <h2 class="settings-page-title">{{title}}</h2>
                    <p class="settings-page-meta" v-if="meta">{{meta}}</p>
                </div>
                <ui-button className="settings-page-close" icon="x" size="sm" variant="ghost"
                    :ariaLabel="closeLabel" @action="close"></ui-button>
            </header>
            <ui-search-field className="settings-page-search" :value="query"
                :placeholder="searchPlaceholder" @clearAction="clearQuery"
                @changeAction="onQuery"></ui-search-field>
            <nav class="settings-page-sections" aria-label="{{title}}">
                <ui-button v-for="section in pageSections" trackBy="id" size="sm"
                    :label="section.label" @action="section.action"
                    :variant="section.active ? 'solid' : 'ghost'"
                    :tone="section.active ? 'accent' : 'muted'"
                    :pressed="section.active" :ariaLabel="section.label"></ui-button>
            </nav>
            <div class="settings-page-grid">
                <section class="console-panel ui-card is-default" v-for="row in pageRows" trackBy="id">
                    <header class="ui-card-header">
                        <div class="ui-card-heading">
                            <h3 class="ui-card-title" role="heading" aria-level="3" v-if="row.label">{{row.label}}</h3>
                            <p class="ui-card-subtitle" v-if="row.description">{{row.description}}</p>
                        </div>
                        <span class="ui-card-meta" v-if="row.effect">{{row.effect}}</span>
                    </header>
                    <div class="ui-card-body">
                        <div class="settings-page-row" data-settings-row="{{row.id}}">
                            <span class="settings-page-value" v-if="row.kind !== 'select'">{{row.value}}</span>
                            <span class="settings-page-controls">
                                <ui-switch v-if="row.kind === 'toggle'" :checked="row.checked"
                                    :onLabel="onLabel" :offLabel="offLabel" @changeAction="row.toggle"></ui-switch>
                                <select v-else-if="row.kind === 'select'" class="settings-page-select"
                                    [value]="row.currentValue" [attr.aria-label]="row.label"
                                    @change="row.select($event)">
                                    <option v-for="option in row.options" [value]="option.value"
                                        [selected]="option.value === row.currentValue">{{option.label}}</option>
                                </select>
                                <ui-button v-else :label="applyLabel" size="sm" variant="outline"
                                    @action="row.action"></ui-button>
                                <ui-button v-if="row.canReset" :label="resetLabel" size="sm" variant="ghost"
                                    @action="row.reset"></ui-button>
                                <ui-badge :label="row.scope" tone="muted" variant="outline"></ui-badge>
                            </span>
                        </div>
                    </div>
                </section>
            </div>
            <agent-console-settings-approval-rules></agent-console-settings-approval-rules>
            <section class="ui-card settings-page-trust" v-if="showTrust">
                <header class="ui-card-header">
                    <div class="ui-card-heading">
                        <h3 class="ui-card-title" role="heading" aria-level="3">{{trust.title}}</h3>
                        <p class="ui-card-subtitle">{{trust.hint}}</p>
                    </div>
                    <span class="ui-badge settings-trust-state {{trust.tone}}">{{trust.stateLabel}}</span>
                </header>
                <div class="ui-card-body settings-trust-body">
                    <p class="settings-trust-workspace">{{trust.workspaceText}}</p>
                    <ui-button v-if="trust.canGrant" className="settings-trust-action" size="sm" variant="outline"
                        tone="accent" :label="trust.actionLabel" :dangerConfirm="true"
                        :dangerConfirmLabel="trust.confirmLabel" @action="trustWorkspace"></ui-button>
                    <ui-button v-if="trust.canRevoke" className="settings-trust-untrust" size="sm" variant="outline" tone="danger" :label="trust.revokeActionLabel" :dangerConfirm="true" :dangerConfirmLabel="trust.revokeConfirmLabel" @action="untrustWorkspace"></ui-button>
                </div>
            </section>
            <section class="ui-card settings-page-keybinds" v-if="showKeybinds">
                <header class="ui-card-header">
                    <div class="ui-card-heading">
                        <h3 class="ui-card-title" role="heading" aria-level="3">{{keybindsTitle}}</h3>
                        <p class="ui-card-subtitle">{{keybindsHint}}</p>
                    </div>
                    <span class="ui-card-meta">{{pageKeybindings.length}}</span>
                </header>
                <div class="ui-card-body">
                    <ul class="settings-keybind-list" v-if="pageKeybindings.length">
                        <li class="settings-keybind {{binding.recording ? 'is-recording' : ''}}"
                            v-for="binding in pageKeybindings" trackBy="id">
                            <span class="settings-keybind-context">{{binding.context}}</span>
                            <kbd class="settings-keybind-key">{{binding.key}}</kbd>
                            <span class="settings-keybind-action">{{binding.action}}</span>
                            <span class="settings-keybind-recording" v-if="binding.recording">{{recordingHint}}</span>
                            <span class="settings-keybind-controls" v-else-if="binding.editable">
                                <ui-button size="sm" variant="ghost" :label="changeLabel"
                                    :ariaLabel="changeLabel" @action="binding.change"></ui-button>
                                <ui-button size="sm" variant="ghost" :label="unbindLabel"
                                    :ariaLabel="unbindLabel" @action="binding.unbind"></ui-button>
                            </span>
                        </li>
                    </ul>
                    <p class="settings-keybind-empty" v-else>{{keybindsEmpty}}</p>
                </div>
            </section>
            <section class="ui-card settings-page-integrations" v-if="showIntegrations">
                <header class="ui-card-header">
                    <div class="ui-card-heading">
                        <h3 class="ui-card-title" role="heading" aria-level="3">{{integrationsTitle}}</h3>
                        <p class="ui-card-subtitle">{{integrationsHint}}</p>
                    </div>
                </header>
                <div class="ui-card-body settings-integration-groups">
                    <div class="settings-integration-group">
                        <h4 class="settings-integration-heading">{{mcpToolsTitle}}</h4>
                        <ul class="settings-integration-list" v-if="mcpTools.length">
                            <li class="settings-integration-row" v-for="tool in mcpTools" trackBy="name">
                                <span class="settings-integration-name">{{tool.name}}</span>
                                <span class="ui-badge settings-integration-meta {{tool.active ? 'is-active' : ''}}">{{tool.active ? mcpActiveLabel : mcpInactiveLabel}}</span>
                            </li>
                        </ul>
                        <p class="settings-integration-empty" v-else>{{mcpToolsEmpty}}</p>
                    </div>
                    <div class="settings-integration-group">
                        <h4 class="settings-integration-heading">{{pluginsTitle}}</h4>
                        <ul class="settings-integration-list" v-if="pluginRows.length">
                            <li class="settings-integration-row has-controls" v-for="plugin in pluginRows" trackBy="id">
                                <span class="settings-integration-name">{{plugin.name}}</span>
                                <span class="settings-integration-detail">{{plugin.detail}}</span>
                                <span class="settings-integration-controls">
                                    <ui-button size="sm" variant="ghost" :label="detailToggleLabel" @action="plugin.inspect"></ui-button>
                                    <ui-button size="sm" variant="outline" :label="pluginActivateLabel" @action="plugin.activate"></ui-button>
                                    <ui-button size="sm" variant="outline" tone="danger" :dangerConfirm="true" :dangerConfirmLabel="pluginRemoveConfirmLabel" :label="pluginRemoveLabel" @action="plugin.remove"></ui-button>
                                </span>
                                <div class="settings-integration-plugin-detail" v-if="plugin.lines.length">
                                    <p class="settings-integration-plugin-line" v-for="line in plugin.lines">{{line}}</p>
                                </div>
                            </li>
                        </ul>
                        <p class="settings-integration-empty" v-else>{{pluginsEmpty}}</p>
                    </div>
                    <div class="settings-integration-group" data-integration-group="skills">
                        <h4 class="settings-integration-heading">{{skillsTitle}}</h4>
                        <ul class="settings-integration-list" v-if="skillRows.length">
                            <li class="settings-integration-row has-controls" v-for="skill in skillRows" trackBy="id">
                                <span class="settings-integration-name">{{skill.id}}</span>
                                <span class="settings-integration-detail">{{skill.summary}}</span>
                                <span class="settings-integration-controls">
                                    <ui-button size="sm" variant="ghost" :label="detailToggleLabel" @action="skill.inspect"></ui-button>
                                </span>
                                <div class="settings-integration-plugin-detail" v-if="skill.lines.length">
                                    <p class="settings-integration-plugin-line" v-for="line in skill.lines">{{line}}</p>
                                </div>
                            </li>
                        </ul>
                        <p class="settings-integration-empty" v-else>{{skillsEmpty}}</p>
                    </div>
                    <div class="settings-integration-group" data-integration-group="hooks">
                        <div class="settings-integration-heading-row">
                            <h4 class="settings-integration-heading">{{hooksTitle}}</h4>
                            <ui-button v-if="canTrustHooks" className="settings-hooks-trust" size="sm" variant="outline" tone="accent" :label="hooksTrustLabel" :dangerConfirm="true" :dangerConfirmLabel="hooksTrustConfirmLabel" @action="trustHooks"></ui-button>
                            <ui-button v-if="canUntrustHooks" className="settings-hooks-untrust" size="sm" variant="outline" tone="danger" :label="hooksUntrustLabel" :dangerConfirm="true" :dangerConfirmLabel="hooksUntrustConfirmLabel" @action="untrustHooks"></ui-button>
                        </div>
                        <ul class="settings-integration-list" v-if="hooks.length">
                            <li class="settings-integration-row" v-for="hook in hooks" trackBy="id">
                                <span class="settings-integration-name">{{hook.stage}}</span>
                                <span class="settings-integration-detail">{{hook.detail}}</span>
                                <span class="ui-badge settings-integration-meta"
                                    v-if="hook.trusted === true">{{hookTrustedLabel}}</span>
                                <span class="ui-badge settings-integration-meta"
                                    v-else-if="hook.trusted === false">{{hookUntrustedLabel}}</span>
                            </li>
                        </ul>
                        <p class="settings-integration-empty" v-else>{{hooksEmpty}}</p>
                    </div>
                </div>
            </section>
            <ui-empty v-if="!pageRows.length" icon="search" :title="emptyLabel"
                :hint="emptyHint"></ui-empty>
            <footer class="settings-page-foot">
                <span class="settings-page-hint">{{hint}}</span>
                <ui-kbd :keys="['esc']"></ui-kbd>
            </footer>
        </div>
    </div>
    `
})
export class AgentConsoleSettingsPageComponent implements OnDestroy {
    constructor(
        private state: AgentConsoleSessionState,
        @Optional() private translator?: TranslatorService
    ) {
    }

    onDestroy(): void {
        this.endKeybindCapture();
    }

    protected label(key: string, fallback: string, params?: Record<string, any>): string {
        // Track the shared locale so switching language in the console reruns
        // this page's bindings and align the page app's translator with it.
        void this.state.localeRevision;
        const locale = String(this.state.localeState?.locale || this.state.translator?.currentLocale || '').trim();
        if (locale && this.translator && typeof this.translator.availableLocales?.includes === 'function'
            && this.translator.availableLocales.includes(locale)
            && this.translator.currentLocale !== locale) {
            this.translator.setLocale?.(locale);
        }
        return formatAgentUiLabel(this.translator, key, fallback, params);
    }

    get open(): boolean {
        return this.state.settingsPageOpen === true;
    }

    get title(): string {
        return this.state.settingsCenterTitle || this.label('agent.menu.settings.title', 'Settings');
    }

    get meta(): string {
        return this.state.settingsCenterMeta;
    }

    get hint(): string {
        return this.label('agent.menu.settings.pageHint', 'Changes save immediately');
    }

    get query(): string {
        return this.state.settingsCenterQuery || '';
    }

    get searchPlaceholder(): string {
        return this.label('agent.menu.settings.pageSearchPlaceholder', 'Search settings');
    }

    get closeLabel(): string {
        return this.label('agent.menu.settings.pageClose', 'Close settings');
    }

    get applyLabel(): string {
        return this.label('agent.menu.settings.pageApply', 'Open');
    }

    get resetLabel(): string {
        return this.label('agent.menu.settings.pageReset', 'Reset');
    }

    get emptyLabel(): string {
        return this.label('agent.menu.settings.emptyResults', 'No matching settings');
    }

    get emptyHint(): string {
        return this.label('agent.menu.settings.pageEmptyHint', 'Try another query or pick another section.');
    }

    get onLabel(): string {
        return this.label('agent.menu.settings.stateOn', 'on');
    }

    get offLabel(): string {
        return this.label('agent.menu.settings.stateOff', 'off');
    }

    get showTrust(): boolean { return !this.state.settingsCenterQuery && this.state.settingsCenterSection === 'permissions'; }

    get trust(): AgentConsoleSettingsTrustView {
        return settingsTrustView(
            this.state.settingsWorkspaceTrusted,
            this.state.workspace || '-',
            (key, fallback, params) => this.label(key, fallback, params)
        );
    }

    get showKeybinds(): boolean { return !this.state.settingsCenterQuery && this.state.settingsCenterSection === 'keybinds'; }

    get recordingId(): string {
        return this.state.settingsKeybindRecordingId || '';
    }

    get pageKeybindings(): AgentConsoleSettingsPageKeybinding[] {
        const recordingId = this.recordingId;
        return (this.state.settingsKeybinds || []).map(binding => ({
            ...binding,
            recording: recordingId === binding.id,
            change: () => this.beginKeybindChange(binding),
            unbind: () => this.unbindKeybind(binding)
        }));
    }

    get keybindsTitle(): string {
        return this.label('agent.menu.settings.keybindsEffective', 'Effective keybindings');
    }

    get keybindsHint(): string {
        return this.label('agent.menu.settings.keybindsEffectiveHint', 'Select Change and press a key; Unbind removes it; reset restores the defaults.');
    }

    get changeLabel(): string {
        return this.label('agent.menu.settings.keybindsChange', 'Change');
    }

    get unbindLabel(): string {
        return this.label('agent.menu.settings.keybindsUnbind', 'Unbind');
    }

    get recordingHint(): string {
        return this.label('agent.menu.settings.keybindsRecording', 'Press a key… (Esc cancels)');
    }

    get keybindsEmpty(): string {
        return this.label('agent.menu.settings.keybindsEffectiveEmpty', 'No key bindings to show.');
    }

    get showIntegrations(): boolean { return !this.state.settingsCenterQuery && this.state.settingsCenterSection === 'integrations'; }

    get mcpTools(): Array<{ name: string; active: boolean }> {
        return (this.state.tools || [])
            .filter((tool: any) => String(tool?.name || '').startsWith('mcp.'))
            .map((tool: any) => ({ name: String(tool.name), active: tool.active === true }));
    }

    get pluginRows(): AgentConsoleSettingsPluginRow[] {
        return settingsPluginRows(this.state);
    }

    get detailToggleLabel(): string {
        return this.label('agent.menu.settings.integrationDetails', 'Details');
    }

    get pluginActivateLabel(): string { return this.label('agent.menu.settings.pluginsActivate', 'Activate'); }
    get pluginRemoveLabel(): string { return this.label('agent.menu.settings.pluginsRemove', 'Remove'); }
    get pluginRemoveConfirmLabel(): string { return this.label('agent.menu.settings.pluginsConfirmRemove', 'Confirm remove'); }
    get hooksTrustLabel(): string { return this.label('agent.menu.settings.hooksTrustAction', 'Trust hooks'); }
    get hooksTrustConfirmLabel(): string { return this.label('agent.menu.settings.trustConfirmAction', 'Confirm trust'); }
    get hooksUntrustLabel(): string { return this.label('agent.menu.settings.hooksUntrustAction', 'Revoke hook trust'); }
    get hooksUntrustConfirmLabel(): string { return this.label('agent.menu.settings.hooksUntrustConfirmAction', 'Confirm revoke'); }
    get canTrustHooks(): boolean { return (this.state.settingsHooks || []).some(hook => hook.trusted === false); }
    get canUntrustHooks(): boolean { return (this.state.settingsHooks || []).some(hook => hook.trusted === true); }
    trustHooks(): Promise<void> | void { return this.state.settingsPageHooksTrustAction?.(); }
    untrustHooks(): Promise<void> | void { return this.state.settingsPageHooksUntrustAction?.(); }

    get skillRows(): AgentConsoleSettingsSkillRow[] {
        return settingsSkillRows(this.state);
    }

    get hooks(): AgentConsoleSettingsHook[] {
        return this.state.settingsHooks || [];
    }

    get integrationsTitle(): string {
        return this.label('agent.menu.settings.integrationsInstalled', 'Installed integrations');
    }

    get integrationsHint(): string {
        return this.label('agent.menu.settings.integrationsInstalledHint', 'Plugins can be activated or removed here; MCP tools follow the rows above.');
    }

    get mcpToolsTitle(): string {
        return this.label('agent.menu.settings.integrationsMcpTools', 'MCP tools');
    }

    get mcpToolsEmpty(): string {
        return this.label('agent.menu.settings.integrationsMcpEmpty', 'No MCP tools are registered.');
    }

    get pluginsTitle(): string {
        return this.label('agent.menu.settings.integrationsPlugins', 'Installed plugins');
    }

    get pluginsEmpty(): string {
        return this.label('agent.menu.settings.integrationsPluginsEmpty', 'No plugins are installed.');
    }

    get skillsTitle(): string {
        return this.label('agent.menu.settings.integrationsSkills', 'Installed skills');
    }

    get skillsEmpty(): string {
        return this.label('agent.menu.settings.integrationsSkillsEmpty', 'No skills are available.');
    }

    get hooksTitle(): string {
        return this.label('agent.menu.settings.integrationsHooks', 'Lifecycle hooks');
    }

    get hooksEmpty(): string {
        return this.label('agent.menu.settings.integrationsHooksEmpty', 'No lifecycle hooks are declared.');
    }

    get hookTrustedLabel(): string {
        return this.label('agent.menu.settings.hooksTrusted', 'trusted');
    }

    get hookUntrustedLabel(): string {
        return this.label('agent.menu.settings.hooksUntrusted', 'untrusted');
    }

    get mcpActiveLabel(): string {
        return this.label('agent.menu.settings.mcpToolActive', 'active');
    }

    get mcpInactiveLabel(): string {
        return this.label('agent.menu.settings.mcpToolInactive', 'inactive');
    }

    get rows(): AgentConsoleSettingsRow[] {
        return this.state.settingsCenterRows || [];
    }

    get pageRows(): AgentConsoleSettingsPageRow[] {
        return this.rows.map(row => ({
            ...row,
            action: () => { void this.state.settingsPagePickAction?.(row.id); },
            reset: () => { void this.state.settingsPageResetAction?.(row.id); },
            toggle: () => { void this.state.settingsPagePickAction?.(row.id); },
            select: (event: any) => {
                void this.state.settingsPageValueAction?.(row.id, String(event?.target?.value ?? ''));
            }
        }));
    }

    get pageSections(): AgentConsoleSettingsPageSection[] {
        const active = this.state.settingsCenterSection;
        return AGENT_CONSOLE_SETTINGS_SECTIONS.map(section => ({
            id: section.id,
            label: settingsCenterLabel(this.translator, section.labelKey, section.labelFallback),
            active: section.id === active,
            action: () => {
                this.endKeybindCapture();
                void this.state.settingsPageSectionAction?.(section.id);
            }
        }));
    }

    onQuery = (value: string): void => {
        this.endKeybindCapture();
        this.state.settingsPageQueryAction?.(value || '');
    };

    clearQuery = (): void => {
        this.endKeybindCapture();
        this.state.settingsPageQueryAction?.('');
    };

    close = (): void => {
        this.endKeybindCapture();
        void this.state.settingsPageCloseAction?.();
    };

    /** Capture the next key for a global binding (vim bindings stay read-only). */
    beginKeybindChange = (binding: AgentConsoleSettingsKeybinding): void => {
        if (!binding?.editable) {
            return;
        }
        this.endKeybindCapture();
        this.state.settingsKeybindRecordingId = binding.id;
        this.state.settingsKeybindCaptureAction = (event) => this.captureKeybinding(binding, event);
    };

    /**
     * Routes one browser key while recording. The web capture router calls this
     * before shell shortcuts and modal Escape, so cancelling a capture never
     * closes the page and Ctrl/Cmd combinations are recorded instead of firing.
     */
    private captureKeybinding(
        binding: AgentConsoleSettingsKeybinding,
        event: any
    ): boolean {
        const key = String(event?.key || '');
        if (!key) {
            return false;
        }
        event?.preventDefault?.();
        event?.stopPropagation?.();
        event?.stopImmediatePropagation?.();
        if (!this.open) {
            this.endKeybindCapture();
            return true;
        }
        if (key === 'Escape') {
            this.endKeybindCapture();
            return true;
        }
        // Wait for the actual key; modifiers alone are not a binding.
        if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Dead'].includes(key)) {
            return true;
        }
        const sequence = normalizeAgentConsoleBrowserKey(key, event);
        if (!sequence) {
            return true;
        }
        this.endKeybindCapture();
        void this.state.settingsPageKeybindAction?.({ ...binding }, sequence);
        return true;
    }

    /** Trust the workspace through the gateway RPC (two-click confirm). */
    trustWorkspace = (): void => {
        this.endKeybindCapture();
        void this.state.settingsPageTrustAction?.();
    };
    untrustWorkspace = (): void => { this.endKeybindCapture(); void this.state.settingsPageTrustAction?.(true); };

    unbindKeybind = (binding: AgentConsoleSettingsKeybinding): void => {
        if (!binding?.editable) {
            return;
        }
        this.endKeybindCapture();
        void this.state.settingsPageKeybindAction?.({ ...binding }, null);
    };

    private endKeybindCapture(): void {
        this.state.settingsKeybindCaptureAction = undefined;
        this.state.settingsKeybindRecordingId = '';
    }

    onKeydown = (event: any): void => {
        if (String(event?.key || '') !== 'Escape') {
            return;
        }
        // Esc closes the page; the search field owns every other key.
        event?.preventDefault?.();
        this.close();
    };
}

/**
 * Declares the web settings page next to the shared primitives it renders.
 * Hosts (browser adapter/tests) mount this module in their own application so
 * the page never joins the terminal component tree.
 */
@Module({
    imports: [
        BadgeModule,
        ButtonModule,
        EmptyStateModule,
        KbdModule,
        SearchFieldModule,
        SwitchModule
    ],
    declarations: [AgentConsoleSettingsPageComponent, AgentConsoleSettingsApprovalRulesCardComponent],
    exports: [AgentConsoleSettingsPageComponent]
})
export class AgentConsoleSettingsPageModule {}
