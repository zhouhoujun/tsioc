import { AppRpcError } from '../contracts/AppRpc';
import type { AppRpcRequestContext } from '../contracts/AppRpc';
import { optionalSessionId, requireString } from './request-helpers';
import { activateAutoRouting, activateCatalogModel, activateNamedModelRoute, activateProfileModel, hasModelProvider } from './modelCatalog';

interface ModelsRpcHost {
    options: any;
    runtime: { updateModelOptions?(model: any): void };
    sessionHandler: { track(sessionId: string): void };
    persistModelConfig?: ((model: any) => void | Promise<void>) | null;
    ensureSessionAccess(sessionId: string, context: any, options?: { createIfMissing?: boolean }): Promise<void>;
}

export function listModelProfiles(host: ModelsRpcHost): any[] {
    const profiles = host.options.model?.profiles || {};
    const current = String(host.options.model?.defaultProfile || '').trim();
    return Object.entries(profiles)
        .filter(([, profile]) => !!profile)
        .map(([name, profile]: [string, any]) => ({
            name,
            selected: current === name,
            provider: profile?.provider || host.options.model?.provider || '',
            model: profile?.model || host.options.model?.model || '',
            baseUrl: profile?.baseUrl || host.options.model?.baseUrl || '',
            reasoning: profile?.reasoning,
            thinkingBudget: profile?.thinkingBudget
        }))
        .sort((left, right) => left.name.localeCompare(right.name));
}

export function listModelRoutes(host: ModelsRpcHost): any[] {
    const model = host.options.model || {};
    const selected = String(model.route || '').trim();
    const routes = Array.isArray(model.routes) ? model.routes : [];
    return [
        {
            name: 'auto',
            selected: !selected && !!model.complexityRouting,
            provider: model.provider,
            model: model.model,
            routing: model.complexityRouting
        },
        ...routes
            .filter((route: any) => String(route?.name || '').trim())
            .map((route: any) => {
                const profile = route.profile ? model.profiles?.[route.profile] : undefined;
                return {
                    name: route.name,
                    selected: selected === route.name,
                    profile: route.profile,
                    provider: route.provider || profile?.provider || model.provider,
                    model: route.model || profile?.model || model.model,
                    when: route.when
                };
            })
    ];
}

export async function saveModelRoute(host: ModelsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
        host.sessionHandler.track(sessionId);
    }
    const name = requireString(params?.name, 'model.route.save name').trim();
    const profile = params?.profile ? String(params.profile).trim() : undefined;
    const provider = params?.provider ? String(params.provider).trim() : undefined;
    const model = params?.model ? String(params.model).trim() : undefined;
    if (!name) {
        throw new AppRpcError(-32602, 'Invalid params: route name is required');
    }
    if (profile && !host.options.model?.profiles?.[profile]) {
        throw new AppRpcError(-32602, `Invalid params: unknown model profile '${profile}'`);
    }
    if (!profile && !provider && !model) {
        throw new AppRpcError(-32602, 'Invalid params: a route needs a profile or provider/model');
    }
    const previous = Array.isArray(host.options.model?.routes) ? host.options.model.routes : [];
    const index = previous.findIndex((route: any) => String(route?.name || '').trim() === name);
    const entry = {
        ...(index >= 0 ? previous[index] : {}),
        name,
        ...(profile ? { profile } : {}),
        ...(provider ? { provider } : {}),
        ...(model ? { model } : {}),
        ...(params?.when && typeof params.when === 'object' ? { when: params.when } : {})
    };
    const routes = index >= 0
        ? previous.map((route: any, at: number) => at === index ? entry : route)
        : [...previous, entry];
    host.options.model = { ...(host.options.model || {}), routes };
    host.runtime.updateModelOptions?.(host.options.model);
    await host.persistModelConfig?.(host.options.model);
    return { sessionId: sessionId || null, name, profile, provider, model, routes: routes.map((route: any) => route?.name).filter(Boolean) };
}

export async function removeModelRoute(host: ModelsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
        host.sessionHandler.track(sessionId);
    }
    const name = requireString(params?.name, 'model.route.remove name').trim();
    const previous = Array.isArray(host.options.model?.routes) ? host.options.model.routes : [];
    const routes = previous.filter((route: any) => String(route?.name || '').trim() !== name);
    const selected = String(host.options.model?.route || '').trim() === name;
    host.options.model = { ...(host.options.model || {}), routes, ...(selected ? { route: undefined } : {}) };
    host.runtime.updateModelOptions?.(host.options.model);
    await host.persistModelConfig?.(host.options.model);
    return { sessionId: sessionId || null, name, removed: routes.length !== previous.length, route: host.options.model.route };
}

