import { WebConfig } from './web-config';
import { requestWebRpc } from './agent-web-client';

/**
 * Browser UI preferences that are stored with the workspace, never in
 * `localStorage` (the gateway owns `.tsdi-agent/*.json`).
 *
 * Only whitelisted store files are writable through `settings.store.*`, so
 * panel widths live in `ui.json` next to theme/keymap/statusline.
 */
export interface WebSidePanelPrefs {
    reviewWidth: number;
    filesWidth: number;
}

export interface WebPanelBounds {
    min: number;
    max: number;
}

export const WEB_SIDE_PANEL_DEFAULTS: WebSidePanelPrefs = {
    reviewWidth: 560,
    filesWidth: 340
};

const PANEL_BOUNDS: Record<keyof WebSidePanelPrefs, WebPanelBounds> = {
    reviewWidth: { min: 360, max: 960 },
    filesWidth: { min: 240, max: 720 }
};

export function webPanelBounds(kind: keyof WebSidePanelPrefs): WebPanelBounds {
    return PANEL_BOUNDS[kind];
}

export function clampWebPanelWidth(kind: keyof WebSidePanelPrefs, value: unknown): number {
    const bounds = webPanelBounds(kind);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return WEB_SIDE_PANEL_DEFAULTS[kind];
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

/** Tolerate missing/partial/corrupt `ui.json` without resetting both panels. */
export function normalizeWebSidePanelPrefs(input: unknown): WebSidePanelPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        reviewWidth: clampWebPanelWidth('reviewWidth', source.reviewWidth ?? WEB_SIDE_PANEL_DEFAULTS.reviewWidth),
        filesWidth: clampWebPanelWidth('filesWidth', source.filesWidth ?? WEB_SIDE_PANEL_DEFAULTS.filesWidth)
    };
}

export async function loadWebSidePanelPrefs(config: WebConfig, workspace: string): Promise<WebSidePanelPrefs> {
    const data = await requestWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeWebSidePanelPrefs(data?.sidePanel);
}

export async function saveWebSidePanelWidth(config: WebConfig, workspace: string, kind: keyof WebSidePanelPrefs, value: number): Promise<void> {
    await requestWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sidePanel: { [kind]: clampWebPanelWidth(kind, value) } }
    });
}

/** Resizable workbench layout (chat rail + explorer | editor). */
export interface WebWorkbenchPrefs {
    chatWidth: number;
    explorerWidth: number;
}

export type WebWorkbenchWidthKind = keyof WebWorkbenchPrefs;

export const WEB_WORKBENCH_DEFAULTS: WebWorkbenchPrefs = {
    chatWidth: 480,
    explorerWidth: 260
};

const WORKBENCH_WIDTH_BOUNDS: Record<WebWorkbenchWidthKind, WebPanelBounds> = {
    chatWidth: { min: 360, max: 960 },
    explorerWidth: { min: 180, max: 480 }
};

export function webWorkbenchBounds(kind: WebWorkbenchWidthKind): WebPanelBounds {
    return WORKBENCH_WIDTH_BOUNDS[kind];
}

export function clampWebWorkbenchWidth(kind: WebWorkbenchWidthKind, value: unknown): number {
    const bounds = webWorkbenchBounds(kind);
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return WEB_WORKBENCH_DEFAULTS[kind];
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

export function normalizeWebWorkbenchPrefs(input: unknown): WebWorkbenchPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        chatWidth: clampWebWorkbenchWidth('chatWidth', source.chatWidth ?? WEB_WORKBENCH_DEFAULTS.chatWidth),
        explorerWidth: clampWebWorkbenchWidth('explorerWidth', source.explorerWidth ?? WEB_WORKBENCH_DEFAULTS.explorerWidth)
    };
}

export async function loadWebWorkbenchPrefs(config: WebConfig, workspace: string): Promise<WebWorkbenchPrefs> {
    const data = await requestWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeWebWorkbenchPrefs(data?.workbench);
}

export async function saveWebWorkbenchWidth(
    config: WebConfig,
    workspace: string,
    kind: WebWorkbenchWidthKind,
    value: number
): Promise<void> {
    await requestWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { workbench: { [kind]: clampWebWorkbenchWidth(kind, value) } }
    });
}

