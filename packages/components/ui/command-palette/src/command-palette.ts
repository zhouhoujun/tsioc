import { Attribute, Component, ElementRef, EventEmitter, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean, nextUiId } from '@tsdi/components/ui/common';
import { OverlayManager } from '@tsdi/components/ui/common';
import { lockDocumentScroll } from '@tsdi/components/ui/common';
import {
    SearchListComponent,
    SearchListItem,
    SearchListSource
} from '../../search-list/src/search-list';
import { installCommandPaletteStyles } from './command-palette.styles';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { IconDirective } from '../../icon';

/**
 * Command palette overlay composed from `ui-search-list` + `OverlayManager`.
 *
 * Hosts own the command catalog and recent ids; the palette owns the overlay,
 * close affordances and the search list contract (local filtering or an async
 * source, keyboard roving, loading/error/retry).
 */
@Component({
    selector: 'ui-command-palette',
    imports: [SearchListComponent, IconDirective],
    template: `
    <div class="ui-command-palette {{className}}" v-show="openState">
        <div class="ui-command-palette-backdrop" @click="backdropClose"></div>
        <div class="ui-command-palette-panel" v-if="openState" role="dialog" aria-modal="true"
            aria-label="{{ariaText}}" @keydown="onKeydown($event)">
            <div class="ui-command-palette-header" v-if="title || closable">
                <span class="ui-command-palette-title" v-if="title">{{title}}</span>
                <button class="ui-command-palette-close ui-plain-button" type="button"
                    v-if="closable" aria-label="{{closeTitle || closeLabel}}" @click="close"><icon v-if="closeLabel === '✕' || closeLabel === '×'" name="close" size="sm" aria-hidden="true"></icon><span v-else>{{closeLabel}}</span></button>
            </div>
            <ui-search-list :items="items" :source="source" :recentIds="recentIds"
                :placeholder="placeholderText" :emptyLabel="emptyText" :loadingLabel="loadingText"
                :retryLabel="retryText" :ariaLabel="ariaText" :minChars="minChars"
                :maxVisible="maxVisible" :recentLabel="recentLabel"></ui-search-list>
            <div class="ui-command-palette-hint" v-if="hint">{{hint}}</div>
        </div>
    </div>`
})
export class CommandPaletteComponent {
    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(OverlayManager) private overlays?: OverlayManager | null,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installCommandPaletteStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        if (this._open) {
            this.syncOverlay();
        }
    }

    onDestroy(): void {
        if (this.overlayRegistered) {
            this.overlayRegistered = false;
            this.overlays?.close(this.overlayId);
        }
        this.syncScrollLock(false);
    }

    @ViewChild(SearchListComponent) searchList?: SearchListComponent;

    protected readonly overlayId = nextUiId('ui-command-palette');
    private overlayRegistered = false;
    private releaseScrollLock?: () => void;

    @Attribute() title = '';
    @Attribute() hint = '';
    @Attribute() ariaLabel = 'Command palette';
    @Attribute() closeLabel = '✕';
    /** Accessible name for the glyph-only close target. */
    @Attribute() closeTitle = 'Close';
    @Attribute() className = '';
    @Attribute() placeholder = 'Type a command…';
    @Attribute() emptyLabel = 'No matching commands';
    @Attribute() loadingLabel = 'Searching…';
    @Attribute() retryLabel = 'Retry';
    @Attribute() minChars = 0;
    @Attribute() maxVisible = 12;
    @Attribute() items: SearchListItem[] = [];
    @Attribute() recentIds: string[] = [];
    @Attribute() recentLabel = 'Recent';
    @Attribute() source: SearchListSource | undefined = undefined;
    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() selectAction = new EventEmitter<SearchListItem>();
    @Attribute() closeAction = new EventEmitter<void>();
    @Attribute() beforeCloseAction: (() => boolean | Promise<boolean>) | undefined = undefined;
    @Attribute() openChange = new EventEmitter<boolean>();

    private _open = false;
    private _closable = true;
    private _closeOnSelect = true;
    private _overlayEnabled = true;

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._open) {
            return;
        }
        this._open = next;
        this.syncOverlay();
        if (next) {
            void Promise.resolve().then(() => this.wireList());
        }
        this.openChange.emit(next);
    }

    get ariaText(): string { return uiText(this.i18n, 'ui.common.palette', this.ariaLabel || 'Command palette'); }
    get placeholderText(): string { return uiText(this.i18n, 'ui.common.typeCommand', this.placeholder || 'Type a command…'); }
    get emptyText(): string { return uiText(this.i18n, 'ui.common.noCommands', this.emptyLabel || 'No matching commands'); }
    get loadingText(): string { return uiText(this.i18n, 'ui.common.searching', this.loadingLabel || 'Searching…'); }
    get retryText(): string { return uiText(this.i18n, 'ui.common.retry', this.retryLabel || 'Retry'); }

    get openState(): boolean {
        return this._open;
    }

    @Attribute()
    get closable(): boolean { return this._closable; }
    set closable(value: boolean | string) { this._closable = normalizeBoolean(value, true); }

    /** Close the palette after a row is selected (standard palette behavior). */
    @Attribute()
    get closeOnSelect(): boolean { return this._closeOnSelect; }
    set closeOnSelect(value: boolean | string) { this._closeOnSelect = normalizeBoolean(value, true); }

    /** Default on: a palette is an overlay; registration is a no-op without a manager. */
    @Attribute()
    get overlayEnabled(): boolean { return this._overlayEnabled; }
    set overlayEnabled(value: boolean | string) {
        const next = normalizeBoolean(value, true);
        if (next === this._overlayEnabled) {
            return;
        }
        this._overlayEnabled = next;
        this.syncOverlay();
    }

    protected syncOverlay(): void {
        if (this._open && this._overlayEnabled) {
            if (!this.overlayRegistered) {
                this.overlayRegistered = this.overlays?.register({
                    id: this.overlayId,
                    kind: 'palette',
                    beforeClose: () => this.beforeCloseAction?.() ?? true,
                    close: () => this.closeFromOverlay()
                }) ?? false;
            }
            this.syncScrollLock(this.overlayRegistered);
            return;
        }
        if (this.overlayRegistered) {
            this.overlayRegistered = false;
            this.overlays?.close(this.overlayId);
        }
        this.syncScrollLock(false);
    }

    protected closeFromOverlay(): void {
        this.overlayRegistered = false;
        this.syncScrollLock(false);
        this._open = false;
        this.openChange.emit(false);
        this.closeAction.emit();
    }

    openPalette(): void {
        this.open = true;
    }

    close(): void {
        if (!this._open) {
            return;
        }
        if (this.overlayRegistered) {
            this.overlayRegistered = false;
            this.overlays?.close(this.overlayId);
        }
        this.syncScrollLock(false);
        this._open = false;
        this.openChange.emit(false);
        this.closeAction.emit();
    }

    toggle(): void {
        if (this._open) {
            this.close();
        } else {
            this.openPalette();
        }
    }

    backdropClose(): void {
        if (this.closable) {
            this.close();
        }
    }

    onKeydown(event: any): void {
        if (String(event?.key || '') === 'Escape' && this.closable) {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.close();
        }
    }

    /**
     * Child callback attributes are wired in code: a template binding whose
     * name matches a parent attribute (`selectAction`/`closeAction`) would also
     * write the expression onto the parent and recurse.
     */
    protected wireList(): void {
        const list = this.searchList;
        if (!list) {
            return;
        }
        list.selectAction.subscribe(item => {
            this.selectAction.emit(item);
            if (this._closeOnSelect) {
                this.close();
            }
        });
        list.closeAction.subscribe(() => this.close());
        list.changeAction.subscribe(query => this.changeAction.emit(query));
    }

    /** Lock document scrolling while this palette is registered and open. */
    @Attribute()
    get scrollLock(): boolean { return this._scrollLock; }
    set scrollLock(value: boolean | string) {
        this._scrollLock = normalizeBoolean(value, true);
        if (!this._scrollLock) { this.syncScrollLock(false); }
    }

    private _scrollLock = true;

    protected syncScrollLock(active: boolean): void {
        if (active && this._scrollLock && !this.releaseScrollLock) {
            const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
            this.releaseScrollLock = lockDocumentScroll(doc);
        } else if (!active && this.releaseScrollLock) {
            this.releaseScrollLock();
            this.releaseScrollLock = undefined;
        }
    }
}
