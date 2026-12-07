import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { EventHandler } from '../src/api/EventHandler';

function createHandler() {
    const owners = { isAuthorized: async () => true } as any;
    return new EventHandler(owners);
}

function connect(handler: EventHandler, lastEventId?: string, url = '/api/events?sessionId=s1') {
    const writes: string[] = [];
    const res = {
        writeHead: () => res,
        write: (chunk: any) => { writes.push(String(chunk)); return true; },
        on: () => undefined,
        end: () => undefined
    } as any;
    const req = {
        url,
        headers: lastEventId ? { 'last-event-id': lastEventId } : {}
    } as any;
    const route = handler.getRoutes().find(item => item.path === '/api/events')!;
    return { writes, run: () => route.handler(req, res, {}) };
}

@Suite('gateway SSE reconnect replay')
export class GatewaySseReplayTest {
    @Test('replays events after Last-Event-ID and stamps live ids')
    async replay() {
        const handler = createHandler();
        handler.onTurnStarted({ sessionId: 's1', input: 'one' } as any);
        handler.onTurnStarted({ sessionId: 's1', input: 'two' } as any);
        const events = handler.getHistory('s1').events;
        expect(events.length).toEqual(2);

        const first = connect(handler, events[0].id);
        await first.run();
        const replayed = first.writes.join('');
        expect(replayed).toContain(`id: ${events[1].id}`);
        expect(replayed).not.toContain(`id: ${events[0].id}`);
        expect(replayed).toContain('event: turn_started');

        // Live broadcasts carry the record id so a later reconnect can resume.
        handler.onTurnStarted({ sessionId: 's1', input: 'three' } as any);
        const latest = handler.getHistory('s1').events[events.length];
        expect(first.writes.join('')).toContain(`id: ${latest.id}`);
    }

    @Test('connects without replay when no Last-Event-ID is sent')
    async freshConnection() {
        const handler = createHandler();
        handler.onTurnStarted({ sessionId: 's1', input: 'one' } as any);
        const connection = connect(handler);
        await connection.run();
        const text = connection.writes.join('');
        expect(text).toContain('event: connected');
        expect(text).not.toContain('event: turn_started');
    }

    @Test('attention replay and live updates are scoped to authorized session IDs without turn content')
    async attention() {
        const handler = new EventHandler({ isAuthorized: async (id: string) => id !== 'private' } as any);
        handler.onTurnStarted({ sessionId: 's1', input: 'private prompt text' } as any);
        handler.onTurnStarted({ sessionId: 's3', input: 'other turn' } as any);
        const denied = connect(handler, undefined, '/api/events?attention=1&sessionId=s1&sessionId=private');
        await denied.run();
        expect(denied.writes).toEqual([]);
        const connection = connect(handler, undefined, '/api/events?attention=1&sessionId=s1&sessionId=s2');
        await connection.run();
        handler.questionAnswered('s2');
        const text = connection.writes.join('');
        expect(text).toContain('event: turn_started');
        expect(text).toContain('event: question_answered');
        expect(text).not.toContain('private prompt text');
        expect(text).not.toContain('"s3"');
    }
}
