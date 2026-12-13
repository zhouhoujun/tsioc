import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebTeamsService, AgentWebCrossSessionMessage } from '../../web-console/teams-data';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';

/** Web teams route: read-only cross-session messages (opt-in at the gateway). */
@Component({
    selector: 'agent-web-teams-page',
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel agent-web-teams">
            <div class="home-head">
                <label class="home-column-title">{{webText('teams')}}</label>
                <button type="button" class="home-refresh" @click="reload">{{webText('refresh')}}</button>
            </div>
            <label class="home-section" v-if="scanned">{{webText('messagesScanned', { messages: messages.length, sessions: scanned })}}</label>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="!messages.length && !error">{{webText('noTeamMessages')}}</label>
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
    readonly webTranslator: AgentWebTranslator;

    constructor(
        private router: Router,
        private teams: AgentWebTeamsService,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'teams');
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
        return this.webTranslator.relativeTime(createdAt);
    }

    shortId(id: string): string {
        return String(id || '').slice(0, 8);
    }

    async open(sessionId: string): Promise<void> {
        const session = (await this.catalog.list()).find(item => item.id === sessionId);
        void this.router.navigateByUrl(this.catalog.route(session?.projectId || 'workspace', sessionId));
    }
}
