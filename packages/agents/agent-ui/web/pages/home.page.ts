import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from '../web-i18n';
import { AgentWorkbenchComponent, type AgentWorkbenchGroupView } from '../../src/AgentWorkbenchComponent';
import { filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, summarizeAgentWorkbenchSessions, type AgentWorkbenchProject, type AgentWorkbenchSessionGroup } from '../../src/AgentWorkbenchSessionProjection';

type HomeSession = AgentWebSessionSummary;

/** Home route: project/session overview modelled on opencode's Home. */
@Component({
    selector: 'agent-web-home-page',
    imports: [AgentWorkbenchComponent],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel">
            <agent-workbench :projects="projects" :selectedProjectId="selectedProject" :totalSessions="sessions.length"
                :search="query" :summary="sessionSummaryLabel" :groups="workbenchGroups" :labels="workbenchLabels"
                :pinnedCount="signals.pinned" :blockedCount="signals.blocked" :approvalCount="approvalCount" :helpAvailable="true"
                :loading="loading" :error="error" @projectAction="selectProject" @searchAction="searchChanged"
                @sessionAction="openById" @newSessionAction="createSession" @settingsAction="openSettings"
                @teamsAction="openTeams" @helpAction="toggleHelp" @retryAction="retryLoad"></agent-workbench>
        </div>
        <div class="agent-web-help-overlay" v-if="helpOpen" @click="helpBackdrop($event)">
            <div class="agent-web-help" role="dialog" aria-modal="true" [attr.aria-label]="webText('helpTitle')">
                <div class="agent-web-help-head">
                    <label>{{webText('helpTitle')}}</label>
                    <button type="button" class="agent-web-help-close" [attr.aria-label]="webText('helpClose')" @click="toggleHelp">✕</button>
                </div>
                <div class="agent-web-help-row"><kbd>Ctrl</kbd><kbd>K</kbd><span>{{webText('helpSearch')}}</span></div>
                <div class="agent-web-help-row"><kbd>/</kbd><span>{{webText('helpCommands')}}</span></div>
                <div class="agent-web-help-row"><kbd>@</kbd><span>{{webText('helpMentions')}}</span></div>
                <div class="agent-web-help-row"><kbd>Enter</kbd><span>{{webText('helpSend')}}</span></div>
                <div class="agent-web-help-row"><kbd>Esc</kbd><span>{{webText('helpInterrupt')}}</span></div>
                <div class="agent-web-help-row"><kbd>/home</kbd><span>{{webText('helpWorkbench')}}</span></div>
            </div>
        </div>
    </div>
    `
})
export class AgentWebHomePageComponent implements OnInit {
    sessions: HomeSession[] = [];
    selectedProject = '';
    query = '';
    error = '';
    loading = false;
    approvalCount = 0;
    helpOpen = false;
    workspace = '';
    readonly webTranslator: AgentWebTranslator;

    private busy = false;

    webText(key: string): string {
        return this.webTranslator.text(key);
    }

    groupLabel(label: string): string {
        return this.webText(label);
    }

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    async onInit(): Promise<void> {
        this.workspace = this.config.workspace || '';
        await this.load();
    }

    get projects(): AgentWorkbenchProject[] {
        return projectAgentWorkbenchProjects(this.sessions);
    }

    get filteredSessions(): HomeSession[] {
        return filterAgentWorkbenchSessions(this.sessions, this.selectedProject, this.query);
    }

    get signals() {
        return summarizeAgentWorkbenchSessions(this.filteredSessions);
    }

    get sessionSummaryLabel(): string {
        const count = this.filteredSessions.length;
        return `${count} ${this.webText(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    get groupedSessions(): AgentWorkbenchSessionGroup<HomeSession>[] {
        return groupAgentWorkbenchSessions(this.filteredSessions);
    }

    get workbenchGroups(): AgentWorkbenchGroupView[] {
        return this.groupedSessions.map(group => ({
            label: this.groupLabel(group.label),
            sessions: group.sessions.map(session => ({ id: session.id, title: session.title || session.id, detail: this.webTranslator.relativeTime(session.lastActiveAt) }))
        }));
    }

    get workbenchLabels(): Record<string, string> {
        const keys = ['projects', 'allProjects', 'sessions', 'newSession', 'searchPlaceholder', 'searchSessions', 'searchShortcut', 'noSessions', 'settings', 'teams', 'loading', 'retry', 'pinned', 'blocked', 'approvals', 'help'];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    protected async load(): Promise<void> {
        this.loading = true;
        this.error = '';
        try {
            const approvals = typeof this.catalog.pendingApprovalCount === 'function'
                ? this.catalog.pendingApprovalCount().catch(() => 0)
                : Promise.resolve(0);
            const [sessions, approvalCount] = await Promise.all([this.catalog.list(), approvals]);
            this.sessions = sessions;
            this.approvalCount = approvalCount;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    retryLoad(): void { void this.load(); }
    toggleHelp(): void { this.helpOpen = !this.helpOpen; }
    helpBackdrop(event: Event): void {
        if (event?.target === event?.currentTarget) {
            this.helpOpen = false;
        }
    }
    searchChanged(query: string): void { this.query = query; }
    openById(id: string): void {
        const session = this.filteredSessions.find(item => item.id === id);
        if (session) this.open(session);
    }

    onSearch(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value || '');
    }

    selectProject(projectId: string): void {
        this.selectedProject = projectId;
    }

    open(session: AgentWebSessionSummary): void {
        void this.router.navigateByUrl(this.catalog.route(session.projectId, session.id));
    }

    async createSession(): Promise<void> {
        if (this.busy) return;
        this.busy = true;
        try {
            const created = await this.catalog.create();
            if (created) {
                await this.router.navigateByUrl(this.catalog.route(created.projectId, created.id));
            }
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.busy = false;
        }
    }

    openSettings(): void {
        void this.router.navigateByUrl('/settings');
    }

    openTeams(): void {
        void this.router.navigateByUrl('/teams');
    }

}
