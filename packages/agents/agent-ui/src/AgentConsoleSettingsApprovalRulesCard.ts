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
    <div class="settings-approval-cards" v-show="visible" data-settings-approval="true">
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
                    <ui-button size="sm" variant="outline" tone="accent" :label="addLabel"
                        @action="addWorkspace"></ui-button>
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
                    <ui-button size="sm" variant="outline" tone="accent" :label="addLabel"
                        @action="addSession"></ui-button>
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
            moveUp: () => this.moveWorkspace(row.index, -1),
            moveDown: () => this.moveWorkspace(row.index, 1),
            remove: () => this.removeWorkspace(row.index)
        }));
    }

    get sessionRows(): AgentConsoleSettingsApprovalRuleRowView[] {
        return settingsApprovalRuleRows(this.state.settingsApprovalRulesView?.session).map(row => ({
            ...row,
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

    categoryNames = (category: AgentConsoleApprovalRuleCategory): string => settingsApprovalCategoryNames(category);

    onAddAction = (event: any): void => {
        this.addAction = String(event?.target?.value || 'ask') as AgentConsoleApprovalRuleActionName;
    };

    onAddCategory = (event: any): void => {
        this.addCategory = String(event?.target?.value || 'sandbox') as AgentConsoleApprovalRuleCategory;
    };

    protected moveWorkspace(index: number, delta: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'move', index, delta: delta < 0 ? -1 : 1 });
    }

    protected removeWorkspace(index: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'remove', index });
    }

    addWorkspace = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({
            scope: 'workspace', op: 'add', action: this.addAction, category: this.addCategory
        });
    };

    resetWorkspace = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'workspace', op: 'reset' });
    };

    protected removeSession(index: number): void {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'session', op: 'remove', index });
    }

    addSession = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({
            scope: 'session', op: 'add', action: this.addAction, category: this.addCategory
        });
    };

    clearSession = (): void => {
        void this.state.settingsPageApprovalRuleAction?.({ scope: 'session', op: 'clear' });
    };
}
