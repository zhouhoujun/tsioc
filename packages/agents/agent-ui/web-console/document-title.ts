/** App name used in the browser tab title (matches the static shell title). */
export const WEB_APP_TITLE = 'TSDI Agent';

/** Compose a routed page tab title (`Settings · TSDI Agent`). */
export function formatWebDocumentTitle(label: string): string {
    return `${label} · ${WEB_APP_TITLE}`;
}
