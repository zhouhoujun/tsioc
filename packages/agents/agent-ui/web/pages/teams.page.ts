import { Component, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { WebSessionCatalogService } from '../../web-console/session-catalog';
import { createWebTranslator, setWebDocumentTitle, type WebTranslator } from '../web-i18n';
import { WebTeamsService } from '../../web-console/teams-data';
import { WEB_CONFIG, WebConfig } from '../../web-console/web-config';
import { TeamsComponent } from '../../src/TeamsComponent';
import { AGENT_TEAMS_ADAPTER, type TeamsAdapter } from '../../src/TeamsAdapter';

/** Web teams route: thin platform adapter around the shared Teams component. */
@Component({
    selector: 'agent-web-teams-page',
    imports: [TeamsComponent],
    providers: [{
        provide: AGENT_TEAMS_ADAPTER,
        useFactory: (teams: WebTeamsService, catalog: WebSessionCatalogService, router: Router): TeamsAdapter => ({
            listMessages: (limit, offset) => teams.listWithStats(limit, offset),
            listSessions: () => catalog.list({ includeArchived: true }).catch(() => []),
            sendMessage: (sessionId, text, options) => teams.send(sessionId, text, options),
            openSession: (projectId, sessionId) => {
                void router.navigateByUrl(catalog.route(projectId, sessionId));
            }
        }),
        deps: [WebTeamsService, WebSessionCatalogService, Router]
    }],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <agent-teams :labels="teamsLabels"></agent-teams>
    </div>`
})
export class WebTeamsPageComponent implements OnInit, OnDestroy {
    @ViewChild(TeamsComponent) private teams?: TeamsComponent;
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: WebTranslator;

    constructor(@Inject(WEB_CONFIG) config: WebConfig) {
        this.webTranslator = createWebTranslator(config.localeState || config.locale);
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
        setWebDocumentTitle(this.webTranslator, 'teams');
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