/** Workspace editor tabs restored per workspace (relative paths only). */
export interface WebEditorTabsPrefs {
    openPaths: string[];
    activePath: string;
}

export const WEB_EDITOR_TABS_DEFAULTS: WebEditorTabsPrefs = {
    openPaths: [],
    activePath: ''
};

export const AGENT_WEB_EDITOR_TABS_LIMIT = 30;

export function normalizeWebEditorTabPath(value: unknown): string {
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

export function normalizeWebEditorTabsPrefs(input: unknown): WebEditorTabsPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    const openPaths: string[] = [];
    if (Array.isArray(source.openPaths)) {
        for (const item of source.openPaths) {
            const path = normalizeWebEditorTabPath(item);
            if (!path || openPaths.includes(path)) continue;
            openPaths.push(path);
            if (openPaths.length >= AGENT_WEB_EDITOR_TABS_LIMIT) break;
        }
    }
    const requestedActive = normalizeWebEditorTabPath(source.activePath);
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

export async function loadWebEditorTabsPrefs(config: WebConfig, workspace: string): Promise<WebEditorTabsPrefs> {
    const data = await requestWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeWebEditorTabsPrefs(data?.editorTabs);
}

export async function saveWebEditorTabsPrefs(
    config: WebConfig,
    workspace: string,
    prefs: WebEditorTabsPrefs
): Promise<void> {
    const normalized = normalizeWebEditorTabsPrefs(prefs);
    await requestWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { editorTabs: normalized }
    });
}

/** Where the browser paints its session tabs: the top strip or a left rail. */
export type SessionTabsPlacement = 'top' | 'left';

export interface WebSessionTabsPrefs {
    placement: SessionTabsPlacement;
    width: number;
}

export const WEB_SESSION_TABS_DEFAULTS: WebSessionTabsPrefs = {
    placement: 'top',
    width: 232
};

export const AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS: WebPanelBounds = { min: 180, max: 420 };

export function clampWebSessionTabsWidth(value: unknown): number {
    const bounds = AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
        return WEB_SESSION_TABS_DEFAULTS.width;
    }
    return Math.max(bounds.min, Math.min(bounds.max, Math.round(value)));
}

export function normalizeWebSessionTabsPrefs(input: unknown): WebSessionTabsPrefs {
    const source = input && typeof input === 'object' && !Array.isArray(input) ? input as Record<string, unknown> : {};
    return {
        placement: source.placement === 'left' ? 'left' : 'top',
        width: clampWebSessionTabsWidth(source.width ?? WEB_SESSION_TABS_DEFAULTS.width)
    };
}

export async function loadWebSessionTabsPrefs(config: WebConfig, workspace: string): Promise<WebSessionTabsPrefs> {
    const data = await requestWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeWebSessionTabsPrefs(data?.sessionTabs);
}

export async function saveWebSessionTabsPrefs(
    config: WebConfig,
    workspace: string,
    patch: Partial<WebSessionTabsPrefs>
): Promise<void> {
    const data: Record<string, unknown> = {};
    if (patch.placement === 'top' || patch.placement === 'left') {
        data.placement = patch.placement;
    }
    if (patch.width !== undefined) {
        data.width = clampWebSessionTabsWidth(patch.width);
    }
    await requestWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sessionTabs: data }
    });
}

/** The browser's open-tab list is workspace state, like the TUI's restore set. */
export const AGENT_WEB_OPEN_SESSION_IDS_LIMIT = 50;

export function normalizeWebOpenSessionIds(input: unknown): string[] {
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

export async function loadWebOpenSessionIds(config: WebConfig, workspace: string): Promise<string[]> {
    const data = await requestWebRpc(config, 'settings.store.get', { name: 'ui.json', workspace });
    return normalizeWebOpenSessionIds(data?.sessionTabs?.openSessionIds);
}

export async function saveWebOpenSessionIds(config: WebConfig, workspace: string, ids: readonly string[]): Promise<void> {
    await requestWebRpc(config, 'settings.store.set', {
        name: 'ui.json', workspace, data: { sessionTabs: { openSessionIds: normalizeWebOpenSessionIds(ids) } }
    });
}
