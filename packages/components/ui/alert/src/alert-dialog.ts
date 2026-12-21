import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { nextUiId } from '@tsdi/components/ui/common';
import { Inject, Optional } from '@tsdi/ioc';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { getDisplayWidth } from '@tsdi/components/ui/common';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installPlainButtonStyles } from '@tsdi/components/ui/common';
import { IconDirective } from '../../icon';

/**
 * Renderer-neutral alert dialog. Uses the shared dialog chrome classes but
 * carries a semantic tone and a primary acknowledgement action, so hosts do
 * not have to clone modal markup for notices and confirmations.
 */
@Component({
    selector: 'alert-dialog, ui-alert-dialog',
    imports: [IconDirective],
    template: `
    <div class="console-panel dialog-panel alert-dialog {{widthClass}}"
        role="alertdialog" aria-modal="{{modal}}" data-tone="{{tone}}" aria-label="{{ariaLabel}}"
        aria-labelledby="{{resolvedLabelledby}}" aria-describedby="{{ariaDescribedby}}"
        @keydown="handleKeydown($event)">
        <button class="dialog-close ui-plain-button" type="button" data-plain="true" data-cell-width="2"
            aria-label="{{closeTitleText}}" v-if="closable" @click="close"><icon v-if="closeLabel === '✕' || closeLabel === '×'" name="close" size="sm" aria-hidden="true"></icon><span v-else>{{closeLabel}}</span></button>
        <label class="dialog-title" id="{{titleId}}" v-if="title">{{title}}</label>
        <div class="dialog-body" [style]="scrollStyle">
            <label class="dialog-line" v-for="line in lines">{{line}}</label>
        </div>
        <label class="dialog-hint" v-if="hint">{{hint}}</label>
        <button class="alert-action ui-plain-button" type="button" data-plain="true" data-cell-width="2"
            aria-label="{{actionLabel}}" @click="accept">{{actionLabel}}</button>
    </div>`
})
export class AlertDialogComponent {
    constructor(@Optional() protected elementRef?: ElementRef, @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installPlainButtonStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() title = '';
    @Attribute() lines: string[] = [];
    @Attribute() hint = '';
    @Attribute() tone: 'info' | 'success' | 'warning' | 'error' = 'info';
    @Attribute() ariaLabel = '';
    @Attribute() closeLabel = '✕';
    /** Accessible name for the glyph-only close target. */
    @Attribute() closeTitle = 'Close';

    get closeTitleText(): string {
        const fallback = this.closeTitle || (this.closeLabel && this.closeLabel !== '✕' ? this.closeLabel : 'Close');
        return uiText(this.i18n, 'ui.common.close', fallback);
    }
    @Attribute() actionLabel = 'OK';
    @Attribute() maxWidth = 88;
    @Attribute() minWidth = 24;
    @Attribute() horizontalChrome = 6;
    /** Viewport guard for long alert content; empty disables the scroll box. */
    @Attribute() maxHeight = '60vh';
    @Attribute() closeAction = new EventEmitter<void>();
    @Attribute() acceptAction = new EventEmitter<void>();
    @Attribute() ariaLabelledby = '';

    readonly uid = nextUiId('ui-alert-dialog');

    get titleId(): string { return `${this.uid}-title`; }

    get resolvedLabelledby(): string {
        return this.ariaLabelledby || (!this.ariaLabel && this.title ? this.titleId : '');
    }
    @Attribute() ariaDescribedby = '';

    private _modal = true;
    private _closable = true;
    private _closeOnEscape = true;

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

    get widthClass(): string {
        return `dialog-w-${this.resolveContentWidth()}`;
    }

    handleKeydown(event: any): void {
        if (this._closeOnEscape && (event?.key === 'Escape' || event?.key === 'Esc')) {
            event.preventDefault?.();
            this.close();
        }
    }

    close(): void {
        this.closeAction.emit();
    }

    accept(): void {
        this.acceptAction.emit();
    }

    protected resolveContentWidth(): number {
        const max = Math.max(8, Number(this.maxWidth) || 88);
        const min = Math.max(8, Math.min(max, Number(this.minWidth) || 24));
        const chrome = Math.max(0, Number(this.horizontalChrome) || 0);
        const longest = Math.max(
            0,
            getDisplayWidth(String(this.title || '')),
            getDisplayWidth(String(this.hint || '')),
            getDisplayWidth(String(this.actionLabel || '')),
            ...(this.lines || []).map(line => getDisplayWidth(String(line || '')))
        );
        return Math.max(min, Math.min(max, longest + chrome));
    }
}
