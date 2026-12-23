import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { Translator } from '@tsdi/i18n';
import { translateWorkflow } from '../i18n';
import type { WorkflowEnvVar } from '../types';
import { WorkflowDesigner } from '../workflow-designer';
import { normalizeWorkflowEnv, validateWorkflowEnv } from '../workflow-env';
import { workflowEnvIssueMessage } from './workflow-env-issue';

/** Workflow settings dialog: description, timeout and flow environment. */
@Component({
    selector: 'workflow-settings-panel',
    template: `
    <div class="workflow-publish workflow-settings">
        <div class="workflow-publish-panel workflow-settings-panel">
            <div class="workflow-publish-head">
                <span class="workflow-publish-title">{{title}}</span>
                <button class="workflow-btn workflow-publish-close" type="button"
                    [aria-label]="closeLabel" [title]="closeLabel" @click="close">✕</button>
            </div>
            <label class="workflow-group-field">
                <span>{{descriptionLabel}}</span>
                <textarea class="workflow-settings-description" rows="3"
                    [value]="description" @input="descriptionInput"></textarea>
            </label>
            <label class="workflow-group-field">
                <span>{{timeoutLabel}}</span>
                <input class="workflow-settings-timeout" type="number" min="0" step="100"
                    [value]="timeout" @input="timeoutInput" />
            </label>
            <workflow-env-editor class="workflow-settings-env" :rows="envRows"
                :locale="locale" @changeAction="envChange"></workflow-env-editor>
            <div class="workflow-publish-error" v-if="error">{{error}}</div>
            <div class="workflow-publish-actions">
                <ui-button className="workflow-btn" :label="cancelLabel" @action="cancelPressed"></ui-button>
                <ui-button className="workflow-btn workflow-btn-primary workflow-settings-save"
                    tone="accent" :label="saveLabel" @action="savePressed"></ui-button>
            </div>
        </div>
    </div>`
})
export class WorkflowSettingsPanelComponent {
    @Attribute() designer!: WorkflowDesigner;
    @Attribute() locale = 'zh-CN';
    @Attribute() saveAction = new EventEmitter<void>();
    @Attribute() cancelAction = new EventEmitter<void>();

    description = '';
    timeout = '0';
    envRows: WorkflowEnvVar[] = [];
    error = '';

    constructor(@Optional() private translator?: Translator) { }

    onInit(): void {
        this.description = this.designer?.definition.description || '';
        this.timeout = String(this.designer?.defaultTimeout || 0);
        this.envRows = normalizeWorkflowEnv(this.designer?.definition.env);
        this.error = '';
    }

    savePressed(): void {
        if (!this.designer) {
            return;
        }
        const timeout = Number(this.timeout || 0);
        if (!Number.isFinite(timeout) || timeout < 0) {
            this.error = this.t('timeoutInvalid', 'Enter a timeout of 0 or more milliseconds');
            return;
        }
        const issue = validateWorkflowEnv(this.envRows)[0];
        if (issue) {
            this.error = workflowEnvIssueMessage(issue, (key, fallback) => this.t(key, fallback));
            return;
        }
        const saved = this.designer.updateSettings({
            description: this.description,
            timeout,
            env: this.envRows
        });
        if (!saved) {
            this.error = this.t('settingsInvalid', 'Unable to save workflow settings');
            return;
        }
        this.error = '';
        this.saveAction.emit();
    }

    cancelPressed(): void {
        this.cancelAction.emit();
    }

    envChange(rows: WorkflowEnvVar[]): void {
        this.envRows = Array.isArray(rows) ? rows : normalizeWorkflowEnv(rows);
        this.error = '';
    }

    descriptionInput(event: any): void {
        this.description = String(event?.target?.value ?? '');
        this.error = '';
    }

    timeoutInput(event: any): void {
        this.timeout = String(event?.target?.value ?? '0');
        this.error = '';
    }

    close(): void {
        this.cancelAction.emit();
    }

    get title(): string { return this.t('settings', 'Workflow settings'); }
    get descriptionLabel(): string { return this.t('description', 'Description'); }
    get timeoutLabel(): string { return this.t('runTimeout', 'Run timeout'); }
    get cancelLabel(): string { return this.t('cancel', 'Cancel'); }
    get saveLabel(): string { return this.t('save', 'Save'); }
    get closeLabel(): string { return this.t('close', 'Close'); }

    private t(key: string, fallback: string): string {
        return translateWorkflow(
            this.translator,
            String(this.locale || '').toLowerCase().startsWith('en') ? 'en' : 'zh-CN',
            `workflow.ui.${key}`,
            fallback
        );
    }
}
