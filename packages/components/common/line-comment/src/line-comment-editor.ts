import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '../../src/raw-element';
import { normalizeBoolean } from '../../src/ui';
import { UI_I18N, UiI18n, uiText } from '../../src/ui-i18n';
import { installLineCommentEditorStyles } from './line-comment-editor.styles';

/**
 * Inline line-comment editor (opencode `line-comment` editor, simplified).
 *
 * The host owns the draft and submission; the component provides the shared
 * textarea/actions shell and the editor key contract: Ctrl/Cmd+Enter submits,
 * Escape cancels, Enter keeps a newline. `submitting` locks the draft while the
 * host persists it.
 */
@Component({
    selector: 'ui-line-comment-editor',
    template: `
    <div class="ui-line-comment-editor {{editorClass}}" role="group" aria-label="{{resolvedLabel}}">
        <textarea class="ui-line-comment-editor-input" [value]="value" [rows]="rows"
            [placeholder]="resolvedPlaceholder" [disabled]="disabled || submitting"
            aria-label="{{resolvedLabel}}" @input="onInput($event)" @keydown="onKeydown($event)"></textarea>
        <div class="ui-line-comment-editor-actions">
            <button class="ui-line-comment-editor-cancel ui-plain-button" type="button"
                [disabled]="submitting" @click="cancel">{{resolvedCancelLabel}}</button>
            <button class="ui-line-comment-editor-submit ui-plain-button" type="button"
                [disabled]="disabled || submitting" aria-busy="{{submitting ? 'true' : 'false'}}"
                @click="submit">{{submitting ? resolvedSendingLabel : resolvedSubmitLabel}}</button>
        </div>
    </div>`
})
export class LineCommentEditorComponent {
    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installLineCommentEditorStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() value = '';
    @Attribute() label = '';
    @Attribute() placeholder = '';
    @Attribute() submitLabel = '';
    @Attribute() cancelLabel = '';
    @Attribute() sendingLabel = '';
    @Attribute() className = '';
    @Attribute() rows = 3;
    @Attribute() disabled = false;
    @Attribute() changeAction?: (value: string) => void;
    @Attribute() submitAction?: (value: string) => void;
    @Attribute() cancelAction?: () => void;

    private _submitting = false;

    @Attribute()
    get submitting(): boolean { return this._submitting; }
    set submitting(value: boolean | string) { this._submitting = normalizeBoolean(value); }

    get resolvedLabel(): string {
        return uiText(this.i18n, 'ui.common.comment', this.label || 'Comment');
    }

    get resolvedPlaceholder(): string {
        return uiText(this.i18n, 'ui.common.commentPlaceholder', this.placeholder || 'Write a comment…');
    }

    get resolvedSubmitLabel(): string {
        return uiText(this.i18n, 'ui.common.commentSubmit', this.submitLabel || 'Comment');
    }

    get resolvedCancelLabel(): string {
        return uiText(this.i18n, 'ui.common.cancel', this.cancelLabel || 'Cancel');
    }

    get resolvedSendingLabel(): string {
        return uiText(this.i18n, 'ui.common.sending', this.sendingLabel || 'Sending…');
    }

    get editorClass(): string {
        return this.className;
    }

    onInput(event: any): void {
        const next = String(event?.target?.value ?? '');
        this.value = next;
        this.changeAction?.(next);
    }

    onKeydown(event: any): void {
        const key = String(event?.key || '');
        if (key === 'Escape') {
            event.preventDefault?.();
            this.cancel();
            return;
        }
        if (key === 'Enter' && (event?.ctrlKey || event?.metaKey)) {
            event.preventDefault?.();
            this.submit();
        }
    }

    submit = (): void => {
        if (this.disabled || this._submitting) {
            return;
        }
        this.submitAction?.(String(this.value ?? ''));
    };

    cancel = (): void => {
        if (this._submitting) {
            return;
        }
        this.cancelAction?.();
    };
}
