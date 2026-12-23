import { Component, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { catchError, combineLatest, defer, from, map, of, shareReplay, switchMap, type Observable } from 'rxjs';
import { Router } from '@tsdi/components/router';
import { WebSessionCatalogService, WebPendingApproval, WebSessionSummary } from '../../web-console/session-catalog';
import { WEB_CONFIG, WebConfig } from '../../web-console/web-config';
import { createWebTranslator, setWebDocumentTitle, type WebTranslator } from '../web-i18n';
import { HomeComponent } from '../../src/HomeComponent';
import type { HomeAdapter, HomeApprovalSummary, HomeProjectOverview, HomeSession, HomeViewData } from '../../src/HomeAdapter';
import { WebWorkspaceService } from '../../web-console/workspace-service';
import { webProjectSettingsUrl } from '../project-menu';
import { loadWebProjectMetadata, loadWebProjectOverview } from '../../src/ProjectMenuModel';

/** Web home route: thin platform adapter around the shared Home component. */
@Component({
    selector: 'agent-web-home-page',
    imports: [HomeComponent],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <agent-home :workspace="workspacePath" :adapter="homeAdapter" :labels="homeLabels" :locale="homeLocale"></agent-home>
    </div>`
})
export class WebHomePageComponent implements OnInit, OnDestroy {
    @ViewChild(HomeComponent) private homeRef?: HomeComponent;
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: WebTranslator;
    readonly homeAdapter: HomeAdapter;
    readonly config: WebConfig;

    constructor(
        private router: Router,
        private catalog: WebSessionCatalogService,
        @Inject(WEB_CONFIG) config: WebConfig,
        @Optional() private workspaceService?: WebWorkspaceService
    ) {
        this.config = config;
        this.webTranslator = createWebTranslator(config.localeState || config.locale);
        this.homeAdapter = this.createAdapter();
    }

    private createAdapter(): HomeAdapter {
        return {
            listSessions: (options) => this.catalog.list(options),
            pendingApprovals: () => this.loadApprovals(),
            loadProjectOverview: (sessions) => this.loadProjectOverview(sessions),
            createSession: (workspace) => this.catalog.create(workspace).then(session => session || undefined),
            setTitle: (sessionId, title) => this.catalog.setTitle(sessionId, title),
            setPinned: (sessionId, pinned) => this.catalog.setPinned(sessionId, pinned),
            setArchived: (sessionId, archived) => this.catalog.setArchived(sessionId, archived),
            route: (projectId, sessionId) => this.catalog.route(projectId, sessionId),
            navigate: (url) => { void this.router.navigateByUrl(url); },
            openProjectSettings: (workspace) => { void this.router.navigateByUrl(webProjectSettingsUrl(workspace)); },
            observeHome: () => this.observeHomeData()
        };
    }

    private approvalSummary(pending: readonly WebPendingApproval[]): HomeApprovalSummary {
        const sessionCounts: Record<string, number> = {};
        for (const approval of pending) {
            if (approval.sessionId) sessionCounts[approval.sessionId] = (sessionCounts[approval.sessionId] || 0) + 1;
        }
        return { count: pending.length, sessionCounts };
    }

    private observeApprovalSummary(): Observable<HomeApprovalSummary> {
        const catalog: any = this.catalog;
        const empty: HomeApprovalSummary = { count: 0, sessionCounts: {} };
        const source = typeof catalog.pendingApprovals$ === 'function'
            ? catalog.pendingApprovals$().pipe(map((pending: WebPendingApproval[]) => this.approvalSummary(Array.isArray(pending) ? pending : [])))
            : defer(() => from(this.loadApprovals()));
        return source.pipe(catchError(() => of(empty)));
    }

    private observeHomeData(): Observable<HomeViewData> {
        const catalog: any = this.catalog;
        const sessions$: Observable<WebSessionSummary[]> = (typeof catalog.list$ === 'function'
            ? catalog.list$()
            : defer(() => from(this.catalog.list()))
        ).pipe(shareReplay({ bufferSize: 1, refCount: true }));
        const emptyOverview: HomeProjectOverview = { metadata: {}, details: {} };
        const approvals$ = this.observeApprovalSummary();
        const overview$ = sessions$.pipe(
            switchMap(sessions => defer(() => from(this.loadProjectOverview(sessions)))
                .pipe(catchError(() => of(emptyOverview))))
        );
        return combineLatest([sessions$, approvals$, overview$]).pipe(
            map(([sessions, approvals, overview]) => ({
                sessions,
                approvals,
                metadata: overview?.metadata || {},
                details: overview?.details || {}
            }))
        );
    }

    private async loadApprovals(): Promise<HomeApprovalSummary> {
        const catalog: any = this.catalog;
        const result = typeof catalog.pendingApprovals === 'function'
            ? await catalog.pendingApprovals().catch(() => [] as WebPendingApproval[])
            : typeof catalog.pendingApprovalCount === 'function'
                ? await catalog.pendingApprovalCount().catch(() => 0)
                : 0;
        if (Array.isArray(result)) {
            return this.approvalSummary(result as WebPendingApproval[]);
        }
        return { count: Number(result) || 0, sessionCounts: {} };
    }

    private async loadProjectOverview(sessions: readonly HomeSession[]): Promise<HomeProjectOverview> {
        const service = this.workspaceService;
        if (!service) {
            return { metadata: {}, details: {} };
        }
        const summary = sessions as WebSessionSummary[];
        if (typeof service.info === 'function') {
            const overview = await loadWebProjectOverview(summary, workspace => service.info(workspace));
            return { metadata: overview.metadata, details: overview.details };
        }
        if (typeof service.projectMetadata !== 'function') {
            return { metadata: {}, details: {} };
        }
        const metadata = await loadWebProjectMetadata(summary, workspace => service.projectMetadata(workspace));
        return { metadata, details: {} };
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    get workspacePath(): string {
        return String(this.config.workspace || '').replace(/[\\/]+$/, '');
    }

    get homeLocale(): string {
        return this.webTranslator.locale;
    }

    get homeLabels(): Record<string, string> {
        const keys = [
            'home', 'project', 'projects', 'lastActive', 'gitUnavailable', 'gitBranchUnavailable', 'gitBranch',
            'gitChanges', 'session', 'sessionsCount', 'newSession', 'approvalBadge', 'addProject', 'helpClose',
            'manageSessions', 'hideArchived', 'showArchived', 'archived', 'save', 'rename', 'unpin', 'pin',
            'archive', 'unarchive', 'noSessions', 'helpTitle', 'helpSearch', 'helpCommands', 'helpMentions',
            'helpSend', 'helpInterrupt', 'helpWorkbench', 'projectSettings', 'allProjects', 'sessions',
            'searchPlaceholder', 'searchSessions', 'searchShortcut', 'settings', 'teams', 'automations', 'loading',
            'retry', 'pinned', 'blocked', 'approvals', 'help', 'folderSearchPlaceholder', 'recentWorkspaces',
            'workspacePathPlaceholder', 'addWorkspace', 'removeWorkspace', 'cancel', 'selectFolder', 'noSubfolders',
            'noWorkspaces', 'lessThanMinute', 'minutesAgo', 'hoursAgo', 'daysAgo'
        ];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    async onInit(): Promise<void> {
        setWebDocumentTitle(this.webTranslator, 'home');
        const doc = (globalThis as any)?.document;
        const win = doc?.defaultView ?? (globalThis as any)?.window;
        const onFocus = (): void => { void this.reload(); };
        const onVisibility = (): void => {
            if (doc?.visibilityState === 'visible') {
                void this.reload();
            }
        };
        win?.addEventListener?.('focus', onFocus);
        doc?.addEventListener?.('visibilitychange', onVisibility);
        this.disposeFocusRefresh = () => {
            win?.removeEventListener?.('focus', onFocus);
            doc?.removeEventListener?.('visibilitychange', onVisibility);
        };
    }

    reload(): void {
        void this.homeRef?.reload();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
    }
}
