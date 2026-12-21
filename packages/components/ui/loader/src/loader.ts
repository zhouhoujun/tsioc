import { AnimationClock, Attribute, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean, normalizeSize, normalizeTone, UiSize, UiTone } from '@tsdi/components/ui/common';
import { UI_I18N, UiI18n, uiText } from '@tsdi/components/ui/common';
import { installLoaderStyles } from './loader.styles';

/**
 * Circular indeterminate loader (opencode `loader` / `activity-ring`).
 *
 * DOM paints a rotating ring from `--ui-loader-angle`; terminal hosts paint the
 * same frame text as `ui-spinner`. The phase advances only from the shared
 * `AnimationClock`, and `reduceMotion` freezes both surfaces.
 */
@Component({
    selector: 'ui-loader, ui-activity-ring',
    template: `
    <span class="ui-loader {{loaderClass}}" role="status" aria-live="polite"
        aria-label="{{ariaLabel || label || loadingText}}" data-reduced="{{reduceMotionState ? 'true' : 'false'}}"
        [style]="loaderStyle">
        <span class="ui-loader-ring" aria-hidden="true"></span>
        <span class="ui-loader-glyph" aria-hidden="true">{{glyph}}</span>
        <span class="ui-loader-label" v-if="label">{{label}}</span>
    </span>`
})
export class LoaderComponent implements OnDestroy {
    constructor(
        @Optional() @Inject(AnimationClock) protected clock?: AnimationClock | null,
        @Optional() @Inject(UI_I18N) protected i18n?: UiI18n | null,
        @Optional() protected elementRef?: ElementRef
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installLoaderStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        this.start();
    }

    onDestroy(): void {
        this.stop();
    }

    @Attribute() label = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() frames = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
    @Attribute() interval: number | string = 100;

    private _size: UiSize = 'md';
    private _tone: UiTone = 'accent';
    private _reduceMotion = false;
    private _frame = 0;
    private _angle = 0;
    private startedAt = 0;
    private listening = false;
    private listener?: () => void;

    @Attribute()
    get size(): UiSize { return this._size; }
    set size(value: string) { this._size = normalizeSize(value); }

    @Attribute()
    get tone(): UiTone { return this._tone; }
    set tone(value: string) { this._tone = normalizeTone(value, 'accent'); }

    @Attribute()
    get reduceMotion(): boolean { return this._reduceMotion; }
    set reduceMotion(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._reduceMotion) {
            return;
        }
        this._reduceMotion = next;
        next ? this.stop() : this.start();
    }

    get reduceMotionState(): boolean {
        return this._reduceMotion;
    }

    get loadingText(): string {
        return uiText(this.i18n, 'ui.common.loading', 'Loading');
    }

    get tickInterval(): number {
        return Math.max(16, Number(this.interval) || 100);
    }

    get frameList(): string[] {
        return Array.from(String(this.frames || ''));
    }

    get glyph(): string {
        const frames = this.frameList;
        return frames.length ? frames[this._frame % frames.length] : '';
    }

    get loaderClass(): string {
        return [`is-${this._size}`, `is-${this._tone}`, this.className].filter(Boolean).join(' ');
    }

    get loaderStyle(): Record<string, string> {
        return { '--ui-loader-angle': String(this._angle) };
    }

    protected start(): void {
        if (this.listening || this._reduceMotion || !this.clock) {
            return;
        }
        this.listening = true;
        this.startedAt = Date.now();
        this.listener = () => this.advance();
        this.clock.subscribe(this.listener);
    }

    protected stop(): void {
        if (!this.listening) {
            return;
        }
        this.listening = false;
        if (this.listener) {
            this.clock?.unsubscribe?.(this.listener);
        }
        this.listener = undefined;
        this._angle = 0;
    }

    /** Advance from a timestamp; exposed for hosts/tests with a fake clock. */
    advance(now: number = Date.now()): void {
        if (this._reduceMotion) {
            return;
        }
        const elapsed = Math.max(0, now - this.startedAt);
        const frame = Math.floor(elapsed / this.tickInterval);
        const angle = Math.round((elapsed % 1000) / 1000 * 360);
        if (frame === this._frame && angle === this._angle) {
            return;
        }
        this._frame = frame;
        this._angle = angle;
    }
}
