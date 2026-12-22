import { Attribute, Component, EventEmitter } from '@tsdi/components';
import { nextUiId, normalizeBoolean } from '@tsdi/components/ui/common';
import { resolveFieldAria } from '../../field/src/field-semantics';
import { UI_GLYPHS } from '@tsdi/components/ui/common';

/**
 * Renderer-neutral textarea field with label/hint/error, counter and status.
 *
 * Separate from `ui-input` because multiline editing has its own DOM/TUI
 * sizing and keyboard behavior; both share the field semantics helpers.
 */
@Component({
    selector: 'ui-textarea',
    template: `
    <div [class]="composer ? 'ui-textarea-composer' : 'ui-field ui-textarea-field ' + fieldClass" data-status="{{composer ? '' : status}}">
        <div class="ui-textarea-composer-body" v-if="composer">
        <textarea class="agent-input" value="{{value}}" prompt="{{prompt}}" placeholder="{{placeholder}}" cursor=" " cursorPos="{{cursorPos}}" [focused]="focused" showCursor="false" cursorTarget="input" continuationPrompt="{{continuationPrompt}}" mask="{{mask}}" data-hover="none" @input="emitInput($event)" @click="emitCursor($event)" @keyup="emitCursor($event)" @keydown="emitKeydown($event)"></textarea>
        </div>
        <div class="ui-textarea-field-body" v-else>
        <label class="ui-field-label" for="{{fieldId}}" v-if="label">{{label}}<span class="ui-field-required" v-if="required">*</span></label>
        <div class="ui-field-row">
            <textarea class="ui-field-input ui-field-textarea"
                id="{{fieldId}}"
                name="{{name}}"
                [value]="value"
                rows="{{rows}}"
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
                @blur="onBlur()"></textarea>
            <button class="ui-field-clear" type="button" data-plain="true" v-if="clearable && value && !readonly && !disabled"
                aria-label="{{clearLabel}}" @click="clear">{{clearGlyph}}</button>
        </div>
        <span class="ui-field-count" v-if="showCount" aria-hidden="true">{{countLabel}}</span>
        <span class="ui-field-pending" v-if="pending && !error" role="status">{{pendingLabel}}</span>
        <span class="ui-field-hint" id="{{hintId}}" v-if="hint && !pending">{{hint}}</span>
        <span class="ui-field-error" id="{{errorId}}" role="alert" v-if="error">{{error}}</span>
        </div>
    </div>`
})
export class TextareaComponent {
    private _composer = false;
    @Attribute()
    get composer(): boolean { return this._composer; }
    set composer(value: boolean | string) { this._composer = normalizeBoolean(value); }
    @Attribute() value = '';
    @Attribute() prompt = '';
    @Attribute() cursorPos = 0;
    @Attribute() focused = true;
    @Attribute() continuationPrompt = '  ';
    @Attribute() mask = false;
    @Attribute() inputAction = new EventEmitter<Event>();
    @Attribute() cursorAction = new EventEmitter<Event>();
    @Attribute() keydownAction = new EventEmitter<KeyboardEvent>();
    @Attribute() label = '';
    @Attribute() placeholder = '';
    @Attribute() hint = '';
    @Attribute() error = '';
    @Attribute() ariaLabel = '';
    @Attribute() rows = 3;
    @Attribute() clearLabel = 'Clear';
    @Attribute() className = '';
    @Attribute() inputId = '';
    @Attribute() name = '';
    @Attribute() inputMode = '';
    @Attribute() autocomplete = '';
    @Attribute() enterKeyHint = '';
    @Attribute() maxLength: number | string = 0;
    @Attribute() pendingLabel = 'Checking…';
    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() submitAction = new EventEmitter<string>();
    @Attribute() blurAction = new EventEmitter<void>();
    @Attribute() clearAction = new EventEmitter<void>();

    protected readonly uid = nextUiId('ui-textarea');
    private _pending = false;
    private _valid = false;
    private _required = false;
    private _disabled = false;
    private _readonly = false;
    private _clearable = false;
    private _showCount = false;
    private composing = false;

    @Attribute()
    get pending(): boolean { return this._pending; }
    set pending(value: boolean | string) { this._pending = normalizeBoolean(value); }

    @Attribute()
    get valid(): boolean { return this._valid; }
    set valid(value: boolean | string) { this._valid = normalizeBoolean(value); }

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
    get showCount(): boolean { return this._showCount; }
    set showCount(value: boolean | string) { this._showCount = normalizeBoolean(value); }

    get clearGlyph(): string { return UI_GLYPHS.close; }
    emitInput(event: Event): void { this.inputAction.emit(event); }
    emitCursor(event: Event): void { this.cursorAction.emit(event); }
    emitKeydown(event: KeyboardEvent): void { this.keydownAction.emit(event); }
    private _statusOverride = '';
    @Attribute()
    set status(value: string) { this._statusOverride = String(value || ''); }
    get status(): string { return this._statusOverride || (this.error ? 'invalid' : this._pending ? 'pending' : this._valid ? 'valid' : 'default'); }
    get fieldClass(): string {
        return [this._disabled ? 'is-disabled' : '', this._readonly ? 'is-readonly' : '', this.error ? 'has-error' : '', this.className]
            .filter(Boolean).join(' ');
    }
    get fieldId(): string { return this.inputId || this.uid; }
    get fieldAria() { return resolveFieldAria({ controlId: this.fieldId, hint: this.hint, error: this.error }); }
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
    get describedBy(): string { return this._describedBy || this.fieldAria.describedBy; }
    get maxLengthNumber(): number { return Math.max(0, Math.floor(Number(this.maxLength) || 0)); }
    get valueLength(): number { return Array.from(String(this.value ?? '')).length; }
    get countLabel(): string {
        const length = this.valueLength;
        return this.maxLengthNumber ? `${length} / ${this.maxLengthNumber}` : String(length);
    }
    get inputAttrs(): Record<string, string> {
        const attrs: Record<string, string> = {};
        if (this.maxLengthNumber) attrs.maxlength = String(this.maxLengthNumber);
        if (this.inputMode) attrs.inputmode = String(this.inputMode);
        if (this.autocomplete) attrs.autocomplete = String(this.autocomplete);
        if (this.enterKeyHint) attrs.enterkeyhint = String(this.enterKeyHint);
        return attrs;
    }
    onInput(event: any): void {
        this.value = String(event?.target?.value ?? '');
        this.changeAction.emit(this.value);
    }
    onCompositionStart(): void { this.composing = true; }
    onCompositionEnd(): void { this.composing = false; }
    onKeydown(event: any): void {
        if (this.composing) return;
        if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            this.submitAction.emit(this.value);
            return;
        }
        if (event?.key === 'Escape' && this._clearable) {
            event.preventDefault();
            this.clear();
        }
    }
    onBlur(): void { this.blurAction.emit(); }
    clear(): void {
        if (this._disabled || this._readonly) return;
        this.value = '';
        this.changeAction.emit('');
        this.clearAction.emit();
    }
}
