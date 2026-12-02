import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService, AgentWebSessionSummary } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';

function ageLabel(updatedAt: number): string {
    const minutes = Math.floor(Math.max(0, Date.now() - Number(updatedAt || 0)) / 60000);
    if (minutes < 1) return '<1m';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
}

/** Home route: session catalog only; never imports the console graph. */
@Component({
    selector: 'agent-web-home-page',
    template: `
    <div class="agent-web-home">
        <div class="console-panel console-home-panel">
            <label class="home-title">TSDI Agent</label>
            <label class="home-meta">{{workspace}}</label>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="sessions.length">Recent sessions</label>
            <button type="button" class="home-session" v-for="session in sessions" @click="open(session)">
                <span class="home-session-title">{{session.title || session.id}}</span>
                <span class="home-session-age">{{age(session.lastActiveAt)}}</span>
            </button>
            <div class="home-actions">
                <button type="button" @click="createSession">New session</button>
                <button type="button" @click="openSettings">Settings</button>
            </div>
        </div>
    </div>
    `
})
export class AgentWebHomePageComponent implements OnInit {
    sessions: Array<AgentWebSessionSummary & { age: string }> = [];
    error = '';
    workspace = '';
    private busy = false;

    constructor(
        private router: Router,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) private config: AgentWebConfig
    ) { }

    async onInit(): Promise<void> {
        this.workspace = this.config.workspace || '';
        await this.load();
    }

    protected async load(): Promise<void> {
        try {
            this.sessions = (await this.catalog.list()).map(session => ({
                ...session,
                age: ageLabel(session.lastActiveAt)
            }));
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    age(updatedAt: number): string {
        return ageLabel(updatedAt);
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
}
