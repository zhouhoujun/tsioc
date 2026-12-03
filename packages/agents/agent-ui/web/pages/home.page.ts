import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from '../web-i18n';
import { AgentWorkbenchComponent, type AgentWorkbenchGroupView } from '../../src/AgentWorkbenchComponent';
import { filterAgentWorkbenchSessions, groupAgentWorkbenchSessions, projectAgentWorkbenchProjects, type AgentWorkbenchProject, type AgentWorkbenchSessionGroup } from '../../src/AgentWorkbenchSessionProjection';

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
                :loading="loading" :error="error" @projectAction="selectProject" @searchAction="searchChanged"
                @sessionAction="openById" @newSessionAction="createSession" @settingsAction="openSettings"
                @teamsAction="openTeams" @retryAction="retryLoad"></agent-workbench>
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
        const keys = ['projects', 'allProjects', 'sessions', 'newSession', 'searchPlaceholder', 'searchSessions', 'searchShortcut', 'noSessions', 'settings', 'teams', 'loading', 'retry'];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    protected async load(): Promise<void> {
        this.loading = true;
        this.error = '';
        try {
            this.sessions = await this.catalog.list();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    retryLoad(): void { void this.load(); }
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
