import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { HookController } from '../src/runtime/HookController';

function controller(seen: Array<[string, any]>) {
    const manager = {
        hasHooks: (stage: string) => stage === 'provider.use' || stage === 'retry',
        run: async (stage: string, context: any) => {
            seen.push([stage, context]);
            return { entries: [], results: [] };
        }
    };
    return new HookController({
        hookManager: manager as any,
        sessions: { append: async () => undefined } as any,
        signal: () => undefined,
        workspace: async () => '/tmp/ws',
        createMessage: (role: any, content: string, metadata?: Record<string, any>) => ({ role, content, metadata } as any)
    });
}

@Suite('hook controller typed stages')
export class HookControllerTest {
    @Test('provider.use observes the selected provider/model without mutating the request')
    async providerUse() {
        const seen: Array<[string, any]> = [];
        await controller(seen).runProvider('s1', { provider: 'openai', model: 'gpt-test', profile: 'fast', tools: 3 });
        expect(seen.length).toEqual(1);
        expect(seen[0][0]).toEqual('provider.use');
        expect(seen[0][1]).toMatchObject({
            sessionId: 's1',
            workspace: '/tmp/ws',
            stage: 'provider.use',
            model: { provider: 'openai', model: 'gpt-test', profile: 'fast', tools: 3 }
        });
    }

    @Test('retry observes empty-response retries')
    async retryStage() {
        const seen: Array<[string, any]> = [];
        await controller(seen).runRetry('s1', { kind: 'empty-response', attempt: 2, max: 3 });
        expect(seen[0][0]).toEqual('retry');
        expect(seen[0][1].retry).toEqual({ kind: 'empty-response', attempt: 2, max: 3 });
    }
}
