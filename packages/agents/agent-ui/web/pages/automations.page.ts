import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { createAgentWebTranslator, createAgentWebPanelTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebAutomationsService, type AgentWebAutomation } from '../../web-console/automations-data';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import {
    describeScheduledTaskSchedule,
    formatScheduledTaskDuration,
    formatScheduledTaskTimestamp
} from '../../src/AgentConsoleScheduledTaskFormat';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';

type AutomationTone = 'active' | 'running' | 'paused' | 'failed';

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
            <div class="agent-web-automations-search-row" v-if="!loading && automations.length">
                <input class="agent-web-automations-search" type="text" autocomplete="off" spellcheck="false"
                    [value]="query" [attr.placeholder]="webText('automationSearchPlaceholder')"
                    [attr.aria-label]="webText('automationSearchPlaceholder')" @input="updateQuery($event)" />
                <span class="agent-web-automations-count">{{visibleAutomations.length}} / {{automations.length}}</span>
            </div>
            <label class="home-section" v-if="!loading && automations.length && !visibleAutomations.length">{{webText('automationNoMatches')}}</label>
            <label class="home-section" v-if="!loading && !automations.length && !error">{{webText('noAutomations')}}</label>
            <label class="home-section agent-web-automations-hint" v-if="!automations.length">{{webText('automationsHint')}}</label>

            <div class="agent-web-automations-layout" v-if="!loading && automations.length">
                <div class="agent-web-automations-list" role="listbox" [attr.aria-label]="webText('automations')">
                    <button type="button" class="agent-web-automation" v-for="job in visibleAutomations" trackBy="id"
                        role="option" [attr.data-automation-id]="job.id"
                        [attr.aria-selected]="isSelected(job) ? 'true' : 'false'"
                        [class]="isSelected(job) ? 'agent-web-automation is-selected' : 'agent-web-automation'"
                        @click="select(job)">
                        <span [class]="'agent-web-automation-dot is-' + tone(job)" [attr.title]="statusLabel(job)" aria-hidden="true"></span>
                        <span class="agent-web-automation-main">
                            <span class="agent-web-automation-prompt">{{jobTitle(job)}}</span>
                            <span class="agent-web-automation-schedule">{{scheduleText(job)}}</span>
                            <span class="agent-web-automation-meta">{{metaText(job)}}</span>
                        </span>
                        <span [class]="'agent-web-automation-pill is-' + tone(job)">{{statusLabel(job)}}</span>
                    </button>
                </div>

                <div class="agent-web-automation-detail" v-if="selected" [attr.data-automation-detail]="selected?.id">
                    <div class="agent-web-automation-detail-head">
                        <span class="agent-web-automation-detail-title">{{jobTitle(selected)}}</span>
                        <span [class]="'agent-web-automation-pill is-' + tone(selected)">{{statusLabel(selected)}}</span>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{webText('automationPrompt')}}</span>
                        <p class="agent-web-automation-body">{{selected?.prompt}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{webText('automationSchedule')}}</span>
                        <p class="agent-web-automation-body">{{scheduleText(selected)}}</p>
                        <p class="agent-web-automation-raw" v-if="scheduleRaw(selected)">{{scheduleRaw(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{webText('automationTiming')}}</span>
                        <p class="agent-web-automation-body">{{timingText(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{webText('automationSession')}}</span>
                        <p class="agent-web-automation-body">{{sessionText(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section is-error" v-if="selected?.lastError">
                        <span class="agent-web-automation-section-title">{{webText('automationFailure')}}</span>
                        <p class="agent-web-automation-body">{{selected?.lastError}}</p>
                    </div>
                    <div class="agent-web-automation-actions">
                        <button type="button" class="agent-web-automation-action" @click="toggle(selected)" [attr.disabled]="busyId === selected?.id ? 'disabled' : null">{{selected?.paused ? webText('resume') : webText('pause')}}</button>
                        <button type="button" class="agent-web-automation-action" @click="runNow(selected)" [attr.disabled]="selected?.paused || selected?.running || busyId === selected?.id ? 'disabled' : null">{{webText('runNow')}}</button>
                        <button type="button" class="agent-web-automation-action" v-if="selected?.manualRecoveryRequired" @click="recover(selected)" [attr.disabled]="busyId === selected?.id ? 'disabled' : null">{{webText('recover')}}</button>
                        <button type="button" class="agent-web-automation-action is-danger" @click="cancel(selected)" [class]="confirmingCancelId === selected?.id ? 'agent-web-automation-action is-danger is-confirming' : 'agent-web-automation-action is-danger'" [attr.disabled]="busyId === selected?.id ? 'disabled' : null">{{confirmingCancelId === selected?.id ? webText('confirmCancel') : webText('cancel')}}</button>
                        <button type="button" class="agent-web-automation-action" @click="open(selected)">{{webText('openSession')}}</button>
                    </div>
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
    query = '';
    selectedId = '';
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
            this.automations = sortAutomations(automations);
            this.sessionProjects = new Map(sessions.map(session => [session.id, session.projectId]));
            this.sessionTitles = new Map(sessions.map(session => [session.id, session.title]));
            if (this.selectedId && !this.automations.some(job => job.id === this.selectedId)) {
                this.selectedId = '';
            }
            this.error = '';
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    /** Jobs matching the search box; failure-first order keeps attention visible. */
    get visibleAutomations(): AgentWebAutomation[] {
        const needle = this.query.trim().toLowerCase();
        if (!needle) {
            return this.automations;
        }
        return this.automations.filter(job => [
            job.id,
            job.prompt,
            this.scheduleText(job),
            this.sessionTitles.get(job.sessionId) || '',
            this.statusLabel(job)
        ].join(' ').toLowerCase().includes(needle));
    }

    /** Detail target: the explicit selection, else the first visible row. */
    get selected(): AgentWebAutomation | undefined {
        const visible = this.visibleAutomations;
        return visible.find(job => job.id === this.selectedId) ?? visible[0];
    }

    isSelected(job: AgentWebAutomation): boolean {
        return this.selected?.id === job.id;
    }

    select(job: AgentWebAutomation): void {
        this.selectedId = job.id;
        this.confirmingCancelId = '';
    }

    updateQuery(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.confirmingCancelId = '';
    }

    /** Row title: the first prompt line, never a synthetic identifier. */
    jobTitle(job?: AgentWebAutomation): string {
        const first = String(job?.prompt || '').split(/\r?\n/).map(line => line.trim()).find(line => !!line) || '';
        return first.length > 90 ? `${first.slice(0, 89)}…` : first;
    }

    tone(job?: AgentWebAutomation): AutomationTone {
        if (!job) {
            return 'active';
        }
        if (job.manualRecoveryRequired || job.lastError) {
            return 'failed';
        }
        if (job.running) {
            return 'running';
        }
        return job.paused ? 'paused' : 'active';
    }

    statusLabel(job?: AgentWebAutomation): string {
        switch (this.tone(job)) {
            case 'failed': return this.webText('automationFailed');
            case 'running': return this.webText('running');
            case 'paused': return this.webText('paused');
            default: return this.webText('automationActive');
        }
    }

    /** Readable schedule from the shared `/jobs` formatter (same wording as the TUI). */
    scheduleText(job?: AgentWebAutomation): string {
        if (!job) {
            return '';
        }
        return describeScheduledTaskSchedule(job as any, createAgentWebPanelTranslator(this.webTranslator.locale));
    }

    /** The literal trigger behind the readable sentence (cron expression, interval, time). */
    scheduleRaw(job?: AgentWebAutomation): string {
        if (!job) {
            return '';
        }
        if (job.cronExpr) {
            return this.webText('automationRawCron', { expr: job.cronExpr });
        }
        if (Number.isFinite(Number(job.intervalMs))) {
            return this.webText('automationRawInterval', { value: formatScheduledTaskDuration(job.intervalMs) });
        }
        if (Number.isFinite(Number(job.runAt))) {
            return this.webText('automationRawOnce', { time: this.timestamp(Number(job.runAt)) });
        }
        return '';
    }

    /** Session + run history for the compact row. */
    metaText(job?: AgentWebAutomation): string {
        const parts: string[] = [];
        if (!job) {
            return '';
        }
        const sessionTitle = this.sessionTitles.get(job.sessionId);
        if (sessionTitle) {
            parts.push(this.webText('inSession', { title: sessionTitle }));
        }
        if (Number.isFinite(Number(job.runCount))) {
            parts.push(this.webText('runs', { count: job.runCount }));
        }
        return parts.join(' · ');
    }

    /** Next/last/created stamps with the shared local formatting. */
    timingText(job?: AgentWebAutomation): string {
        const parts: string[] = [];
        if (!job) {
            return '';
        }
        if (job.nextRunAt && !job.paused) {
            parts.push(this.webText('nextRun', { time: this.timestamp(job.nextRunAt) }));
        }
        if (job.lastRunAt) {
            parts.push(this.webText('lastRun', { time: `${this.timestamp(job.lastRunAt)} (${this.webTranslator.relativeTime(job.lastRunAt)})` }));
        }
        if (job.createdAt) {
            parts.push(this.webText('automationCreated', { time: this.timestamp(job.createdAt) }));
        }
        if (Number(job.failureCount) > 0) {
            parts.push(this.webText('automationFailures', { count: job.failureCount }));
        }
        return parts.join(' · ');
    }

    sessionText(job?: AgentWebAutomation): string {
        if (!job) {
            return '';
        }
        const title = this.sessionTitles.get(job.sessionId);
        return title ? `${title} (${job.sessionId})` : job.sessionId;
    }

    timestamp(value: number): string {
        return formatScheduledTaskTimestamp(value) || new Date(value).toLocaleString(this.webTranslator.locale);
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

const TONE_ORDER: Record<AutomationTone, number> = { failed: 0, running: 1, active: 2, paused: 3 };

/** Attention first, then the soonest next run; ties stay deterministic. */
function sortAutomations(automations: AgentWebAutomation[]): AgentWebAutomation[] {
    return [...automations].sort((left, right) => {
        const tone = TONE_ORDER[automationTone(left)] - TONE_ORDER[automationTone(right)];
        if (tone !== 0) {
            return tone;
        }
        const leftNext = Number.isFinite(Number(left.nextRunAt)) ? Number(left.nextRunAt) : Number.POSITIVE_INFINITY;
        const rightNext = Number.isFinite(Number(right.nextRunAt)) ? Number(right.nextRunAt) : Number.POSITIVE_INFINITY;
        if (leftNext !== rightNext) {
            return leftNext - rightNext;
        }
        return left.id.localeCompare(right.id);
    });
}

function automationTone(job: AgentWebAutomation): AutomationTone {
    if (job.manualRecoveryRequired || job.lastError) {
        return 'failed';
    }
    if (job.running) {
        return 'running';
    }
    return job.paused ? 'paused' : 'active';
}
