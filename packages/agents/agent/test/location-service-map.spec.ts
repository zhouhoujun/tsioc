import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { AgentModule } from '../src/agent.module';
import { provideAgentOrm } from '../src/orm.module';
import { LocalToolRegistry } from '../src/tools/LocalToolRegistry';
import { MemoryStore } from '../src/memory/MemoryStore';
import { SessionStore } from '../src/memory/SessionStore';
import { ToolActivationStore } from '../src/tools/ToolActivationStore';
import { AgentTool } from '../src/tools/AgentTool';
import { LocationServiceMap, normalizeLocationId } from '../src/location/LocationServiceMap';

class EnvironmentProbeTool implements AgentTool {
    name = 'env_probe';
    description = 'return the tool environment';
    inputSchema = { type: 'object' };
    source = 'local' as const;
    async invoke(_input: any, context: any): Promise<any> {
        return { kind: context.environment?.kind, root: context.environment?.root };
    }
}

@Suite('location service map')
export class LocationServiceMapTest {
    @Test('normalizes workspace ids and resolves environments')
    mapBasics() {
        const map = new LocationServiceMap();
        map.set({ id: '', workspace: '/tmp/work/', environment: { kind: 'local', root: '/tmp/work' } as any });
        expect(map.get('/tmp/work')?.workspace).toEqual('/tmp/work');
        expect(map.environmentFor('/tmp/work')?.root).toEqual('/tmp/work');
        expect(normalizeLocationId('/')).toEqual('/');
        expect(map.remove('/tmp/work')).toEqual(true);
        expect(map.list()).toEqual([]);
    }

    @Test('tool registry resolves the environment per call')
    async perCallEnvironment() {
        const ctx = await Application.run(AgentModule, {
            providers: provideAgentOrm({ type: 'sqljs' as any, autoLoadEntities: false as any, synchronize: true, autoSave: false, entities: [] } as any)
        });
        try {
            const registry = new LocalToolRegistry(
                [new EnvironmentProbeTool()],
                ctx.get(MemoryStore),
                ctx.get(SessionStore),
                ctx.get(ToolActivationStore)
            );
            registry.useEnvironment({ kind: 'local', root: '/static' } as any);
            registry.useEnvironmentResolver((_sessionId, workspace) => workspace === '/remote'
                ? { kind: 'remote', root: '/remote' } as any
                : undefined);
            await ctx.get(ToolActivationStore).activate('s1', 'env_probe');
            expect(await registry.invoke('env_probe', {}, 's1', undefined, '/remote')).toEqual({ kind: 'remote', root: '/remote' });
            expect(await registry.invoke('env_probe', {}, 's1', undefined, '/other')).toEqual({ kind: 'local', root: '/static' });
        } finally {
            await ctx.close();
        }
    }
}
