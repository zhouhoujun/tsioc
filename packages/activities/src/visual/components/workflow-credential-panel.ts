import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { Translator } from '@tsdi/i18n';
import { translateWorkflow } from '../i18n';

/**
 * Encrypted credential storage overlay. Purely presentational: the host owns
 * the name/value drafts and the store calls, so the list and errors update on
 * the host's reactive instance. Values are write-only.
 */
@Component({
    selector: 'workflow-credential-panel',
    template: `
    <div class="workflow-publish workflow-credentials">
        <div class="workflow-publish-panel workflow-credentials-panel">
            <div class="workflow-publish-head">
                <span class="workflow-publish-title">{{title}}</span>
                <button class="workflow-btn workflow-publish-close" type="button"
                    [aria-label]="closeLabel" [title]="closeLabel" @click="close">✕</button>
            </div>
            <div class="workflow-publish-error" v-if="error">{{error}}</div>
            <div class="workflow-credentials-list" v-if="names.length">
                <div class="workflow-credential-row" v-for="name in names" data-credential-name="{{name}}">
                    <span class="workflow-credential-name">{{name}}</span>
                    <ui-button className="workflow-btn workflow-credential-remove" size="xs"
                        :label="removeLabel" :disabled="busy" @action="removeFor(name)"></ui-button>
                </div>
            </div>
            <ui-empty class="workflow-credential-empty" v-else icon="key" :title="emptyLabel"></ui-empty>
            <label class="workflow-group-field">
                <span>{{nameLabel}}</span>
                <input class="workflow-credential-name-input" type="text" [value]="draftName"
                    placeholder="api-token" @input="nameInput" />
            </label>
            <label class="workflow-group-field">
                <span>{{valueLabel}}</span>
                <input class="workflow-credential-value-input" type="password" [value]="draftValue"
                    @input="valueInput" />
            </label>
            <div class="workflow-publish-actions">
                <ui-button className="workflow-btn" :label="refreshLabel" :disabled="busy" @action="refreshPressed"></ui-button>
                <ui-button className="workflow-btn" :label="closeLabel" @action="closePressed"></ui-button>
                <ui-button className="workflow-btn workflow-btn-primary workflow-credential-save"
                    tone="accent" :label="saveLabel" :disabled="busy" @action="savePressed"></ui-button>
            </div>
        </div>
    </div>`
})
export class WorkflowCredentialPanelComponent {
    @Attribute() names: string[] = [];
    @Attribute() busy = false;
    @Attribute() error = '';
    @Attribute() draftName = '';
    @Attribute() draftValue = '';
    @Attribute() locale = 'zh-CN';
    @Attribute() nameAction = new EventEmitter<string>();
    @Attribute() valueAction = new EventEmitter<string>();
    @Attribute() saveAction = new EventEmitter<void>();
    @Attribute() removeAction = new EventEmitter<string>();
    @Attribute() refreshAction = new EventEmitter<void>();
    @Attribute() closeAction = new EventEmitter<void>();

    constructor(@Optional() private translator?: Translator) { }

    nameInput(event: any): void {
        this.nameAction.emit(String(event?.target?.value ?? ''));
    }

    valueInput(event: any): void {
        this.valueAction.emit(String(event?.target?.value ?? ''));
    }

    save(): void {
        this.saveAction.emit();
    }

    readonly refreshPressed = (): void => this.refresh();

    readonly closePressed = (): void => this.close();

    readonly savePressed = (): void => this.save();

    /** Row delete: arrow field because bindings call it without a receiver. */
    readonly removeFor = (name: string): (() => void) =>
        () => this.removeAction.emit(name);

    refresh(): void {
        this.refreshAction.emit();
    }

    close(): void {
        this.closeAction.emit();
    }

    get title(): string { return this.t('credentials', 'Credentials'); }
    get emptyLabel(): string { return this.t('credentialsEmpty', 'No credentials stored yet.'); }
    get nameLabel(): string { return this.t('credentialName', 'Name'); }
    get valueLabel(): string { return this.t('credentialValue', 'Secret value'); }
    get removeLabel(): string { return this.t('remove', 'Delete'); }
    get refreshLabel(): string { return this.t('refresh', 'Refresh'); }
    get closeLabel(): string { return this.t('close', 'Close'); }
    get saveLabel(): string { return this.t('save', 'Save'); }

    private t(key: string, fallback: string): string {
        return translateWorkflow(
            this.translator,
            String(this.locale || '').toLowerCase().startsWith('en') ? 'en' : 'zh-CN',
            `workflow.ui.${key}`,
            fallback
        );
    }
}
