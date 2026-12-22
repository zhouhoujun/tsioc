import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw, nextUiId, normalizeBoolean, UI_GLYPHS, UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { resolveFieldAria } from '../../field/src/field-semantics';

export type InputType =
    | 'text' | 'password' | 'email' | 'url' | 'tel' | 'search'
    | 'number' | 'date' | 'time' | 'datetime-local' | 'month' | 'week' | 'color';

/**
 * Renderer-neutral text field with clear button and
 * Enter submit. Native inputs are used so both DOM and terminal hosts render the
 * current value; `changeAction` keeps host state in sync.
 */
@Component({
    selector: 'ui-input',
    template: `
    <div [class]="rootClass" data-status="{{inline ? '' : status}}" data-editing="{{inline ? editingState : ''}}">
        <div class="ui-input-inline-body" v-if="inline">
        <input class="ui-inline-input-editor" v-if="editingState" type="text"
            [value]="draft" placeholder="{{placeholder}}" maxlength="{{maxLength}}"
            [disabled]="disabled" aria-label="{{ariaLabel || label || placeholder}}"
            @input="onInlineInput($event)" @keydown="onInlineKeydown($event)" @blur="onInlineBlur()" />
        <span class="ui-inline-input-value" v-else tabindex="{{disabled ? null : 0}}" role="button"
            aria-label="{{ariaLabel || label || value}}" @click="beginEdit"
            @keydown="onValueKeydown($event)">{{value || placeholder}}</span>
        <button class="ui-inline-input-edit ui-plain-button" type="button" v-if="!editingState"
            [disabled]="disabled" aria-label="{{editText}}" @click="beginEdit">{{editGlyph}}</button>
        </div>
        <div class="ui-input-body" v-else>
        <label class="ui-field-label" for="{{fieldId}}" v-if="label">{{label}}<span class="ui-field-required" v-if="required">*</span></label>
        <div class="ui-field-row">
            <span class="ui-field-addon is-before" v-if="addonBefore">{{addonBefore}}</span>
            <span class="ui-field-prefix" v-if="prefix" aria-hidden="true">{{prefix}}</span>
            <input class="ui-field-input"
                id="{{fieldId}}"
                name="{{name}}"
                type="{{htmlType}}"
                [value]="value"
                placeholder="{{placeholder}}"
                [disabled]="disabled"
                [readOnly]="readonly"
                aria-label="{{ariaLabel || label || placeholder}}"
                aria-required="{{required}}"
                aria-invalid="{{!!error}}"
                aria-busy="{{pending}}"
                aria-describedby="{{describedBy}}"
                v-bind="inputAttrs"
                @input="onInput($event)"
                @compositionstart="onCompositionStart()"
                @compositionend="onCompositionEnd()"
                @keydown="onKeydown($event)"
                @blur="onBlur()" />
            <span class="ui-field-suffix" v-if="suffix" aria-hidden="true">{{suffix}}</span>
            <button class="ui-field-reveal ui-plain-button" type="button" data-plain="true"
                v-if="type === 'password' && revealable" aria-label="{{revealed ? hidePasswordLabel : showPasswordLabel}}"
                aria-pressed="{{revealed}}" @click="togglePassword">{{revealed ? hideGlyph : showGlyph}}</button>
            <button class="ui-field-clear" type="button" data-plain="true" v-if="clearable && value && !readonly && !disabled"
                aria-label="{{clearLabel}}" @click="clear">{{clearGlyph}}</button>
            <span class="ui-field-addon is-after" v-if="addonAfter">{{addonAfter}}</span>
        </div>
        <span class="ui-field-count" v-if="showCount" aria-hidden="true">{{countLabel}}</span>
        <span class="ui-field-pending" v-if="pending && !error" role="status">{{pendingLabel}}</span>
        <span class="ui-field-hint" id="{{hintId}}" v-if="hint && !pending">{{hint}}</span>
        <span class="ui-field-error" id="{{errorId}}" role="alert" v-if="error">{{error}}</span>
        </div>
    </div>`
})
export class InputComponent {
    @Attribute() value = '';
    @Attribute() type: InputType = 'text';
    @Attribute() label = '';
    @Attribute() placeholder = '';
    @Attribute() hint = '';
    @Attribute() error = '';
    @Attribute() ariaLabel = '';
    @Attribute() clearLabel = 'Clear';
    @Attribute() className = '';
    /** Explicit id for the inner input; defaults to a generated one. */
    @Attribute() inputId = '';
    @Attribute() name = '';
    @Attribute() prefix = '';
    @Attribute() suffix = '';
    @Attribute() addonBefore = '';
    @Attribute() addonAfter = '';
    @Attribute() inputMode = '';
    @Attribute() autocomplete = '';
    @Attribute() enterKeyHint = '';
    @Attribute() maxLength: number | string = 0;
    @Attribute() min: number | string = '';
    @Attribute() max: number | string = '';
    @Attribute() step: number | string = '';

