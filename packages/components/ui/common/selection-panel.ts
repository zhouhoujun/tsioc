import type { UiPlacement } from './overlay-placement';

/**
 * Shared behavior policy for non-modal selection panels.
 *
 * Select/autocomplete/tree-select panels all need the same contract: a
 * pointer-down outside the anchor/panel closes them, and Escape closes the
 * top panel without leaking to the composer. Hosts that can portal the panel
 * still own placement; this helper only binds dismissal.
 */
export interface SelectionPanelPolicy {
    /** Fixed/portaled panel positioning where the host supports it. */
    portal?: boolean;
    /** Preferred panel edge; `auto` keeps the component default. */
    placement?: 'auto' | UiPlacement;
    /** Dismiss on pointer-down outside anchor/panel. */
    outside?: boolean;
    /** Dismiss on Escape. */
    escape?: boolean;
    /** Prefer a rendered window for long option lists. */
    virtual?: boolean;
}

export const DEFAULT_SELECTION_PANEL_POLICY: Required<SelectionPanelPolicy> = {
    portal: false,
    placement: 'auto',
    outside: true,
    escape: true,
    virtual: false
};

function defined(value: SelectionPanelPolicy | null | undefined): Partial<SelectionPanelPolicy> {
    if (!value) {
        return {};
    }
    return Object.fromEntries(
        Object.entries(value).filter(([, item]) => item !== undefined)
    ) as Partial<SelectionPanelPolicy>;
}

export function resolveSelectionPanelPolicy(
    policy?: SelectionPanelPolicy | null,
    overrides?: SelectionPanelPolicy | null
): Required<SelectionPanelPolicy> {
    return { ...DEFAULT_SELECTION_PANEL_POLICY, ...defined(overrides), ...defined(policy) };
}

export type SelectionPanelCloseReason = 'outside' | 'escape';

export interface SelectionPanelOptions {
    /** Element that owns the panel (contains both trigger and popup). */
    anchor: any;
    /** Popup element, when it lives outside the anchor (portal). */
    panel?: any;
    close(reason?: SelectionPanelCloseReason): void;
    /** Defaults to true. */
    outside?: boolean;
    /** Defaults to true. */
    escape?: boolean;
}

export function bindSelectionPanel(
    doc: Document | null | undefined,
    options: SelectionPanelOptions
): () => void {
    if (!doc?.addEventListener || !options?.anchor || typeof options.close !== 'function') {
        return () => undefined;
    }
    const contains = (event: any): boolean => {
        const target = event?.target;
        return !!target && (options.anchor === target || options.anchor?.contains?.(target)
            || options.panel === target || options.panel?.contains?.(target));
    };
    const pointer = (event: any): void => {
        if (!contains(event)) {
            options.close('outside');
        }
    };
    const key = (event: any): void => {
        if (String(event?.key || '') !== 'Escape') {
            return;
        }
        event.preventDefault?.();
        event.stopPropagation?.();
        options.close('escape');
    };
    const outside = options.outside !== false;
    const escape = options.escape !== false;
    if (outside) {
        doc.addEventListener('pointerdown', pointer, true);
        doc.addEventListener('mousedown', pointer, true);
    }
    if (escape) {
        doc.addEventListener('keydown', key, true);
    }
    return () => {
        if (outside) {
            doc.removeEventListener?.('pointerdown', pointer, true);
            doc.removeEventListener?.('mousedown', pointer, true);
        }
        if (escape) {
            doc.removeEventListener?.('keydown', key, true);
        }
    };
}
