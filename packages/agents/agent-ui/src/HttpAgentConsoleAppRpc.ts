import { AgentConsoleAppRpc, AgentRpcRequestMeta, AgentPolicyConfig, defaultAgentOptions } from '@tsdi/agent';
import { Observable } from 'rxjs';
import { formatAgentUiNotice } from './agent-ui.i18n';

export interface HttpAgentConsoleAppRpcOptions {
    baseUrl: string;
    token?: string;
    timeoutMs?: number;
    policy?: AgentPolicyConfig;
    fetchImpl?: typeof fetch;
}

interface RpcEnvelope {
    jsonrpc: '2.0';
    id?: string | number | null;
    method?: string;
    params?: any;
    result?: any;
    error?: { code: number; message: string; data?: any };
    meta?: AgentRpcRequestMeta;
}

const DEFAULT_TIMEOUT_MS = 300_000;

function resolveFetch(options: HttpAgentConsoleAppRpcOptions): typeof fetch {
    const custom = options.fetchImpl;
    if (custom) {
        return custom;
    }
    const globalFetch = (globalThis as { fetch?: typeof fetch }).fetch;
    if (globalFetch) {
        // Browsers throw "Illegal invocation" when extracted window.fetch is
        // called with a detached receiver; bind it to the global object.
        return globalFetch.bind(globalThis) as typeof fetch;
    }
    return (() => {
        throw new Error(formatAgentUiNotice(undefined, 'fetchUnavailableHttpAppRpc'));
    }) as unknown as typeof fetch;
}

function buildHeaders(options: HttpAgentConsoleAppRpcOptions): Record<string, string> {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json'
    };
    if (options.token) {
        headers.Authorization = `Bearer ${options.token}`;
    }
    return headers;
}

function requestUrl(options: HttpAgentConsoleAppRpcOptions): string {
    const base = String(options.baseUrl || '').replace(/\/+$/, '');
    return `${base}/rpc`;
}

function streamUrl(options: HttpAgentConsoleAppRpcOptions): string {
    const base = String(options.baseUrl || '').trim().replace(/\/+$/, '');
    return `${base}/rpc/stream`;
}

