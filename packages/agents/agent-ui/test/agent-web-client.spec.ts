import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { firstValueFrom } from 'rxjs';
import { observeAgentWebRpc, requestAgentWebRpc } from '../web-console/agent-web-client';

const connection = { baseUrl: 'http://127.0.0.1:3100///', token: 'fixture' };

@Suite('web workbench RPC client')
export class AgentWebClientTest {
    @Test('uses a normalized endpoint and preserves gateway error messages')
    async gatewayErrors() {
        const original = globalThis.fetch;
        try {
            globalThis.fetch = async (url, init) => {
                expect(url).toBe('http://127.0.0.1:3100/rpc');
                expect(init?.headers).toMatchObject({ Authorization: 'Bearer fixture' });
                expect(JSON.parse(String(init?.body))).toMatchObject({ method: 'session.list', params: {} });
                return new Response(JSON.stringify({ error: { message: 'Workspace unavailable' } }));
            };
            await expect(requestAgentWebRpc(connection, 'session.list')).rejects.toThrow('Workspace unavailable');
            globalThis.fetch = async () => new Response('unavailable', { status: 503 });
            await expect(requestAgentWebRpc(connection, 'session.list')).rejects.toThrow('HTTP 503');
        } finally {
            globalThis.fetch = original;
        }
    }

    @Test('cancels response-body reads when the caller aborts or the deadline expires')
    async cancellation() {
        const original = globalThis.fetch;
        const caller = new AbortController();
        try {
            globalThis.fetch = async (_url, init) => new Response(new ReadableStream({
                start(stream) {
                    const signal = init!.signal!;
                    signal.addEventListener('abort', () => stream.error(signal.reason), { once: true });
                }
            }));
            const pending = requestAgentWebRpc(connection, 'workspace.search', {}, { signal: caller.signal });
            caller.abort();
            await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
            await expect(requestAgentWebRpc(connection, 'workspace.search', {}, { timeoutMs: 5 }))
                .rejects.toMatchObject({ name: 'TimeoutError' });
        } finally {
            globalThis.fetch = original;
        }
    }

    @Test('observable RPC runs cold, maps results and aborts fetch on unsubscribe')
    async observableRpc() {
        const original = globalThis.fetch;
        try {
            let calls = 0;
            globalThis.fetch = async () => {
                calls += 1;
                return new Response(JSON.stringify({ jsonrpc: '2.0', id: 1, result: { ok: true } }), { status: 200 });
            };
            const source = observeAgentWebRpc(connection, 'session.list');
            expect(calls).toBe(0);
            expect(await firstValueFrom(source)).toEqual({ ok: true });
            expect(calls).toBe(1);

            globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'Nope' } }), { status: 200 });
            await expect(firstValueFrom(observeAgentWebRpc(connection, 'session.list'))).rejects.toThrow('Nope');

            let aborted = false;
            globalThis.fetch = async (_url, init) => {
                return new Promise((_resolve, reject) => {
                    init!.signal!.addEventListener('abort', () => {
                        aborted = true;
                        reject(init!.signal!.reason);
                    }, { once: true });
                });
            };
            const subscription = observeAgentWebRpc(connection, 'workspace.search').subscribe();
            subscription.unsubscribe();
            expect(aborted).toBe(true);
        } finally {
            globalThis.fetch = original;
        }
    }
}
