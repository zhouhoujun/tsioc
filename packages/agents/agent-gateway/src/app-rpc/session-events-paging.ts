/** Minimal event source needed to page a full session event log. */
export interface SessionEventSource {
    listSessionEvents(sessionId: string, afterId?: number, limit?: number): Promise<Array<{ id: number }>>;
}

/**
 * Read every event for a session by paging on `afterId`. Replay/verify must not
 * silently stop at the first page for long sessions; the hard cap only guards
 * against runaway logs.
 */
export async function listAllSessionEvents(
    source: SessionEventSource,
    sessionId: string,
    pageSize = 1000,
    maxEvents = 50000
): Promise<any[]> {
    const size = Math.max(1, Math.floor(Number(pageSize) || 1000));
    const cap = Math.max(size, Math.floor(Number(maxEvents) || 50000));
    const events: any[] = [];
    let afterId = 0;
    while (events.length < cap) {
        const page = await source.listSessionEvents(sessionId, afterId, Math.min(size, cap - events.length));
        if (!page?.length) {
            break;
        }
        events.push(...page);
        const lastId = Number(page[page.length - 1]?.id) || 0;
        if (lastId <= afterId) {
            break;
        }
        afterId = lastId;
        if (page.length < size) {
            break;
        }
    }
    return events;
}
