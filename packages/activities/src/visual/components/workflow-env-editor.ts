import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { Translator } from '@tsdi/i18n';
import { translateWorkflow } from '../i18n';
import type { WorkflowEnvVar } from '../types';
import { normalizeWorkflowEnv, validateWorkflowEnv, WorkflowEnvIssue } from '../workflow-env';
import { workflowEnvIssueMessage } from './workflow-env-issue';

/**
 * Renderer-neutral key/value editor for workflow, group and node environment
 * variables. It is controlled: the host owns the rows and receives a fresh
 * array on every edit so undo histories and reactive bindings stay immutable.
 */
@Component({
    selector: 'workflow-env-editor',
    template: `
    <div class="workflow-env-editor">
        <div class="workflow-env-head">
            <span class="workflow-env-title">{{title}}</span>
            <button class="workflow-btn workflow-env-add" type="button" @click="addRow">
                + {{addLabel}}
            </button>
        </div>
        <div class="workflow-env-row" v-for="(row, index) in rows" data-env-index="{{index}}">
            <input class="workflow-env-name" type="text" autocomplete="off" spellcheck="false"
                placeholder="NAME" [value]="row.name"
                [aria-label]="nameLabel" @input="nameInput(index, $event)" />
            <input class="workflow-env-value" type="text" autocomplete="off" spellcheck="false"
                placeholder="value" [value]="row.value"
                [aria-label]="valueLabel" @input="valueInput(index, $event)" />
            <button class="workflow-btn workflow-env-remove" type="button"
                [title]="removeLabel" [aria-label]="removeLabel"
                @click="removeRow(index)">✕</button>
        </div>
        <div class="workflow-env-empty" v-if="!rows.length">{{emptyLabel}}</div>
        <div class="workflow-env-hint">{{hint}}</div>
        <div class="workflow-env-error" role="alert" v-if="issueText">{{issueText}}</div>
    </div>`
})
export class WorkflowEnvEditorComponent {
    @Attribute() rows: WorkflowEnvVar[] = [];
    @Attribute() locale = 'zh-CN';
    @Attribute() changeAction = new EventEmitter<WorkflowEnvVar[]>();

    constructor(@Optional() private translator?: Translator) { }

    protected t(key: string, fallback: string): string {
        return translateWorkflow(this.translator, this.locale as any, `workflow.ui.${key}`, fallback);
    }

    get title(): string { return this.t('envTitle', 'Environment variables'); }
    get addLabel(): string { return this.t('envAdd', 'Add variable'); }
    get emptyLabel(): string { return this.t('envEmpty', 'No variables defined.'); }
    get hint(): string {
        return this.t('envHint', 'Use ${NAME} to reference another variable. Group values override flow values.');
    }
    get nameLabel(): string { return this.t('envName', 'Variable name'); }
    get valueLabel(): string { return this.t('envValue', 'Value'); }
    get removeLabel(): string { return this.t('envRemove', 'Remove variable'); }

    get issue(): WorkflowEnvIssue | undefined {
        return validateWorkflowEnv(this.rows)[0];
    }

    get issueText(): string {
        return workflowEnvIssueMessage(this.issue, (key, fallback) => this.t(key, fallback));
    }

    protected currentRows(): WorkflowEnvVar[] {
        if (!Array.isArray(this.rows)) {
            return normalizeWorkflowEnv(this.rows);
        }
        return this.rows.map(row => ({
            name: String(row?.name ?? ''),
            value: String(row?.value ?? '')
        }));
    }

    protected emitRows(rows: WorkflowEnvVar[]): void {
        this.changeAction.emit(rows);
    }

    addRow(): void {
        this.emitRows([...this.currentRows(), { name: '', value: '' }]);
    }

    nameInput(index: number, event: any): void {
        const value = String(event?.target?.value ?? '');
        this.emitRows(this.currentRows().map((row, i) => i === index ? { ...row, name: value } : row));
    }

    valueInput(index: number, event: any): void {
        const value = String(event?.target?.value ?? '');
        this.emitRows(this.currentRows().map((row, i) => i === index ? { ...row, value } : row));
    }

    removeRow(index: number): void {
        this.emitRows(this.currentRows().filter((_, i) => i !== index));
    }
}
