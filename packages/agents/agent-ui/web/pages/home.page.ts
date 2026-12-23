import { Component, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebPendingApproval, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentHomeComponent } from '../../src/AgentHomeComponent';
import type { AgentHomeAdapter, AgentHomeApprovalSummary, AgentHomeProjectOverview, AgentHomeSession } from '../../src/AgentHomeAdapter';
import { AgentWebWorkspaceService } from '../../web-console/workspace-service';
import { agentWebProjectSettingsUrl } from '../project-menu';
import { loadAgentWebProjectMetadata, loadAgentWebProjectOverview } from '../../src/AgentProjectMenuModel';

/** Web home route: thin platform adapter around the shared Home component. */
@Component({
    selector: 'agent-web-home-page',
    imports: [AgentHomeComponent],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <agent-home :workspace="workspacePath" :adapter="homeAdapter" :labels="homeLabels" :locale="homeLocale"></agent-home>
    </div>`
})
export class AgentWebHomePageComponent implements OnInit, OnDestroy {
    @ViewChild(AgentHomeComponent) private homeRef?: AgentHomeComponent;
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: AgentWebTranslator;
    readonly homeAdapter: AgentHomeAdapter;
    readonly config: AgentWebConfig;

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig,
        @Optional() private workspaceService?: AgentWebWorkspaceService
    ) {
        this.config = config;
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
        this.homeAdapter = this.createAdapter();
    }

    private createAdapter(): AgentHomeAdapter {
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
            openProjectSettings: (workspace) => { void this.router.navigateByUrl(agentWebProjectSettingsUrl(workspace)); }
        };
    }

    private async loadApprovals(): Promise<AgentHomeApprovalSummary> {
        const catalog: any = this.catalog;
        const result = typeof catalog.pendingApprovals === 'function'
            ? await catalog.pendingApprovals().catch(() => [] as AgentWebPendingApproval[])
            : typeof catalog.pendingApprovalCount === 'function'
                ? await catalog.pendingApprovalCount().catch(() => 0)
                : 0;
        const pending = Array.isArray(result) ? result as AgentWebPendingApproval[] : [];
        const sessionCounts: Record<string, number> = {};
        for (const approval of pending) {
            if (approval.sessionId) sessionCounts[approval.sessionId] = (sessionCounts[approval.sessionId] || 0) + 1;
        }
        return {
            count: Array.isArray(result) ? pending.length : Number(result) || 0,
            sessionCounts
        };
    }

    private async loadProjectOverview(sessions: readonly AgentHomeSession[]): Promise<AgentHomeProjectOverview> {
        const service = this.workspaceService;
        if (!service) {
            return { metadata: {}, details: {} };
        }
        const summary = sessions as AgentWebSessionSummary[];
        if (typeof service.info === 'function') {
            const overview = await loadAgentWebProjectOverview(summary, workspace => service.info(workspace));
            return { metadata: overview.metadata, details: overview.details };
        }
        if (typeof service.projectMetadata !== 'function') {
            return { metadata: {}, details: {} };
        }
        const metadata = await loadAgentWebProjectMetadata(summary, workspace => service.projectMetadata(workspace));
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
        setAgentWebDocumentTitle(this.webTranslator, 'home');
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
