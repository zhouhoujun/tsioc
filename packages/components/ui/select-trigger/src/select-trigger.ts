import { Attribute, Component, Computed, ElementRef, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { UI_GLYPHS } from '@tsdi/components/ui/common';
import { installSelectTriggerStyles } from './select-trigger.styles';
import {
    createSelectionChange,
    formatSelectionOverflowLabel,
    normalizeMaxTagCount,
    normalizeSelectionValues,
    resolveChipWindow,
    resolveSelectedChips,
    SelectionChange,
    SelectionChangeSource,
    SelectionChip
} from '@tsdi/components/ui/common';

export interface SelectTriggerOption {
    value: string;
    label?: string;
}

/**
 * Select/menu trigger for a host-owned dropdown (`select-list`, menu bar, ...).
 * It renders the current value or multi-value chips and dispatches actions;
 * opening the menu stays with the host so the same trigger works for dialogs
 * and composer pickers.
 */
@Component({
    selector: 'ui-select-trigger',
    template: `
    <span class="ui-select-trigger {{triggerClass}}"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded="{{open}}"
        aria-disabled="{{disabled}}"
        aria-readonly="{{readonly}}"
        aria-required="{{required}}"
        aria-invalid="{{invalid}}"
        aria-describedby="{{describedby}}"
        aria-label="{{ariaLabel || label || placeholder}}"
        tabindex="{{disabled ? -1 : 0}}"
        @click="activate"
        @keydown="onKeydown($event)">
        <icon class="ui-select-icon" v-if="icon" [name]="icon" [glyph]="iconGlyph || icon" size="sm"></icon>
        <span class="ui-select-values" role="list" v-if="multiple && (visibleChips.length || overflowLabel)">
            <span class="ui-select-chip" role="listitem" v-for="chip in visibleChips" trackBy="value">{{tagLabel(chip)}}<span
                class="ui-select-chip-remove" role="button" tabindex="0" focusable="true" v-if="editable"
                aria-label="{{removeLabel}} {{chip.label}}" data-value="{{chip.value}}"
                @click="remove(chip.value, $event)" @keydown="chipKeydown(chip.value, $event)">${UI_GLYPHS.close}</span></span>
            <span class="ui-select-chip-overflow {{overflowLabel ? 'is-visible' : 'is-hidden'}}" role="button" tabindex="0" focusable="true"
                aria-label="{{overflowTitleText}}"
                @click="toggleTags" @keydown="toggleKeydown($event)">{{overflowLabel}}</span>
        </span>
        <span class="ui-select-value" v-else>{{displayLabel}}</span>
        <button class="ui-select-clear" type="button"
            v-if="clearable && editable && hasValue"
            aria-label="{{clearLabel}}" @click="clear($event)">{{clearGlyph}}</button>
        <span class="ui-select-arrow" aria-hidden="true">${UI_GLYPHS.chevronDown}</span>
        <v-content></v-content>
    </span>`
})
export class SelectTriggerComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installSelectTriggerStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() value = '';
    @Attribute() label = '';
    @Attribute() placeholder = 'Select…';
    @Attribute() icon = '';
    @Attribute() iconGlyph = '';
    @Attribute() ariaLabel = '';
    @Attribute() clearLabel = 'Clear';
    @Attribute() removeLabel = 'Remove';
    @Attribute() className = '';
    @Attribute() action = new EventEmitter<void>();
    @Attribute() clearAction = new EventEmitter<void>();
    /** Multi-select values; the host owns the array. */
    @Attribute() values: string[] = [];
    @Attribute() options: SelectTriggerOption[] = [];
    @Attribute() removeAction = new EventEmitter<string>();
    @Attribute() valuesAction = new EventEmitter<string[]>();
    @Attribute() changeAction = new EventEmitter<SelectionChange>();
    @Attribute() tagRender?: (chip: SelectionChip) => string;
    @Attribute() maxTagPlaceholder?: (omitted: SelectionChip[]) => string;
    @Attribute() showMoreTitle = 'Show all selected';
    @Attribute() showLessTitle = 'Show fewer';
    @Attribute() showLessLabel = UI_GLYPHS.minus;
    @Attribute() responsiveTagCount = 3;
    @Attribute() describedby = '';
    tagsExpanded = false;

    private _open = false;
    private _disabled = false;
    private _readonly = false;
    private _required = false;
    private _invalid = false;
    private _clearable = false;
    private _multiple = false;
    private _maxTagCount?: number | 'responsive';
    private readonly chipCache = new Map<string, string>();

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) { this._open = normalizeBoolean(value); }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    @Attribute()
    get readonly(): boolean { return this._readonly; }
    set readonly(value: boolean | string) { this._readonly = normalizeBoolean(value); }

    @Attribute()
    get required(): boolean { return this._required; }
    set required(value: boolean | string) { this._required = normalizeBoolean(value); }

    @Attribute()
    get invalid(): boolean { return this._invalid; }
    set invalid(value: boolean | string) { this._invalid = normalizeBoolean(value); }

    @Attribute()
    get clearable(): boolean { return this._clearable; }
    set clearable(value: boolean | string) { this._clearable = normalizeBoolean(value); }

    @Attribute()
    get multiple(): boolean { return this._multiple; }
    set multiple(value: boolean | string) { this._multiple = normalizeBoolean(value); }

    @Attribute()
    get maxTagCount(): number | 'responsive' | undefined { return this._maxTagCount; }
    set maxTagCount(value: number | 'responsive' | string | undefined) {
        this._maxTagCount = normalizeMaxTagCount(value);
    }

    get editable(): boolean { return !this._disabled && !this._readonly; }

    get removeGlyph(): string {
        return UI_GLYPHS.close;
    }

    get clearGlyph(): string {
        return UI_GLYPHS.close;
    }

    get displayLabel(): string {
        if (this._multiple) {
            return this.selectedChips.length || this.overflowLabel ? '' : String(this.placeholder || '');
        }
        return String(this.label || this.value || this.placeholder || '');
    }

    get selectedChips(): SelectionChip[] {
        return resolveSelectedChips(this.values, this.options, this.chipCache);
    }

    get tagLimit(): number | undefined {
        if (this._maxTagCount !== 'responsive') {
            return this._maxTagCount;
        }
        return Math.max(0, Math.floor(Number(this.responsiveTagCount) || 3));
    }

    @Computed()
    get chipWindow() {
        return resolveChipWindow(
            this.selectedChips,
            this.tagLimit,
            this.tagsExpanded,
            Number(this.responsiveTagCount) || 3
        );
    }

    get visibleChips(): SelectionChip[] {
        return this.chipWindow.visible;
    }

    @Computed()
    get overflowLabel(): string {
        if (!this._multiple) {
            return '';
        }
        if (this.tagsExpanded && this.tagLimit !== undefined && this.selectedChips.length > this.tagLimit) {
            return this.showLessLabel;
        }
        return formatSelectionOverflowLabel(this.chipWindow.omitted, this.maxTagPlaceholder);
    }

    get overflowTitleText(): string {
        return this.tagsExpanded ? this.showLessTitle : this.showMoreTitle;
    }

    get hasValue(): boolean {
        return this._multiple ? this.selectedChips.length > 0 : !!(this.value || this.label);
    }

    get triggerClass(): string {
        return [
            this._open ? 'is-open' : '',
            this._disabled ? 'is-disabled' : '',
            this._readonly ? 'is-readonly' : '',
            this._invalid ? 'is-invalid' : '',
            this._required ? 'is-required' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    tagLabel(chip: SelectionChip): string {
        const custom = this.tagRender?.(chip);
        return custom === undefined || custom === null || custom === '' ? chip.label : String(custom);
    }

    activate(): void {
        if (this._disabled) {
            return;
        }
        this.action.emit();
    }

    clear(event?: Event): void {
        event?.stopPropagation?.();
        if (!this.editable) {
            return;
        }
        if (this._multiple) {
            if (!this.values?.length) {
                return;
            }
            this.values = [];
            this.valuesAction.emit([]);
            this.clearAction.emit();
            this.emitChange('clear', 'pointer', []);
            return;
        }
        const hadValue = this.hasValue;
        this.value = '';
        this.label = '';
        this.clearAction.emit();
        if (hadValue) {
            this.emitChange('clear', 'pointer', []);
        }
    }

    remove(value: string, event?: Event, source: SelectionChangeSource = 'pointer'): void {
        event?.stopPropagation?.();
        if (!this.editable) {
            return;
        }
        const current = normalizeSelectionValues(this.values);
        const next = current.filter(item => item !== String(value));
        if (next.length === current.length) {
            return;
        }
        this.values = next;
        this.removeAction.emit(String(value));
        this.valuesAction.emit(next);
        this.emitChange('remove', source);
    }

    toggleTags(event?: Event): void {
        event?.stopPropagation?.();
        this.tagsExpanded = !this.tagsExpanded;
    }

    protected emitChange(
        action: 'select' | 'deselect' | 'remove' | 'clear' | 'set',
        source: SelectionChangeSource,
        values: readonly string[] = this.values
    ): void {
        this.changeAction.emit(createSelectionChange(values, this.options, action, source));
    }

    onKeydown(event: any): void {
        if (this._disabled) {
            return;
        }
        const key = String(event?.key || '');
        if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
            event?.preventDefault?.();
            this.activate();
            return;
        }
        if (key === 'Escape' && this._clearable) {
            this.clear(event);
            return;
        }
        if (key === 'Backspace' && this._multiple && this.selectedChips.length) {
            event?.preventDefault?.();
            event?.stopPropagation?.();
            this.remove(this.selectedChips[this.selectedChips.length - 1].value, event, 'keyboard');
        }
    }

    chipKeydown(value: string, event: any): void {
        const key = String(event?.key || '');
        if (key === 'Delete' || key === 'Backspace') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.remove(value, event, 'keyboard');
            return;
        }
        if (key === 'ArrowLeft' || key === 'ArrowRight') {
            this.focusChipRemove(value, key === 'ArrowRight' ? 1 : -1, event);
            return;
        }
        if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.remove(value, event, 'keyboard');
        }
    }

    toggleKeydown(event: any): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.toggleTags();
        }
    }

    protected focusChipRemove(value: string, delta: number, event: any): void {
        const root = event?.currentTarget?.parentElement?.parentElement as HTMLElement | undefined;
        const buttons = Array.from(root?.querySelectorAll?.('.ui-select-chip-remove') || []) as HTMLElement[];
        if (!buttons.length) {
            return;
        }
        event?.preventDefault?.();
        event?.stopPropagation?.();
        const current = buttons.findIndex(button => String(button.getAttribute?.('data-value') ?? '') === String(value));
        const index = current < 0 ? 0 : Math.max(0, Math.min(buttons.length - 1, current + delta));
        buttons[index]?.focus?.();
    }
}
