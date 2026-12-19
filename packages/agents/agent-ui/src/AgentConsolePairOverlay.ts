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
    /** Dialog body rows available without scrolling; 0/undefined when unbounded. */
    visibleLines?: number;
    /** Hint appended when the QR is hidden; supplied already localized. */
    qrHiddenHint?: string;
}

export interface AgentConsolePairOverlayLayout {
    lines: string[];
    /** The QR was dropped because the window cannot show it completely. */
    qrHidden: boolean;
}

function splitQrRows(qr: string): string[] {
    return String(qr || '').replace(/\s+$/, '').split('\n').filter(line => line.length > 0);
}

/** Visual rows a long link occupies after the terminal wraps it at `width`. */
function wrappedRowCount(text: string, width: number): number {
    const contentWidth = Math.max(1, Math.floor(width));
    return Math.max(1, Math.ceil(getDisplayWidth(text) / contentWidth));
}

/**
 * Lay out the `/pair` overlay so a resized window never hides the link.
 *
 * A QR only scans when every row is visible at its natural width, so it is
 * dropped (with a hint) when the terminal is too narrow or too short. Links
 * come first when the QR cannot share the page (accounting for link wrapping),
 * because the link is the only usable fallback and the compositor clips the
 * bottom of an oversized dialog.
 */
export function layoutAgentConsolePairOverlay(input: AgentConsolePairOverlayInput): AgentConsolePairOverlayLayout {
    const links = (Array.isArray(input.links) ? input.links : [])
        .map(link => String(link || '').trim())
        .filter(Boolean);
    const qrRows = splitQrRows(input.qr || '');
    const columns = Math.floor(Number(input.columns) || 0);
    const page = Math.floor(Number(input.visibleLines) || 0);
    const contentWidth = Math.max(
        8,
        Math.min(PAIR_DIALOG_MAX_WIDTH, columns || PAIR_DIALOG_MAX_WIDTH) - PAIR_DIALOG_CHROME
    );
    const linksWithHint = () => input.qrHiddenHint ? [...links, String(input.qrHiddenHint)] : links;
    if (!qrRows.length) {
        return { lines: linksWithHint(), qrHidden: false };
    }
    // Without measured columns/rows we cannot prove the QR will stay fully
    // visible; the link is the only safe fallback and must never be replaced
    // by a QR-only page.
    if (columns <= 0 || page <= 0) {
        return { lines: linksWithHint(), qrHidden: true };
    }
    const qrWidth = qrRows.reduce((max, row) => Math.max(max, getDisplayWidth(row)), 0);
    const tooWide = columns > 0 && qrWidth > contentWidth;
    const tooTall = page > 0 && qrRows.length > page;
    if (tooWide || tooTall) {
        return { lines: linksWithHint(), qrHidden: true };
    }
    // Links may wrap at narrow widths. Count their visual rows so a wrapped
    // link never lands below the fold behind a QR that claimed the whole page.
    const linkRows = links.reduce((sum, link) => sum + wrappedRowCount(link, contentWidth), 0);
    const fitsOnePage = page <= 0 || qrRows.length + linkRows <= page;
    return {
        lines: fitsOnePage ? [...qrRows, ...links] : [...links, ...qrRows],
        qrHidden: false
    };
}
