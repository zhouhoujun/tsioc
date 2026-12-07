export interface AgentWebConnection {
    baseUrl: string;
    token?: string;
}

export interface AgentWebRequestOptions {
    signal?: AbortSignal;
    timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 30_000;
let requestId = 0;

/** JSON-RPC for browser workbench chrome and data services. */
export async function requestAgentWebRpc<T = any>(
    connection: AgentWebConnection,
    method: string,
    params: Record<string, unknown> = {},
    options: AgentWebRequestOptions = {}
): Promise<T> {
    const controller = new AbortController();
    const signal = options.signal;
    const abort = () => controller.abort(signal?.reason);
    if (signal?.aborted) {
        throw signal.reason ?? new DOMException('Request aborted', 'AbortError');
    }
    signal?.addEventListener('abort', abort, { once: true });
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timer = timeoutMs > 0 ? setTimeout(() => {
        controller.abort(new DOMException('HTTP request timeout', 'TimeoutError'));
    }, timeoutMs) : undefined;

    try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (connection.token) headers.Authorization = `Bearer ${connection.token}`;
        const response = await fetch(`${connection.baseUrl.replace(/\/+$/, '')}/rpc`, {
            method: 'POST',
            headers,
            body: JSON.stringify({ jsonrpc: '2.0', id: ++requestId, method, params }),
            signal: controller.signal
        });
        const payload = await response.json().catch(error => {
            if (controller.signal.aborted || response.ok) throw error;
            return undefined;
        });
        if (controller.signal.aborted) {
            throw controller.signal.reason ?? new DOMException('Request aborted', 'AbortError');
        }
        if (!response.ok || payload?.error) {
            const message = typeof payload?.error === 'string' ? payload.error : payload?.error?.message;
            throw new Error(message || `HTTP ${response.status}`);
        }
        return payload?.result;
    } catch (error) {
        if (controller.signal.aborted) throw controller.signal.reason ?? error;
        throw error;
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', abort);
    }
}
