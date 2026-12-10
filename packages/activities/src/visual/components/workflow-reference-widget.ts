import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { AutoCompleteComponent, AutoCompleteOption } from '@tsdi/components/ui/autocomplete';
import type { DynamicFormField } from '@tsdi/components/ui/dynamic-form';

/**
 * Searchable reference picker used by workflow node configs.
 *
 * The form owns the stored id and the label-row create/edit actions; this
 * widget only provides a type-ahead view over the reference options. Typing
 * filters locally and does not write the config until an option is chosen.
 */
@Component({
    selector: 'workflow-reference-widget',
    imports: [AutoCompleteComponent],
    template: `
    <ui-autocomplete :value="query" :options="suggestions"
        :placeholder="placeholder" :emptyLabel="emptyLabel" :ariaLabel="label"
        :ariaInvalid="error ? 'true' : 'false'" :ariaDescribedby="describedBy"
        :disabled="disabled" @changeAction="queryChanged" @selectAction="choose">
    </ui-autocomplete>`
})
export class WorkflowReferenceWidgetComponent {
    @Attribute() field!: DynamicFormField;
    @Attribute() disabled = false;
    @Attribute() label = '';
    @Attribute() error = '';
    @Attribute() describedBy = '';
    @Attribute() changeAction = new EventEmitter<any>();

    query = '';
    protected selfRef?: any;

    @Attribute()
    set value(value: any) {
        this._value = value;
        this.syncQuery();
    }
    get value(): any { return this._value; }
    protected _value: any;

    onInit(): void {
        this.selfRef = this;
        this.syncQuery();
    }

    get options(): AutoCompleteOption[] {
        return (this.field?.options || []).map(option => ({
            label: String(option.label ?? option.value ?? ''),
            value: String(option.value ?? ''),
            description: undefined
        }));
    }

    get suggestions(): AutoCompleteOption[] {
        const options = this.options;
        const text = String(this.query || '').trim().toLowerCase();
        const selected = this.selectedLabel();
        if (!text || (selected && text === selected.toLowerCase())) {
            return options;
        }
        return options.filter(option =>
            option.label.toLowerCase().includes(text) || option.value.toLowerCase().includes(text));
    }

    get placeholder(): string { return this.field?.placeholder || ''; }
    get emptyLabel(): string { return 'No matches'; }

    readonly queryChanged = (value: string): void => {
        const self = (this as any).selfRef || this;
        self.query = String(value ?? '');
    };

    readonly choose = (value: string): void => {
        const self = (this as any).selfRef || this;
        const next = String(value ?? '');
        self.query = self.options.find((option: any) => option.value === next)?.label || next;
        self.changeAction.emit(next);
    };

    protected selectedLabel(): string {
        const current = this._value === undefined || this._value === null ? '' : String(this._value);
        if (!current) {
            return '';
        }
        return this.options.find(option => option.value === current)?.label || current;
    }

    protected syncQuery(): void {
        const current = this._value === undefined || this._value === null ? '' : String(this._value);
        this.query = current ? this.selectedLabel() : '';
    }
}
