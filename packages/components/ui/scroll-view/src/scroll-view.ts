import { AfterViewInit, Attribute, Component, ElementRef, ViewChild, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installScrollViewStyles } from './scroll-view.styles';

export type ScrollViewOrientation = 'vertical' | 'horizontal' | 'both';

/**
 * Scroll container with shared keyboard and scroll reporting
 * (simplified opencode `scroll-view`).
 *
 * Browser hosts use native overflow; terminal hosts paint the projected content
 * and can still forward `scrollAction`/keyboard intents to their own window
 * model. `scrollTop`/`scrollLeft` are host-readable and write back on mount.
 */
@Component({
    selector: 'ui-scroll-view',
    template: `
    <div #viewport class="ui-scroll-view {{className}}" role="{{viewportRole}}"
        aria-label="{{ariaLabel}}" tabindex="{{keyboard ? 0 : -1}}"
        data-orientation="{{orientation}}" data-fade="{{fade ? 'true' : 'false'}}"
        [style]="viewStyle" @scroll="onScroll($event)" @keydown="onKeydown($event)">
        <div class="ui-scroll-view-body"><v-content></v-content></div>
    </div>`
})
export class ScrollViewComponent implements AfterViewInit {
    @ViewChild('viewport', ElementRef) viewport?: ElementRef;

    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installScrollViewStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onAfterViewInit(): void {
        this.applyScroll();
    }

    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    /** Viewport ARIA role; hosts that render a tree/list use the matching role. */
    @Attribute() viewportRole = 'region';
    @Attribute() maxHeight = 0;
    @Attribute() fade = true;
    @Attribute() scrollAction = new EventEmitter<[number, number]>();

    private _orientation: ScrollViewOrientation = 'vertical';
    private _keyboard = true;
    private _scrollTop = 0;
    private _scrollLeft = 0;

    @Attribute()
    get orientation(): ScrollViewOrientation { return this._orientation; }
    set orientation(value: string) {
        this._orientation = value === 'horizontal' || value === 'both' ? value : 'vertical';
    }

    @Attribute()
    get scrollTop(): number { return this._scrollTop; }
    set scrollTop(value: number | string) {
        this._scrollTop = Math.max(0, Number(value) || 0);
        void Promise.resolve().then(() => this.applyScroll());
    }

    @Attribute()
    get scrollLeft(): number { return this._scrollLeft; }
    set scrollLeft(value: number | string) {
        this._scrollLeft = Math.max(0, Number(value) || 0);
        void Promise.resolve().then(() => this.applyScroll());
    }

    @Attribute()
    get keyboard(): boolean { return this._keyboard; }
    set keyboard(value: boolean | string) { this._keyboard = normalizeBoolean(value, true); }

    get viewStyle(): Record<string, string> {
        const height = Math.max(0, Number(this.maxHeight) || 0);
        return {
            ...(height > 0 ? { 'max-height': `${height}px` } : {}),
            'overflow-x': this._orientation === 'vertical' ? 'hidden' : 'auto',
            'overflow-y': this._orientation === 'horizontal' ? 'hidden' : 'auto'
        };
    }

    protected element(): HTMLElement | undefined {
        return this.viewport?.nativeElement as HTMLElement | undefined;
    }

    protected applyScroll(): void {
        const element = this.element();
        if (!element) {
            return;
        }
        element.scrollTop = this._scrollTop;
        element.scrollLeft = this._scrollLeft;
    }

    onScroll(event: any): void {
        const target = event?.currentTarget as HTMLElement | undefined;
        this._scrollTop = Math.max(0, Number(target?.scrollTop) || 0);
        this._scrollLeft = Math.max(0, Number(target?.scrollLeft) || 0);
        this.scrollAction.emit([this._scrollTop, this._scrollLeft]);
    }

    onKeydown(event: any): void {
        if (!this._keyboard) {
            return;
        }
        const element = this.element();
        if (!element) {
            return;
        }
        const key = String(event?.key || '');
        const page = Math.max(1, Math.floor(Number(element.clientHeight) || 10) - 1);
        const vertical = this._orientation !== 'horizontal';
        const horizontal = this._orientation !== 'vertical';
        let top = element.scrollTop;
        let left = element.scrollLeft;
        if (vertical && (key === 'ArrowDown' || key === 'PageDown' || key === 'Home' || key === 'End')) {
            top = key === 'Home' ? 0
                : key === 'End' ? element.scrollHeight
                    : top + (key === 'PageDown' ? page : 40);
        } else if (horizontal && (key === 'ArrowRight' || key === 'PageDown' || key === 'Home' || key === 'End')) {
            left = key === 'Home' ? 0
                : key === 'End' ? element.scrollWidth
                    : left + (key === 'PageDown' ? page : 40);
        } else if (vertical && (key === 'ArrowUp' || key === 'PageUp')) {
            top = Math.max(0, top - (key === 'PageUp' ? page : 40));
        } else if (horizontal && (key === 'ArrowLeft' || key === 'PageUp')) {
            left = Math.max(0, left - (key === 'PageUp' ? page : 40));
        } else {
            return;
        }
        event.preventDefault?.();
        element.scrollTop = top;
        element.scrollLeft = left;
        this._scrollTop = Math.max(0, Number(element.scrollTop) || 0);
        this._scrollLeft = Math.max(0, Number(element.scrollLeft) || 0);
        this.scrollAction.emit([this._scrollTop, this._scrollLeft]);
    }
}
