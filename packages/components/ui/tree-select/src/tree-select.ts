import { Attribute, Component, Computed, ElementRef, OnDestroy, ViewChild, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { TreeComponent } from '../../tree/src/tree';
import { TreeNode } from '../../tree/src/tree';
import { UI_GLYPHS } from '@tsdi/components/ui/common';
import { installTreeSelectStyles } from './tree-select.styles';
import { bindSelectionPanel, SelectionPanelPolicy, resolveSelectionPanelPolicy } from '@tsdi/components/ui/common';
import {
    createSelectionChange,
    formatSelectionOverflowLabel,
    normalizeMaxTagCount,
    normalizeSelectionValues,
    resolveChipWindow,
    resolveSelectedChips,
    SelectionChange,
    SelectionChangeAction,
    SelectionChip
} from '@tsdi/components/ui/common';

/**
 * Tree-backed single selection field (Ant Design TreeSelect).
 *
 * The trigger and panel are renderer-neutral: browsers position the tree panel
 * under the trigger, terminal hosts paint it inline. Keyboard: Enter/Space or
 * ArrowDown opens, Escape closes; the embedded tree keeps its own roving focus.
 */
@Component({
    selector: 'ui-tree-select',
    imports: [TreeComponent],
    template: `
    <div class="ui-tree-select {{selectClass}}" role="combobox"
        aria-label="{{ariaLabel}}" aria-haspopup="tree" aria-expanded="{{openState}}"
        aria-disabled="{{disabled}}" aria-readonly="{{readonly}}" aria-invalid="{{invalid}}"
        tabindex="{{disabled ? -1 : 0}}" focusable="{{!disabled}}"
        @keydown="onKeydown($event)">
        <span class="ui-tree-select-trigger" @click="toggle()">
            <span class="ui-tree-select-values" role="list" v-if="multiple && (visibleChips.length || overflowLabel)">
                <span class="ui-tree-select-chip" role="listitem" v-for="item in visibleChips" trackBy="value">
                    <span class="ui-tree-select-chip-label">{{tagLabel(item)}}</span>
                    <button class="ui-tree-select-chip-remove" type="button" data-value="{{item.value}}"
                        aria-label="{{removeLabel}}" v-if="editable"
                        @click="remove(item.value, $event)" @keydown="chipKeydown(item.value, $event)">{{removeGlyph}}</button>
                </span>
                <span class="ui-tree-select-chip-overflow {{overflowLabel ? 'is-visible' : 'is-hidden'}}" role="button"
                    tabindex="0" focusable="true" aria-label="{{overflowTitleText}}"
                    @click="toggleTags($event)" @keydown="toggleTagKeydown($event)">{{overflowLabel}}</span>
            </span>
            <span class="ui-tree-select-value" v-if="!multiple && displayLabel">{{displayLabel}}</span>
            <span class="ui-tree-select-value is-placeholder" v-if="!multiple && !displayLabel">{{placeholder}}</span>
            <span class="ui-tree-select-value is-placeholder" v-if="multiple && !checkedItems.length">{{placeholder}}</span>
            <span class="ui-tree-select-caret" aria-hidden="true">{{openState ? '${UI_GLYPHS.chevronDown}' : '${UI_GLYPHS.chevronRight}'}}</span>
        </span>
        <div class="ui-tree-select-panel" v-if="openState">
            <ui-tree :items="items" :expandedIds="expandedKeys" :selectedId="selectedKey"
                :ariaLabel="ariaLabel" :checkable="checkable" :multiple="multiple" :filter="filter"
                :checkedIds="checkedIds" @checkAction="treeCheckHandler" :cascade="cascade" :loadChildren="loadChildren"
                :selectionFollowsFocus="false" :wrapFocus="true" @selectAction="treeSelectHandler"
                @toggleAction="treeToggleHandler"></ui-tree>
        </div>
    </div>`
})
export class TreeSelectComponent implements OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installTreeSelectStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.releasePanel?.();
        this.releasePanel = undefined;
    }

    @ViewChild(TreeComponent) tree?: TreeComponent;

    @Attribute() items: TreeNode[] = [];
    @Attribute() selectedId = '';
    @Attribute() expandedIds: string[] = [];
    @Attribute() placeholder = 'Select…';
    @Attribute() ariaLabel = 'Tree select';
    @Attribute() policy?: SelectionPanelPolicy;
    @Attribute() className = '';
    @Attribute() changeAction = new EventEmitter<TreeNode>();
    @Attribute() checkAction = new EventEmitter<[string[], TreeNode]>();
    @Attribute() loadChildren?: (node: TreeNode) => TreeNode[] | Promise<TreeNode[]> = undefined;
    @Attribute() checkedIds: Array<string | number> = [];
    @Attribute() cascade: boolean | string = true;
    @Attribute() filter = '';
    @Attribute() removeLabel = 'Remove';
    @Attribute() removeAction = new EventEmitter<[string, TreeNode | undefined]>();
    @Attribute() selectionChangeAction = new EventEmitter<SelectionChange>();
    @Attribute() tagRender?: (chip: SelectionChip) => string;
    @Attribute() maxTagPlaceholder?: (omitted: SelectionChip[]) => string;
    @Attribute() showMoreTitle = 'Show all selected';
    @Attribute() showLessTitle = 'Show fewer';
    @Attribute() showLessLabel = UI_GLYPHS.minus;
    @Attribute() responsiveTagCount = 3;
    tagsExpanded = false;

    private _open = false;
    private _disabled = false;
    private _readonly = false;
    private _invalid = false;
    private _multiple = false;
    private _checkable = false;
    private selected = '';
    private _maxTagCount?: number | 'responsive';
    private selectedLabelCache = new Map<string, string>();
    private releasePanel?: () => void;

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
    get checkable(): boolean { return this._checkable; }
    set checkable(value: boolean | string) { this._checkable = normalizeBoolean(value); }

    @Attribute()
    get maxTagCount(): number | 'responsive' | undefined { return this._maxTagCount; }
    set maxTagCount(value: number | 'responsive' | string | undefined) {
        this._maxTagCount = normalizeMaxTagCount(value);
    }

    get selectedKey(): string {
        return this.selected || String(this.selectedId || '');
    }

    get expandedKeys(): string[] {
        return Array.isArray(this.expandedIds) ? this.expandedIds : [];
    }

    get openState(): boolean {
        return this._open && !this._disabled;
    }

    get selectClass(): string {
        return [
            this.openState ? 'is-open' : '',
            this._disabled ? 'is-disabled' : '',
            this._readonly ? 'is-readonly' : '',
            this._invalid ? 'is-invalid' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    get checkedItems(): SelectionChip[] {
        return resolveSelectedChips((this.checkedIds || []).map(String), this.treeOptions(), this.selectedLabelCache);
    }

    protected treeOptions(): Array<{ value: string; label: string }> {
        const result: Array<{ value: string; label: string }> = [];
        const visit = (nodes: TreeNode[]) => {
            (Array.isArray(nodes) ? nodes : []).forEach(node => {
                if (!node) {
                    return;
                }
                result.push({ value: String(node.id ?? ''), label: String(node.label ?? node.id ?? '') });
                if (node.children?.length) {
                    visit(node.children);
                }
            });
        };
        visit(this.items);
        return result;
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
            this.checkedItems,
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
        if (this.tagsExpanded && this.tagLimit !== undefined && this.checkedItems.length > this.tagLimit) {
            return this.showLessLabel;
        }
        return formatSelectionOverflowLabel(this.chipWindow.omitted, this.maxTagPlaceholder);
    }

    get overflowTitleText(): string {
        return this.tagsExpanded ? this.showLessTitle : this.showMoreTitle;
    }

    get removeGlyph(): string {
        return UI_GLYPHS.close;
    }

    tagLabel(chip: SelectionChip): string {
        const custom = this.tagRender?.(chip);
        return custom === undefined || custom === null || custom === '' ? chip.label : String(custom);
    }

    get displayLabel(): string {
        if (this._multiple) {
            return (this.checkedIds || [])
                .map(key => this.findLabel(this.items, String(key)))
                .filter(Boolean)
                .join(', ');
        }
        return this.findLabel(this.items, this.selectedKey);
    }

    get treeSelectHandler(): (node: TreeNode) => void {
        return node => {
            if (!this._multiple) {
                this.choose(node);
            }
        };
    }

    get treeCheckHandler(): (keys: string[], node: TreeNode) => void {
        return (keys, node) => {
            if (!this.editable) {
                return;
            }
            const previous = new Set(normalizeSelectionValues((this.checkedIds || []).map(String)));
            const next = normalizeSelectionValues(keys);
            const nextSet = new Set(next);
            const action: SelectionChangeAction = nextSet.size > previous.size
                ? 'select'
                : nextSet.size < previous.size ? 'deselect' : 'set';
            this.checkedIds = [...keys];
            this.checkAction.emit([keys, node]);
            this.emitSelectionChange(action, next);
        };
    }

    get treeToggleHandler(): (node: TreeNode, expanded: boolean) => void {
        return (node, expanded) => this.toggleNode(node, expanded);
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
        this._open = true;
        void Promise.resolve().then(() => this.bindPanel());
    }

    /** Close on outside pointer-down/Escape through the shared panel policy. */
    protected bindPanel(): void {
        if (!this._open || this.releasePanel) {
            return;
        }
        const host = this.elementRef?.nativeElement as any;
        const panel = host?.matches?.('.ui-tree-select-panel')
            ? host
            : host?.querySelector?.('.ui-tree-select-panel');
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

    remove(key: string, event?: any): void {
        event?.stopPropagation?.();
        if (!this.editable) {
            return;
        }
        const target = String(key || '');
        if (!target) {
            return;
        }
        const node = this.findNode(this.items, target);
        const keys = normalizeSelectionValues((this.checkedIds || []).map(String)).filter(item => item !== target);
        this.checkedIds = keys;
        this.removeAction.emit([target, node]);
        this.checkAction.emit([keys, node as TreeNode]);
        this.emitSelectionChange('remove', keys);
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

    chipKeydown(value: string, event: any): void {
        if (event?.key === 'Delete' || event?.key === 'Backspace') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.remove(value, event);
        }
    }

    protected emitSelectionChange(action: SelectionChangeAction, values: readonly string[]): void {
        this.selectionChangeAction.emit(createSelectionChange(
            values,
            this.treeOptions(),
            action,
            'pointer'
        ));
    }

    choose(node: TreeNode): void {
        if (!this.editable || !node) {
            return;
        }
        this.selected = String(node.id ?? '');
        this._open = false;
        this.focusTrigger();
        this.changeAction.emit(node);
    }

    onKeydown(event: any): void {
        if (!this.editable) {
            return;
        }
        if (event?.key === 'Escape' && this._open && this.selectionPolicy.escape) {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.close();
            return;
        }
        if (!this._open) {
            if (event?.key === 'Backspace' && this._multiple && this.checkedItems.length) {
                event.preventDefault?.();
                event.stopPropagation?.();
                this.remove(this.checkedItems[this.checkedItems.length - 1].value, event);
                return;
            }
            if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar'
                || event?.key === 'ArrowDown') {
                event.preventDefault?.();
                this.open();
            }
            return;
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End', 'ArrowRight', 'ArrowLeft'].includes(String(event?.key || ''))) {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.tree?.handleKey(String(event.key), event);
        } else if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.tree?.handleKey('Enter', event);
        }
    }

    protected focusTrigger(): void {
        // Closing removes the panel and can replace the trigger node; refocus the
        // current root after the structural update settles.
        void Promise.resolve().then(() => Promise.resolve()).then(() => {
            const host = this.elementRef?.nativeElement as any;
            const root = host?.matches?.('.ui-tree-select') ? host : host?.querySelector?.('.ui-tree-select');
            root?.focus?.();
        });
    }

    protected toggleNode(node: TreeNode, expanded: boolean): void {
        const key = String(node?.id ?? '');
        if (!key) {
            return;
        }
        const keys = new Set(this.expandedKeys.map(String));
        expanded ? keys.add(key) : keys.delete(key);
        this.expandedIds = [...keys];
    }

    protected findNode(nodes: TreeNode[], key: string): TreeNode | undefined {
        for (const node of Array.isArray(nodes) ? nodes : []) {
            if (!node) {
                continue;
            }
            if (String(node.id ?? '') === key) {
                return node;
            }
            const child = this.findNode(node.children || [], key);
            if (child) {
                return child;
            }
        }
        return undefined;
    }

    protected findLabel(nodes: TreeNode[], key: string): string {
        if (!key) {
            return '';
        }
        for (const node of Array.isArray(nodes) ? nodes : []) {
            if (!node) {
                continue;
            }
            if (String(node.id ?? '') === key) {
                return String(node.label ?? '');
            }
            const child = this.findLabel(node.children || [], key);
            if (child) {
                return child;
            }
        }
        return '';
    }
}
