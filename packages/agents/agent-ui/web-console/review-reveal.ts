import { Directive, ElementRef, unwrapReactive } from '@tsdi/components';

/**
 * Browser platform directive that scrolls a review diff row into view.
 *
 * The panel keeps layout/DOM lookup in this platform directive; the shared
 * review logic only requests a line/side reveal.
 */
@Directive({ selector: '[agent-web-review-reveal]' })
export class AgentWebReviewRevealDirective {
    constructor(private readonly elementRef: ElementRef) { }

    reveal(line: number, side?: string): void {
        const ref = unwrapReactive(this.elementRef) as { nativeElement?: HTMLElement } | undefined;
        const root = unwrapReactive(ref?.nativeElement) as HTMLElement | undefined;
        if (!root?.querySelector) {
            return;
        }
        const selectors = side === 'old'
            ? [
                `.agent-web-review-split-cell.is-old[data-line="${line}"]`,
                `.agent-web-review-line.is-remove[data-line="${line}"]`,
                `.agent-web-review-line[data-line="${line}"]`
            ]
            : [
                `.agent-web-review-split-cell.is-new[data-line="${line}"]`,
                `.agent-web-review-line.is-add[data-line="${line}"]`,
                `.agent-web-review-line[data-line="${line}"]`
            ];
        for (const selector of selectors) {
            const row = root.querySelector(selector) as HTMLElement | null;
            if (row) {
                row.scrollIntoView?.({ block: 'center' });
                return;
            }
        }
    }
}
