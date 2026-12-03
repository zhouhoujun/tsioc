import { Component, OnInit } from '@tsdi/components';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AgentWebTeamsService, AgentWebCrossSessionMessage } from '../../web-console/teams-data';

function relativeTime(createdAt: number): string {
    const minutes = Math.floor(Math.max(0, Date.now() - Number(createdAt || 0)) / 60000);
    if (minutes < 1) return '<1m';
    if (minutes < 60) return `${minutes}m`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h`;
    return `${Math.floor(hours / 24)}d`;
}

/** Web teams route: read-only cross-session messages (opt-in at the gateway). */
@Component({
    selector: 'agent-web-teams-page',
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel agent-web-teams">
            <div class="home-head">
                <label class="home-column-title">Teams</label>
                <button type="button" class="home-refresh" @click="reload">Refresh</button>
            </div>
            <label class="home-section" v-if="scanned">{{messages.length}} messages · {{scanned}} sessions scanned</label>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="!messages.length && !error">No cross-session messages yet.</label>
            <button type="button" class="home-session" v-for="message in messages" @click="open(message.sessionId)">
                <span class="home-session-title">
                    <span class="home-from" v-if="message.fromSessionId">{{shortId(message.fromSessionId)}} → </span>{{message.content}}
                </span>
                <span class="home-session-age">{{age(message.createdAt)}}</span>
            </button>
        </div>
    </div>
    `
})
export class AgentWebTeamsPageComponent implements OnInit {
    messages: AgentWebCrossSessionMessage[] = [];
    scanned = 0;
    error = '';

    constructor(
        private router: Router,
        private teams: AgentWebTeamsService,
        private catalog: AgentWebSessionCatalogService
    ) { }

    async onInit(): Promise<void> {
        await this.reload();
    }

    async reload(): Promise<void> {
        try {
            this.messages = await this.teams.list(100);
            this.scanned = new Set(this.messages.map(message => message.sessionId)).size;
            this.error = '';
        } catch (error) {
            this.messages = [];
            this.scanned = 0;
            this.error = error instanceof Error ? error.message : String(error);
        }
    }

    age(createdAt: number): string {
        return relativeTime(createdAt);
    }

    shortId(id: string): string {
        return String(id || '').slice(0, 8);
    }

    async open(sessionId: string): Promise<void> {
        const session = (await this.catalog.list()).find(item => item.id === sessionId);
        void this.router.navigateByUrl(this.catalog.route(session?.projectId || 'workspace', sessionId));
    }
}
