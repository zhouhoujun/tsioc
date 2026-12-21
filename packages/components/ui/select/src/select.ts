import { AfterViewInit, Attribute, Component, Computed, ElementRef, OnDestroy, ViewChild, noReact, EventEmitter } from '@tsdi/components';
import { clampSelectIndex } from '@tsdi/components/ui/common';
import { nextUiId, normalizeBoolean } from '@tsdi/components/ui/common';
import { SelectionCore } from '@tsdi/components/ui/common';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { bindSelectionPanel, SelectionPanelPolicy, resolveSelectionPanelPolicy } from '@tsdi/components/ui/common';
import {
    createSelectionChange,
    normalizeMaxTagCount,
    normalizeSelectionValues,
    toggleSelectionValue,
    SelectionChange,
    SelectionChangeSource,
    SelectionChip
} from '@tsdi/components/ui/common';
import { resolveSelectChipModel, selectOptionLabel, selectTagLabel, SelectChipModel } from './select.chips';
import { resolveSelectDisplayOptions, resolveSelectOptionViews } from './select.options';
import { handleSelectChipKeydown, handleSelectListboxKeydown, SelectKeyboardHost, typeaheadSelect } from './select.keys';
import { resolveSelectContentWidth } from './select.layout';
import { loadSelectSource, retrySelectSource } from './select.source';
import { SelectionSource } from '@tsdi/components/ui/common';
import { UI_GLYPHS } from '@tsdi/components/ui/common';
import { installSelectStyles } from './select.styles';
import { IconDirective } from '../../icon';
import {
    createSelectPreviewState,
    transitionSelectPreview,
    SelectPreviewEvent,
    SelectPreviewState
} from './select-preview';

export type SelectSource = SelectionSource<SelectOption>;

export interface SelectOption {
    label: string;
    value: string;
    description?: string;
    disabled?: boolean;
    /** Optional group heading (rendered before the first option of a group). */
    group?: string;
}

/**
 * Renderer-neutral select/list shell shared by the TUI and web console.
 * Hosts provide the options, window and styles; the console/html renderer own
 * how `<select>` is painted and how pointer rows are hit-tested.
 */