export async function activateModelRoute(host: ModelsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
        host.sessionHandler.track(sessionId);
    }
    const name = requireString(params?.name, 'model.route.activate name');
    if (name === 'auto') {
        const auto = activateAutoRouting(host.options);
        if (!auto) {
            throw new AppRpcError(-32602, 'Invalid params: auto routing requires fast, balanced and strong profiles');
        }
        host.runtime.updateModelOptions?.(host.options.model);
        await host.persistModelConfig?.(host.options.model);
        return { sessionId: sessionId || null, modelRoute: 'auto', modelProfile: 'auto', provider: auto.provider, model: auto.model, complexityRouting: auto.routing };
    }
    const activated = activateNamedModelRoute(host.options, name);
    if (!activated) {
        throw new AppRpcError(-32602, `Invalid params: unknown model route '${name}'`);
    }
    host.runtime.updateModelOptions?.(host.options.model);
    await host.persistModelConfig?.(host.options.model);
    return { sessionId: sessionId || null, modelRoute: name, modelProfile: activated.profile || name, ...activated };
}

export async function activateModelProfile(host: ModelsRpcHost, params: any, context: AppRpcRequestContext): Promise<any> {
    const sessionId = optionalSessionId(params);
    if (sessionId) {
        await host.ensureSessionAccess(sessionId, context, { createIfMissing: true });
        host.sessionHandler.track(sessionId);
    }
    const name = requireString(params?.name, 'model.activate name');
    const reasoningEffort = typeof params?.reasoningEffort === 'string' ? params.reasoningEffort : undefined;
    if (reasoningEffort !== undefined && reasoningEffort !== 'low' && reasoningEffort !== 'medium' && reasoningEffort !== 'high' && reasoningEffort !== 'max') {
        throw new AppRpcError(-32602, `Invalid params: reasoningEffort must be 'low', 'medium', 'high' or 'max'`);
    }
    if (name === 'auto') {
        const auto = activateAutoRouting(host.options);
        if (!auto) throw new AppRpcError(-32602, 'Invalid params: auto routing requires fast, balanced and strong profiles');
        host.runtime.updateModelOptions?.(host.options.model);
        await host.persistModelConfig?.(host.options.model);
        return { sessionId: sessionId || null, modelProfile: 'auto', provider: auto.provider, model: auto.model, complexityRouting: auto.routing };
    }
    const profiles = host.options.model?.profiles || {};
    const profile = profiles[name];
    if (!profile) {
        const separator = name.indexOf('/');
        // A bare id (no provider prefix) targets the provider currently
        // active on the gateway, so `/model deepseek-v4.1-flash` works in
        // both in-process and attach consoles.
        const providerId = separator > 0
            ? name.slice(0, separator)
            : String(host.options.model?.provider || '').trim();
        const modelId = separator > 0 ? name.slice(separator + 1) : name;
        if (!providerId || !modelId || !hasModelProvider(host.options, providerId)) {
            throw new AppRpcError(-32602, `Invalid params: unknown model profile '${name}'`);
        }
        const activated = activateCatalogModel(host.options, providerId, modelId, reasoningEffort as 'low' | 'medium' | 'high' | 'max' | undefined);
        host.runtime.updateModelOptions?.(host.options.model);
        await host.persistModelConfig?.(host.options.model);
        return { sessionId: sessionId || null, modelProfile: `${providerId}/${modelId}`, ...activated, catalog: true };
    }
    const activated = activateProfileModel(host.options, name, reasoningEffort as 'low' | 'medium' | 'high' | 'max' | undefined);
    host.runtime.updateModelOptions?.(host.options.model);
    await host.persistModelConfig?.(host.options.model);
    return { sessionId: sessionId || null, modelProfile: name, ...activated };
}

