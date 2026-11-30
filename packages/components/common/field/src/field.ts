import { AfterContentInit, AfterViewInit, Attribute, Component, ContentChild, ElementRef, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '../../src/raw-element';
import { installFieldStyles } from './field.styles';
import { resolveFieldAria } from './field-semantics';
import { UI_I18N, UiI18n, uiText } from '../../src/ui-i18n';
import { nextUiId } from '../../src/ui';

/**
 * Renderer-neutral form field wrapper: label, optional hint/error, required
 * marker and aria linkage. Project the control (input/select/textarea) inside.
 */
@Component({
    selector: 'ui-field-group',
    template: `
    <div #fieldRoot class="ui-field-group {{className}}" data-invalid="{{invalid}}" data-status="{{status}}"
        aria-busy="{{pending}}" role="group" aria-describedby="{{describedBy}}">
        <label class="ui-field-group-label" id="{{resolvedLabelId}}" for="{{resolvedControlId}}" v-show="label">
            {{label}}<span class="ui-field-group-required" v-if="required" aria-hidden="true"> *</span>
            <span class="ui-field-group-info" id="{{resolvedTooltipId}}" role="note" tabindex="0"
                title="{{labelTooltip}}" v-if="labelTooltip">ⓘ</span>
        </label>
        <div class="ui-field-group-row">
            <span class="ui-field-group-prefix" id="{{resolvedPrefixId}}"><v-content slot="prefix"></v-content></span>
            <div class="ui-field-group-control"><v-content></v-content></div>
            <span class="ui-field-group-suffix" id="{{resolvedSuffixId}}"><v-content slot="suffix"></v-content></span>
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

    onInit(): void {
        installFieldStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onAfterContentInit(): void {
        this.scheduleControlWiring();
    }

    onAfterViewInit(): void {
        this.scheduleControlWiring();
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
        if (this.describedBy && !control.getAttribute('aria-describedby')) {
            control.setAttribute('aria-describedby', this.describedBy);
        }
        if (!control.hasAttribute('aria-invalid')) {
            control.setAttribute('aria-invalid', String(this.status === 'invalid'));
        }
        if (!control.hasAttribute('aria-required')) {
            control.setAttribute('aria-required', String(!!this.required));
        }
        if (this.pending && !control.hasAttribute('aria-busy')) {
            control.setAttribute('aria-busy', 'true');
        }
    }

    @Attribute() label = '';
    @Attribute() hint = '';
    @Attribute() error = '';
    @Attribute() required = false;
    @Attribute() invalid = false;
    @Attribute() pending = false;
    @Attribute() valid = false;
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
            this.prefixNode ? this.resolvedPrefixId : '',
            base,
            this.suffixNode ? this.resolvedSuffixId : ''
        ].filter(Boolean).join(' ');
    }
}
