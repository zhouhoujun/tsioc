import { AfterViewInit, Component, ElementRef, OnDestroy, ViewChild, unwrapReactive } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { ACTIVATED_ROUTE, ActivatedRouteSnapshot, Router } from '@tsdi/components/router';
import { ResizeHandleComponent } from '@tsdi/components/ui/resize-handle';
import { IconDirective } from '@tsdi/components/ui/icon';
import { FileIconComponent } from '@tsdi/components/ui/file-icon';
import { DiffChangesComponent } from '@tsdi/components/ui/diff-changes';
import { ContextMenuComponent, type ContextMenuItem } from '@tsdi/components/ui/context-menu';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AGENT_WEB_SIDE_PANEL_DEFAULTS, AGENT_WEB_WORKBENCH_DEFAULTS, agentWebPanelBounds, agentWebWorkbenchBounds, loadAgentWebSidePanelPrefs, loadAgentWebWorkbenchPrefs, saveAgentWebSidePanelWidth, saveAgentWebWorkbenchWidth, type AgentWebWorkbenchPrefs, type AgentWebWorkbenchWidthKind } from '../../web-console/ui-prefs';
import { parseAgentConsoleRoute } from '../../web-console/routing';
import { AgentWebWorkspaceFilesComponent } from '../workspace-files';
import type { WorkspaceEditorTabView } from '../workspace-files-editor-tabs';
import { AgentWebReviewPanelComponent } from '../review-panel';
import { AgentWebTerminalComponent } from '../terminal-panel';
import { AgentWebContextPanelComponent } from '../context-panel';
import { createAgentWebTranslator } from '../web-i18n';
import { AgentConsoleSidebarComponent } from '../../src/AgentConsoleSidebar';
import {
    applyWorkbenchResizeWidth,
    clearWorkbenchResizePreview,
    getWorkbenchResizePreview,
    resolveWorkbenchResizeElements,
    setWorkbenchResizeWidth,
    setWorkbenchResizing,
    workbenchPreviewWidth
} from '../session-workbench-resize';
import {
    closeReviewEditorFile,
    closeWorkspaceEditorFile,
    handleWorkspaceEditorTabKey,
    resolveActiveReviewPath,
    resolveReviewEditorTabs,
    resolveReviewFileLabel,
    resolveWorkbenchAddItems,
    resolveWorkbenchMenuSelect,
    resolveWorkbenchTabs,
    resolveWorkspaceEditorTabIndex,
    resolveWorkspaceEditorTabs,
    selectReviewEditorFile,
    selectWorkspaceEditorFile
} from '../session-workbench-tabs';

