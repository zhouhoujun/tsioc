/** App name used in the browser tab title (matches the static shell title). */
export const AGENT_WEB_APP_TITLE = 'TSDI Agent';

/** Compose a routed page tab title (`Settings · TSDI Agent`). */
export function formatAgentWebDocumentTitle(label: string): string {
    return `${label} · ${AGENT_WEB_APP_TITLE}`;
}
