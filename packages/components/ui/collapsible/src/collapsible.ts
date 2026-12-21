import { Attribute, Component, ElementRef, EventEmitter } from '@tsdi/components';
import { IconDirective } from '../../icon';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installCollapsibleStyles } from './collapsible.styles';

/**
 * Disclosure section (opencode `collapsible`).
 *
 * The header is a native button with `aria-expanded`; content is projected and
 * only mounted while open, so terminal and browser hosts share the same
 * structure. `open` is uncontrolled by default and reports through
 * `toggleAction`; hosts may also write it directly.
 */
@Component({
    selector: 'ui-collapsible',
    imports: [IconDirective],
    template: `
    <section class="ui-collapsible {{collapsibleClass}}" data-open="{{open ? 'true' : 'false'}}">
        <button class="ui-collapsible-header" type="button" aria-expanded="{{open ? 'true' : 'false'}}"
            aria-label="{{ariaLabel || title}}" [disabled]="disabled" @click="toggle">
            <span class="ui-collapsible-caret" aria-hidden="true"><icon [name]="open ? 'caret-down' : 'caret-right'" size="xs"></icon></span>
            <span class="ui-collapsible-title">{{title}}</span>
            <span class="ui-collapsible-hint" v-if="hint">{{hint}}</span>
            <v-content slot="header"></v-content>
        </button>
        <div class="ui-collapsible-content" role="region" aria-label="{{ariaLabel || title}}" [hidden]="!open">
            <v-content></v-content>
        </div>
    </section>`
})
export class CollapsibleComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installCollapsibleStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() title = '';
    @Attribute() hint = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() toggleAction = new EventEmitter<boolean>();

    private _open = false;
    private _disabled = false;

    @Attribute()
    get open(): boolean { return this._open; }
    set open(value: boolean | string) { this._open = normalizeBoolean(value); }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    get collapsibleClass(): string {
        return [this._disabled ? 'is-disabled' : '', this.className].filter(Boolean).join(' ');
    }

    toggle(): void {
        if (this._disabled) {
            return;
        }
        this._open = !this._open;
        this.toggleAction.emit(this._open);
    }
}
