import type { AgentWebConsoleHostService } from '../web-console/console-host';
import type { AgentWebSessionCatalogService, AgentWebSessionSearchMatch } from '../web-console/session-catalog';
import type { AgentWebConfig } from '../web-console/web-config';
import type { AgentWebWorkspaceContentMatch, AgentWebWorkspaceService, AgentWebWorkspaceSymbol } from '../web-console/workspace-service';
import { AgentWebPaletteItem } from './palette';
import type { AgentWebSessionCopyKind } from './session-copy';

/**
 * Palette behaviour for the routed shell. Kept out of `shell.ts` so the shell
 * stays a thin route/tab host (source-size budget) while the palette owns its
 * query debounce and content search.
 */
export interface AgentWebShellPaletteHost {
    paletteOpen: boolean;
    paletteQuery: string;
    paletteIndex: number;
    paletteItems: AgentWebPaletteItem[];
    paletteMatches: AgentWebSessionSearchMatch[];
    paletteFiles: string[];
    paletteContent: AgentWebWorkspaceContentMatch[];
    paletteSymbols: AgentWebWorkspaceSymbol[];
    catalogSessions: Array<{ id: string; title: string }>;
    sessionMenuOpen: boolean;
    readonly catalog: AgentWebSessionCatalogService;
    readonly workspace: AgentWebWorkspaceService;
    readonly consoleHost: AgentWebConsoleHostService;
    readonly config: AgentWebConfig;
    readonly hasSessionRoute: boolean;
    webText(key: string, params?: Record<string, unknown>): string;
    rebuildPalette(): void;
    open(url: string): void;
    createTab(): Promise<void>;
    goHome(): void;
    runConsoleCommand(command: string): Promise<void>;
    showToast(message: string): void;
    setPaletteSearchCancel(cancel?: () => void): void;
    copySessionValue?(kind: AgentWebSessionCopyKind): boolean;
}

export function openShellPalette(host: AgentWebShellPaletteHost, query = ''): void {
    host.sessionMenuOpen = false;
    host.paletteOpen = true;
    host.paletteQuery = query;
    host.paletteIndex = 0;
    host.rebuildPalette();
    void loadShellPaletteSessions(host);
    focusShellPaletteInput();
}

export function closeShellPalette(host: AgentWebShellPaletteHost): void {
    host.paletteOpen = false;
    host.paletteQuery = '';
    host.paletteMatches = [];
    host.paletteFiles = [];
    host.paletteContent = [];
    host.paletteSymbols = [];
    host.paletteItems = [];
    host.paletteIndex = 0;
    clearShellPaletteSearch(host);
}

export function setShellPaletteQuery(host: AgentWebShellPaletteHost, value: string): void {
    host.paletteQuery = value;
    host.paletteIndex = 0;
    host.rebuildPalette();
    scheduleShellPaletteSearch(host);
}

export function submitShellPalette(host: AgentWebShellPaletteHost): void {
    const item = host.paletteItems[host.paletteIndex];
    if (item) chooseShellPalette(host, item);
}

export function chooseShellPalette(host: AgentWebShellPaletteHost, item: AgentWebPaletteItem): void {
    closeShellPalette(host);
    if (item.url) {
        host.open(item.url);
        return;
    }
    if (item.command) {
        void host.runConsoleCommand(item.command);
        return;
    }
    if (item.file) {
        if (!host.hasSessionRoute) {
            host.showToast(host.webText('openSessionForCommand'));
            return;
        }
        host.consoleHost.openWorkspaceFile(item.file, item.line);
        return;
    }
    switch (item.id) {
        case 'command:new': void host.createTab(); return;
        case 'command:home': host.goHome(); return;
        case 'command:automations': host.open('/automations'); return;
        case 'command:settings': host.open('/settings'); return;
        case 'command:teams': host.open('/teams'); return;
        case 'command:previous-message':
            host.consoleHost.state?.navigateUserMessageAction?.(-1);
            return;
        case 'command:next-message':
            host.consoleHost.state?.navigateUserMessageAction?.(1);
            return;
        case 'command:copy-session-id':
        case 'command:copy-project-id': {
            const kind: AgentWebSessionCopyKind = item.id === 'command:copy-session-id' ? 'session-id' : 'project-id';
            if (!host.copySessionValue?.(kind)) {
                host.showToast(host.webText('openSessionForCommand'));
            }
            return;
        }
        default: return;
    }
}

async function loadShellPaletteSessions(host: AgentWebShellPaletteHost): Promise<void> {
    try {
        host.catalogSessions = await host.catalog.list();
    } catch {
        // Keep the existing palette catalog.
    }
    if (host.paletteOpen) host.rebuildPalette();
}

export function scheduleShellPaletteSearch(host: AgentWebShellPaletteHost): void {
    clearShellPaletteSearch(host);
    const query = host.paletteQuery.trim();
    if (query.length < 2 || query.startsWith('/')) {
        host.paletteMatches = [];
        host.paletteFiles = [];
        host.paletteContent = [];
        host.paletteSymbols = [];
        host.rebuildPalette();
        return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
        const options = { signal: controller.signal };
        void Promise.all([
            host.catalog.search(query, options).catch(() => []),
            host.workspace.search(query, 20, options).catch(() => []),
            host.workspace.searchContent(query, 12, options).catch(() => []),
            host.workspace.searchSymbols(query, 12, options).catch(() => [])
        ]).then(([matches, files, content, symbols]) => {
            if (controller.signal.aborted || !host.paletteOpen) return;
            host.paletteMatches = matches;
            host.paletteFiles = files;
            host.paletteContent = content;
            host.paletteSymbols = symbols;
            host.rebuildPalette();
        });
    }, 180);
    host.setPaletteSearchCancel(() => {
        clearTimeout(timer);
        controller.abort();
    });
}

export function clearShellPaletteSearch(host: AgentWebShellPaletteHost): void {
    host.setPaletteSearchCancel(undefined);
}

export function focusShellPaletteInput(): void {
    const focus = (): void => {
        (document.querySelector('.agent-web-palette-input') as HTMLInputElement | null)?.focus();
    };
    focus();
    Promise.resolve().then(focus);
    Promise.resolve().then(() => Promise.resolve().then(focus));
}
