import { Attribute, Component, ElementRef, OnDestroy, EventEmitter } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { markElementRefRaw } from '../../src/raw-element';
import { normalizeBoolean } from '../../src/ui';
import { installResizeHandleStyles } from './resize-handle.styles';

export type ResizeDirection = 'horizontal' | 'vertical';

/**
 * Draggable/keyboard panel divider (opencode `resize-handle`).
 *
 * Pointer movement reports the next clamped size through `resizeAction`; the
 * terminal and keyboard path uses Arrow/PageUp/PageDown/Home/End. The component
 * owns document listeners only while a drag is active and releases them on
 * pointerup/cancel/destroy. Keyboard adjustments are discrete commits, so they
 * also emit `resizeEndAction` after reporting the new size (hosts persist the
 * committed value there instead of on every pointer move).
 */
@Component({
    selector: 'ui-resize-handle',
    template: `
    <span class="ui-resize-handle {{handleClass}}" role="separator"
        aria-orientation="{{direction === 'horizontal' ? 'vertical' : 'horizontal'}}"
        aria-valuemin="{{min}}" aria-valuemax="{{max}}" aria-valuenow="{{boundedValue}}"
        aria-label="{{ariaLabel || resolvedLabel}}" tabindex="{{disabled ? -1 : 0}}"
        focusable="{{!disabled}}" @pointerdown="onPointerDown($event)" @keydown="onKeydown($event)">
        <span class="ui-resize-handle-glyph" aria-hidden="true">{{glyph}}</span>
    </span>`
})
export class ResizeHandleComponent implements OnDestroy {
    constructor(@Optional() protected elementRef?: ElementRef) {
        markElementRefRaw(elementRef);
    }

    onInit(): void {
        installResizeHandleStyles((this.elementRef?.nativeElement as { ownerDocument?: Document } | undefined)?.ownerDocument);
    }

    onDestroy(): void {
        this.endDrag();
    }

    @Attribute() ariaLabel = '';
    @Attribute() className = '';
    @Attribute() min = 0;
    @Attribute() max = 1000;
    @Attribute() step = 10;
    @Attribute() resizeAction = new EventEmitter<number>();
    @Attribute() resizeStartAction = new EventEmitter<void>();
    @Attribute() resizeEndAction = new EventEmitter<void>();

    private _value = 0;
    private _direction: ResizeDirection = 'horizontal';
    private _edge: 'start' | 'end' = 'end';
    private _disabled = false;
    private dragStart = 0;
    private dragValue = 0;
    private dragging = false;
    private detach?: () => void;

    @Attribute()
    get value(): number { return this._value; }
    set value(value: number | string) {
        const next = Number(value);
        this._value = Number.isFinite(next) ? next : 0;
    }

    @Attribute()
    get direction(): ResizeDirection { return this._direction; }
    set direction(value: string) { this._direction = value === 'vertical' ? 'vertical' : 'horizontal'; }

    @Attribute()
    get edge(): 'start' | 'end' { return this._edge; }
    set edge(value: string) { this._edge = value === 'start' ? 'start' : 'end'; }

    @Attribute()
    get disabled(): boolean { return this._disabled; }
    set disabled(value: boolean | string) { this._disabled = normalizeBoolean(value); }

    get low(): number {
        const min = Number(this.min);
        return Number.isFinite(min) ? min : 0;
    }

    get high(): number {
        const max = Number(this.max);
        return Number.isFinite(max) && max >= this.low ? max : Math.max(this.low, 1000);
    }

    get boundedValue(): number {
        return Math.max(this.low, Math.min(this.high, Number(this._value) || 0));
    }

    get stepSize(): number {
        const step = Number(this.step);
        return Number.isFinite(step) && step > 0 ? step : 10;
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
            `is-${this._edge}`,
            this._disabled ? 'is-disabled' : '',
            this.className
        ].filter(Boolean).join(' ');
    }

    onPointerDown(event: any): void {
        if (this._disabled) {
            return;
        }
        event?.preventDefault?.();
        const doc = (event?.currentTarget as HTMLElement | undefined)?.ownerDocument
            || (this.elementRef?.nativeElement as HTMLElement | undefined)?.ownerDocument;
        if (!doc?.addEventListener) {
            return;
        }
        this.endDrag();
        this.dragging = true;
        this.dragStart = this.pointerPosition(event);
        this.dragValue = this.boundedValue;
        this.resizeStartAction.emit();
        const move = (moveEvent: any) => this.onPointerMove(moveEvent);
        const up = () => this.endDrag();
        const cancel = () => this.endDrag();
        doc.addEventListener('pointermove', move, true);
        doc.addEventListener('pointerup', up, true);
        doc.addEventListener('pointercancel', cancel, true);
        this.detach = () => {
            doc.removeEventListener?.('pointermove', move, true);
            doc.removeEventListener?.('pointerup', up, true);
            doc.removeEventListener?.('pointercancel', cancel, true);
        };
    }

    protected pointerPosition(event: any): number {
        return Number(this._direction === 'horizontal' ? event?.clientX : event?.clientY) || 0;
    }

    protected onPointerMove(event: any): void {
        if (!this.dragging) {
            return;
        }
        event?.preventDefault?.();
        const delta = this.pointerPosition(event) - this.dragStart;
        const signed = this._edge === 'start' ? -delta : delta;
        this.applyValue(this.dragValue + signed);
    }

    protected applyValue(value: number): void {
        const next = Math.max(this.low, Math.min(this.high, value));
        this._value = next;
        this.resizeAction.emit(next);
    }

    endDrag(): void {
        if (!this.dragging) {
            return;
        }
        this.dragging = false;
        this.detach?.();
        this.detach = undefined;
        this.resizeEndAction.emit();
    }

    onKeydown(event: any): void {
        if (this._disabled) {
            return;
        }
        const key = String(event?.key || '');
        const step = this.stepSize;
        let next = this.boundedValue;
        if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'PageDown') {
            next += key === 'PageDown' ? step * 4 : step;
        } else if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'PageUp') {
            next -= key === 'PageUp' ? step * 4 : step;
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
}
