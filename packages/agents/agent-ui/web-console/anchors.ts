import { DomOverlayAnchors } from '@tsdi/components/html';

/**
 * Browser chrome anchors: the jump-to-bottom indicator plus the measured
 * composer/footer anchor used by menus and dialogs.
 *
 * Measuring the first `[renderregion="footer"]` is wrong in the web host: the
 * status/session panels are hidden, so the footer variable stays at its
 * fallback and floating overlays cover the input. Always measure the visible
 * composer panel instead.
 */
export function createWebOverlayAnchors(
    doc: Document,
    mount: HTMLElement,
    root: Element | null | undefined
): { indicator: HTMLButtonElement; anchors: DomOverlayAnchors } {
    const indicator = doc.createElement('button');
    indicator.className = 'console-new-messages';
    indicator.type = 'button';
    indicator.style.display = 'none';
    indicator.setAttribute('aria-live', 'polite');
    mount.appendChild(indicator);
    const anchors = new DomOverlayAnchors({
        document: doc,
        container: mount,
        footer: (root?.querySelector?.('.console-input-panel') as HTMLElement | null)
            ?? (root?.querySelector?.('[renderregion="footer"]') as HTMLElement | null),
        composer: (root?.querySelector?.('.input-shell') as HTMLElement | null)
            ?? (root?.querySelector?.('textarea.agent-input') as HTMLElement | null),
        indicator,
        footerVariable: '--agent-web-footer-height'
    });
    anchors.attach();
    return { indicator, anchors };
}
