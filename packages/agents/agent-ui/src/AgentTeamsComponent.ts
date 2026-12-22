import { Attribute, Component, EventEmitter, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { AGENT_TEAMS_ADAPTER, type AgentCrossSessionMessage, type AgentTeamSessionSummary, type AgentTeamsAdapter } from './AgentTeamsAdapter';

interface TeamGroup {
    sessionId: string;
    title: string;
    messages: AgentCrossSessionMessage[];
}

const TEAMS_TEXT: Record<string, string> = {
    teams: 'Teams', refresh: 'Refresh', loading: 'Loading…', teamSendTitle: 'Send to another session',
    teamSendChoose: 'Choose a session…', teamSendPlaceholder: 'Message text', teamSendWake: 'Wake the target',
    teamSendAction: 'Send', teamSending: 'Sending…', teamSearchPlaceholder: 'Search messages or sessions',
    teamNoMatches: 'No cross-session messages match this search.', noTeamMessages: 'No cross-session messages yet.',
    openSession: 'Open session', teamLoadMore: 'Load older messages ({loaded} / {total})', teamLoadingMore: 'Loading…',
    teamSendChooseHint: 'Choose a session first.', teamSendEmptyDraft: 'Type a message first.',
    teamSent: 'Sent to {title}.', teamSentWake: 'Sent to {title} and started a turn.',
    messagesScanned: '{messages} messages · {sessions} sessions scanned', teamFrom: 'from {title}',
    teamGroupCount: '{count} messages', teamGroupCountOne: '1 message', newSession: 'New session',
    lessThanMinute: '<1m', minutesAgo: '{count}m', hoursAgo: '{count}h', daysAgo: '{count}d'
};

/**
 * Shared cross-session Teams view (read-only message feed + send composer).
 *
 * Renderer-neutral: platform hosts inject an `AgentTeamsAdapter` for data and
 * navigation, plus host-localized `labels`; the component owns all view state.
 */
@Component({
    selector: 'agent-teams',
    template: `
    <div class="console-panel console-home-panel agent-web-teams">
        <div class="home-head">
            <label class="home-column-title">{{text('teams')}}</label>
            <button type="button" class="home-refresh" @click="reload">{{text('refresh')}}</button>
        </div>
        <label class="home-error" v-if="error">{{error}}</label>
        <label class="home-section" v-if="loading">{{text('loading')}}</label>
        <section class="agent-web-teams-send" v-if="!loading">
            <label class="agent-web-team-group-title">{{text('teamSendTitle')}}</label>
            <div class="agent-web-teams-send-row">
                <select class="agent-web-teams-target" [value]="targetSessionId" @change="onTarget($event)"
                    [attr.aria-label]="text('teamSendTitle')">
                    <option value="">{{text('teamSendChoose')}}</option>
                    <option v-for="session in sessions" trackBy="id" [value]="session.id"
                        [selected]="session.id === targetSessionId">{{session.title}}</option>
                </select>
                <input class="agent-web-teams-draft" type="text" autocomplete="off" spellcheck="false"
                    [value]="draft" [attr.placeholder]="text('teamSendPlaceholder')"
                    [attr.aria-label]="text('teamSendPlaceholder')"
                    @input="onDraft($event)" @keydown="onDraftKey($event)" />
                <label class="agent-web-teams-wake">
                    <input type="checkbox" [checked]="wake" @change="onWake($event)" />
                    <span>{{text('teamSendWake')}}</span>
                </label>
                <button type="button" class="agent-web-teams-send-button"
                    [disabled]="sending || !draft.trim() || !targetSessionId" @click="send">
                    {{sending ? text('teamSending') : text('teamSendAction')}}
                </button>
            </div>
            <label class="home-error" v-if="sendError">{{sendError}}</label>
            <label class="home-section" v-if="sendNotice">{{sendNotice}}</label>
        </section>
        <div class="agent-web-teams-search-row" v-if="!loading && messages.length">
            <input class="agent-web-teams-search" type="text" autocomplete="off" spellcheck="false"
                [value]="query" [attr.placeholder]="text('teamSearchPlaceholder')"
                [attr.aria-label]="text('teamSearchPlaceholder')" @input="updateQuery($event)" />
            <span class="agent-web-teams-count">{{visibleMessages.length}} / {{messages.length}}</span>
        </div>
        <label class="home-section" v-if="scanned && !loading">{{text('messagesScanned', { messages: totalMessages, sessions: scanned })}}</label>
        <label class="home-section" v-if="!loading && messages.length && !visibleMessages.length">{{text('teamNoMatches')}}</label>
        <label class="home-section" v-if="!loading && !messages.length && !error">{{text('noTeamMessages')}}</label>
        <div class="agent-web-teams-list" v-if="!loading && visibleMessages.length">
            <section class="agent-web-team-group" v-for="group in groups" [attr.data-team-session]="group.sessionId">
                <div class="agent-web-team-group-head">
                    <button type="button" class="agent-web-team-group-open" @click="openSession(group.sessionId)"
                        [attr.title]="text('openSession')">
                        <span class="agent-web-team-group-title">{{group.title}}</span>
                    </button>
                    <span class="agent-web-team-group-count">{{groupCountLabel(group.messages.length)}}</span>
                </div>
                <button type="button" class="agent-web-team-message" v-for="message in group.messages"
                    [attr.data-team-message]="message.messageId"
                    [attr.title]="message.content" @click="openSession(group.sessionId)">
                    <span class="agent-web-team-message-body">{{message.content}}</span>
                    <span class="agent-web-team-message-meta">
                        <span class="agent-web-team-from" v-if="message.fromSessionId">{{text('teamFrom', { title: sessionLabel(message.fromSessionId) })}}</span>
                        <span class="agent-web-team-age">{{age(message.createdAt)}}</span>
                    </span>
                </button>
            </section>
        </div>
        <button type="button" class="agent-web-teams-load-more" v-if="!loading && hasMoreMessages"
            [disabled]="loadingMore" @click="loadMore">
            {{loadingMore ? text('teamLoadingMore') : text('teamLoadMore', { loaded: messages.length, total: totalMessages })}}
        </button>
    </div>
    `
})
export class AgentTeamsComponent implements OnInit {
    @Attribute() labels: Record<string, string> = {};
    @Attribute() openSessionAction = new EventEmitter<{ projectId: string; sessionId: string }>();

    messages: AgentCrossSessionMessage[] = [];
    scanned = 0;
    totalMessages = 0;
    loadingMore = false;
    loading = false;
    error = '';
    query = '';
    sessions: Array<{ id: string; title: string }> = [];
    targetSessionId = '';
    draft = '';
    wake = false;
    sending = false;
    sendError = '';
    sendNotice = '';
    private sessionTitles = new Map<string, string>();
    private sessionProjects = new Map<string, string>();

    constructor(@Inject(AGENT_TEAMS_ADAPTER) private readonly adapter: AgentTeamsAdapter) { }

    text(key: string, params?: Record<string, unknown>): string {
        let value = this.labels[key] || TEAMS_TEXT[key] || key;
        for (const [name, replacement] of Object.entries(params || {})) {
            value = value.replace(new RegExp(`\\{${name}\\}`, 'g'), String(replacement));
        }
        return value;
    }

    async onInit(): Promise<void> {
        await this.reload();
    }

    async reload(): Promise<void> {
        this.loading = true;
        try {
            const [page, sessions] = await Promise.all([
                this.adapter.listMessages(100),
                this.adapter.listSessions().catch(() => [] as AgentTeamSessionSummary[])
            ]);
            this.messages = page.messages;
            this.totalMessages = Math.max(page.messages.length, Number(page.total) || 0);
            this.scanned = page.scannedSessions;
            this.sessionTitles = new Map(sessions.map(session => [session.id, String(session.title || '').trim()]));
            this.sessionProjects = new Map(sessions.map(session => [session.id, session.projectId || '']));
            this.sessions = sessions.map(session => ({
                id: session.id,
                title: String(session.title || '').trim() || this.text('newSession')
            }));
            if (this.targetSessionId && !this.sessions.some(session => session.id === this.targetSessionId)) {
                this.targetSessionId = '';
            }
            this.error = '';
        } catch (error) {
            this.messages = [];
            this.totalMessages = 0;
            this.scanned = 0;
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loading = false;
        }
    }

    get hasMoreMessages(): boolean {
        return this.messages.length < this.totalMessages;
    }

    async loadMore(): Promise<void> {
        if (this.loadingMore || !this.hasMoreMessages) {
            return;
        }
        this.loadingMore = true;
        this.error = '';
        try {
            const page = await this.adapter.listMessages(100, this.messages.length);
            const seen = new Set(this.messages.map(message => `${message.sessionId}|${message.messageId}`));
            const next = page.messages.filter(message => !seen.has(`${message.sessionId}|${message.messageId}`));
            this.messages = [...this.messages, ...next];
            this.totalMessages = Math.max(this.messages.length, Number(page.total) || 0);
            this.scanned = page.scannedSessions;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loadingMore = false;
        }
    }

    get visibleMessages(): AgentCrossSessionMessage[] {
        const needle = this.query.trim().toLowerCase();
        if (!needle) return this.messages;
        return this.messages.filter(message => [
            message.content, message.messageId, message.sessionId, message.fromSessionId || '',
            this.sessionLabel(message.sessionId),
            message.fromSessionId ? this.sessionLabel(message.fromSessionId) : ''
        ].join(' ').toLowerCase().includes(needle));
    }

    get groups(): TeamGroup[] {
        const groups = new Map<string, TeamGroup>();
        for (const message of this.visibleMessages) {
            let group = groups.get(message.sessionId);
            if (!group) {
                group = { sessionId: message.sessionId, title: this.sessionLabel(message.sessionId), messages: [] };
                groups.set(message.sessionId, group);
            }
            group.messages.push(message);
        }
        return [...groups.values()];
    }

    updateQuery(event: Event): void {
        this.query = String((event.target as HTMLInputElement | null)?.value ?? '');
    }

    onTarget(event: Event): void {
        this.targetSessionId = String((event.target as HTMLSelectElement | null)?.value ?? '');
        this.sendError = '';
        this.sendNotice = '';
    }

    onDraft(event: Event): void {
        this.draft = String((event.target as HTMLInputElement | null)?.value ?? '');
        this.sendError = '';
    }

    onWake(event: Event): void {
        this.wake = (event.target as HTMLInputElement | null)?.checked === true;
    }

    onDraftKey(event: KeyboardEvent): void {
        if (event?.key !== 'Enter' || event.shiftKey) return;
        event.preventDefault?.();
        void this.send();
    }

    async send(): Promise<void> {
        if (this.sending) return;
        const target = String(this.targetSessionId || '').trim();
        const text = String(this.draft || '').trim();
        if (!target) { this.sendError = this.text('teamSendChooseHint'); return; }
        if (!text) { this.sendError = this.text('teamSendEmptyDraft'); return; }
        this.sending = true;
        this.sendError = '';
        this.sendNotice = '';
        try {
            const result = await this.adapter.sendMessage(target, text, { wake: this.wake });
            this.sendNotice = this.text(result.woken ? 'teamSentWake' : 'teamSent', { title: this.sessionLabel(target) });
            this.draft = '';
            this.wake = false;
            await this.reload();
        } catch (error) {
            this.sendError = error instanceof Error ? error.message : String(error);
        } finally {
            this.sending = false;
        }
    }

    sessionLabel(sessionId: string): string {
        if (this.sessionTitles.has(sessionId)) {
            const title = String(this.sessionTitles.get(sessionId) || '').trim();
            return title || this.text('newSession');
        }
        return this.shortId(sessionId);
    }

    shortId(id: string): string {
        const value = String(id || '');
        return value.length > 10 ? `${value.slice(0, 8)}…` : value;
    }

    groupCountLabel(count: number): string {
        return this.text(count === 1 ? 'teamGroupCountOne' : 'teamGroupCount', { count });
    }

    age(createdAt: number): string {
        const minutes = Math.floor(Math.max(0, Date.now() - Number(createdAt || 0)) / 60000);
        if (minutes < 1) return this.text('lessThanMinute');
        if (minutes < 60) return this.text('minutesAgo', { count: minutes });
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return this.text('hoursAgo', { count: hours });
        return this.text('daysAgo', { count: Math.floor(hours / 24) });
    }

    openSession(sessionId: string): void {
        if (!sessionId) return;
        const projectId = this.sessionProjects.get(sessionId) || 'workspace';
        this.openSessionAction.emit({ projectId, sessionId });
        this.adapter.openSession(projectId, sessionId);
    }
}
