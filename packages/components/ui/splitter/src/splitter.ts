import { Attribute, Component, ElementRef, EventEmitter, OnDestroy, unwrapReactive } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '@tsdi/components/ui/common';
import { normalizeBoolean } from '@tsdi/components/ui/common';
import { installSplitterStyles } from './splitter.styles';

/** Axis the separator moves along: horizontal resizes width, vertical resizes height. */
export type SplitterDirection = 'horizontal' | 'vertical';

/** Which pane the `value` describes: the pane before (`start`) or after (`end`) the bar. */
export type SplitterPane = 'start' | 'end';

// Pointer events stay off the reactive component graph: wrapping a native DOM
// event in a proxy breaks accessors such as `clientX` (Illegal invocation).
const pendingPointers = new WeakMap<object, any>();

/**
 * Generic panel splitter/separator.
 *
 * The host owns the surrounding layout and persists the reported size; the
 * splitter owns pointer capture, frame-coalesced dragging, keyboard and
 * double-click interaction, min/max constraints, collapse state and the
 * separator ARIA contract.
 *
 * `pane` removes the direction ambiguity of the old `edge` attribute:
 * - `pane="start"`: `value` is the size of the pane before the bar; dragging
 *   right/down grows it and ArrowRight/Down increase it.
 * - `pane="end"`: `value` is the size of the pane after the bar; dragging
 *   left/up grows it and ArrowLeft/Up increase it.
 *
 * Pointer movement is reported through `resizeAction`; `resizeStartAction` and
 * `resizeEndAction` bracket a gesture (keyboard and double-click commits also
 * finish with `resizeEndAction`). `collapsible` adds double-click collapse and
 * emits `collapseAction`; `resetValue` turns double-click into a reset.
 */
