import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { promoteInboxSteers } from '../src/runtime/SessionInboxPromotion';

function store(items: Array<{ kind: string; payload: any }>) {
    const appended: string[] = [];
    return {
        items,
        appended,
        async takeInboxItem(_sessionId: string, kind: string) {
            const index = items.findIndex(item => item.kind === kind);
            if (index < 0) return undefined;
            return items.splice(index, 1)[0];
        },
        async append(_sessionId: string, message: any) {
            appended.push(message.content);
            return { messages: [] };
        }
    } as any;
}

const createMessage = (role: any, content: string, metadata?: Record<string, any>) => ({
    id: `m-${content}`,
    role,
    content,
    createdAt: 1,
    metadata
});

@Suite('session inbox promotion')
export class SessionInboxPromotionTest {
    @Test('promotes queued steers in FIFO order and leaves other kinds queued')
    async promotesInOrder() {
        const sessions = store([
            { kind: 'steer', payload: { input: 'first' } },
            { kind: 'queued', payload: { input: 'later' } },
            { kind: 'steer', payload: { input: 'second' } }
        ]);
        const promoted = await promoteInboxSteers(sessions, 's1', createMessage);
        expect(promoted).toEqual(2);
        expect(sessions.appended).toEqual(['first', 'second']);
        expect(sessions.items.map((item: any) => item.payload.input)).toEqual(['later']);
    }

    @Test('respects the per-step promotion limit')
    async respectsLimit() {
        const sessions = store([
            { kind: 'steer', payload: { input: 'a' } },
            { kind: 'steer', payload: { input: 'b' } },
            { kind: 'steer', payload: { input: 'c' } }
        ]);
        const promoted = await promoteInboxSteers(sessions, 's1', createMessage, 2);
        expect(promoted).toEqual(2);
        expect(sessions.appended).toEqual(['a', 'b']);
        expect(sessions.items.length).toEqual(1);
    }

    @Test('skips blank steer payloads')
    async ignoresBlank() {
        const sessions = store([{ kind: 'steer', payload: { input: '   ' } }]);
        const promoted = await promoteInboxSteers(sessions, 's1', createMessage);
        expect(promoted).toEqual(0);
        expect(sessions.appended).toEqual([]);
    }
}
