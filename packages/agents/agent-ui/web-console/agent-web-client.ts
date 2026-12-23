import { Observable } from 'rxjs';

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

async function performAgentWebRpc(
    connection: AgentWebConnection,
    method: string,
    params: Record<string, unknown>,
    controller: AbortController
): Promise<any> {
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
    }
}

function startRequestTimer(controller: AbortController, options: AgentWebRequestOptions): () => void {
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    if (!(timeoutMs > 0)) {
        return () => undefined;
    }
    const timer = setTimeout(() => {
        controller.abort(new DOMException('HTTP request timeout', 'TimeoutError'));
    }, timeoutMs);
    return () => clearTimeout(timer);
}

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
    const clearTimer = startRequestTimer(controller, options);

    try {
        return await performAgentWebRpc(connection, method, params, controller);
    } finally {
        clearTimer();
        signal?.removeEventListener('abort', abort);
    }
}

/**
 * Cold Observable wrapper around the unary JSON-RPC endpoint. Subscribing
 * performs one request; unsubscribing aborts the in-flight request. Use it as
 * a reactive state source instead of copying RPC results into local fields.
 */
export function observeAgentWebRpc<T = any>(
    connection: AgentWebConnection,
    method: string,
    params: Record<string, unknown> = {},
    options: AgentWebRequestOptions = {}
): Observable<T> {
    return new Observable<T>(subscriber => {
        const controller = new AbortController();
        const signal = options.signal;
        const abort = () => controller.abort(signal?.reason);
        if (signal?.aborted) {
            subscriber.error(signal.reason ?? new DOMException('Request aborted', 'AbortError'));
            return;
        }
        signal?.addEventListener('abort', abort, { once: true });
        const clearTimer = startRequestTimer(controller, options);
        let active = true;
        let cleaned = false;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            clearTimer();
            signal?.removeEventListener('abort', abort);
        };
        performAgentWebRpc(connection, method, params, controller).then(result => {
            if (!active) return;
            active = false;
            cleanup();
            subscriber.next(result as T);
            subscriber.complete();
        }, error => {
            if (!active) return;
            active = false;
            cleanup();
            subscriber.error(error);
        });
        return () => {
            if (!active) return;
            active = false;
            cleanup();
            if (!controller.signal.aborted) {
                controller.abort(new DOMException('Request aborted', 'AbortError'));
            }
        };
    });
}
