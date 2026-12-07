import type { IncomingMessage, ServerResponse } from 'http';

/** Minimal record shape shared by SSE broadcasters. */
export interface GatewayEventStreamRecord {
    id: string;
    type: string;
    sessionId?: string;
    data?: any;
}

/** JSON stringify that survives bigint and circular payloads. */
export function stringifyGatewayEvent(value: any): string {
    const seen = new WeakSet<object>();
    return JSON.stringify(value, (_key, current) => {
        if (typeof current === 'bigint') {
            return current.toString();
        }
        if (current && typeof current === 'object') {
            if (seen.has(current)) {
                return '[circular]';
            }
            seen.add(current);
        }
        return current;
    });
}

/**
 * Server-Sent Events hub shared by gateway packages.
 *
 * Every frame carries `id:` so a reconnecting client can send
 * `Last-Event-ID` and receive the buffered events it missed (session-scoped);
 * the live stream then continues on the same response.
 */
export class GatewayEventStream<T extends GatewayEventStreamRecord = GatewayEventStreamRecord> {
    private readonly clients = new Map<string, Set<ServerResponse>>();

    connect(
        sessionId: string,
        req: Pick<IncomingMessage, 'headers'>,
        res: Pick<ServerResponse, 'write' | 'on'>,
        history: readonly T[]
    ): void {
        res.write(`event: connected\ndata: ${JSON.stringify({ sessionId })}\n\n`);
        this.connectMany([sessionId], req, res, history);
    }

    connectMany(sessionIds: readonly string[], req: Pick<IncomingMessage, 'headers'>,
        res: Pick<ServerResponse, 'write' | 'on'>, history: readonly T[], replayInitial = false): void {
        const headers = req.headers || {};
        const ids = new Set(sessionIds);
        const lastEventId = String(headers['last-event-id'] ?? headers['Last-Event-ID'] ?? '').trim();
        if (lastEventId || replayInitial) {
            const index = history.findIndex(record => record.id === lastEventId);
            for (const record of index >= 0 ? history.slice(index + 1) : replayInitial ? history : []) {
                if (!record.sessionId || !ids.has(record.sessionId)) {
                    continue;
                }
                try {
                    res.write(`${record.id ? `id: ${record.id}\n` : ''}event: ${record.type}\ndata: ${stringifyGatewayEvent(record)}\n\n`);
                } catch {
                    break;
                }
            }
        }
        for (const id of ids) {
            const clients = this.clients.get(id) ?? new Set<ServerResponse>();
            clients.add(res as ServerResponse);
            this.clients.set(id, clients);
        }
        res.on('close', () => {
            for (const id of ids) {
                const clients = this.clients.get(id);
                clients?.delete(res as ServerResponse);
                if (!clients?.size) this.clients.delete(id);
            }
        });
    }

    broadcast(sessionId: string, event: string, data: T): void {
        const eventId = data && typeof data === 'object' ? String((data as any).id || '').trim() : '';
        const payload = `${eventId ? `id: ${eventId}\n` : ''}event: ${event}\ndata: ${stringifyGatewayEvent(data)}\n\n`;
        const clients = this.clients.get(sessionId);
        if (!clients?.size) {
            return;
        }
        const dead: ServerResponse[] = [];
        for (const client of clients) {
            try {
                client.write(payload);
            } catch {
                dead.push(client);
            }
        }
        for (const client of dead) {
            clients.delete(client);
        }
        if (!clients.size) {
            this.clients.delete(sessionId);
        }
    }
}
