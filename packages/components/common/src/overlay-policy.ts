/**
 * Shared overlay behavior switches. Components keep their existing individual
 * attributes; a host can pass one policy object to configure portal, outside
 * dismissal, focus and scroll behavior consistently across overlay variants.
 */
export interface OverlayPolicy {
    /** Move/position the panel outside clipping ancestors (DOM adapters). */
    portal?: boolean;
    /** Render a backdrop and inert the page behind the panel. */
    backdrop?: boolean;
    /** Inert sibling layers along the panel's ancestor chain. */
    inert?: boolean;
    /** Dismiss on pointer-down outside the panel/anchor. */
    outside?: boolean;
    /** Lock document scrolling while the overlay is open. */
    scrollLock?: boolean;
    /** Trap Tab focus inside the panel. */
    focusTrap?: boolean;
    /** Restore focus to the previous element when the overlay closes. */
    restoreFocus?: boolean;
    /** Run an exit animation when supported; terminal hosts stay immediate. */
    exitMotion?: boolean;
}

export const DEFAULT_OVERLAY_POLICY: Required<OverlayPolicy> = {
    portal: false,
    backdrop: true,
    inert: true,
    outside: false,
    scrollLock: true,
    focusTrap: true,
    restoreFocus: true,
    exitMotion: false
};

function defined(value: OverlayPolicy | null | undefined): Partial<OverlayPolicy> {
    if (!value) {
        return {};
    }
    return Object.fromEntries(
        Object.entries(value).filter(([, item]) => item !== undefined)
    ) as Partial<OverlayPolicy>;
}

/** Run a CSS exit animation when the host supports it; JSDOM/TUI close immediately. */
export function runOverlayExit(panel: any, done: () => void): void {
    const view = panel?.ownerDocument?.defaultView;
    const supportsAnimations = typeof panel?.getAnimations === 'function';
    const reduce = view?.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
    if (!panel || !view || !supportsAnimations || reduce) {
        done();
        return;
    }
    let finished = false;
    const finish = () => {
        if (finished) {
            return;
        }
        finished = true;
        panel.removeEventListener?.('animationend', finish);
        panel.classList?.remove('is-closing');
        done();
    };
    panel.addEventListener?.('animationend', finish);
    panel.classList?.add('is-closing');
    if (panel.getAnimations().length === 0) {
        finish();
    }
}

/** Merge a host policy over component defaults; defined policy values win. */
export function resolveOverlayPolicy(
    policy?: OverlayPolicy | null,
    overrides?: OverlayPolicy | null
): Required<OverlayPolicy> {
    return { ...DEFAULT_OVERLAY_POLICY, ...defined(overrides), ...defined(policy) };
}
