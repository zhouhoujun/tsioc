import { AfterViewInit, Attribute, Component, ElementRef, OnDestroy, ViewChild, noReact, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { SelectionCore } from '@tsdi/components/ui/common';
import { installSearchListStyles } from './search-list.styles';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { bindSelectionPanel, SelectionPanelPolicy, resolveSelectionPanelPolicy } from '@tsdi/components/ui/common';

/** One selectable row in a {@link SearchListComponent}. */
export interface SearchListItem {
    id: string;
    label: string;
    description?: string;
    icon?: string;
    shortcut?: string;
    /** Optional section label; rows keep their group order. */
    group?: string;
    /** Extra searchable text when the label is not enough. */
    keywords?: string;
    disabled?: boolean;
    /** Allow native drag even without a host drag handler. */
    draggable?: boolean;
}

export interface SearchListResult {
    items: SearchListItem[];
    total?: number;
    error?: string;
}

/** Async search source; stale requests are aborted and ignored. */
export type SearchListSource = (query: string, signal: AbortSignal) => Promise<SearchListResult>;

interface SearchListRow {
    kind: 'group' | 'option';
    key: string;
    label: string;
    item?: SearchListItem;
    active: boolean;
    className: string;
}

/**
 * Renderer-neutral searchable list used by command palettes and pickers.
 *
 * The host supplies plain items (or an async `source`); the component owns the
 * query, local filtering, keyboard roving and loading/error/retry states. It
 * paints in DOM and TUI hosts alike, without owning overlay placement.
 */
@Component({
    selector: 'ui-search-list',
    template: `
    <div #searchRoot [class]="listClass" data-popover="{{popoverEnabled}}">
        <input class="ui-search-list-input" type="text" role="combobox" v-if="showInput"
            aria-label="{{ariaText}}" aria-autocomplete="list"
            aria-expanded="{{rows.length ? 'true' : 'false'}}"
            aria-controls="{{listId}}" aria-activedescendant="{{activeDescendant}}"
            [value]="query" [placeholder]="placeholderText" [disabled]="disabled"
            @input="onInput($event)" @keydown="onKeydown($event)" />
        <div class="ui-search-list-status" v-if="loadingState || error">
            <span class="ui-search-list-loading" v-if="loadingState">{{loadingText}}</span>
            <span class="ui-search-list-error" role="alert" v-if="error">{{error}}</span>
            <button class="ui-search-list-retry ui-plain-button" type="button"
                v-if="error && canRetry" @click="retry">{{retryText}}</button>
        </div>
        <div class="ui-search-list-body" role="listbox" id="{{listId}}" aria-label="{{ariaLabel}}" v-if="open"
            [style]="fadeStyle" @scroll="onScroll($event)">
            <div class="ui-search-list-row" v-for="row in rows" trackBy="key">
                <div class="ui-search-list-group-title" role="presentation"
                    v-if="row.kind === 'group'">{{row.label}}</div>
                <div class="ui-search-list-option {{row.className}}" role="option" v-else
                    id="{{listId}}-{{row.item.id}}"
                    data-item-id="{{row.item.id}}"
                    draggable="{{itemDraggable(row.item)}}"
                    aria-selected="{{row.active}}"
                    aria-disabled="{{row.item.disabled ? 'true' : 'false'}}"
                    @click="choose(row.item)"
                    @dragstart="dragStart($event, row.item)"
                    @mousemove="hover(row.item)">
                    <span class="ui-search-list-icon" v-if="row.item.icon">{{row.item.icon}}</span>
                    <span class="ui-search-list-label">{{row.label}}{{row.item.description && rowLayout === 'inline' ? '  ' + row.item.description : ''}}</span>
                    <span class="ui-search-list-description" v-if="row.item.description && rowLayout !== 'inline'">{{row.item.description}}</span>
                    <span class="ui-search-list-shortcut" v-if="row.item.shortcut">{{row.item.shortcut}}</span>
                </div>
            </div>
            <div class="ui-search-list-empty" role="presentation"
                v-if="!loadingState && !error && !optionCount">{{emptyText}}</div>
            <div class="ui-search-list-footer" role="note" v-if="footer">{{footer}}</div>
        </div>
    </div>`
})
export class SearchListComponent implements AfterViewInit, OnDestroy {
    @ViewChild('searchRoot', ElementRef) searchRoot?: ElementRef;
    private releasePanel?: () => void;

    get selectionPolicy() {
        return resolveSelectionPanelPolicy(this.policy, { outside: false, escape: true });
    }

    private _policy?: SelectionPanelPolicy;

    @Attribute()
    get policy(): SelectionPanelPolicy | undefined { return this._policy; }
    set policy(value: SelectionPanelPolicy | undefined) {
        this._policy = value && typeof value === 'object' ? value : undefined;
        if (this._openList) {
            this.releasePanel?.();
            this.releasePanel = undefined;
            void Promise.resolve().then(() => this.syncPanel());
        }
    }

    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
        this.listId = `ui-search-list-${SearchListComponent.sequence++}`;
    }

    private static sequence = 0;

    onInit(): void {
        installSearchListStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        if (this.source && this.minQueryLength === 0) {
            void this.load(this.query);
        }
    }

    @Attribute() items: SearchListItem[] = [];
    @Attribute() source?: SearchListSource;
    /** Milliseconds to wait after typing before calling the async source. */
    @Attribute() debounce = 0;
    /** Abort a source request that stalls; the list becomes retryable. */
    @Attribute() requestTimeout = 15_000;
    @Attribute() query = '';
    @Attribute() placeholder = '';
    @Attribute() emptyLabel = '';
    @Attribute() loadingLabel = '';
    @Attribute() retryLabel = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() minChars = 0;
    @Attribute() maxVisible = 12;
    /** Whether the result body is visible; the field can stay visible while closed. */
    @Attribute()
    get open(): boolean { return this._openList; }
    set open(value: boolean | string) {
        const next = normalizeBoolean(value, true);
        if (next === this._openList) {
            return;
        }
        this._openList = next;
        if (next) {
            void Promise.resolve().then(() => this.syncPanel());
        } else {
            this.releasePanel?.();
            this.releasePanel = undefined;
        }
    }
    /** `inline` keeps label + description on one row (TUI suggestion menus). */
    @Attribute() rowLayout: 'stacked' | 'inline' = 'stacked';
    /** Fade rows under the top/bottom edge while the body scrolls. */
    @Attribute()
    get fade(): boolean { return this._fade; }
    set fade(value: boolean | string) { this._fade = normalizeBoolean(value, true); }
    /** Whether the top edge fades; disable for a popover anchored under a host field. */
    @Attribute()
    get topFade(): boolean { return this._topFade; }
    set topFade(value: boolean | string) { this._topFade = normalizeBoolean(value, true); }
    /** Float the result body beneath the field (host supplies placement). */
    @Attribute() popover = false;
    /** Note rendered after the rows, such as "more results are hidden". */
    @Attribute() footer = '';
    @Attribute() probe = false;
    /** Runs before the built-in keys; return true (or call preventDefault) to claim one. */
    @Attribute() keyDownAction?: (event: any, item: SearchListItem | null) => boolean | void;
    @Attribute()
    get scrollTop(): number { return this._scrollTop; }
    set scrollTop(value: number | string) {
        this._scrollTop = Number(value) || 0;
        void Promise.resolve().then(() => this.applyScroll());
    }
    @Attribute() scrollAction = new EventEmitter<number>();
    /** Controlled mode: hide the input and let the host own the query/focus. */
    @Attribute()
    get showInput(): boolean { return this._showInput; }
    set showInput(value: boolean | string) { this._showInput = normalizeBoolean(value, true); }
    /** Controlled active row; ignored when it no longer exists. */
    @Attribute() selectedId = '';
    @Attribute() recentIds: string[] = [];
    @Attribute() recentLabel = '';
    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() selectAction = new EventEmitter<SearchListItem>();
    @Attribute() activeChangeAction = new EventEmitter<SearchListItem | null>();
    @Attribute() dragStartAction = new EventEmitter<[any, SearchListItem]>();
    @Attribute() closeAction = new EventEmitter<void>();

    readonly listId: string;
    private readonly selection = new SelectionCore();
    private _disabled = false;
    private _showInput = true;
    private _openList = true;
    private _fade = true;
    private _topFade = true;
    private _scrollTop = 0;
    private fadeTop = 1;
    private fadeBottom = 1;
    private _loading = false;
    private _error = '';
    private _asyncItems: SearchListItem[] = [];
    private _activeId = '';
    private requestId = 0;
    private aborter?: AbortController;
    private debounceTimer?: ReturnType<typeof setTimeout>;
    private timeoutTimer?: ReturnType<typeof setTimeout>;
    private cache = new Map<string, SearchListItem[]>();

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    get placeholderText(): string { return uiText(this.i18n, 'ui.common.search', this.placeholder || 'Search…'); }
    get popoverEnabled(): boolean { return normalizeBoolean(this.popover); }

    get listClass(): string {
        return ['ui-search-list', this.className, this.popoverEnabled ? 'is-popover' : ''].filter(Boolean).join(' ');
    }    get emptyText(): string { return uiText(this.i18n, 'ui.common.noMatches', this.emptyLabel || 'No matches'); }
    get loadingText(): string { return uiText(this.i18n, 'ui.common.searching', this.loadingLabel || 'Searching…'); }
    get retryText(): string { return uiText(this.i18n, 'ui.common.retry', this.retryLabel || 'Retry'); }
    get recentText(): string { return uiText(this.i18n, 'ui.common.recent', this.recentLabel || 'Recent'); }
    get ariaText(): string { return uiText(this.i18n, 'ui.common.search', this.ariaLabel || 'Search'); }

    get minQueryLength(): number {
        const value = Math.floor(Number(this.minChars));
        return Number.isFinite(value) && value >= 0 ? value : 0;
    }

    get visibleCount(): number {
        const value = Math.floor(Number(this.maxVisible));
        return Number.isFinite(value) && value > 0 ? value : 12;
    }

    get loadingState(): boolean {
        return this._loading;
    }

    get error(): string {
        return this._error;
    }

    get sourceItems(): SearchListItem[] {
        const items = this.source ? this._asyncItems : this.items;
        return (Array.isArray(items) ? items : []).filter(item => item && item.id != null);
    }

    get filteredItems(): SearchListItem[] {
        const text = String(this.query ?? '').trim().toLowerCase();
        if (!text) {
            return this.sourceItems.slice(0, this.visibleCount);
        }
        return this.sourceItems
            .filter(item => this.matches(item, text))
            .slice(0, this.visibleCount);
    }

    get canRetry(): boolean {
        return !!this.source;
    }

    protected get baseRows(): SearchListRow[] {
        const items = this.filteredItems;
        const rows: SearchListRow[] = [];
        const seenGroups = new Set<string>();
        const recent = new Set((Array.isArray(this.recentIds) ? this.recentIds : []).map(String));
        const showRecent = !String(this.query ?? '').trim() && recent.size > 0;
        const pushGroup = (label: string) => {
            if (!label || seenGroups.has(label)) {
                return;
            }
            seenGroups.add(label);
            rows.push({ kind: 'group', key: `group-${label}`, label, active: false, className: '' });
        };
        const pushOption = (item: SearchListItem) => rows.push({
            kind: 'option',
            key: `option-${item.id}`,
            label: item.label,
            item,
            active: false,
            className: 'ui-search-list-option-row'
        });
        const recentItems = showRecent ? items.filter(item => recent.has(String(item.id))) : [];
        if (recentItems.length) {
            pushGroup(this.recentText);
            recentItems.forEach(pushOption);
        }
        const rest = recentItems.length
            ? items.filter(item => !recent.has(String(item.id)))
            : items;
        rest.forEach(item => {
            pushGroup(item.group ? String(item.group) : '');
            pushOption(item);
        });
        return rows;
    }

    get rows(): SearchListRow[] {
        const active = this.activeId;
        return this.baseRows.map(row => row.kind === 'option'
            ? {
                ...row,
                active: row.item?.id === active,
                className: [
                    'ui-search-list-option-row',
                    row.item?.id === active ? 'is-active' : '',
                    row.item?.disabled ? 'is-disabled' : ''
                ].filter(Boolean).join(' ')
            }
            : row);
    }

    get optionRows(): SearchListItem[] {
        return this.baseRows.filter(row => row.kind === 'option').map(row => row.item as SearchListItem);
    }

    get optionCount(): number {
        return this.optionRows.length;
    }

    get activeId(): string {
        const options = this.optionRows;
        const preferred = String(this.selectedId ?? '') || this._activeId;
        const index = preferred ? options.findIndex(item => String(item.id) === preferred) : -1;
        const resolved = this.selection.resolve(options, index);
        return resolved >= 0 ? String(options[resolved].id) : '';
    }

    get activeItem(): SearchListItem | null {
        return this.optionRows.find(item => item.id === this.activeId) ?? null;
    }

    get activeDescendant(): string {
        return this.activeId ? `${this.listId}-${this.activeId}` : '';
    }

    onInput(event: any): void {
        const value = String(event?.target?.value ?? '');
        this.setQuery(value);
    }

    setQuery(value: string): void {
        const next = String(value ?? '');
        if (next === this.query) {
            this.changeAction.emit(next);
            return;
        }
        this.query = next;
        this._activeId = '';
        this.changeAction.emit(next);
        if (!this.source) {
            return;
        }
        this.clearDebounce();
        if (next.trim().length < this.minQueryLength) {
            this.aborter?.abort();
            this._asyncItems = [];
            this._error = '';
            this._loading = false;
            return;
        }
        const cached = this.cache.get(next);
        if (cached) {
            this._asyncItems = cached;
            this._error = '';
            this._loading = false;
            return;
        }
        const delay = Math.max(0, Number(this.debounce) || 0);
        if (delay > 0) {
            this.debounceTimer = setTimeout(() => {
                this.debounceTimer = undefined;
                void this.load(next);
            }, delay);
            return;
        }
        void this.load(next);
    }

    clearCache(): void {
        this.cache.clear();
    }

    protected clearDebounce(): void {
        if (this.debounceTimer !== undefined) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = undefined;
        }
    }

    onDestroy(): void {
        this.releasePanel?.();
        this.releasePanel = undefined;
        this.clearDebounce();
        if (this.timeoutTimer !== undefined) {
            clearTimeout(this.timeoutTimer);
            this.timeoutTimer = undefined;
        }
        this.aborter?.abort();
        this.aborter = undefined;
    }

    onKeydown(event: any): void {
        const key = String(event?.key || '');
        if (this.keyDownAction?.(event, this.activeItem) === true || event?.defaultPrevented) {
            return;
        }
        if (key === 'ArrowDown') {
            event.preventDefault?.();
            if (event?.ctrlKey || event?.altKey) this.moveSection(1);
            else this.move(1);
        } else if (key === 'ArrowUp') {
            event.preventDefault?.();
            if (event?.ctrlKey || event?.altKey) this.moveSection(-1);
            else this.move(-1);
        } else if (key === 'Home') {
            event.preventDefault?.();
            this.activateAt(this.selection.first(this.optionRows));
        } else if (key === 'End') {
            event.preventDefault?.();
            this.activateAt(this.selection.last(this.optionRows));
        } else if (key === 'Enter') {
            const item = this.activeItem;
            if (item) {
                event.preventDefault?.();
                this.choose(item);
            }
        } else if (key === 'Escape') {
            event.preventDefault?.();
            this.closeAction.emit();
        }
    }

    move(delta: number): void {
        const options = this.optionRows;
        const current = options.findIndex(item => String(item.id) === this.activeId);
        this.activateAt(this.selection.move(options, current, delta));
    }

    moveSection(delta: number): void {
        const options = this.optionRows.filter(item => !item.disabled);
        if (!options.length) {
            return;
        }
        const groups = Array.from(new Set(options.map(item => String(item.group || ''))));
        if (groups.length < 2) {
            this.move(delta);
            return;
        }
        const current = options.find(item => item.id === this.activeId) || options[0];
        const currentGroup = groups.indexOf(String(current.group || ''));
        const nextGroup = Math.max(0, Math.min(groups.length - 1, currentGroup + delta));
        const target = options.find(item => String(item.group || '') === groups[nextGroup]);
        if (target) {
            this.activateAt(this.optionRows.indexOf(target));
        }
    }

    get fadeStyle(): Record<string, string> {
        return this._fade
            ? {
                '--ui-search-list-fade-top': String(this._topFade ? this.fadeTop : 0),
                '--ui-search-list-fade-bottom': String(this.fadeBottom)
            }
            : {};
    }

    onAfterViewInit(): void {
        this.applyScroll();
        if (this._openList) {
            void Promise.resolve().then(() => this.syncPanel());
        }
    }

    protected syncPanel(): void {
        if (!this._openList || this.releasePanel || !this.selectionPolicy.outside) {
            return;
        }
        const root = this.searchRoot?.nativeElement as HTMLElement | undefined;
        const panel = root?.querySelector?.('.ui-search-list-body');
        this.releasePanel = bindSelectionPanel(root?.ownerDocument, {
            anchor: root,
            panel,
            outside: true,
            escape: false,
            close: () => {
                this.open = false;
                this.closeAction.emit();
            }
        });
    }

    onScroll(event: any): void {
        const target = event?.currentTarget;
        this._scrollTop = Number(target?.scrollTop) || 0;
        if (this._fade) {
            const top = Math.min(1, Math.max(0, this._scrollTop / 15));
            const remain = Number(target?.scrollHeight) - Number(target?.clientHeight) - this._scrollTop;
            const bottom = Math.min(1, Math.max(0, remain / 15));
            this.fadeTop = this._topFade ? 1 - top : 0;
            this.fadeBottom = 1 - bottom;
        }
        this.scrollAction.emit(this._scrollTop);
    }

    protected applyScroll(): void {
        const body = (this.elementRef?.nativeElement as any)?.querySelector?.('.ui-search-list-body');
        if (body && Number(this._scrollTop)) {
            body.scrollTop = Number(this._scrollTop);
        }
    }

    activateAt(index: number): void {
        const row = this.optionRows[index];
        if (!row || row.disabled) {
            return;
        }
        this._activeId = row.id;
        this.activeChangeAction.emit(row);
    }

    itemDraggable(item: SearchListItem): string {
        return item?.draggable || this.dragStartAction.observed ? 'true' : 'false';
    }

    dragStart(event: any, item: SearchListItem): void {
        if (!item || item.disabled) {
            return;
        }
        this.dragStartAction.emit([event, item]);
    }

    hover(item: SearchListItem): void {
        if (!item || item.disabled || item.id === this.activeId) {
            return;
        }
        this._activeId = item.id;
        this.activeChangeAction.emit(item);
    }

    choose(item: SearchListItem): void {
        if (!item || item.disabled) {
            return;
        }
        this._activeId = item.id;
        this.selectAction.emit(item);
    }

    retry(): void {
        if (this.source) {
            void this.load(this.query);
        }
    }

    async load(query: string): Promise<void> {
        const source = this.source;
        if (!source) {
            return;
        }
        this.clearDebounce();
        this.aborter?.abort();
        const aborter = new AbortController();
        // AbortController/AbortSignal use private fields; proxying them breaks abort().
        (aborter as any)[noReact] = true;
        (aborter.signal as any)[noReact] = true;
        this.aborter = aborter;
        const request = ++this.requestId;
        this._loading = true;
        this._error = '';
        if (this.timeoutTimer !== undefined) {
            clearTimeout(this.timeoutTimer);
        }
        const timeout = Math.max(1, Number(this.requestTimeout) || 15_000);
        this.timeoutTimer = setTimeout(() => {
            this.timeoutTimer = undefined;
            if (request !== this.requestId) {
                return;
            }
            this.aborter?.abort();
            this._asyncItems = [];
            this._error = 'Request timed out';
            this._loading = false;
        }, timeout);
        try {
            const result = await source(String(query ?? ''), aborter.signal);
            if (request !== this.requestId) {
                return;
            }
            const items = Array.isArray(result?.items) ? result.items : [];
            const error = String(result?.error ?? '');
            this._asyncItems = items;
            this._error = error;
            if (!error) {
                this.cache.set(String(query ?? ''), items);
            }
        } catch (error) {
            if (request !== this.requestId) {
                return;
            }
            this._asyncItems = [];
            this._error = error instanceof Error ? error.message : String(error);
        } finally {
            if (request === this.requestId) {
                this._loading = false;
            }
        }
    }

    protected matches(item: SearchListItem, query: string): boolean {
        const haystack = [
            item.label,
            item.description,
            item.group,
            item.keywords,
            item.id
        ].filter(value => value != null).join(' ').toLowerCase();
        return haystack.includes(query);
    }
}
