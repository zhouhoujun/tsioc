import { AfterViewInit, Component, ElementRef, OnDestroy, unwrapReactive } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { ACTIVATED_ROUTE, ActivatedRouteSnapshot, Router } from '@tsdi/components/router';
import { AgentWebConsoleHostService } from '../../web-console/console-host';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { parseAgentConsoleRoute } from '../../web-console/routing';
import { AgentWebWorkspaceFilesComponent } from '../workspace-files';
import { AgentWebReviewPanelComponent } from '../review-panel';

/** Session route: mounts the full console and the workspace file drawer. */
@Component({
    selector: 'agent-web-session-page',
    imports: [AgentWebWorkspaceFilesComponent, AgentWebReviewPanelComponent],
    template: `
    <div class="agent-web-session-view">
        <div class="agent-web-console-host"></div>
        <agent-web-workspace-files v-if="filesOpen && !reviewOpen" :workspacePath="workspacePath"></agent-web-workspace-files>
        <agent-web-review-panel v-if="reviewOpen" :state="consoleState" :closeAction="closeReviewAction"></agent-web-review-panel>
    </div>
    `
})
export class AgentWebSessionPageComponent implements AfterViewInit, OnDestroy {
    private subscription?: { unsubscribe(): void };
    private stateSubscription?: () => void;
    private reviewSubscription?: () => void;
    reviewState: any;
    reviewOpenFlag = false;

    constructor(
        private elementRef: ElementRef,
        private router: Router,
        private host: AgentWebConsoleHostService,
        private catalog: AgentWebSessionCatalogService,
        @Optional() @Inject(ACTIVATED_ROUTE) private snapshot?: ActivatedRouteSnapshot | null
    ) { }

    get filesOpen(): boolean {
        return this.host.filesOpen;
    }

    get consoleState(): any {
        // The console is mounted as a separate application with its own effect.
        // Hand the child the raw state so its bindings wrap it with the page
        // effect; a foreign-effect proxy would silently skip dependency tracking.
        return unwrapReactive(this.reviewState || this.host.state);
    }

    get reviewOpen(): boolean {
        return this.reviewOpenFlag;
    }

    get closeReviewAction(): () => void {
        return () => this.closeReview();
    }

    closeReview(): void {
        this.host.closeReview();
    }

    get workspacePath(): string {
        const parsed = parseAgentConsoleRoute(String(this.router.url || '').split(/[?#]/)[0]);
        const projectId = String(parsed?.projectId || '');
        return projectId.startsWith('workspace:') ? projectId.slice('workspace:'.length) : '';
    }

    async onAfterViewInit(): Promise<void> {
        const container = (this.elementRef.nativeElement as HTMLElement).querySelector('.agent-web-console-host') as HTMLElement | null;
        if (!container) return;
        // The console mount replaces the host's children; the drawer is a sibling.
        this.host.filesOpen = false;
        const sessionId = String(this.snapshot?.params['sessionId'] || this.router.params['sessionId'] || '');
        const target = sessionId || (await this.catalog.ensure())?.id;
        await this.host.mount(container, { sessionId: target, workspace: this.workspacePath || undefined });
        this.reviewState = this.host.state;
        this.stateSubscription = this.host.subscribeState(state => { this.reviewState = state; });
        this.reviewSubscription = this.host.subscribeReview(open => { this.reviewOpenFlag = open; });
        this.subscription = this.router.events.subscribe(event => {
            if (event?.type !== 'NavigationEnd') {
                return;
            }
            const next = String(this.router.params['sessionId'] || '');
            if (next && next !== this.host.currentSessionId) {
                this.host.openSession(next);
            }
        });
    }

    async onDestroy(): Promise<void> {
        this.subscription?.unsubscribe();
        this.reviewSubscription?.();
        this.stateSubscription?.();
        await this.host.dispose();
    }
}
