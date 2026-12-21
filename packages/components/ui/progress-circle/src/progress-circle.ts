import { Attribute, Component, ElementRef } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean, normalizeTone, UiTone } from '@tsdi/components/ui/common';
import { installProgressCircleStyles } from './progress-circle.styles';

/**
 * Renderer-neutral circular progress indicator (opencode `progress-circle`).
 *
 * The ring is painted by the DOM skin from `--ui-progress-circle-*` tokens;
 * text surfaces and DOM fallbacks show the same percentage label. Hosts can
 * use `appearance="indicator"` for a compact inline ring with the value
 * centred inside it, or `appearance="compact"` for a ring plus a value label.
 */
@Component({
    selector: 'ui-progress-circle',
    template: `
    <div class="ui-progress-circle {{circleClass}}"
        data-appearance="{{appearance}}"
        data-percent="{{percent}}"
        data-tone="{{tone}}"
        role="progressbar"
        aria-valuemin="0"
        aria-valuemax="{{total}}"
        aria-valuenow="{{boundedValue}}"
        aria-valuetext="{{percentText}}"
        aria-label="{{ariaLabel || label}}"
        [style]="rootStyle">
        <span class="ui-progress-circle-ring" aria-hidden="true"></span>
        <span class="ui-progress-circle-value" v-if="showValue">{{percentText}}</span>
        <span class="ui-progress-circle-label" v-if="label">{{label}}</span>
    </div>`
})
export class ProgressCircleComponent {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installProgressCircleStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    @Attribute() label = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() value = 0;
    @Attribute() max = 100;
    /** Ring diameter in CSS pixels. */
    @Attribute() size = 0;
    /** Ring thickness in CSS pixels. */
    @Attribute() strokeWidth = 0;

    private _appearance: 'compact' | 'indicator' = 'compact';
    private _showValue = true;
    private _tone: UiTone = 'accent';

    /** `compact` places the value beside the ring; `indicator` overlays it inside. */
    @Attribute()
    get appearance(): 'compact' | 'indicator' { return this._appearance; }
    set appearance(value: string) {
        this._appearance = value === 'indicator' ? 'indicator' : 'compact';
    }

    @Attribute()
    get showValue(): boolean { return this._showValue; }
    set showValue(value: boolean | string) { this._showValue = normalizeBoolean(value, true); }

    @Attribute()
    get tone(): UiTone { return this._tone; }
    set tone(value: string) { this._tone = normalizeTone(value, 'accent'); }

    get total(): number {
        const total = Number(this.max);
        return Number.isFinite(total) && total > 0 ? total : 100;
    }

    get boundedValue(): number {
        const value = Number(this.value);
        if (!Number.isFinite(value)) {
            return 0;
        }
        return Math.max(0, Math.min(this.total, value));
    }

    get percent(): number {
        return Math.round((this.boundedValue / this.total) * 100);
    }

    get percentText(): string {
        return `${this.percent}%`;
    }

    get resolvedSize(): number {
        const size = Number(this.size);
        if (Number.isFinite(size) && size > 0) {
            return size;
        }
        return this.appearance === 'indicator' ? 24 : 16;
    }

    get resolvedStrokeWidth(): number {
        const stroke = Number(this.strokeWidth);
        if (Number.isFinite(stroke) && stroke > 0) {
            return stroke;
        }
        return this.appearance === 'indicator' ? 3 : 2;
    }

    get circleClass(): string {
        return [`is-${this._tone}`, this.className].filter(Boolean).join(' ');
    }

    get rootStyle(): Record<string, string> {
        return {
            '--ui-progress-circle-percent': String(this.percent),
            '--ui-progress-circle-size': `${this.resolvedSize}px`,
            '--ui-progress-circle-stroke': `${this.resolvedStrokeWidth}px`
        };
    }
}
