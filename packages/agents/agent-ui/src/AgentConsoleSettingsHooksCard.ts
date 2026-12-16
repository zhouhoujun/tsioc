import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { ButtonModule } from '@tsdi/components/ui/button';
import { AGENT_HOOK_STAGES, AGENT_HOOK_TRANSPORTS } from '@tsdi/agent';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { AgentConsoleSettingsHook } from './AgentConsoleSettingsIntegrations';
import type { AgentConsoleSettingsHookDraft } from './AgentConsoleSettingsIntegrationActions';

/** Row + the per-row closures the card binds to component `action` inputs. */
interface AgentConsoleSettingsHookRowView extends AgentConsoleSettingsHook {
    edit?: () => void;
    remove?: () => void;
}

/** Draft fields are strings so the inputs bind without coercion on every keystroke. */
interface AgentConsoleSettingsHookDraftView {
    stage: string;
    type: string;
    name: string;
    target: string;
    timeoutMs: string;
    args: string;
    cwd: string;
    method: string;
    server: string;
    index?: number;
}

/**
 * Web settings page lifecycle-hook card.
 *
 * The terminal keeps `/hooks` and the settings overlay; the browser lists the
 * `hooks.json` declarations inline and edits them through
 * `hooks.declaration.save`/`remove`, so declaration edits (which change the
 * hook hash and therefore its trust) no longer require leaving the page.
 */
@Component({
    selector: 'agent-console-settings-hooks',
    imports: [ButtonModule],
    template: `
    <div class="settings-integration-group" data-integration-group="hooks">
        <div class="settings-integration-heading-row">
            <h4 class="settings-integration-heading">{{title}}</h4>
            <ui-button v-if="canTrust" className="settings-hooks-trust" size="sm" variant="outline" tone="accent"
                :label="trustLabel" :dangerConfirm="true" :dangerConfirmLabel="trustConfirmLabel"
                @action="trust"></ui-button>
            <ui-button v-if="canUntrust" className="settings-hooks-untrust" size="sm" variant="outline" tone="danger"
                :label="untrustLabel" :dangerConfirm="true" :dangerConfirmLabel="untrustConfirmLabel"
                @action="untrust"></ui-button>
        </div>
        <p class="settings-integration-hint" v-if="rows.length">{{hint}}</p>
        <ul class="settings-integration-list" v-if="rows.length">
            <li class="settings-integration-row settings-hook-row" v-for="hook in rows" trackBy="id">
                <span class="settings-integration-name">{{hook.stage}}</span>
                <span class="settings-integration-detail">{{hook.detail}}</span>
                <span class="ui-badge settings-integration-meta" v-if="hook.trusted === true">{{trustedLabel}}</span>
                <span class="ui-badge settings-integration-meta" v-else-if="hook.trusted === false">{{untrustedLabel}}</span>
                <span class="settings-integration-controls" v-if="hook.declared">
                    <ui-button size="sm" variant="ghost" :label="editLabel" @action="hook.edit"></ui-button>
                    <ui-button size="sm" variant="outline" tone="danger" :label="removeLabel"
                        :dangerConfirm="true" :dangerConfirmLabel="removeConfirmLabel" @action="hook.remove"></ui-button>
                </span>
            </li>
        </ul>
        <p class="settings-integration-empty" v-else>{{emptyLabel}}</p>
        <div class="settings-hook-editor" data-hook-editor="true">
            <select class="settings-page-select" :value="draft.stage" [attr.aria-label]="stageLabel"
                @change="onStage($event)">
                <option v-for="stage in stages" [value]="stage" [selected]="stage === draft.stage">{{stage}}</option>
            </select>
            <select class="settings-page-select" :value="draft.type" [attr.aria-label]="typeLabel"
                @change="onType($event)">
                <option v-for="type in types" [value]="type" [selected]="type === draft.type">{{type}}</option>
            </select>
            <input class="settings-page-input settings-hook-name" type="text" autocomplete="off" spellcheck="false"
                :value="draft.name" [attr.placeholder]="nameLabel" [attr.aria-label]="nameLabel"
                @input="onName($event)" />
            <input class="settings-page-input settings-hook-target" type="text" autocomplete="off" spellcheck="false"
                :value="draft.target" [attr.placeholder]="targetLabel" [attr.aria-label]="targetLabel"
                @input="onTarget($event)" />
            <input class="settings-page-input settings-hook-timeout" type="number" min="0"
                :value="draft.timeoutMs" [attr.placeholder]="timeoutLabel" [attr.aria-label]="timeoutLabel"
                @input="onTimeout($event)" />
            <input class="settings-page-input settings-hook-args" v-if="draft.type === 'command'" type="text"
                autocomplete="off" spellcheck="false" :value="draft.args" [attr.placeholder]="argsLabel"
                [attr.aria-label]="argsLabel" @input="onArgs($event)" />
            <input class="settings-page-input settings-hook-cwd" v-if="draft.type === 'command'" type="text"
                autocomplete="off" spellcheck="false" :value="draft.cwd" [attr.placeholder]="cwdLabel"
                [attr.aria-label]="cwdLabel" @input="onCwd($event)" />
            <select class="settings-page-select settings-hook-method" v-if="draft.type === 'http'"
                :value="draft.method" [attr.aria-label]="methodLabel" @change="onMethod($event)">
                <option value="" [selected]="draft.method === ''">{{methodDefaultLabel}}</option>
                <option value="GET" [selected]="draft.method === 'GET'">GET</option>
                <option value="POST" [selected]="draft.method === 'POST'">POST</option>
            </select>
            <input class="settings-page-input settings-hook-server" v-if="draft.type === 'mcp'" type="text"
                autocomplete="off" spellcheck="false" :value="draft.server" [attr.placeholder]="serverLabel"
                [attr.aria-label]="serverLabel" @input="onServer($event)" />
            <ui-button size="sm" variant="outline" tone="accent" :label="submitLabel" :disabled="!canSubmit"
                @action="submit"></ui-button>
            <ui-button size="sm" variant="ghost" :label="resetLabel" @action="reset"></ui-button>
        </div>
    </div>
    `
})
export class AgentConsoleSettingsHooksCardComponent {
    stages = AGENT_HOOK_STAGES;
    types = AGENT_HOOK_TRANSPORTS;
    draft: AgentConsoleSettingsHookDraftView = {
        stage: AGENT_HOOK_STAGES[0],
        type: 'command',
        name: '',
        target: '',
        timeoutMs: '',
        args: '',
        cwd: '',
        method: '',
        server: ''
    };

