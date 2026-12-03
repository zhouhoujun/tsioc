import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { createAgentWebTranslator, type AgentWebTranslator } from '../web-i18n';

interface HomeSession extends AgentWebSessionSummary {
    age: string;
}

interface HomeProject {
    id: string;
    label: string;
    initial: string;
    count: number;
}

interface HomeSessionGroup {
    label: string;
    sessions: HomeSession[];
}

function projectLabel(projectId: string): string {
    const value = String(projectId || '').replace(/^workspace:/, '').replace(/[\\/]+$/, '');
    const parts = value.split(/[\\/]+/).filter(Boolean);
    return parts[parts.length - 1] || value || 'Workspace';
}

function groupLabel(updatedAt: number): string {
    const now = new Date();
    const date = new Date(Number(updatedAt) || 0);
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (date.getTime() >= start) return 'Today';
    if (date.getTime() >= start - 24 * 60 * 60 * 1000) return 'Yesterday';
    if (date.getTime() >= start - 7 * 24 * 60 * 60 * 1000) return 'Previous 7 days';
    return 'Older';
}

/** Home route: project/session overview modelled on opencode's Home. */
@Component({
    selector: 'agent-web-home-page',
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel">
            <div class="home-layout">
                <aside class="home-projects">
                    <label class="home-column-title">{{webText('projects')}}</label>
                    <button type="button" class="home-project" [class]="selectedProject === '' ? 'is-active' : ''" @click="selectProject('')">
                        <span>{{webText('allProjects')}}</span><span class="home-project-count">{{sessions.length}}</span>
                    </button>
                    <button type="button" class="home-project" v-for="project in projects" [class]="selectedProject === project.id ? 'is-active' : ''" @click="selectProject(project.id)">
                        <span class="home-project-icon">{{project.initial}}</span>
                        <span class="home-project-label">{{project.label}}</span>
                        <span class="home-project-count">{{project.count}}</span>
                    </button>
                </aside>
                <section class="home-sessions">
                    <div class="home-head">
                        <label class="home-column-title">{{webText('sessions')}}</label>
                        <button type="button" class="home-primary" @click="createSession">+ {{webText('newSession')}}</button>
                    </div>
                    <input class="home-search" type="search" [placeholder]="webText('searchPlaceholder')" [attr.aria-label]="webText('searchSessions')" [value]="query" @input="onSearch($event)" />
                    <label class="home-error" v-if="error">{{error}}</label>
                    <div class="home-home-summary">
                        <span>{{sessionSummaryLabel}}</span>
                        <span class="home-summary-key">{{webText('searchShortcut')}}</span>
                    </div>
                    <div class="home-group" v-for="group in groupedSessions">
                        <label class="home-section">{{groupLabel(group.label)}}</label>
                        <button type="button" class="home-session" v-for="session in group.sessions" @click="open(session)">
                            <span class="home-session-title">{{session.title || session.id}}</span>
                            <span class="home-session-age">{{session.age}}</span>
                        </button>
                    </div>
                    <label class="home-section" v-if="!groupedSessions.length && !error">{{webText('noSessions')}}</label>
                </section>
            </div>
            <div class="home-actions">
                <button type="button" @click="openTeams">{{webText('teams')}}</button>
                <button type="button" @click="openSettings">{{webText('settings')}}</button>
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
    workspace = '';
    readonly webTranslator: AgentWebTranslator;

    private busy = false;

    webText(key: string): string {
        return this.webTranslator.text(key);
    }

    groupLabel(label: string): string {
        const keys: Record<string, string> = {
            Today: 'today',
            Yesterday: 'yesterday',
            'Previous 7 days': 'previous7Days',
            Older: 'older'
        };
        return this.webText(keys[label] || label);
    }

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.locale);
    }

    async onInit(): Promise<void> {
        this.workspace = this.config.workspace || '';
        await this.load();
    }

    get projects(): HomeProject[] {
        const projects = new Map<string, HomeProject>();
        for (const session of this.sessions) {
            const id = session.projectId || 'workspace';
            const existing = projects.get(id);
            if (existing) {
                existing.count += 1;
            } else {
                const label = projectLabel(id);
                projects.set(id, { id, label, initial: label.slice(0, 1).toUpperCase(), count: 1 });
            }
        }
        return [...projects.values()].sort((left, right) => right.count - left.count || left.label.localeCompare(right.label));
    }

    get filteredSessions(): HomeSession[] {
        const query = this.query.trim().toLowerCase();
        return this.sessions.filter(session => {
            if (this.selectedProject && session.projectId !== this.selectedProject) {
                return false;
            }
            if (!query) {
                return true;
            }
            return `${session.title} ${session.id} ${session.projectId}`.toLowerCase().includes(query);
        });
    }

    get sessionSummaryLabel(): string {
        const count = this.filteredSessions.length;
        return `${count} ${this.webText(count === 1 ? 'session' : 'sessionsCount')}`;
    }

    get groupedSessions(): HomeSessionGroup[] {
        const groups = new Map<string, HomeSession[]>();
        for (const session of this.filteredSessions) {
            const label = groupLabel(session.lastActiveAt);
            const group = groups.get(label);
            if (group) {
                group.push(session);
            } else {
                groups.set(label, [session]);
            }
        }
        const order = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];
        return order
            .filter(label => groups.has(label))
            .map(label => ({ label, sessions: groups.get(label) || [] }));
    }

    protected async load(): Promise<void> {
        try {
            this.sessions = (await this.catalog.list()).map(session => ({
                ...session,
                age: this.webTranslator.relativeTime(session.lastActiveAt)
            }));
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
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
