import { Attribute, Component, ElementRef, EventEmitter, NoReactive, OnDestroy, OnInit, ViewChild, unwrapReactive } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { Inject, Optional } from '@tsdi/ioc';
import { IconDirective } from '@tsdi/components/ui/icon';
import type { AgentConsoleMessageImage } from '@tsdi/agent-ui';

/**
 * Browser image attachment viewer.
 *
 * The shared message template only emits `<img class="message-image">` for
 * messages that carry image parts; the terminal ignores the markup. In the
 * browser a click opens this overlay at full size. The overlay owns its
 * template, focus restoration and Escape handling; hosts push the selected
 * image through `image` / `open(image)` and can observe `closeAction`.
 */
@Component({
    selector: 'agent-image-viewer',
    imports: [IconDirective],
    template: `
    <div class="agent-image-viewer" role="dialog" aria-modal="true" [class]="isOpen ? 'agent-image-viewer is-open' : 'agent-image-viewer'"
        [hidden]="!isOpen" @click="onBackdrop($event)">
        <button #closeButton type="button" class="agent-image-viewer-close" [attr.aria-label]="closeLabel" [attr.title]="closeLabel"
            @click="close($event)"><icon name="close" size="md" aria-hidden="true"></icon></button>
        <img class="agent-image-viewer-image" [attr.src]="url || null" [attr.alt]="name || null" [attr.title]="name || null" />
        <div class="agent-image-viewer-caption" [hidden]="!name">{{name}}</div>
    </div>
    `
})
export class AgentWebImageViewerComponent implements OnInit, OnDestroy {
    @Attribute() label = '';
    @Attribute() closeAction = new EventEmitter<void>();

    private _image: AgentConsoleMessageImage | null = null;
    @NoReactive() private previousFocus: HTMLElement | null = null;
    @NoReactive() private keydown?: (event: KeyboardEvent) => void;

    constructor(
        private readonly elementRef: ElementRef,
        @Optional() @Inject(DOCUMENT) private readonly document?: Document
    ) {}

    @Attribute()
    set image(value: AgentConsoleMessageImage | null) {
        const next = value && String(value.url || '').trim() ? value : null;
        if (next && !this._image) {
            this.rememberFocus();
        }
        this._image = next;
        if (next) {
            this.scheduleCloseFocus();
        } else {
            this.restoreFocus();
        }
    }
    get image(): AgentConsoleMessageImage | null {
        return this._image;
    }

    @Attribute()
    set open(value: boolean | string) {
        const next = value === true || value === 'true' || value === '';
        if (!next && this._image) {
            this.image = null;
        }
    }
    get open(): boolean {
        return this.isOpen;
    }

    get isOpen(): boolean {
        return !!this._image;
    }

    get url(): string {
        return String(this._image?.url || '').trim();
    }

    get name(): string {
        return String(this._image?.name || '').trim();
    }

    get closeLabel(): string {
        return String(this.label || '').trim() || 'Close image';
    }

    @ViewChild('closeButton', ElementRef) @NoReactive() private closeButton?: ElementRef;

    /** Programmatic entry used by the web console host action. */
    openImage(image: AgentConsoleMessageImage): void {
        this.image = image;
    }

    onInit(): void {
        const host = unwrapReactive(unwrapReactive(this.elementRef)?.nativeElement) as HTMLElement | undefined;
        const doc = this.ownerDocument();
        if (!doc) {
            return;
        }
        this.keydown = (event: KeyboardEvent) => {
            if (!this.isOpen || String(event?.key || '') !== 'Escape') {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            this.requestClose();
        };
        doc.addEventListener?.('keydown', this.keydown, true);
    }

    onBackdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.requestClose();
        }
    }

    close(event?: Event): void {
        event?.stopPropagation?.();
        this.requestClose();
    }

    protected requestClose(): void {
        if (!this._image) {
            return;
        }
        this.image = null;
        this.closeAction.emit();
    }

    protected rememberFocus(): void {
        const doc = this.ownerDocument();
        this.previousFocus = (doc?.activeElement as HTMLElement | null) ?? null;
    }

    protected restoreFocus(): void {
        const target = this.previousFocus;
        this.previousFocus = null;
        target?.focus?.();
    }

    protected scheduleCloseFocus(): void {
        // Let the reactive overlay bind its visibility before focusing the close control.
        Promise.resolve().then(() => {
            const ref = unwrapReactive(this.closeButton) as { nativeElement?: HTMLElement } | undefined;
            unwrapReactive(ref?.nativeElement)?.focus?.();
        });
    }

    protected ownerDocument(): Document | undefined {
        const host = unwrapReactive(unwrapReactive(this.elementRef)?.nativeElement) as HTMLElement | undefined;
        return unwrapReactive(this.document) ?? host?.ownerDocument ?? (globalThis as { document?: Document }).document;
    }

    onDestroy(): void {
        const doc = this.ownerDocument();
        if (this.keydown) {
            doc?.removeEventListener?.('keydown', this.keydown, true);
            this.keydown = undefined;
        }
        this._image = null;
        this.previousFocus = null;
    }
}
