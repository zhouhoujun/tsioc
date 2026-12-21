import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { getDisplayWidth, sliceByDisplayWidth } from '@tsdi/components/ui/common';
import { TooltipComponent } from '../../tooltip/src/tooltip';
import { installTruncatedTextStyles } from './truncated-text.styles';

/**
 * Single-line name/path label with a stable ellipsis (opencode `truncated-text`).
 *
 * `maxWidth` is measured in terminal columns, so CJK/emoji truncate at the same
 * point in DOM and TUI. The full text stays available through `title` and the
 * accessible name whenever the label is truncated.
 */
@Component({
    selector: 'ui-truncated-text',
    imports: [TooltipComponent],
    template: `
    <ui-tooltip :content="resolvedTitle" :focusable="truncated">
        <span class="ui-truncated-text {{className}}" role="text" aria-label="{{ariaLabel || text}}"
            title="{{resolvedTitle}}" data-truncated="{{truncated ? 'true' : 'false'}}">{{displayText}}</span>
    </ui-tooltip>`
})
export class TruncatedTextComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installTruncatedTextStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() text = '';
    @Attribute() maxWidth = 0;
    @Attribute() ellipsis = '…';
    @Attribute() title = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';

    get width(): number {
        return Math.max(0, Math.floor(Number(this.maxWidth) || 0));
    }

    get truncated(): boolean {
        return this.width > 0 && getDisplayWidth(String(this.text ?? '')) > this.width;
    }

    get displayText(): string {
        const text = String(this.text ?? '');
        if (!this.truncated) {
            return text;
        }
        const ellipsis = String(this.ellipsis ?? '');
        const budget = Math.max(0, this.width - getDisplayWidth(ellipsis));
        return `${sliceByDisplayWidth(text, budget)}${ellipsis}`;
    }

    get resolvedTitle(): string {
        return this.title || (this.truncated ? String(this.text ?? '') : '');
    }
}
