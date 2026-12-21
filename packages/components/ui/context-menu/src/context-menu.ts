import { Attribute, Component, ElementRef, EventEmitter, OnDestroy, ViewChild } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { bindSelectionPanel } from '@tsdi/components/ui/common';
import { clampUiOverlayPosition } from '@tsdi/components/ui/common';
import { installContextMenuStyles } from './context-menu.styles';

export interface ContextMenuItem {
    id: string;
    label: string;
    disabled?: boolean;
    danger?: boolean;
    /** Optional right-aligned keyboard hint, e.g. `Ctrl+Alt+T`. */
    shortcut?: string;
}

export type ContextMenuCloseReason = 'action' | 'escape' | 'outside' | 'programmatic';

interface ContextMenuRow extends ContextMenuItem {
    active: boolean;
}

/**
 * Pointer-positioned action menu (opencode `context-menu`).
 *
 * The host supplies `open`, viewport `x`/`y` and plain items; the component owns
 * the roving active row, Arrow/Home/End/Enter/Escape keys, outside-pointer
 * dismissal and focus. Terminal hosts paint the same rows without fixed
 * positioning.
 */
@Component({
    selector: 'ui-context-menu',
    template: `
    <div #menu class="ui-context-menu {{className}}" role="menu" tabindex="-1"
        aria-label="{{ariaLabel}}" [style]="menuStyle" v-show="open"
        @keydown="onKeydown($event)">
        <button class="ui-context-menu-item {{item.id === activeId ? 'is-active' : ''}} {{item.danger ? 'is-danger' : ''}}"
            type="button" role="menuitem" v-for="item in items" trackBy="id"
            [disabled]="item.disabled" aria-disabled="{{item.disabled ? 'true' : 'false'}}"
            @click="choose(item)" @mousemove="setActive(item.id)"><span class="ui-context-menu-item-label">{{item.label}}</span><span class="ui-context-menu-item-shortcut" v-if="item.shortcut">{{item.shortcut}}</span></button>
    </div>`
})
export class ContextMenuComponent implements OnDestroy {
    @ViewChild('menu', ElementRef) menu?: ElementRef;
    private releasePanel?: () => void;

    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installContextMenuStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.openGeneration += 1;
        this._open = false;
        this.releasePanel?.();
        this.releasePanel = undefined;
    }

    @Attribute() items: ContextMenuItem[] = [];
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() selectAction = new EventEmitter<ContextMenuItem>();
    @Attribute() closeAction = new EventEmitter<ContextMenuCloseReason>();

    private _open = false;
    private _x = 0;
    private _y = 0;
    private _position?: { x: number; y: number };
    private openGeneration = 0;
    private _activeId = '';

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._open) {
            return;
        }
        this._open = next;
        const generation = ++this.openGeneration;
        if (next) {
            this._position = undefined;
            this._activeId = this.enabledItems[0]?.id || '';
            void Promise.resolve().then(() => {
                if (!this._open || generation !== this.openGeneration) return;
                const menu = this.menu?.nativeElement as HTMLElement | undefined;
                menu?.focus?.({ preventScroll: true });
                this.clampToViewport();
                this.syncPanel();
            });
        } else {
            this.releasePanel?.();
            this.releasePanel = undefined;
        }
    }

    @Attribute()
    get x(): number { return this._x; }
    set x(value: number | string) { this._x = Math.max(0, Number(value) || 0); this.scheduleReposition(); }

    @Attribute()
    get y(): number { return this._y; }
    set y(value: number | string) { this._y = Math.max(0, Number(value) || 0); this.scheduleReposition(); }

    protected scheduleReposition(): void {
        this._position = undefined;
        if (!this._open) return;
        const generation = this.openGeneration;
        void Promise.resolve().then(() => {
            if (this._open && generation === this.openGeneration) this.clampToViewport();
        });
    }

    get enabledItems(): ContextMenuItem[] {
        return (Array.isArray(this.items) ? this.items : []).filter(item => item && !item.disabled);
    }

    get rows(): ContextMenuRow[] {
        const active = this.activeId;
        return (Array.isArray(this.items) ? this.items : []).map(item => ({
            ...item,
            active: item?.id === active
        }));
    }

    get activeId(): string {
        const items = this.enabledItems;
        return items.some(item => item.id === this._activeId) ? this._activeId : (items[0]?.id || '');
    }

    get menuStyle(): Record<string, string> {
        return this._x || this._y || this._position
            ? { position: 'fixed', left: `${this._position?.x ?? this._x}px`, top: `${this._position?.y ?? this._y}px` }
            : {};
    }

    protected syncPanel(): void {
        const menu = this.menu?.nativeElement as HTMLElement | undefined;
        if (!menu || this.releasePanel) {
            return;
        }
        this.releasePanel = bindSelectionPanel(menu.ownerDocument, {
            anchor: menu,
            outside: true,
            escape: true,
            close: reason => this.close(reason || 'outside')
        });
    }

    /** Keep the fixed menu inside the viewport on phones/tablets. */
    protected clampToViewport(): void {
        const menu = this.menu?.nativeElement as HTMLElement | undefined;
        const view = menu?.ownerDocument?.defaultView;
        const rect = menu?.getBoundingClientRect?.();
        if (!menu || !view || !rect || (!rect.width && !rect.height)) {
            return;
        }
        const position = clampUiOverlayPosition({
            x: this._x,
            y: this._y,
            width: rect.width,
            height: rect.height,
            viewportWidth: Number(view.innerWidth) || 0,
            viewportHeight: Number(view.innerHeight) || 0
        });
        this._position = position;
    }

    setActive(id: string): void {
        if (this.enabledItems.some(item => item.id === id)) {
            this._activeId = id;
        }
    }

    move(delta: number): void {
        const items = this.enabledItems;
        if (!items.length) {
            return;
        }
        const current = items.findIndex(item => item.id === this.activeId);
        this._activeId = items[(current + delta + items.length) % items.length].id;
    }

    onKeydown(event: any): void {
        const key = String(event?.key || '');
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            event.preventDefault?.();
            this.move(key === 'ArrowDown' ? 1 : -1);
            return;
        }
        if (key === 'Home' || key === 'End') {
            event.preventDefault?.();
            const items = this.enabledItems;
            if (items.length) {
                this._activeId = (key === 'Home' ? items[0] : items[items.length - 1]).id;
            }
            return;
        }
        if (key === 'Enter' || key === ' ') {
            event.preventDefault?.();
            const item = this.enabledItems.find(entry => entry.id === this.activeId);
            if (item) {
                this.choose(item);
            }
            return;
        }
        if (key === 'Escape') {
            event.preventDefault?.();
            this.close('escape');
        }
    }

    choose(item: ContextMenuItem): void {
        if (!item || item.disabled) {
            return;
        }
        // Run the action while the selected row/context is still alive; a host
        // selector commonly needs the item it was opened for.
        this.selectAction.emit(item);
        this.close('action');
    }

    close(reason: ContextMenuCloseReason = 'programmatic'): void {
        if (!this._open) {
            return;
        }
        this._open = false;
        this.openGeneration += 1;
        this.releasePanel?.();
        this.releasePanel = undefined;
        this.closeAction.emit(reason);
    }
}
