import { AfterViewInit, Attribute, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { nextUiId } from '@tsdi/components/ui/common';
import { EventEmitter } from '@tsdi/components';
import { OverlayManager } from '@tsdi/components/ui/common';
import { trapFocusTab } from '@tsdi/components/ui/common';
import { getDisplayWidth } from '@tsdi/components/ui/common';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { installPlainButtonStyles } from '@tsdi/components/ui/common';
import { lockDocumentScroll } from '@tsdi/components/ui/common';
import { attachOverlayBackdrop, attachPassiveBackdrop } from '@tsdi/components/ui/common';
import { OverlayPolicy, resolveOverlayPolicy, runOverlayExit } from '@tsdi/components/ui/common';
import { UI_GLYPHS } from '@tsdi/components/ui/common';
import { IconDirective } from '../../icon';

/**
 * Renderer-neutral dialog shell: title, optional body lines, hint, projected
 * content and a glyph-only close target. Hosts own the overlay placement and
 * the projected body (forms, lists, action rows); html/console renderers own
 * the visual chrome.
 */
@Component({
    selector: 'dialog-panel, ui-dialog-panel',
    imports: [IconDirective],
    template: `
    <div class="console-panel dialog-panel {{widthClass}} {{className}}" data-overlay-open="{{overlayOpen}}" data-overlay-backdrop="{{backdrop}}"
        role="dialog" aria-modal="{{modal}}" aria-label="{{ariaLabel}}"
        aria-labelledby="{{resolvedLabelledby}}" aria-describedby="{{ariaDescribedby}}"
        @keydown="handleKeydown($event)">
        <button class="dialog-close ui-plain-button" type="button" data-plain="true" data-cell-width="2"
            aria-label="{{closeTitleText}}" v-if="closable" @click="close"><icon v-if="closeLabel === '✕' || closeLabel === '×'" name="close" size="sm" aria-hidden="true"></icon><span v-else>{{closeLabel}}</span></button>
        <label class="dialog-title" id="{{titleId}}" v-show="title">{{title}}</label>
        <div class="dialog-body" [style]="scrollStyle">
            <label class="dialog-line" data-cell-width="0" v-for="(line, index) in lines"
                data-option-index="{{lineOptionIndexes && lineOptionIndexes[index] !== undefined ? lineOptionIndexes[index] : ''}}"
                data-hover="{{lineOptionIndexes && lineOptionIndexes[index] !== undefined ? '' : 'none'}}"
                @click="activateLine(index)">{{line}}</label>
        </div>
        <label class="dialog-hint" v-show="hint">{{hint}}</label>
        <v-content></v-content>
    </div>`
})
export class DialogComponent implements AfterViewInit, OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef, @Optional() @Inject(OverlayManager) private overlays?: OverlayManager | null, @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        // Every browser host gets the same bare ✕/action chrome as the terminal
        // surface without having to adopt the full UI skin.
        installPlainButtonStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    protected readonly overlayId = nextUiId('ui-dialog');
    private _overlayOpen = false;
    private releaseScrollLock?: () => void;
    private releaseBackdrop?: () => void;
    private releasePassiveBackdrop?: () => void;
    private _backdrop = true;
    private _closeOnBackdrop = true;
    private _closing = false;

    /** Opt-in: register this dialog in the shared overlay stack for Escape/focus/dirty checks. */
    @Attribute()
    get overlayOpen(): boolean { return this._overlayOpen; }
    set overlayOpen(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._overlayOpen) {
            return;
        }
        this._overlayOpen = next;
        this.syncScrollLock(next);
        this.syncBackdrop(next);
        this.syncWebPlacement(next);
        if (next) {
            this.overlays?.register({
                id: this.overlayId,
                kind: 'dialog',
                element: this.panelElement(),
                initialFocus: this.initialFocus,
                restoreFocus: this.overlayPolicy.restoreFocus,
                beforeClose: () => this.beforeCloseAction?.() ?? true,
                close: () => this.animateClose(() => {
                    this._overlayOpen = false;
                    this.syncScrollLock(false);
                    this.syncBackdrop(false);
                    this.closeAction.emit();
                })
            });
        } else {
            this.overlays?.close(this.overlayId);
        }
    }

    get overlayPolicy() {
        return resolveOverlayPolicy(this.policy, {
            backdrop: this._backdrop,
            scrollLock: this._scrollLock,
            focusTrap: normalizeBoolean(this.trapFocus as any, true),
            restoreFocus: normalizeBoolean(this.restoreFocus as any, true)
        });
    }

    /** Host dirty-check; return false (or reject) to keep the overlay open. */
    @Attribute() beforeCloseAction?: () => boolean | Promise<boolean>;
    /** Space-separated/selector for the initial focus target. */
    @Attribute() initialFocus = '';
    /** Restore the previously focused element when the overlay closes. */
    @Attribute() restoreFocus: boolean | string = true;
    /** Keep Tab focus inside the dialog while it is open. */
    @Attribute() trapFocus: boolean | string = true;
    /** Bundle backdrop/scroll/focus/restore/exit behavior. */
    @Attribute() policy?: OverlayPolicy;
    /** Lock document scrolling while this overlay is registered and open. */
    @Attribute()
    get scrollLock(): boolean { return this._scrollLock; }
    set scrollLock(value: boolean | string) {
        this._scrollLock = normalizeBoolean(value, true);
        if (!this._scrollLock) { this.syncScrollLock(false); }
    }

    /** Browser backdrop (no-op in terminal hosts). */
    @Attribute()
    get backdrop(): boolean { return this._backdrop; }
    set backdrop(value: boolean | string) { this._backdrop = normalizeBoolean(value, true); }

    @Attribute()
    get closeOnBackdrop(): boolean { return this._closeOnBackdrop; }
    set closeOnBackdrop(value: boolean | string) { this._closeOnBackdrop = normalizeBoolean(value, true); }

    @Attribute() title = '';
    @Attribute() lines: string[] = [];
    @Attribute() hint = '';
    @Attribute() ariaLabel = '';
    @Attribute() closeLabel = UI_GLYPHS.close;
    /** Accessible name for the glyph-only close target. */
    @Attribute() closeTitle = 'Close';

    get closeTitleText(): string {
        const fallback = this.closeTitle || (this.closeLabel && this.closeLabel !== UI_GLYPHS.close ? this.closeLabel : 'Close');
        return uiText(this.i18n, 'ui.common.close', fallback);
    }
    /** Upper/lower bounds for content-derived width, in terminal cells. */
    @Attribute() maxWidth = 88;
    @Attribute() minWidth = 24;
    /** Border + horizontal padding assumed around the content. */
    @Attribute() horizontalChrome = 6;
    /** Viewport guard for long modal content; empty disables the scroll box. */
    @Attribute() maxHeight = '60vh';
    /** Extra classes for hosts that keep their own skin/selectors. */
    @Attribute() className = '';
    /** Span the host width instead of fitting the content. */
    @Attribute() fullWidth = false;
    /** Emits `[line, optionIndex]` when an option line is clicked. */
    @Attribute() lineAction = new EventEmitter<[string, number]>();
    /** Optional option index exposed to pointer hit-testing for each line. */
    @Attribute() lineOptionIndexes: Array<number | undefined> = [];
    @Attribute() closeAction = new EventEmitter<void>();
    @Attribute() ariaLabelledby = '';

    get titleId(): string { return `${this.overlayId}-title`; }

    get resolvedLabelledby(): string {
        return this.ariaLabelledby || (!this.ariaLabel && this.title ? this.titleId : '');
    }
    @Attribute() ariaDescribedby = '';

    private _modal = true;
    private _closable = true;
    private _closeOnEscape = true;
    private _scrollLock = true;

    @Attribute()
    get modal(): boolean { return this._modal; }
    set modal(value: boolean | string) { this._modal = normalizeBoolean(value, true); }

    @Attribute()
    get closable(): boolean { return this._closable; }
    set closable(value: boolean | string) { this._closable = normalizeBoolean(value, true); }

    @Attribute()
    get closeOnEscape(): boolean { return this._closeOnEscape; }
    set closeOnEscape(value: boolean | string) { this._closeOnEscape = normalizeBoolean(value, true); }

    get scrollStyle(): Record<string, string> {
        return this.maxHeight
            ? {
                'max-height': String(this.maxHeight),
                'overflow-y': 'auto',
                'overscroll-behavior': 'contain'
            }
            : {};
    }

    get resolvedShellStyle(): string {
        return `max-width: ${this.resolveContentWidth()}ch;`;
    }

    get widthClass(): string {
        return this.fullWidth ? '' : `dialog-w-${this.resolveContentWidth()}`;
    }

    activateLine(index: number): void {
        const optionIndex = this.lineOptionIndexes?.[index];
        if (optionIndex === undefined) {
            return;
        }
        this.lineAction.emit([this.lines?.[index] ?? '', optionIndex]);
    }

    /** Fit the modal to its content so a tall QR panel leaves the transcript visible. */
    protected resolveContentWidth(): number {
        const max = Math.max(8, Number(this.maxWidth) || 88);
        const min = Math.max(8, Math.min(max, Number(this.minWidth) || 24));
        const chrome = Math.max(0, Number(this.horizontalChrome) || 0);
        const longest = Math.max(
            0,
            getDisplayWidth(String(this.title || '')),
            getDisplayWidth(String(this.hint || '')),
            ...(this.lines || []).map(line => getDisplayWidth(String(line || '')))
        );
        return Math.max(min, Math.min(max, longest + chrome));
    }

    handleKeydown(event: any): void {
        if (this._closeOnEscape && (event?.key === 'Escape' || event?.key === 'Esc')) {
            event.preventDefault?.();
            if (this._overlayOpen && this.overlays) {
                void this.overlays.escape();
            } else {
                this.close();
            }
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
        return element.matches?.('.dialog-panel') ? element : element.querySelector?.('.dialog-panel') || element;
    }


    close(): void {
        this.animateClose(() => {
            if (this._overlayOpen) {
                // Manager.close() removes the entry without invoking entry.close,
                // so the host callback must still run for programmatic closes.
                this.overlays?.close(this.overlayId);
                this._overlayOpen = false;
                this.syncScrollLock(false);
                this.syncBackdrop(false);
                this.closeAction.emit();
                return;
            }
            this.closeAction.emit();
        });
    }

    protected animateClose(run: () => void): void {
        if (this._closing) {
            return;
        }
        if (!this.overlayPolicy.exitMotion) {
            run();
            return;
        }
        this._closing = true;
        runOverlayExit(this.panelElement(), () => {
            this._closing = false;
            run();
        });
    }

    protected ownerDocument(): Document | undefined {
        return (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
    }

    protected syncScrollLock(active: boolean): void {
        if (active && this.overlayPolicy.scrollLock && !this.releaseScrollLock) {
            this.releaseScrollLock = lockDocumentScroll(this.ownerDocument());
        } else if (!active && this.releaseScrollLock) {
            this.releaseScrollLock();
            this.releaseScrollLock = undefined;
        }
    }

    protected syncBackdrop(active: boolean): void {
        const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
        if (active && this.overlayPolicy.backdrop && !this.releaseBackdrop) {
            this.releaseBackdrop = attachOverlayBackdrop(doc, this.panelElement(), () => this.backdropClick());
        } else if (!active && this.releaseBackdrop) {
            this.releaseBackdrop();
            this.releaseBackdrop = undefined;
        }
        if (active && !this.overlayPolicy.backdrop && !this.releasePassiveBackdrop) {
            this.releasePassiveBackdrop = attachPassiveBackdrop(doc);
        } else if ((!active || this.overlayPolicy.backdrop) && this.releasePassiveBackdrop) {
            this.releasePassiveBackdrop();
            this.releasePassiveBackdrop = undefined;
        }
    }

    protected backdropClick(): void {
        if (!this._closeOnBackdrop) {
            return;
        }
        if (this._overlayOpen && this.overlays) {
            void this.overlays.outside();
            return;
        }
        this.close();
    }

    private webPlacement?: { position: string; top: string; left: string; transform: string; maxHeight: string; overflow: string; zIndex: string };

    /** Browser hosts have no dialog region: center the shared panel as a modal. */
    private syncWebPlacement(open: boolean): void {
        const doc = (this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument;
        if (!doc?.defaultView) return;
        const panel = this.panelElement() as HTMLElement | undefined;
        if (!panel?.style) return;
        if (open) {
            if (!this.webPlacement) {
                this.webPlacement = {
                    position: panel.style.position,
                    top: panel.style.top,
                    left: panel.style.left,
                    transform: panel.style.transform,
                    maxHeight: panel.style.maxHeight,
                    overflow: panel.style.overflow,
                    zIndex: panel.style.zIndex
                };
            }
            panel.style.position = 'fixed';
            panel.style.top = '50%';
            panel.style.left = '50%';
            panel.style.transform = 'translate(-50%, -50%)';
            panel.style.maxHeight = 'calc(100vh - 48px)';
            panel.style.overflow = 'auto';
            panel.style.zIndex = '100';
            return;
        }
        const previous = this.webPlacement;
        if (!previous) return;
        panel.style.position = previous.position;
        panel.style.top = previous.top;
        panel.style.left = previous.left;
        panel.style.transform = previous.transform;
        panel.style.maxHeight = previous.maxHeight;
        panel.style.overflow = previous.overflow;
        panel.style.zIndex = previous.zIndex;
        this.webPlacement = undefined;
    }

    onAfterViewInit(): void {
        if (this._overlayOpen) {
            // Re-attach the backdrop now that the panel is mounted so it lands
            // in the panel's stacking context, and re-apply modal placement.
            this.syncBackdrop(false);
            this.syncBackdrop(true);
            this.syncWebPlacement(true);
        }
    }

    onDestroy(): void {
        if (this._overlayOpen) {
            this.overlays?.close(this.overlayId);
            this._overlayOpen = false;
        }
        this.syncScrollLock(false);
        this.syncBackdrop(false);
    }
}
