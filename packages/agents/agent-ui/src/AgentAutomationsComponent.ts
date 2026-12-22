import { Attribute, Component, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { ButtonModule } from '@tsdi/components/ui/button';
import type { AgentUiTranslator } from './agent-ui.i18n';
import { AGENT_AUTOMATIONS_ADAPTER, type AgentAutomationTask, type AgentAutomationsAdapter } from './AgentAutomationsAdapter';
import {
    agentAutomationDraftFromTask,
    automationDisplayTitle,
    emptyAgentAutomationDraft,
    readAgentAutomationFieldValue,
    resolveAgentAutomationDraft,
    type AgentAutomationDraft,
    type AgentAutomationDraftField
} from './AgentAutomationsDraft';
import {
    describeScheduledTaskSchedule,
    formatScheduledTaskDuration,
    formatScheduledTaskTimestamp
} from './AgentConsoleScheduledTaskFormat';

type AutomationTone = 'active' | 'running' | 'paused' | 'failed';

const AUTOMATIONS_TEXT: Record<string, string> = {
    automations: 'Automations', automationNew: 'New automation', refresh: 'Refresh', loading: 'Loading…',
    automationEditTitle: 'Edit automation', cancel: 'Cancel', automationSession: 'Session', teamSendChoose: 'Choose a session…',
    automationName: 'Name', automationNamePlaceholder: 'Optional name shown in the list', automationPrompt: 'Prompt',
    automationCreatePromptPlaceholder: 'Prompt to run in the selected session', automationSchedule: 'Schedule',
    automationKindOnce: 'Once', automationKindInterval: 'Repeating interval', automationKindCron: 'Cron schedule',
    automationCreateDelay: 'Minutes from now', automationCreateInterval: 'Every N minutes', automationCreateCron: 'Cron expression',
    automationCreateCronPlaceholder: '0 9 * * *', automationSaveAction: 'Save changes', automationCreateAction: 'Create automation',
    automationSaving: 'Saving…', automationCreating: 'Creating…', automationSearchPlaceholder: 'Search automations',
    automationNoMatches: 'No automations match this search.', noAutomations: 'No automations yet',
    automationsHint: 'Create one with New automation or ask the agent to schedule a prompt; scheduled jobs run in the gateway.',
    automationTiming: 'Timing', automationFailure: 'Last error', resume: 'Resume', pause: 'Pause', runNow: 'Run now',
    recover: 'Recover', automationEdit: 'Edit', confirmCancel: 'Confirm cancel', openSession: 'Open session',
    newSession: 'New session', automationFailed: 'Needs attention', running: 'running', paused: 'paused',
    automationActive: 'Active', automationRawCron: 'cron {expr}', automationRawInterval: 'interval {value}',
    automationRawOnce: 'once at {time}', inSession: 'in {title}', runs: '{count} runs', nextRun: 'next {time}',
    lastRun: 'last {time}', automationCreated: 'created {time}', automationFailures: '{count} failures',
    automationCreateNoSession: 'Choose a session for this automation.', automationCreatePromptRequired: 'Enter a prompt to run on schedule.',
    automationCreateCronRequired: 'Enter a cron expression.', automationCreateMinutesInvalid: 'Enter a positive number of minutes.',
    lessThanMinute: '<1m', minutesAgo: '{count}m', hoursAgo: '{count}h', daysAgo: '{count}d'
};

/** Shared Automations view: gateway scheduled jobs list, inspector and create/edit form. */
@Component({
    selector: 'agent-automations',
    imports: [ButtonModule],
    template: `
        <div class="console-panel console-home-panel agent-web-automations">
            <div class="home-head">
                <label class="home-column-title">{{text('automations')}}</label>
                <div class="agent-web-automations-head-actions">
                    <ui-button className="home-refresh agent-web-automation-new" size="sm" variant="outline" :label="text('automationNew')" @action="openCreate"></ui-button>
                    <ui-button className="home-refresh" size="sm" variant="outline" :label="text('refresh')" @action="reload"></ui-button>
                </div>
            </div>
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="loading">{{text('loading')}}</label>
            <div class="agent-web-automation-create" v-if="creating">
                <div class="agent-web-automation-create-head">
                    <span class="agent-web-automation-detail-title">{{editingId ? text('automationEditTitle') : text('automationNew')}}</span>
                    <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="text('cancel')" [disabled]="createBusy" @action="closeCreate"></ui-button>
                </div>
                <label class="agent-web-automation-field">
                    <span class="agent-web-automation-field-label">{{text('automationSession')}}</span>
                    <select class="agent-web-automation-input" [value]="draft.sessionId" [disabled]="!!editingId" @change="onDraftField('sessionId', $event)" [attr.aria-label]="text('automationSession')">
                        <option value="">{{text('teamSendChoose')}}</option>
                        <option v-for="session in sessions" trackBy="id" [value]="session.id" [selected]="session.id === draft.sessionId">{{session.title}}</option>
                    </select>
                </label>
                <label class="agent-web-automation-field"><span class="agent-web-automation-field-label">{{text('automationName')}}</span>
                    <input class="agent-web-automation-input agent-web-automation-name-input" type="text" autocomplete="off" spellcheck="false" [value]="draft.name" [attr.placeholder]="text('automationNamePlaceholder')" [attr.aria-label]="text('automationName')" @input="onDraftField('name', $event)" />
                </label>
                <label class="agent-web-automation-field">
                    <span class="agent-web-automation-field-label">{{text('automationPrompt')}}</span>
                    <textarea class="agent-web-automation-input agent-web-automation-prompt-input" [value]="draft.prompt" [attr.placeholder]="text('automationCreatePromptPlaceholder')" [attr.aria-label]="text('automationPrompt')" @input="onDraftField('prompt', $event)" @keydown="onCreatePromptKey($event)"></textarea>
                </label>
                <div class="agent-web-automation-field-row">
                    <label class="agent-web-automation-field">
                        <span class="agent-web-automation-field-label">{{text('automationSchedule')}}</span>
                        <select class="agent-web-automation-input" [value]="draft.kind" @change="onCreateKind($event)" [attr.aria-label]="text('automationSchedule')">
                            <option value="once">{{text('automationKindOnce')}}</option>
                            <option value="interval">{{text('automationKindInterval')}}</option>
                            <option value="cron">{{text('automationKindCron')}}</option>
                        </select>
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'once'">
                        <span class="agent-web-automation-field-label">{{text('automationCreateDelay')}}</span>
                        <input class="agent-web-automation-input" type="number" min="1" step="1" [value]="draft.delayMinutes" [attr.aria-label]="text('automationCreateDelay')" @input="onDraftField('delayMinutes', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'interval'">
                        <span class="agent-web-automation-field-label">{{text('automationCreateInterval')}}</span>
                        <input class="agent-web-automation-input" type="number" min="1" step="1" [value]="draft.intervalMinutes" [attr.aria-label]="text('automationCreateInterval')" @input="onDraftField('intervalMinutes', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                    <label class="agent-web-automation-field" v-if="draft.kind === 'cron'">
                        <span class="agent-web-automation-field-label">{{text('automationCreateCron')}}</span>
                        <input class="agent-web-automation-input" type="text" autocomplete="off" spellcheck="false" [value]="draft.cronExpr" [attr.placeholder]="text('automationCreateCronPlaceholder')" [attr.aria-label]="text('automationCreateCron')" @input="onDraftField('cronExpr', $event)" @keydown="onCreateValueKey($event)" />
                    </label>
                </div>
                <label class="home-error" v-if="createError">{{createError}}</label>
                <div class="agent-web-automation-actions">
                    <ui-button className="agent-web-automation-action is-primary" size="sm" variant="outline" tone="accent" :label="editingId ? text('automationSaveAction') : text('automationCreateAction')" :loadingLabel="editingId ? text('automationSaving') : text('automationCreating')" [disabled]="createBusy" :loading="createBusy" @action="create"></ui-button>
                </div>
            </div>
            <div class="agent-web-automations-search-row" v-if="!loading && automations.length">
                <input class="agent-web-automations-search" type="text" autocomplete="off" spellcheck="false"
                    [value]="query" [attr.placeholder]="text('automationSearchPlaceholder')"
                    [attr.aria-label]="text('automationSearchPlaceholder')" @input="updateQuery($event)" />
                <span class="agent-web-automations-count">{{visibleAutomations.length}} / {{automations.length}}</span>
            </div>
            <label class="home-section" v-if="!loading && automations.length && !visibleAutomations.length">{{text('automationNoMatches')}}</label>
            <label class="home-section" v-if="!loading && !automations.length && !error">{{text('noAutomations')}}</label>
            <label class="home-section agent-web-automations-hint" v-if="!automations.length">{{text('automationsHint')}}</label>

            <div class="agent-web-automations-layout" v-if="!loading && automations.length">
                <div class="agent-web-automations-list" role="listbox" [attr.aria-label]="text('automations')">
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
                        <span class="agent-web-automation-section-title">{{text('automationPrompt')}}</span>
                        <p class="agent-web-automation-body">{{selected?.prompt}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{text('automationSchedule')}}</span>
                        <p class="agent-web-automation-body">{{scheduleText(selected)}}</p>
                        <p class="agent-web-automation-raw" v-if="scheduleRaw(selected)">{{scheduleRaw(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{text('automationTiming')}}</span>
                        <p class="agent-web-automation-body">{{timingText(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section">
                        <span class="agent-web-automation-section-title">{{text('automationSession')}}</span>
                        <p class="agent-web-automation-body">{{sessionText(selected)}}</p>
                    </div>
                    <div class="agent-web-automation-section is-error" v-if="selected?.lastError">
                        <span class="agent-web-automation-section-title">{{text('automationFailure')}}</span>
                        <p class="agent-web-automation-body">{{selected?.lastError}}</p>
                    </div>
                    <div class="agent-web-automation-actions">
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="selected?.paused ? text('resume') : text('pause')" [disabled]="busyId === selected?.id" @action="toggleSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="text('runNow')" [disabled]="selected?.paused || selected?.running || busyId === selected?.id" @action="runNowSelected"></ui-button>
                        <ui-button v-if="selected?.manualRecoveryRequired" className="agent-web-automation-action" size="sm" variant="outline" :label="text('recover')" [disabled]="busyId === selected?.id" @action="recoverSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="text('automationEdit')" [disabled]="busyId === selected?.id" @action="editSelected"></ui-button>
                        <ui-button :className="confirmingCancelId === selected?.id ? 'agent-web-automation-action is-danger is-confirming' : 'agent-web-automation-action is-danger'" size="sm" variant="outline" tone="danger" :label="confirmingCancelId === selected?.id ? text('confirmCancel') : text('cancel')" [disabled]="busyId === selected?.id" @action="cancelSelected"></ui-button>
                        <ui-button className="agent-web-automation-action" size="sm" variant="outline" :label="text('openSession')" @action="openSelected"></ui-button>
                    </div>
                </div>
            </div>
        </div>
    `
})
export class AgentAutomationsComponent implements OnInit {
    automations: AgentAutomationTask[] = [];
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
    draft: AgentAutomationDraft = emptyAgentAutomationDraft();
    private sessionProjects = new Map<string, string>();
    private sessionTitles = new Map<string, string>();

    @Attribute() labels: Record<string, string> = {};
    @Attribute() locale = 'en';
    @Attribute() panelTranslator?: AgentUiTranslator;

    constructor(@Inject(AGENT_AUTOMATIONS_ADAPTER) private readonly adapter: AgentAutomationsAdapter) { }

    text(key: string, params?: Record<string, unknown>): string {
        let value = this.labels[key] || AUTOMATIONS_TEXT[key] || key;
        for (const [name, replacement] of Object.entries(params || {})) {
            value = value.replace(new RegExp(`\{${name}\}`, 'g'), String(replacement));
        }
        return value;
    }

    async onInit(): Promise<void> {
        await this.reload();
    }

    async reload(): Promise<void> {
        this.loading = true;
        try {
            const [automations, sessions] = await Promise.all([
                this.adapter.list(),
                // Archived sessions still own jobs; map them so the row shows
                // its title and Open session lands in the right project.
                this.adapter.listSessions().catch(() => [])
            ]);
            this.automations = sortAutomations(automations);
            this.sessionProjects = new Map(sessions.map(session => [session.id, session.projectId || '']));
            this.sessionTitles = new Map(sessions.map(session => [session.id, session.title || '']));
            this.sessions = sessions.map(session => ({
                id: session.id,
                title: String(session.title || '').trim() || this.text('newSession')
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
    get visibleAutomations(): AgentAutomationTask[] {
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
    get selected(): AgentAutomationTask | undefined {
        const visible = this.visibleAutomations;
        return visible.find(job => job.id === this.selectedId) ?? visible[0];
    }

    isSelected(job: AgentAutomationTask): boolean { return this.selected?.id === job.id; }

    select(job: AgentAutomationTask): void {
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
    openEdit(job: AgentAutomationTask): void {
        this.editingId = job.id;
        this.creating = true;
        this.createError = '';
        this.draft = agentAutomationDraftFromTask(job);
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

    onDraftField(field: AgentAutomationDraftField, event: Event): void {
        this.draft[field] = readAgentAutomationFieldValue(event);
        this.createError = '';
    }

    onCreatePromptKey(event: KeyboardEvent): void {
        if (event?.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault?.();
            void this.create();
        }
    }

    onCreateKind(event: Event): void {
        const kind = readAgentAutomationFieldValue(event);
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
        const resolved = resolveAgentAutomationDraft(this.draft);
        if (!resolved.ok) {
            this.createError = this.text(resolved.errorKey);
            return;
        }
        this.createBusy = true;
        this.createError = '';
        const editingId = this.editingId;
        try {
            const saved = editingId
                ? await this.adapter.update(editingId, resolved.input)
                : await this.adapter.create(resolved.input);
            this.closeForm();
            this.draft = { ...emptyAgentAutomationDraft(), sessionId: this.draft.sessionId };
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
    jobTitle(job?: AgentAutomationTask): string { return automationDisplayTitle(job); }

    tone(job?: AgentAutomationTask): AutomationTone {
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

    statusLabel(job?: AgentAutomationTask): string {
        switch (this.tone(job)) {
            case 'failed': return this.text('automationFailed');
            case 'running': return this.text('running');
            case 'paused': return this.text('paused');
            default: return this.text('automationActive');
        }
    }

    /** Readable schedule from the shared `/jobs` formatter (same wording as the TUI). */
    scheduleText(job?: AgentAutomationTask): string {
        if (!job) {
            return '';
        }
        return describeScheduledTaskSchedule(job as any, this.panelTranslator);
    }

    /** The literal trigger behind the readable sentence (cron expression, interval, time). */
    scheduleRaw(job?: AgentAutomationTask): string {
        if (!job) {
            return '';
        }
        if (job.cronExpr) {
            return this.text('automationRawCron', { expr: job.cronExpr });
        }
        if (Number.isFinite(Number(job.intervalMs))) {
            return this.text('automationRawInterval', { value: formatScheduledTaskDuration(job.intervalMs) });
        }
        if (Number.isFinite(Number(job.runAt))) {
            return this.text('automationRawOnce', { time: this.timestamp(Number(job.runAt)) });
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
    metaText(job?: AgentAutomationTask): string {
        const parts: string[] = [];
        if (!job) {
            return '';
        }
        const sessionTitle = this.sessionTitles.get(job.sessionId);
        if (sessionTitle) {
            parts.push(this.text('inSession', { title: sessionTitle }));
        }
        if (Number.isFinite(Number(job.runCount))) {
            parts.push(this.text('runs', { count: job.runCount }));
        }
        return parts.join(' · ');
    }

    /** Next/last/created stamps with the shared local formatting. */
    timingText(job?: AgentAutomationTask): string {
        const parts: string[] = [];
        if (!job) {
            return '';
        }
        if (job.nextRunAt && !job.paused) {
            parts.push(this.text('nextRun', { time: this.timestamp(job.nextRunAt) }));
        }
        if (job.lastRunAt) {
            parts.push(this.text('lastRun', { time: `${this.timestamp(job.lastRunAt)} (${this.relativeTime(job.lastRunAt)})` }));
        }
        if (job.createdAt) {
            parts.push(this.text('automationCreated', { time: this.timestamp(job.createdAt) }));
        }
        if (Number(job.failureCount) > 0) {
            parts.push(this.text('automationFailures', { count: job.failureCount }));
        }
        return parts.join(' · ');
    }

    sessionText(job?: AgentAutomationTask): string {
        if (!job) {
            return '';
        }
        const title = this.sessionTitles.get(job.sessionId);
        return title ? `${title} (${job.sessionId})` : job.sessionId;
    }

    timestamp(value: number): string {
        return formatScheduledTaskTimestamp(value) || new Date(value).toLocaleString(this.locale || 'en');
    }

    async toggle(job: AgentAutomationTask): Promise<void> {
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            if (job.paused) {
                await this.adapter.resume(job.id);
            } else {
                await this.adapter.pause(job.id);
            }
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    async runNow(job: AgentAutomationTask): Promise<void> {
        if (job.paused || job.running || !this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.adapter.runNow(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    async recover(job: AgentAutomationTask): Promise<void> {
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.adapter.recover(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    /** Two-step cancel: the first click asks, the second applies. */
    async cancel(job: AgentAutomationTask): Promise<void> {
        if (this.confirmingCancelId !== job.id) {
            this.confirmingCancelId = job.id;
            return;
        }
        if (!this.beginAction(job)) {
            return;
        }
        this.confirmingCancelId = '';
        try {
            await this.adapter.cancel(job.id);
            await this.reload();
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.endAction();
        }
    }

    /** Ignore a second click while an action for this page is still in flight. */
    private beginAction(job: AgentAutomationTask): boolean {
        if (this.busyId) {
            return false;
        }
        this.busyId = job.id;
        return true;
    }

    private endAction(): void {
        this.busyId = '';
    }

    open(job: AgentAutomationTask): void {
        if (!job.sessionId) {
            return;
        }
        const projectId = this.sessionProjects.get(job.sessionId) || 'workspace';
        this.adapter.openSession(projectId, job.sessionId);
    }

    relativeTime(timestamp: number): string {
        const minutes = Math.floor(Math.max(0, Date.now() - Number(timestamp || 0)) / 60000);
        if (minutes < 1) return this.text('lessThanMinute');
        if (minutes < 60) return this.text('minutesAgo', { count: minutes });
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return this.text('hoursAgo', { count: hours });
        return this.text('daysAgo', { count: Math.floor(hours / 24) });
    }
}

const TONE_ORDER: Record<AutomationTone, number> = { failed: 0, running: 1, active: 2, paused: 3 };

/** Attention first, then the soonest next run; ties stay deterministic. */
function sortAutomations(automations: AgentAutomationTask[]): AgentAutomationTask[] {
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

function automationTone(job: AgentAutomationTask): AutomationTone {
    if (job.manualRecoveryRequired || job.lastError) {
        return 'failed';
    }
    if (job.running) {
        return 'running';
    }
    return job.paused ? 'paused' : 'active';
}
