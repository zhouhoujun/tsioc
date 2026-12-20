import type { AgentWebSessionSummary } from '../web-console/session-catalog';

/**
 * Session menu clipboard actions.
 *
 * Mirrors opencode's SessionCopyMenu: the session id and project id are
 * always copyable, while the title is offered only when it is a real title
 * (not missing, the session id, or a generated fallback title).
 */
export type AgentWebSessionCopyKind = 'link' | 'session-id' | 'session-title' | 'project-id';

export type AgentWebSessionCopySource = Pick<AgentWebSessionSummary, 'id' | 'title' | 'projectId'>;

export interface AgentWebSessionCopyItem {
    id: AgentWebSessionCopyKind;
    label: string;
    toast: string;
    value: string;
}

export interface AgentWebClipboardEnvironment {
    clipboard?: { writeText?(text: string): Promise<void> } | null;
    document?: Document | null;
}

/** Browser-safe clipboard write: async Clipboard API first, selection copy fallback. */
export async function writeAgentWebClipboard(
    text: string,
    environment: AgentWebClipboardEnvironment = defaultClipboardEnvironment()
): Promise<boolean> {
    const value = String(text ?? '');
    const clipboard = environment.clipboard;
    if (clipboard?.writeText) {
        try {
            await clipboard.writeText(value);
            return true;
        } catch {
            // Fall through to the selection copy path (insecure host / denied permission).
        }
    }
    const doc = environment.document;
    if (!doc?.body || typeof doc.createElement !== 'function') {
        return false;
    }
    let area: HTMLTextAreaElement | undefined;
    try {
        area = doc.createElement('textarea');
        area.value = value;
        area.setAttribute('readonly', '');
        area.className = 'agent-web-clipboard-fallback';
        area.style.position = 'fixed';
        area.style.left = '-9999px';
        area.style.top = '-9999px';
        area.style.width = '1px';
        area.style.height = '1px';
        area.style.opacity = '0';
        doc.body.appendChild(area);
        if (typeof area.select === 'function') {
            area.select();
        }
        return typeof doc.execCommand === 'function' ? doc.execCommand('copy') : false;
    } catch {
        return false;
    } finally {
        area?.remove?.();
    }
}

function defaultClipboardEnvironment(): AgentWebClipboardEnvironment {
    const scope = globalThis as {
        navigator?: { clipboard?: { writeText?(text: string): Promise<void> } };
        document?: Document;
    };
    try {
        return { clipboard: scope.navigator?.clipboard, document: scope.document };
    } catch {
        return { document: scope.document };
    }
}

const FALLBACK_TITLE = /^(New session|Child session) - \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** A session title is copyable only when it is not empty, its id, or a generated fallback. */
export function copyableAgentWebSessionTitle(source: Pick<AgentWebSessionSummary, 'id' | 'title'> | null | undefined): string {
    const title = String(source?.title || '').trim();
    const id = String(source?.id || '').trim();
    if (!title || title === id || FALLBACK_TITLE.test(title)) {
        return '';
    }
    return title;
}

export function buildAgentWebSessionCopyItems(
    session: AgentWebSessionCopySource | null | undefined,
    text: (key: string) => string,
    href = ''
): AgentWebSessionCopyItem[] {
    const items: AgentWebSessionCopyItem[] = [];
    const link = String(href || '').trim();
    if (link) {
        items.push({ id: 'link', label: text('copyLink'), toast: text('copiedLink'), value: link });
    }
    const id = String(session?.id || '').trim();
    if (id) {
        items.push({ id: 'session-id', label: text('copySessionId'), toast: text('copiedSessionId'), value: id });
    }
    const title = copyableAgentWebSessionTitle(session);
    if (title) {
        items.push({ id: 'session-title', label: text('copySessionTitle'), toast: text('copiedSessionTitle'), value: title });
    }
    const projectId = String(session?.projectId || '').trim();
    if (projectId) {
        items.push({ id: 'project-id', label: text('copyProjectId'), toast: text('copiedProjectId'), value: projectId });
    }
    return items;
}

export interface AgentWebSessionCopyHost {
    sessionMenuOpen: boolean;
    webText(key: string, params?: Record<string, unknown>): string;
    showToast(message: string): void;
}

export async function copyAgentWebSessionItem(
    host: AgentWebSessionCopyHost,
    item: AgentWebSessionCopyItem,
    environment?: AgentWebClipboardEnvironment
): Promise<boolean> {
    host.sessionMenuOpen = false;
    const copied = await writeAgentWebClipboard(item.value, environment);
    host.showToast(copied ? item.toast : host.webText('copyFailed', { value: item.value }));
    return copied;
}
