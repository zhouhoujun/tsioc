import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject, Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService, AgentWebSessionSearchMatch, AgentWebSessionSummary } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AgentWebWorkspaceService, type AgentWebWorkspaceContentMatch, type AgentWebWorkspaceSymbol } from '../web-console/workspace-service';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';
import { buildAgentWebPalette, buildAgentWebPaletteCommands, clampAgentWebPaletteIndex, type AgentWebPaletteItem } from './palette';
import { AgentWebPalettePanelComponent } from './palette-panel';
import { projectLabel, type WebBreadcrumb, type WebShellTab } from './shell-model';
import { createAgentWebTranslator, resolveAgentWebLocale, type AgentWebTranslator } from './web-i18n';

/** Browser shell: routed page plus Home/back/breadcrumb chrome. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet, AgentWebPalettePanelComponent],
    template: `
    <div class="agent-web-shell">
        <header class="agent-web-topbar" [attr.aria-label]="webText('home')">
            <button type="button" class="agent-web-app-button" [attr.aria-label]="webText('home')" [attr.title]="webText('home')" @click="goHome">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
                </svg>
            </button>
            <button type="button" class="agent-web-search-button" [attr.aria-label]="webText('searchAll')" [attr.title]="webText('searchAll') + ' (Ctrl+K)'" @click="searchSessions">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/>
                    <path d="m10.2 10.2 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                </svg>
            </button>
            <nav class="agent-web-shell-tabs" aria-label="Sessions">
                <button type="button" class="agent-web-shell-tab" v-for="tab in sessionTabs" trackBy="id"
                    [class]="tab.active ? 'is-active' : ''" @click="openTab(tab)">
                    <span class="agent-web-shell-tab-title">{{tab.title}}</span>
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)">✕</span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab">+</button>
            </nav>
            <button type="button" class="agent-web-more" v-if="hasSessionRoute" [attr.aria-label]="webText('sessionActions')"
                [attr.title]="webText('sessionActions')" [class]="sessionMenuOpen ? 'is-open' : ''" @click="toggleSessionMenu">⋯</button>
            <div class="agent-web-session-menu" v-if="sessionMenuOpen" role="menu">
                <button type="button" role="menuitem" @click="copySessionLink">{{webText('copyLink')}}</button>
                <button type="button" role="menuitem" @click="openWorkspaceFiles">{{webText('workspaceFiles')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/review')">{{webText('review')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/diff')">{{webText('diff')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/share')">{{webText('share')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/undo')">{{webText('undoTurn')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/redo')">{{webText('redoTurn')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/fork')">{{webText('forkSession')}}</button>
                <button type="button" role="menuitem" @click="exportSession">{{webText('exportSession')}}</button>
                <button type="button" role="menuitem" @click="openSessionSettings">{{webText('sessionSettings')}}</button>
            </div>
        </header>
        <nav class="agent-web-breadcrumb" aria-label="Breadcrumb" v-if="trail.length">
            <span class="agent-web-breadcrumb-item" v-for="(crumb, index) in trail" trackBy="url">
                <span class="agent-web-breadcrumb-sep" v-if="index > 0" aria-hidden="true">/</span>
                <button type="button" class="agent-web-breadcrumb-link" @click="open(crumb.url)">{{crumb.translationKey ? webText(crumb.translationKey) : crumb.label}}</button>
            </span>
        </nav>
        <div class="agent-web-shell-body"><router-outlet></router-outlet></div>
        <agent-web-palette-panel :open="paletteOpen" :query="paletteQuery" :items="paletteItems" :activeIndex="paletteIndex"
            :ariaLabel="webText('searchAll')" :placeholder="webText('searchAllPlaceholder')" :closeLabel="webText('closeTab')"
            :noResults="webText('noSearchResults')" :sessionsLabel="webText('paletteSessions')"
            :messagesLabel="webText('paletteMessages')" :filesLabel="webText('paletteFiles')" :symbolsLabel="webText('paletteSymbols')" :contentLabel="webText('paletteContent')" :commandsLabel="webText('paletteCommands')"
            @queryAction="setPaletteQuery" @navigateAction="navigatePalette" @submitAction="submitPalette"
            @chooseAction="choosePalette" @hoverAction="setPaletteIndex" @closeAction="closePalette"></agent-web-palette-panel>
        <div class="agent-web-toast" v-if="toast" role="status">
            <span>{{toast}}</span>
            <button type="button" [attr.aria-label]="webText('closeTab')" @click="dismissToast">✕</button>
        </div>
    </div>
    `
})
export class AgentWebShellComponent implements OnInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private firstSync = true;
    private internalDepth = 0;
    private refreshingTabs = false;
    private paletteSearchTimer?: ReturnType<typeof setTimeout>;
    private paletteVersion = 0; private catalogSessions: AgentWebSessionSummary[] = [];
    private paletteMatches: AgentWebSessionSearchMatch[] = []; private paletteFiles: string[] = [];
    private paletteContent: AgentWebWorkspaceContentMatch[] = []; private paletteSymbols: AgentWebWorkspaceSymbol[] = [];
    private readonly titles = new Map<string, string>();
    sessionTabs: WebShellTab[] = [];
    trail: WebBreadcrumb[] = [];
    currentPath = '/';
    paletteOpen = false;
    paletteQuery = '';
    paletteIndex = 0;
    paletteItems: AgentWebPaletteItem[] = [];
    sessionMenuOpen = false;
    toast = '';
    readonly webTranslator: AgentWebTranslator;

    constructor(
        readonly router: Router,
        private catalog: AgentWebSessionCatalogService,
        private workspace: AgentWebWorkspaceService,
        private consoleHost: AgentWebConsoleHostService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    /* The constructor is declared above so the template can use one shared
       translator instance for shell chrome and all routed page defaults. */

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }
    /*
     * Listener references are created in `onInit`. Component fields are
     * initialized before the reactive proxy exists, so arrow functions created
     * as field initializers would capture the raw instance and bypass the
     * proxy's set trap (state writes would never re-render).
     */
    private popHandler?: () => void;
    private focusHandler?: () => void;
    private visibilityHandler?: () => void;
    private keydownHandler?: (event: KeyboardEvent) => void;

    protected handlePop(): void {
        if (this.internalDepth > 0) {
            this.internalDepth -= 1;
        }
        void this.router.navigateByUrl(location.pathname || '/');
    }

    protected handleKeydown(event: KeyboardEvent): void {
        if (event.key === 'Escape' && (this.paletteOpen || this.sessionMenuOpen)) {
            event.preventDefault();
            this.paletteOpen = false;
            this.sessionMenuOpen = false;
            return;
        }
        if (!(event.ctrlKey || event.metaKey) || event.altKey) {
            return;
        }
        const key = event.key.toLowerCase();
        if (key !== 'k' && key !== 'p') {
            return;
        }
        event.preventDefault();
        event.stopImmediatePropagation();
        if (this.paletteOpen) {
            this.closePalette();
            return;
        }
        this.openPalette(key === 'p' ? '/' : '');
    }

    async onInit(): Promise<void> {
        this.popHandler = () => this.handlePop();
        this.focusHandler = () => { void this.refreshTabs(); };
        this.visibilityHandler = () => {
            if (document.visibilityState === 'visible') {
                void this.refreshTabs();
            }
        };
        this.keydownHandler = event => this.handleKeydown(event);
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            this.syncChrome();
            void this.refreshTabs();
            const url = this.router.url;
            if (url !== location.pathname) {
                if (this.firstSync) {
                    history.replaceState(null, '', url);
                } else {
                    history.pushState(null, '', url);
                    this.internalDepth += 1;
                }
            }
            this.firstSync = false;
        });
        window.addEventListener('popstate', this.popHandler);
        window.addEventListener('focus', this.focusHandler);
        document.addEventListener('visibilitychange', this.visibilityHandler);
        document.addEventListener('keydown', this.keydownHandler, true);
        if (!this.router.navigated) {
            await this.router.navigateByUrl(location.pathname || '/');
        } else {
            this.syncChrome();
        }
        await this.refreshTabs();
    }

    onDestroy(): void {
        this.subscription?.unsubscribe();
        if (this.popHandler) window.removeEventListener('popstate', this.popHandler);
        if (this.focusHandler) window.removeEventListener('focus', this.focusHandler);
        if (this.visibilityHandler) document.removeEventListener('visibilitychange', this.visibilityHandler);
        if (this.keydownHandler) document.removeEventListener('keydown', this.keydownHandler, true);
        this.clearPaletteSearch();
    }

    get hasSessionRoute(): boolean {
        return !!parseAgentConsoleRoute(this.currentPath);
    }

    goHome(): void {
        this.sessionMenuOpen = false;
        void this.router.navigateByUrl('/home');
    }

    /** Topbar search now opens the global palette instead of only Home. */
    searchSessions(): void {
        this.openPalette('');
    }

    open(url: string): void {
        this.sessionMenuOpen = false;
        if (url && url !== this.router.url) {
            void this.router.navigateByUrl(url);
        }
    }

    openTab(tab: WebShellTab): void {
        const url = this.catalog.route(tab.projectId, tab.id);
        if (url !== this.router.url) {
            void this.router.navigateByUrl(url);
        }
    }

    async createTab(): Promise<void> {
        const created = await this.catalog.create();
        if (!created) {
            return;
        }
        if (!this.sessionTabs.some(tab => tab.id === created.id)) {
            this.sessionTabs = [...this.sessionTabs, {
                id: created.id,
                title: created.title || created.id.slice(0, 12),
                projectId: created.projectId,
                active: false
            }];
            this.persistTabs();
        }
        await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
    }

    async closeTab(id: string, event?: Event): Promise<void> {
        event?.stopPropagation?.();
        const index = this.sessionTabs.findIndex(tab => tab.id === id);
        if (index < 0) {
            return;
        }
        const wasActive = this.sessionTabs[index].active;
        const remaining = this.sessionTabs.filter(tab => tab.id !== id);
        this.sessionTabs = remaining;
        this.persistTabs();
        if (!wasActive) {
            return;
        }
        const next = remaining[Math.min(index, remaining.length - 1)];
        await this.router.navigateByUrl(next ? this.catalog.route(next.projectId, next.id) : '/home');
    }

    /* ---------- Session actions (topbar ⋯) ---------- */

    toggleSessionMenu(): void {
        this.sessionMenuOpen = !this.sessionMenuOpen;
    }

    async copySessionLink(): Promise<void> {
        this.sessionMenuOpen = false;
        try {
            await navigator.clipboard?.writeText(location.href);
            this.showToast(this.webText('copiedLink'));
        } catch {
            this.showToast(location.href);
        }
    }

    runSessionCommand(command: string): void {
        this.sessionMenuOpen = false;
        void this.runConsoleCommand(command);
    }

    openSessionSettings(): void {
        this.sessionMenuOpen = false;
        this.open('/settings');
    }

    openWorkspaceFiles(): void {
        this.sessionMenuOpen = false;
        this.consoleHost.filesOpen = !this.consoleHost.filesOpen;
    }

    /** Download the current transcript as JSON (the gateway's export format). */
    async exportSession(): Promise<void> {
        this.sessionMenuOpen = false;
        const sessionId = this.activeSessionId;
        if (!sessionId) {
            this.showToast(this.webText('openSessionForCommand'));
            return;
        }
        try {
            const exported = await this.catalog.exportSession(sessionId, 'json');
            const blob = new Blob([exported.content], { type: exported.contentType });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = exported.fileName;
            link.rel = 'noopener';
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            this.showToast(this.webText('exportedSession', { name: exported.fileName }));
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : String(error));
        }
    }

    /* ---------- Global search / command palette ---------- */

    openPalette(query = ''): void {
        this.sessionMenuOpen = false;
        this.paletteOpen = true;
        this.paletteQuery = query;
        this.paletteIndex = 0;
        this.rebuildPalette();
        void this.loadPaletteSessions();
        this.focusPaletteInput();
    }

    closePalette(): void {
        this.paletteOpen = false;
        this.paletteQuery = '';
        this.paletteMatches = []; this.paletteFiles = []; this.paletteContent = []; this.paletteSymbols = [];
        this.paletteItems = [];
        this.paletteIndex = 0;
        this.clearPaletteSearch();
    }

    setPaletteQuery(value: string): void {
        this.paletteQuery = value;
        this.paletteIndex = 0;
        this.rebuildPalette();
        this.schedulePaletteSearch();
    }

    setPaletteIndex(index: number): void {
        this.paletteIndex = clampAgentWebPaletteIndex(index, this.paletteItems.length);
    }

    navigatePalette(delta: number): void {
        this.setPaletteIndex(this.paletteIndex + delta);
    }

    submitPalette(): void {
        const item = this.paletteItems[this.paletteIndex];
        if (item) {
            this.choosePalette(item);
        }
    }

    choosePalette(item: AgentWebPaletteItem): void {
        this.closePalette();
        if (item.url) {
            this.open(item.url);
            return;
        }
        if (item.command) {
            void this.runConsoleCommand(item.command);
            return;
        }
        if (item.file) {
            if (!this.hasSessionRoute) {
                this.showToast(this.webText('openSessionForCommand'));
                return;
            }
            this.consoleHost.openWorkspaceFile(item.file, item.line);
            return;
        }
        switch (item.id) {
            case 'command:new': void this.createTab(); return;
            case 'command:home': this.goHome(); return;
            case 'command:settings': this.open('/settings'); return;
            case 'command:teams': this.open('/teams'); return;
            default: return;
        }
    }

    protected rebuildPalette(): void {
        this.paletteItems = buildAgentWebPalette({
            query: this.paletteQuery,
            sessions: this.catalogSessions,
            matches: this.paletteMatches,
            files: this.paletteFiles,
            content: this.paletteContent,
            symbols: this.paletteSymbols,
            commands: buildAgentWebPaletteCommands(key => this.webText(key)),
            route: (projectId, sessionId) => this.catalog.route(projectId, sessionId),
            limit: 14
        });
        this.paletteIndex = clampAgentWebPaletteIndex(this.paletteIndex, this.paletteItems.length);
    }

    protected async loadPaletteSessions(): Promise<void> {
        try {
            this.catalogSessions = await this.catalog.list();
        } catch {
            this.catalogSessions = this.catalogSessions;
        }
        if (this.paletteOpen) {
            this.rebuildPalette();
        }
    }

    protected schedulePaletteSearch(): void {
        this.clearPaletteSearch();
        const query = this.paletteQuery.trim();
        if (query.length < 2 || query.startsWith('/')) {
            this.paletteMatches = []; this.paletteFiles = []; this.paletteContent = []; this.paletteSymbols = [];
            this.rebuildPalette();
            return;
        }
        const version = ++this.paletteVersion;
        this.paletteSearchTimer = setTimeout(() => {
            void Promise.all([
                this.catalog.search(query).catch(() => []),
                this.workspace.search(query).catch(() => []),
                this.workspace.searchContent(query).catch(() => []),
                this.workspace.searchSymbols(query).catch(() => [])
            ]).then(([matches, files, content, symbols]) => {
                if (version !== this.paletteVersion || !this.paletteOpen) {
                    return;
                }
                this.paletteMatches = matches; this.paletteFiles = files; this.paletteContent = content; this.paletteSymbols = symbols;
                this.rebuildPalette();
            });
        }, 180);
    }

    protected clearPaletteSearch(): void {
        if (this.paletteSearchTimer !== undefined) {
            clearTimeout(this.paletteSearchTimer);
            this.paletteSearchTimer = undefined;
        }
    }

    protected focusPaletteInput(): void {
        const focus = (): void => {
            (document.querySelector('.agent-web-palette-input') as HTMLInputElement | null)?.focus();
        };
        focus();
        Promise.resolve().then(focus);
        Promise.resolve().then(() => Promise.resolve().then(focus));
    }

    protected async runConsoleCommand(command: string): Promise<void> {
        if (!command) {
            return;
        }
        if (!this.hasSessionRoute || !this.consoleHost.hasConsole) {
            this.showToast(this.webText('openSessionForCommand'));
            return;
        }
        await this.consoleHost.command(command);
    }

    protected showToast(message: string): void {
        this.toast = message;
    }

    dismissToast(): void {
        this.toast = '';
    }

    /* ---------- Tabs / chrome ---------- */

    protected get activeSessionId(): string {
        const session = parseAgentConsoleRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        return session?.sessionId || '';
    }

    protected get tabStorageKey(): string {
        return `tsdi-agent-web-tabs:${this.config.workspace || 'workspace'}`;
    }

    protected restoreTabIds(): string[] {
        try {
            const parsed = JSON.parse(localStorage.getItem(this.tabStorageKey) || '[]');
            return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
        } catch {
            return [];
        }
    }

    protected persistTabs(): void {
        try {
            localStorage.setItem(this.tabStorageKey, JSON.stringify(this.sessionTabs.map(tab => tab.id)));
        } catch {
            // Storage can be unavailable in private/embedded contexts.
        }
    }

    protected async refreshTabs(): Promise<void> {
        if (this.refreshingTabs) {
            return;
        }
        this.refreshingTabs = true;
        try {
            const sessions = await this.catalog.list();
            this.catalogSessions = sessions;
            sessions.forEach(session => this.titles.set(session.id, session.title || session.id));
            const byId = new Map(sessions.map(session => [session.id, session]));
            const active = this.activeSessionId;
            let ids = this.sessionTabs.length
                ? this.sessionTabs.map(tab => tab.id)
                : this.restoreTabIds();
            if (active && !ids.includes(active)) {
                ids = [active, ...ids];
            }
            if (!ids.length && sessions[0]) {
                ids = [sessions[0].id];
            }
            const tabs: WebShellTab[] = [];
            for (const id of ids) {
                const session = byId.get(id);
                if (!session) {
                    if (id === active) {
                        const route = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0]);
                        tabs.push({ id, title: id.slice(0, 12), projectId: route?.projectId || 'workspace', active: true });
                    }
                    continue;
                }
                tabs.push({
                    id,
                    title: session.title || id.slice(0, 12),
                    projectId: session.projectId,
                    active: id === active
                });
            }
            this.sessionTabs = tabs;
            this.persistTabs();
        } catch {
            // Keep the current strip when the catalog is temporarily unavailable.
        } finally {
            this.refreshingTabs = false;
        }
        if (this.paletteOpen) {
            this.rebuildPalette();
        }
        this.syncChrome();
    }

    protected syncChrome(): void {
        const path = String(this.router.url || '/').split(/[?#]/)[0];
        this.currentPath = path;
        if (path === '/settings') {
            this.trail = [{ label: '', translationKey: 'settings', url: '/settings' }];
            return;
        }
        if (path === '/teams') {
            this.trail = [{ label: '', translationKey: 'teams', url: '/teams' }];
            return;
        }
        const session = parseAgentConsoleRoute(path);
        if (!session) {
            this.trail = [];
            return;
        }
        const tab = this.sessionTabs.find(item => item.id === session.sessionId);
        const title = tab?.title || this.titles.get(session.sessionId) || session.sessionId.slice(0, 12);
        this.trail = [
            { label: projectLabel(tab?.projectId || session.projectId), url: '/home' },
            { label: title, url: path }
        ];
    }
}

/** App module shared by every routed page. */
export function createAgentWebShellModule(config: AgentWebConfig, initialUrl: string) {
    config.localeState ??= { locale: resolveAgentWebLocale(config.locale) };
    @Module({
        imports: [HtmlTemplateModule, ComponentsModule, RouterModule.forRoot(AGENT_WEB_ROUTES, initialUrl)],
        providers: [
            { provide: AGENT_WEB_CONFIG, useValue: config },
            AgentWebSessionCatalogService,
            AgentWebTeamsService,
            AgentWebWorkspaceService,
            AgentWebConsoleHostService
        ]
    })
    class AgentWebShellModule { }
    return AgentWebShellModule;
}
