import { Attribute, Component, Computed, ElementRef, OnDestroy, ViewChild, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { SelectionCore } from '@tsdi/components/ui/common';
import { UI_GLYPHS } from '@tsdi/components/ui/common';
import { installCascaderStyles } from './cascader.styles';
import { bindSelectionPanel, SelectionPanelPolicy, resolveSelectionPanelPolicy } from '@tsdi/components/ui/common';
import {
    createSelectionChange,
    formatSelectionOverflowLabel,
    normalizeMaxTagCount,
    resolveChipWindow,
    SelectionChange,
    SelectionChangeAction,
    SelectionChip
} from '@tsdi/components/ui/common';

export interface CascaderOption {
    label: string;
    value: string;
    children?: CascaderOption[];
    disabled?: boolean;
}

interface CascaderViewOption {
    key: string;
    value: string;
    label: string;
    disabled: boolean;
    selected: boolean;
    expanded: boolean;
    hasChildren: boolean;
    className: string;
}

interface CascaderColumn {
    key: string;
    level: number;
    title: string;
    options: CascaderViewOption[];
}

/**
 * Hierarchical path picker (Ant Design Cascader).
 *
 * Browsers show one column per level; terminal hosts stack the same columns
 * with their titles. Choosing a branch keeps the panel open and appends a
 * column; choosing a leaf commits the path and emits `changeAction(path, nodes)`.
 */
@Component({
    selector: 'ui-cascader',
    template: `
    <div #cascadeRoot class="ui-cascader {{cascadeClass}}" role="combobox"
        aria-label="{{ariaLabel}}" aria-haspopup="listbox" aria-expanded="{{openState}}"
        aria-disabled="{{disabled}}" aria-readonly="{{readonly}}" aria-invalid="{{invalid}}"
        tabindex="{{disabled ? -1 : 0}}" focusable="{{!disabled}}"
        @keydown="onKeydown($event)">
        <span class="ui-cascader-trigger" @click="toggle">
            <span class="ui-cascader-values" role="list" v-if="multiple && (visibleChips.length || overflowLabel)">
                <span class="ui-cascader-chip" role="listitem" v-for="chip in visibleChips" trackBy="key">
                    <span class="ui-cascader-chip-label">{{tagLabel(chip)}}</span>
                    <button class="ui-cascader-chip-remove" type="button" data-key="{{chip.key}}"
                        aria-label="{{removeLabel}}" v-if="editable" @click="removeChip(chip.key, $event)"
                        @keydown="chipKeydown(chip.key, $event)">{{removeGlyph}}</button>
                </span>
                <span class="ui-cascader-chip-overflow {{overflowLabel ? 'is-visible' : 'is-hidden'}}" role="button"
                    tabindex="0" focusable="true" aria-label="{{overflowTitleText}}"
                    @click="toggleTags($event)" @keydown="toggleTagKeydown($event)">{{overflowLabel}}</span>
            </span>
            <span class="ui-cascader-value" v-if="!multiple && displayLabel">{{displayLabel}}</span>
            <span class="ui-cascader-value is-placeholder" v-if="!multiple && !displayLabel">{{placeholder}}</span>
            <span class="ui-cascader-value is-placeholder" v-if="multiple && !visibleChips.length && !overflowLabel">{{placeholder}}</span>
            <span class="ui-cascader-caret" aria-hidden="true">{{openState ? '${UI_GLYPHS.chevronDown}' : '${UI_GLYPHS.chevronRight}'}}</span>
        </span>
        <div class="ui-cascader-panel" role="listbox" v-if="openState">
            <div class="ui-cascader-column" v-for="column in columns" trackBy="key">
                <span class="ui-cascader-column-title">{{column.title}}</span>
                <span class="{{option.className}}" role="option"
                    aria-selected="{{option.selected}}" aria-disabled="{{option.disabled}}"
                    tabindex="{{optionTabIndex(column.level, option)}}" focusable="{{!option.disabled}}"
                    v-for="option in column.options" trackBy="key"
                    @click="choose(column.level, option)"
                    @keydown="onOptionKeydown($event, column, option)">
                    <span class="ui-cascader-option-label">{{option.label}}</span><span class="ui-cascader-option-caret" v-if="option.hasChildren" aria-hidden="true">{{option.expanded ? '${UI_GLYPHS.chevronDown}' : '${UI_GLYPHS.chevronRight}'}}</span>
                </span>
            </div>
        </div>
    </div>`
})
export class CascaderComponent implements OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installCascaderStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @ViewChild('cascadeRoot', ElementRef) cascadeRoot?: ElementRef;

    @Attribute() options: CascaderOption[] = [];
    @Attribute() placeholder = 'Select…';
    @Attribute() ariaLabel = 'Cascader';
    @Attribute() policy?: SelectionPanelPolicy;
    @Attribute() className = '';
    @Attribute() changeAction = new EventEmitter<[string[], CascaderOption[]]>();
    @Attribute() valuesChangeAction = new EventEmitter<string[][]>();
    @Attribute() selectionChangeAction = new EventEmitter<SelectionChange>();
    @Attribute() responsiveTagCount = 3;
    @Attribute() tagRender?: (chip: SelectionChip) => string;
    @Attribute() maxTagPlaceholder?: (omitted: SelectionChip[]) => string;
    @Attribute() showMoreTitle = 'Show all selected';
    @Attribute() showLessTitle = 'Show fewer';
    @Attribute() showLessLabel = UI_GLYPHS.minus;
    @Attribute() removeLabel = 'Remove';
    tagsExpanded = false;

    private readonly selection = new SelectionCore();
    private _multiple = false;
    private _readonly = false;
    private _invalid = false;
    private _maxTagCount?: number | 'responsive';
    private _values: string[][] = [];
    private _open = false;
    private releasePanel?: () => void;
    private _disabled = false;
    private _value: string[] = [];
    private browsing: string[] = [];

    @Attribute()
    get value(): string[] { return this._value; }
    set value(value: string[] | string) {
        const next = Array.isArray(value) ? value.map(String) : [];
        const changed = next.length !== this._value.length
            || next.some((entry, index) => entry !== this._value[index]);
        this._value = next;
        if (changed) {
            this.browsing = [...next];
        }
    }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    @Attribute()
    get readonly(): boolean { return this._readonly; }
    set readonly(value: boolean | string) { this._readonly = normalizeBoolean(value); }

    @Attribute()
    get invalid(): boolean { return this._invalid; }
    set invalid(value: boolean | string) { this._invalid = normalizeBoolean(value); }

    get editable(): boolean { return !this._disabled && !this._readonly; }

    @Attribute()
    get multiple(): boolean { return this._multiple; }
    set multiple(value: boolean | string) { this._multiple = normalizeBoolean(value); }

    @Attribute()
    get values(): string[][] { return this._values; }
    set values(value: string[][] | string[] | string) {
        const paths = Array.isArray(value) && Array.isArray(value[0])
            ? (value as string[][]).map(path => path.map(String))
            : [];
        this._values = paths;
    }

    @Attribute()
    get maxTagCount(): number | 'responsive' | undefined { return this._maxTagCount; }
    set maxTagCount(value: number | 'responsive' | string | undefined) {
        this._maxTagCount = normalizeMaxTagCount(value);
    }

    get openState(): boolean {
        return this._open && !this._disabled;
    }

    get cascadeClass(): string {
        return [
            this.openState ? 'is-open' : '',
            this._readonly ? 'is-readonly' : '',
            this._invalid ? 'is-invalid' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    get displayLabel(): string {
        return this.nodesFor(this._value).map(node => String(node.label ?? '')).join(' / ');
    }

    get selectedChips(): Array<{ key: string; label: string; path: string[] }> {
        return this._values.map(path => ({
            key: path.join('\u0000'),
            label: this.nodesFor(path).map(node => String(node.label ?? '')).join(' / '),
            path
        }));
    }

    get tagLimit(): number | undefined {
        if (this._maxTagCount !== 'responsive') {
            return this._maxTagCount;
        }
        return Math.max(0, Math.floor(Number(this.responsiveTagCount) || 3));
    }

    @Computed()
    get chipWindow() {
        const chips = this.selectedChips;
        const window = resolveChipWindow(
            chips.map(chip => ({ value: chip.key, label: chip.label })),
            this.tagLimit,
            this.tagsExpanded,
            Number(this.responsiveTagCount) || 3
        );
        const byKey = new Map(chips.map(chip => [chip.key, chip]));
        return {
            visible: window.visible.map(chip => byKey.get(chip.value)).filter(Boolean) as typeof chips,
            omitted: window.omitted.map(chip => byKey.get(chip.value)).filter(Boolean) as typeof chips
        };
    }

    get visibleChips(): Array<{ key: string; label: string; path: string[] }> {
        return this.chipWindow.visible;
    }

    @Computed()
    get overflowLabel(): string {
        if (this.tagsExpanded && this.tagLimit !== undefined && this.selectedChips.length > this.tagLimit) {
            return this.showLessLabel;
        }
        return formatSelectionOverflowLabel(
            this.chipWindow.omitted.map(chip => ({ value: chip.key, label: chip.label })),
            this.maxTagPlaceholder
        );
    }

    get overflowTitleText(): string {
        return this.tagsExpanded ? this.showLessTitle : this.showMoreTitle;
    }

    get removeGlyph(): string {
        return UI_GLYPHS.close;
    }

    tagLabel(chip: { key: string; label: string }): string {
        const custom = this.tagRender?.({ value: chip.key, label: chip.label });
        return custom === undefined || custom === null || custom === '' ? chip.label : String(custom);
    }

    get columns(): CascaderColumn[] {
        const columns: CascaderColumn[] = [];
        let levelOptions = Array.isArray(this.options) ? this.options : [];
        let level = 0;
        while (levelOptions.length) {
            const prefix = this.browsing.slice(0, level);
            columns.push({
                key: `level-${level}`,
                level,
                title: level === 0 ? this.ariaLabel : this.labelAt(prefix),
                options: levelOptions.map((option, index) => {
                    const path = [...prefix, String(option.value)];
                    return {
                        key: `${level}-${index}-${option.value}`,
                        value: String(option.value),
                        label: String(option.label ?? option.value),
                        disabled: option.disabled === true,
                        selected: this.isSelectedAt(level, String(option.value)),
                        expanded: this.browsing[level] === String(option.value),
                        hasChildren: Array.isArray(option.children) && option.children.length > 0,
                        className: [
                            'ui-cascader-option',
                            this.activeValueAt(level) === String(option.value) ? 'is-active' : '',
                            option.disabled ? 'is-disabled' : ''
                        ].filter(Boolean).join(' ')
                    } as CascaderViewOption;
                })
            });
            const branch = this.nodesFor(this.browsing)[level];
            levelOptions = branch && Array.isArray(branch.children) ? branch.children : [];
            level += 1;
        }
        return columns;
    }

    toggle(): void {
        if (!this.editable) {
            return;
        }
        this._open ? this.close() : this.open();
    }

    get selectionPolicy() { return resolveSelectionPanelPolicy(this.policy); }

    open(): void {
        if (!this.editable || this._open) {
            return;
        }
        this.browsing = this._multiple ? [] : [...this._value];
        this._open = true;
        void Promise.resolve().then(() => this.bindPanel());
    }

    onDestroy(): void {
        this.releasePanel?.();
        this.releasePanel = undefined;
    }

    protected bindPanel(): void {
        if (!this._open || this.releasePanel) {
            return;
        }
        const host = this.cascadeRoot?.nativeElement as any;
        const panel = host?.querySelector?.('.ui-cascader-panel');
        this.releasePanel = bindSelectionPanel(host?.ownerDocument, {
            anchor: host,
            panel,
            outside: this.selectionPolicy.outside,
            escape: this.selectionPolicy.escape,
            close: () => this.close()
        });
    }

    close(): void {
        this.releasePanel?.();
        this.releasePanel = undefined;
        if (!this._open) {
            return;
        }
        this._open = false;
        this.focusTrigger();
    }

    choose(level: number, option: CascaderViewOption): void {
        if (!this.editable || option.disabled) {
            return;
        }
        const prefix = this.browsing.slice(0, level);
        const path = [...prefix, option.value];
        if (option.hasChildren) {
            this.browsing = path;
            return;
        }
        this.commit(path);
    }

    onKeydown(event: any): void {
        if (!this.editable) {
            return;
        }
        const key = String(event?.key || '');
        if (key === 'Escape' && this._open) {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.close();
            return;
        }
        if (!this._open) {
            if (key === 'Backspace' && this._multiple && this.selectedChips.length) {
                event.preventDefault?.();
                event.stopPropagation?.();
                this.removeChip(this.selectedChips[this.selectedChips.length - 1].key, event);
                return;
            }
            if (key === 'Enter' || key === ' ' || key === 'Spacebar' || key === 'ArrowDown') {
                event.preventDefault?.();
                this.open();
            }
            return;
        }
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            event.preventDefault?.();
            this.moveActive(key === 'ArrowDown' ? 1 : -1);
            return;
        }
        if (key === 'Home' || key === 'End') {
            event.preventDefault?.();
            this.moveToEdge(key === 'End');
            return;
        }
        if (key === 'ArrowRight') {
            event.preventDefault?.();
            this.expandActive();
            return;
        }
        if (key === 'ArrowLeft') {
            event.preventDefault?.();
            this.collapseActive();
            return;
        }
        if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
            event.preventDefault?.();
            this.activateActive();
        }
    }

    onOptionKeydown(event: any, column: CascaderColumn, option: CascaderViewOption): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            this.choose(column.level, option);
        }
    }

    optionTabIndex(level: number, option: CascaderViewOption): number {
        return !option.disabled && this.activeValueAt(level) === option.value ? 0 : -1;
    }

    protected activeLevel(): number {
        return this.browsing.length ? this.browsing.length - 1 : 0;
    }

    protected activeValueAt(level: number): string {
        const current = this.browsing[level];
        if (current != null) {
            return String(current);
        }
        if (level === 0) {
            const first = this.levelNodes(0).find(option => !option.disabled);
            return first ? String(first.value) : '';
        }
        return '';
    }

    protected levelNodes(level: number): CascaderOption[] {
        if (level <= 0) {
            return Array.isArray(this.options) ? this.options : [];
        }
        const prefix = this.browsing.slice(0, level);
        return this.nodesFor(prefix)[level - 1]?.children || [];
    }

    protected activeNode(): { level: number; option: CascaderOption } | undefined {
        const level = this.activeLevel();
        const option = this.levelNodes(level).find(entry => String(entry.value) === this.activeValueAt(level));
        return option ? { level, option } : undefined;
    }

    protected setActive(level: number, value: string): void {
        const path = this.browsing.slice(0, level);
        path[level] = String(value);
        this.browsing = path;
    }

    protected moveActive(delta: number): void {
        const level = this.activeLevel();
        const nodes = this.levelNodes(level);
        const current = nodes.findIndex(option => String(option.value) === this.activeValueAt(level));
        const next = this.selection.move(nodes, current, delta);
        if (next >= 0) {
            this.setActive(level, String(nodes[next].value));
        }
    }

    protected moveToEdge(last: boolean): void {
        const level = this.activeLevel();
        const nodes = this.levelNodes(level);
        const next = last ? this.selection.last(nodes) : this.selection.first(nodes);
        if (next >= 0) {
            this.setActive(level, String(nodes[next].value));
        }
    }

    protected expandActive(): void {
        const active = this.activeNode();
        if (!active || active.option.disabled) {
            return;
        }
        const { level, option } = active;
        const children = Array.isArray(option.children) ? option.children : [];
        if (!children.length) {
            return;
        }
        if (this.browsing.length > level) {
            const child = this.selection.first(children);
            if (child >= 0) {
                this.setActive(level + 1, String(children[child].value));
            }
            return;
        }
        this.setActive(level, String(option.value));
    }

    protected collapseActive(): void {
        if (!this.browsing.length) {
            this.close();
            return;
        }
        this.browsing = this.browsing.slice(0, -1);
    }

    protected activateActive(): void {
        const active = this.activeNode();
        if (!active || active.option.disabled) {
            return;
        }
        const { level, option } = active;
        const path = [...this.browsing.slice(0, level), String(option.value)];
        if (Array.isArray(option.children) && option.children.length) {
            this.browsing = path;
            return;
        }
        this.commit(path);
    }

    protected commit(path: string[]): void {
        this.changeAction.emit([path, this.nodesFor(path)]);
        if (this._multiple) {
            const key = path.join('\u0000');
            const exists = this._values.some(item => item.join('\u0000') === key);
            this._values = exists
                ? this._values.filter(item => item.join('\u0000') !== key)
                : [...this._values, path];
            this.valuesChangeAction.emit(this._values.map(item => [...item]));
            this.emitSelectionChange(exists ? 'deselect' : 'select');
            this.browsing = path;
            return;
        }
        this._value = path;
        this.browsing = path;
        this._open = false;
        this.focusTrigger();
    }

    protected isSelectedAt(level: number, value: string): boolean {
        if (!this._multiple) {
            return this._value[level] === value;
        }
        return this._values.some(path =>
            path[level] === value
            && this.browsing.slice(0, level).every((entry, index) => path[index] === entry)
        );
    }

    removeChip(key: string, event?: Event): void {
        event?.stopPropagation?.();
        if (!this.editable) {
            return;
        }
        const next = this._values.filter(path => path.join('\u0000') !== String(key));
        if (next.length === this._values.length) {
            return;
        }
        const removed = this._values.find(path => path.join('\u0000') === String(key));
        this._values = next;
        if (removed) {
            this.changeAction.emit([removed, this.nodesFor(removed)]);
        }
        this.valuesChangeAction.emit(next.map(path => [...path]));
        this.emitSelectionChange('remove');
    }

    toggleTags(event?: Event): void {
        event?.stopPropagation?.();
        this.tagsExpanded = !this.tagsExpanded;
    }

    toggleTagKeydown(event: any): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.toggleTags();
        }
    }

    chipKeydown(key: string, event: any): void {
        if (event?.key === 'Delete' || event?.key === 'Backspace') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.removeChip(key, event);
        }
    }

    protected emitSelectionChange(action: SelectionChangeAction): void {
        this.selectionChangeAction.emit(createSelectionChange(
            this._values.map(path => path.join(' / ')), this._values.map(path => ({
                value: path.join(' / '),
                label: this.nodesFor(path).map(node => String(node.label ?? '')).join(' / ')
            })),
            action,
            'pointer'
        ));
    }

    protected focusTrigger(): void {
        void Promise.resolve().then(() => Promise.resolve()).then(() => {
            const host = this.elementRef?.nativeElement as any;
            const root = host?.matches?.('.ui-cascader') ? host : host?.querySelector?.('.ui-cascader');
            root?.focus?.();
        });
    }

    protected labelAt(prefix: string[]): string {
        const nodes = this.nodesFor(prefix);
        return String(nodes[nodes.length - 1]?.label ?? '');
    }

    protected nodesFor(path: string[]): CascaderOption[] {
        const nodes: CascaderOption[] = [];
        let level: CascaderOption[] = Array.isArray(this.options) ? this.options : [];
        for (const value of path) {
            const match = level.find(option => String(option.value) === String(value));
            if (!match) {
                break;
            }
            nodes.push(match);
            level = Array.isArray(match.children) ? match.children : [];
        }
        return nodes;
    }
}
