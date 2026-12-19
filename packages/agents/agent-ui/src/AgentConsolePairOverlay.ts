import { getDisplayWidth } from '@tsdi/components/ui/display-width';

/** The shared dialog shell fits content to 88 columns and reserves 6 for chrome. */
const PAIR_DIALOG_MAX_WIDTH = 88;
const PAIR_DIALOG_CHROME = 6;

export interface AgentConsolePairOverlayInput {
    /** Terminal QR rendered by the host; empty when the host cannot draw one. */
    qr?: string;
    /** One-time pairing links. */
    links: string[];
    /** Terminal columns; 0/undefined when the host cannot report them. */
    columns?: number;
    /** Dialog body rows available; 0/undefined when unbounded. */
    visibleLines?: number;
}

export interface AgentConsolePairOverlayLayout {
    lines: string[];
    /** Kept for compatibility; the QR is never dropped in favor of the link. */
    qrHidden: boolean;
}

/**
 * Rows available to the pairing body when the dialog uses the full screen
 * above the header. The pairing dialog omits its title/hint so both the QR and
 * the link share the complete content area.
 */
export function pairingOverlayBodyRows(rows?: number): number {
    const count = Math.floor(Number(rows) || 0);
    return count > 2 ? count - 2 : 0;
}

function splitQrRows(qr: string): string[] {
    return String(qr || '').replace(/\s+$/, '').split('\n').filter(line => line.length > 0);
}

/** Visual rows a long line occupies after the terminal wraps it at `width`. */
function wrappedRowCount(text: string, width: number): number {
    const contentWidth = Math.max(1, Math.floor(width));
    return Math.max(1, Math.ceil(getDisplayWidth(text) / contentWidth));
}

/**
 * Lay out the `/pair` overlay so both the QR and the link are always present.
 *
 * The link may wrap across rows. When the whole visual page fits, the QR comes
 * first followed by the links; otherwise the links lead and the QR follows so
 * neither side can be clipped away into a QR-only or link-only dialog.
 */
export function layoutAgentConsolePairOverlay(input: AgentConsolePairOverlayInput): AgentConsolePairOverlayLayout {
    const links = (Array.isArray(input.links) ? input.links : [])
        .map(link => String(link || '').trim())
        .filter(Boolean);
    const qrRows = splitQrRows(input.qr || '');
    if (!qrRows.length) {
        return { lines: links, qrHidden: false };
    }
    const columns = Math.floor(Number(input.columns) || 0);
    const page = Math.floor(Number(input.visibleLines) || 0);
    const contentWidth = Math.max(
        8,
        Math.min(PAIR_DIALOG_MAX_WIDTH, columns || PAIR_DIALOG_MAX_WIDTH) - PAIR_DIALOG_CHROME
    );
    const qrRowsVisual = qrRows.reduce((sum, row) => sum + wrappedRowCount(row, contentWidth), 0);
    const linkRowsVisual = links.reduce((sum, link) => sum + wrappedRowCount(link, contentWidth), 0);
    const fitsOnePage = page > 0 && qrRowsVisual + linkRowsVisual <= page;
    return {
        lines: fitsOnePage ? [...qrRows, ...links] : [...links, ...qrRows],
        qrHidden: false
    };
}
