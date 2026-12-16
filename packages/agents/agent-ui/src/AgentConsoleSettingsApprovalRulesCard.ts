import { Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { ButtonModule } from '@tsdi/components/ui/button';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import {
    AGENT_CONSOLE_APPROVAL_RULE_ACTIONS,
    AGENT_CONSOLE_APPROVAL_RULE_CATEGORIES,
    settingsApprovalCategoryNames,
    settingsApprovalRuleRows,
    type AgentConsoleApprovalRuleActionName,
    type AgentConsoleApprovalRuleCategory,
    type AgentConsoleSettingsApprovalRuleRow
} from './AgentConsoleSettingsApprovalRulesView';

/** Row + the per-row closures the card binds to component `action` inputs. */
interface AgentConsoleSettingsApprovalRuleRowView extends AgentConsoleSettingsApprovalRuleRow {
    edit?: () => void;
    moveUp?: () => void;
    moveDown?: () => void;
    remove?: () => void;
}

/**
 * Web settings page approval-rule cards.
 *
 * The terminal keeps its picker panel (`openApprovalRulesPanel`); the browser
 * renders the same ordered workspace/session lists inline so editing rules no
 * longer closes the page. Every button hands one edit to
 * `settingsPageApprovalRuleAction`, which persists through the shared
 * `AgentConsoleApprovalRuleCommands` helpers.
 */
@Component({
    selector: 'agent-console-settings-approval-rules',
    imports: [ButtonModule],
    template: `
    <div class="settings-approval-cards" v-if="visible" data-settings-approval="true">
        <section class="ui-card settings-approval-card" data-settings-approval-scope="workspace">
            <header class="ui-card-header">
                <div class="ui-card-heading">
                    <h3 class="ui-card-title" role="heading" aria-level="3">{{title}}</h3>
                    <p class="ui-card-subtitle">{{hint}}</p>
                </div>
                <span class="ui-card-meta">{{workspaceRows.length}}</span>
            </header>
            <div class="ui-card-body">
                <ul class="settings-integration-list" v-if="workspaceRows.length">
                    <li class="settings-integration-row has-controls" v-for="rule in workspaceRows">
                        <span class="settings-integration-name">{{rule.label}}</span>
                        <span class="settings-integration-detail"></span>
                        <span class="settings-integration-controls">
                            <ui-button size="sm" variant="ghost" v-if="rule.edit" :label="editLabel"
                                @action="rule.edit"></ui-button>
                            <ui-button size="sm" variant="ghost" :label="moveUpLabel" :disabled="!rule.canMoveUp"
                                @action="rule.moveUp"></ui-button>
                            <ui-button size="sm" variant="ghost" :label="moveDownLabel" :disabled="!rule.canMoveDown"
                                @action="rule.moveDown"></ui-button>
                            <ui-button size="sm" variant="outline" tone="danger" :label="removeLabel"
                                @action="rule.remove"></ui-button>
                        </span>
                    </li>
                </ul>
                <p class="settings-integration-empty" v-else>{{emptyLabel}}</p>
                <div class="settings-approval-add">
                    <select class="settings-page-select" :value="addAction" [attr.aria-label]="actionLabel"
                        @change="onAddAction($event)">
                        <option v-for="action in actions" [value]="action" [selected]="action === addAction">{{action}}</option>
                    </select>
                    <select class="settings-page-select" :value="addCategory" [attr.aria-label]="categoryLabel"
                        @change="onAddCategory($event)">
                        <option v-for="category in categories" [value]="category" [selected]="category === addCategory"
                            title="{{categoryNames(category)}}">{{category}}</option>
                    </select>
                    <input class="settings-approval-names" type="text" autocomplete="off" spellcheck="false"
                        [value]="addNames" [placeholder]="namesPlaceholder" [attr.aria-label]="namesLabel"
                        @input="onAddNames($event)" />
                    <input class="settings-approval-resource" type="text" autocomplete="off" spellcheck="false"
                        [value]="addResource" [placeholder]="resourcePlaceholder" [attr.aria-label]="resourceLabel"
                        @input="onAddResource($event)" />
                    <ui-button size="sm" variant="outline" tone="accent" :label="editingScope === 'workspace' ? saveLabel : addLabel"
                        @action="addWorkspace"></ui-button>
                    <ui-button size="sm" variant="ghost" v-if="editingScope === 'workspace'" :label="cancelEditLabel"
                        @action="cancelEdit"></ui-button>
                    <ui-button size="sm" variant="ghost" :label="resetLabel" @action="resetWorkspace"></ui-button>
                </div>
            </div>
        </section>
        <section class="ui-card settings-approval-card" v-if="hasSession" data-settings-approval-scope="session">
            <header class="ui-card-header">
                <div class="ui-card-heading">
                    <h3 class="ui-card-title" role="heading" aria-level="3">{{sessionTitle}}</h3>
                    <p class="ui-card-subtitle">{{sessionHint}}</p>
                </div>
                <span class="ui-card-meta">{{sessionRows.length}}</span>
            </header>
            <div class="ui-card-body">
                <ul class="settings-integration-list" v-if="sessionRows.length">
                    <li class="settings-integration-row has-controls" v-for="rule in sessionRows">
                        <span class="settings-integration-name">{{rule.label}}</span>
                        <span class="settings-integration-detail"></span>
                        <span class="settings-integration-controls">
                            <ui-button size="sm" variant="ghost" v-if="rule.edit" :label="editLabel"
                                @action="rule.edit"></ui-button>
                            <ui-button size="sm" variant="outline" tone="danger" :label="removeLabel"
                                @action="rule.remove"></ui-button>
                        </span>
                    </li>
                </ul>
                <p class="settings-integration-empty" v-else>{{sessionEmptyLabel}}</p>
                <div class="settings-approval-add">
                    <select class="settings-page-select" :value="addAction" [attr.aria-label]="actionLabel"
                        @change="onAddAction($event)">
                        <option v-for="action in actions" [value]="action" [selected]="action === addAction">{{action}}</option>
                    </select>
                    <select class="settings-page-select" :value="addCategory" [attr.aria-label]="categoryLabel"
                        @change="onAddCategory($event)">
                        <option v-for="category in categories" [value]="category" [selected]="category === addCategory"
                            title="{{categoryNames(category)}}">{{category}}</option>
                    </select>
                    <input class="settings-approval-names" type="text" autocomplete="off" spellcheck="false"
                        [value]="addNames" [placeholder]="namesPlaceholder" [attr.aria-label]="namesLabel"
                        @input="onAddNames($event)" />
                    <input class="settings-approval-resource" type="text" autocomplete="off" spellcheck="false"
                        [value]="addResource" [placeholder]="resourcePlaceholder" [attr.aria-label]="resourceLabel"
                        @input="onAddResource($event)" />
                    <ui-button size="sm" variant="outline" tone="accent" :label="editingScope === 'session' ? saveLabel : addLabel"
                        @action="addSession"></ui-button>
                    <ui-button size="sm" variant="ghost" v-if="editingScope === 'session'" :label="cancelEditLabel"
                        @action="cancelEdit"></ui-button>
                    <ui-button size="sm" variant="ghost" :label="clearLabel" @action="clearSession"></ui-button>
                </div>
            </div>
        </section>
    </div>
    `
})
export class AgentConsoleSettingsApprovalRulesCardComponent {
    actions = AGENT_CONSOLE_APPROVAL_RULE_ACTIONS;
    categories = AGENT_CONSOLE_APPROVAL_RULE_CATEGORIES;
    addAction: AgentConsoleApprovalRuleActionName = 'ask';
    addCategory: AgentConsoleApprovalRuleCategory = 'sandbox';
    addNames = '';
    addResource = '';
    editingScope: '' | 'workspace' | 'session' = '';
    editingIndex = -1;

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

    get visible(): boolean {
        return this.state.settingsPageOpen === true
            && this.state.settingsCenterSection === 'permissions'
            && !this.state.settingsCenterQuery;
    }

    get hasSession(): boolean {
        return !!this.state.sessionId;
    }

    get workspaceRows(): AgentConsoleSettingsApprovalRuleRowView[] {
        return settingsApprovalRuleRows(this.state.settingsApprovalRulesView?.workspace).map(row => ({
            ...row,
            ...(this.canEditRule('workspace', row.index) ? { edit: () => this.startEdit('workspace', row.index) } : {}),
            moveUp: () => this.moveWorkspace(row.index, -1),
            moveDown: () => this.moveWorkspace(row.index, 1),
            remove: () => this.removeWorkspace(row.index)
        }));
    }

    get sessionRows(): AgentConsoleSettingsApprovalRuleRowView[] {
        return settingsApprovalRuleRows(this.state.settingsApprovalRulesView?.session).map(row => ({
            ...row,
            ...(this.canEditRule('session', row.index) ? { edit: () => this.startEdit('session', row.index) } : {}),
            remove: () => this.removeSession(row.index)
        }));
    }

    get title(): string {
        return this.label('agent.menu.settings.approvalRulesInlineTitle', 'Approval rules');
    }

    get hint(): string {
        return this.label('agent.menu.settings.approvalRulesInlineHint', 'Ordered rules; the last match wins. Changes apply to the next approval.');
    }

    get sessionTitle(): string {
        return this.label('agent.menu.settings.approvalRulesInlineSessionTitle', 'Session approval rules');
    }

    get sessionHint(): string {
        return this.label('agent.menu.settings.approvalRulesInlineSessionHint', 'Override workspace rules for this tab only; a workspace deny still wins.');
    }

    get moveUpLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineMoveUp', 'Up');
    }

    get moveDownLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineMoveDown', 'Down');
    }

    get removeLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineRemove', 'Remove');
    }

    get addLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineAdd', 'Add rule');
    }

    get resetLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineReset', 'Reset to defaults');
    }

    get clearLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineClear', 'Clear session rules');
    }

    get actionLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineAction', 'Action');
    }

    get categoryLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineCategory', 'Category');
    }

    get emptyLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineEmpty', 'No workspace rules; approvals fall back to the runtime defaults.');
    }

    get sessionEmptyLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineSessionEmpty', 'No session overrides.');
    }

    get editLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineEdit', 'Edit');
    }

    get saveLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineSave', 'Save rule');
    }

    get cancelEditLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineCancelEdit', 'Cancel edit');
    }

    get namesLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineNames', 'Tool names (optional)');
    }

    get namesPlaceholder(): string {
        return this.label('agent.menu.settings.approvalRulesInlineNamesPlaceholder', 'comma-separated tool names or patterns');
    }

    get resourceLabel(): string {
        return this.label('agent.menu.settings.approvalRulesInlineResource', 'Resource (optional)');
    }

    get resourcePlaceholder(): string {
        return this.label('agent.menu.settings.approvalRulesInlineResourcePlaceholder', 'path, command, URL or glob pattern');
    }

    categoryNames = (category: AgentConsoleApprovalRuleCategory): string => settingsApprovalCategoryNames(category);

    onAddAction = (event: any): void => {
        this.addAction = String(event?.target?.value || 'ask') as AgentConsoleApprovalRuleActionName;
    };

    onAddCategory = (event: any): void => {
        this.addCategory = String(event?.target?.value || 'sandbox') as AgentConsoleApprovalRuleCategory;
    };

    onAddNames = (event: any): void => {
        this.addNames = String(event?.target?.value ?? '');
    };

    onAddResource = (event: any): void => {
        this.addResource = String(event?.target?.value ?? '');
    };

    protected ruleInput(): {
        action: AgentConsoleApprovalRuleActionName;
        category: AgentConsoleApprovalRuleCategory;
        names?: string[];
        resource?: string | string[];
    } {
        const names = Array.from(new Set(
            String(this.addNames || '').split(/[,\s]+/).map(item => item.trim()).filter(Boolean)
        ));
        const resources = String(this.addResource || '').split(/[,\n]+/).map(item => item.trim()).filter(Boolean);
        return {
            action: this.addAction,
            category: this.addCategory,
            ...(names.length ? { names } : {}),
            ...(resources.length > 1 ? { resource: resources } : resources[0] ? { resource: resources[0] } : {})
        };
    }

    protected rulesFor(scope: 'workspace' | 'session'): any[] {
        const view = this.state.settingsApprovalRulesView;
        return (scope === 'workspace' ? view?.workspace : view?.session) || [];
    }

    protected canEditRule(scope: 'workspace' | 'session', index: number): boolean {
        const rule = this.rulesFor(scope)[index];
        return !!rule && typeof rule === 'object';
    }

    protected startEdit(scope: 'workspace' | 'session', index: number): void {
        const rule = this.rulesFor(scope)[index];
        if (!rule || typeof rule !== 'object') return;
        this.editingScope = scope;
        this.editingIndex = index;
        this.addAction = (rule.action || (rule.mode === 'auto-deny' ? 'deny' : 'ask')) as AgentConsoleApprovalRuleActionName;
        this.addCategory = String(rule.category || 'sandbox') as AgentConsoleApprovalRuleCategory;
        this.addNames = Array.isArray(rule.names) ? rule.names.join(', ') : '';
        this.addResource = Array.isArray(rule.resource) ? rule.resource.join(', ') : String(rule.resource || '');
    }

    cancelEdit = (): void => {
        this.editingScope = '';
        this.editingIndex = -1;
        this.addNames = '';
        this.addResource = '';
    };

    protected submitRule(scope: 'workspace' | 'session'): void {
        const input = this.ruleInput();
        if (this.editingScope === scope && this.editingIndex >= 0) {
            void this.state.settingsPageApprovalRuleAction?.({
                scope, op: 'update', index: this.editingIndex, ...input
            } as any);
        } else {
            void this.state.settingsPageApprovalRuleAction?.({ scope, op: 'add', ...input } as any);
        }
        this.cancelEdit();
    }

    protected moveWorkspace(index: number, delta: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'move', index, delta: delta < 0 ? -1 : 1 });
    }

    protected removeWorkspace(index: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'remove', index });
    }

    addWorkspace = (): void => {
        this.submitRule('workspace');
    };

    resetWorkspace = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'reset' });
    };

    protected removeSession(index: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'session', op: 'remove', index });
    }

    addSession = (): void => {
        this.submitRule('session');
    };

    clearSession = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'session', op: 'clear' });
    };
}
