import { Component, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebTeamsService } from '../../web-console/teams-data';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AgentTeamsComponent } from '../../src/AgentTeamsComponent';
import { AGENT_TEAMS_ADAPTER, type AgentTeamsAdapter } from '../../src/AgentTeamsAdapter';

/** Web teams route: thin platform adapter around the shared Teams component. */
@Component({
    selector: 'agent-web-teams-page',
    imports: [AgentTeamsComponent],
    providers: [{
        provide: AGENT_TEAMS_ADAPTER,
        useFactory: (teams: AgentWebTeamsService, catalog: AgentWebSessionCatalogService, router: Router): AgentTeamsAdapter => ({
            listMessages: (limit, offset) => teams.listWithStats(limit, offset),
            listSessions: () => catalog.list({ includeArchived: true }).catch(() => []),
            sendMessage: (sessionId, text, options) => teams.send(sessionId, text, options),
            openSession: (projectId, sessionId) => {
                void router.navigateByUrl(catalog.route(projectId, sessionId));
            }
        }),
        deps: [AgentWebTeamsService, AgentWebSessionCatalogService, Router]
    }],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <agent-teams :labels="teamsLabels"></agent-teams>
    </div>`
})
export class AgentWebTeamsPageComponent implements OnInit, OnDestroy {
    @ViewChild(AgentTeamsComponent) private teams?: AgentTeamsComponent;
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: AgentWebTranslator;

    constructor(@Inject(AGENT_WEB_CONFIG) config: AgentWebConfig) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    get teamsLabels(): Record<string, string> {
        const keys = [
            'teams', 'refresh', 'loading', 'teamSendTitle', 'teamSendChoose', 'teamSendPlaceholder',
            'teamSendWake', 'teamSendAction', 'teamSending', 'teamSearchPlaceholder', 'teamNoMatches',
            'noTeamMessages', 'openSession', 'teamLoadMore', 'teamLoadingMore', 'teamSendChooseHint',
            'teamSendEmptyDraft', 'teamSent', 'teamSentWake', 'messagesScanned', 'teamFrom',
            'teamGroupCount', 'teamGroupCountOne', 'newSession', 'lessThanMinute', 'minutesAgo',
            'hoursAgo', 'daysAgo'
        ];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'teams');
        // Another agent can send a message while this page is open: refresh on
        // focus/visibility (event-driven), never with a poll timer. DOM objects
        // live in the closure because the component instance is a proxy.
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
        void this.teams?.reload();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
    }
}
