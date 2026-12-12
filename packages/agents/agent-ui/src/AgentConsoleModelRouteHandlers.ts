import type { AgentConsoleSelectOption } from './AgentConsoleSessionState';
import { formatAgentUiNotice } from './agent-ui.i18n';
import { loadModelContextWindow, menuLabel } from './AgentConsoleModelCatalog';
import { activateModelProfile, type ModelHandlerContext } from './AgentConsoleModelHandlers';

// ── Model routes ─────────────────────────────────────────────────────────────

export interface AgentConsoleModelRouteView {
    name: string;
    selected?: boolean;
    profile?: string;
    provider?: string;
    model?: string;
    when?: Record<string, unknown>;
    routing?: Record<string, string>;
}

/** Read routes from the gateway (attach/web) or the live local options. */
export async function loadModelRoutes(ctx: ModelHandlerContext): Promise<AgentConsoleModelRouteView[]> {
    if (ctx.appRpc) {
        try {
            const result = await ctx.appRpc.request('model.route.list', {});
            const routes = Array.isArray(result) ? result : (result as any)?.routes;
            if (Array.isArray(routes) && routes.length) {
                return routes;
            }
        } catch {
            // Fall back to the local options when the gateway is older.
        }
    }
    const model = ctx.options().model || {};
    const selected = String(model.route || '').trim();
    return [
        {
            name: 'auto',
            selected: !selected && !!model.complexityRouting,
            provider: model.provider,
            model: model.model,
            routing: model.complexityRouting as Record<string, string> | undefined
        },
        ...(model.routes || [])
            .filter(route => String(route?.name || '').trim())
            .map(route => {
                const profile = route.profile ? model.profiles?.[route.profile] : undefined;
                return {
                    name: String(route.name),
                    selected: selected === route.name,
                    profile: route.profile,
                    provider: route.provider || profile?.provider || model.provider,
                    model: route.model || profile?.model || model.model,
                    when: route.when as Record<string, unknown> | undefined
                };
            })
    ];
}

/** Separate route picker; model selection stays in the normal `/model` menu. */
export async function openModelRouteSwitcher(ctx: ModelHandlerContext): Promise<void> {
    const routes = await loadModelRoutes(ctx);
    if (!routes.length) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'noModelRoutes'));
        return;
    }
    const options: AgentConsoleSelectOption[] = routes.map(route => ({
        label: route.name === 'auto'
            ? menuLabel(ctx, 'agent.menu.model.routeAuto', 'Auto · complexity routing')
            : route.name,
        value: route.name,
        description: route.name === 'auto'
            ? menuLabel(ctx, 'agent.menu.model.autoDescription', 'Agent selects a model from request complexity')
            : [
                route.profile ? menuLabel(ctx, 'agent.menu.model.profile', 'Profile: {name}', { name: route.profile }) : '',
                [route.provider, route.model].filter(Boolean).join('/')
            ].filter(Boolean).join(' · '),
        ...(route.selected ? { detail: menuLabel(ctx, 'agent.menu.model.current', '[current]') } : {})
    }));
    const selected = await ctx.select(
        menuLabel(ctx, 'agent.menu.model.routeTitle', 'Model routes'),
        options,
        Math.max(0, routes.findIndex(route => route.selected))
    );
    if (selected) {
        await activateModelRoute(ctx, selected);
    }
}

function routeTarget(ctx: ModelHandlerContext, target?: string): { profile?: string; provider?: string; model?: string } {
    const value = String(target || '').trim();
    if (!value) {
        return {};
    }
    if (ctx.options().model?.profiles?.[value]) {
        return { profile: value };
    }
    const separator = value.indexOf('/');
    if (separator > 0) {
        return { provider: value.slice(0, separator), model: value.slice(separator + 1) };
    }
    return { model: value };
}

