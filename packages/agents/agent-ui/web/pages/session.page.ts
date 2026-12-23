import { AfterViewInit, Component, ElementRef, NoReactive, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { ACTIVATED_ROUTE, ActivatedRouteSnapshot, Router } from '@tsdi/components/router';
import { SplitterComponent } from '@tsdi/components/ui/splitter';
import { IconDirective } from '@tsdi/components/ui/icon';
import type { ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AgentWebWorkspaceService } from '../../web-console/workspace-service';
import { AGENT_WEB_SIDE_PANEL_DEFAULTS, AGENT_WEB_WORKBENCH_DEFAULTS, agentWebPanelBounds, agentWebWorkbenchBounds, loadAgentWebSidePanelPrefs, loadAgentWebWorkbenchPrefs, saveAgentWebSidePanelWidth, saveAgentWebWorkbenchWidth, type AgentWebWorkbenchPrefs, type AgentWebWorkbenchWidthKind } from '../../web-console/ui-prefs';
import { parseAgentConsoleRoute } from '../../web-console/routing';
import { AgentWorkspaceFilesComponent } from '../../src/AgentWorkspaceFilesComponent';
import { AGENT_WORKSPACE_FILES_ADAPTER } from '../../src/AgentWorkspaceFilesAdapter';
import { createAgentWebWorkspaceFilesAdapter } from '../workspace-files-adapter';
import { AgentWebReviewPanelComponent } from '../review-panel';
import { AgentWebTerminalComponent } from '../terminal-panel';
import { AgentWebContextPanelComponent } from '../context-panel';
import { createAgentWebTranslator } from '../web-i18n';
import { AgentWorkbenchTabBarComponent, type AgentWorkbenchViewTab } from '../../src/AgentWorkbenchTabBarComponent';
import { AgentWebWorkbenchResizeDirective } from '../../web-console/workbench-resize';
import { AgentConsoleSidebarComponent } from '../../src/AgentConsoleSidebar';

/** Session route: mounts the full console and the resizable right side panel. */
@Component({
    selector: 'agent-web-session-page',
    providers: [{
        provide: AGENT_WORKSPACE_FILES_ADAPTER,
        useFactory: (config: AgentWebConfig, workspace: AgentWebWorkspaceService, host: AgentWebConsoleHostService) => createAgentWebWorkspaceFilesAdapter(config, workspace, host),
        deps: [AGENT_WEB_CONFIG, AgentWebWorkspaceService, AgentWebConsoleHostService]
    }],
    imports: [AgentWorkspaceFilesComponent, AgentWebReviewPanelComponent, AgentWebTerminalComponent, AgentWebContextPanelComponent, AgentWorkbenchTabBarComponent, AgentWebWorkbenchResizeDirective, SplitterComponent, AgentConsoleSidebarComponent, IconDirective],
    template: `
    <div class="agent-web-session-view" [class]="workbenchOpen ? 'is-workbench' : ''" style="--agent-web-review-width:{{reviewWidth}}px;--agent-web-files-width:{{filesWidth}}px;--agent-web-workbench-chat-width:{{workbenchChatWidth}}px;--agent-web-workbench-explorer-width:{{workbenchExplorerWidth}}px;--agent-web-sidebar-bottom:{{sidebarBottom}}px">
        <div class="agent-web-console-host" [agent-web-workbench-resize]="true"></div>
        <ui-splitter class="agent-web-workbench-chat-resize" v-show="workbenchOpen" direction="horizontal" pane="start"
            :value="workbenchChatWidth" :min="workbenchChatMin" :max="workbenchChatMax" :step="24"
            :ariaLabel="resizeLabel" @resizeStartAction="beginWorkbenchResize" @resizeAction="resizeWorkbenchChat" @resizeEndAction="persistWorkbenchWidths"></ui-splitter>
        <ui-splitter class="agent-web-side-resize" v-show="sidePanelOpen && !workbenchOpen" direction="horizontal" pane="end"
            :value="sidePanelWidth" :min="sidePanelMin" :max="sidePanelMax" :step="24"
            :ariaLabel="resizeLabel" :disabled="!sidePanelOpen || workbenchOpen"
            @resizeAction="resizeSidePanel"
            @resizeEndAction="persistSidePanelWidth"></ui-splitter>
        <div class="agent-web-side-panel" v-show="sidePanelOpen && !workbenchOpen">
            <agent-console-sidebar v-if="infoOpen" :state="consoleState"></agent-console-sidebar>
        </div>
        <section class="agent-web-workbench" v-show="workbenchOpen" [attr.aria-label]="webText('workspaceFiles')">
            <agent-workbench-tab-bar :viewTabs="workbenchTabs" :reviewTabs="reviewEditorTabs" :activeReviewPath="activeReviewPath"
                :workspaceTabs="workspaceEditorTabs" :addOpen="workbenchMenuOpen" :addX="workbenchMenuX" :addY="workbenchMenuY"
                :addItems="workbenchAddItems" :workbenchTabsLabel="webText('workbenchTabs')" :openFilesLabel="webText('openFiles')"
                :closeTabLabel="webText('closeTab')" :addLabel="webText('workbenchAdd')" :panelLabel="webText('review')"
                @activateTabAction="activateWorkbenchTab" @closeViewTabAction="closeWorkbenchTab"
                @selectReviewTabAction="selectReviewEditorTab" @closeReviewTabAction="closeReviewEditorTab"
                @selectWorkspaceTabAction="selectWorkspaceEditorTab" @closeWorkspaceTabAction="closeWorkspaceEditorTab"
                @workspaceTabKeydownAction="onWorkspaceEditorTabKeydownAction" @toggleAddAction="toggleWorkbenchAddMenu"
                @addSelectAction="workbenchMenuSelectAction" @addCloseAction="workbenchMenuCloseAction"
                @panelCloseAction="closeWorkbench"></agent-workbench-tab-bar>
            <div class="agent-web-workbench-body">
                <nav class="agent-web-workbench-activity" [attr.aria-label]="webText('workspaceFiles')">
                    <button type="button" [class]="reviewOpen ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('review')" [attr.title]="webText('review')" @click="showReviewWorkbench">
                        <icon name="git-branch" size="md" aria-hidden="true"></icon>
                    </button>
                    <button type="button" [class]="filesOpen ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('workspaceFiles')" [attr.title]="webText('workspaceFiles')" @click="showFilesWorkbench">
                        <icon name="folder" size="md" aria-hidden="true"></icon>
                    </button>
                    <button type="button" [class]="terminalActive ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('terminal')" [attr.title]="webText('terminal')" @click="showTerminalWorkbench">
                        <icon name="web-ssh" size="md"></icon>
                    </button>
                    <button type="button" [class]="contextOpen ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('context')" [attr.title]="webText('context')" @click="showContextWorkbench">
                        <icon name="context" size="md"></icon>
                    </button>
                    <span class="agent-web-workbench-activity-spacer"></span>
                    <button type="button" class="agent-web-workbench-activity-button is-close"
                        [attr.aria-label]="webText('closeTab')" [attr.title]="webText('closeTab')" @click="closeWorkbench"><icon name="close" size="sm" aria-hidden="true"></icon></button>
                </nav>
                <div class="agent-web-workbench-main">
                    <agent-web-review-panel #reviewPanel v-if="reviewOpen" :state="consoleState" :hideTabs="true" @closeAction="closeWorkbench"></agent-web-review-panel>
                    <agent-web-context-panel v-if="contextOpen" :state="consoleState" :workspacePath="workspacePath"></agent-web-context-panel>
                    <agent-workspace-files #workspaceFiles v-if="workspaceFilesMounted" v-show="filesOpen && !reviewOpen && !terminalActive && !contextOpen" :workspacePath="workspacePath"></agent-workspace-files>
                    <agent-web-terminal v-show="terminalActive" :sessionId="sessionId" :workspacePath="workspacePath"></agent-web-terminal>
                    <ui-splitter class="agent-web-workbench-explorer-resize" v-show="workbenchOpen && !terminalActive && !contextOpen" direction="horizontal" pane="start"
                        :value="workbenchExplorerWidth" :min="workbenchExplorerMin" :max="workbenchExplorerMax" :step="24"
                        :ariaLabel="resizeLabel" @resizeStartAction="beginWorkbenchResize" @resizeAction="resizeWorkbenchExplorer" @resizeEndAction="persistWorkbenchWidths"></ui-splitter>
                </div>
            </div>
            <footer class="agent-web-workbench-status">
                <span class="agent-web-workbench-status-item"><icon name="git-branch" size="xs" aria-hidden="true"></icon> {{workbenchWorkspace}}</span>
                <span class="agent-web-workbench-status-item">{{workbenchModeLabel}}</span>
                <span class="agent-web-workbench-status-spacer"></span>
                <span class="agent-web-workbench-status-item">{{workspacePath}}</span>
            </footer>
        </section>
    </div>
    `
})
export class AgentWebSessionPageComponent implements AfterViewInit, OnDestroy {
    @ViewChild('workspaceFiles', AgentWorkspaceFilesComponent) private workspaceFilesRef?: AgentWorkspaceFilesComponent;
    @ViewChild(AgentWebWorkbenchResizeDirective) @NoReactive() private workbenchResize?: AgentWebWorkbenchResizeDirective;
    @ViewChild('reviewPanel', AgentWebReviewPanelComponent) private reviewPanelRef?: AgentWebReviewPanelComponent;
    private subscription?: { unsubscribe(): void };
    private stateSubscription?: () => void;
    private reviewSubscription?: () => void;
    private workspaceSubscription?: () => void;
    private workspaceValue = '';
    private routeRevision = 0;
    reviewState: any;
    reviewOpenFlag = false;
    workbenchRevision = 0;
    workbenchMenuOpen = false;
    workbenchMenuX = 16;
    workbenchMenuY = 48;
    private widths = new Map<string, typeof AGENT_WEB_SIDE_PANEL_DEFAULTS>();
    private pendingWidth?: { workspace: string; kind: 'reviewWidth' | 'filesWidth'; value: number };
    private workbenchWidths = new Map<string, AgentWebWorkbenchPrefs>();
    private pendingWorkbenchWidth?: { workspace: string; kind: AgentWebWorkbenchWidthKind; value: number };
    private saves = Promise.resolve();
    private stopResize?: () => void;
    private stopComposerObserver?: () => void;
    private consoleContainer?: HTMLElement;
    /** Set when the route is left; the async mount must not attach to a detached page. */
    private destroyed = false;
    viewportWidth = 1440;
    sidebarBottom = 140;

    constructor(
        private elementRef: ElementRef,
        private router: Router,
        private host: AgentWebConsoleHostService,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig,
        @Optional() @Inject(ACTIVATED_ROUTE) private snapshot?: ActivatedRouteSnapshot | null
    ) { }

    get filesOpen(): boolean {
        void this.workbenchRevision;
        return !this.infoOpen && this.host.filesOpen;
    }

    get terminalOpen(): boolean {
        void this.workbenchRevision;
        return !this.infoOpen && this.host.terminalOpen;
    }

    get terminalActive(): boolean {
        return this.terminalOpen && !this.reviewOpen && !this.filesOpen && !this.contextOpen;
    }

    get contextOpen(): boolean {
        void this.workbenchRevision;
        return !this.infoOpen && this.host.contextOpen;
    }

    get workspaceFilesMounted(): boolean {
        void this.workbenchRevision;
        return this.host.workspaceFilesMounted || this.host.filesOpen;
    }

    get workbenchOpen(): boolean {
        return this.reviewOpen || this.filesOpen || this.terminalOpen || this.contextOpen;
    }

    get consoleState(): any {
        // The console is mounted as a separate application with its own effect.
        // Hand the child the raw state so its bindings wrap it with the page
        // effect; a foreign-effect proxy would silently skip dependency tracking.
        return unwrapReactive(this.reviewState || this.host.state);
    }

    get reviewOpen(): boolean {
        void this.workbenchRevision;
        return !this.infoOpen && this.reviewOpenFlag;
    }

    get sessionId(): string {
        void this.routeRevision;
        return String(this.snapshot?.params['sessionId'] || this.router.params['sessionId'] || this.host.currentSessionId || '');
    }

    get workbenchTabs(): AgentWorkbenchViewTab[] {
        // Files opens as editor/file tabs, so it has no separate view tab.
        if (this.filesOpen) {
            return [];
        }
        // An open editor tab owns the active state: the view tab stays available
        // for closing/switching the panel but is not highlighted.
        let editorTabActive = false;
        if (this.reviewOpen) {
            const activePath = this.activeReviewPath;
            editorTabActive = !!activePath && this.reviewEditorTabs.some((tab: any) => tab?.path === activePath);
        }
        const viewActive = !editorTabActive;
        if (this.reviewOpen) {
            return [{ id: 'review', label: this.webText('review'), glyph: '⑂', icon: 'git-branch', active: viewActive }];
        }
        if (this.contextOpen) {
            return [{ id: 'context', label: this.webText('context'), glyph: '◔', icon: 'context', active: viewActive }];
        }
        if (this.terminalActive) {
            return [{ id: 'terminal', label: this.webText('terminal'), glyph: '>_', icon: 'web-ssh', active: viewActive }];
        }
        return [];
    }

    /** Open workspace editor files, shown in the workbench top tab bar. */
    get workspaceEditorTabs() {
        return this.workspaceFilesRef?.openTabs || [];
    }

    selectWorkspaceEditorTab(path: string): void {
        this.workbenchMenuOpen = false;
        if (!this.filesOpen) this.host.showWorkspaceFiles();
        this.workspaceFilesRef?.selectEditorTab(path);
    }

    closeWorkspaceEditorTab(path: string): void {
        this.workspaceFilesRef?.requestCloseEditorTab(path);
    }

    onWorkspaceEditorTabKeydownAction(payload: { path: string; event: any }): void {
        this.workspaceFilesRef?.onEditorTabKeydown(payload.path, payload.event);
    }

    /** Open review files, shown in the workbench top tab bar. */
    get reviewEditorTabs(): any[] {
        return this.reviewPanelRef?.openTabs || [];
    }

    get activeReviewPath(): string {
        return this.reviewPanelRef?.activePath || '';
    }

    selectReviewEditorTab(path: string): void {
        this.reviewPanelRef?.select(path);
    }

    closeReviewEditorTab(path: string): void {
        this.reviewPanelRef?.closeTab(path);
    }

    get workbenchAddItems(): ContextMenuItem[] {
        return [
            { id: 'review', label: this.webText('review'), shortcut: 'Ctrl+Alt+R' },
            { id: 'context', label: this.webText('context'), shortcut: 'Ctrl+Alt+C' },
            { id: 'terminal', label: this.webText('terminal'), shortcut: 'Ctrl+Alt+T' },
            { id: 'files', label: this.webText('openFileView'), shortcut: 'Ctrl+Alt+P' }
        ];
    }

    workbenchMenuSelectAction(item: ContextMenuItem): void {
        this.workbenchMenuOpen = false;
        if (item?.id) this.activateWorkbenchTab(item.id as AgentWorkbenchViewTab['id']);
    }

    workbenchMenuCloseAction(): void { this.workbenchMenuOpen = false; }

    get infoOpen(): boolean {
        return !!this.reviewState?.sidebarOpen;
    }

    get sidePanelOpen(): boolean {
        return this.infoOpen && !this.workbenchOpen;
    }

    get sidePanelWidth(): number {
        return this.reviewOpen ? this.reviewWidth : this.filesWidth;
    }

    get reviewWidth(): number {
        return Math.min(this.panelWidths.reviewWidth, Math.max(360, this.viewportWidth - 424));
    }

    get filesWidth(): number {
        return Math.min(this.panelWidths.filesWidth, Math.max(240, this.viewportWidth - 424));
    }

    private get panelWidths() {
        return this.widths.get(this.workspacePath) || AGENT_WEB_SIDE_PANEL_DEFAULTS;
    }

    get sidePanelKind(): 'reviewWidth' | 'filesWidth' {
        return this.reviewOpen ? 'reviewWidth' : 'filesWidth';
    }

    get sidePanelMin(): number {
        return agentWebPanelBounds(this.sidePanelKind).min;
    }

    /** Keep the reading column usable: never let the panel eat the console. */
    get sidePanelMax(): number {
        const bounds = agentWebPanelBounds(this.sidePanelKind);
        return Math.max(bounds.min, Math.min(bounds.max, this.viewportWidth - 424));
    }

    private get workbenchPrefs(): AgentWebWorkbenchPrefs {
        return this.workbenchWidths.get(this.workspacePath) || AGENT_WEB_WORKBENCH_DEFAULTS;
    }

    get workbenchChatMin(): number {
        return agentWebWorkbenchBounds('chatWidth').min;
    }

    get workbenchChatMax(): number {
        const bounds = agentWebWorkbenchBounds('chatWidth');
        return Math.max(bounds.min, Math.min(bounds.max, this.viewportWidth - 320));
    }

    get workbenchChatWidth(): number { return Math.min(this.workbenchResize?.previewWidth(this.workspacePath, 'chatWidth', this.workbenchPrefs.chatWidth) ?? this.workbenchPrefs.chatWidth, this.workbenchChatMax); }

    get workbenchExplorerMin(): number {
        return agentWebWorkbenchBounds('explorerWidth').min;
    }

    get workbenchExplorerMax(): number {
        const bounds = agentWebWorkbenchBounds('explorerWidth');
        return Math.max(bounds.min, Math.min(bounds.max, this.viewportWidth - 360));
    }

    get workbenchExplorerWidth(): number { return Math.min(this.workbenchResize?.previewWidth(this.workspacePath, 'explorerWidth', this.workbenchPrefs.explorerWidth) ?? this.workbenchPrefs.explorerWidth, this.workbenchExplorerMax); }

    get resizeLabel(): string {
        return createAgentWebTranslator(this.config?.localeState || this.config?.locale).text('resizePanel');
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return createAgentWebTranslator(this.config?.localeState || this.config?.locale).text(key, params);
    }

    get workbenchWorkspace(): string {
        const parts = this.workspacePath.split(/[\\/]+/).filter(Boolean);
        return parts[parts.length - 1] || this.workspacePath;
    }

    get workbenchModeLabel(): string {
        return this.webText(this.reviewOpen ? 'review' : this.contextOpen ? 'context' : this.filesOpen ? 'workspaceFiles' : 'terminal');
    }

    toggleWorkbenchAddMenu(event?: any): void {
        if (this.workbenchMenuOpen) {
            this.workbenchMenuOpen = false;
            return;
        }
        const rect = (event?.currentTarget as HTMLElement | undefined)?.getBoundingClientRect?.();
        this.workbenchMenuX = rect ? rect.left : 16;
        this.workbenchMenuY = rect ? rect.bottom + 4 : 48;
        this.workbenchMenuOpen = true;
    }

    activateWorkbenchTab(id: 'review' | 'files' | 'terminal' | 'context'): void {
        if (id === 'review') this.showReviewWorkbench();
        else if (id === 'context') this.showContextWorkbench();
        else if (id === 'terminal') this.showTerminalWorkbench();
        else this.showFilesWorkbench();
    }

    closeWorkbenchTab(id: 'review' | 'files' | 'terminal' | 'context', event?: Event): void {
        event?.stopPropagation?.();
        if (id === 'review') this.host.closeReview();
        else if (id === 'context') this.host.closeContext();
        else if (id === 'files') this.host.closeWorkspaceFiles();
        else this.host.closeTerminal();
    }

    showReviewWorkbench(): void {
        this.workbenchMenuOpen = false;
        if (!this.reviewOpen) void this.host.openReview();
    }

    showFilesWorkbench(): void {
        this.workbenchMenuOpen = false;
        if (!this.filesOpen) this.host.showWorkspaceFiles();
    }

    showTerminalWorkbench(): void {
        this.workbenchMenuOpen = false;
        this.host.showTerminalWorkbench();
    }

    showContextWorkbench(): void {
        this.workbenchMenuOpen = false;
        if (!this.contextOpen) this.host.showContextWorkbench();
    }

    closeWorkbench(): void {
        this.workbenchMenuOpen = false;
        this.host.closeWorkspaceFiles();
        this.host.closeReview();
        this.host.closeContext();
        this.host.closeTerminal();
    }

    resizeSidePanel(width: number): void {
        const kind = this.sidePanelKind;
        const workspace = this.workspacePath;
        const value = Math.round(width);
        if (value === this.sidePanelWidth) return;
        this.widths = new Map(this.widths).set(workspace, { ...this.panelWidths, [kind]: value });
        this.pendingWidth = { workspace, kind, value };
    }

    persistSidePanelWidth(): void {
        const pending = this.pendingWidth;
        if (!pending) return;
        this.pendingWidth = undefined;
        this.saves = this.saves.then(() => saveAgentWebSidePanelWidth(this.config, pending.workspace, pending.kind, pending.value))
            .catch(error => console.warn('Unable to save side panel width', error));
    }

    resizeWorkbenchChat(width: number): void {
        this.resizeWorkbenchWidth('chatWidth', width);
    }

    resizeWorkbenchExplorer(width: number): void {
        this.resizeWorkbenchWidth('explorerWidth', width);
    }

    /** Mark the surface as resizing so layout transitions can run and the console can defer reflow. */
    beginWorkbenchResize(): void {
        this.workbenchResize?.setResizing(true);
    }

    private resizeWorkbenchWidth(kind: AgentWebWorkbenchWidthKind, width: number): void {
        const value = Math.round(width);
        if (!Number.isFinite(value)) return;
        const workspace = this.workspacePath;
        const min = kind === 'chatWidth' ? this.workbenchChatMin : this.workbenchExplorerMin;
        const max = kind === 'chatWidth' ? this.workbenchChatMax : this.workbenchExplorerMax;
        const bounded = Math.max(min, Math.min(max, value));
        const previous = this.workbenchResize?.previewWidth(workspace, kind, this.workbenchPrefs[kind]) ?? this.workbenchPrefs[kind];
        if (bounded === previous) return;
        // Preview CSS custom properties update directly through the resize
        // directive; the reactive width map is committed on pointerup.
        this.workbenchResize?.setPreviewWidth(workspace, kind, bounded);
        this.pendingWorkbenchWidth = { workspace, kind, value: bounded };
    }

    /** Keep the shell grid in lockstep with the workbench chat rail width. */
    private syncShellWorkbenchWidth(): void {
        this.workbenchResize?.syncChatWidth(this.workbenchChatWidth);
    }

    persistWorkbenchWidths(): void {
        // Let the console reflow once now that the drag is over instead of
        // re-rendering its transcript on every pointer frame.
        this.workbenchResize?.setResizing(false);
        const pending = this.pendingWorkbenchWidth;
        if (!pending) return;
        this.pendingWorkbenchWidth = undefined;
        const current = this.workbenchWidths.get(pending.workspace) || AGENT_WEB_WORKBENCH_DEFAULTS;
        if (current[pending.kind] !== pending.value) {
            this.workbenchWidths = new Map(this.workbenchWidths)
                .set(pending.workspace, { ...current, [pending.kind]: pending.value });
        }
        this.workbenchResize?.clearPreview();
        this.syncShellWorkbenchWidth();
        this.saves = this.saves.then(() => saveAgentWebWorkbenchWidth(this.config, pending.workspace, pending.kind, pending.value))
            .catch(error => console.warn('Unable to save workbench width', error));
    }

    closeReview(): void {
        this.host.closeReview();
    }

    get workspacePath(): string {
        void this.routeRevision;
        const parsed = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0]);
        const projectId = String(parsed?.projectId || '');
        if (projectId.startsWith('workspace:')) return projectId.slice('workspace:'.length);
        if (this.workspaceValue) return this.workspaceValue;
        const state = this.host.state;
        if (state?.sessionId === parsed?.sessionId && state?.workspace) return state.workspace;
        return this.config.workspace || '';
    }

    private async loadPanelWidths(): Promise<void> {
        const workspace = this.workspacePath;
        if (!this.widths.has(workspace)) {
            try {
                const prefs = await loadAgentWebSidePanelPrefs(this.config, workspace);
                if (!this.widths.has(workspace)) this.widths = new Map(this.widths).set(workspace, prefs);
            } catch (error) {
                console.warn('Unable to load side panel width', error);
            }
        }
        if (!this.workbenchWidths.has(workspace)) {
            try {
                const prefs = await loadAgentWebWorkbenchPrefs(this.config, workspace);
                if (!this.workbenchWidths.has(workspace)) this.workbenchWidths = new Map(this.workbenchWidths).set(workspace, prefs);
            } catch (error) {
                console.warn('Unable to load workbench layout', error);
            }
        }
        this.syncShellWorkbenchWidth();
    }

    async onAfterViewInit(): Promise<void> {
        const root = unwrapReactive(unwrapReactive(this.elementRef).nativeElement) as HTMLElement;
        const container = root.querySelector<HTMLElement>('.agent-web-console-host');
        if (!container) return;
        this.consoleContainer = container;
        this.syncShellWorkbenchWidth();
        // The console mount replaces the host's children; the drawer is a sibling.
        this.host.filesOpen = false;
        this.host.workspaceFilesMounted = false;
        const window = container.ownerDocument.defaultView;
        if (window) {
            const resize = () => { this.viewportWidth = window.innerWidth; this.syncShellWorkbenchWidth(); };
            resize();
            window.addEventListener('resize', resize);
            this.stopResize = () => window.removeEventListener('resize', resize);
        }
        const sessionId = String(this.snapshot?.params['sessionId'] || this.router.params['sessionId'] || '');
        const target = sessionId || (await this.catalog.ensure())?.id;
        if (this.destroyed) return;
        await this.host.mount(container, { sessionId: target, workspace: this.workspacePath || undefined });
        if (this.destroyed) return;
        const composer = container.querySelector('.console-input-panel');
        const view = container.parentElement;
        if (composer && view && typeof ResizeObserver !== 'undefined') {
            const observer = new ResizeObserver(() => {
                const bottom = view.getBoundingClientRect().bottom - composer.getBoundingClientRect().top;
                this.sidebarBottom = Math.max(0, Math.ceil(bottom));
            });
            observer.observe(container);
            observer.observe(composer);
            this.stopComposerObserver = () => observer.disconnect();
        }
        void this.loadPanelWidths();
        this.stateSubscription = this.host.subscribeState(state => { this.reviewState = unwrapReactive(state); });
        this.reviewSubscription = this.host.subscribeReview(open => {
            this.reviewOpenFlag = open;
            this.workbenchRevision += 1;
        });
        this.workspaceSubscription = this.host.subscribeWorkspace((workspace) => {
            if (this.workspaceValue === workspace) return;
            this.workspaceValue = workspace;
            void this.loadPanelWidths();
        });
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            this.routeRevision += 1;
            void this.loadPanelWidths();
            const next = String(this.router.params['sessionId'] || '');
            if (next && next !== this.host.currentSessionId) {
                this.host.openSession(next);
            }
        });
    }

    async onDestroy(): Promise<void> {
        this.destroyed = true;
        this.host.workspaceFilesMounted = false;
        this.stopResize?.();
        this.stopComposerObserver?.();
        this.persistSidePanelWidth();
        this.persistWorkbenchWidths();
        this.subscription?.unsubscribe();
        this.reviewSubscription?.();
        this.stateSubscription?.();
        this.workspaceSubscription?.();
        this.workspaceSubscription = undefined;
        await this.host.dispose(this.consoleContainer);
    }
}