/** Session route: mounts the full console and the resizable right side panel. */
@Component({
    selector: 'agent-web-session-page',
    imports: [AgentWebWorkspaceFilesComponent, AgentWebReviewPanelComponent, AgentWebTerminalComponent, AgentWebContextPanelComponent, ContextMenuComponent, ResizeHandleComponent, AgentConsoleSidebarComponent, IconDirective, FileIconComponent, DiffChangesComponent],
    template: `
    <div class="agent-web-session-view" [class]="workbenchOpen ? 'is-workbench' : ''" style="--agent-web-review-width:{{reviewWidth}}px;--agent-web-files-width:{{filesWidth}}px;--agent-web-workbench-chat-width:{{workbenchChatWidth}}px;--agent-web-workbench-explorer-width:{{workbenchExplorerWidth}}px;--agent-web-sidebar-bottom:{{sidebarBottom}}px">
        <div class="agent-web-console-host"></div>
        <ui-resize-handle class="agent-web-workbench-chat-resize" v-show="workbenchOpen" direction="horizontal" edge="start"
            :value="workbenchChatWidth" :min="workbenchChatMin" :max="workbenchChatMax" :step="24"
            :ariaLabel="resizeLabel" @resizeStartAction="beginWorkbenchResize" @resizeAction="resizeWorkbenchChat" @resizeEndAction="persistWorkbenchWidths"></ui-resize-handle>
        <ui-resize-handle class="agent-web-side-resize" v-show="sidePanelOpen && !workbenchOpen" direction="horizontal" edge="start"
            :value="sidePanelWidth" :min="sidePanelMin" :max="sidePanelMax" :step="24"
            :ariaLabel="resizeLabel" :disabled="!sidePanelOpen || workbenchOpen"
            @resizeAction="resizeSidePanel"
            @resizeEndAction="persistSidePanelWidth"></ui-resize-handle>
        <div class="agent-web-side-panel" v-show="sidePanelOpen && !workbenchOpen">
            <agent-console-sidebar v-if="infoOpen" :state="consoleState"></agent-console-sidebar>
        </div>
        <section class="agent-web-workbench" v-show="workbenchOpen" [attr.aria-label]="webText('workspaceFiles')">
            <div class="agent-web-workbench-tabbar">
                <div class="agent-web-workbench-tabs" v-if="workbenchTabs.length" role="tablist" [attr.aria-label]="webText('workbenchTabs')">
                    <div class="agent-web-workbench-tab" v-for="tab in workbenchTabs" trackBy="id" [class]="tab.active ? 'is-active' : ''">
                        <button type="button" class="agent-web-workbench-tab-main" role="tab" [attr.aria-selected]="tab.active ? 'true' : 'false'" [attr.aria-label]="tab.label" @click="activateWorkbenchTab(tab.id)">
                            <icon v-if="tab.icon" class="agent-web-workbench-tab-icon" [name]="tab.icon" size="sm" aria-hidden="true"></icon><span v-else class="agent-web-workbench-tab-icon" aria-hidden="true">{{tab.glyph}}</span><span class="agent-web-workbench-tab-label">{{tab.label}}</span>
                        </button>
                        <button type="button" class="agent-web-workbench-tab-close" [attr.aria-label]="webText('closeTab')" @click="closeWorkbenchTab(tab.id, $event)">✕</button>
                    </div>
                </div>
                <div class="agent-web-workspace-editor-tabs" role="tablist" v-if="reviewOpen && reviewEditorTabs.length" [attr.aria-label]="webText('openFiles')">
                    <div class="agent-web-review-tab" v-for="tab in reviewEditorTabs" trackBy="path" [class]="tab.path === activeReviewPath ? 'is-active' : ''">
                        <button type="button" class="agent-web-review-tab-main" role="tab" [attr.aria-selected]="tab.path === activeReviewPath ? 'true' : 'false'" [attr.title]="tab.path" @click="selectReviewEditorTab(tab.path)">
                            <ui-file-icon :name="tab.path"></ui-file-icon>
                            <span class="agent-web-review-tab-label">{{reviewFileLabel(tab.path)}}</span>
                            <ui-diff-changes :changes="tab"></ui-diff-changes>
                        </button>
                        <button type="button" class="agent-web-review-tab-close" v-if="reviewEditorTabs.length > 1" [attr.aria-label]="webText('closeTab')" @click="closeReviewEditorTab(tab.path, $event)">✕</button>
                    </div>
                </div>
                <div class="agent-web-workspace-editor-tabs" role="tablist" v-if="filesOpen && workspaceEditorTabs.length" [attr.aria-label]="webText('openFiles')">
                    <div class="agent-web-workspace-editor-tab" v-for="tab in workspaceEditorTabs" trackBy="path" [class]="tab.active ? 'is-active' : ''">
                        <button type="button" class="agent-web-workspace-editor-tab-main" role="tab" [attr.data-workspace-editor-tab]="tab.path"
                            [attr.aria-selected]="tab.active ? 'true' : 'false'" [attr.tabindex]="editorTabIndex(tab.path)" [attr.title]="tab.path"
                            @click="selectWorkspaceEditorTab(tab.path)" @keydown="onWorkspaceEditorTabKeydown(tab.path, $event)">
                            <ui-file-icon :name="tab.path"></ui-file-icon>
                            <span class="agent-web-workspace-editor-tab-label">{{tab.label}}</span>
                            <span class="agent-web-workspace-editor-tab-dirty" v-if="tab.dirty" aria-hidden="true">●</span>
                        </button>
                        <button type="button" class="agent-web-workspace-editor-tab-close" [attr.aria-label]="webText('closeTab')" @click="closeWorkspaceEditorTab(tab.path, $event)">✕</button>
                    </div>
                </div>
                <button type="button" class="agent-web-workbench-tab-add" [attr.aria-label]="webText('workbenchAdd')" [attr.title]="webText('workbenchAdd')" [attr.aria-expanded]="workbenchMenuOpen ? 'true' : 'false'" @click="toggleWorkbenchAddMenu($event)">+</button>
                <span class="agent-web-workbench-tab-spacer"></span>
                <button type="button" class="agent-web-workbench-panel-toggle" [attr.aria-label]="webText('review')" [attr.title]="webText('review')" @click="closeWorkbench"><icon name="layout-right" size="sm"></icon></button>
                <ui-context-menu class="agent-web-workbench-add-menu" :open="workbenchMenuOpen" :x="workbenchMenuX" :y="workbenchMenuY" :items="workbenchAddItems"
                    @selectAction="workbenchMenuSelectAction" @closeAction="workbenchMenuCloseAction" :ariaLabel="webText('workbenchAdd')"></ui-context-menu>
            </div>
            <div class="agent-web-workbench-body">
                <nav class="agent-web-workbench-activity" [attr.aria-label]="webText('workspaceFiles')">
                    <button type="button" [class]="reviewOpen ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('review')" [attr.title]="webText('review')" @click="showReviewWorkbench">
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4 2v7.2M12 14V6.8M4 10.5a2 2 0 1 0 0 3.5 2 2 0 0 0 0-3.5Zm8-5a2 2 0 1 0 0-3.5 2 2 0 0 0 0 3.5ZM8 5h1.5a2.5 2.5 0 0 1 2.5 2.5V8" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
                    </button>
                    <button type="button" [class]="filesOpen ? 'agent-web-workbench-activity-button is-active' : 'agent-web-workbench-activity-button'"
                        [attr.aria-label]="webText('workspaceFiles')" [attr.title]="webText('workspaceFiles')" @click="showFilesWorkbench">
                        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1.8 4.2h4.1l1.5 1.8h6.8v6.2a1 1 0 0 1-1 1H2.8a1 1 0 0 1-1-1V4.2Z" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>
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
                        [attr.aria-label]="webText('closeTab')" [attr.title]="webText('closeTab')" @click="closeWorkbench">✕</button>
                </nav>
                <div class="agent-web-workbench-main">
                    <agent-web-review-panel #reviewPanel v-if="reviewOpen" :state="consoleState" :hideTabs="true" @closeAction="closeWorkbench"></agent-web-review-panel>
                    <agent-web-context-panel v-if="contextOpen" :state="consoleState" :workspacePath="workspacePath"></agent-web-context-panel>
                    <agent-web-workspace-files #workspaceFiles v-if="workspaceFilesMounted" v-show="filesOpen && !reviewOpen && !terminalActive && !contextOpen" :workspacePath="workspacePath"></agent-web-workspace-files>
                    <agent-web-terminal v-show="terminalActive" :sessionId="sessionId" :workspacePath="workspacePath"></agent-web-terminal>
                    <ui-resize-handle class="agent-web-workbench-explorer-resize" v-show="workbenchOpen && !terminalActive && !contextOpen" direction="horizontal" edge="end"
                        :value="workbenchExplorerWidth" :min="workbenchExplorerMin" :max="workbenchExplorerMax" :step="24"
                        :ariaLabel="resizeLabel" @resizeStartAction="beginWorkbenchResize" @resizeAction="resizeWorkbenchExplorer" @resizeEndAction="persistWorkbenchWidths"></ui-resize-handle>
                </div>
            </div>
            <footer class="agent-web-workbench-status">
                <span class="agent-web-workbench-status-item"><span aria-hidden="true">⑂</span> {{workbenchWorkspace}}</span>
                <span class="agent-web-workbench-status-item">{{workbenchModeLabel}}</span>
                <span class="agent-web-workbench-status-spacer"></span>
                <span class="agent-web-workbench-status-item">{{workspacePath}}</span>
            </footer>
        </section>
    </div>
    `
})
export class AgentWebSessionPageComponent implements AfterViewInit, OnDestroy {
    @ViewChild('workspaceFiles', AgentWebWorkspaceFilesComponent) private workspaceFilesRef?: AgentWebWorkspaceFilesComponent;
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

