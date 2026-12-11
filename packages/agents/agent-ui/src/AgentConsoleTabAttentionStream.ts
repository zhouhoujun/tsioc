import { decodeSseFrame, parseSseFrames, resolveFetch, type AgentConsoleRemoteEventBridgeOptions } from './AgentConsoleRemoteEventProtocol';
import { applyAgentConsoleTabAttention, type AgentConsoleTabAttention } from './AgentConsoleTabAttention';

interface AttentionHost {
    sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined>;
}

/** One filtered Gateway connection for the open tabs, independent of the active transcript. */
export class AgentConsoleTabAttentionStream {
    private connection?: AbortController;
    private key = '';
    private readonly openedAt = new Map<string, number>();
    private readonly seen = new Set<string>();
    private readonly fetch: typeof fetch;

    constructor(private readonly options: AgentConsoleRemoteEventBridgeOptions,
        private readonly host: AttentionHost, private readonly activeId: () => string,
        private readonly onEvent?: (event: { sessionId?: string; type?: string }) => void) {
        this.fetch = resolveFetch(options);
    }

    watch(ids: readonly string[]): void {
        const selected = [...new Set(ids.filter(Boolean))].slice(0, 64).sort();
        const key = JSON.stringify(selected);
        if (key === this.key) return;
        this.dispose();
        this.key = key;
        if (!selected.length) return;
        for (const id of selected) if (!this.openedAt.has(id)) this.openedAt.set(id, Date.now());
        this.connection = new AbortController();
        void this.connect(selected, this.connection.signal);
    }

    dispose(): void {
        this.connection?.abort();
        this.key = '';
    }

    private async connect(ids: string[], signal: AbortSignal): Promise<void> {
        const params = new URLSearchParams({ attention: '1' });
        for (const id of ids) params.append('sessionId', id);
        const headers: Record<string, string> = {};
        if (this.options.token) headers.Authorization = `Bearer ${this.options.token}`;
        while (!signal.aborted) {
            try {
                const response = await this.fetch(`${this.options.baseUrl.replace(/\/+$/, '')}/api/events?${params}`, { headers, signal });
                if (response.status === 400 || response.status === 401 || response.status === 403) return;
                if (!response.ok || !response.body) throw new Error(`Attention stream HTTP ${response.status}`);
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                try {
                    while (!signal.aborted) {
                        const { done, value } = await reader.read();
                        if (done || signal.aborted) break;
                        const { frames, rest } = parseSseFrames(buffer + decoder.decode(value, { stream: true }));
                        buffer = rest;
                        for (const frame of frames) {
                            const event = decodeSseFrame(frame);
                            if (!event?.sessionId || !ids.includes(event.sessionId) || event.timestamp == null || !event.id || this.seen.has(event.id)) continue;
                            this.seen.add(event.id);
                            if (this.seen.size > 1024) this.seen.delete(this.seen.values().next().value!);
                            applyAgentConsoleTabAttention(this.host, event.sessionId,
                                { type: event.type, approvalId: event.data?.approvalId, hasPending: event.data?.hasPending },
                                event.timestamp <= (this.openedAt.get(event.sessionId) || 0) || event.sessionId === this.activeId());
                            this.onEvent?.({ sessionId: event.sessionId, type: event.type });
                        }
                    }
                } finally {
                    await reader.cancel().catch(() => undefined);
                    reader.releaseLock();
                }
            } catch {
                // A transient connection failure does not change session state.
            }
            if (signal.aborted) return;
            await new Promise<void>(resolve => {
                const done = () => { clearTimeout(timer); signal.removeEventListener('abort', done); resolve(); };
                const timer = setTimeout(done, this.options.reconnectDelayMs ?? 3000);
                signal.addEventListener('abort', done, { once: true });
            });
        }
    }
}
