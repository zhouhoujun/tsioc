import { AnimationClock, Attribute, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installAnimatedNumberStyles } from './animated-number.styles';

/**
 * Number that eases to a new value (opencode `animated-number`).
 *
 * The initial value paints immediately; later `value` writes animate over
 * `duration` from the shared `AnimationClock`. `reduceMotion` snaps instead.
 */
@Component({
    selector: 'ui-animated-number',
    template: `
    <span class="ui-animated-number {{className}}" role="text"
        aria-label="{{ariaLabel || displayText}}">{{displayText}}</span>`
})
export class AnimatedNumberComponent implements OnDestroy {
    constructor(
        @Optional() @Inject(AnimationClock) protected clock?: AnimationClock | null,
        @Optional() protected elementRef?: ElementRef
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installAnimatedNumberStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        this.ready = true;
        this.displayed = this.target;
    }

    onDestroy(): void {
        this.stop();
    }

    @Attribute() prefix = '';
    @Attribute() suffix = '';
    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() duration = 400;
    @Attribute() decimals = 0;

    private _value = 0;
    private _reduceMotion = false;
    private target = 0;
    private displayed = 0;
    private startedAt = 0;
    private from = 0;
    private ready = false;
    private listening = false;
    private listener?: () => void;

    @Attribute()
    get value(): number { return this._value; }
    set value(value: number | string) {
        const next = Number(value);
        this._value = Number.isFinite(next) ? next : 0;
        this.target = this._value;
        if (!this.ready) {
            this.displayed = this.target;
            return;
        }
        if (this._reduceMotion || !this.clock || this.animationDuration <= 0) {
            this.stop();
            this.displayed = this.target;
            return;
        }
        this.from = this.displayed;
        this.startedAt = Date.now();
        this.start();
    }

    @Attribute()
    get reduceMotion(): boolean { return this._reduceMotion; }
    set reduceMotion(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._reduceMotion) {
            return;
        }
        this._reduceMotion = next;
        if (next) {
            this.stop();
            this.displayed = this.target;
        } else {
            this.displayed = this.target;
        }
    }

    get animationDuration(): number {
        const value = Number(this.duration);
        return Number.isFinite(value) && value > 0 ? value : 0;
    }

    get displayText(): string {
        return `${this.prefix}${this.format(this.displayed)}${this.suffix}`;
    }

    protected format(value: number): string {
        const decimals = Math.max(0, Math.min(6, Math.floor(Number(this.decimals) || 0)));
        return Number(value).toFixed(decimals);
    }

    protected start(): void {
        if (this.listening || !this.clock) {
            return;
        }
        this.listening = true;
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
    }

    /** Advance toward the target; exposed for tests with a fake clock. */
    advance(now: number = Date.now()): void {
        if (!this.listening) {
            return;
        }
        const duration = this.animationDuration;
        const progress = duration > 0 ? Math.min(1, Math.max(0, (now - this.startedAt) / duration)) : 1;
        const eased = 1 - Math.pow(1 - progress, 3);
        this.displayed = progress >= 1 ? this.target : this.from + (this.target - this.from) * eased;
        if (progress >= 1) {
            this.stop();
        }
    }
}