    get workbenchTabs() {
        return resolveWorkbenchTabs(this as any);
    }

    /** Open workspace editor files, shown in the workbench top tab bar. */
    get workspaceEditorTabs(): WorkspaceEditorTabView[] {
        return resolveWorkspaceEditorTabs(this as any);
    }

    editorTabIndex(path: string): number {
        return resolveWorkspaceEditorTabIndex(this as any, path);
    }

    selectWorkspaceEditorTab(path: string): void {
        selectWorkspaceEditorFile(this as any, path);
    }

    closeWorkspaceEditorTab(path: string, event?: Event): void {
        closeWorkspaceEditorFile(this as any, path, event);
    }

    onWorkspaceEditorTabKeydown(path: string, event: any): void {
        handleWorkspaceEditorTabKey(this as any, path, event);
    }

    /** Open review files, shown in the workbench top tab bar. */
    get reviewEditorTabs(): any[] {
        return resolveReviewEditorTabs(this as any);
    }

    get activeReviewPath(): string {
        return resolveActiveReviewPath(this as any);
    }

    reviewFileLabel(path: string): string {
        return resolveReviewFileLabel(this as any, path);
    }

    selectReviewEditorTab(path: string): void {
        selectReviewEditorFile(this as any, path);
    }

    closeReviewEditorTab(path: string, event?: Event): void {
        closeReviewEditorFile(this as any, path, event);
    }

