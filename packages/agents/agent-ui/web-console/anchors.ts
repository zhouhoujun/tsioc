import { AfterViewInit, Attribute, Component, ElementRef, NoReactive, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { Inject, Optional } from '@tsdi/ioc';
import { DomOverlayAnchors } from '@tsdi/components/html';

/**
 * Browser transcript overlay anchors as a component.
 *
 * Owns the "jump to newest messages" indicator button and the measured
 * footer/composer anchors used by floating menus and dialogs. Measuring the
 * first `[renderregion="footer"]` is wrong in the web host (status/session
 * panels are hidden), so the visible composer panel is measured instead.
 */
@Component({
    selector: 'agent-web-overlay-anchors',
    template: `<button #indicator type="button" class="console-new-messages" aria-live="polite" style="display:none"></button>`
})
export class AgentWebOverlayAnchorsComponent implements AfterViewInit, OnDestroy {
    @Attribute() document?: Document;
    /** Console root used to resolve the visible footer/composer anchors. */
    @Attribute() root?: Element | null;
    /** Container that owns the footer-height custom property (the mount). */
    @Attribute() container?: HTMLElement | null;

    @ViewChild('indicator', ElementRef) private indicatorRef?: ElementRef;
    @NoReactive() private anchors?: DomOverlayAnchors;

    constructor(@Optional() @Inject(DOCUMENT) private readonly injectedDocument?: Document) {}

    get indicatorElement(): HTMLButtonElement | null {
        const ref = unwrapReactive(this.indicatorRef) as { nativeElement?: HTMLButtonElement } | undefined;
        return ref?.nativeElement ?? null;
    }

    onAfterViewInit(): void {
        const doc = (unwrapReactive(this.document) ?? unwrapReactive(this.injectedDocument) ?? (globalThis as { document?: Document }).document) as Document | undefined;
        const indicator = this.indicatorElement;
        const container = (unwrapReactive(this.container) ?? (indicator?.parentElement as HTMLElement | null)) ?? null;
        if (!doc || !container || !indicator) {
            return;
        }
        const root = unwrapReactive(this.root) ?? container.closest?.('.agent-console') ?? container;
        const anchors = new DomOverlayAnchors({
            document: doc,
            container,
            footer: (root?.querySelector?.('.console-input-panel') as HTMLElement | null)
                ?? (root?.querySelector?.('[renderregion="footer"]') as HTMLElement | null),
            composer: (root?.querySelector?.('.input-shell') as HTMLElement | null)
                ?? (root?.querySelector?.('textarea.agent-input') as HTMLElement | null),
            indicator,
            footerVariable: '--agent-web-footer-height'
        });
        anchors.attach();
        this.anchors = anchors;
    }

    onDestroy(): void {
        this.anchors?.dispose();
        this.anchors = undefined;
    }
}
