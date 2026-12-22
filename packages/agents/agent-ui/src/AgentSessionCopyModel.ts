/** Session menu clipboard items: pure projection shared by Web and console hosts. */
export type AgentWebSessionCopyKind = 'link' | 'session-id' | 'session-title' | 'project-id';

export interface AgentWebSessionCopySource {
    id: string;
    title?: string;
    projectId: string;
}

export interface AgentWebSessionCopyItem {
    id: AgentWebSessionCopyKind;
    label: string;
    toast: string;
    value: string;
}

const FALLBACK_TITLE = /^(New session|Child session) - \d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

/** A session title is copyable only when it is not empty, its id, or a generated fallback. */
export function copyableAgentWebSessionTitle(source: Pick<AgentWebSessionCopySource, 'id' | 'title'> | null | undefined): string {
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