    get workbenchAddItems(): ContextMenuItem[] {
        return resolveWorkbenchAddItems(this as any);
    }

    get workbenchMenuSelectAction(): (item: ContextMenuItem) => void {
        return resolveWorkbenchMenuSelect(this as any) as (item: ContextMenuItem) => void;
    }

    get workbenchMenuCloseAction(): () => void { return () => { this.workbenchMenuOpen = false; }; }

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

    get workbenchChatWidth(): number { return Math.min(workbenchPreviewWidth(this, this.workspacePath, 'chatWidth', this.workbenchPrefs.chatWidth), this.workbenchChatMax); }

    get workbenchExplorerMin(): number {
        return agentWebWorkbenchBounds('explorerWidth').min;
    }

    get workbenchExplorerMax(): number {
        const bounds = agentWebWorkbenchBounds('explorerWidth');
        return Math.max(bounds.min, Math.min(bounds.max, this.viewportWidth - 360));
    }

    get workbenchExplorerWidth(): number { return Math.min(workbenchPreviewWidth(this, this.workspacePath, 'explorerWidth', this.workbenchPrefs.explorerWidth), this.workbenchExplorerMax); }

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
        setWorkbenchResizing(this.elementRef, true);
    }

    private resizeWorkbenchWidth(kind: AgentWebWorkbenchWidthKind, width: number): void {
        const value = Math.round(width);
        if (!Number.isFinite(value)) return;
        const workspace = this.workspacePath;
        const min = kind === 'chatWidth' ? this.workbenchChatMin : this.workbenchExplorerMin;
        const max = kind === 'chatWidth' ? this.workbenchChatMax : this.workbenchExplorerMax;
        const bounded = Math.max(min, Math.min(max, value));
        const preview = getWorkbenchResizePreview(this);
        const existing = preview?.workspace === workspace ? preview : undefined;
        const previous = existing && typeof existing[kind] === 'number'
            ? existing[kind] as number
            : this.workbenchPrefs[kind];
        if (bounded === previous) return;
        setWorkbenchResizeWidth(this, workspace, kind, bounded);
        this.pendingWorkbenchWidth = { workspace, kind, value: bounded };
        // Write the CSS custom properties directly for the drag preview; the
        // reactive width map is committed on pointerup so high-frequency
        // pointer frames do not re-render the page template.
        applyWorkbenchResizeWidth(this.elementRef, kind, bounded);
    }

    /** Keep the shell grid in lockstep with the workbench chat rail width. */
    private syncShellWorkbenchWidth(): void {
        const { surface } = resolveWorkbenchResizeElements(this.elementRef);
        surface?.style.setProperty('--agent-web-workbench-chat-width', `${this.workbenchChatWidth}px`);
    }

    persistWorkbenchWidths(): void {
        // Let the console reflow once now that the drag is over instead of
        // re-rendering its transcript on every pointer frame.
        setWorkbenchResizing(this.elementRef, false);
        const pending = this.pendingWorkbenchWidth;
        if (!pending) return;
        this.pendingWorkbenchWidth = undefined;
        const current = this.workbenchWidths.get(pending.workspace) || AGENT_WEB_WORKBENCH_DEFAULTS;
        if (current[pending.kind] !== pending.value) {
            this.workbenchWidths = new Map(this.workbenchWidths)
                .set(pending.workspace, { ...current, [pending.kind]: pending.value });
        }
        clearWorkbenchResizePreview(this);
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
