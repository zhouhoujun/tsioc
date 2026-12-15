import { Component, OnDestroy, OnInit } from '@tsdi/components';
import { Inject } from '@tsdi/ioc';
import { Router } from '@tsdi/components/router';
import { AgentWebSessionCatalogService } from '../../web-console/session-catalog';
import { createAgentWebTranslator, setAgentWebDocumentTitle, type AgentWebTranslator } from '../web-i18n';
import { AgentWebTeamsService, AgentWebCrossSessionMessage } from '../../web-console/teams-data';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../../web-console/web-config';

interface TeamGroup {
    sessionId: string;
    title: string;
    messages: AgentWebCrossSessionMessage[];
}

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
            <label class="home-error" v-if="error">{{error}}</label>
            <label class="home-section" v-if="loading">{{webText('loading')}}</label>
            <section class="agent-web-teams-send" v-if="!loading">
                <label class="agent-web-team-group-title">{{webText('teamSendTitle')}}</label>
                <div class="agent-web-teams-send-row">
                    <select class="agent-web-teams-target" [value]="targetSessionId" @change="onTarget($event)"
                        [attr.aria-label]="webText('teamSendTitle')">
                        <option value="">{{webText('teamSendChoose')}}</option>
                        <option v-for="session in sessions" trackBy="id" [value]="session.id"
                            [selected]="session.id === targetSessionId">{{session.title}}</option>
                    </select>
                    <input class="agent-web-teams-draft" type="text" autocomplete="off" spellcheck="false"
                        [value]="draft" [attr.placeholder]="webText('teamSendPlaceholder')"
                        [attr.aria-label]="webText('teamSendPlaceholder')"
                        @input="onDraft($event)" @keydown="onDraftKey($event)" />
                    <label class="agent-web-teams-wake">
                        <input type="checkbox" [checked]="wake" @change="onWake($event)" />
                        <span>{{webText('teamSendWake')}}</span>
                    </label>
                    <button type="button" class="agent-web-teams-send-button"
                        [disabled]="sending || !draft.trim() || !targetSessionId" @click="send">
                        {{sending ? webText('teamSending') : webText('teamSendAction')}}
                    </button>
                </div>
                <label class="home-error" v-if="sendError">{{sendError}}</label>
                <label class="home-section" v-if="sendNotice">{{sendNotice}}</label>
            </section>
            <div class="agent-web-teams-search-row" v-if="!loading && messages.length">
                <input class="agent-web-teams-search" type="text" autocomplete="off" spellcheck="false"
                    [value]="query" [attr.placeholder]="webText('teamSearchPlaceholder')"
                    [attr.aria-label]="webText('teamSearchPlaceholder')" @input="updateQuery($event)" />
                <span class="agent-web-teams-count">{{visibleMessages.length}} / {{messages.length}}</span>
            </div>
            <label class="home-section" v-if="scanned && !loading">{{webText('messagesScanned', { messages: totalMessages, sessions: scanned })}}</label>
            <label class="home-section" v-if="!loading && messages.length && !visibleMessages.length">{{webText('teamNoMatches')}}</label>
            <label class="home-section" v-if="!loading && !messages.length && !error">{{webText('noTeamMessages')}}</label>

            <div class="agent-web-teams-list" v-if="!loading && visibleMessages.length">
                <section class="agent-web-team-group" v-for="group in groups" [attr.data-team-session]="group.sessionId">
                    <div class="agent-web-team-group-head">
                        <button type="button" class="agent-web-team-group-open" @click="openSession(group.sessionId)"
                            [attr.title]="webText('openSession')">
                            <span class="agent-web-team-group-title">{{group.title}}</span>
                        </button>
                        <span class="agent-web-team-group-count">{{groupCountLabel(group.messages.length)}}</span>
                    </div>
                    <button type="button" class="agent-web-team-message" v-for="message in group.messages"
                        [attr.data-team-message]="message.messageId"
                        [attr.title]="message.content" @click="openSession(group.sessionId)">
                        <span class="agent-web-team-message-body">{{message.content}}</span>
                        <span class="agent-web-team-message-meta">
                            <span class="agent-web-team-from" v-if="message.fromSessionId">{{webText('teamFrom', { title: sessionLabel(message.fromSessionId) })}}</span>
                            <span class="agent-web-team-age">{{age(message.createdAt)}}</span>
                        </span>
                    </button>
                </section>
            </div>
            <button type="button" class="agent-web-teams-load-more" v-if="!loading && hasMoreMessages"
                [disabled]="loadingMore" @click="loadMore">
                {{loadingMore ? webText('teamLoadingMore') : webText('teamLoadMore', { loaded: messages.length, total: totalMessages })}}
            </button>
        </div>
    </div>
    `
})
export class AgentWebTeamsPageComponent implements OnInit, OnDestroy {
    messages: AgentWebCrossSessionMessage[] = [];
    /** Sessions the gateway scanned for cross-session messages (`session.message.list`). */
    scanned = 0;
    /** Total cross-session messages reported by the gateway (for paging). */
    totalMessages = 0;
    loadingMore = false;
    loading = false;
    error = '';
    query = '';
    /** Composer state: cross-session message to another session. */
    sessions: Array<{ id: string; title: string }> = [];
    targetSessionId = '';
    draft = '';
    wake = false;
    sending = false;
    sendError = '';
    sendNotice = '';
    private sessionTitles = new Map<string, string>();
    private sessionProjects = new Map<string, string>();
    private disposeFocusRefresh?: () => void;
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
        await this.reload();
    }

    onDestroy(): void {
        this.disposeFocusRefresh?.();
        this.disposeFocusRefresh = undefined;
    }

    async reload(): Promise<void> {
        this.loading = true;
        try {
            const [page, sessions] = await Promise.all([
                this.teams.listWithStats(100),
                // Archived sessions still send/receive messages; their titles
                // and projects keep the rows human-readable and routable.
                this.catalog.list({ includeArchived: true }).catch(() => [])
            ]);
            this.messages = page.messages;
            this.totalMessages = Math.max(page.messages.length, Number((page as any).total) || 0);
            this.scanned = page.scannedSessions;
            this.sessionTitles = new Map(sessions.map(session => [session.id, String(session.title || '').trim()]));
            this.sessionProjects = new Map(sessions.map(session => [session.id, session.projectId]));
            this.sessions = sessions.map(session => ({
                id: session.id,
                title: String(session.title || '').trim() || this.webText('newSession')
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

    /** Fetch the next page of older cross-session messages and append it. */
    async loadMore(): Promise<void> {
        if (this.loadingMore || !this.hasMoreMessages) {
            return;
        }
        this.loadingMore = true;
        this.error = '';
        try {
            const page = await this.teams.listWithStats(100, this.messages.length);
            const seen = new Set(this.messages.map(message => `${message.sessionId}|${message.messageId}`));
            const next = page.messages.filter(message => !seen.has(`${message.sessionId}|${message.messageId}`));
            this.messages = [...this.messages, ...next];
            this.totalMessages = Math.max(this.messages.length, Number((page as any).total) || 0);
            this.scanned = page.scannedSessions;
        } catch (error) {
            this.error = error instanceof Error ? error.message : String(error);
        } finally {
            this.loadingMore = false;
        }
    }

    /** Messages matching the search box (content, sender, target, ids). */
    get visibleMessages(): AgentWebCrossSessionMessage[] {
        const needle = this.query.trim().toLowerCase();
        if (!needle) {
            return this.messages;
        }
        return this.messages.filter(message => [
            message.content,
            message.messageId,
            message.sessionId,
            message.fromSessionId || '',
            this.sessionLabel(message.sessionId),
            message.fromSessionId ? this.sessionLabel(message.fromSessionId) : ''
        ].join(' ').toLowerCase().includes(needle));
    }

    /** Newest target session first; messages keep their newest-first order. */
    get groups(): TeamGroup[] {
        const groups = new Map<string, TeamGroup>();
        for (const message of this.visibleMessages) {
            let group = groups.get(message.sessionId);
            if (!group) {
                group = {
                    sessionId: message.sessionId,
                    title: this.sessionLabel(message.sessionId),
                    messages: []
                };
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
        if (event?.key !== 'Enter' || event.shiftKey) {
            return;
        }
        event.preventDefault?.();
        void this.send();
    }

    /** Send the draft to the selected session, then refresh the message list. */
    async send(): Promise<void> {
        if (this.sending) {
            return;
        }
        const target = String(this.targetSessionId || '').trim();
        const text = String(this.draft || '').trim();
        if (!target) {
            this.sendError = this.webText('teamSendChooseHint');
            return;
        }
        if (!text) {
            this.sendError = this.webText('teamSendEmptyDraft');
            return;
        }
        this.sending = true;
        this.sendError = '';
        this.sendNotice = '';
        try {
            const result = await this.teams.send(target, text, { wake: this.wake });
            this.sendNotice = this.webText(result.woken ? 'teamSentWake' : 'teamSent', { title: this.sessionLabel(target) });
            this.draft = '';
            this.wake = false;
            await this.reload();
        } catch (error) {
            this.sendError = error instanceof Error ? error.message : String(error);
        } finally {
            this.sending = false;
        }
    }

    /**
     * Session title from the catalog. Untitled catalog sessions use the same
     * human fallback as Home/palette; ids that are missing from the catalog
     * (orphaned messages) keep a shortened id so they stay diagnosable.
     */
    sessionLabel(sessionId: string): string {
        if (this.sessionTitles.has(sessionId)) {
            const title = String(this.sessionTitles.get(sessionId) || '').trim();
            return title || this.webText('newSession');
        }
        return this.shortId(sessionId);
    }

    shortId(id: string): string {
        const value = String(id || '');
        return value.length > 10 ? `${value.slice(0, 8)}…` : value;
    }

    groupCountLabel(count: number): string {
        return this.webText(count === 1 ? 'teamGroupCountOne' : 'teamGroupCount', { count });
    }

    age(createdAt: number): string {
        return this.webTranslator.relativeTime(createdAt);
    }

    openSession(sessionId: string): void {
        if (!sessionId) {
            return;
        }
        const projectId = this.sessionProjects.get(sessionId) || 'workspace';
        void this.router.navigateByUrl(this.catalog.route(projectId, sessionId));
    }
}
