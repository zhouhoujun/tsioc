import { Application } from '@tsdi/core';
import { DOCUMENT } from '@tsdi/common';
import { ComponentRef } from '@tsdi/components';
import { WebShellComponent, createWebShellModule } from './shell';
import { WebConfig } from '../web-console/web-config';

function readConfig(): WebConfig {
    const value = (globalThis as any).__TSDI_AGENT_WEB__ || {};
    return {
        baseUrl: String(value.baseUrl || location.origin).replace(/\/+$/, ''),
        token: value.token,
        workspace: value.workspace,
        sessionId: value.sessionId,
        locale: value.locale
    };
}

/** Boot the routed web shell; pages load their own lazy chunks. */
export async function restoreWebLocale(config: WebConfig): Promise<WebConfig> {
    if (config.locale) return config;
    try {
        const response = await fetch(`${config.baseUrl}/rpc`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(config.token ? { Authorization: `Bearer ${config.token}` } : {})
            },
            body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method: 'settings.store.get', params: { name: 'settings.json' } })
        });
        const payload = await response.json().catch(() => ({}));
        const language = String(payload?.result?.language || '');
        return language ? { ...config, locale: language } : config;
    } catch {
        return config;
    }
}

export async function runWebShell(): Promise<void> {
    const mount = document.getElementById('agent-console');
    if (!mount) return;
    const config = await restoreWebLocale(readConfig());
    const ctx = await Application.run(WebShellComponent, {
        deps: [createWebShellModule(config, location.pathname || '/')],
        providers: [{ provide: DOCUMENT, useValue: document }]
    });
    const ref = ctx.runners.getRef(WebShellComponent) as ComponentRef<WebShellComponent> | undefined;
    const root = ref?.hostView?.rootNodes?.[0] as unknown as HTMLElement | undefined;
    if (root) {
        mount.replaceChildren(root);
    } else {
        mount.textContent = 'Web shell did not render.';
    }
}
