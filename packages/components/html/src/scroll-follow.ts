import { createIconElement } from '@tsdi/components/ui/icon';
import { DomScrollBox } from './scroll-box-dom';

export interface TranscriptFollowLabels {
    /** New-message count label; `{count}` is replaced with the number. */
    newMessages: string;
    jumpToBottom: string;
}

export interface DomTranscriptFollowerOptions {
    labels?: Partial<TranscriptFollowLabels>;
    /** Called when the user reaches the oldest rendered row. */
    onReachTop?: () => void;
    /**
     * Called when the user scrolls down against the newest rendered row while
     * more content exists below the mounted window. Return true when the host
     * extended the window (the next content change keeps the reading row).
     */
    onReachBottom?: () => boolean;
    /**
     * Called when an external scroll changes whether the transcript is pinned to
     * the latest row. Hosts mirror this into their follow state so windowing and
     * new-message counters agree with what the browser is showing.
     */
    onScrollStateChange?: (following: boolean) => void;
}

const DEFAULT_LABELS: TranscriptFollowLabels = {
    newMessages: '{count} new messages',
    jumpToBottom: 'jump to bottom'
};

function readMessageRows(root: HTMLElement): Element[] {
    const rows = root.querySelectorAll?.('[data-message-id]');
    return rows ? Array.from(rows) : [];
}

function findMessageRow(root: HTMLElement, id: string): Element | null {
    for (const row of readMessageRows(root)) {
        if (row.getAttribute('data-message-id') === id) {
            return row;
        }
    }
    return null;
}

/**
 * Binds a transcript scroll element (and optional indicator element) to the
 * renderer-neutral base ScrollBox: keeps the reading position stable when new
 * content arrives, counts new rows while scrolled away, shows the indicator, and
 * re-follows on jump-to-latest or when the user scrolls back to the bottom.
 * The scrolling/follow semantics live in ScrollBox; this is the DOM adaptation.
 */
export class DomTranscriptFollower {
    private readonly box: DomScrollBox;
    private readonly labels: TranscriptFollowLabels;
    private observer?: MutationObserver | null;
    private previousScrollHeight = 0;
    private lastScrollTop = 0;
    private prependPending = false;
    private pendingAnchor: { id: string; offset: number } | null = null;
    private lastFollowState = true;

    private readonly onScroll = (): void => {
        const scrollTop = this.transcript.scrollTop;
        const movedUp = scrollTop < this.lastScrollTop;
        const movedDown = scrollTop > this.lastScrollTop;
        this.lastScrollTop = scrollTop;
        this.box.sync();
        if (this.box.atBottom) {
            if (movedDown && this.options.onReachBottom) {
                // The host owns the mounted window: it either extended it
                // (more messages below) or confirmed the true transcript tail.
                if (!this.options.onReachBottom()) {
                    this.emitFollowState(true);
                }
            } else {
                this.resumeFollow();
            }
        } else {
            this.updateIndicator();
            this.emitFollowState();
        }
        this.previousScrollHeight = this.transcript.scrollHeight;
        if (movedUp && this.box.atTop) {
            this.options.onReachTop?.();
        }
    };

    constructor(
        private readonly transcript: HTMLElement,
        private readonly indicator?: HTMLElement | null,
        private readonly options: DomTranscriptFollowerOptions = {}
    ) {
        this.box = new DomScrollBox(transcript);
        this.labels = { ...DEFAULT_LABELS, ...(options.labels || {}) };
        this.previousScrollHeight = transcript.scrollHeight;
    }

    attach(): void {
        this.box.scrollToBottom();
        this.previousScrollHeight = this.transcript.scrollHeight;
        this.lastScrollTop = this.transcript.scrollTop;
        this.updateIndicator();
        this.emitFollowState();
        this.transcript.addEventListener('scroll', this.onScroll);
        const view = this.transcript.ownerDocument?.defaultView as (Window & typeof globalThis) | null | undefined;
        const Observer = view?.MutationObserver ?? (globalThis as { MutationObserver?: typeof MutationObserver }).MutationObserver;
        if (Observer) {
            this.observer = new Observer(() => this.onContentGrew());
            this.observer.observe(this.transcript, { childList: true, subtree: true, characterData: true });
        }
    }

    detach(): void {
        this.transcript.removeEventListener('scroll', this.onScroll);
        this.observer?.disconnect();
        this.observer = null;
    }

    sync(): void {
        this.box.sync();
        this.previousScrollHeight = this.transcript.scrollHeight;
        this.lastScrollTop = this.transcript.scrollTop;
        this.updateIndicator();
        this.emitFollowState();
    }

    wheel(delta: number): boolean {
        const before = this.transcript.scrollTop;
        const moved = this.box.wheel(delta);
        // At the mounted window's edge the browser cannot scroll further, yet
        // more messages exist below: let the host extend the window.
        if (!moved && delta > 0 && this.box.atBottom) {
            if (this.options.onReachBottom) {
                if (this.options.onReachBottom()) {
                    this.updateIndicator();
                    return true;
                }
                this.updateIndicator();
                // The window now reaches the newest message: the host's follow
                // state changes even though the DOM follow state was already true.
                this.emitFollowState(true);
                return false;
            }
            this.updateIndicator();
            this.emitFollowState();
            return false;
        }
        if (this.transcript.scrollTop === before && !moved) {
            this.emitFollowState();
            return false;
        }
        this.updateIndicator();
        this.emitFollowState();
        return moved;
    }

