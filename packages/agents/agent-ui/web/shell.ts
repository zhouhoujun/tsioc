import { Component, NoReactive, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { isObservable, tap, type Observable } from 'rxjs';
import { Inject, Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentUiModule } from '../src/agent-ui.module';
import { WEB_CONFIG, WebConfig } from '../web-console/web-config';
import { WebSessionCatalogService, WebSessionSummary } from '../web-console/session-catalog';
import { WebWorkspaceService, type WebWorkspaceInfo } from '../web-console/workspace-service';
import { WebConsoleHostService } from '../web-console/console-host';
import { AGENT_WEB_ROUTE_PROVIDERS } from './shell-route-providers';
import { parseRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';
import { CommandPaletteComponent } from '../src/CommandPaletteComponent';
import type { CommandPaletteAdapter } from '../src/CommandPaletteAdapter';
import { SplitButtonComponent } from '@tsdi/components/ui/split-button';
import { IconDirective } from '@tsdi/components/ui/icon';
import { TabStateIndicatorComponent } from '@tsdi/components/ui/tab-state-indicator';
import { resolveTabMark, tabAttentionLabels, type TabAttention } from '../src/TabAttention';
import { buildReviewActionItems, runReviewActionItem } from '../src/SessionMenuModel';
import { buildWebExtensionItems } from '../src/SessionMenuModel';
import { ComposerMetaComponent } from '../src/ComposerMeta';
import { type WebBreadcrumb, type WebShellTab } from './shell-model';
import { createWebShellAttentionStream, createWebShellSession, dropWebShellTab, endWebShellTabDrag, openWebShellTab, overWebShellTabDrag, startWebShellTabDrag, refreshWebShellTabs, persistWebShellTabIds, restoreWebShellTabIds, renameWebShellTab, syncWebShellChrome, openWebShellTabContext, runWebShellTabContext, reopenClosedWebShellTab, closeWebShellTab, handleWebShellTabShortcut } from './shell-tabs';
import { SplitterComponent } from '@tsdi/components/ui/splitter';
import {
    WEB_SESSION_TABS_DEFAULTS,
    AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS,
    SessionTabsPlacement,
    clampWebSessionTabsWidth,
    loadWebSessionTabsPrefs,
    saveWebSessionTabsPrefs
} from '../web-console/ui-prefs';
import { buildWebProjectMenu, loadWebProjectMetadata, projectLabel, agentWebProjectDetails, observeWebProjectInfo, EMPTY_WEB_PROJECT_INFO, type WebProjectMenuItem } from '../src/ProjectMenuModel';
import { webProjectSettingsUrl, resolveWebProjectWorkspace } from './project-menu';
import { ProjectMenuComponent } from '../src/ProjectMenuComponent';
import { createWebTranslator, resolveWebLocale, type WebTranslator } from './web-i18n';
import { downloadWebFile } from '../web-console/download';
import { buildWebSessionCopyItems, type WebSessionCopyItem, type WebSessionCopyKind } from '../src/SessionCopyModel';
import { copyWebSessionItem } from '../web-console/clipboard';
/** Browser shell: routed page plus Home/back/breadcrumb chrome. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet, CommandPaletteComponent, ComposerMetaComponent, ProjectMenuComponent, SplitButtonComponent, TabStateIndicatorComponent, SplitterComponent, IconDirective],
    template: `
    <div class="agent-web-shell" [attr.data-tabs-rail]="tabsPlacement" @click="closeTabContext()">
        <header class="agent-web-topbar" [attr.aria-label]="webText('home')">
            <button type="button" class="agent-web-app-button" [attr.aria-label]="webText('home')" [attr.title]="webText('home')" @click="goHome">
                <icon name="layout" size="sm" aria-hidden="true"></icon>
            </button>
            <button type="button" [class]="currentPath === '/automations' ? 'agent-web-search-button is-active' : 'agent-web-search-button'" [attr.aria-label]="webText('automations')" [attr.title]="webText('automations')" @click="open('/automations')"><icon name="context" size="sm" aria-hidden="true"></icon></button>
            <button type="button" class="agent-web-search-button" [attr.aria-label]="webText('searchAll')" [attr.title]="webText('searchAll') + ' (Ctrl+K)'" @click="searchSessions">
                <icon name="search" size="sm" aria-hidden="true"></icon>
            </button>
            <nav class="agent-web-shell-tabs" [attr.aria-label]="webText('sessions')" role="tablist" aria-orientation="horizontal">
                <button type="button" class="agent-web-shell-tab" v-for="tab in sessionTabs" trackBy="id"
                    [class]="tabClass(tab)" @click="openTab(tab)" draggable="true" [attr.data-session-id]="tab.id"
                    @dragstart="startTabDrag(tab, $event)" @dragover="dragOverTab(tab, $event)" @drop="dropTab(tab, $event)" @dragend="endTabDrag()" @contextmenu="openTabContext(tab, $event)">
                    <ui-tab-state-indicator v-if="tabMark(tab.id)" :state="tabMark(tab.id)" :ariaLabel="tabMarkLabel(tab.id)"></ui-tab-state-indicator><span v-if="renamingTabId !== tab.id" class="agent-web-shell-tab-title" @dblclick="beginTabRename(tab, $event)">{{tab.title}}</span><input v-else class="agent-web-shell-tab-rename" type="text" autofocus="true" value="{{tab.title}}" @keydown="onTabRenameKeydown(tab, $event)" @blur="commitTabRename(tab, $event)" />
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)"><icon name="close" size="sm" aria-hidden="true"></icon></span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab"><icon name="plus" size="sm" aria-hidden="true"></icon></button>
            </nav>
        </header>
        <div class="agent-web-shell-main">
        <aside class="agent-web-tab-rail" style="--agent-web-tab-rail-width:{{tabRailWidth}}px" [attr.aria-label]="webText('sessions')">
            <nav class="agent-web-shell-tabs" role="tablist" aria-orientation="vertical">
                <button type="button" class="agent-web-shell-tab" v-for="tab in sessionTabs" trackBy="id"
                    [class]="tabClass(tab)" @click="openTab(tab)" draggable="true" [attr.data-session-id]="tab.id"
                    @dragstart="startTabDrag(tab, $event)" @dragover="dragOverTab(tab, $event)" @drop="dropTab(tab, $event)" @dragend="endTabDrag()" @contextmenu="openTabContext(tab, $event)">
                    <ui-tab-state-indicator v-if="tabMark(tab.id)" :state="tabMark(tab.id)" :ariaLabel="tabMarkLabel(tab.id)"></ui-tab-state-indicator><span v-if="renamingTabId !== tab.id" class="agent-web-shell-tab-title" @dblclick="beginTabRename(tab, $event)">{{tab.title}}</span><input v-else class="agent-web-shell-tab-rename" type="text" autofocus="true" value="{{tab.title}}" @keydown="onTabRenameKeydown(tab, $event)" @blur="commitTabRename(tab, $event)" />
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)"><icon name="close" size="sm" aria-hidden="true"></icon></span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab"><icon name="plus" size="sm" aria-hidden="true"></icon></button>
            </nav>
            <ui-splitter class="agent-web-tab-resize" direction="horizontal" pane="start"
                :value="tabRailWidth" :min="tabRailMin" :max="tabRailMax" :step="16"
                :ariaLabel="resizeTabsLabel" @resizeAction="resizeTabRail" @resizeEndAction="persistTabRailWidth"></ui-splitter>
        </aside>
        <div class="agent-web-surface"><header class="agent-web-surface-header" v-if="trail.length">
        <nav class="agent-web-breadcrumb" aria-label="Breadcrumb"><agent-project-menu v-if="hasSessionRoute" :open="projectMenuOpen" :details="projectDetails" :projects="projectMenu"
                :labels="projectMenuLabels" @toggleAction="toggleProjectMenu" @settingsAction="openProjectSettings"
                @selectProjectAction="chooseProject"></agent-project-menu><span class="agent-web-breadcrumb-item" v-for="(crumb, index) in trail" trackBy="url"><span class="agent-web-breadcrumb-sep" v-if="index > 0 || hasSessionRoute" aria-hidden="true">/</span><button type="button" class="agent-web-breadcrumb-link" @click="open(crumb.url)">{{crumb.translationKey ? webText(crumb.translationKey) : crumb.label}}</button></span></nav>
        <agent-composer-meta class="agent-web-header-meta" v-if="hasSessionRoute && consoleState" :state="consoleState" headerMode="true"></agent-composer-meta>
        <div class="agent-web-surface-actions" v-if="hasSessionRoute">
            <button type="button" class="agent-web-more" [attr.aria-label]="webText('sessionActions')" [attr.title]="webText('sessionActions')" [class]="sessionMenuOpen ? 'is-open' : ''" @click="toggleSessionMenu"><icon name="more" size="sm" aria-hidden="true"></icon></button>
            <ui-split-button class="agent-web-header-split" :ariaLabel="webText('review')" icon="layout-right" :menuLabel="webText('sessionActions')" :items="runReviewActionItems" @action="reviewAction" @selectAction="reviewSelectAction"></ui-split-button>
            <div class="agent-web-session-menu" v-if="sessionMenuOpen" role="menu">
                <div class="agent-web-session-menu-section"><span class="agent-web-session-menu-title">{{webText('extensions')}}</span><button type="button" role="menuitem" v-for="item in extensionItems" trackBy="id" @click="openExtensions(item.id)"><icon :name="item.icon" size="sm"></icon><span class="agent-web-session-menu-label">{{item.label}}</span><span class="agent-web-session-menu-count">{{item.count}}</span><icon class="agent-web-session-menu-chevron" name="chevron-right" size="xs"></icon></button></div><div class="agent-web-session-menu-separator" role="separator"></div>
                <button type="button" role="menuitem" v-for="item in sessionCopyItems" trackBy="id" @click="copySessionValue(item.id)"><icon name="copy" size="sm"></icon><span>{{item.label}}</span></button>
                <button type="button" role="menuitem" @click="openReviewFromMenu"><icon name="diff" size="sm"></icon><span>{{webText('review')}}</span></button>
                <button type="button" role="menuitem" @click="openWorkspaceFiles"><icon name="folder" size="sm"></icon><span>{{webText('workspaceFiles')}}</span></button>
                <button type="button" role="menuitem" @click="runSessionCommand('/undo')"><icon name="undo" size="sm"></icon><span>{{webText('undoTurn')}}</span></button>
                <button type="button" role="menuitem" @click="runSessionCommand('/redo')"><icon name="redo" size="sm"></icon><span>{{webText('redoTurn')}}</span></button>
                <button type="button" role="menuitem" @click="runSessionCommand('/fork')"><icon name="git-branch" size="sm"></icon><span>{{webText('forkSession')}}</span></button>
                <button type="button" role="menuitem" @click="exportSession"><icon name="export" size="sm"></icon><span>{{webText('exportSession')}}</span></button>
                <button type="button" role="menuitem" @click="openSessionSettings"><icon name="settings" size="sm"></icon><span>{{webText('sessionSettings')}}</span></button><button type="button" role="menuitem" @click="runSessionCommand('/sidebar')"><icon name="info" size="sm"></icon><span>{{webText('sessionInfo')}}</span></button>
                <button type="button" role="menuitem" @click="toggleTabsPlacement"><icon name="layout" size="sm"></icon><span>{{tabsPlacement === 'left' ? webText('tabsToTop') : webText('tabsToRail')}}</span></button>
            </div>
        </div></header>
        <div class="agent-web-shell-body"><router-outlet></router-outlet></div></div></div>
        <div class="agent-web-tab-context" v-if="tabContextOpen" role="menu" style="left:{{tabContextX}}px; top:{{tabContextY}}px">
            <button type="button" role="menuitem" @click="runTabContext('rename')">{{webText('rename')}}</button>
            <button type="button" role="menuitem" @click="runTabContext('close')">{{webText('closeTab')}}</button>
            <button type="button" role="menuitem" @click="runTabContext('closeOthers')">{{webText('closeOthers')}}</button>
            <button type="button" role="menuitem" @click="runTabContext('closeRight')">{{webText('closeRight')}}</button>
        </div>
        <agent-command-palette :seedQuery="paletteSeedQuery" :open="paletteOpen" :labels="paletteLabels" :adapter="paletteAdapter"
            @closeAction="closePalette"></agent-command-palette>
        <div class="agent-web-toast" v-if="toast" role="status">
            <span>{{toast}}</span>
            <button type="button" [attr.aria-label]="webText('closeTab')" @click="dismissToast"><icon name="close" size="sm" aria-hidden="true"></icon></button>
        </div>
    </div>
    `
})
export class WebShellComponent implements OnInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private firstSync = true;
    private internalDepth = 0;
    refreshingTabs = false;
    catalogSessions: WebSessionSummary[] = [];
    readonly titles = new Map<string, string>();
    sessionTabs: WebShellTab[] = [];
    recentlyClosedTabs: WebShellTab[] = [];
    /** Workspace-store restore set; cleared once projected into `sessionTabs`. */
    restoredTabIds?: string[];
    restorePromise?: Promise<void>;
    savedTabSignature = '';
    tabSaves = Promise.resolve();
    draggingTabId = '';
    dragOverTabId = '';
    renamingTabId = '';
    tabContextOpen = false;
    tabContextId = '';
    tabContextX = 0;
    tabContextY = 0;
    /** Session-tab placement preference (browser only; the TUI keeps its top strip). */
    tabsPlacement: SessionTabsPlacement = WEB_SESSION_TABS_DEFAULTS.placement;
    tabRailWidth = WEB_SESSION_TABS_DEFAULTS.width;
    private railWorkspace = '';
    private railSaves = Promise.resolve();
    private pendingRailWidth?: { workspace: string; value: number };
    trail: WebBreadcrumb[] = [];
    currentPath = '/';
    paletteOpen = false;
    paletteSeedQuery = '';
    @ViewChild(CommandPaletteComponent) @NoReactive() private paletteRef?: CommandPaletteComponent;
    sessionMenuOpen = false;
    projectMenuOpen = false;
    projectMenu: WebProjectMenuItem[] = [];
    projectInfo: WebWorkspaceInfo | Observable<WebWorkspaceInfo> = EMPTY_WEB_PROJECT_INFO;
    @NoReactive() private latestProjectInfo: WebWorkspaceInfo = EMPTY_WEB_PROJECT_INFO;
    toast = '';
    consoleState?: any; private unsubscribeState?: () => void;
    sessionTabAttention: Record<string, TabAttention | undefined> = {};
    watchTabs?: (ids: string[]) => void;
    readonly webTranslator: WebTranslator;
    constructor(
        readonly router: Router,
        readonly catalog: WebSessionCatalogService,
        readonly workspace: WebWorkspaceService,
        readonly consoleHost: WebConsoleHostService,
        @Inject(WEB_CONFIG) readonly config: WebConfig
    ) {
        this.webTranslator = createWebTranslator(config.localeState || config.locale);
    }
    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }
    get untitledTabTitle(): string { return this.webText('newSession'); }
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
            this.paletteSeedQuery = '';
            this.sessionMenuOpen = false;
            this.projectMenuOpen = false;
            return;
        }
        if (handleWebShellTabShortcut(this, event)) {
            return;
        }
        const key = event.key.toLowerCase();
        const mod = event.ctrlKey || event.metaKey;
        if (mod && event.shiftKey && key === 't' || event.altKey && event.shiftKey && key === 't') {
            event.preventDefault();
            event.stopImmediatePropagation();
            if (!this.reopenClosedTab()) {
                this.showToast(this.webText('noClosedTabs'));
            }
            return;
        }
        if (mod && event.altKey && !event.shiftKey && (key === 'r' || key === 't' || key === 'p')) {
            event.preventDefault(); event.stopImmediatePropagation();
            if (key === 'r') void this.consoleHost.openReview(); else if (key === 't') this.consoleHost.showTerminalWorkbench(); else this.consoleHost.showWorkspaceFiles();
            return;
        }
        if (!mod || event.altKey) {
            return;
        }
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
        const stream = createWebShellAttentionStream(this.config, this, () => this.activeSessionId, () => { void this.refreshTabs(); });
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
            void this.refreshTabs().then(() => {
                this.refreshProjectInfo();
                void this.loadTabsRail();
            });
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
        await this.loadTabsRail();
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
    }
    get hasSessionRoute(): boolean {
        return !!parseRoute(this.currentPath);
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
    openTab(tab: WebShellTab): void { openWebShellTab(this, tab); }

    async createTab(): Promise<void> { await createWebShellSession(this, this.untitledTabTitle); }

    startTabDrag(tab: WebShellTab, event?: DragEvent): void { startWebShellTabDrag(this, tab.id, event); }
    dragOverTab(tab: WebShellTab, event?: DragEvent): void { overWebShellTabDrag(this, tab.id, event); }
    dropTab(tab: WebShellTab, event?: DragEvent): void { dropWebShellTab(this, tab.id, event); }
    endTabDrag(): void { endWebShellTabDrag(this); }
    tabClass(tab: WebShellTab): string {
        return `${tab.active ? 'is-active' : ''} ${this.draggingTabId === tab.id ? 'is-dragging' : ''} ${this.dragOverTabId === tab.id ? 'is-drop-target' : ''}`.trim();
    }

    async closeTab(id: string, event?: Event): Promise<void> { await closeWebShellTab(this, id, event); }

    reopenClosedTab(): boolean { return reopenClosedWebShellTab(this); }

    toggleSessionMenu(): void {
        this.sessionMenuOpen = !this.sessionMenuOpen;
    }

    get tabRailMin(): number { return AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS.min; }
    get tabRailMax(): number { return AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS.max; }
    get resizeTabsLabel(): string { return this.webText('resizeTabRail'); }

    /** Workspace whose `ui.json` owns the tab layout (session route first). */
    get workspacePath(): string {
        const parsed = parseRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        const projectId = String(parsed?.projectId || '');
        if (projectId.startsWith('workspace:')) return projectId.slice('workspace:'.length);
        return this.activeSession?.workspace || this.config.workspace || '';
    }

    toggleTabsPlacement(): void {
        this.sessionMenuOpen = false;
        const placement: SessionTabsPlacement = this.tabsPlacement === 'left' ? 'top' : 'left';
        this.tabsPlacement = placement;
        const workspace = this.workspacePath;
        if (workspace) this.queueRailSave(workspace, { placement });
    }

    resizeTabRail(width: number): void {
        const next = clampWebSessionTabsWidth(width);
        if (next === this.tabRailWidth) return;
        this.tabRailWidth = next;
        this.pendingRailWidth = { workspace: this.workspacePath, value: next };
    }

    persistTabRailWidth(): void {
        const pending = this.pendingRailWidth;
        if (!pending) return;
        this.pendingRailWidth = undefined;
        if (pending.workspace) this.queueRailSave(pending.workspace, { width: pending.value });
    }

    private queueRailSave(workspace: string, patch: { placement?: SessionTabsPlacement; width?: number }): void {
        this.railSaves = this.railSaves
            .then(() => saveWebSessionTabsPrefs(this.config, workspace, patch))
            .catch(error => console.warn('Unable to save session tab layout', error));
    }

    protected async loadTabsRail(): Promise<void> {
        const workspace = this.workspacePath;
        if (!workspace || workspace === this.railWorkspace) return;
        this.railWorkspace = workspace;
        try {
            const prefs = await loadWebSessionTabsPrefs(this.config, workspace);
            if (this.workspacePath !== workspace) return;
            this.tabsPlacement = prefs.placement;
            this.tabRailWidth = prefs.width;
        } catch {
            // Keep the top strip when the workspace store is unavailable.
        }
    }

    private get currentProjectInfo(): WebWorkspaceInfo { const value: any = this.projectInfo; return value && !isObservable(value) ? value : (this.latestProjectInfo || EMPTY_WEB_PROJECT_INFO); }
    get currentProjectLabel(): string { return projectLabel(this.activeSession?.projectId || this.currentProjectInfo.workspace || ''); }
    get projectDetails() { return agentWebProjectDetails(this.currentProjectInfo, this.currentProjectLabel, this.activeSession?.projectId || this.currentProjectInfo.workspace, this.webTranslator); }
    get projectMenuLabels(): Record<string, string> { return { projectDetails: this.webText('projectDetails'), projectWorkspace: this.webText('projectWorkspace'), projectSettings: this.webText('projectSettings'), switchProject: this.webText('switchProject'), noTrustedProjects: this.webText('noTrustedProjects') }; }

    protected get activeSession(): WebSessionSummary | undefined {
        const id = this.activeSessionId;
        return id ? this.catalogSessions.find(session => session.id === id) : undefined;
    }

    async refreshProjectInfo(): Promise<void> {
        if (!this.hasSessionRoute) { this.latestProjectInfo = this.projectInfo = EMPTY_WEB_PROJECT_INFO; return; }
        const workspace = resolveWebProjectWorkspace(this.activeSession?.workspace, this.currentPath) || undefined; const service = this.workspace;
        const source = observeWebProjectInfo(workspace, ws => service.info(ws), typeof (service as any).info$ === 'function' ? ws => (service as any).info$(ws) : undefined);
        this.projectInfo = source.pipe(tap(info => { this.latestProjectInfo = info; }));
    }

    async toggleProjectMenu(): Promise<void> {
        this.projectMenuOpen = !this.projectMenuOpen;
        if (!this.projectMenuOpen) return;
        this.projectMenu = buildWebProjectMenu(this.catalogSessions);
        await Promise.all([this.refreshProjectInfo(), this.refreshProjectMenu()]);
    }

    protected async refreshProjectMenu(): Promise<void> {
        const metadata = await loadWebProjectMetadata(this.catalogSessions, workspace => this.workspace.projectMetadata(workspace));
        this.projectMenu = buildWebProjectMenu(this.catalogSessions, metadata);
    }

    openProjectSettings(): void {
        this.projectMenuOpen = false;
        this.open(webProjectSettingsUrl(resolveWebProjectWorkspace(this.activeSession?.workspace, this.currentPath) || undefined));
    }

    async chooseProject(project: WebProjectMenuItem): Promise<void> {
        this.projectMenuOpen = false;
        const session = this.catalogSessions.find(item => item.id === project.sessionId);
        if (session) await this.router.navigateByUrl(this.catalog.route(session.projectId, session.id));
    }

    get sessionCopyItems(): WebSessionCopyItem[] {
        const session = this.activeSession || (this.activeSessionId
            ? { id: this.activeSessionId, title: '', projectId: parseRoute(String(this.currentPath || '').split(/[?#]/)[0])?.projectId || '' }
            : undefined);
        return buildWebSessionCopyItems(session, key => this.webText(key), typeof location !== 'undefined' ? location.href : '');
    }
    copySessionValue(kind: WebSessionCopyKind): boolean {
        const item = this.sessionCopyItems.find(entry => entry.id === kind);
        if (!item) return false;
        void copyWebSessionItem(this, item);
        return true;
    }
    runSessionCommand(command: string): void {
        this.sessionMenuOpen = false;
        void this.runConsoleCommand(command);
    }
    get extensionItems(): any[] { return buildWebExtensionItems(this.consoleState || this.consoleHost.state, (key, fallback) => this.webText(key) || fallback); }
    openExtensions(kind: string): void { this.sessionMenuOpen = false; this.open(`/settings?section=${encodeURIComponent(kind)}`); }
    get runReviewActionItems(): any[] { return buildReviewActionItems((key: string) => this.webText(key)); }
    get reviewAction(): () => void { return () => { this.sessionMenuOpen = false; if (this.consoleHost.reviewOpen) this.consoleHost.closeReview(); else this.runSessionCommand('/review diff'); }; }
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
            downloadWebFile(exported.fileName, exported.content, exported.contentType);
            this.showToast(this.webText('exportedSession', { name: exported.fileName }));
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : String(error));
        }
    }

    openPalette(query = ''): void {
        this.paletteSeedQuery = String(query || '');
        this.paletteOpen = true;
        this.paletteRef?.openWithQuery(this.paletteSeedQuery);
    }

    closePalette(): void {
        this.paletteOpen = false;
        this.paletteSeedQuery = '';
    }

    get paletteLabels(): Record<string, string> {
        const keys = [
            'searchAll', 'searchAllPlaceholder', 'closeTab', 'noSearchResults', 'paletteSessions',
            'paletteMessages', 'paletteFiles', 'paletteSymbols', 'paletteContent', 'paletteCommands',
            'newSession', 'home', 'automations', 'jumpToMessage', 'previousMessage', 'nextMessage',
            'settings', 'teams', 'review', 'diff', 'share', 'copySessionIdCommand', 'copyProjectIdCommand',
            'help', 'openSessionForCommand'
        ];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    get paletteAdapter(): CommandPaletteAdapter {
        return {
            listSessions: () => this.catalog.list().catch(() => []),
            searchSessions: (query, options) => this.catalog.search(query, options),
            searchFiles: (query, limit, options) => this.workspace.search(query, limit, options),
            searchContent: (query, limit, options) => this.workspace.searchContent(query, limit, options),
            searchSymbols: (query, limit, options) => this.workspace.searchSymbols(query, limit, options),
            route: (projectId, sessionId) => this.catalog.route(projectId, sessionId),
            openUrl: (url) => this.open(url),
            runCommand: (command) => this.runConsoleCommand(command),
            hasSessionRoute: () => this.hasSessionRoute,
            openFile: (file, line) => this.consoleHost.openWorkspaceFile(file, line),
            createSession: () => this.createTab(),
            goHome: () => this.goHome(),
            copySessionValue: (kind) => this.copySessionValue(kind),
            navigateMessage: (direction) => { this.consoleHost.state?.navigateUserMessageAction?.(direction); },
            showToast: (message) => this.showToast(message)
        };
    }

    async runConsoleCommand(command: string): Promise<void> {
        if (!command) return;
        if (!this.hasSessionRoute || !this.consoleHost.hasConsole) {
            this.showToast(this.webText('openSessionForCommand'));
            return;
        }
        if (/^\/review(?:\s|$)/.test(command)) return this.consoleHost.openReview(command);
        await this.consoleHost.command(command);
    }

    showToast(message: string): void { this.toast = message; }
    dismissToast(): void { this.toast = ''; }

    protected get activeSessionId(): string {
        const session = parseRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        return session?.sessionId || '';
    }

    tabMark(id: string) { return resolveTabMark(this.sessionTabAttention[id]); }
    tabMarkLabel(id: string) { const mark = this.tabMark(id); return mark ? this.webText(tabAttentionLabels[mark]) : ''; }

    persistTabs(): void {
        persistWebShellTabIds(this, this.sessionTabs.map(tab => tab.id));
    }

    protected restoreTabs(): Promise<void> { return restoreWebShellTabIds(this); }

    async refreshTabs(): Promise<void> {
        await this.restoreTabs();
        if (!(await refreshWebShellTabs(this))) {
            return;
        }
        if (this.paletteOpen) {
            void this.paletteRef?.refreshSessions();
        }
        this.syncChrome();
    }

    beginTabRename(tab: WebShellTab, event?: Event): void { event?.stopPropagation?.(); this.renamingTabId = tab.id; }

    onTabRenameKeydown(tab: WebShellTab, event: KeyboardEvent): void {
        if (event?.key === 'Escape') {
            event.preventDefault?.();
            event.stopPropagation?.();
            this.renamingTabId = '';
        } else if (event?.key === 'Enter') {
            event.preventDefault?.();
            event.stopPropagation?.();
            void this.commitTabRename(tab, event);
        }
    }

    async commitTabRename(tab: WebShellTab, event?: Event): Promise<void> {
        if (this.renamingTabId !== tab.id) {
            return;
        }
        const title = String((event?.target as HTMLInputElement)?.value || '');
        this.renamingTabId = '';
        if (!(await renameWebShellTab(this, tab.id, title)) && title.trim()) {
            this.showToast(this.webText('renameFailed'));
        }
    }

    protected syncChrome(): void { syncWebShellChrome(this); }

    openTabContext(tab: WebShellTab, event?: MouseEvent): void { openWebShellTabContext(this, tab.id, event); }

    closeTabContext(): void {
        if (this.tabContextOpen) {
            this.tabContextOpen = false;
        }
    }

    runTabContext(action: 'rename' | 'close' | 'closeOthers' | 'closeRight'): void { runWebShellTabContext(this, action); }
}
/** App module shared by every routed page. */
export function createWebShellModule(config: WebConfig, initialUrl: string) {
    config.localeState ??= { locale: resolveWebLocale(config.locale) };
    @Module({
        imports: [HtmlTemplateModule, ComponentsModule, AgentUiModule, RouterModule.forRoot(AGENT_WEB_ROUTES, initialUrl)],
        providers: [
            { provide: WEB_CONFIG, useValue: config },
            ...AGENT_WEB_ROUTE_PROVIDERS
        ]
    })
    class WebShellModule { }
    return WebShellModule;
}
