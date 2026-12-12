import expect = require('expect');
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { Application, DefaultModuleLoader, ModuleLoader } from '@tsdi/core';
import { Module } from '@tsdi/ioc';
import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentOrmModule } from '../src/orm.module';
import { AgentModelConfigEntity } from '../src/memory/entities-model-config';
import {
    AgentModelConfigStore,
    mergeStoredModelConfig,
    stripAgentModelSecrets
} from '../src/model/AgentModelConfigStore';
import { AgentModelConfigBootstrap } from '../src/model/AgentModelConfigBootstrap';

@Module({
    imports: [AgentOrmModule.withConnection({
        type: 'sqljs' as any,
        autoLoadEntities: false as any,
        synchronize: true,
        autoSave: false,
        entities: []
    } as any)],
    providers: [
        { provide: ModuleLoader, useValue: new DefaultModuleLoader() },
        AgentModelConfigStore
    ]
})
class ModelConfigStoreTestModule {
}

describe('DB-backed model config store', () => {
    it('persists non-secret provider/model/profiles/routes and strips API keys', async () => {
        const ctx = await Application.run(ModelConfigStoreTestModule);
        try {
            const store = ctx.get(AgentModelConfigStore) as AgentModelConfigStore;
            await store.save({
                provider: 'deepseek',
                model: 'deepseek-v4-flash',
                apiKey: 'sk-secret',
                defaultProfile: 'fast',
                profiles: {
                    fast: { provider: 'deepseek', model: 'flash', apiKey: 'sk-profile' }
                },
                routes: [{ name: 'heavy', profile: 'fast', provider: 'deepseek', apiKey: 'sk-route' }],
                complexityRouting: { simple: 'fast' }
            });
            const loaded = await store.load();
            expect(loaded?.provider).toEqual('deepseek');
            expect(loaded?.model).toEqual('deepseek-v4-flash');
            expect(loaded?.apiKey).toBeUndefined();
            expect(loaded?.profiles?.fast?.model).toEqual('flash');
            expect(loaded?.profiles?.fast?.apiKey).toBeUndefined();
            expect(loaded?.routes?.[0]?.name).toEqual('heavy');
            expect(loaded?.routes?.[0]?.apiKey).toBeUndefined();
            expect(loaded?.complexityRouting).toEqual({ simple: 'fast' });
        } finally {
            await ctx.close();
        }
    });

    it('falls back to undefined for a malformed row without blocking startup', async () => {
        const ctx = await Application.run(ModelConfigStoreTestModule);
        try {
            const adapter = ctx.get(TypeormAdapter) as TypeormAdapter;
            const repo = adapter.getRepository(AgentModelConfigEntity);
            await repo.save({ key: 'model', value: '{not json', updatedAt: Date.now() } as AgentModelConfigEntity);
            const store = ctx.get(AgentModelConfigStore) as AgentModelConfigStore;
            expect(await store.load()).toBeUndefined();
        } finally {
            await ctx.close();
        }
    });

    it('creates the model_config table through the migration path', async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-model-config-'));
        @Module({
            imports: [AgentOrmModule.withStorageRoot(root, 'agent.db')],
            providers: [
                { provide: ModuleLoader, useValue: new DefaultModuleLoader() },
                AgentModelConfigStore
            ]
        })
        class MigratedModelConfigModule { }
        const ctx = await Application.run(MigratedModelConfigModule);
        try {
            const store = ctx.get(AgentModelConfigStore) as AgentModelConfigStore;
            await store.save({ provider: 'openai', model: 'gpt-test' });
            const loaded = await store.load();
            expect(loaded).toMatchObject({ provider: 'openai', model: 'gpt-test' });
        } finally {
            await ctx.close();
            fs.rmSync(root, { recursive: true, force: true });
        }
    });

    it('merges DB-primary config over the settings seed and keeps restored credentials', () => {
        const merged = mergeStoredModelConfig(
            { provider: 'seed', model: 'seed-model', apiKey: 'sk-restored', apiKeyEnv: 'DEEPSEEK_API_KEY' },
            { provider: 'db', model: 'db-model', profiles: { fast: { model: 'fast' } } }
        );
        expect(merged.provider).toEqual('db');
        expect(merged.model).toEqual('db-model');
        expect(merged.apiKey).toEqual('sk-restored');
        expect(merged.apiKeyEnv).toEqual('DEEPSEEK_API_KEY');
        expect(merged.profiles?.fast?.model).toEqual('fast');
    });

    it('strips secret fields recursively without dropping headers/routes', () => {
        const stripped = stripAgentModelSecrets({
            provider: 'p', apiKey: 'a', headers: { 'x-test': '1' },
            profiles: { fast: { model: 'm', apiKey: 'b' } },
            routes: [{ name: 'r', profile: 'fast', apiKey: 'c' }]
        });
        expect(stripped.apiKey).toBeUndefined();
        expect(stripped.profiles?.fast?.apiKey).toBeUndefined();
        expect(stripped.routes?.[0]?.apiKey).toBeUndefined();
        expect(stripped.headers).toEqual({ 'x-test': '1' });
        expect(stripped.routes?.[0]?.name).toEqual('r');
    });
});

describe('model config DB bootstrap', () => {
    it('applies DB config over the seed and refreshes the routed adapter', async () => {
        const options: any = { model: { provider: 'seed', model: 'seed-model', apiKey: 'sk-keep' } };
        let updated: any;
        const store = {
            load: async () => ({ provider: 'db', model: 'db-model', profiles: { fast: { model: 'fast' } } }),
            save: async () => undefined
        };
        const adapter = { updateOptions: (model: any) => { updated = model; } };
        const bootstrap = new AgentModelConfigBootstrap(store as any, options, adapter as any);
        await bootstrap.start();
        expect(options.model.provider).toEqual('db');
        expect(options.model.model).toEqual('db-model');
        expect(options.model.apiKey).toEqual('sk-keep');
        expect(updated.provider).toEqual('db');
    });

    it('keeps explicit CLI model flags above DB config and does not rewrite the DB', async () => {
        const options: any = { model: { provider: 'cli', model: 'cli-model', explicitModel: true } };
        const saved: any[] = [];
        const store = { load: async () => ({ provider: 'db', model: 'db-model' }), save: async (model: any) => { saved.push(model); } };
        const bootstrap = new AgentModelConfigBootstrap(store as any, options, null as any);
        await bootstrap.start();
        expect(options.model.provider).toEqual('cli');
        expect(options.model.model).toEqual('cli-model');
        expect(saved).toEqual([]);
    });

    it('seeds the DB from settings.json when no row exists', async () => {
        const options: any = { model: { provider: 'seed', model: 'seed-model' } };
        const saved: any[] = [];
        const store = { load: async () => undefined, save: async (model: any) => { saved.push(model); } };
        const bootstrap = new AgentModelConfigBootstrap(store as any, options, null as any);
        await bootstrap.start();
        expect(saved).toHaveLength(1);
        expect(saved[0].provider).toEqual('seed');
    });
});
