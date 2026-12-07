import { AgentWebConfig } from './web-config';

/**
 * Browser UI preferences that are stored with the workspace, never in
 * `localStorage` (the gateway owns `.tsdi-agent/*.json`).
 *
 * Only whitelisted store files are writable through `settings.store.*`, so
 * panel widths live in `ui.json` next to theme/keymap/statusline.
 */
export interface AgentWebSidePanelPrefs {
    reviewWidth: number;
    filesWidth: number;
}

export interface AgentWebPanelBounds {
    min: number;
    max: number;
}

export const AGENT_WEB_SIDE_PANEL_DEFAULTS: AgentWebSidePanelPrefs = {
    reviewWidth: 560,
    filesWidth: 340
};

const PANEL_BOUNDS: Record<keyof AgentWebSidePanelPrefs, AgentWebPanelBounds> = {
    reviewWidth: { min: 360, max: 960 },
    filesWidth: { min: 240, max: 720 }
};

export function agentWebPanelBounds(kind: keyof AgentWebSidePanelPrefs): AgentWebPanelBounds {
    return PANEL_BOUNDS[kind];
}

export function clampAgentWebPanelWidth(kind: keyof AgentWebSidePanelPrefs, value: unknown): number {
    const bounds = agentWebPanelBounds(kind);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return AGENT_WEB_SIDE_PANEL_DEFAULTS[kind];
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

/** Tolerate missing/partial/corrupt `ui.json` without resetting both panels. */
export function normalizeAgentWebSidePanelPrefs(input: unknown): AgentWebSidePanelPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        reviewWidth: clampAgentWebPanelWidth('reviewWidth', source.reviewWidth ?? AGENT_WEB_SIDE_PANEL_DEFAULTS.reviewWidth),
        filesWidth: clampAgentWebPanelWidth('filesWidth', source.filesWidth ?? AGENT_WEB_SIDE_PANEL_DEFAULTS.filesWidth)
    };
}

export async function loadAgentWebSidePanelPrefs(config: AgentWebConfig, workspace: string): Promise<AgentWebSidePanelPrefs> {
    const data = await rpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebSidePanelPrefs(data?.sidePanel);
}

export async function saveAgentWebSidePanelWidth(config: AgentWebConfig, workspace: string, kind: keyof AgentWebSidePanelPrefs, value: number): Promise<void> {
    await rpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sidePanel: { [kind]: clampAgentWebPanelWidth(kind, value) } }
    });
}

async function rpc(config: AgentWebConfig, method: string, params: Record<string, unknown>): Promise<any> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (config.token) {
        headers.Authorization = `Bearer ${config.token}`;
    }
    const response = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/rpc`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params })
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload?.error) {
        throw new Error(payload?.error?.message || `HTTP ${response.status}`);
    }
    return payload.result;
}
