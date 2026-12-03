import { Attribute, Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { formatAgentUiLabel } from './agent-ui.i18n';

export interface AgentWorkbenchProjectView { id: string; label: string; initial?: string; count?: number; }
export interface AgentWorkbenchSessionView { id: string; title: string; detail?: string; }
export interface AgentWorkbenchGroupView { label: string; sessions: AgentWorkbenchSessionView[]; }

/** Renderer-neutral workbench. The host owns filtering, grouping and navigation. */
@Component({
    selector: 'agent-workbench',
    template: `
    <div class="agent-workbench" data-semantic-kind="agent-workbench">
        <div class="home-layout">
            <aside class="home-projects" aria-label="{{projectsText}}">
                <label class="home-column-title">{{projectsText}}</label>
                <button type="button" class="home-project" [class]="selectedProjectId === '' ? 'is-active' : ''" aria-pressed="{{!selectedProjectId}}" @click="selectProject('')">
                    <span>{{focus === 'projects' && !selectedProjectId ? '› ' : ''}}{{allProjectsText}}</span><span class="home-project-count">{{totalSessions}}</span>
                </button>
                <button type="button" class="home-project" v-for="project in projects" [class]="selectedProjectId === project.id ? 'is-active' : ''" aria-pressed="{{selectedProjectId === project.id}}" @click="selectProject(project.id)">
                    <span class="home-project-icon">{{focus === 'projects' && selectedProjectId === project.id ? '›' : project.initial}}</span><span class="home-project-label">{{project.label}}</span><span class="home-project-count">{{project.count}}</span>
                </button>
            </aside>
            <section class="home-sessions">
                <div class="home-head"><label class="home-column-title">{{sessionsText}}</label><button type="button" class="home-primary" @click="newSession">+ {{newSessionText}}</button></div>
                <input class="home-search" type="search" [value]="search" placeholder="{{searchPlaceholderText}}" aria-label="{{searchText}}" @input="changeSearch($event)" />
                <label v-if="loading">{{loadingText}}</label>
                <div class="home-error" v-if="error" role="alert"><label>{{error}}</label><button type="button" @click="retry">{{retryText}}</button></div>
                <div class="home-home-summary"><span>{{summary}}</span><span class="home-summary-key">{{shortcutText}}</span></div>
                <div class="home-group" v-for="group in groups">
                    <label class="home-section">{{group.label}}</label>
                    <button type="button" class="home-session" v-for="session in group.sessions" aria-selected="{{focus === 'sessions' && selectedSessionId === session.id}}" @click="openSession(session.id)">
                        <span class="home-session-title">{{focus === 'sessions' && selectedSessionId === session.id ? '› ' : ''}}{{session.title}}</span><span class="home-session-age">{{session.detail}}</span>
                    </button>
                </div>
                <label class="home-section" v-if="!loading && !error && !hasSessions">{{emptyText}}</label>
            </section>
        </div>
        <div class="home-actions"><button type="button" v-if="teamsAvailable" @click="openTeams">{{teamsText}}</button><button type="button" @click="openSettings">{{settingsText}}</button></div>
    </div>`
})
export class AgentWorkbenchComponent {
    constructor(@Optional() private translator?: TranslatorService) {}

    @Attribute() projects: AgentWorkbenchProjectView[] = [];
    @Attribute() selectedProjectId = '';
    @Attribute() selectedSessionId = '';
    @Attribute() focus = '';
    @Attribute() teamsAvailable = true;
    @Attribute() totalSessions = 0;
    @Attribute() search = '';
    @Attribute() summary = '';
    @Attribute() groups: AgentWorkbenchGroupView[] = [];
    @Attribute() loading = false;
    @Attribute() error = '';
    /** Optional host-localized labels, for hosts with their own locale lifecycle. */
    @Attribute() labels: Record<string, string> = {};
    @Attribute() projectAction?: (id: string) => void;
    @Attribute() searchAction?: (query: string) => void;
    @Attribute() sessionAction?: (id: string) => void;
    @Attribute() newSessionAction?: () => void;
    @Attribute() settingsAction?: () => void;
    @Attribute() teamsAction?: () => void;
    @Attribute() retryAction?: () => void;

    private label(key: string, fallback: string): string { return this.labels[key] || formatAgentUiLabel(this.translator, `agent.web.${key}`, fallback); }
    get newSessionText(): string { return this.label('newSession', 'New session'); }
    get settingsText(): string { return this.label('settings', 'Settings'); }
    get teamsText(): string { return this.label('teams', 'Teams'); }
    get projectsText(): string { return this.label('projects', 'Projects'); }
    get allProjectsText(): string { return this.label('allProjects', 'All projects'); }
    get sessionsText(): string { return this.label('sessions', 'Sessions'); }
    get searchText(): string { return this.label('searchSessions', 'Search sessions'); }
    get searchPlaceholderText(): string { return this.label('searchPlaceholder', 'Search sessions'); }
    get shortcutText(): string { return this.label('searchShortcut', 'Ctrl K to search'); }
    get emptyText(): string { return this.label('noSessions', 'No sessions match this view.'); }
    get loadingText(): string { return this.label('loading', 'Loading…'); }
    get retryText(): string { return this.label('retry', 'Retry'); }
    get hasSessions(): boolean { return this.groups.some(group => group.sessions.length > 0); }

    selectProject(id: string): void { this.projectAction?.(id); }
    openSession(id: string): void { this.sessionAction?.(id); }
    newSession(): void { this.newSessionAction?.(); }
    openSettings(): void { this.settingsAction?.(); }
    openTeams(): void { this.teamsAction?.(); }
    retry(): void { this.retryAction?.(); }
    changeSearch(event: { target?: { value?: unknown } }): void { this.searchAction?.(String(event?.target?.value ?? '')); }
}
