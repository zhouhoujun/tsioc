import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeSize, normalizeTone, UiSize, UiTone } from '@tsdi/components/ui/common';
import { installKbdStyles } from './kbd.styles';

export type KbdVariant = 'neutral' | 'ghost' | 'outline';

interface KbdViewKey {
    key: string;
    label: string;
    last: boolean;
}

/**
 * Keyboard shortcut hint (`Ctrl + K`). Renders `<kbd>` boxes in DOM and the
 * same text run in terminal hosts.
 */
@Component({
    selector: 'ui-kbd',
    template: `
    <span class="ui-kbd {{kbdClass}}" role="text" aria-label="{{ariaLabel || label}}">
        <span class="ui-kbd-node" v-for="entry in viewKeys" trackBy="key">
            <kbd class="ui-kbd-key">{{entry.label}}</kbd>
            <span class="ui-kbd-separator" aria-hidden="true" v-if="!entry.last">{{separator}}</span>
        </span>
    </span>`
})
export class KbdComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installKbdStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() keys: string[] = [];
    @Attribute() separator = '+';
    @Attribute() label = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    private _size: UiSize = 'sm';
    private _tone: UiTone = 'default';
    private _variant: KbdVariant = 'neutral';

    @Attribute()
    get size(): UiSize { return this._size; }
    set size(value: string) { this._size = normalizeSize(value, 'sm'); }

    @Attribute()
    get tone(): UiTone { return this._tone; }
    set tone(value: string) { this._tone = normalizeTone(value); }

    /** `neutral` fills the key, `ghost` drops the border/fill, `outline` keeps the border only. */
    @Attribute()
    get variant(): KbdVariant { return this._variant; }
    set variant(value: string) { this._variant = value === 'ghost' || value === 'outline' ? value : 'neutral'; }

    get kbdClass(): string {
        return [`is-${this._size}`, `is-${this._tone}`, `is-${this._variant}`, this.className].filter(Boolean).join(' ');
    }

    get viewKeys(): KbdViewKey[] {
        const keys = Array.isArray(this.keys) ? this.keys : [];
        return keys.map((key, index) => ({
            key: String(index),
            label: String(key ?? ''),
            last: index === keys.length - 1
        }));
    }
}
