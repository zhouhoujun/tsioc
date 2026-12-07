import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject, Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService, AgentWebSessionSearchMatch, AgentWebSessionSummary } from '../web-console/session-catalog';
import { AgentWebTeamsService } from '../web-console/teams-data';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AgentWebWorkspaceService, type AgentWebWorkspaceContentMatch, type AgentWebWorkspaceInfo, type AgentWebWorkspaceSymbol } from '../web-console/workspace-service';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';
import { buildAgentWebPalette, buildAgentWebPaletteCommands, clampAgentWebPaletteIndex, type AgentWebPaletteItem } from './palette';
import { AgentWebPalettePanelComponent } from './palette-panel';
import { SplitButtonComponent } from '@tsdi/components/common/split-button';
import { TabStateIndicatorComponent } from '@tsdi/components/common/tab-state-indicator';
import { resolveAgentConsoleTabMark, tabAttentionLabels, type AgentConsoleTabAttention } from '../src/AgentConsoleTabAttention';
import { AgentConsoleTabAttentionStream } from '../src/AgentConsoleTabAttentionStream';
import { buildReviewActionItems, runReviewActionItem } from './header-actions';
import { AgentConsoleComposerMetaComponent } from '../src/AgentConsoleComposerMeta';
import { type WebBreadcrumb, type WebShellTab } from './shell-model';
import { readWebShellTabIds, resolveWebShellTabs, writeWebShellTabIds } from './shell-tabs';
import { buildAgentWebProjectMenu, agentWebProjectLabel, agentWebProjectSettingsUrl, agentWebProjectSummary, loadAgentWebProjectInfo, resolveAgentWebProjectWorkspace, EMPTY_AGENT_WEB_PROJECT_INFO, type AgentWebProjectMenuItem } from './project-menu';
import { createAgentWebTranslator, resolveAgentWebLocale, type AgentWebTranslator } from './web-i18n';
/** Browser shell: routed page plus Home/back/breadcrumb chrome. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet, AgentWebPalettePanelComponent, AgentConsoleComposerMetaComponent, SplitButtonComponent, TabStateIndicatorComponent],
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
                    <ui-tab-state-indicator v-if="tabMark(tab.id)" :state="tabMark(tab.id)" :ariaLabel="tabMarkLabel(tab.id)"></ui-tab-state-indicator><span class="agent-web-shell-tab-title">{{tab.title}}</span>
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)">✕</span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab">+</button>
            </nav>
        </header>
        <div class="agent-web-surface"><header class="agent-web-surface-header" v-if="trail.length">
        <nav class="agent-web-breadcrumb" aria-label="Breadcrumb"><span class="agent-web-project-picker" v-if="hasSessionRoute"><button type="button" class="agent-web-breadcrumb-link agent-web-project-trigger" @click="toggleProjectMenu" [attr.aria-expanded]="projectMenuOpen" [attr.aria-label]="webText('projectDetails')">{{currentProjectLabel}}<span class="agent-web-project-caret" aria-hidden="true">⌄</span></button><div class="agent-web-project-menu agent-web-project-details" v-if="projectMenuOpen" role="dialog" [attr.aria-label]="webText('projectDetails')"><strong>{{currentProjectLabel}}</strong><small v-if="projectSummary.workspace">{{projectSummary.workspace}}</small><small v-if="projectSummary.gitAvailable">{{projectSummary.branch}}</small><small v-else>{{projectSummary.unavailable}}</small><small v-if="projectSummary.gitAvailable">{{projectSummary.changes}}</small><button type="button" @click="openProjectSettings">{{webText('projectSettings')}}</button><hr><div class="agent-web-project-switch" v-if="projectMenu.length"><small>{{webText('switchProject')}}</small><button type="button" role="menuitem" v-for="project in projectMenu" trackBy="id" @click="chooseProject(project)"><strong>{{project.label}}</strong><small v-if="project.workspace">{{project.workspace}}</small></button></div><div v-else>{{webText('noTrustedProjects')}}</div></div></span><span class="agent-web-breadcrumb-item" v-for="(crumb, index) in trail" trackBy="url"><span class="agent-web-breadcrumb-sep" v-if="index > 0 || hasSessionRoute" aria-hidden="true">/</span><button type="button" class="agent-web-breadcrumb-link" @click="open(crumb.url)">{{crumb.translationKey ? webText(crumb.translationKey) : crumb.label}}</button></span></nav>
        <agent-console-composer-meta class="agent-web-header-meta" v-if="hasSessionRoute && consoleState" :state="consoleState" headerMode="true"></agent-console-composer-meta>
        <div class="agent-web-surface-actions" v-if="hasSessionRoute">
            <ui-split-button class="agent-web-header-split" :label="webText('review')" :ariaLabel="webText('review')" :menuLabel="webText('sessionActions')" :items="reviewActionItems" @action="reviewAction" @selectAction="reviewSelectAction"></ui-split-button><button type="button" class="agent-web-header-action" @click="openWorkspaceFiles">{{webText('workspaceFiles')}}</button>
            <button type="button" class="agent-web-more" [attr.aria-label]="webText('sessionActions')" [attr.title]="webText('sessionActions')" [class]="sessionMenuOpen ? 'is-open' : ''" @click="toggleSessionMenu">⋯</button>
            <div class="agent-web-session-menu" v-if="sessionMenuOpen" role="menu">
                <button type="button" role="menuitem" @click="copySessionLink">{{webText('copyLink')}}</button>
                <button type="button" role="menuitem" @click="openReviewFromMenu">{{webText('review')}}</button>
                <button type="button" role="menuitem" @click="openWorkspaceFiles">{{webText('workspaceFiles')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/undo')">{{webText('undoTurn')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/redo')">{{webText('redoTurn')}}</button>
                <button type="button" role="menuitem" @click="runSessionCommand('/fork')">{{webText('forkSession')}}</button>
                <button type="button" role="menuitem" @click="exportSession">{{webText('exportSession')}}</button>
                <button type="button" role="menuitem" @click="openSessionSettings">{{webText('sessionSettings')}}</button><button type="button" role="menuitem" @click="runSessionCommand('/sidebar')">{{webText('sessionInfo')}}</button>
            </div>
        </div></header>
        <div class="agent-web-shell-body"><router-outlet></router-outlet></div></div>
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
    private cancelPaletteSearch?: () => void;
    private catalogSessions: AgentWebSessionSummary[] = [];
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
    projectMenuOpen = false;
    projectMenu: AgentWebProjectMenuItem[] = [];
    projectInfo: AgentWebWorkspaceInfo = EMPTY_AGENT_WEB_PROJECT_INFO;
    toast = '';
    consoleState?: any; private unsubscribeState?: () => void;
    sessionTabAttention: Record<string, AgentConsoleTabAttention | undefined> = {};
    private watchTabs?: (ids: string[]) => void;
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
    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }
    private popHandler?: () => void;
    private focusHandler?: () => void;
    private visibilityHandler?: () => void;
    private keydownHandler?: (event: KeyboardEvent) => void;
    private pointerHandler?: (event: Event) => void;
    protected handlePop(): void {
        if (this.internalDepth > 0) {
            this.internalDepth -= 1;
        }
        void this.router.navigateByUrl(location.pathname || '/');
    }
    protected handleKeydown(event: KeyboardEvent): void {
        if (event.key === 'Escape' && (this.paletteOpen || this.sessionMenuOpen || this.projectMenuOpen)) {
            event.preventDefault();
            this.paletteOpen = false;
            this.sessionMenuOpen = false;
            this.projectMenuOpen = false;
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
        const stream = new AgentConsoleTabAttentionStream(this.config, this, () => this.activeSessionId);
        this.watchTabs = ids => stream.watch(ids);
        this.popHandler = () => this.handlePop();
        this.focusHandler = () => { void this.refreshTabs(); };
        this.visibilityHandler = () => {
            if (document.visibilityState === 'visible') {
                void this.refreshTabs();
            }
        };
        this.keydownHandler = event => this.handleKeydown(event);
        this.pointerHandler = event => {
            const target = event.target as Element | null;
            if (this.projectMenuOpen && !target?.closest?.('.agent-web-project-picker')) {
                this.projectMenuOpen = false;
            }
            if (this.sessionMenuOpen && !target?.closest?.('.agent-web-surface-actions')) {
                this.sessionMenuOpen = false;
            }
        };
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            this.syncChrome();
            void this.refreshTabs().then(() => this.refreshProjectInfo());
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
        document.addEventListener('pointerdown', this.pointerHandler, true);
        if (!this.router.navigated) {
            await this.router.navigateByUrl(location.pathname || '/');
        } else {
            this.syncChrome();
        }
        await this.refreshTabs();
        this.unsubscribeState = this.consoleHost.subscribeState?.((state) => { this.consoleState = state; });
    }
    onDestroy(): void {
        this.watchTabs?.([]);
        this.unsubscribeState?.();
        this.subscription?.unsubscribe();
        if (this.popHandler) window.removeEventListener('popstate', this.popHandler);
        if (this.focusHandler) window.removeEventListener('focus', this.focusHandler);
        if (this.visibilityHandler) document.removeEventListener('visibilitychange', this.visibilityHandler);
        if (this.keydownHandler) document.removeEventListener('keydown', this.keydownHandler, true);
        if (this.pointerHandler) document.removeEventListener('pointerdown', this.pointerHandler, true);
        this.clearPaletteSearch();
    }
    get hasSessionRoute(): boolean {
        return !!parseAgentConsoleRoute(this.currentPath);
    }
    goHome(): void {
        this.sessionMenuOpen = false;
        void this.router.navigateByUrl('/home');
    }
    searchSessions(): void {
        this.openPalette('');
    }
    open(url: string): void {
        this.sessionMenuOpen = false;
        this.projectMenuOpen = false;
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

    toggleSessionMenu(): void {
        this.sessionMenuOpen = !this.sessionMenuOpen;
    }

    get currentProjectLabel(): string {
        return agentWebProjectLabel(this.projectInfo.metadata.name, this.activeSession?.projectId || '');
    }

    /** Same formatted rows the terminal `/project info` prints. */
    get projectSummary() {
        return agentWebProjectSummary(this.projectInfo, this.webTranslator);
    }

    protected get activeSession(): AgentWebSessionSummary | undefined {
        const id = this.activeSessionId;
        return id ? this.catalogSessions.find(session => session.id === id) : undefined;
    }

    async refreshProjectInfo(): Promise<void> {
        this.projectInfo = this.hasSessionRoute
            ? await loadAgentWebProjectInfo(ws => this.workspace.info(ws), resolveAgentWebProjectWorkspace(this.activeSession?.workspace, this.currentPath) || undefined)
            : EMPTY_AGENT_WEB_PROJECT_INFO;
    }

    async toggleProjectMenu(): Promise<void> {
        this.projectMenuOpen = !this.projectMenuOpen;
        if (!this.projectMenuOpen) return;
        this.projectMenu = buildAgentWebProjectMenu(this.catalogSessions);
        await this.refreshProjectInfo();
    }

    openProjectSettings(): void {
        this.projectMenuOpen = false;
        this.open(agentWebProjectSettingsUrl(resolveAgentWebProjectWorkspace(this.activeSession?.workspace, this.currentPath) || undefined));
    }

    async chooseProject(project: AgentWebProjectMenuItem): Promise<void> {
        this.projectMenuOpen = false;
        const session = this.catalogSessions.find(item => item.id === project.sessionId);
        if (session) await this.router.navigateByUrl(this.catalog.route(session.projectId, session.id));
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
    get reviewActionItems(): any[] { return buildReviewActionItems((key: string) => this.webText(key)); }
    get reviewAction(): () => void { return () => this.runSessionCommand('/review diff'); }
    openReviewFromMenu(): void { this.sessionMenuOpen = false; this.reviewAction(); }
    get reviewSelectAction(): (item: any) => void { return (item: any) => runReviewActionItem(item, (command: string) => this.runSessionCommand(command)); }
    openSessionSettings(): void {
        this.sessionMenuOpen = false;
        this.open('/settings');
    }

    openWorkspaceFiles(): void {
        this.sessionMenuOpen = false;
        this.consoleHost.toggleWorkspaceFiles();
    }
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
        } catch { /* Keep the existing palette catalog. */ }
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
        const controller = new AbortController();
        const timer = setTimeout(() => {
            const options = { signal: controller.signal };
            void Promise.all([
                this.catalog.search(query, options).catch(() => []),
                this.workspace.search(query, 20, options).catch(() => []),
                this.workspace.searchContent(query, 12, options).catch(() => []),
                this.workspace.searchSymbols(query, 12, options).catch(() => [])
            ]).then(([matches, files, content, symbols]) => {
                if (controller.signal.aborted || !this.paletteOpen) return;
                this.paletteMatches = matches; this.paletteFiles = files; this.paletteContent = content; this.paletteSymbols = symbols;
                this.rebuildPalette();
            });
        }, 180);
        this.cancelPaletteSearch = () => {
            clearTimeout(timer);
            controller.abort();
        };
    }
    protected clearPaletteSearch(): void {
        this.cancelPaletteSearch?.();
        this.cancelPaletteSearch = undefined;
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
        if (!command) return;
        if (!this.hasSessionRoute || !this.consoleHost.hasConsole) {
            this.showToast(this.webText('openSessionForCommand'));
            return;
        }
        if (/^\/review(?:\s|$)/.test(command)) return this.consoleHost.openReview(command);
        await this.consoleHost.command(command);
    }

    protected showToast(message: string): void { this.toast = message; }
    dismissToast(): void { this.toast = ''; }

    protected get activeSessionId(): string {
        const session = parseAgentConsoleRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        return session?.sessionId || '';
    }

    tabMark(id: string) { return resolveAgentConsoleTabMark(this.sessionTabAttention[id]); }
    tabMarkLabel(id: string) { const mark = this.tabMark(id); return mark ? this.webText(tabAttentionLabels[mark]) : ''; }

    protected persistTabs(): void {
        this.watchTabs?.(this.sessionTabs.map(tab => tab.id));
        writeWebShellTabIds(this.config.workspace || '', this.sessionTabs.map(tab => tab.id));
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
            const ids = this.sessionTabs.length ? this.sessionTabs.map(tab => tab.id) : readWebShellTabIds(this.config.workspace || '');
            const route = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0]);
            this.sessionTabs = resolveWebShellTabs({
                ids,
                sessions,
                activeId: route?.sessionId || '',
                activeProjectId: route?.projectId,
                titleOf: id => this.titles.get(id)
            });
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
        const id = this.activeSessionId;
        const attention = this.sessionTabAttention[id];
        if (attention?.unread) this.sessionTabAttention[id] = { ...attention, unread: false };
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
        // The project is the interactive header entry; the trail only carries
        // the session title so the project name is not a second Home link.
        this.trail = [{ label: title, url: path }];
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
