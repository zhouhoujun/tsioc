import * as http from 'http';
import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { activateCatalogModel, activateProfileModel, hasModelProvider, resolveModelCatalog } from '../src/app-rpc/modelCatalog';

function listen(server: http.Server): Promise<number> {
    return new Promise(resolve => {
        server.listen(0, '127.0.0.1', () => resolve((server.address() as any).port));
    });
}

@Suite('model catalog providers')
export class ModelCatalogProvidersTest {
    @Test('fetches the selected provider endpoint, not the active one')
    async selectedProvider() {
        const requests: string[] = [];
        const server = http.createServer((req, res) => {
            requests.push(String(req.url || ''));
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ data: [{ id: 'live-alt', name: 'Live Alt' }] }));
        });
        const port = await listen(server);
        try {
            const options: any = {
                model: {
                    provider: 'openai-compatible',
                    model: 'active',
                    baseUrl: 'http://127.0.0.1:1',
                    profiles: { alt: { provider: 'alt', model: 'alt-model', baseUrl: `http://127.0.0.1:${port}` } }
                }
            };
            const catalog = await resolveModelCatalog(options, 'alt');
            expect(catalog.provider).toEqual('alt');
            expect(catalog.models.map(entry => entry.id)).toEqual(['live-alt']);
            expect(requests[0]).toContain('/v1/models');
        } finally {
            await new Promise<void>(resolve => server.close(() => resolve()));
        }
    }

    @Test('falls back to the selected provider static models, not the OpenAI default')
    async providerFallback() {
        const options: any = { model: { provider: 'openai', model: 'gpt-4.1' } };
        const catalog = await resolveModelCatalog(options, 'deepseek');
        expect(catalog.provider).toEqual('deepseek');
        const ghost: any = { model: { provider: 'openai', model: 'gpt-4.1', profiles: { ghost: { provider: 'ghost', model: 'x' } } } };
        const empty = await resolveModelCatalog(ghost, 'ghost');
        expect(empty.provider).toEqual('ghost');
        expect(empty.models).toEqual([]);
    }

    @Test('activating a configured profile applies its provider/model to the top-level runtime options')
    profileActivation() {
        const options: any = {
            model: {
                provider: 'openai-compatible',
                model: 'gpt-5.5',
                profiles: { 'fake-fast': { provider: 'fake-openai', model: 'fake-model-a', baseUrl: 'http://fake.example/v1', apiKey: 'k' } }
            }
        };
        const result = activateProfileModel(options, 'fake-fast');
        expect(result.provider).toEqual('fake-openai');
        expect(result.model).toEqual('fake-model-a');
        expect(options.model.provider).toEqual('fake-openai');
        expect(options.model.model).toEqual('fake-model-a');
        expect(options.model.baseUrl).toEqual('http://fake.example/v1');
        expect(options.model.defaultProfile).toEqual('fake-fast');

        const sameProvider: any = {
            model: {
                provider: 'openai-compatible', model: 'gpt-5.5', apiKey: 'shared-key',
                baseUrl: 'http://provider.example', headers: { 'X-Org': 'acme' },
                complexityRouting: { simple: 'strong', moderate: 'strong', complex: 'strong' },
                profiles: { strong: { provider: 'openai-compatible', model: 'gpt-5.6' } }
            }
        };
        activateProfileModel(sameProvider, 'strong');
        expect(sameProvider.model.model).toEqual('gpt-5.6');
        expect(sameProvider.model.apiKey).toEqual('shared-key');
        expect(sameProvider.model.baseUrl).toEqual('http://provider.example');
        expect(sameProvider.model.headers).toEqual({ 'X-Org': 'acme' });
        expect(sameProvider.model.complexityRouting).toBeUndefined();

        const envOnly: any = {
            model: {
                provider: 'openai-compatible', model: 'gpt-5.5', apiKey: 'old-key', baseUrl: 'http://old.example', headers: { 'X-Old': '1' },
                profiles: { 'env-fast': { provider: 'new-provider', model: 'new-model', apiKeyEnv: 'NEW_KEY', baseUrl: 'http://new.example/v1' } }
            }
        };
        activateProfileModel(envOnly, 'env-fast');
        expect(envOnly.model.apiKey).toBeUndefined();
        expect(envOnly.model.apiKeyEnv).toEqual('NEW_KEY');
        expect(envOnly.model.baseUrl).toEqual('http://new.example/v1');
        expect(envOnly.model.headers).toBeUndefined();

        const noEndpoint: any = {
            model: { provider: 'old', model: 'old', baseUrl: 'http://old.example', apiKey: 'old', profiles: { 'p': { provider: 'new', model: 'm' } } }
        };
        activateProfileModel(noEndpoint, 'p');
        expect(noEndpoint.model.baseUrl).toBeUndefined();
        expect(noEndpoint.model.apiKey).toBeUndefined();
    }

    @Test('activating a live model updates the selected profile model')
    catalogActivationUpdatesProfile() {
        const options: any = {
            model: {
                provider: 'openai-compatible', model: 'old-model', defaultProfile: 'strong',
                complexityRouting: { simple: 'fast', moderate: 'strong', complex: 'strong' },
                profiles: {
                    strong: { provider: 'openai-compatible', model: 'old-model' },
                    fast: { provider: 'openai-compatible', model: 'fast-model' }
                }
            }
        };
        activateCatalogModel(options, 'openai-compatible', 'new-model');
        expect(options.model.model).toEqual('new-model');
        expect(options.model.defaultProfile).toEqual('strong');
        expect(options.model.profiles.strong.model).toEqual('new-model');
        expect(options.model.complexityRouting).toBeUndefined();
        expect(options.model.profiles.fast.model).toEqual('fast-model');
    }

    @Test('a catalog model on the same endpoint keeps the configured credentials')
    sameEndpointKeepsCredentials() {
        const options: any = {
            model: {
                provider: 'openai-compatible',
                model: 'deepseek-chat',
                baseUrl: 'https://api.deepseek.com',
                apiKey: 'sk-active',
                apiKeyEnv: 'OPENAI_API_KEY',
                headers: { 'x-trace': 'on' }
            }
        };
        activateCatalogModel(options, 'deepseek', 'deepseek-flash');
        expect(options.model.provider).toEqual('deepseek');
        expect(options.model.model).toEqual('deepseek-flash');
        expect(options.model.baseUrl).toEqual('https://api.deepseek.com');
        // Same endpoint: the working key must survive the provider-id switch.
        expect(options.model.apiKey).toEqual('sk-active');
        expect(options.model.apiKeyEnv).toEqual('OPENAI_API_KEY');
        expect(options.model.headers).toEqual({ 'x-trace': 'on' });
    }

    @Test('a real endpoint change clears the previous credentials')
    differentEndpointClearsCredentials() {
        const options: any = {
            model: {
                provider: 'openai-compatible',
                model: 'proxy-model',
                baseUrl: 'https://proxy.example/v1',
                apiKey: 'sk-proxy',
                headers: { 'x-proxy': '1' }
            }
        };
        activateCatalogModel(options, 'deepseek', 'deepseek-flash');
        expect(options.model.provider).toEqual('deepseek');
        expect(options.model.baseUrl).toEqual('https://api.deepseek.com');
        expect(options.model.apiKey).toBeUndefined();
        expect(options.model.headers).toBeUndefined();
        expect(options.model.apiKeyEnv).toEqual('DEEPSEEK_API_KEY');
    }

    @Test('live catalog models activate with the selected provider connection')
    async activateLiveModel() {
        const options: any = {
            model: {
                provider: 'openai-compatible',
                model: 'active',
                baseUrl: 'http://active.example/v1',
                apiKey: 'active-key',
                profiles: { alt: { provider: 'alt', model: 'alt-model', baseUrl: 'http://alt.example/v1', apiKey: 'alt-key' } }
            }
        };
        expect(hasModelProvider(options, 'alt')).toEqual(true);
        expect(hasModelProvider(options, 'ghost')).toEqual(false);
        const activated = activateCatalogModel(options, 'alt', 'live-alt', 'high');
        expect(activated).toEqual({ provider: 'alt', model: 'live-alt', reasoningEffort: 'high' });
        expect(options.model.provider).toEqual('alt');
        expect(options.model.model).toEqual('live-alt');
        expect(options.model.baseUrl).toEqual('http://alt.example/v1');
        expect(options.model.apiKey).toEqual('alt-key');
        expect(options.model.reasoningEffort).toEqual('high');
        expect(options.model.defaultProfile).toBeUndefined();
    }

    @Test('exposes the real context window from the bundled catalog')
    async contextWindow() {
        const catalog = await resolveModelCatalog({ model: { provider: 'deepseek', model: 'deepseek-flash' } } as any);
        const model = catalog.models.find(entry => entry.id === 'deepseek-flash') as any;
        expect(model?.contextWindow).toEqual(1048576);
        expect(model?.maxOutputTokens).toEqual(393216);
    }
}
