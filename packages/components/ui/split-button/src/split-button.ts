import { Attribute, Component, ElementRef, EventEmitter, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean, normalizeSize, normalizeTone, UiSize, UiTone } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { bindSelectionPanel } from '@tsdi/components/ui/common';
import { IconDirective } from '../../icon';
import { installSplitButtonStyles } from './split-button.styles';

export interface SplitButtonItem {
    id: string;
    label: string;
    icon?: string;
    iconGlyph?: string;
    disabled?: boolean;
}

interface SplitButtonViewItem extends SplitButtonItem {
    active: boolean;
}

/**
 * Primary action with an attached menu trigger (opencode `split-button`).
 *
 * The primary button keeps the host `action`; the trigger owns a small menu
 * with Arrow/Home/End/Enter/Escape keys. The menu closes on outside pointer
 * input through the shared selection-panel helper, and both renderers paint
 * the same rows.
 */
@Component({
    selector: 'ui-split-button',
    imports: [IconDirective],
    template: `
    <div #splitRoot class="ui-split-button {{splitClass}}" role="group" aria-label="{{ariaLabel || label}}"
        data-open="{{open}}">
        <button class="ui-split-button-action {{toneClass}}" type="button" aria-label="{{ariaLabel || label}}"
            [disabled]="disabled" @click="runAction">
            <icon class="ui-split-button-icon" v-if="icon" [name]="icon" [glyph]="iconGlyph || icon" size="sm"></icon>
            <span class="ui-split-button-label" v-if="label">{{label}}</span>
            <v-content></v-content>
        </button>
        <button class="ui-split-button-trigger {{toneClass}}" type="button" aria-haspopup="menu"
            aria-expanded="{{open ? 'true' : 'false'}}" aria-label="{{resolvedMenuLabel}}"
            [disabled]="disabled" @click="toggle" @keydown="onTriggerKeydown($event)">
            <span class="ui-split-button-caret" aria-hidden="true"><icon [name]="open ? 'caret-up' : 'caret-down'" size="xs"></icon></span>
        </button>
        <div class="ui-split-button-menu" role="menu" aria-label="{{resolvedMenuLabel}}" v-if="open">
            <button class="ui-split-button-item {{item.active ? 'is-active' : ''}}" type="button"
                role="menuitem" v-for="item in viewItems" trackBy="id"
                aria-disabled="{{item.disabled ? 'true' : 'false'}}" [disabled]="item.disabled"
                @click="choose(item)" @mousemove="setActive(item.id)">
                <icon class="ui-split-button-item-icon" v-if="item.icon || item.iconGlyph"
                    [name]="item.icon" [glyph]="item.iconGlyph || item.icon" size="sm"></icon>
                <span>{{item.label}}</span>
            </button>
        </div>
    </div>`
})
export class SplitButtonComponent {
    @ViewChild('splitRoot', ElementRef) splitRoot?: ElementRef;
    private releasePanel?: () => void;

    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installSplitButtonStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.releasePanel?.();
        this.releasePanel = undefined;
    }

    @Attribute() label = '';
    @Attribute() ariaLabel = '';
    @Attribute() icon = '';
    @Attribute() iconGlyph = '';
    @Attribute() className = '';
    @Attribute() menuLabel = '';
    @Attribute() items: SplitButtonItem[] = [];
    @Attribute() action = new EventEmitter<void>();
    @Attribute() selectAction = new EventEmitter<SplitButtonItem>();
    @Attribute() openChangeAction = new EventEmitter<boolean>();

    private _tone: UiTone = 'default';
    private _size: UiSize = 'md';
    private _disabled = false;
    private _open = false;
    private _activeId = '';

    @Attribute()
    get tone(): UiTone { return this._tone; }
    set tone(value: string) { this._tone = normalizeTone(value); }

    @Attribute()
    get size(): UiSize { return this._size; }
    set size(value: string) { this._size = normalizeSize(value); }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (!next) {
            this._disabled = next;
            return;
        }
        this._disabled = next;
        this.close();
    }

    get open(): boolean {
        return this._open;
    }

    get resolvedMenuLabel(): string {
        return uiText(this.i18n, 'ui.common.moreActions', this.menuLabel || 'More actions');
    }

    get toneClass(): string {
        return [`is-${this._tone}`, `is-${this._size}`].join(' ');
    }

    get splitClass(): string {
        return [this.className, this._open ? 'is-open' : ''].filter(Boolean).join(' ');
    }

    get menuItems(): SplitButtonItem[] {
        return (Array.isArray(this.items) ? this.items : []).filter(item => item && item.id != null && !item.disabled);
    }

    get viewItems(): SplitButtonViewItem[] {
        const active = this.activeId;
        return (Array.isArray(this.items) ? this.items : []).map(item => ({
            ...item,
            active: item?.id === active
        }));
    }

    get activeId(): string {
        const items = this.menuItems;
        if (items.some(item => item.id === this._activeId)) {
            return this._activeId;
        }
        return items.length ? items[0].id : '';
    }

    toggle(): void {
        if (this._disabled) {
            return;
        }
        this._open ? this.close() : this.openMenu();
    }

    openMenu(): void {
        if (this._disabled || this._open) {
            return;
        }
        this._open = true;
        this._activeId = this.activeId;
        this.openChangeAction.emit(true);
        void Promise.resolve().then(() => this.syncPanel());
    }

    close(): void {
        if (!this._open) {
            return;
        }
        this._open = false;
        this._activeId = '';
        this.releasePanel?.();
        this.releasePanel = undefined;
        this.openChangeAction.emit(false);
    }

    protected syncPanel(): void {
        if (!this._open || this.releasePanel) {
            return;
        }
        const root = this.splitRoot?.nativeElement as HTMLElement | undefined;
        const panel = root?.querySelector?.('.ui-split-button-menu');
        this.releasePanel = bindSelectionPanel(root?.ownerDocument, {
            anchor: root,
            panel,
            outside: true,
            escape: false,
            close: () => this.close()
        });
    }

    setActive(id: string): void {
        const item = this.menuItems.find(entry => entry.id === id);
        if (item) {
            this._activeId = item.id;
        }
    }

    moveActive(delta: number): void {
        const items = this.menuItems;
        if (!items.length) {
            return;
        }
        const current = items.findIndex(item => item.id === this.activeId);
        const next = (current + delta + items.length) % items.length;
        this._activeId = items[next].id;
    }

    onTriggerKeydown(event: any): void {
        const key = String(event?.key || '');
        if (key === 'ArrowDown' || key === 'ArrowUp') {
            event.preventDefault?.();
            if (!this._open) {
                this.openMenu();
            } else {
                this.moveActive(key === 'ArrowDown' ? 1 : -1);
            }
        } else if (key === 'Home' || key === 'End') {
            if (!this._open) {
                return;
            }
            event.preventDefault?.();
            const items = this.menuItems;
            if (items.length) {
                this._activeId = (key === 'Home' ? items[0] : items[items.length - 1]).id;
            }
        } else if (key === 'Enter' || key === ' ') {
            event.preventDefault?.();
            if (!this._open) {
                this.openMenu();
                return;
            }
            const item = this.menuItems.find(entry => entry.id === this.activeId);
            if (item) {
                this.choose(item);
            }
        } else if (key === 'Escape') {
            if (!this._open) {
                return;
            }
            event.preventDefault?.();
            this.close();
        }
    }

    runAction = (): void => {
        if (this._disabled) {
            return;
        }
        this.action.emit();
    };

    choose(item: SplitButtonItem): void {
        if (!item || item.disabled) {
            return;
        }
        this.close();
        this.selectAction.emit(item);
    }
}