    constructor(
        private state: AgentConsoleSessionState,
        @Optional() private translator?: TranslatorService
    ) {
    }

    protected label(key: string, fallback: string, params?: Record<string, any>): string {
        void this.state.localeRevision;
        const locale = String(this.state.localeState?.locale || this.state.translator?.currentLocale || '').trim();
        if (locale && this.translator && typeof this.translator.availableLocales?.includes === 'function'
            && this.translator.availableLocales.includes(locale)
            && this.translator.currentLocale !== locale) {
            this.translator.setLocale?.(locale);
        }
        return formatAgentUiLabel(this.translator, key, fallback, params);
    }

    get rows(): AgentConsoleSettingsHookRowView[] {
        return (this.state.settingsHooks || []).map(hook => ({
            ...hook,
            edit: () => this.edit(hook),
            remove: () => this.remove(hook)
        }));
    }

    get canTrust(): boolean {
        return (this.state.settingsHooks || []).some(hook => hook.trusted === false);
    }

    get canUntrust(): boolean {
        return (this.state.settingsHooks || []).some(hook => hook.trusted === true);
    }

    get canSubmit(): boolean {
        return !!String(this.draft.target || '').trim();
    }

    get submitLabel(): string {
        return typeof this.draft.index === 'number'
            ? this.label('agent.menu.settings.hooksInlineSave', 'Save hook')
            : this.label('agent.menu.settings.hooksInlineAdd', 'Add hook');
    }

    get title(): string {
        return this.label('agent.menu.settings.integrationsHooks', 'Lifecycle hooks');
    }

    get hint(): string {
        return this.label(
            'agent.menu.settings.hooksInlineHint',
            'Declared in hooks.json under the CLI root; editing a hook revokes its trust until you trust it again.'
        );
    }

    get emptyLabel(): string {
        return this.label('agent.menu.settings.integrationsHooksEmpty', 'No lifecycle hooks are declared.');
    }

    get editorLabel(): string {
        return this.label('agent.menu.settings.hooksInlineEditor', 'Add a lifecycle hook');
    }

    get stageLabel(): string {
        return this.label('agent.menu.settings.hooksInlineStage', 'Stage');
    }

    get typeLabel(): string {
        return this.label('agent.menu.settings.hooksInlineType', 'Transport');
    }

    get nameLabel(): string {
        return this.label('agent.menu.settings.hooksInlineName', 'Name (optional)');
    }

    get timeoutLabel(): string {
        return this.label('agent.menu.settings.hooksInlineTimeout', 'Timeout ms (optional)');
    }

    get argsLabel(): string {
        return this.label('agent.menu.settings.hooksInlineArgs', 'Arguments (comma separated, optional)');
    }

    get cwdLabel(): string {
        return this.label('agent.menu.settings.hooksInlineCwd', 'Working directory (optional)');
    }

    get methodLabel(): string {
        return this.label('agent.menu.settings.hooksInlineMethod', 'HTTP method');
    }

    get methodDefaultLabel(): string {
        return this.label('agent.menu.settings.hooksInlineMethodDefault', 'Default');
    }

    get serverLabel(): string {
        return this.label('agent.menu.settings.hooksInlineServer', 'MCP server (optional)');
    }

    get targetLabel(): string {
        switch (this.draft.type) {
            case 'http': return this.label('agent.menu.settings.hooksInlineUrl', 'URL');
            case 'mcp': return this.label('agent.menu.settings.hooksInlineTool', 'MCP tool');
            case 'prompt': return this.label('agent.menu.settings.hooksInlinePrompt', 'Prompt');
            case 'subagent': return this.label('agent.menu.settings.hooksInlineAgent', 'Agent');
            default: return this.label('agent.menu.settings.hooksInlineCommand', 'Command');
        }
    }