@Component({
    selector: 'select-list, ui-select-list',
    imports: [IconDirective],
    template: `
    <div #selectRoot class="console-panel select-list {{widthClass}} {{stateClass}}" role="dialog" aria-label="{{ariaLabel}}">
        <div class="select-shell {{suggestion ? 'select-suggestions' : 'select-card'}}">
            <span class="dialog-close" role="button" tabindex="0" focusable="true" v-if="closable"
                aria-label="{{closeTitleText}}" data-cell-width="2" @click="close" @keydown="closeKeydown($event)"><icon v-if="closeLabel === '✕' || closeLabel === '×'" name="close" size="sm" aria-hidden="true"></icon><span v-else>{{closeLabel}}</span></span>
            <label class="select-title" v-if="title">{{title}}</label>
            <label class="select-meta" v-if="meta">{{meta}}</label>
            <div class="select-values" v-if="multiple && (visibleLabels.length || overflowLabel)">
                <span class="select-value" v-for="item in visibleLabels" trackBy="value">{{tagLabel(item)}}<span
                    class="select-value-remove" role="button" tabindex="0" focusable="true" v-if="editable"
                    aria-label="{{removeValueTitleText}} {{item.label}}"
                    data-value="{{item.value}}"
                    @click="removeValue(item.value)" @keydown="chipKeydown(item.value, $event)"><icon v-if="removeGlyph === '✕' || removeGlyph === '×'" name="close" size="xs" aria-hidden="true"></icon><span v-else>{{removeGlyph}}</span></span></span>
                <span class="select-overflow {{overflowLabel ? 'is-visible' : 'is-hidden'}}" role="button" tabindex="0" focusable="true"
                    aria-label="{{overflowTitleText}}"
                    @click="toggleTags" @keydown="toggleTagsKeydown($event)">{{overflowLabel}}</span>
                <span class="select-clear" role="button" tabindex="0" focusable="true"
                    v-if="clearable && editable" @click="clearValues" @keydown="clearValuesKeydown($event)">{{clearLabel}}</span>
            </div>
            <input class="select-search" v-if="searchable" type="text" role="combobox"
                aria-label="{{ariaLabel}}" aria-autocomplete="list" aria-expanded="true"
                aria-controls="{{listId}}" aria-activedescendant="{{activeDescendant}}"
                aria-required="{{required}}" aria-invalid="{{invalid}}"
                aria-describedby="{{describedby}}"
                [value]="query" [disabled]="disabled" [readOnly]="readonly"
                placeholder="{{filterPlaceholderText}}"
                @input="onSearchInput($event)" @keydown="onListboxKeydown($event)" />
            <select class="select-core"
                aria-label="{{ariaLabel}}"
                multiple="{{multiple}}"
                values="{{valuesJson}}"
                options="{{optionsJson}}"
                selectedIndex="{{selectedIndexText}}"
                visibleCount="{{visibleCountText}}"
                detailLines="{{detailLinesJson}}"
                optionClass="select-option"
                optionActiveClass="select-option is-selected"
                @keydown="emitKeydown($event)"
                @select-option="emitSelection($event)"></select>
            <div class="select-rows" role="listbox" id="{{listId}}" aria-label="{{ariaLabel}}"
                aria-multiselectable="{{multiple}}" aria-activedescendant="{{activeDescendant}}"
                aria-disabled="{{disabled}}" aria-readonly="{{readonly}}"
                aria-required="{{required}}" aria-invalid="{{invalid}}"
                aria-describedby="{{describedby}}" aria-busy="{{loading}}"
                tabindex="{{disabled ? -1 : (searchable ? -1 : 0)}}" focusable="{{!searchable && !disabled}}"
                [style]="scrollStyle" @keydown="onListboxKeydown($event)">
                <div class="select-row" v-for="option in visibleOptions" trackBy="index">
                    <span class="select-group" role="presentation" v-if="option.showGroup">{{option.group}}</span>
                    <span class="{{option.className}}" role="option" id="{{optionId(option.index)}}"
                        aria-selected="{{option.selected}}" aria-disabled="{{option.disabled}}"
                        @click="choose(option.index)">
                        <span class="select-option-label">{{option.label}}</span><span class="select-option-description" v-if="option.description">{{option.description}}</span>
                    </span>
                </div>
                <label class="select-detail" v-for="line in detailLines" v-if="detailLines && detailLines.length">{{line}}</label>
            </div>
            <span class="select-loading {{loading ? 'is-visible' : 'is-hidden'}}" role="status">{{loadingText}}</span>
            <span class="select-error {{error ? 'is-visible' : 'is-hidden'}}" role="alert">{{error}}</span>
            <span class="select-empty {{emptyText && !visibleOptions.length && !loading ? 'is-visible' : 'is-hidden'}}">{{emptyLabelText}}</span>
            <span class="select-retry {{error && source ? 'is-visible' : 'is-hidden'}}" role="button" tabindex="0" focusable="true"
                @click="retrySource" @keydown="retryKeydown($event)">{{retryLabelText}}</span>
            <label class="select-hint" v-if="hint">{{hint}}</label>
        </div>
    </div>`
})
export class SelectComponent implements AfterViewInit, OnDestroy {
    @ViewChild('selectRoot', ElementRef) selectRoot?: ElementRef;
    private releasePanel?: () => void;

    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installSelectStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    get selectionPolicy() {
        return resolveSelectionPanelPolicy(this.policy, { outside: false, escape: true });
    }

    private _policy?: SelectionPanelPolicy;

    @Attribute()
    get policy(): SelectionPanelPolicy | undefined { return this._policy; }
    set policy(value: SelectionPanelPolicy | undefined) {
        this._policy = value && typeof value === 'object' ? value : undefined;
        if (this._open) {
            this.releasePanel?.();
            this.releasePanel = undefined;
            void Promise.resolve().then(() => this.syncPanel());
        }
    }

    onAfterViewInit(): void {
        if (this.source) {
            this.loadSource(this.query);
        }
        if (this._open) {
            void Promise.resolve().then(() => this.syncPanel());
        }
    }

    protected syncPanel(): void {
        if (!this._open || this.releasePanel || (!this.selectionPolicy.outside && !this.selectionPolicy.escape)) {
            return;
        }
        const root = this.selectRoot?.nativeElement as HTMLElement | undefined;
        this.releasePanel = bindSelectionPanel(root?.ownerDocument, {
            anchor: root,
            outside: this.selectionPolicy.outside,
            escape: this.selectionPolicy.escape,
            close: () => this.close()
        });
    }

