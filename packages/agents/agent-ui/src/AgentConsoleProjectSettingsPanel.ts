import { Component } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';
import {
    closeAgentConsoleProjectSettingsDialog,
    selectAgentConsoleProjectSettingsRow
} from './AgentConsoleProjectSettingsDialog';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Project settings dialog shared by the terminal and HTML renderers.
 *
 * Rows come from the same schema as the Web form; the terminal edits one row
 * inline and saves with ctrl+s (or the save label), so both hosts expose the
 * same fields without duplicating the projection.
 */
@Component({
    selector: 'agent-console-project-settings-panel',
    imports: [IconDirective],
    template: `
    <div class="console-panel dialog-panel dialog-w-96 project-settings-panel" role="dialog" aria-label="{{title}}">
        <label class="dialog-close" data-cell-width="2" data-hover="fade" @click="close"><icon name="close" size="sm" aria-hidden="true"></icon></label>
        <label class="dialog-title project-settings-title">{{title}}</label>
        <label class="settings-meta project-settings-workspace">{{workspace}}</label>
        <div class="project-settings-rows">
            <label class="settings-row project-settings-row" v-for="(row, index) in rows" trackBy="id" aria-selected="{{selected(index)}}" data-hover="fade" @click="pick(index)">
                <span class="settings-label">{{row.label}}</span>
                <span class="project-settings-value" v-if="!editing(index)">: {{display(row.value) || emptyLabel}}</span>
                <span class="project-settings-value" v-if="editing(index)">: {{display(draftBefore)}}<span class="project-settings-caret">▏</span>{{display(draftAfter)}}</span>
            </label>
        </div>
        <label class="project-settings-status" v-if="status">{{status}}</label>
        <label class="project-settings-error" v-if="error">{{error}}</label>
        <label class="project-settings-actions" @click="save" data-hover="fade">{{saveLabel}}</label>
        <label class="dialog-hint project-settings-hint">{{hint}}</label>
    </div>
    `
})
export class AgentConsoleProjectSettingsPanelComponent {
    constructor(
        private state: AgentConsoleSessionState,
        @Optional() private translator?: TranslatorService
    ) {}

    protected label(key: string, fallback: string): string {
        return formatAgentUiLabel(this.translator, key, fallback);
    }

    get title(): string {
        return this.label('agent.web.projectSettings', 'Project settings');
    }

    get workspace(): string {
        return this.state.projectSettingsWorkspace || '';
    }

    get rows() {
        return this.state.projectSettingsRows || [];
    }

    get hint(): string {
        return this.state.projectSettingsHint || '';
    }

    get status(): string {
        return this.state.projectSettingsStatus || '';
    }

    get error(): string {
        return this.state.projectSettingsError || '';
    }

    get emptyLabel(): string {
        return this.label('agent.notice.projectValueEmpty', '(empty)');
    }

    get saveLabel(): string {
        return this.state.projectSettingsBusy
            ? this.label('agent.web.saving', 'Saving…')
            : this.label('agent.web.save', 'Save');
    }

    get draftBefore(): string {
        const draft = String(this.state.projectSettingsDraft || '');
        return draft.slice(0, Math.max(0, Math.min(this.state.projectSettingsCursor, draft.length)));
    }

    get draftAfter(): string {
        const draft = String(this.state.projectSettingsDraft || '');
        return draft.slice(Math.max(0, Math.min(this.state.projectSettingsCursor, draft.length)));
    }

    /** Newlines are kept in the value but shown as one cell so the row stays inline. */
    display(value: string | null | undefined): string {
        return String(value || '').replace(/\n/g, '⏎');
    }

    selected(index: number): boolean {
        return index === this.state.projectSettingsIndex;
    }

    editing(index: number): boolean {
        return this.state.projectSettingsEditing === true && index === this.state.projectSettingsIndex;
    }

    pick(index: number): void {
        selectAgentConsoleProjectSettingsRow({ state: this.state }, Number(index));
    }

    close(): void {
        closeAgentConsoleProjectSettingsDialog({ state: this.state });
    }

    save(): void {
        void this.state.projectSettingsSaveAction?.();
    }
}
