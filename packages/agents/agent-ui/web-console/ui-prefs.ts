import { AgentWebConfig } from './web-config';
import { requestAgentWebRpc } from './agent-web-client';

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
    const data = await requestAgentWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebSidePanelPrefs(data?.sidePanel);
}

export async function saveAgentWebSidePanelWidth(config: AgentWebConfig, workspace: string, kind: keyof AgentWebSidePanelPrefs, value: number): Promise<void> {
    await requestAgentWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sidePanel: { [kind]: clampAgentWebPanelWidth(kind, value) } }
    });
}

/** Resizable workbench layout (chat rail + explorer | editor). */
export interface AgentWebWorkbenchPrefs {
    chatWidth: number;
    explorerWidth: number;
}

export type AgentWebWorkbenchWidthKind = keyof AgentWebWorkbenchPrefs;

export const AGENT_WEB_WORKBENCH_DEFAULTS: AgentWebWorkbenchPrefs = {
    chatWidth: 480,
    explorerWidth: 260
};

const WORKBENCH_WIDTH_BOUNDS: Record<AgentWebWorkbenchWidthKind, AgentWebPanelBounds> = {
    chatWidth: { min: 360, max: 720 },
    explorerWidth: { min: 180, max: 480 }
};

export function agentWebWorkbenchBounds(kind: AgentWebWorkbenchWidthKind): AgentWebPanelBounds {
    return WORKBENCH_WIDTH_BOUNDS[kind];
}

export function clampAgentWebWorkbenchWidth(kind: AgentWebWorkbenchWidthKind, value: unknown): number {
    const bounds = agentWebWorkbenchBounds(kind);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return AGENT_WEB_WORKBENCH_DEFAULTS[kind];
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

export function normalizeAgentWebWorkbenchPrefs(input: unknown): AgentWebWorkbenchPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        chatWidth: clampAgentWebWorkbenchWidth('chatWidth', source.chatWidth ?? AGENT_WEB_WORKBENCH_DEFAULTS.chatWidth),
        explorerWidth: clampAgentWebWorkbenchWidth('explorerWidth', source.explorerWidth ?? AGENT_WEB_WORKBENCH_DEFAULTS.explorerWidth)
    };
}

export async function loadAgentWebWorkbenchPrefs(config: AgentWebConfig, workspace: string): Promise<AgentWebWorkbenchPrefs> {
    const data = await requestAgentWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebWorkbenchPrefs(data?.workbench);
}

export async function saveAgentWebWorkbenchWidth(
    config: AgentWebConfig,
    workspace: string,
    kind: AgentWebWorkbenchWidthKind,
    value: number
): Promise<void> {
    await requestAgentWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { workbench: { [kind]: clampAgentWebWorkbenchWidth(kind, value) } }
    });
}

/** Workspace editor tabs restored per workspace (relative paths only). */
export interface AgentWebEditorTabsPrefs {
    openPaths: string[];
    activePath: string;
}

export const AGENT_WEB_EDITOR_TABS_DEFAULTS: AgentWebEditorTabsPrefs = {
    openPaths: [],
    activePath: ''
};

export const AGENT_WEB_EDITOR_TABS_LIMIT = 30;

export function normalizeAgentWebEditorTabPath(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }
    const normalized = value.trim().replace(/\\/g, '/').replace(/^\.\/+/, '').replace(/\/{2,}/g, '/');
    if (!normalized || normalized.length > 512 || normalized.startsWith('/')) {
        return '';
    }
    if (/^[a-zA-Z]:/.test(normalized) || /[\u0000-\u001f]/.test(normalized)) {
        return '';
    }
    const segments = normalized.split('/');
    if (segments.some(segment => !segment || segment === '.' || segment === '..')) {
        return '';
    }
    return normalized;
}