    readonly listId = nextUiId('ui-select-list');
    private readonly selection = new SelectionCore();

    @Attribute() options: SelectOption[] = [];
    /** Host preview hook; return an undo function to revert the preview. */
    @Attribute() highlightAction?: (value: string) => void | (() => void);
    @Attribute() selectedIndex = 0;
    private _open = true;
    private preview: SelectPreviewState = createSelectPreviewState(true);

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) {
        const next = normalizeBoolean(value, true);
        if (next === this._open) {
            return;
        }
        this._open = next;
        this.dispatchPreview({ type: 'open.changed', open: next });
        if (next) {
            void Promise.resolve().then(() => this.syncPanel());
        } else {
            this.releasePanel?.();
            this.releasePanel = undefined;
        }
    }
    private previewUndo?: () => void;

    /** Update the active row and preview it when a highlight hook exists. */
    setSelectedIndex(index: number, preview = true): void {
        this.selectedIndex = index;
        if (preview && this.highlightAction) {
            this.previewAt(index);
        }
    }

    @Attribute() visibleCount = 0;
    @Attribute() title = '';
    @Attribute() hint = '';
    @Attribute() meta = '';
    @Attribute() detailLines: string[] = [];
    /** Empty-state copy shown when a live filter matched nothing. */
    @Attribute() emptyText = '';
    @Attribute() ariaLabel = 'Selection menu';
    /** @deprecated Use `ariaLabel` (kept for existing hosts). */
    @Attribute()
    get accessibilityLabel(): string { return this.ariaLabel; }
    set accessibilityLabel(value: string) { this.ariaLabel = String(value ?? ''); }
    @Attribute() closeLabel = UI_GLYPHS.close;
    @Attribute() removeGlyph = UI_GLYPHS.close;
    @Attribute() closeTitle = 'Close';
    private _closable = true;
    @Attribute()
    get closable(): boolean { return this._closable; }
    set closable(value: boolean | string) { this._closable = normalizeBoolean(value); }
    /** Composer-attached suggestion lists keep the opencode rails. */
    @Attribute() suggestion = false;
    /** Content-fit the blocking menu instead of spanning the terminal. */
    @Attribute() fitContent = false;
    /** Browser-side viewport guard; empty disables the inline scroll box. */
    @Attribute() maxHeight = '60vh';
    @Attribute() maxWidth = 88;
    @Attribute() minWidth = 28;
    /** Unfiltered title used for width (live filter text must not resize the card). */
    @Attribute() widthTitle = '';
    /** Unfiltered options used for width; a filtered `options` list may be shorter. */
    @Attribute() widthOptions?: SelectOption[];
    @Attribute() selectAction = new EventEmitter<string>();
    @Attribute() valuesAction = new EventEmitter<string[]>();
    @Attribute() removeAction = new EventEmitter<string>();
    @Attribute() clearLabel = 'Clear';
    @Attribute() removeValueTitle = 'Remove';
    @Attribute() filterPlaceholder = 'Search…';
    @Attribute() loadingLabel = 'Loading…';
    /** Optional chip renderer; returns the chip text (not markup). */
    @Attribute() tagRender?: (chip: SelectionChip) => string;
    /** Optional option label renderer; applies to DOM rows and the TUI list. */
    @Attribute() optionRender?: (option: SelectOption) => string;
    @Attribute() maxTagPlaceholder?: (omitted: SelectionChip[]) => string;
    @Attribute() changeAction = new EventEmitter<SelectionChange>();
    @Attribute() showMoreTitle = 'Show all selected';
    @Attribute() showLessTitle = 'Show fewer';
    @Attribute() showLessLabel = UI_GLYPHS.minus;
    @Attribute() responsiveTagCount = 3;
    private _tokenSeparators: string[] = [];
    @Attribute() describedby = '';
    tagsExpanded = false;

    get loadingText(): string { return uiText(this.i18n, 'ui.common.loading', this.loadingLabel); }
    get filterPlaceholderText(): string { return uiText(this.i18n, 'ui.common.search', this.filterPlaceholder); }
    get closeTitleText(): string { return uiText(this.i18n, 'ui.common.close', this.closeTitle); }
    get removeValueTitleText(): string { return uiText(this.i18n, 'ui.common.remove', this.removeValueTitle); }
    get emptyLabelText(): string { return this.emptyText ? uiText(this.i18n, 'ui.common.noMatches', this.emptyText) : ''; }
    @Attribute() source?: SelectSource;
    @Attribute() debounce = 0;
    @Attribute() cacheSize = 20;
    @Attribute() filterOption?: ((option: SelectOption, query: string) => boolean) | false;
    @Attribute() searchAction = new EventEmitter<string>();
    @Attribute() retryLabel = 'Retry';
    get retryLabelText(): string { return uiText(this.i18n, 'ui.common.retry', this.retryLabel); }
    @Attribute() closeAction = new EventEmitter<void>();
    @Attribute() keydownAction = new EventEmitter<KeyboardEvent>();

    private _multiple = false;
    private _clearable = false;
    private _searchable = false;
    private _tags = false;
    private _disabled = false;
    private _readonly = false;
    private _required = false;
    private _invalid = false;
    private _filterSelectedOptions = false;
    private _maxTagCount?: number | 'responsive';
    query = '';
    loading = false;
    error = '';
    private sourceItems: SelectOption[] = [];
    private sourceController?: import('../../src/selection-source').SelectionSourceController<SelectOption>;
    private typeaheadBuffer = '';
    private typeaheadAt = 0;

    @Attribute()
    get multiple(): boolean { return this._multiple; }
    set multiple(value: boolean | string) { this._multiple = normalizeBoolean(value); }

    @Attribute()
    get clearable(): boolean { return this._clearable; }
    set clearable(value: boolean | string) { this._clearable = normalizeBoolean(value); }

    @Attribute() values: string[] = [];

    @Attribute()
    get searchable(): boolean { return this._searchable; }
    set searchable(value: boolean | string) { this._searchable = normalizeBoolean(value); }

    @Attribute()
    get tags(): boolean { return this._tags; }
    set tags(value: boolean | string) { this._tags = normalizeBoolean(value); }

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
    get filterSelectedOptions(): boolean { return this._filterSelectedOptions; }
    set filterSelectedOptions(value: boolean | string) { this._filterSelectedOptions = normalizeBoolean(value); }

    @Attribute()
    get maxTagCount(): number | 'responsive' | undefined { return this._maxTagCount; }
    set maxTagCount(value: number | 'responsive' | string | undefined) {
        this._maxTagCount = normalizeMaxTagCount(value);
    }

    @Attribute()
    get tokenSeparators(): string[] { return this._tokenSeparators; }
    set tokenSeparators(value: string[] | string | null | undefined) {
        this._tokenSeparators = Array.isArray(value)
            ? value.map(String).filter(Boolean)
            : value ? [String(value)] : [];
    }

    get editable(): boolean { return !this._disabled && !this._readonly; }

    get stateClass(): string {
        return [
            this._disabled ? 'is-disabled' : '',
            this._readonly ? 'is-readonly' : '',
            this._invalid ? 'is-invalid' : '',
            this._required ? 'is-required' : ''
        ].filter(Boolean).join(' ');
    }

    @Computed()
    get scrollStyle(): Record<string, string> {
        return this.maxHeight
            ? {
                'max-height': String(this.maxHeight),
                'overflow-y': 'auto',
                'overscroll-behavior': 'contain'
            }
            : {};
    }

    private selectedLabelCache = new Map<string, string>();

    @Computed()
    get chipModel(): SelectChipModel {
        return resolveSelectChipModel(this as any, this.selectedLabelCache);
    }

    get selectedLabels(): SelectionChip[] {
        return this.chipModel.all;
    }

    get tagLimit(): number | undefined {
        return this.chipModel.limit;
    }

    get chipWindow(): SelectChipModel {
        return this.chipModel;
    }

    get visibleLabels(): SelectionChip[] {
        return this.chipModel.visible;
    }

    @Computed()
    get overflowLabel(): string {
        return this.chipModel.overflow;
    }

    get overflowTitleText(): string {
        return this.tagsExpanded ? this.showLessTitle : this.showMoreTitle;
    }

    tagLabel(chip: SelectionChip): string {
        return selectTagLabel(chip, this.tagRender);
    }

    optionLabel(option: SelectOption): string {
        return selectOptionLabel(option, this.optionRender);
    }

    @Computed()
    get valuesJson(): string {
        return JSON.stringify(normalizeSelectionValues(this.values));
    }

    get displayOptions(): SelectOption[] {
        return resolveSelectDisplayOptions(
            this.source ? this.sourceItems : (this.options || []),
            this.query,
            this._tags,
            this._multiple && this._filterSelectedOptions,
            this.values,
            this.filterOption
        );
    }

    get activeIndex(): number {
        return clampSelectIndex(this.displayOptions.length, Number(this.selectedIndex));
    }

    setQuery(value: string): void {
        if (!this.editable) {
            return;
        }
        const next = String(value ?? '');
        if (next === this.query) { return; }
        this.query = next;
        this.setSelectedIndex(0);
        this.error = '';
        this.searchAction.emit(next);
        this.loadSource(next);
    }

    onSearchInput(event: any): void {
        if (!this.editable) {
            return;
        }
        const raw = String(event?.target?.value ?? '');
        const separators = (this.tokenSeparators || []).map(String).filter(Boolean);
        if (this._tags && separators.length && separators.some(separator => raw.includes(separator))) {
            let parts = [raw];
            separators.forEach(separator => {
                parts = parts.flatMap(part => part.split(separator));
            });
            const last = parts.pop() ?? '';
            parts.map(part => part.trim()).filter(Boolean).forEach(token => this.addTag(token, 'keyboard'));
            this.setQuery(last);
            return;
        }
        this.setQuery(raw);
    }

    addTag(value: string, source: SelectionChangeSource = 'keyboard'): void {
        const token = String(value ?? '').trim();
        if (!token || !this.editable || normalizeSelectionValues(this.values).includes(token)) {
            return;
        }
        this.values = [...normalizeSelectionValues(this.values), token];
        this.selectAction.emit(token);
        this.valuesAction.emit(this.values);
        this.emitChange('select', source);
    }

    loadSource(query: string): void {
        loadSelectSource(this as any, query);
    }

    retrySource(): void {
        retrySelectSource(this as any);
    }

    retryKeydown(event: any): void {
        this.activateKey(event, () => this.retrySource());
    }

    optionId(index: number): string {
        return `${this.listId}-option-${index}`;
    }

    get activeDescendant(): string {
        return this.displayOptions.length ? this.optionId(this.activeIndex) : '';
    }

    onListboxKeydown(event: any): void {
        handleSelectListboxKeydown(this as unknown as SelectKeyboardHost, event);
    }

    protected typeahead(key: string): void {
        const next = typeaheadSelect(
            this.displayOptions,
            this.activeIndex,
            this.typeaheadBuffer,
            this.typeaheadAt,
            key
        );
        this.typeaheadBuffer = next.buffer;
        this.typeaheadAt = next.at;
        if (next.index >= 0) {
            this.setSelectedIndex(next.index);
        }
    }

    removeValue(value: string, event?: Event, source: SelectionChangeSource = 'pointer'): void {
        event?.stopPropagation?.();
        if (!this.editable) {
            return;
        }
        const current = normalizeSelectionValues(this.values);
        const next = current.filter(item => item !== String(value));
        if (next.length === current.length) { return; }
        this.values = next;
        this.removeAction.emit(String(value));
        this.valuesAction.emit(next);
        this.emitChange('remove', source);
    }

    closeKeydown(event: any): void { this.activateKey(event, () => this.close()); }
    removeValueKeydown(value: string, event: any): void {
        this.activateKey(event, () => this.removeValue(value, event, 'keyboard'));
    }
    clearValuesKeydown(event: any): void {
        this.activateKey(event, () => this.clearValues(event, 'keyboard'));
    }
    toggleTagsKeydown(event: any): void {
        this.activateKey(event, () => this.toggleTags());
    }
    chipKeydown(value: string, event: any): void {
        handleSelectChipKeydown(this as any, value, event);
    }

    protected activateKey(event: any, run: () => void): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            run();
        }
    }

    clearValues(event?: Event, source: SelectionChangeSource = 'pointer'): void {
        event?.stopPropagation?.();
        if (!this.editable || !this.values?.length) { return; }
        this.values = [];
        this.valuesAction.emit([]);
        this.emitChange('clear', source);
    }

    toggleTags(): void {
        this.tagsExpanded = !this.tagsExpanded;
    }

    get widthClass(): string {
        return this.fitContent ? `dialog-w-${this.resolveContentWidth()}` : '';
    }

    /** Fit blocking menus to their widest title/option; suggestions stay full width. */
    protected resolveContentWidth(): number {
        return resolveSelectContentWidth(
            this.widthOptions?.length ? this.widthOptions : (this.options || []),
            this.widthTitle || this.title || '',
            this.hint,
            this.meta,
            Number(this.maxWidth) || 88,
            Number(this.minWidth) || 28
        );
    }

    /** Windowed rows for renderers that paint real elements (browser). */
    @Computed()
    get visibleOptions() {
        return resolveSelectOptionViews(
            this.displayOptions,
            Number(this.selectedIndex),
            Number(this.visibleCount),
            this.values,
            this._multiple,
            this._disabled,
            option => this.optionLabel(option)
        );
    }

    protected dispatchPreview(event: SelectPreviewEvent): void {
        const next = transitionSelectPreview(this.preview, event);
        this.preview = next.state;
        next.effects.forEach(effect => {
            if (effect.type === 'preview.revert') {
                const undo = this.previewUndo;
                this.previewUndo = undefined;
                undo?.();
                return;
            }
            const undo = this.highlightAction?.(effect.key);
            this.previewUndo = typeof undo === 'function' ? undo : undefined;
        });
    }

    protected previewAt(index: number): void {
        const options = this.displayOptions;
        const resolved = this.selection.resolve(options, index);
        const option = options[resolved];
        this.dispatchPreview({
            type: 'highlight.changed',
            key: option ? String(option.value) : undefined,
            previewable: !!this.highlightAction
        });
    }

    choose(index: number, source: SelectionChangeSource = 'pointer'): void {
        if (!this.editable) {
            return;
        }
        const option = this.displayOptions[index];
        if (!option || option.disabled) {
            return;
        }
        this.dispatchPreview({ type: 'option.selected', key: String(option.value), closing: true });
        if (this._multiple) {
            const value = String(option.value);
            const next = toggleSelectionValue(this.values, value);
            this.values = next.values;
            next.selected ? this.selectAction.emit(value) : this.removeAction.emit(value);
            this.valuesAction.emit(this.values);
            this.setSelectedIndex(index, false);
            this.emitChange(next.selected ? 'select' : 'deselect', source);
            return;
        }
        this.selectAction.emit(option.value);
        this.emitChange('set', source, [String(option.value)]);
    }

    protected emitChange(
        action: 'select' | 'deselect' | 'remove' | 'clear' | 'set',
        source: SelectionChangeSource,
        values: readonly string[] = this.values
    ): void {
        this.changeAction.emit(createSelectionChange(
            values,
            [...(this.options || []), ...(this.sourceItems || [])],
            action,
            source
        ));
    }

    @Computed()
    get optionsJson(): string {
        return JSON.stringify(this.displayOptions.map(option => ({
            ...option,
            label: this.optionLabel(option)
        })));
    }

    @Computed()
    get detailLinesJson(): string {
        return this.detailLines?.length ? JSON.stringify(this.detailLines) : '';
    }

    get selectedIndexText(): string {
        return String(this.selectedIndex ?? 0);
    }

    get visibleCountText(): string {
        return String(this.visibleCount || 0);
    }

    emitKeydown(event: KeyboardEvent): void {
        this.keydownAction.emit(event);
    }

    emitSelection(event: { optionIndex?: number } | undefined): void {
        const index = Number(event?.optionIndex);
        if (!Number.isInteger(index)) {
            return;
        }
        const option = this.displayOptions[index];
        if (!option) {
            return;
        }
        this.choose(index, 'pointer');
    }

    close(): void {
        this.tagsExpanded = false;
        this.open = false;
        this.closeAction.emit();
    }

    onDestroy(): void {
        this.sourceController?.dispose();
        this.sourceController = undefined;
        this.releasePanel?.();
        this.releasePanel = undefined;
        this.dispatchPreview({ type: 'disposed' });
    }
}
