import { Component, OnDestroy, OnInit, ViewChild } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { createAgentWebTranslator, createAgentWebPanelTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebAutomationsService } from '../../web-console/automations-data';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';
import { AgentAutomationsComponent } from '../../src/AgentAutomationsComponent';
import { AGENT_AUTOMATIONS_ADAPTER, type AgentAutomationTask, type AgentAutomationsAdapter } from '../../src/AgentAutomationsAdapter';

/** Web automations route: thin platform adapter around the shared Automations component. */
@Component({
    selector: 'agent-web-automations-page',
    imports: [AgentAutomationsComponent],
    providers: [{
        provide: AGENT_AUTOMATIONS_ADAPTER,
        useFactory: (automations: AgentWebAutomationsService, catalog: AgentWebSessionCatalogService, router: Router): AgentAutomationsAdapter => ({
            list: () => automations.list(),
            listSessions: () => catalog.list({ includeArchived: true }).catch(() => []),
            create: (input) => automations.create(input),
            update: (taskId, input) => automations.update(taskId, input),
            pause: (taskId) => automations.pause(taskId),
            resume: (taskId) => automations.resume(taskId),
            runNow: (taskId) => automations.runNow(taskId),
            recover: (taskId) => automations.recover(taskId),
            cancel: (taskId) => automations.cancel(taskId),
            openSession: (projectId, sessionId) => { void router.navigateByUrl(catalog.route(projectId, sessionId)); }
        }),
        deps: [AgentWebAutomationsService, AgentWebSessionCatalogService, Router]
    }],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <agent-automations :labels="automationsLabels" :panelTranslator="automationPanelTranslator" :locale="automationsLocale"></agent-automations>
    </div>`
})
export class AgentWebAutomationsPageComponent implements OnInit, OnDestroy {
    @ViewChild(AgentAutomationsComponent) private automations?: AgentAutomationsComponent;
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: AgentWebTranslator;

    constructor(@Inject(AGENT_WEB_CONFIG) config: AgentWebConfig) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    get automationsLocale(): string {
        return this.webTranslator.locale;
    }

    get automationPanelTranslator() {
        return createAgentWebPanelTranslator(this.webTranslator.locale);
    }

    get automationsLabels(): Record<string, string> {
        const keys = [
            'automations', 'automationNew', 'refresh', 'loading', 'automationEditTitle', 'cancel',
            'automationSession', 'teamSendChoose', 'automationName', 'automationNamePlaceholder',
            'automationPrompt', 'automationCreatePromptPlaceholder', 'automationSchedule',
            'automationKindOnce', 'automationKindInterval', 'automationKindCron', 'automationCreateDelay',
            'automationCreateInterval', 'automationCreateCron', 'automationCreateCronPlaceholder',
            'automationSaveAction', 'automationCreateAction', 'automationSaving', 'automationCreating',
            'automationSearchPlaceholder', 'automationNoMatches', 'noAutomations', 'automationsHint',
            'automationTiming', 'automationFailure', 'resume', 'pause', 'runNow', 'recover',
            'automationEdit', 'confirmCancel', 'openSession', 'newSession', 'automationFailed',
            'running', 'paused', 'automationActive', 'automationRawCron', 'automationRawInterval',
            'automationRawOnce', 'inSession', 'runs', 'nextRun', 'lastRun', 'automationCreated',
            'automationFailures', 'automationCreateNoSession', 'automationCreatePromptRequired',
            'automationCreateCronRequired', 'automationCreateMinutesInvalid', 'lessThanMinute',
            'minutesAgo', 'hoursAgo', 'daysAgo'
        ];
        return Object.fromEntries(keys.map(key => [key, this.webText(key)]));
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'automations');
        // Jobs can change from the terminal or another tab: refresh when the
        // window regains focus/visibility (event-driven, never a poll timer).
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
        void this.automations?.reload();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
    }
}
