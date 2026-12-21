import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { nextUiId } from '@tsdi/components/ui/common';
import { OverlayManager } from '@tsdi/components/ui/common';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { trapFocusTab } from '@tsdi/components/ui/common';
import { installPlainButtonStyles } from '@tsdi/components/ui/common';
import { lockDocumentScroll } from '@tsdi/components/ui/common';
import { installPopoverStyles } from './popover.styles';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { resolveFlippedPlacement, resolveOverlayShift, resolvePortalStyle, UiPlacement } from '@tsdi/components/ui/common';
import { bindOverlayOutside } from '@tsdi/components/ui/common';
import { OverlayPolicy, resolveOverlayPolicy } from '@tsdi/components/ui/common';
import { IconDirective } from '../../icon';

export type PopoverPlacement = 'top' | 'bottom' | 'left' | 'right';

/**
 * Renderer-neutral popover (Ant Design Popover / MUI Popover).
 *
 * `open` is host-owned: the component provides the panel chrome, placement
 * classes and Escape handling; hosts wire their trigger. Browsers position the
 * panel above the anchor, terminal hosts paint the same title/lines inline.
 */
@Component({
    selector: 'ui-popover',
    imports: [IconDirective],
    template: `
    <span class="ui-popover {{popoverClass}}" @keydown="onKeydown($event)">
        <v-content></v-content>
        <div class="ui-popover-popup is-{{popupPlacement}}" role="dialog" [style]="popupStyle"
            aria-label="{{ariaLabel || title}}" v-if="visibleState">
            <div class="ui-popover-header" v-if="title">
                <span class="ui-popover-title">{{title}}</span>
                <button class="ui-popover-close ui-plain-button" type="button" data-plain="true"
                    v-if="closable" aria-label="{{closeLabelText}}" @click="close" @keydown="closeKeydown($event)"><icon name="close" size="sm" aria-hidden="true"></icon></button>
            </div>
            <div class="ui-popover-line" v-for="line in viewLines">{{line}}</div>
        </div>
    </span>`
})
export class PopoverComponent {
    constructor(@Optional() protected elementRef?: ElementRef, @Optional() @Inject(OverlayManager) private overlays?: OverlayManager | null, @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null) {
        markElementRefRaw(elementRef);
    }

    protected readonly overlayId = nextUiId('ui-popover');
    private _overlayOpen = false;
    private releaseScrollLock?: () => void;

    /** Host dirty-check; return false (or reject) to keep the popover open. */
    @Attribute() beforeCloseAction?: () => boolean | Promise<boolean>;
    /** Selector for the first focused control; defaults to the first focusable child. */
    @Attribute() initialFocus = '';
    /** Restore the previously focused element when this overlay closes. */
    @Attribute() restoreFocus: boolean | string = true;
    /** Keep Tab focus inside the panel while it is the top overlay. */
    @Attribute() trapFocus: boolean | string = true;
    /** Bundle overlay behavior; explicit policy values win over individual defaults. */
    @Attribute() policy?: OverlayPolicy;