/** Add or update a named route without leaving the model picker. */
export async function saveModelRoute(ctx: ModelHandlerContext, name: string, target?: string): Promise<void> {
    const routeName = String(name || '').trim();
    const targetParts = routeTarget(ctx, target);
    if (!routeName || (!targetParts.profile && !targetParts.provider && !targetParts.model)) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteUsage'));
        return;
    }
    if (ctx.appRpc) {
        await ctx.appRpc.request('model.route.save', {
            sessionId: ctx.state.sessionId,
            name: routeName,
            ...targetParts
        });
        ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteSaved', { name: routeName }), 4000);
        return;
    }
    const opts = ctx.options();
    const routes = [...(opts.model?.routes || [])];
    const index = routes.findIndex(route => String(route?.name || '').trim() === routeName);
    const entry = { ...(index >= 0 ? routes[index] : {}), name: routeName, ...targetParts };
    if (index >= 0) {
        routes[index] = entry;
    } else {
        routes.push(entry);
    }
    opts.model = { ...(opts.model || {}), routes };
    ctx.updateModelOptions?.(opts.model);
    ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteSaved', { name: routeName }), 4000);
}

/** Remove a named route; the active model remains the fallback. */
export async function removeModelRoute(ctx: ModelHandlerContext, name: string): Promise<void> {
    const routeName = String(name || '').trim();
    if (!routeName) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteUsage'));
        return;
    }
    if (ctx.appRpc) {
        await ctx.appRpc.request('model.route.remove', { sessionId: ctx.state.sessionId, name: routeName });
        ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteRemoved', { name: routeName }), 4000);
        return;
    }
    const opts = ctx.options();
    const routes = (opts.model?.routes || []).filter(route => String(route?.name || '').trim() !== routeName);
    const selected = String(opts.model?.route || '').trim() === routeName;
    opts.model = { ...(opts.model || {}), routes, ...(selected ? { route: undefined } : {}) };
    ctx.updateModelOptions?.(opts.model);
    ctx.notify(formatAgentUiNotice(ctx.translator, 'modelRouteRemoved', { name: routeName }), 4000);
}

/** Switch a named route (or `auto`) without touching the model profile picker. */
export async function activateModelRoute(ctx: ModelHandlerContext, routeName: string): Promise<void> {
    const name = String(routeName || '').trim();
    if (!name) {
        return;
    }
    if (name === 'auto') {
        await activateModelProfile(ctx, 'auto', undefined, false);
        return;
    }
    if (ctx.appRpc) {
        const sessionId = ctx.state.sessionId;
        const result = await ctx.appRpc.request('model.route.activate', { sessionId, name });
        const provider = String(result?.provider || '');
        const model = String(result?.model || '');
        const profile = String(result?.profile || result?.modelProfile || '').trim();
        if (provider) {
            ctx.state.setProvider(provider);
        }
        if (model) {
            ctx.state.setModel(model);
            void loadModelContextWindow(ctx);
        }
        ctx.state.setModelProfile(name);
        if (ctx.options().model) {
            ctx.options().model = {
                ...ctx.options().model,
                route: name,
                ...(provider ? { provider } : {}),
                ...(model ? { model } : {}),
                ...(profile ? { defaultProfile: profile } : {})
            };
        }
        ctx.updateTerminalTitle();
        ctx.notify(formatAgentUiNotice(ctx.translator, 'switchedModelRoute', { name }), 4000);
        // Keep the workspace preference valid; the DB/settings model config owns
        // the route itself, so never persist the route name as a profile.
        if (profile) {
            await ctx.persistSettings({ modelProfile: profile });
        }
        return;
    }
    const opts = ctx.options();
    const route = (opts.model?.routes || []).find(item => String(item?.name || '').trim() === name);
    if (!route) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'unknownModelRoute', { name }));
        return;
    }
    const profile = route.profile ? opts.model?.profiles?.[route.profile] : undefined;
    const provider = route.provider || profile?.provider || opts.model?.provider;
    const model = route.model || profile?.model || opts.model?.model;
    if (opts.model) {
        opts.model = {
            ...opts.model,
            route: name,
            ...(provider ? { provider } : {}),
            ...(model ? { model } : {}),
            ...(route.profile ? { defaultProfile: route.profile } : {}),
            complexityRouting: undefined
        };
    }
    ctx.updateModelOptions?.(opts.model);
    if (provider) {
        ctx.state.setProvider(provider);
    }
    if (model) {
        ctx.state.setModel(model);
        void loadModelContextWindow(ctx);
    }
    ctx.state.setModelProfile(name);
    ctx.updateTerminalTitle();
    ctx.notify(formatAgentUiNotice(ctx.translator, 'switchedModelRoute', { name }), 4000);
    if (route.profile) {
        await ctx.persistSettings({ modelProfile: route.profile });
    }
}