export async function addModelProvider(host: ModelsRpcHost, params: any): Promise<any> {
    const name = requireString(params?.name, 'model.add name')
        .toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
    const baseUrl = requireString(params?.baseUrl, 'model.add baseUrl').replace(/\/+$/, '');
    const providerId = params?.provider ? String(params.provider).trim() : 'openai-compatible';
    const provider = providerId === 'custom-openai' ? 'openai-compatible'
        : providerId === 'custom-anthropic' ? 'anthropic'
        : (providerId || 'openai-compatible');
    const apiKey = params?.apiKey && String(params.apiKey).trim() ? String(params.apiKey) : undefined;
    const apiKeyEnv = params?.apiKeyEnv && String(params.apiKeyEnv).trim() ? String(params.apiKeyEnv) : undefined;
    const singleModel = params?.model && String(params.model).trim() ? String(params.model).trim() : undefined;
    const fastModel = params?.fastModel && String(params.fastModel).trim() ? String(params.fastModel).trim() : undefined;
    const balancedModel = params?.balancedModel && String(params.balancedModel).trim() ? String(params.balancedModel).trim() : undefined;
    const strongModel = params?.strongModel && String(params.strongModel).trim() ? String(params.strongModel).trim() : undefined;
    if (!name || !/^https?:\/\//i.test(baseUrl)) {
        throw new AppRpcError(-32602, 'Invalid params: name and an http(s) baseUrl are required');
    }
    if (!singleModel && !fastModel) {
        throw new AppRpcError(-32602, 'Invalid params: model.add requires a model or fastModel');
    }
    host.options.model = host.options.model || {};
    const profiles = host.options.model.profiles = { ...(host.options.model.profiles || {}) };
    const build = (model: string) => ({
        provider,
        model,
        baseUrl,
        ...(apiKey ? { apiKey } : {}),
        ...(apiKeyEnv ? { apiKeyEnv } : {})
    });
    const registered: string[] = [];
    const routing = { ...(host.options.model.complexityRouting || {}) };
    if (singleModel) {
        profiles[`${name}-fast`] = build(singleModel);
        registered.push(`${name}-fast`);
        host.options.model.defaultProfile = `${name}-fast`;
    } else if (fastModel) {
        profiles[`${name}-fast`] = build(fastModel);
        registered.push(`${name}-fast`);
        routing.simple = `${name}-fast`;
        if (balancedModel) {
            profiles[`${name}-balanced`] = build(balancedModel);
            registered.push(`${name}-balanced`);
            routing.moderate = `${name}-balanced`;
        }
        if (strongModel) {
            profiles[`${name}-strong`] = build(strongModel);
            registered.push(`${name}-strong`);
            routing.complex = `${name}-strong`;
            if (!balancedModel) {
                routing.moderate = `${name}-fast`;
            }
        }
        host.options.model.complexityRouting = routing;
        host.options.model.defaultProfile = `${name}-fast`;
    }
    host.options.model.provider = provider;
    host.options.model.baseUrl = baseUrl;
    if (apiKey) host.options.model.apiKey = apiKey;
    if (apiKeyEnv) host.options.model.apiKeyEnv = apiKeyEnv;
    await host.persistModelConfig?.({ ...host.options.model });
    return { name, profiles: registered };
}

export async function testProvider(host: ModelsRpcHost, params: any, _context: AppRpcRequestContext): Promise<any> {
    const baseUrl = requireString(params?.baseUrl, 'provider.test baseUrl').replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(baseUrl)) {
        throw new AppRpcError(-32602, 'Invalid params: an http(s) baseUrl is required');
    }
    const apiKey = params?.apiKey && String(params.apiKey).trim() ? String(params.apiKey) : undefined;
    const apiKeyEnv = params?.apiKeyEnv && String(params.apiKeyEnv).trim() ? String(params.apiKeyEnv) : undefined;
    const provider = String(params?.provider || 'openai-compatible');
    const key = apiKey || (apiKeyEnv ? ((globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.[apiKeyEnv] || '') : '');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const headers: Record<string, string> = {};
        if (key) {
            headers[provider === 'anthropic' ? 'x-api-key' : 'Authorization'] = provider === 'anthropic' ? key : `Bearer ${key}`;
        }
        const response = await fetch(`${baseUrl}/models`, { headers, signal: controller.signal });
        const body = response.ok ? await tryParseTestProviderBody(response) : null;
        return {
            ok: response.ok,
            status: response.status,
            models: body?.models || [],
            error: response.ok ? undefined : `HTTP ${response.status} ${response.statusText || ''}`.trim()
        };
    } catch (error: any) {
        if (error?.name === 'AbortError') {
            return { ok: false, status: 0, models: [], error: 'Connection timed out after 8s' };
        }
        return { ok: false, status: 0, models: [], error: error?.message || String(error) };
    } finally {
        clearTimeout(timer);
    }
}

async function tryParseTestProviderBody(response: Response): Promise<{ models: string[] } | null> {
    try {
        const body = await response.json();
        if (Array.isArray(body?.data)) {
            const models = body.data
                .map((item: any) => item?.id)
                .filter((id: unknown): id is string => typeof id === 'string');
            return { models: models.slice(0, 20) };
        }
        if (Array.isArray(body?.models)) {
            return { models: body.models.slice(0, 20) };
        }
    } catch {
        return null;
    }
    return null;
}