@Component({
    selector: 'ui-splitter, splitter',
    template: `
    <span class="ui-splitter {{handleClass}}" role="separator"
        aria-orientation="{{direction === 'horizontal' ? 'vertical' : 'horizontal'}}"
        aria-valuemin="{{ariaMin}}" aria-valuemax="{{high}}" aria-valuenow="{{boundedValue}}"
        aria-controls="{{ariaControls || null}}" aria-label="{{ariaLabel || resolvedLabel}}"
        tabindex="{{disabled ? -1 : 0}}" focusable="{{!disabled}}"
        @pointerdown="onPointerDown($event)" @keydown="onKeydown($event)" @dblclick="onDoubleClick($event)">
        <span class="ui-splitter-glyph" aria-hidden="true">{{glyph}}</span>
    </span>`
})
export class SplitterComponent implements OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installSplitterStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.endDrag();
    }

    @Attribute() ariaLabel = '';
    @Attribute() ariaControls = '';
    @Attribute() className = '';
    @Attribute() min = 0;
    @Attribute() max = 1000;
    @Attribute() step = 10;
    @Attribute() pageStep = 0;
    @Attribute() collapsedSize = 0;
    @Attribute() resetValue?: number | string;
    @Attribute() resizeAction = new EventEmitter<number>();
    @Attribute() resizeStartAction = new EventEmitter<void>();
    @Attribute() resizeEndAction = new EventEmitter<void>();
    @Attribute() collapseAction = new EventEmitter<boolean>();

    private _value = 0;
    private _direction: SplitterDirection = 'horizontal';
    private _pane: SplitterPane = 'start';
    private _disabled = false;
    private _collapsible = false;
    private _collapsed = false;
    private _lastExpanded = 0;
    private dragStart = 0;
    private dragValue = 0;
    private dragging = false;
    private activePointerId?: number;
    private capturedTarget?: HTMLElement;
    private detach?: () => void;
    private moveFrame?: number;
    private restoreDragStyle?: () => void;

    @Attribute()
    get value(): number { return this._value; }
    set value(value: number | string) {
        const next = Number(value);
        const normalized = Number.isFinite(next) ? next : 0;
        this._value = normalized;
        if (normalized > this.collapsedValue) {
            this._lastExpanded = normalized;
        }
    }

    @Attribute()
    get direction(): SplitterDirection { return this._direction; }
    set direction(value: string) {
        this._direction = value === 'vertical' ? 'vertical' : 'horizontal';
    }

    /** Alias of `direction` matching common splitter `layout` terminology. */
    @Attribute()
    get layout(): SplitterDirection { return this._direction; }
    set layout(value: string) {
        this._direction = value === 'vertical' ? 'vertical' : 'horizontal';
    }

    /** Which pane `value` measures. See the component contract above. */
    @Attribute()
    get pane(): SplitterPane { return this._pane; }
    set pane(value: string) {
        this._pane = value === 'end' ? 'end' : 'start';
    }

    /** Compatibility alias: `edge="end"` means the start pane, `edge="start"` the end pane. */
    @Attribute()
    get edge(): 'start' | 'end' { return this._pane === 'start' ? 'end' : 'start'; }
    set edge(value: string) {
        this._pane = value === 'start' ? 'end' : 'start';
    }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    @Attribute()
    get collapsible(): boolean { return this._collapsible; }
    set collapsible(value: boolean | string) { this._collapsible = normalizeBoolean(value); }

    @Attribute()
    get collapsed(): boolean { return this._collapsed; }
    set collapsed(value: boolean | string) {
        const next = normalizeBoolean(value);
        if (next === this._collapsed) return;
        if (next) {
            this.collapse(false);
        } else {
            this.expand(false);
        }
    }

    get low(): number {
        const min = Number(this.min);
        return Number.isFinite(min) ? min : 0;
    }

    get high(): number {
        const max = Number(this.max);
        return Number.isFinite(max) && max >= this.low ? max : Math.max(this.low, 1000);
    }

    get collapsedValue(): number {
        const value = Number(this.collapsedSize);
        return Number.isFinite(value) ? Math.max(0, value) : 0;
    }

    get boundedValue(): number {
        if (this._collapsed) {
            return this.collapsedValue;
        }
        return Math.max(this.low, Math.min(this.high, Number(this._value) || 0));
    }

    get ariaMin(): number {
        return this._collapsed ? Math.min(this.low, this.collapsedValue) : this.low;
    }

    get stepSize(): number {
        const step = Number(this.step);
        return Number.isFinite(step) && step > 0 ? step : 10;
    }

    get pageStepSize(): number {
        const page = Number(this.pageStep);
        return Number.isFinite(page) && page > 0 ? page : this.stepSize * 4;
    }

    get resolvedLabel(): string {
        return this._direction === 'horizontal' ? 'Resize width' : 'Resize height';
    }

    get glyph(): string {
        return this._direction === 'horizontal' ? '┃' : '━';
    }

    get handleClass(): string {
        return [
            `is-${this._direction}`,
            `is-${this._pane}`,
            this.dragging ? 'is-dragging' : '',
            this._disabled ? 'is-disabled' : '',
            this._collapsed ? 'is-collapsed' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    onPointerDown(event: any): void {
        if (this._disabled || (typeof event?.button === 'number' && event.button > 0)) {
            return;
        }
        event?.preventDefault?.();
        const target = event?.currentTarget as HTMLElement | undefined;
        const doc = target?.ownerDocument
            || (this.elementRef?.nativeElement as HTMLElement | undefined)?.ownerDocument;
        if (!doc?.addEventListener) {
            return;
        }
        this.endDrag();
        if (this._collapsed) {
            this._collapsed = false;
            this._value = this._lastExpanded > 0 ? this._lastExpanded : this.low;
        }
        this.dragging = true;
        const pointerId = event?.pointerId;
        this.activePointerId = typeof pointerId === 'number' ? pointerId : undefined;
        this.dragStart = this.pointerPosition(event);
        this.dragValue = this.boundedValue;
        this.captureDragStyle(doc);
        try {
            if (target?.setPointerCapture && this.activePointerId != null) {
                target.setPointerCapture(this.activePointerId);
                this.capturedTarget = target;
            }
        } catch { /* pointer capture is optional (JSDOM/legacy) */ }
        this.resizeStartAction.emit();
        const move = (moveEvent: any) => this.onPointerMove(moveEvent);
        const up = (upEvent: any) => this.onPointerEnd(upEvent);
        const cancel = (cancelEvent: any) => this.onPointerEnd(cancelEvent);
        const lost = (lostEvent: any) => {
            if (this.matchesPointer(lostEvent)) this.endDrag();
        };
        doc.addEventListener('pointermove', move, true);
        doc.addEventListener('pointerup', up, true);
        doc.addEventListener('pointercancel', cancel, true);
        target?.addEventListener?.('lostpointercapture', lost);
        this.detach = () => {
            doc.removeEventListener?.('pointermove', move, true);
            doc.removeEventListener?.('pointerup', up, true);
            doc.removeEventListener?.('pointercancel', cancel, true);
            target?.removeEventListener?.('lostpointercapture', lost);
        };
    }

    protected matchesPointer(event: any): boolean {
        const id = event?.pointerId;
        return this.activePointerId == null || id == null || id === this.activePointerId;
    }

    protected onPointerEnd(event: any): void {
        if (!this.matchesPointer(event)) return;
        this.endDrag();
    }

    /** Keep the resize cursor and disable text selection while dragging. */
    private captureDragStyle(doc: Document): void {
        const body = doc.body as HTMLElement | undefined;
        const root = doc.documentElement as HTMLElement | undefined;
        const previousCursor = body?.style?.cursor || '';
        const previousSelect = body?.style?.userSelect || '';
        if (body?.style) {
            body.style.cursor = this._direction === 'horizontal' ? 'col-resize' : 'row-resize';
            body.style.userSelect = 'none';
        }
        root?.classList?.add('ui-splitter-dragging');
        root?.classList?.add(`ui-splitter-dragging-${this._direction}`);
        this.restoreDragStyle = () => {
            if (body?.style) {
                body.style.cursor = previousCursor;
                body.style.userSelect = previousSelect;
            }
            root?.classList?.remove('ui-splitter-dragging');
            root?.classList?.remove(`ui-splitter-dragging-${this._direction}`);
        };
    }

    protected pointerPosition(event: any): number {
        return Number(this._direction === 'horizontal' ? event?.clientX : event?.clientY) || 0;
    }

    protected onPointerMove(event: any): void {
        if (!this.dragging || !this.matchesPointer(event)) {
            return;
        }
        event?.preventDefault?.();
        pendingPointers.set(unwrapReactive<object>(this), event);
        // Coalesce high-frequency pointer moves to one update per frame.
        if (typeof this.moveFrame === 'number') {
            return;
        }
        const doc = (event?.currentTarget as HTMLElement | undefined)?.ownerDocument
            || (this.elementRef?.nativeElement as HTMLElement | undefined)?.ownerDocument;
        const frame = doc?.defaultView?.requestAnimationFrame?.bind(doc.defaultView);
        if (!frame) {
            this.flushPointer();
            return;
        }
        this.moveFrame = frame(() => {
            this.moveFrame = undefined;
            this.flushPointer();
        });
    }

    private flushPointer(): void {
        const owner = unwrapReactive<object>(this);
        const event = pendingPointers.get(owner);
        pendingPointers.delete(owner);
        if (!event || !this.dragging) {
            return;
        }
        const delta = this.pointerPosition(event) - this.dragStart;
        const signed = this._pane === 'end' ? -delta : delta;
        this.applyValue(this.dragValue + signed);
    }

    protected applyValue(value: number): void {
        const next = Math.max(this.low, Math.min(this.high, value));
        if (this._collapsed) {
            this._collapsed = false;
            this.collapseAction.emit(false);
        }
        if (next > this.collapsedValue) {
            this._lastExpanded = next;
        }
        if (next === this._value) {
            return;
        }
        this._value = next;
        this.resizeAction.emit(next);
    }

    endDrag(): void {
        if (!this.dragging) {
            return;
        }
        const doc = (this.elementRef?.nativeElement as HTMLElement | undefined)?.ownerDocument;
        if (typeof this.moveFrame === 'number') {
            doc?.defaultView?.cancelAnimationFrame?.(this.moveFrame);
            this.moveFrame = undefined;
        }
        this.flushPointer();
        pendingPointers.delete(unwrapReactive<object>(this));
        this.dragging = false;
        this.detach?.();
        this.detach = undefined;
        try {
            if (this.capturedTarget?.releasePointerCapture && this.activePointerId != null) {
                this.capturedTarget.releasePointerCapture(this.activePointerId);
            }
        } catch { /* ignore */ }
        this.capturedTarget = undefined;
        this.activePointerId = undefined;
        this.restoreDragStyle?.();
        this.restoreDragStyle = undefined;
        this.resizeEndAction.emit();
    }

    onKeydown(event: any): void {
        if (this._disabled) {
            return;
        }
        const key = String(event?.key || '');
        const step = this.stepSize;
        const page = this.pageStepSize;
        const axisPositive = this._direction === 'horizontal' ? 'ArrowRight' : 'ArrowDown';
        const axisNegative = this._direction === 'horizontal' ? 'ArrowLeft' : 'ArrowUp';
        const physicalSign = key === axisPositive || key === 'PageDown' ? 1
            : key === axisNegative || key === 'PageUp' ? -1
            : 0;
        let next = this.boundedValue;
        if (physicalSign) {
            const amount = key === 'PageDown' || key === 'PageUp' ? page : step;
            const valueSign = this._pane === 'end' ? -physicalSign : physicalSign;
            next += valueSign * amount;
        } else if (key === 'Home') {
            next = this.low;
        } else if (key === 'End') {
            next = this.high;
        } else {
            return;
        }
        event.preventDefault?.();
        this.applyValue(next);
        this.resizeEndAction.emit();
    }

    onDoubleClick(event?: any): void {
        if (this._disabled) return;
        event?.preventDefault?.();
        if (this._collapsible) {
            this.toggleCollapse();
            return;
        }
        const reset = Number(this.resetValue);
        if (this.resetValue != null && Number.isFinite(reset)) {
            this.applyValue(reset);
            this.resizeEndAction.emit();
        }
    }

    toggleCollapse(): void {
        if (this._disabled || !this._collapsible) return;
        if (this._collapsed) {
            this.expand();
        } else {
            this.collapse();
        }
    }

    collapse(emit = true): void {
        if (this._disabled || this._collapsed) return;
        const current = this.boundedValue;
        if (current > this.collapsedValue) {
            this._lastExpanded = current;
        }
        this._collapsed = true;
        this._value = this.collapsedValue;
        if (emit) {
            this.resizeAction.emit(this._value);
            this.collapseAction.emit(true);
            this.resizeEndAction.emit();
        }
    }

    expand(emit = true): void {
        if (this._disabled || !this._collapsed) return;
        this._collapsed = false;
        const restored = Math.max(this.low, Math.min(this.high, this._lastExpanded > 0 ? this._lastExpanded : this.low));
        this._value = restored;
        if (emit) {
            this.resizeAction.emit(restored);
            this.collapseAction.emit(false);
            this.resizeEndAction.emit();
        }
    }
}
