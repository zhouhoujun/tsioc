import { AfterContentInit, AfterViewInit, Attribute, Component, ContentChild, ElementRef, ViewChild } from '@tsdi/components';
import { IconDirective } from '../../icon';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { installFieldStyles } from './field.styles';
import { TooltipComponent } from '../../tooltip/src/tooltip';
import { resolveFieldAria } from './field-semantics';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { nextUiId, normalizeBoolean } from '@tsdi/components/ui/common';

/**
 * Renderer-neutral form field wrapper: label, optional hint/error, required
 * marker and aria linkage. Project the control (input/select/textarea) inside.
 */
@Component({
    selector: 'ui-field-group',
    imports: [TooltipComponent, IconDirective],
    template: `
    <div #fieldRoot class="ui-field-group {{className}}" data-invalid="{{invalid}}" data-status="{{status}}"
        aria-busy="{{pending}}" role="group" aria-describedby="{{describedBy}}">
        <label class="ui-field-group-label" id="{{resolvedLabelId}}" for="{{resolvedControlId}}" v-show="label">
            {{label}}<span class="ui-field-group-required" v-if="required" aria-hidden="true"> *</span>
            <ui-tooltip v-if="labelTooltip" :content="labelTooltip" :openDelay="0" :closeDelay="0" focusable>
                <span class="ui-field-group-info" id="{{resolvedTooltipId}}"
                    title="{{labelTooltip}}"><icon name="info" size="xs" aria-hidden="true"></icon></span>
            </ui-tooltip>
        </label>
        <div class="ui-field-group-row">
            <span class="ui-field-group-prefix" id="{{resolvedPrefixId}}"><span class="ui-field-group-prefix-text" v-if="prefixText">{{prefixText}}</span><v-content slot="prefix"></v-content></span>
            <div class="ui-field-group-control"><v-content></v-content></div>
            <span class="ui-field-group-suffix" id="{{resolvedSuffixId}}"><span class="ui-field-group-suffix-text" v-if="suffixText">{{suffixText}}</span><v-content slot="suffix"></v-content></span>
        </div>
        <label class="ui-field-group-pending" v-show="pending && !error" role="status">{{pendingText}}</label>
        <label class="ui-field-group-hint" id="{{hintId}}" v-show="hint && !error && !pending">{{hint}}</label>
        <label class="ui-field-group-error" id="{{errorId}}" role="alert" v-show="error">{{error}}</label>
    </div>`
})
export class FieldComponent implements AfterContentInit, AfterViewInit {
    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    readonly uid = nextUiId('ui-field');
    private appliedDescribedBy = '';

