import { AfterViewInit, Component, ElementRef, OnDestroy, unwrapReactive } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { ACTIVATED_ROUTE, ActivatedRouteSnapshot, Router } from '@tsdi/components/router';
import { ResizeHandleComponent } from '@tsdi/components/ui/resize-handle';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AGENT_WEB_SIDE_PANEL_DEFAULTS, agentWebPanelBounds, loadAgentWebSidePanelPrefs, saveAgentWebSidePanelWidth } from '../../web-console/ui-prefs';
import { parseAgentConsoleRoute } from '../../web-console/routing';
import { AgentWebWorkspaceFilesComponent } from '../workspace-files';
import { AgentWebReviewPanelComponent } from '../review-panel';
import { createAgentWebTranslator } from '../web-i18n';
import { AgentConsoleSidebarComponent } from '../../src/AgentConsoleSidebar';

/** Session route: mounts the full console and the resizable right side panel. */
@Component({
    selector: 'agent-web-session-page',
    imports: [AgentWebWorkspaceFilesComponent, AgentWebReviewPanelComponent, ResizeHandleComponent, AgentConsoleSidebarComponent],
    template: `
    <div class="agent-web-session-view" [class]="workbenchOpen ? 'is-workbench' : ''" style="--agent-web-review-width:{{reviewWidth}}px;--agent-web-files-width:{{filesWidth}}px;--agent-web-sidebar-bottom:{{sidebarBottom}}px">
        <div class="agent-web-console-host"></div>
        <ui-resize-handle class="agent-web-side-resize" v-show="sidePanelOpen && !workbenchOpen" direction="horizontal" edge="start"
            :value="sidePanelWidth" :min="sidePanelMin" :max="sidePanelMax" :step="24"
            :ariaLabel="resizeLabel" :disabled="!sidePanelOpen || workbenchOpen"
            @resizeAction="resizeSidePanel"
            @resizeEndAction="persistSidePanelWidth"></ui-resize-handle>
        <div class="agent-web-side-panel" v-show="sidePanelOpen && !workbenchOpen">
            <agent-console-sidebar v-if="infoOpen" :state="consoleState"></agent-console-sidebar>
        </div>
        <section class="agent-web-workbench" v-show="workbenchOpen" [attr.aria-label]="webText('workspaceFiles')">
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
                    <span class="agent-web-workbench-activity-spacer"></span>
                    <button type="button" class="agent-web-workbench-activity-button is-close"
                        [attr.aria-label]="webText('closeTab')" [attr.title]="webText('closeTab')" @click="closeWorkbench">✕</button>
                </nav>
                <div class="agent-web-workbench-main">
                    <agent-web-review-panel v-if="reviewOpen" :state="consoleState" @closeAction="closeWorkbench"></agent-web-review-panel>
                    <agent-web-workspace-files v-if="workspaceFilesMounted" v-show="filesOpen && !reviewOpen" :workspacePath="workspacePath"></agent-web-workspace-files>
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
    private subscription?: { unsubscribe(): void };
    private stateSubscription?: () => void;
    private reviewSubscription?: () => void;
    private workspaceSubscription?: () => void;
    private workspaceValue = '';
    private routeRevision = 0;
    reviewState: any;
    reviewOpenFlag = false;
    private widths = new Map<string, typeof AGENT_WEB_SIDE_PANEL_DEFAULTS>();
    private pendingWidth?: { workspace: string; kind: 'reviewWidth' | 'filesWidth'; value: number };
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
        return !this.infoOpen && this.host.filesOpen;
    }

    get workspaceFilesMounted(): boolean {
        return this.host.workspaceFilesMounted || this.host.filesOpen;
    }

    get workbenchOpen(): boolean {
        return this.reviewOpen || this.filesOpen;
    }

    get consoleState(): any {
        // The console is mounted as a separate application with its own effect.
        // Hand the child the raw state so its bindings wrap it with the page
        // effect; a foreign-effect proxy would silently skip dependency tracking.
        return unwrapReactive(this.reviewState || this.host.state);
    }

    get reviewOpen(): boolean {
        return !this.infoOpen && this.reviewOpenFlag;
    }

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
        return this.webText(this.reviewOpen ? 'review' : 'workspaceFiles');
    }

    showReviewWorkbench(): void {
        if (!this.reviewOpen) void this.host.openReview();
    }

    showFilesWorkbench(): void {
        if (!this.filesOpen) this.host.showWorkspaceFiles();
    }

    closeWorkbench(): void {
        this.host.filesOpen = false;
        this.host.closeReview();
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
        if (this.widths.has(workspace)) return;
        try {
            const prefs = await loadAgentWebSidePanelPrefs(this.config, workspace);
            if (!this.widths.has(workspace)) this.widths = new Map(this.widths).set(workspace, prefs);
        } catch (error) {
            console.warn('Unable to load side panel width', error);
        }
    }

    async onAfterViewInit(): Promise<void> {
        const root = unwrapReactive(unwrapReactive(this.elementRef).nativeElement) as HTMLElement;
        const container = root.querySelector<HTMLElement>('.agent-web-console-host');
        if (!container) return;
        this.consoleContainer = container;
        // The console mount replaces the host's children; the drawer is a sibling.
        this.host.filesOpen = false;
        this.host.workspaceFilesMounted = false;
        const window = container.ownerDocument.defaultView;
        if (window) {
            const resize = () => { this.viewportWidth = window.innerWidth; };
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
        this.reviewSubscription = this.host.subscribeReview(open => { this.reviewOpenFlag = open; });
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
        this.subscription?.unsubscribe();
        this.reviewSubscription?.();
        this.stateSubscription?.();
        this.workspaceSubscription?.();
        this.workspaceSubscription = undefined;
        await this.host.dispose(this.consoleContainer);
    }
}
