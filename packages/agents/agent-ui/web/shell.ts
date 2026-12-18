import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject, Module } from '@tsdi/ioc';
import { Router, RouterModule, RouterOutlet } from '@tsdi/components/router';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebSessionCatalogService, AgentWebSessionSearchMatch, AgentWebSessionSummary } from '../web-console/session-catalog';
import { AgentWebWorkspaceService, type AgentWebWorkspaceContentMatch, type AgentWebWorkspaceInfo, type AgentWebWorkspaceSymbol } from '../web-console/workspace-service';
import { AgentWebConsoleHostService } from '../web-console/console-host';
import { AGENT_WEB_ROUTE_PROVIDERS } from './shell-route-providers';
import { parseAgentConsoleRoute } from '../web-console/routing';
import { AGENT_WEB_ROUTES } from './routes';
import { buildAgentWebPalette, buildAgentWebPaletteCommands, clampAgentWebPaletteIndex, type AgentWebPaletteItem } from './palette';
import {
    chooseShellPalette,
    clearShellPaletteSearch,
    closeShellPalette,
    openShellPalette,
    setShellPaletteQuery,
    submitShellPalette
} from './shell-palette';
import { AgentWebPalettePanelComponent } from './palette-panel';
import { SplitButtonComponent } from '@tsdi/components/ui/split-button';
import { IconDirective } from '@tsdi/components/ui/icon';
import { TabStateIndicatorComponent } from '@tsdi/components/ui/tab-state-indicator';
import { resolveAgentConsoleTabMark, tabAttentionLabels, type AgentConsoleTabAttention } from '../src/AgentConsoleTabAttention';
import { buildReviewActionItems, runReviewActionItem } from './header-actions';
import { buildAgentWebExtensionItems } from './shell-extensions';
import { AgentConsoleComposerMetaComponent } from '../src/AgentConsoleComposerMeta';
import { type WebBreadcrumb, type WebShellTab } from './shell-model';
import { createWebShellAttentionStream, createWebShellSession, dropWebShellTab, endWebShellTabDrag, openWebShellTab, overWebShellTabDrag, startWebShellTabDrag, refreshWebShellTabs, persistWebShellTabIds, restoreWebShellTabIds, renameWebShellTab, syncWebShellChrome, openWebShellTabContext, runWebShellTabContext, reopenClosedWebShellTab, closeWebShellTab, handleWebShellTabShortcut } from './shell-tabs';
import { ResizeHandleComponent } from '@tsdi/components/ui/resize-handle';
import {
    AGENT_WEB_SESSION_TABS_DEFAULTS,
    AGENT_WEB_SESSION_TABS_WIDTH_BOUNDS,
    AgentWebSessionTabsPlacement,
    clampAgentWebSessionTabsWidth,
    loadAgentWebSessionTabsPrefs,
    saveAgentWebSessionTabsPrefs
} from '../web-console/ui-prefs';
import { buildAgentWebProjectMenu, loadAgentWebProjectMetadata, agentWebProjectLabel, agentWebProjectSettingsUrl, agentWebProjectDetails, loadAgentWebProjectInfo, resolveAgentWebProjectWorkspace, EMPTY_AGENT_WEB_PROJECT_INFO, type AgentWebProjectMenuItem } from './project-menu';
import { createAgentWebTranslator, resolveAgentWebLocale, type AgentWebTranslator } from './web-i18n';
import { downloadAgentWebFile } from '../web-console/download';
/** Browser shell: routed page plus Home/back/breadcrumb chrome. */
@Component({
    selector: 'agent-web-shell',
    imports: [RouterOutlet, AgentWebPalettePanelComponent, AgentConsoleComposerMetaComponent, SplitButtonComponent, TabStateIndicatorComponent, ResizeHandleComponent, IconDirective],
    template: `
    <div class="agent-web-shell" [attr.data-tabs-rail]="tabsPlacement" @click="closeTabContext()">
        <header class="agent-web-topbar" [attr.aria-label]="webText('home')">
            <button type="button" class="agent-web-app-button" [attr.aria-label]="webText('home')" [attr.title]="webText('home')" @click="goHome">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <path d="M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
                </svg>
            </button>
            <button type="button" [class]="currentPath === '/automations' ? 'agent-web-search-button is-active' : 'agent-web-search-button'" [attr.aria-label]="webText('automations')" [attr.title]="webText('automations')" @click="open('/automations')"><svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><circle cx="8" cy="8" r="5.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 4.8V8l2.4 1.6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg></button>
            <button type="button" class="agent-web-search-button" [attr.aria-label]="webText('searchAll')" [attr.title]="webText('searchAll') + ' (Ctrl+K)'" @click="searchSessions">
                <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
                    <circle cx="7" cy="7" r="4.2" fill="none" stroke="currentColor" stroke-width="1.3"/>
                    <path d="m10.2 10.2 3 3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                </svg>
            </button>
            <nav class="agent-web-shell-tabs" [attr.aria-label]="webText('sessions')" role="tablist" aria-orientation="horizontal">
                <button type="button" class="agent-web-shell-tab" v-for="tab in sessionTabs" trackBy="id"
                    [class]="tabClass(tab)" @click="openTab(tab)" draggable="true" [attr.data-session-id]="tab.id"
                    @dragstart="startTabDrag(tab, $event)" @dragover="dragOverTab(tab, $event)" @drop="dropTab(tab, $event)" @dragend="endTabDrag()" @contextmenu="openTabContext(tab, $event)">
                    <ui-tab-state-indicator v-if="tabMark(tab.id)" :state="tabMark(tab.id)" :ariaLabel="tabMarkLabel(tab.id)"></ui-tab-state-indicator><span v-if="renamingTabId !== tab.id" class="agent-web-shell-tab-title" @dblclick="beginTabRename(tab, $event)">{{tab.title}}</span><input v-else class="agent-web-shell-tab-rename" type="text" autofocus="true" value="{{tab.title}}" @keydown="onTabRenameKeydown(tab, $event)" @blur="commitTabRename(tab, $event)" />
                    <span class="agent-web-shell-tab-close" role="button" [attr.aria-label]="webText('closeTab')"
                        @click="closeTab(tab.id, $event)">✕</span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab">+</button>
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
                        @click="closeTab(tab.id, $event)">✕</span>
                </button>
                <button type="button" class="agent-web-shell-tab-new" [attr.aria-label]="webText('newSession')" [attr.title]="webText('newSession')"
                    @click="createTab">+</button>
            </nav>
            <ui-resize-handle class="agent-web-tab-resize" direction="horizontal" edge="end"
                :value="tabRailWidth" :min="tabRailMin" :max="tabRailMax" :step="16"
                :ariaLabel="resizeTabsLabel" @resizeAction="resizeTabRail" @resizeEndAction="persistTabRailWidth"></ui-resize-handle>
        </aside>
        <div class="agent-web-surface"><header class="agent-web-surface-header" v-if="trail.length">
        <nav class="agent-web-breadcrumb" aria-label="Breadcrumb"><span class="agent-web-project-picker" v-if="hasSessionRoute"><button type="button" class="agent-web-breadcrumb-link agent-web-project-trigger" [class]="projectMenuOpen ? 'is-open' : ''" @click="toggleProjectMenu" [attr.aria-expanded]="projectMenuOpen" [attr.aria-label]="webText('projectDetails')"><span class="agent-web-project-avatar" [style]="projectDetails.avatar.style"><img v-if="projectDetails.avatar.iconUrl" :src="projectDetails.avatar.iconUrl" alt="" /><span v-else>{{projectDetails.avatar.glyph}}</span></span><span class="agent-web-project-trigger-label">{{projectDetails.label}}</span><svg class="agent-web-project-caret" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false"><path d="m3 4.5 3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="agent-web-project-menu agent-web-project-details" v-if="projectMenuOpen" role="menu" [attr.aria-label]="webText('projectDetails')"><div class="agent-web-project-row agent-web-project-current"><span class="agent-web-project-avatar" [style]="projectDetails.avatar.style"><img v-if="projectDetails.avatar.iconUrl" :src="projectDetails.avatar.iconUrl" alt="" /><span v-else>{{projectDetails.avatar.glyph}}</span></span><strong class="agent-web-project-row-label">{{projectDetails.label}}</strong></div><div class="agent-web-project-row"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="1.8" y="2.6" width="12.4" height="8.4" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5.4 13.4h5.2M8 11v2.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span class="agent-web-project-row-value">{{webText('projectWorkspace')}}</span></div><div class="agent-web-project-row" v-if="projectDetails.gitAvailable"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="4" cy="3.2" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="4" cy="12.8" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="12" cy="4.8" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4 4.9v6.2M12 6.5c0 2.5-2.5 3.2-4.7 3.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span class="agent-web-project-row-value">{{projectDetails.branch}}</span></div><div class="agent-web-project-row" v-if="projectDetails.gitAvailable"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><rect x="2.4" y="2" width="11.2" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M5.3 5.5h5.4M5.3 8h5.4M5.3 10.5h3.2" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span class="agent-web-project-row-value">{{projectDetails.changes}}</span></div><div class="agent-web-project-row" v-if="!projectDetails.gitAvailable"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><circle cx="4" cy="3.2" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="4" cy="12.8" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><circle cx="12" cy="4.8" r="1.7" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M4 4.9v6.2M12 6.5c0 2.5-2.5 3.2-4.7 3.5" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg><span class="agent-web-project-row-value">{{projectDetails.gitUnavailable}}</span></div><div class="agent-web-project-row"><svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false"><path d="M2 4.4c0-.7.5-1.2 1.2-1.2h3l1.3 1.5h5.3c.7 0 1.2.5 1.2 1.2v5.7c0 .7-.5 1.2-1.2 1.2H3.2c-.7 0-1.2-.5-1.2-1.2z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg><small class="agent-web-project-path" [attr.title]="projectDetails.workspace">{{projectDetails.workspace || projectDetails.workspaceUnavailable}}</small></div><div class="agent-web-project-separator" role="separator"></div><button type="button" class="agent-web-project-row agent-web-project-settings" role="menuitem" @click="openProjectSettings"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" focusable="false"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/></svg><span class="agent-web-project-row-value">{{webText('projectSettings')}}</span></button><div class="agent-web-project-separator" role="separator"></div><div class="agent-web-project-switch" v-if="projectMenu.length"><small class="agent-web-project-switch-title">{{webText('switchProject')}}</small><button type="button" role="menuitem" v-for="project in projectMenu" trackBy="id" @click="chooseProject(project)"><span class="agent-web-project-avatar" [style]="project.avatar.style"><img v-if="project.avatar.iconUrl" :src="project.avatar.iconUrl" alt="" /><span v-else>{{project.avatar.glyph}}</span></span><span class="agent-web-project-switch-copy"><strong>{{project.label}}</strong><small v-if="project.workspace">{{project.workspace}}</small></span></button></div><div class="agent-web-project-empty" v-else>{{webText('noTrustedProjects')}}</div></div></span><span class="agent-web-breadcrumb-item" v-for="(crumb, index) in trail" trackBy="url"><span class="agent-web-breadcrumb-sep" v-if="index > 0 || hasSessionRoute" aria-hidden="true">/</span><button type="button" class="agent-web-breadcrumb-link" @click="open(crumb.url)">{{crumb.translationKey ? webText(crumb.translationKey) : crumb.label}}</button></span></nav>
        <agent-console-composer-meta class="agent-web-header-meta" v-if="hasSessionRoute && consoleState" :state="consoleState" headerMode="true"></agent-console-composer-meta>
        <div class="agent-web-surface-actions" v-if="hasSessionRoute">
            <button type="button" class="agent-web-more" [attr.aria-label]="webText('sessionActions')" [attr.title]="webText('sessionActions')" [class]="sessionMenuOpen ? 'is-open' : ''" @click="toggleSessionMenu">⋯</button>
            <ui-split-button class="agent-web-header-split" :ariaLabel="webText('review')" icon="layout-right" :menuLabel="webText('sessionActions')" :items="reviewActionItems" @action="reviewAction" @selectAction="reviewSelectAction"></ui-split-button>
            <div class="agent-web-session-menu" v-if="sessionMenuOpen" role="menu">
                <div class="agent-web-session-menu-section"><span class="agent-web-session-menu-title">{{webText('extensions')}}</span><button type="button" role="menuitem" v-for="item in extensionItems" trackBy="id" @click="openExtensions(item.id)"><icon :name="item.icon" size="sm"></icon><span class="agent-web-session-menu-label">{{item.label}}</span><span class="agent-web-session-menu-count">{{item.count}}</span><icon class="agent-web-session-menu-chevron" name="chevron-right" size="xs"></icon></button></div><div class="agent-web-session-menu-separator" role="separator"></div>
                <button type="button" role="menuitem" @click="copySessionLink"><icon name="copy" size="sm"></icon><span>{{webText('copyLink')}}</span></button>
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
    refreshingTabs = false;
    cancelPaletteSearch?: () => void;
    catalogSessions: AgentWebSessionSummary[] = [];
    paletteMatches: AgentWebSessionSearchMatch[] = []; paletteFiles: string[] = [];
    paletteContent: AgentWebWorkspaceContentMatch[] = []; paletteSymbols: AgentWebWorkspaceSymbol[] = [];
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
    tabsPlacement: AgentWebSessionTabsPlacement = AGENT_WEB_SESSION_TABS_DEFAULTS.placement;
    tabRailWidth = AGENT_WEB_SESSION_TABS_DEFAULTS.width;
    private railWorkspace = '';
    private railSaves = Promise.resolve();
    private pendingRailWidth?: { workspace: string; value: number };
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
    watchTabs?: (ids: string[]) => void;
    readonly webTranslator: AgentWebTranslator;
    constructor(
        readonly router: Router,
        readonly catalog: AgentWebSessionCatalogService,
        readonly workspace: AgentWebWorkspaceService,
        readonly consoleHost: AgentWebConsoleHostService,
        @Inject(AGENT_WEB_CONFIG) readonly config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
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
        clearShellPaletteSearch(this);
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
        const parsed = parseAgentConsoleRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        const projectId = String(parsed?.projectId || '');
        if (projectId.startsWith('workspace:')) return projectId.slice('workspace:'.length);
        return this.activeSession?.workspace || this.config.workspace || '';
    }

    toggleTabsPlacement(): void {
        this.sessionMenuOpen = false;
        const placement: AgentWebSessionTabsPlacement = this.tabsPlacement === 'left' ? 'top' : 'left';
        this.tabsPlacement = placement;
        const workspace = this.workspacePath;
        if (workspace) this.queueRailSave(workspace, { placement });
    }

    resizeTabRail(width: number): void {
        const next = clampAgentWebSessionTabsWidth(width);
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

    private queueRailSave(workspace: string, patch: { placement?: AgentWebSessionTabsPlacement; width?: number }): void {
        this.railSaves = this.railSaves
            .then(() => saveAgentWebSessionTabsPrefs(this.config, workspace, patch))
            .catch(error => console.warn('Unable to save session tab layout', error));
    }

    protected async loadTabsRail(): Promise<void> {
        const workspace = this.workspacePath;
        if (!workspace || workspace === this.railWorkspace) return;
        this.railWorkspace = workspace;
        try {
            const prefs = await loadAgentWebSessionTabsPrefs(this.config, workspace);
            if (this.workspacePath !== workspace) return;
            this.tabsPlacement = prefs.placement;
            this.tabRailWidth = prefs.width;
        } catch {
            // Keep the top strip when the workspace store is unavailable.
        }
    }

    get currentProjectLabel(): string { return agentWebProjectLabel(this.projectInfo.metadata.name, this.activeSession?.projectId || ''); }
    get projectDetails() { return agentWebProjectDetails(this.projectInfo, this.currentProjectLabel, this.activeSession?.projectId || this.projectInfo.workspace, this.webTranslator); }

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
        await Promise.all([this.refreshProjectInfo(), this.refreshProjectMenu()]);
    }

    protected async refreshProjectMenu(): Promise<void> {
        const metadata = await loadAgentWebProjectMetadata(this.catalogSessions, workspace => this.workspace.projectMetadata(workspace));
        this.projectMenu = buildAgentWebProjectMenu(this.catalogSessions, metadata);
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
    get extensionItems(): any[] { return buildAgentWebExtensionItems(this.consoleState || this.consoleHost.state, (key, fallback) => this.webText(key) || fallback); }
    openExtensions(kind: string): void { this.sessionMenuOpen = false; this.open(`/settings?section=integrations&extension=${encodeURIComponent(kind)}`); }
    get reviewActionItems(): any[] { return buildReviewActionItems((key: string) => this.webText(key)); }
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
            downloadAgentWebFile(exported.fileName, exported.content, exported.contentType);
            this.showToast(this.webText('exportedSession', { name: exported.fileName }));
        } catch (error) {
            this.showToast(error instanceof Error ? error.message : String(error));
        }
    }

    openPalette(query = ''): void { openShellPalette(this, query); }

    closePalette(): void { closeShellPalette(this); }

    setPaletteQuery(value: string): void { setShellPaletteQuery(this, value); }

    setPaletteIndex(index: number): void { this.paletteIndex = clampAgentWebPaletteIndex(index, this.paletteItems.length); }

    navigatePalette(delta: number): void { this.setPaletteIndex(this.paletteIndex + delta); }

    submitPalette(): void { submitShellPalette(this); }

    choosePalette(item: AgentWebPaletteItem): void { chooseShellPalette(this, item); }

    rebuildPalette(): void {
        this.paletteItems = buildAgentWebPalette({
            query: this.paletteQuery,
            sessions: this.catalogSessions,
            matches: this.paletteMatches,
            files: this.paletteFiles,
            content: this.paletteContent,
            symbols: this.paletteSymbols,
            commands: buildAgentWebPaletteCommands(key => this.webText(key)), untitledTitle: this.untitledTabTitle,
            route: (projectId, sessionId) => this.catalog.route(projectId, sessionId),
            limit: 14
        });
        this.paletteIndex = clampAgentWebPaletteIndex(this.paletteIndex, this.paletteItems.length);
    }

    /** Cancel hook the palette module uses to abort a pending content search. */
    setPaletteSearchCancel(cancel?: () => void): void {
        this.cancelPaletteSearch = cancel;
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
        const session = parseAgentConsoleRoute(String(this.router.url || '/').split(/[?#]/)[0]);
        return session?.sessionId || '';
    }

    tabMark(id: string) { return resolveAgentConsoleTabMark(this.sessionTabAttention[id]); }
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
            this.rebuildPalette();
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
export function createAgentWebShellModule(config: AgentWebConfig, initialUrl: string) {
    config.localeState ??= { locale: resolveAgentWebLocale(config.locale) };
    @Module({
        imports: [HtmlTemplateModule, ComponentsModule, RouterModule.forRoot(AGENT_WEB_ROUTES, initialUrl)],
        providers: [
            { provide: AGENT_WEB_CONFIG, useValue: config },
            ...AGENT_WEB_ROUTE_PROVIDERS
        ]
    })
    class AgentWebShellModule { }
    return AgentWebShellModule;
}