    private _pending = false;
    private _valid = false;
    @Attribute() pendingLabel = 'Checking…';

    @Attribute()
    get pending(): boolean { return this._pending; }
    set pending(value: boolean | string) { this._pending = normalizeBoolean(value); }

    @Attribute()
    get valid(): boolean { return this._valid; }
    set valid(value: boolean | string) { this._valid = normalizeBoolean(value); }

    @Attribute() showPasswordLabel = 'Show password';
    @Attribute() hidePasswordLabel = 'Hide password';
    @Attribute() showGlyph = '◉';
    @Attribute() hideGlyph = UI_GLYPHS.circle;
    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() submitAction = new EventEmitter<string>();
    @Attribute() blurAction = new EventEmitter<void>();
    @Attribute() clearAction = new EventEmitter<void>();

    protected readonly uid = nextUiId('ui-input');

    private _required = false;
    private _disabled = false;
    private _readonly = false;
    private _clearable = false;
    private revealed = false;
    private _revealable = false;
    private _showCount = false;
    private composing = false;

    @Attribute()
    get required(): boolean { return this._required; }
    set required(value: boolean | string) { this._required = normalizeBoolean(value); }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    @Attribute()
    get readonly(): boolean { return this._readonly; }
    set readonly(value: boolean | string) { this._readonly = normalizeBoolean(value); }

    @Attribute()
    get clearable(): boolean { return this._clearable; }
    set clearable(value: boolean | string) { this._clearable = normalizeBoolean(value); }

    @Attribute()
    get revealable(): boolean { return this._revealable; }
    set revealable(value: boolean | string) { this._revealable = normalizeBoolean(value); }

    /** Show a character counter (count / maxLength when limited). */
    @Attribute()
    get showCount(): boolean { return this._showCount; }
    set showCount(value: boolean | string) { this._showCount = normalizeBoolean(value); }

    get clearGlyph(): string {
        return UI_GLYPHS.close;
    }

    get fieldId(): string {
        return this.inputId || this.uid;
    }

    get fieldAria() {
        return resolveFieldAria({ controlId: this.fieldId, hint: this.hint, error: this.error });
    }

    private _hintId = '';
    @Attribute()
    set hintId(value: string) { this._hintId = String(value || ''); }
    get hintId(): string { return this._hintId || this.fieldAria.hintId; }

    private _errorId = '';
    @Attribute()
    set errorId(value: string) { this._errorId = String(value || ''); }
    get errorId(): string { return this._errorId || this.fieldAria.errorId; }

    private _describedBy = '';
    @Attribute()
    set describedBy(value: string) { this._describedBy = String(value || ''); }
    /** Space-separated ids for the hint and error text. */
    get describedBy(): string { return this._describedBy || this.fieldAria.describedBy; }

    get htmlType(): InputType {
        const type = this.type || 'text';
        return type === 'password' && this.revealed ? 'text' : type;
    }

    get maxLengthNumber(): number {
        return Math.max(0, Math.floor(Number(this.maxLength) || 0));
    }

    get valueLength(): number {
        return Array.from(String(this.value ?? '')).length;
    }

    get countLabel(): string {
        const length = this.valueLength;
        return this.maxLengthNumber ? `${length} / ${this.maxLengthNumber}` : String(length);
    }

    get inputAttrs(): Record<string, string> {
        const attrs: Record<string, string> = {};
        if (this.maxLengthNumber) {
            attrs.maxlength = String(this.maxLengthNumber);
        }
        if (this.inputMode) {
            attrs.inputmode = String(this.inputMode);
        }
        if (this.autocomplete) {
            attrs.autocomplete = String(this.autocomplete);
        }
        if (this.enterKeyHint) {
            attrs.enterkeyhint = String(this.enterKeyHint);
        }
        if (this.min !== '' && this.min != null) attrs.min = String(this.min);
        if (this.max !== '' && this.max != null) attrs.max = String(this.max);
        if (this.step !== '' && this.step != null) attrs.step = String(this.step);
        return attrs;
    }

    togglePassword(): void {
        if (this._disabled || this._readonly || this.type !== 'password' || !this._revealable) {
            return;
        }
        this.revealed = !this.revealed;
    }

