import { AfterViewInit, Attribute, Component, ElementRef, OnDestroy, noReact, EventEmitter } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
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
        <textarea class="ui-line-comment-editor-input" [value]="value" [rows]="rows" maxlength="{{limitLength || ''}}"
            [placeholder]="resolvedPlaceholder" [disabled]="disabled || submitting"
            aria-label="{{resolvedLabel}}" @input="onInput($event)" @keydown="onKeydown($event)"
            @keyup="syncMentionFrom($event)" @click="syncMentionFrom($event)" @select="syncMentionFrom($event)"></textarea>
        <div class="ui-line-comment-editor-mentions" role="listbox" aria-label="{{resolvedMentionLabel}}" v-if="mentionOpenState">
            <button class="ui-line-comment-editor-mention {{row.active ? 'is-active' : ''}}" type="button"
                role="option" v-for="row in mentionRows" trackBy="id" aria-selected="{{row.active ? 'true' : 'false'}}"
                @mousedown="insertMentionFrom($event, row.label)" @mousemove="setMentionActive(row.index)">{{row.label}}</button>
        </div>
        <div class="ui-line-comment-editor-actions">
            <span class="ui-line-comment-editor-count" v-if="showCount">{{countText}}</span>
            <button class="ui-line-comment-editor-cancel ui-plain-button" type="button"
                [disabled]="submitting" @click="cancel">{{resolvedCancelLabel}}</button>
            <button class="ui-line-comment-editor-submit ui-plain-button" type="button"
                [disabled]="disabled || submitting" aria-busy="{{submitting ? 'true' : 'false'}}"
                @click="submit">{{submitting ? resolvedSendingLabel : resolvedSubmitLabel}}</button>
        </div>
    </div>`
})
export class LineCommentEditorComponent implements AfterViewInit, OnDestroy {
    constructor(
        @Optional() protected elementRef?: ElementRef,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installLineCommentEditorStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onAfterViewInit(): void {
        this.syncAutoGrow();
    }

    onDestroy(): void {
        this.clearMentionTimer();
        this.mentionAborter?.abort();
        this.mentionAborter = undefined;
    }

    @Attribute() value = '';
    @Attribute() label = '';
    @Attribute() placeholder = '';
    @Attribute() submitLabel = '';
    @Attribute() cancelLabel = '';
    @Attribute() sendingLabel = '';
    @Attribute() className = '';
    @Attribute() rows = 3;
    /** 0 disables the limit; `showCount` renders `used / limit`. */
    @Attribute() maxLength = 0;
    private _showCount = false;
    private _autoGrow = false;

    @Attribute()
    get showCount(): boolean { return this._showCount; }
    set showCount(value: boolean | string) { this._showCount = normalizeBoolean(value); }

    /** Grow the DOM textarea up to `autoGrowMax` pixels while typing. */
    @Attribute()
    get autoGrow(): boolean { return this._autoGrow; }
    set autoGrow(value: boolean | string) { this._autoGrow = normalizeBoolean(value); }
    @Attribute() autoGrowMax = 240;
    @Attribute() disabled = false;
    @Attribute() changeAction = new EventEmitter<string>();
    @Attribute() submitAction = new EventEmitter<string>();
    @Attribute() cancelAction = new EventEmitter<void>();
    /** Optional @mention search; returning names opens an inline suggestion list. */
    @Attribute() mentionSource?: (query: string, signal: AbortSignal) => Promise<string[]>;
    @Attribute() mentionMinChars = 1;
    @Attribute() mentionLimit = 8;
    @Attribute() mentionLabel = '';
    @Attribute() mentionTimeout = 5_000;
    @Attribute() mentionDebounce = 120;

    private _submitting = false;
    private mentionToken?: { start: number; end: number; query: string };
    private mentionItems: string[] = [];
    private mentionActiveIndex = 0;
    private mentionOpenState = false;
    private mentionRequestId = 0;
    private mentionAborter?: AbortController;
    private mentionTimer?: ReturnType<typeof setTimeout>;

    @Attribute()
    get submitting(): boolean { return this._submitting; }
    set submitting(value: boolean | string) { this._submitting = normalizeBoolean(value); }

    get limitLength(): number | null {
        const limit = Math.floor(Number(this.maxLength) || 0);
        return limit > 0 ? limit : null;
    }

    get countText(): string {
        const used = Array.from(String(this.value ?? '')).length;
        const limit = this.limitLength;
        return limit ? `${used} / ${limit}` : String(used);
    }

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

    get mentionRows(): Array<{ id: string; label: string; index: number; active: boolean }> {
        return this.mentionItems.map((label, index) => ({
            id: `${index}:${label}`,
            label,
            index,
            active: index === this.mentionActiveIndex
        }));
    }

    get mentionOpen(): boolean {
        return this.mentionOpenState;
    }

    get resolvedMentionLabel(): string {
        return uiText(this.i18n, 'ui.common.mentions', this.mentionLabel || 'Mentions');
    }

    protected clearMentionTimer(): void {
        if (this.mentionTimer !== undefined) {
            clearTimeout(this.mentionTimer);
            this.mentionTimer = undefined;
        }
    }

    protected closeMentions(): void {
        this.clearMentionTimer();
        this.mentionAborter?.abort();
        this.mentionAborter = undefined;
        this.mentionOpenState = false;
        this.mentionItems = [];
        this.mentionActiveIndex = 0;
        this.mentionToken = undefined;
    }

    protected syncMentionFrom(event: any): void {
        const target = event?.target as HTMLTextAreaElement | undefined;
        if (!target || !this.mentionSource || this.disabled || this._submitting) {
            return;
        }
        const key = String(event?.key || '');
        if (this.mentionOpenState && ['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(key)) {
            return;
        }
        const token = this.resolveMentionToken(target.value, target.selectionStart, target.selectionEnd);
        if (!token) {
            this.closeMentions();
            return;
        }
        if (this.mentionToken && this.mentionToken.start === token.start && this.mentionToken.query === token.query) {
            return;
        }
        this.mentionToken = token;
        this.scheduleMention(token.query);
    }

    protected resolveMentionToken(value: string, start: number | null, end: number | null): { start: number; end: number; query: string } | undefined {
        if (start == null || end == null || start !== end) {
            return undefined;
        }
        const text = String(value ?? '');
        const match = text.slice(0, start).match(/@(\S*)$/);
        if (!match) {
            return undefined;
        }
        const query = match[1];
        if (query.length < Math.max(0, Math.floor(Number(this.mentionMinChars) || 0))) {
            return undefined;
        }
        return { start: start - match[0].length, end: start, query };
    }

    protected scheduleMention(query: string): void {
        this.clearMentionTimer();
        this.mentionAborter?.abort();
        const delay = Math.max(0, Number(this.mentionDebounce) || 0);
        if (!delay) {
            void this.loadMentions(query);
            return;
        }
        this.mentionTimer = setTimeout(() => {
            this.mentionTimer = undefined;
            void this.loadMentions(query);
        }, delay);
    }

    protected async loadMentions(query: string): Promise<void> {
        const source = this.mentionSource;
        if (!source || !this.mentionToken) {
            return;
        }
        const aborter = new AbortController();
        (aborter as any)[noReact] = true;
        (aborter.signal as any)[noReact] = true;
        this.mentionAborter = aborter;
        const request = ++this.mentionRequestId;
        const timeout = Math.max(50, Number(this.mentionTimeout) || 5_000);
        const timeoutTimer = setTimeout(() => aborter.abort(), timeout);
        try {
            const items = await source(query, aborter.signal);
            if (request !== this.mentionRequestId || aborter.signal.aborted) {
                return;
            }
            const limit = Math.max(1, Math.floor(Number(this.mentionLimit) || 8));
            this.mentionItems = Array.from(new Set((Array.isArray(items) ? items : []).map(String).filter(Boolean))).slice(0, limit);
            this.mentionActiveIndex = 0;
            this.mentionOpenState = this.mentionItems.length > 0;
        } catch {
            if (request === this.mentionRequestId) {
                this.mentionOpenState = false;
                this.mentionItems = [];
            }
        } finally {
            clearTimeout(timeoutTimer);
        }
    }

    setMentionActive(index: number): void {
        if (index >= 0 && index < this.mentionItems.length) {
            this.mentionActiveIndex = index;
        }
    }

    moveMention(delta: number): void {
        const count = this.mentionItems.length;
        if (!count) {
            return;
        }
        this.mentionActiveIndex = (this.mentionActiveIndex + delta + count) % count;
    }

    /** Resize the browser textarea to its content, bounded by `autoGrowMax`. */
    syncAutoGrow(): void {
        if (!this.autoGrow) {
            return;
        }
        const textarea = (this.elementRef?.nativeElement as HTMLElement | undefined)?.querySelector?.('textarea') as HTMLTextAreaElement | undefined;
        if (!textarea || typeof textarea.scrollHeight !== 'number' || !textarea.style) {
            return;
        }
        const max = Math.max(0, Number(this.autoGrowMax) || 0);
        textarea.style.height = 'auto';
        const next = max > 0 ? Math.min(max, textarea.scrollHeight) : textarea.scrollHeight;
        textarea.style.height = `${next}px`;
    }

    insertMentionFrom(event: any, label: string): void {
        event?.preventDefault?.();
        this.insertMention(label);
    }

    insertMention(label: string): void {
        const token = this.mentionToken;
        if (!token || !label) {
            return;
        }
        const text = String(this.value ?? '');
        const next = `${text.slice(0, token.start)}@${label} ${text.slice(token.end)}`;
        this.value = next;
        this.changeAction.emit(next);
        this.closeMentions();
    }

    onInput(event: any): void {
        const next = String(event?.target?.value ?? '');
        this.value = next;
        this.changeAction.emit(next);
        this.syncAutoGrow();
        this.syncMentionFrom(event);
    }

    onKeydown(event: any): void {
        const key = String(event?.key || '');
        if (key === 'Enter' && (event?.ctrlKey || event?.metaKey)) {
            event.preventDefault?.();
            this.submit();
            return;
        }
        if (this.mentionOpenState) {
            if (key === 'ArrowDown' || key === 'ArrowUp') {
                event.preventDefault?.();
                this.moveMention(key === 'ArrowDown' ? 1 : -1);
                return;
            }
            if (key === 'Enter' || key === 'Tab') {
                const active = this.mentionItems[this.mentionActiveIndex];
                if (active) {
                    event.preventDefault?.();
                    this.insertMention(active);
                    return;
                }
            }
            if (key === 'Escape') {
                event.preventDefault?.();
                this.closeMentions();
                return;
            }
        }
        if (key === 'Escape') {
            event.preventDefault?.();
            this.cancel();
        }
    }

    submit = (): void => {
        if (this.disabled || this._submitting) {
            return;
        }
        this.submitAction.emit(String(this.value ?? ''));
    };

    cancel = (): void => {
        if (this._submitting) {
            return;
        }
        this.cancelAction.emit();
    };
}