    /** Opt-in overlay-stack registration (stacked Escape/focus ordering). */
    @Attribute()
    get overlayOpen(): boolean { return this._overlayOpen; }
    set overlayOpen(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._overlayOpen) {
            return;
        }
        this._overlayOpen = next;
        this.syncScrollLock(next);
        if (next) {
            this.overlays?.register({
                id: this.overlayId,
                kind: 'popover',
                element: this.elementRef?.nativeElement,
                initialFocus: this.initialFocus,
                restoreFocus: this.overlayPolicy.restoreFocus,
                beforeClose: () => this.beforeCloseAction?.() ?? true,
                close: () => { this._overlayOpen = false; this.syncScrollLock(false); this.closeAction.emit(); }
            });
        } else {
            this.overlays?.close(this.overlayId);
        }
    }

    onInit(): void {
        const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
        installPopoverStyles(doc);
        installPlainButtonStyles(doc);
    }

    @Attribute() title = '';
    @Attribute() lines: string[] = [];
    @Attribute() ariaLabel = '';
    @Attribute() closeLabel = 'Close';

    get closeLabelText(): string { return uiText(this.i18n, 'ui.common.close', this.closeLabel); }
    @Attribute() closeAction = new EventEmitter<void>();
    @Attribute() className = '';

    private _visible = false;
    private _closable = true;
    private _flip = true;
    private releaseOutside?: () => void;
    private _closeOnOutside = false;
    private _portal = false;
    private portalStyle: Record<string, string> = {};
    private _placement: PopoverPlacement = 'bottom';
    private resolvedPlacement: PopoverPlacement | '' = '';
    private shiftX = 0;
    private shiftY = 0;

    get overlayPolicy(): Required<OverlayPolicy> {
        return resolveOverlayPolicy(this.policy, {
            portal: this._portal,
            outside: this._closeOnOutside,
            scrollLock: this._scrollLock,
            focusTrap: normalizeBoolean(this.trapFocus as any, true),
            restoreFocus: normalizeBoolean(this.restoreFocus as any, true)
        });
    }

    @Attribute()
    get visible(): boolean { return this._visible; }
    set visible(value: boolean | string) {
        this._visible = normalizeBoolean(value);
        this.resolvedPlacement = '';
        this.syncOutside(this._visible);
        if (this._visible) {
            void Promise.resolve().then(() => Promise.resolve()).then(() => this.resolvePlacement());
        }
    }

    @Attribute()
    get closable(): boolean { return this._closable; }
    set closable(value: boolean | string) { this._closable = normalizeBoolean(value, true); }

    @Attribute()
    get placement(): PopoverPlacement { return this._placement; }
    set placement(value: string) {
        this._placement = value === 'top' || value === 'left' || value === 'right' ? value : 'bottom';
        this.resolvedPlacement = '';
    }

    /** Flip to the opposite side when the panel would overflow the viewport. */
    @Attribute()
    get flip(): boolean { return this._flip; }
    set flip(value: boolean | string) {
        this._flip = normalizeBoolean(value, true);
        if (!this._flip) {
            this.resolvedPlacement = '';
        }
    }

    get popupPlacement(): PopoverPlacement {
        return this.resolvedPlacement || this._placement;
    }

    get popupStyle(): Record<string, string> {
        return {
            '--ui-overlay-shift-x': `${this.shiftX}px`,
            '--ui-overlay-shift-y': `${this.shiftY}px`,
            ...this.portalStyle
        };
    }

    protected resolvePlacement(): void {
        if (!this.visibleState) {
            this.resolvedPlacement = '';
            this.shiftX = 0;
            this.shiftY = 0;
            return;
        }
        const host = this.elementRef?.nativeElement as any;
        const anchor = host?.matches?.('.ui-popover') ? host : host?.querySelector?.('.ui-popover');
        const popup = anchor?.querySelector?.('.ui-popover-popup');
        const next = this._flip
            ? resolveFlippedPlacement(anchor, popup, this._placement as UiPlacement) as PopoverPlacement
            : this._placement;
        this.resolvedPlacement = next === this._placement ? '' : next;
        const shift = resolveOverlayShift(anchor, popup, next as UiPlacement, 6, false);
        this.shiftX = shift.x;
        this.shiftY = shift.y;
        this.portalStyle = this.overlayPolicy.portal
            ? resolvePortalStyle(anchor, popup, next as UiPlacement, this.shiftX, this.shiftY) || {}
            : {};
    }

    get closeGlyph(): string {
        return '✕';
    }

    get viewLines(): string[] {
        return Array.isArray(this.lines) ? this.lines.map(line => String(line ?? '')) : [];
    }

    get visibleState(): boolean {
        return this._visible && (!!this.title || !!this.viewLines.length);
    }

    get popoverClass(): string {
        return [this.className].filter(Boolean).join(' ');
    }

    close(): void {
        this.overlays?.close(this.overlayId);
        this._overlayOpen = false;
        this.syncScrollLock(false);
        this.closeAction.emit();
        this._visible = false;
        this.resolvedPlacement = '';
        this.shiftX = 0;
        this.shiftY = 0;
        this.syncOutside(false);
    }

    protected syncOutside(active: boolean): void {
        if (active && this.overlayPolicy.outside && !this.releaseOutside) {
            const host = this.elementRef?.nativeElement as any;
            this.releaseOutside = bindOverlayOutside(host?.ownerDocument, host, () => this.close());
        } else if (!active && this.releaseOutside) {
            this.releaseOutside();
            this.releaseOutside = undefined;
        }
    }

    closeKeydown(event: any): void {
        if (event?.key === 'Enter' || event?.key === ' ' || event?.key === 'Spacebar') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.close();
        }
    }

    onKeydown(event: any): void {
        if (event?.key === 'Escape' && this.visibleState) {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.close();
            return;
        }
        if (event?.key === 'Tab' && this._overlayOpen && this.overlayPolicy.focusTrap) {
            trapFocusTab(this.panelElement(), event);
        }
    }

    protected panelElement(): any {
        const element = this.elementRef?.nativeElement as any;
        if (!element) {
            return undefined;
        }
        return element.matches?.('.ui-popover') ? element : element.querySelector?.('.ui-popover') || element;
    }

    /** Lock document scrolling while this overlay is registered and open. */
    @Attribute()
    get scrollLock(): boolean { return this._scrollLock; }
    set scrollLock(value: boolean | string) {
        this._scrollLock = normalizeBoolean(value, true);
        if (!this._scrollLock) { this.syncScrollLock(false); }
    }

    private _scrollLock = true;

    protected syncScrollLock(active: boolean): void {
        if (active && this.overlayPolicy.scrollLock && !this.releaseScrollLock) {
            const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
            this.releaseScrollLock = lockDocumentScroll(doc);
        } else if (!active && this.releaseScrollLock) {
            this.releaseScrollLock();
            this.releaseScrollLock = undefined;
        }
    }

    onDestroy(): void {
        this.syncScrollLock(false);
        this.syncOutside(false);
    }
}