    get rootClass(): string {
        return this.inline ? `ui-inline-input ${this.className}`.trim() : `ui-field ui-input ${this.fieldClass}`.trim();
    }

    private _statusOverride = '';
    @Attribute()
    set status(value: string) { this._statusOverride = String(value || ''); }
    get status(): string { return this._statusOverride || (this.error ? 'invalid' : this._pending ? 'pending' : this._valid ? 'valid' : 'default'); }

    get fieldClass(): string {
        return [
            this._disabled ? 'is-disabled' : '',
            this._readonly ? 'is-readonly' : '',
            this.error ? 'has-error' : '',
            this._pending ? 'is-pending' : '',
            this._valid ? 'is-valid' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    onInput(event: any): void {
        this.value = String(event?.target?.value ?? '');
        this.changeAction.emit(this.value);
    }

    onCompositionStart(): void {
        this.composing = true;
    }

    onCompositionEnd(): void {
        this.composing = false;
    }

    onKeydown(event: any): void {
        // Never submit/clear while an IME composition is still active.
        if (this.composing) {
            return;
        }
        if ((event?.metaKey || event?.ctrlKey) && event?.key === 'Backspace' && this._clearable) {
            event.preventDefault?.();
            this.clear();
            return;
        }
        if (event?.key === 'Enter') {
            event?.preventDefault?.();
            this.submitAction.emit(this.value);
            return;
        }
        if (event?.key === 'Escape' && this._clearable) {
            event?.preventDefault?.();
            this.clear();
        }
    }

    onBlur(): void {
        this.blurAction.emit();
    }

    clear(): void {
        if (this._disabled || this._readonly) {
            return;
        }
        this.value = '';
        this.changeAction.emit('');
        this.clearAction.emit();
    }

    private _inline = false;
    @Attribute()
    get inline(): boolean { return this._inline; }
    set inline(value: boolean | string) { this._inline = normalizeBoolean(value); }
    @Attribute() editGlyph = '✎';
    @Attribute() editLabel = '';
    @Attribute() editAction = new EventEmitter<void>();
    @Attribute() cancelAction = new EventEmitter<void>();

    private _editing = false;
    private _submitOnBlur = true;
    private _selectOnFocus = true;
    draft = '';

    constructor(@Optional() protected elementRef?: ElementRef, @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null) {
        markElementRefRaw(elementRef);
    }

    @Attribute()
    get editing(): boolean { return this._editing; }
    set editing(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._editing) return;
        this._editing = next;
        this.draft = next ? String(this.value ?? '') : this.draft;
        if (next) this.focusField();
    }

    @Attribute()
    get submitOnBlur(): boolean { return this._submitOnBlur; }
    set submitOnBlur(value: boolean | string) { this._submitOnBlur = normalizeBoolean(value, true); }

    @Attribute()
    get selectOnFocus(): boolean { return this._selectOnFocus; }
    set selectOnFocus(value: boolean | string) { this._selectOnFocus = normalizeBoolean(value, true); }

    get editText(): string { return uiText(this.i18n, 'ui.common.edit', this.editLabel || 'Edit'); }
    get editingState(): boolean { return this._editing; }

    beginEdit(): void {
        if (this._disabled || this._editing) return;
        this.draft = String(this.value ?? '');
        this._editing = true;
        this.editAction.emit();
        this.focusField();
    }

    onInlineInput(event: any): void { this.draft = String(event?.target?.value ?? ''); }

    onInlineKeydown(event: any): void {
        if (event?.key === 'Enter') { event.preventDefault?.(); this.commit(); }
        else if (event?.key === 'Escape' || event?.key === 'Esc') { event.preventDefault?.(); this.cancel(); }
    }

    onValueKeydown(event: any): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') { event.preventDefault?.(); this.beginEdit(); }
    }

    onInlineBlur(): void {
        if (this._editing && this._submitOnBlur) this.commit();
    }

    commit(): void {
        if (!this._editing) return;
        const value = String(this.draft ?? '');
        this._editing = false;
        this.value = value;
        this.changeAction.emit(value);
        this.submitAction.emit(value);
    }

    cancel(): void {
        if (!this._editing) return;
        this._editing = false;
        this.draft = String(this.value ?? '');
        this.cancelAction.emit();
    }

    protected focusField(): void {
        const input = (this.elementRef?.nativeElement as any)?.querySelector?.('.ui-inline-input-editor');
        if (!input) return;
        void Promise.resolve().then(() => {
            input.focus?.();
            if (this._selectOnFocus) input.select?.();
        });
    }
}
