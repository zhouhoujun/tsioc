import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { installLineCommentStyles } from './line-comment.styles';

/**
 * Read-only line comment card (opencode `line-comment` display variant).
 *
 * A review surface can project rich comment content through the default slot or
 * pass plain `comment` text, add a `selection` context line and project tools
 * into the `actions` slot. When `openAction` is set the whole card is a
 * keyboard-reachable open affordance.
 */
@Component({
    selector: 'ui-line-comment',
    template: `
    <div class="ui-line-comment {{commentClass}}" role="group"
        aria-label="{{ariaLabel || comment || selection}}"
        data-clickable="{{clickable ? 'true' : 'false'}}"
        tabindex="{{clickable ? 0 : -1}}"
        @click="openComment" @keydown="onKeydown($event)">
        <div class="ui-line-comment-body">
            <div class="ui-line-comment-text" v-if="comment">{{comment}}</div>
            <div class="ui-line-comment-content" v-else><v-content></v-content></div>
            <div class="ui-line-comment-selection" v-if="selection">{{selection}}</div>
        </div>
        <div class="ui-line-comment-actions"><v-content slot="actions"></v-content></div>
    </div>`
})
export class LineCommentComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installLineCommentStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() comment = '';
    @Attribute() selection = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() openAction = new EventEmitter<void>();

    get clickable(): boolean {
        return this.openAction.observed;
    }

    get commentClass(): string {
        return [this.clickable ? 'is-clickable' : '', this.className].filter(Boolean).join(' ');
    }

    openComment = (): void => {
        if (this.clickable) {
            this.openAction.emit();
        }
    };

    onKeydown(event: any): void {
        const key = String(event?.key || '');
        if (!this.clickable || (key !== 'Enter' && key !== ' ')) {
            return;
        }
        event.preventDefault?.();
        this.openAction.emit();
    }
}