    onInit(): void {
        installFieldStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onAfterContentInit(): void {
        this.scheduleControlWiring();
    }

    onAfterViewInit(): void {
        this.scheduleControlWiring();
    }

    private setProjectionValue(key: '_hint' | '_error' | '_required' | '_invalid' | '_pending' | '_prefix' | '_suffix', value: string | boolean): void {
        if ((this as any)[key] === value) {
            return;
        }
        (this as any)[key] = value;
        if (this.fieldRoot) {
            this.scheduleControlWiring();
        }
    }

    protected scheduleControlWiring(): void {
        void Promise.resolve().then(() => this.wireControl());
    }

    protected wireControl(): void {
        const root = this.fieldRoot?.nativeElement as HTMLElement | undefined;
        const control = root?.querySelector?.('.ui-field-group-control input, .ui-field-group-control select, .ui-field-group-control textarea') as HTMLElement | undefined;
        if (!control) {
            return;
        }
        if (!control.id) {
            control.id = this.resolvedControlId;
        }
        if (this.label && !control.getAttribute('aria-label') && !control.getAttribute('aria-labelledby')) {
            control.setAttribute('aria-labelledby', this.resolvedLabelId);
        }
        const describedBy = this.describedBy.trim();
        if (describedBy) {
            control.setAttribute('aria-describedby', describedBy);
            this.appliedDescribedBy = describedBy;
        } else if (this.appliedDescribedBy && control.getAttribute('aria-describedby') === this.appliedDescribedBy) {
            control.removeAttribute('aria-describedby');
            this.appliedDescribedBy = '';
        }
        control.setAttribute('aria-invalid', String(this.status === 'invalid'));
        control.setAttribute('aria-required', String(!!this.required));
        control.setAttribute('aria-busy', String(!!this.pending));
    }

    @Attribute() label = '';
    @Attribute() valid = false;
    private _hint = '';
    private _error = '';
    private _required = false;
    private _invalid = false;
    private _pending = false;

    @Attribute()
    get hint(): string { return this._hint; }
    set hint(value: string) { this.setProjectionValue('_hint', String(value ?? '')); }

    @Attribute()
    get error(): string { return this._error; }
    set error(value: string) { this.setProjectionValue('_error', String(value ?? '')); }

    @Attribute()
    get required(): boolean { return this._required; }
    set required(value: boolean | string) { this.setProjectionValue('_required', normalizeBoolean(value)); }

    @Attribute()
    get invalid(): boolean { return this._invalid; }
    set invalid(value: boolean | string) { this.setProjectionValue('_invalid', normalizeBoolean(value)); }

    @Attribute()
    get pending(): boolean { return this._pending; }
    set pending(value: boolean | string) { this.setProjectionValue('_pending', normalizeBoolean(value)); }
    @Attribute() pendingLabel = '';
    @Attribute() controlId = '';
    @Attribute() hintId = '';
    @Attribute() errorId = '';
    @Attribute() labelId = '';
    @Attribute() tooltipId = '';
    @Attribute() prefixId = '';
    @Attribute() suffixId = '';
    @Attribute() className = '';
    /** Short explanation rendered as a focusable info affordance beside the label. */
    @Attribute() labelTooltip = '';
    /** Plain-text affixes; projected `[slot=prefix]` / `[slot=suffix]` still win alongside them. */
    private _prefix = '';
    private _suffix = '';

    @Attribute()
    get prefixText(): string { return this._prefix; }
    set prefixText(value: string) { this.setProjectionValue('_prefix', String(value ?? '')); }

    @Attribute()
    get suffixText(): string { return this._suffix; }
    set suffixText(value: string) { this.setProjectionValue('_suffix', String(value ?? '')); }

    get resolvedControlId(): string {
        return this.controlId || `${this.uid}-control`;
    }

    get resolvedLabelId(): string {
        return this.labelId || `${this.resolvedControlId}-label`;
    }

    get resolvedTooltipId(): string {
        return this.tooltipId || `${this.resolvedControlId}-tooltip`;
    }

    get resolvedPrefixId(): string {
        return this.prefixId || `${this.resolvedControlId}-prefix`;
    }

    get resolvedSuffixId(): string {
        return this.suffixId || `${this.resolvedControlId}-suffix`;
    }

    @ViewChild('fieldRoot', ElementRef) fieldRoot?: ElementRef;
    @ContentChild('[slot="prefix"]') prefixNode?: ElementRef;
    @ContentChild('[slot="suffix"]') suffixNode?: ElementRef;

    get pendingText(): string {
        return uiText(this.i18n, 'ui.common.checking', this.pendingLabel || 'Checking…');
    }

    get status(): 'default' | 'pending' | 'valid' | 'invalid' {
        if (this.error || this.invalid) { return 'invalid'; }
        if (this.pending) { return 'pending'; }
        return this.valid ? 'valid' : 'default';
    }

    get describedBy(): string {
        const base = resolveFieldAria({
            controlId: this.resolvedControlId,
            hint: this.hint,
            error: this.error,
            hintId: this.hintId,
            errorId: this.errorId
        }).describedBy;
        return [
            this.prefixText || this.prefixNode ? this.resolvedPrefixId : '',
            base,
            this.suffixText || this.suffixNode ? this.resolvedSuffixId : ''
        ].filter(Boolean).join(' ');
    }
}
