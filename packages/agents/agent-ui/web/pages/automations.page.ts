import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { createAgentWebTranslator, createAgentWebPanelTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebAutomationsService, type AgentWebAutomation } from '../../web-console/automations-data';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { describeScheduledTaskSchedule } from '../../src/AgentConsoleScheduledTaskFormat';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';

/** Web route parity for opencode's Automations page: gateway scheduled jobs. */
@Component({
    selector: 'agent-web-automations-page',
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel agent-web-automations">
            <div class="home-head">
                <label class="home-column-title">{{webText('automations')}}</label>
                <button type="button" class="home-refresh" @click="reload">{{webText('refresh')}}</button>
            </div>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="loading">{{webText('loading')}}</label>
            <label class="home-section" v-if="!loading && !automations.length && !error">{{webText('noAutomations')}}</label>
            <label class="home-section agent-web-automations-hint" v-if="!automations.length">{{webText('automationsHint')}}</label>
            <div class="agent-web-automation" v-for="job in automations" trackBy="id" [attr.data-automation-id]="job.id">
                <div class="agent-web-automation-main">
                    <span class="agent-web-automation-prompt">{{job.prompt}}</span>
                    <span class="agent-web-automation-schedule">{{scheduleText(job)}}</span>
                    <span class="agent-web-automation-meta">{{metaText(job)}}</span>
                    <span class="agent-web-automation-error" v-if="job.lastError">{{job.lastError}}</span>
                </div>
                <div class="agent-web-automation-actions">
                    <button type="button" class="agent-web-automation-action" @click="toggle(job)" [attr.disabled]="busyId === job.id ? 'disabled' : null">{{job.paused ? webText('resume') : webText('pause')}}</button>
                    <button type="button" class="agent-web-automation-action" @click="runNow(job)" [attr.disabled]="job.paused || job.running || busyId === job.id ? 'disabled' : null">{{webText('runNow')}}</button>
                    <button type="button" class="agent-web-automation-action" v-if="job.manualRecoveryRequired" @click="recover(job)" [attr.disabled]="busyId === job.id ? 'disabled' : null">{{webText('recover')}}</button>
                    <button type="button" class="agent-web-automation-action is-danger" @click="cancel(job)" [class]="confirmingCancelId === job.id ? 'agent-web-automation-action is-danger is-confirming' : 'agent-web-automation-action is-danger'" [attr.disabled]="busyId === job.id ? 'disabled' : null">{{confirmingCancelId === job.id ? webText('confirmCancel') : webText('cancel')}}</button>
                    <button type="button" class="agent-web-automation-action" @click="open(job)">{{webText('openSession')}}</button>
                </div>
            </div>
        </div>
    </div>
    `
})
export class AgentWebAutomationsPageComponent implements OnInit {
    automations: AgentWebAutomation[] = [];
    loading = false;
    error = '';
    confirmingCancelId = '';
    busyId = '';
    private sessionProjects = new Map<string, string>();
    private sessionTitles = new Map<string, string>();
    private disposeFocusRefresh?: () => void;
    readonly webTranslator: AgentWebTranslator;

    constructor(
        private router: Router,
        private automationsService: AgentWebAutomationsService,
        private catalog: AgentWebSessionCatalogService,
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig
    ) {
        this.webTranslator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.webTranslator.text(key, params);
    }

    async onInit(): Promise<void> {
        setAgentWebDocumentTitle(this.webTranslator, 'automations');
        // Jobs can change from the terminal or another tab: refresh when the
        // window regains focus/visibility (event-driven, never a poll timer).
        // DOM objects stay in the closure: the component instance is a reactive
        // proxy and a proxied `document` loses its method receiver.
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
        await this.reload();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
    }

    async reload(): Promise<void> {
        this.loading = true;
        try {
            const [automations, sessions] = await Promise.all([
                this.automationsService.list(),
                // Archived sessions still own jobs; map them so the row shows
                // its title and Open session lands in the right project.
                this.catalog.list({ includeArchived: true }).catch(() => [])
            ]);
            this.automations = automations;
            this.sessionProjects = new Map(sessions.map(session => [session.id, session.projectId]));
            this.sessionTitles = new Map(sessions.map(session => [session.id, session.title]));
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    /** Readable schedule from the shared `/jobs` formatter (same wording as the TUI). */
    scheduleText(job: AgentWebAutomation): string {
        return describeScheduledTaskSchedule(job as any, createAgentWebPanelTranslator(this.webTranslator.locale));
    }

    metaText(job: AgentWebAutomation): string {
        const parts: string[] = [];
        const sessionTitle = this.sessionTitles.get(job.sessionId);
        if (sessionTitle) {
            parts.push(this.webText('inSession', { title: sessionTitle }));
        }
        if (job.paused) {
            parts.push(this.webText('paused'));
        } else if (job.running) {
            parts.push(this.webText('running'));
        }
        if (Number.isFinite(Number(job.runCount))) {
            parts.push(this.webText('runs', { count: job.runCount }));
        }
        if (job.nextRunAt && !job.paused) {
            parts.push(this.webText('nextRun', { time: this.timestamp(job.nextRunAt) }));
        }
        if (job.lastRunAt) {
            parts.push(this.webText('lastRun', { time: this.translatorAge(job.lastRunAt) }));
        }
        return parts.join(' · ');
    }

    timestamp(value: number): string {
        return new Date(value).toLocaleString(this.webTranslator.locale);
    }

    translatorAge(value: number): string {
        return this.webTranslator.relativeTime(value);
    }

    async toggle(job: AgentWebAutomation): Promise<void> {
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            if (job.paused) {
                await this.automationsService.resume(job.id);
            } else {
                await this.automationsService.pause(job.id);
            }
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    async runNow(job: AgentWebAutomation): Promise<void> {
        if (job.paused || job.running || !this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.automationsService.runNow(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    async recover(job: AgentWebAutomation): Promise<void> {
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.automationsService.recover(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    /** Two-step cancel: the first click asks, the second applies. */
    async cancel(job: AgentWebAutomation): Promise<void> {
        if (this.confirmingCancelId !== job.id) {
            this.confirmingCancelId = job.id;
            return;
        }
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.automationsService.cancel(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    /** Ignore a second click while an action for this page is still in flight. */
    private beginAction(job: AgentWebAutomation): boolean {
        if (this.busyId) {
            return false;
        }
        this.busyId = job.id;
        return true;
    }

    private endAction(): void {
        this.busyId = '';
    }

    open(job: AgentWebAutomation): void {
        if (!job.sessionId) {
            return;
        }
        const projectId = this.sessionProjects.get(job.sessionId) || 'workspace';
        void this.router.navigateByUrl(this.catalog.route(projectId, job.sessionId));
    }
}