    get editLabel(): string {
        return this.label('agent.menu.settings.hooksInlineEdit', 'Edit');
    }

    get removeLabel(): string {
        return this.label('agent.menu.settings.hooksInlineRemove', 'Remove');
    }

    get removeConfirmLabel(): string {
        return this.label('agent.menu.settings.hooksInlineRemoveConfirm', 'Confirm remove');
    }

    get resetLabel(): string {
        return this.label('agent.menu.settings.hooksInlineReset', 'New hook');
    }

    get trustLabel(): string {
        return this.label('agent.menu.settings.hooksTrustAction', 'Trust hooks');
    }

    get trustConfirmLabel(): string {
        return this.label('agent.menu.settings.trustConfirmAction', 'Confirm trust');
    }

    get untrustLabel(): string {
        return this.label('agent.menu.settings.hooksUntrustAction', 'Revoke hook trust');
    }

    get untrustConfirmLabel(): string {
        return this.label('agent.menu.settings.hooksUntrustConfirmAction', 'Confirm revoke');
    }

    get trustedLabel(): string {
        return this.label('agent.menu.settings.hooksTrusted', 'trusted');
    }

    get untrustedLabel(): string {
        return this.label('agent.menu.settings.hooksUntrusted', 'untrusted');
    }

    trust(): Promise<void> | void {
        return this.state.settingsPageHooksTrustAction?.();
    }

    untrust(): Promise<void> | void {
        return this.state.settingsPageHooksUntrustAction?.();
    }

    // Inline DOM handlers (`@change="onStage($event)"`) are evaluated on the
    // component proxy; arrow class fields would capture the raw instance and
    // their draft writes would never reach the bindings.
    onStage(event: any): void {
        this.draft.stage = String(event?.target?.value || this.draft.stage);
    }

    onType(event: any): void {
        this.draft.type = String(event?.target?.value || this.draft.type);
    }

    onName(event: any): void {
        this.draft.name = String(event?.target?.value ?? '');
    }

    onTarget(event: any): void {
        this.draft.target = String(event?.target?.value ?? '');
    }

    onTimeout(event: any): void {
        this.draft.timeoutMs = String(event?.target?.value ?? '');
    }

    onArgs(event: any): void {
        this.draft.args = String(event?.target?.value ?? '');
    }

    onCwd(event: any): void {
        this.draft.cwd = String(event?.target?.value ?? '');
    }

    onMethod(event: any): void {
        const value = String(event?.target?.value ?? '');
        this.draft.method = value === 'GET' || value === 'POST' ? value : '';
    }

    onServer(event: any): void {
        this.draft.server = String(event?.target?.value ?? '');
    }

    // Component `@action` inputs bind plain method references to the parent
    // context, so these stay reactive without arrow fields.
    submit(): void {
        const target = String(this.draft.target || '').trim();
        if (!target) return;
        const timeout = Number(this.draft.timeoutMs);
        const type = this.draft.type as AgentConsoleSettingsHookDraft['type'];
        const input: AgentConsoleSettingsHookDraft = {
            stage: this.draft.stage,
            type,
            target,
            name: String(this.draft.name || '').trim(),
            ...(typeof this.draft.index === 'number' ? { index: this.draft.index } : {}),
            ...(isFinite(timeout) && timeout > 0 ? { timeoutMs: Math.round(timeout) } : {}),
            args: String(this.draft.args || '').split(',').map(arg => arg.trim()).filter(Boolean),
            cwd: String(this.draft.cwd || '').trim(),
            ...(this.draft.method === 'GET' || this.draft.method === 'POST' ? { method: this.draft.method } : {}),
            server: String(this.draft.server || '').trim()
        };
        void Promise.resolve(this.state.settingsPageHookSaveAction?.(input)).then(saved => {
            if (saved !== false) {
                this.reset();
            }
        });
    }

    reset(): void {
        this.draft = {
            stage: this.draft.stage,
            type: this.draft.type,
            name: '',
            target: '',
            timeoutMs: '',
            args: '',
            cwd: '',
            method: '',
            server: ''
        };
    }

    protected edit(hook: AgentConsoleSettingsHook): void {
        if (typeof hook.index !== 'number') return;
        this.draft = {
            stage: hook.stage,
            type: hook.type || 'command',
            name: hook.name || '',
            target: hook.target || '',
            timeoutMs: typeof hook.timeoutMs === 'number' ? String(hook.timeoutMs) : '',
            args: Array.isArray(hook.args) ? hook.args.join(', ') : '',
            cwd: hook.cwd || '',
            method: hook.method === 'GET' || hook.method === 'POST' ? hook.method : '',
            server: hook.server || '',
            index: hook.index
        };
    }

    protected remove(hook: AgentConsoleSettingsHook): void {
        if (typeof hook.index !== 'number') return;
        void this.state.settingsPageHookRemoveAction?.({ stage: hook.stage, index: hook.index });
        if (this.draft.index === hook.index && this.draft.stage === hook.stage) {
            this.reset();
        }
    }
}