    /** Page-scroll history by ~one viewport (PageUp/PageDown). */
    page(direction: 1 | -1): boolean {
        const height = Number(this.transcript.clientHeight) || 0;
        if (!height) {
            return false;
        }
        return this.wheel(direction * Math.max(1, Math.floor(height * 0.9)));
    }

    /**
     * Preserve the row the reader is looking at across a content change above
     * (page prepend or a window shift). The next DOM mutation restores its
     * viewport offset; without a measurable row the height delta is used.
     */
    notifyPrepend(): void {
        this.anchorReadingPosition();
    }

    /** True while a window/prepend change is waiting for its DOM mutation. */
    get anchorPending(): boolean {
        return this.prependPending;
    }

    /**
     * Capture the first visible content row before the host changes which
     * messages are mounted (adding rows above and dropping rows below).
     */
    anchorReadingPosition(): void {
        this.prependPending = true;
        this.pendingAnchor = this.captureReadingAnchor();
    }

    private captureReadingAnchor(): { id: string; offset: number } | null {
        const root = this.transcript.getBoundingClientRect?.();
        if (!root || !(root.height > 0)) {
            return null;
        }
        for (const node of readMessageRows(this.transcript)) {
            const id = node.getAttribute('data-message-id');
            const rect = node.getBoundingClientRect?.();
            if (id && rect && rect.height > 0 && rect.bottom > root.top + 1) {
                return { id, offset: rect.top - root.top };
            }
        }
        return null;
    }

    /** Called when the transcript content grows (new rows appended or prepended). */
    onContentGrew(): void {
        const wasAtBottom = this.box.atBottom;
        const previousHeight = this.previousScrollHeight;
        this.box.sync();
        const height = this.transcript.scrollHeight;
        if (this.prependPending) {
            if (height < previousHeight) {
                // The render drops the rows below the window before the
                // prepended rows land; keep the anchor for the growth phase.
                this.previousScrollHeight = height;
                this.updateIndicator();
                return;
            }
            this.prependPending = false;
            const anchor = this.pendingAnchor;
            this.pendingAnchor = null;
            if (wasAtBottom) {
                this.box.scrollToBottom();
            } else {
                // Rows are identified by message id: the renderer replaces the
                // mounted nodes, so the captured element is usually detached by
                // the time the new window is painted.
                const row = anchor ? findMessageRow(this.transcript, anchor.id) : null;
                const root = this.transcript.getBoundingClientRect();
                if (row && root && anchor) {
                    const rect = row.getBoundingClientRect();
                    const delta = rect.top - root.top - anchor.offset;
                    if (delta) {
                        this.transcript.scrollTop += delta;
                        this.box.sync();
                    }
                } else if (height > previousHeight) {
                    this.transcript.scrollTop += height - previousHeight;
                    this.box.sync();
                }
            }
        } else if (wasAtBottom) {
            this.box.scrollToBottom();
        } else {
            this.box.noteNewItems(1);
        }
        // Programmatic compensation must not read as user movement on the
        // scroll event the browser dispatches for it.
        this.lastScrollTop = this.transcript.scrollTop;
        this.previousScrollHeight = height;
        this.updateIndicator();
    }

    resumeFollow(): void {
        this.box.scrollToBottom();
        this.updateIndicator();
        this.emitFollowState();
    }

    /** Notify the host once per real follow-state change (scrolls emit often). */
    private emitFollowState(force = false): void {
        const following = this.box.atBottom;
        if (!force && following === this.lastFollowState) {
            return;
        }
        this.lastFollowState = following;
        this.options.onScrollStateChange?.(following);
    }

    get newItemCount(): number {
        return this.box.newItemCount;
    }

    get following(): boolean {
        return this.box.following;
    }

    get atTop(): boolean {
        return this.box.atTop;
    }

    private updateIndicator(): void {
        if (!this.indicator) {
            return;
        }
        const count = this.box.newItemCount;
        // Show the affordance whenever the reader is away from the bottom, even
        // before new rows arrive; a manual scroll-up must still offer a way back.
        const show = !this.box.following;
        this.indicator.style.display = show ? '' : 'none';
        if (show) {
            const label = count > 0
                ? `${this.labels.newMessages.replace('{count}', String(count))} · ${this.labels.jumpToBottom}`
                : this.labels.jumpToBottom;
            // Icon-only surface: the label is exposed on hover/focus and to
            // assistive technology instead of stretching the button.
            if (!this.indicator.querySelector('.tsdi-icon')) {
                this.indicator.textContent = '';
                this.indicator.appendChild(createIconElement(this.indicator.ownerDocument, 'arrow-down', { size: 'md' }));
            }
            this.indicator.setAttribute('data-label', label);
            this.indicator.setAttribute('aria-label', label);
            this.indicator.setAttribute('title', label);
        } else {
            this.indicator.removeAttribute('data-label');
        }
    }
}
