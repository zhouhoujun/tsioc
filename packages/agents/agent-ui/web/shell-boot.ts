import { Application } from '@tsdi/core';
import { DOCUMENT } from '@tsdi/common';
import { ComponentRef } from '@tsdi/components';
import { AgentWebShellComponent, createAgentWebShellModule } from './shell';
import { AgentWebConfig } from '../web-console/web-config';

function readConfig(): AgentWebConfig {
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
export async function runAgentWebShell(): Promise<void> {
    const mount = document.getElementById('agent-console');
    if (!mount) return;
    const config = readConfig();
    const ctx = await Application.run(AgentWebShellComponent, {
        deps: [createAgentWebShellModule(config, location.pathname || '/')],
        providers: [{ provide: DOCUMENT, useValue: document }]
    });
    const ref = ctx.runners.getRef(AgentWebShellComponent) as ComponentRef<AgentWebShellComponent> | undefined;
    const root = ref?.hostView?.rootNodes?.[0] as unknown as HTMLElement | undefined;
    if (root) {
        mount.replaceChildren(root);
    } else {
        mount.textContent = 'Web shell did not render.';
    }
}
