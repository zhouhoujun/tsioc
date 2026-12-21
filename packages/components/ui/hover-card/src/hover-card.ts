import { Attribute, Component, ElementRef, OnDestroy, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { nextUiId, normalizeBoolean } from '@tsdi/components/ui/common';
import { installHoverCardStyles } from './hover-card.styles';

export type HoverCardPlacement = 'top' | 'bottom' | 'left' | 'right';

/**
 * Rich hover/focus preview (opencode `hover-card`).
 *
 * The trigger and `slot="content"` projection stay host-owned; this component
 * manages intent delays, focus/Escape behaviour and placement classes. Terminal
 * hosts cannot hover, so focus opens the same projected content inline.
 */
@Component({
    selector: 'ui-hover-card',
    template: `
    <span class="ui-hover-card {{className}}" tabindex="{{focusable && !disabled ? 0 : -1}}"
        focusable="{{focusable && !disabled}}" aria-describedby="{{open ? cardId : ''}}"
        @mouseenter="show()" @mouseleave="hide()" @focus="show()" @blur="hide()"
        @keydown="onKeydown($event)">
        <v-content></v-content>
        <span class="ui-hover-card-content is-{{placement}}" id="{{cardId}}" role="dialog"
            aria-label="{{ariaLabel}}" v-show="open">
            <v-content slot="content"></v-content>
        </span>
    </span>`
})
export class HoverCardComponent implements OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installHoverCardStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.cancelTimers();
    }

    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() openDelay: number | string = 120;
    @Attribute() closeDelay: number | string = 80;
    @Attribute() openChangeAction = new EventEmitter<boolean>();

    protected readonly cardId = nextUiId('ui-hover-card');
    private _open = false;
    private _placement: HoverCardPlacement = 'top';
    private _disabled = false;
    private _focusable = true;
    private openTimer?: ReturnType<typeof setTimeout>;
    private closeTimer?: ReturnType<typeof setTimeout>;

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._open) {
            return;
        }
        this._open = next;
        this.openChangeAction.emit(next);
    }

    @Attribute()
    get placement(): HoverCardPlacement { return this._placement; }
    set placement(value: string) {
        this._placement = value === 'bottom' || value === 'left' || value === 'right' ? value : 'top';
    }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) {
        this._disabled = normalizeBoolean(value);
        if (this._disabled) {
            this.cancelTimers();
            this.open = false;
        }
    }

    @Attribute()
    get focusable(): boolean { return this._focusable; }
    set focusable(value: boolean | string) { this._focusable = normalizeBoolean(value, true); }

    protected delay(value: number | string): number {
        const ms = Number(value);
        return Number.isFinite(ms) && ms > 0 ? ms : 0;
    }

    protected cancelTimers(): void {
        if (this.openTimer !== undefined) {
            clearTimeout(this.openTimer);
            this.openTimer = undefined;
        }
        if (this.closeTimer !== undefined) {
            clearTimeout(this.closeTimer);
            this.closeTimer = undefined;
        }
    }

    show(): void {
        if (this._disabled) {
            return;
        }
        this.cancelTimers();
        const delay = this.delay(this.openDelay);
        if (!delay) {
            this.open = true;
            return;
        }
        this.openTimer = setTimeout(() => {
            this.openTimer = undefined;
            this.open = true;
        }, delay);
    }

    hide(): void {
        this.cancelTimers();
        const delay = this.delay(this.closeDelay);
        if (!delay) {
            this.open = false;
            return;
        }
        this.closeTimer = setTimeout(() => {
            this.closeTimer = undefined;
            this.open = false;
        }, delay);
    }

    onKeydown(event: any): void {
        if (String(event?.key || '') !== 'Escape' || !this._open) {
            return;
        }
        event.preventDefault?.();
        this.cancelTimers();
        this.open = false;
    }
}
