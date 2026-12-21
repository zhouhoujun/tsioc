import { AnimationClock, Attribute, Component, ElementRef, OnDestroy } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installTabStateIndicatorStyles } from './tab-state-indicator.styles';

export type TabState = 'idle' | 'running' | 'blocked' | 'error' | 'done' | 'unread';

const STATIC_GLYPHS: Record<Exclude<TabState, 'running'>, string> = {
    idle: '○',
    unread: '●',
    blocked: '◌',
    error: '!',
    done: '✓'
};

/**
 * Small semantic tab state mark (opencode `tab-state-indicator`).
 *
 * A running state cycles through the shared animation clock; other states are
 * static. Only the glyph is painted, so the same mark appears in DOM and
 * terminal hosts without duplicating the tab label.
 */
@Component({
    selector: 'ui-tab-state-indicator',
    template: `
    <span class="ui-tab-state-indicator {{indicatorClass}}" role="img"
        aria-label="{{resolvedLabel}}" data-state="{{state}}" data-reduced="{{reduceMotionState ? 'true' : 'false'}}">
        <span class="ui-tab-state-indicator-glyph" aria-hidden="true">{{glyph}}</span>
    </span>`
})
export class TabStateIndicatorComponent implements OnDestroy {
    constructor(
        @Optional() @Inject(AnimationClock) protected clock?: AnimationClock | null,
        @Optional() protected elementRef?: ElementRef
    ) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installTabStateIndicatorStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
        this.syncClock();
    }

    onDestroy(): void {
        this.stopClock();
    }

    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() frames = '◐◓◑◒';
    @Attribute() interval: number | string = 120;

    private _state: TabState = 'idle';
    private _reduceMotion = false;
    private _frame = 0;
    private startedAt = 0;
    private listening = false;
    private listener?: () => void;

    @Attribute()
    get state(): TabState { return this._state; }
    set state(value: string) {
        const next = value === 'running' || value === 'blocked' || value === 'error' || value === 'done' || value === 'unread'
            ? value
            : 'idle';
        if (next === this._state) {
            return;
        }
        this._state = next;
        this.syncClock();
    }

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

    get reduceMotionState(): boolean {
        return this._reduceMotion;
    }

    get running(): boolean {
        return this._state === 'running' && !this._reduceMotion;
    }

    get tickInterval(): number {
        return Math.max(16, Number(this.interval) || 120);
    }

    get frameList(): string[] {
        return Array.from(String(this.frames || ''));
    }

    get glyph(): string {
        if (!this.running) {
            return this._state === 'running' ? '◐' : STATIC_GLYPHS[this._state];
        }
        const frames = this.frameList;
        return frames.length ? frames[this._frame % frames.length] : STATIC_GLYPHS.idle;
    }

    get resolvedLabel(): string {
        return this.ariaLabel || this._state;
    }

    get indicatorClass(): string {
        return [`is-${this._state}`, this.className].filter(Boolean).join(' ');
    }

    protected syncClock(): void {
        this.running ? this.startClock() : this.stopClock();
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
        this._frame = 0;
    }

    /** Advance the running frame; exposed for tests with a fake clock. */
    advance(now: number = Date.now()): void {
        if (!this.running) {
            return;
        }
        const frame = Math.floor(Math.max(0, now - this.startedAt) / this.tickInterval);
        if (frame === this._frame) {
            return;
        }
        this._frame = frame;
    }
}
