import { AnimationClock, Attribute, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installTextShimmerStyles } from './text-shimmer.styles';

/**
 * Animated "working" label (opencode `text-shimmer`).
 *
 * The text is painted once in both renderers; browser hosts overlay a moving
 * highlight through background-clip, driven by the shared `AnimationClock`.
 * Reduced-motion and inactive states render plain text with no subscription.
 */
@Component({
    selector: 'ui-text-shimmer',
    template: `
    <span class="ui-text-shimmer {{shimmerClass}}" role="text" aria-label="{{ariaLabel || text}}"
        data-active="{{activeState ? 'true' : 'false'}}" data-reduced="{{reduceState ? 'true' : 'false'}}"
        [style]="shimmerStyle">{{text}}</span>`
})
export class TextShimmerComponent implements OnDestroy {
    constructor(
        @Optional() @Inject(AnimationClock) protected clock?: AnimationClock | null,
        @Optional() protected elementRef?: ElementRef
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installTextShimmerStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        this.syncClock();
    }

    onDestroy(): void {
        this.stopClock();
    }

    @Attribute() text = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    /** Highlight travel time in milliseconds. */
    @Attribute() duration = 1200;

    private _active = true;
    private _reduceMotion = false;
    private _position = 0;
    private listening = false;
    private startedAt = 0;
    private listener?: () => void;

    @Attribute()
    get active(): boolean { return this._active; }
    set active(value: boolean | string) {
        const next = normalizeBoolean(value, true);
        if (next === this._active) {
            return;
        }
        this._active = next;
        this.syncClock();
    }

    /** Freeze the highlight and render the plain label. */
    @Attribute()
    get reduceMotion(): boolean { return this._reduceMotion; }
    set reduceMotion(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._reduceMotion) {
            return;
        }
        this._reduceMotion = next;
        this.syncClock();
    }

    get activeState(): boolean {
        return this._active && !this._reduceMotion;
    }

    get reduceState(): boolean {
        return this._reduceMotion;
    }

    get shimmerClass(): string {
        return this.className;
    }

    get shimmerStyle(): Record<string, string> {
        return this.activeState
            ? { '--ui-text-shimmer-position': `${this._position}%` }
            : {};
    }

    get travel(): number {
        const value = Number(this.duration);
        return Number.isFinite(value) && value >= 200 ? value : 1200;
    }

    protected syncClock(): void {
        if (this.activeState) {
            this.startClock();
        } else {
            this.stopClock();
        }
    }

    protected startClock(): void {
        if (this.listening || !this.clock) {
            return;
        }
        this.listening = true;
        this.startedAt = Date.now();
        this.listener = () => this.advance();
        this.clock.subscribe(this.listener);
    }

    protected stopClock(): void {
        if (!this.listening) {
            return;
        }
        this.listening = false;
        if (this.listener) {
            this.clock?.unsubscribe?.(this.listener);
        }
        this.listener = undefined;
        this._position = 0;
    }

    /** Advance the highlight from the shared clock; exposed for tests. */
    advance(now: number = Date.now()): void {
        if (!this.activeState) {
            return;
        }
        const elapsed = Math.max(0, now - this.startedAt);
        const next = (elapsed % this.travel) / this.travel * 100;
        if (Math.abs(next - this._position) < 2 && next !== 0) {
            return;
        }
        this._position = next;
    }
}
