import { Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { ButtonModule } from '@tsdi/components/ui/button';
import { createAgentWebTranslator, createAgentWebPanelTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebAutomationsService, type AgentWebAutomation } from '../../web-console/automations-data';
import {
    agentWebAutomationDraftFromTask,
    automationDisplayTitle,
    emptyAgentWebAutomationDraft,
    readAgentWebFieldValue,
    resolveAgentWebAutomationDraft,
    type AgentWebAutomationDraft,
    type AgentWebAutomationDraftField
} from '../../web-console/automations-create';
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
    imports: [ButtonModule],
    template: `
    <div class="agent-web-home agent-web-route-page">
        <div class="console-panel console-home-panel agent-web-automations">
            <div class="home-head">
                <label class="home-column-title">{{webText('automations')}}</label>
                <div class="agent-web-automations-head-actions">
                    <ui-button className="home-refresh agent-web-automation-new" size="sm" variant="outline" :label="webText('automationNew')" @action="openCreate"></ui-button>
                    <ui-button className="home-refresh" size="sm" variant="outline" :label="webText('refresh')" @action="reload"></ui-button>
                </div>
            </div>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="loading">{{webText('loading')}}</label>
            <div class="agent-web-automation-create" v-if="creating">
                <div class="agent-web-automation-create-head">
                    <span class="agent-web-automation-detail-title">{{editingId ? webText('automationEditTitle') : webText('automationNew')}}</span>
                    <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="webText('cancel')" [disabled]="createBusy" @action="closeCreate"></ui-button>
                </div>
                <label class="agent-web-automation-field">
                    <span class="agent-web-automation-field-label">{{webText('automationSession')}}</span>
                    <select class="agent-web-automation-input" [value]="draft.sessionId" [disabled]="!!editingId" @change="onDraftField('sessionId', $event)" [attr.aria-label]="webText('automationSession')">
                        <option value="">{{webText('teamSendChoose')}}</option>
                        <option v-for="session in sessions" trackBy="id" [value]="session.id" [selected]="session.id === draft.sessionId">{{session.title}}</option>
                    </select>
                </label>
                <label class="agent-web-automation-field"><span class="agent-web-automation-field-label">{{webText('automationName')}}</span>
                    <input class="agent-web-automation-input agent-web-automation-name-input" type="text" autocomplete="off" spellcheck="false" [value]="draft.name" [attr.placeholder]="webText('automationNamePlaceholder')" [attr.aria-label]="webText('automationName')" @input="onDraftField('name', $event)" />
                </label>
                <label class="agent-web-automation-field">
                    <span class="agent-web-automation-field-label">{{webText('automationPrompt')}}</span>
                    <textarea class="agent-web-automation-input agent-web-automation-prompt-input" [value]="draft.prompt" [attr.placeholder]="webText('automationCreatePromptPlaceholder')" [attr.aria-label]="webText('automationPrompt')" @input="onDraftField('prompt', $event)" @keydown="onCreatePromptKey($event)"></textarea>
                </label>
                <div class="agent-web-automation-field-row">
                    <label class="agent-web-automation-field">
                        <span class="agent-web-automation-field-label">{{webText('automationSchedule')}}</span>
                        <select class="agent-web-automation-input" [value]="draft.kind" @change="onCreateKind($event)" [attr.aria-label]="webText('automationSchedule')">
                            <option value="once">{{webText('automationKindOnce')}}</option>
                            <option value="interval">{{webText('automationKindInterval')}}</option>
                            <option value="cron">{{webText('automationKindCron')}}</option>
                        </select>
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'once'">
                        <span class="agent-web-automation-field-label">{{webText('automationCreateDelay')}}</span>
                        <input class="agent-web-automation-input" type="number" min="1" step="1" [value]="draft.delayMinutes" [attr.aria-label]="webText('automationCreateDelay')" @input="onDraftField('delayMinutes', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'interval'">
                        <span class="agent-web-automation-field-label">{{webText('automationCreateInterval')}}</span>
                        <input class="agent-web-automation-input" type="number" min="1" step="1" [value]="draft.intervalMinutes" [attr.aria-label]="webText('automationCreateInterval')" @input="onDraftField('intervalMinutes', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'cron'">
                        <span class="agent-web-automation-field-label">{{webText('automationCreateCron')}}</span>
                        <input class="agent-web-automation-input" type="text" autocomplete="off" spellcheck="false" [value]="draft.cronExpr" [attr.placeholder]="webText('automationCreateCronPlaceholder')" [attr.aria-label]="webText('automationCreateCron')" @input="onDraftField('cronExpr', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                </div>
                <label class="home-error" v-if="createError">{{createError}}</label>
                <div class="agent-web-automation-actions">
                    <ui-button className="agent-web-automation-action is-primary" size="sm" variant="outline" tone="accent" :label="editingId ? webText('automationSaveAction') : webText('automationCreateAction')" :loadingLabel="editingId ? webText('automationSaving') : webText('automationCreating')" [disabled]="createBusy" :loading="createBusy" @action="create"></ui-button>
                </div>
            </div>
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
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="selected?.paused ? webText('resume') : webText('pause')" [disabled]="busyId === selected?.id" @action="toggleSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="webText('runNow')" [disabled]="selected?.paused || selected?.running || busyId === selected?.id" @action="runNowSelected"></ui-button>
                        <ui-button v-if="selected?.manualRecoveryRequired" className="agent-web-automation-action" size="sm" variant="outline" :label="webText('recover')" [disabled]="busyId === selected?.id" @action="recoverSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="webText('automationEdit')" [disabled]="busyId === selected?.id" @action="editSelected"></ui-button>
                        <ui-button :className="confirmingCancelId === selected?.id ? 'agent-web-automation-action is-danger is-confirming' : 'agent-web-automation-action is-danger'" size="sm" variant="outline" tone="danger" :label="confirmingCancelId === selected?.id ? webText('confirmCancel') : webText('cancel')" [disabled]="busyId === selected?.id" @action="cancelSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="webText('openSession')" @action="openSelected"></ui-button>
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
    /** Session picker options for the create form (titles, never raw ids). */
    sessions: Array<{ id: string; title: string }> = [];
    creating = false;
    createBusy = false;
    createError = '';
    /** Id of the job being edited; empty while creating a new one. */
    editingId = '';
    draft: AgentWebAutomationDraft = emptyAgentWebAutomationDraft();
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
            this.sessions = sessions.map(session => ({
                id: session.id,
                title: String(session.title || '').trim() || this.webText('newSession')
            }));
            if (this.draft.sessionId && !this.sessions.some(session => session.id === this.draft.sessionId)) {
                this.draft.sessionId = '';
            }
            if (this.selectedId && !this.automations.some(job => job.id === this.selectedId)) { this.selectedId = ''; }
            if (this.editingId && !this.automations.some(job => job.id === this.editingId)) {
                this.creating = false;
                this.editingId = '';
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
            job.name || '',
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

    isSelected(job: AgentWebAutomation): boolean { return this.selected?.id === job.id; }

    select(job: AgentWebAutomation): void {
        this.selectedId = job.id;
        this.confirmingCancelId = '';
        if (this.editingId && this.editingId !== job.id) {
            this.closeForm();
        }
    }

    updateQuery(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.confirmingCancelId = '';
    }

    /** Show the create form, defaulting to the most recent session. */
    openCreate(): void {
        this.editingId = '';
        this.creating = true;
        this.createError = '';
        if (!this.draft.sessionId || !this.sessions.some(session => session.id === this.draft.sessionId)) {
            this.draft.sessionId = this.sessions[0]?.id || '';
        }
    }

    /** Open the same form pre-filled from the selected job; its session is fixed. */
    openEdit(job: AgentWebAutomation): void {
        this.editingId = job.id;
        this.creating = true;
        this.createError = '';
        this.draft = agentWebAutomationDraftFromTask(job);
    }

    closeCreate(): void {
        if (!this.createBusy) {
            this.closeForm();
        }
    }

    private closeForm(): void {
        this.creating = false;
        this.editingId = '';
        this.createError = '';
    }

    onDraftField(field: AgentWebAutomationDraftField, event: Event): void {
        this.draft[field] = readAgentWebFieldValue(event);
        this.createError = '';
    }

    onCreatePromptKey(event: KeyboardEvent): void {
        if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault?.();
            void this.create();
        }
    }

    onCreateKind(event: Event): void {
        const kind = readAgentWebFieldValue(event);
        if (kind === 'once' || kind === 'interval' || kind === 'cron') {
            this.draft.kind = kind;
        }
        this.createError = '';
    }

    onCreateValueKey(event: KeyboardEvent): void {
        if (event?.key !== 'Enter') {
            return;
        }
        event.preventDefault?.();
        void this.create();
    }

    /** Validate the draft, create/update through the `schedule` tool, then reload. */
    async create(): Promise<void> {
        if (this.createBusy) {
            return;
        }
        const resolved = resolveAgentWebAutomationDraft(this.draft);
        if (!resolved.ok) {
            this.createError = this.webText(resolved.errorKey);
            return;
        }
        this.createBusy = true;
        this.createError = '';
        const editingId = this.editingId;
        try {
            const saved = editingId
                ? await this.automationsService.update(editingId, resolved.input)
                : await this.automationsService.create(resolved.input);
            this.closeForm();
            this.draft = { ...emptyAgentWebAutomationDraft(), sessionId: this.draft.sessionId };
            if (saved?.id) {
                this.selectedId = saved.id;
            }
            await this.reload();
        } catch (error) {
            this.createError = error instanceof Error ? error.message : String(error);
        } finally {
            this.createBusy = false;
        }
    }

    /** Row title: the explicit name, else the first prompt line (never an id). */
    jobTitle(job?: AgentWebAutomation): string { return automationDisplayTitle(job); }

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

    /** Inspector actions target the current selection (component outputs take references). */
    toggleSelected(): Promise<void> { const job = this.selected; return job ? this.toggle(job) : Promise.resolve(); }
    runNowSelected(): Promise<void> { const job = this.selected; return job ? this.runNow(job) : Promise.resolve(); }
    recoverSelected(): Promise<void> { const job = this.selected; return job ? this.recover(job) : Promise.resolve(); }
    cancelSelected(): Promise<void> { const job = this.selected; return job ? this.cancel(job) : Promise.resolve(); }
    editSelected(): void { const job = this.selected; if (job) { this.openEdit(job); } }
    openSelected(): void { const job = this.selected; if (job) { this.open(job); } }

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