function createTimeoutSignal(timeoutMs: number): { signal: AbortSignal | undefined; cancel: () => void } {
    if (!timeoutMs || timeoutMs <= 0 || typeof AbortController === 'undefined') {
        return { signal: undefined, cancel: () => undefined };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return {
        signal: controller.signal,
        cancel: () => clearTimeout(timer)
    };
}

function mergeAbortSignals(...signals: Array<AbortSignal | undefined>): { signal: AbortSignal | undefined; dispose: () => void } {
    const present = signals.filter((signal): signal is AbortSignal => !!signal);
    if (!present.length || typeof AbortController === 'undefined') {
        return { signal: undefined, dispose: () => undefined };
    }
    if (present.length === 1) {
        return { signal: present[0], dispose: () => undefined };
    }
    const controller = new AbortController();
    let cleanup: Array<() => void> = [];
    const forward = (signal: AbortSignal) => {
        if (signal.aborted) {
            controller.abort(signal.reason);
            return;
        }
        const listener = () => controller.abort(signal.reason);
        signal.addEventListener('abort', listener, { once: true });
        cleanup.push(() => signal.removeEventListener('abort', listener));
    };
    for (const signal of present) {
        forward(signal);
    }
    return {
        signal: controller.signal,
        dispose: () => {
            const current = cleanup;
            cleanup = [];
            for (const fn of current) {
                fn();
            }
        }
    };
}

async function parseJsonResponse(response: Response): Promise<any> {
    const text = await response.text();
    if (!text) {
        return undefined;
    }
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}

function buildRpcError(error: { code: number; message?: string; data?: any }): Error {
    const rpcError = new Error(error.message ?? `RPC error ${error.code}`);
    Object.assign(rpcError, { code: error.code, data: error.data });
    // `asModelFailure` reads top-level `modelFailure`, so lift it out of `data`.
    if (error.data?.modelFailure) {
        Object.assign(rpcError, { modelFailure: error.data.modelFailure });
    }
    // Overrides the built-in stack: local frames would point into this client
    // instead of the server throw site.
    if (typeof error.data?.stack === 'string' && error.data.stack) {
        Object.defineProperty(rpcError, 'stack', {
            value: error.data.stack,
            writable: true,
            configurable: true
        });
    }
    return rpcError;
}

function toRpcError(payload: RpcEnvelope | undefined): Error | undefined {
    return payload?.error ? buildRpcError(payload.error) : undefined;
}

/**
 * `AgentConsoleAppRpc` implementation backed by HTTP JSON-RPC.
 * Works in any fetch-capable environment (browser / node >= 18);
 * `stream` consumes the gateway's NDJSON `POST /rpc/stream` endpoint.
 */
export class HttpAgentConsoleAppRpc implements AgentConsoleAppRpc {
    protected options: HttpAgentConsoleAppRpcOptions;
    protected fetchImpl: typeof fetch;

    constructor(options: HttpAgentConsoleAppRpcOptions) {
        this.options = options;
        this.fetchImpl = resolveFetch(options);
    }

    get baseUrl(): string {
        return this.options.baseUrl;
    }

    setToken(token?: string): void {
        this.options = { ...this.options, token };
    }

    async request(method: string, params?: any, context?: any): Promise<any> {
        const timeout = Number(this.options.timeoutMs || context?.timeoutMs || this.options.policy?.limits?.rpcTimeoutMs || defaultAgentOptions.policy?.limits?.rpcTimeoutMs || DEFAULT_TIMEOUT_MS);
        const timeoutCtl = createTimeoutSignal(timeout);
        const merged = mergeAbortSignals(timeoutCtl.signal, context?.signal);
        try {
            const response = await this.fetchImpl(requestUrl(this.options), {
                method: 'POST',
                headers: buildHeaders(this.options),
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: this.nextRequestId(),
                    method,
                    params: params ?? {},
                    meta: context?.requestId || context?.sessionEpoch !== undefined ? { requestId: context.requestId, sessionEpoch: context.sessionEpoch } : undefined
                }),
                signal: merged.signal
            });
            if (!response.ok) {
                const detail = await parseJsonResponse(response);
                const message = typeof detail === 'object' && detail && 'error' in detail && typeof (detail as { error?: unknown }).error === 'string'
                    ? (detail as { error: string }).error
                    : `HTTP ${response.status}`;
                throw new Error(message);
            }
            const payload = await parseJsonResponse(response) as RpcEnvelope | undefined;
            const rpcError = toRpcError(payload);
            if (rpcError) {
                throw rpcError;
            }
            return payload?.result;
        } finally {
            timeoutCtl.cancel();
            merged.dispose();
        }
    }

    /**
     * Cold Observable form of {@link request}. The fetch starts on subscribe and
     * is aborted when the last subscriber unsubscribes.
     */
    request$(method: string, params?: any, context?: any): Observable<any> {
        return new Observable<any>(subscriber => {
            const controller = new AbortController();
            const external = context?.signal as AbortSignal | undefined;
            const forwardAbort = () => controller.abort(external?.reason);
            if (external?.aborted) {
                subscriber.error(external.reason ?? new DOMException('Request aborted', 'AbortError'));
                return;
            }
            let active = true;
            const cleanup = () => external?.removeEventListener?.('abort', forwardAbort);
            external?.addEventListener?.('abort', forwardAbort, { once: true });
            this.request(method, params, { ...(context || {}), signal: controller.signal }).then(result => {
                if (!active) return;
                active = false;
                cleanup();
                subscriber.next(result);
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

    async *stream(method: string, params?: any, context?: any): AsyncGenerator<any, void, void> {
        const timeout = Number(this.options.timeoutMs || context?.timeoutMs || this.options.policy?.limits?.rpcTimeoutMs || defaultAgentOptions.policy?.limits?.rpcTimeoutMs || DEFAULT_TIMEOUT_MS);
        const timeoutCtl = createTimeoutSignal(timeout);
        const merged = mergeAbortSignals(timeoutCtl.signal, context?.signal);
        try {
            const response = await this.fetchImpl(streamUrl(this.options), {
                method: 'POST',
                headers: buildHeaders(this.options),
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: this.nextRequestId(),
                    method,
                    params: params ?? {},
                    meta: context?.requestId || context?.sessionEpoch !== undefined ? { requestId: context.requestId, sessionEpoch: context.sessionEpoch } : undefined
                }),
                signal: merged.signal
            });
            if (!response.ok) {
                const detail = await parseJsonResponse(response);
                const message = typeof detail === 'object' && detail && 'error' in detail && typeof (detail as { error?: unknown }).error === 'string'
                    ? (detail as { error: string }).error
                    : `HTTP ${response.status}`;
                throw new Error(message);
            }
            const body = response.body as ReadableStream<Uint8Array> | null;
            if (!body) {
                return;
            }
            const reader = body.getReader();
            const decoder = new TextDecoder();
            let buffer = '';
            for (;;) {
                const { done, value } = await reader.read();
                if (done) {
                    break;
                }
                buffer += decoder.decode(value, { stream: true });
                let newlineIndex: number;
                while ((newlineIndex = buffer.indexOf('\n')) >= 0) {
                    const line = buffer.slice(0, newlineIndex).trim();
                    buffer = buffer.slice(newlineIndex + 1);
                    if (!line) {
                        continue;
                    }
                    const message = this.parseLine(line);
                    if (!message) {
                        continue;
                    }
                    if (message.error) {
                        throw buildRpcError(message.error);
                    }
                    if (message.method === 'run.turn_stream.chunk') {
                        const p = message.params ?? {};
                        // Forward the whole chunk: a field whitelist here
                        // silently dropped approval details (id/reason/input),
                        // backend `durationMs` and diagnostics, so the panel had
                        // to fall back to the composed `content` text.
                        yield {
                            ...p,
                            type: p.chunkType,
                            requestId: message.meta?.requestId ?? p.requestId,
                            sessionEpoch: message.meta?.sessionEpoch ?? p.sessionEpoch
                        };
                        continue;
                    }
                    if ('result' in message) {
                        yield {
                            type: 'done',
                            ...message.result,
                            requestId: message.meta?.requestId,
                            sessionEpoch: message.meta?.sessionEpoch
                        };
                    }
                }
            }
            const remainder = buffer.trim();
            if (remainder) {
                const message = this.parseLine(remainder);
                if (message?.error) {
                    throw buildRpcError(message.error);
                }
                if (message && 'result' in message) {
                    yield {
                        type: 'done',
                        ...message.result,
                        requestId: message.meta?.requestId,
                        sessionEpoch: message.meta?.sessionEpoch
                    };
                }
            }
        } finally {
            timeoutCtl.cancel();
            merged.dispose();
        }
    }

    protected nextRequestId(): number {
        return Date.now() + Math.floor(Math.random() * 100_000);
    }

    protected parseLine(line: string): RpcEnvelope | undefined {
        try {
            const parsed = JSON.parse(line);
            return parsed && typeof parsed === 'object' ? parsed as RpcEnvelope : undefined;
        } catch {
            return undefined;
        }
    }
}

export function createHttpAgentConsoleAppRpc(options: HttpAgentConsoleAppRpcOptions): AgentConsoleAppRpc {
    return new HttpAgentConsoleAppRpc(options);
}
