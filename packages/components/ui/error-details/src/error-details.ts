import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { CollapsibleComponent } from '../../collapsible/src/collapsible';
import { installErrorDetailsStyles } from './error-details.styles';

/**
 * Collapsible error report (opencode `error-details`).
 *
 * Shows a short message and an optional stack/details block inside the shared
 * collapsible shell. Copying stays host-owned: `copyAction` receives the exact
 * text so the host can use its clipboard adapter.
 */
@Component({
    selector: 'ui-error-details',
    imports: [CollapsibleComponent],
    template: `
    <ui-collapsible className="ui-error-details" :title="resolvedTitle" :open="open">
        <div class="ui-error-details-body">
            <p class="ui-error-details-message" v-if="message">{{message}}</p>
            <pre class="ui-error-details-stack" v-if="detailsText">{{detailsText}}</pre>
            <button class="ui-error-details-copy ui-plain-button" type="button" v-if="hasCopyAction"
                @click="copy">{{resolvedCopyLabel}}</button>
        </div>
    </ui-collapsible>`
})
export class ErrorDetailsComponent {
    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installErrorDetailsStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() title = '';
    @Attribute() message = '';
    @Attribute() details: string[] = [];
    @Attribute() copyLabel = '';
    @Attribute() copyAction = new EventEmitter<string>();

    private _open = true;

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) { this._open = normalizeBoolean(value, true); }

    get resolvedTitle(): string {
        return uiText(this.i18n, 'ui.common.error', this.title || 'Error');
    }

    get hasCopyAction(): boolean {
        return this.copyAction.observed;
    }

    get resolvedCopyLabel(): string {
        return uiText(this.i18n, 'ui.common.copyDetails', this.copyLabel || 'Copy details');
    }

    get detailsText(): string {
        return (Array.isArray(this.details) ? this.details : [this.details as any])
            .map(line => String(line ?? ''))
            .filter(Boolean)
            .join('\n');
    }

    copy = (): void => {
        this.copyAction.emit(this.detailsText || String(this.message ?? ''));
    };
}