export function normalizeAgentWebEditorTabsPrefs(input: unknown): AgentWebEditorTabsPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const openPaths: string[] = [];
    if (Array.isArray(source.openPaths)) {
        for (const item of source.openPaths) {
            const path = normalizeAgentWebEditorTabPath(item);
            if (!path || openPaths.includes(path)) continue;
            openPaths.push(path);
            if (openPaths.length >= AGENT_WEB_EDITOR_TABS_LIMIT) break;
        }
    }
    const requestedActive = normalizeAgentWebEditorTabPath(source.activePath);
    if (requestedActive && !openPaths.includes(requestedActive)) {
        if (openPaths.length < AGENT_WEB_EDITOR_TABS_LIMIT) {
            openPaths.push(requestedActive);
        } else {
            openPaths[openPaths.length - 1] = requestedActive;
        }
    }
    const activePath = requestedActive && openPaths.includes(requestedActive)
        ? requestedActive
        : (openPaths[0] || '');
    return { openPaths, activePath };
}

export async function loadAgentWebEditorTabsPrefs(config: AgentWebConfig, workspace: string): Promise<AgentWebEditorTabsPrefs> {
    const data = await requestAgentWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebEditorTabsPrefs(data?.editorTabs);
}

export async function saveAgentWebEditorTabsPrefs(
    config: AgentWebConfig,
    workspace: string,
    prefs: AgentWebEditorTabsPrefs
): Promise<void> {
    const normalized = normalizeAgentWebEditorTabsPrefs(prefs);
    await requestAgentWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { editorTabs: normalized }
    });
}

/** Where the browser paints its session tabs: the top strip or a left rail. */
export type AgentWebSessionTabsPlacement = 'top' | 'left';

export interface AgentWebSessionTabsPrefs {
    placement: AgentWebSessionTabsPlacement;
    width: number;
}

export const AGENT_WEB_SESSION_TABS_DEFAULTS: AgentWebSessionTabsPrefs = {
    placement: 'top',
    width: 232
};

export const AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS: AgentWebPanelBounds = { min: 180, max: 420 };

export function clampAgentWebSessionTabsWidth(value: unknown): number {
    const bounds = AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return AGENT_WEB_SESSION_TABS_DEFAULTS.width;
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

export function normalizeAgentWebSessionTabsPrefs(input: unknown): AgentWebSessionTabsPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        placement: source.placement === 'left' ? 'left' : 'top',
        width: clampAgentWebSessionTabsWidth(source.width ?? AGENT_WEB_SESSION_TABS_DEFAULTS.width)
    };
}

export async function loadAgentWebSessionTabsPrefs(config: AgentWebConfig, workspace: string): Promise<AgentWebSessionTabsPrefs> {
    const data = await requestAgentWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebSessionTabsPrefs(data?.sessionTabs);
}

export async function saveAgentWebSessionTabsPrefs(
    config: AgentWebConfig,
    workspace: string,
    patch: Partial<AgentWebSessionTabsPrefs>
): Promise<void> {
    const data: Record<string, unknown> = {};
    if (patch.placement === 'top' || patch.placement === 'left') {
        data.placement = patch.placement;
    }
    if (patch.width !== undefined) {
        data.width = clampAgentWebSessionTabsWidth(patch.width);
    }
    await requestAgentWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sessionTabs: data }
    });
}

/** The browser's open-tab list is workspace state, like the TUI's restore set. */
export const AGENT_WEB_OPEN_SESSION_IDS_LIMIT = 50;

export function normalizeAgentWebOpenSessionIds(input: unknown): string[] {
    if (!Array.isArray(input)) {
        return [];
    }
    const seen = new Set<string>();
    const ids: string[] = [];
    for (const item of input) {
        const id = typeof item === 'string' ? item.trim() : '';
        if (!id || seen.has(id)) continue;
        seen.add(id);
        ids.push(id);
        if (ids.length >= AGENT_WEB_OPEN_SESSION_IDS_LIMIT) break;
    }
    return ids;
}

export async function loadAgentWebOpenSessionIds(config: AgentWebConfig, workspace: string): Promise<string[]> {
    const data = await requestAgentWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeAgentWebOpenSessionIds(data?.sessionTabs?.openSessionIds);
}

export async function saveAgentWebOpenSessionIds(config: AgentWebConfig, workspace: string, ids: readonly string[]): Promise<void> {
    await requestAgentWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sessionTabs: { openSessionIds: normalizeAgentWebOpenSessionIds(ids) } }
    });
}
