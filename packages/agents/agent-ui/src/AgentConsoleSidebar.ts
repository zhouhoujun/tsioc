import { Attribute, Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { agentUiEnglish, formatAgentUiLabel } from './agent-ui.i18n';
import { summarizeMcpTools } from './AgentConsoleHealthView';
import { truncateByDisplayWidth } from './AgentConsoleText';

/** Terminal dock width, including the gutter and divider drawn by the surface. */
export const SIDEBAR_COLUMNS = 40;
/** Usable row width inside the dock: gutter + divider + separator + 1ch padding on both sides. */
export const SIDEBAR_TEXT_COLUMNS = SIDEBAR_COLUMNS - 5;

export type TerminalSidebarState = Pick<AgentConsoleSessionState,
    'webHost' | 'messageLayout' | 'sidebarHidden' | 'tabStripColumns' |
    'messages' | 'planTodos' | 'referenceItems' | 'tools' | 'modelContextWindow' |
    'tokenUsage' | 'turnTokenUsage'>;

function hasRecentMentionFiles(messages: TerminalSidebarState['messages']): boolean {
    const list = messages || [];
    for (let index = list.length - 1; index >= Math.max(0, list.length - 100); index--) {
        const message = list[index];
        if (message.role !== 'user' || !Array.isArray(message.metadata?.mentionFiles)) continue;
        if (message.metadata.mentionFiles.some(path => typeof path === 'string' && path)) {
            return true;
        }
    }
    return false;
}

/**
 * Whether the dock has anything to say. Only substantive sections count: a
 * session with messages but no plan, files or MCP servers stays uncluttered
 * instead of showing an empty column for one context-limit row.
 */
export function terminalSidebarHasContent(state: TerminalSidebarState): boolean {
    return Boolean(
        state.planTodos?.length
        || state.referenceItems?.some(reference => !reference.error && reference.path)
        || hasRecentMentionFiles(state.messages)
        || summarizeMcpTools(state.tools || []).size
    );
}

export function terminalSidebarVisible(state: TerminalSidebarState): boolean {
    return !state.webHost
        && state.messageLayout === 'viewport'
        && !state.sidebarHidden
        && state.tabStripColumns >= 110
        && terminalSidebarHasContent(state);
}

/** A bounded session projection shared by the browser drawer and terminal dock. */
@Component({
    selector: 'agent-console-sidebar',
    template: `
    <aside class="agent-session-sidebar" blockGap="none" aria-label="{{label('sessionInfo')}}">
        <div class="agent-session-sidebar-header">
            <span class="agent-session-sidebar-title">{{label('sessionInfo')}}</span>
            <button v-if="state?.webHost" type="button" @click="close" aria-label="{{label('sidebarClose')}}">✕</button>
        </div>
        <section v-for="section in sections" trackBy="id" class="agent-session-sidebar-section" blockGap="none">
            <span class="agent-session-sidebar-section-title">{{fit(section.title)}}</span>
            <p v-for="row in section.rows" trackBy="id" class="agent-session-sidebar-row">{{fit(row.text)}}</p>
        </section>
    </aside>`
})
export class AgentConsoleSidebarComponent {
    @Attribute() state?: AgentConsoleSessionState;

    constructor(@Optional() private translator?: TranslatorService) {}

    label(key: string, params?: Record<string, unknown>): string {
        const agent = agentUiEnglish.messages.agent;
        const web = typeof agent === 'object' ? agent.web : undefined;
        const fallback = typeof web === 'object' ? web[key] : undefined;
        return formatAgentUiLabel(this.state?.translator || this.translator, `agent.web.${key}`, typeof fallback === 'string' ? fallback : key, params);
    }

    close(): void { if (this.state) this.state.sidebarOpen = false; }

    /**
     * The terminal dock has fixed columns, so long paths are clipped with an
     * ellipsis instead of wrapping mid-word across rows. The browser drawer is
     * flexible and keeps wrapping.
     */
    fit(text: string): string {
        return this.state?.webHost ? text : truncateByDisplayWidth(text, SIDEBAR_TEXT_COLUMNS);
    }

    get sections() {
        const state = this.state;
        const todos = (state?.planTodos || []).slice(0, 5).map(todo => ({
            id: todo.id, text: `${this.label(`sidebarTodo_${todo.status}`)} · ${todo.content}`
        }));
        const files = new Set<string>();
        for (const reference of state?.referenceItems || []) if (!reference.error && reference.path) files.add(reference.path);
        const messages = state?.messages || [];
        for (let index = messages.length - 1; index >= Math.max(0, messages.length - 100) && files.size < 5; index--) {
            const message = messages[index];
            if (message.role !== 'user' || !Array.isArray(message.metadata?.mentionFiles)) continue;
            for (const path of message.metadata.mentionFiles) if (typeof path === 'string' && path) files.add(path);
            if (files.size >= 5) break;
        }
        const mcp = Array.from(summarizeMcpTools(state?.tools || []), ([id, { active, total }]) => ({
            id, text: `${id} · ${this.label('sidebarToolsActive', { active, total })}`
        })).slice(0, 5);
        const used = state?.turnTokenUsage?.promptTokens || state?.tokenUsage?.promptTokens || 0;
        const limit = state?.modelContextWindow || 0;
        type Row = { id: string; text: string };
        const section = (id: string, title: string, rows: Row[], empty: string) => ({
            id,
            title: this.label(title),
            // The browser drawer has room for "nothing yet" hints; the narrow
            // terminal dock omits empty sections entirely.
            rows: rows.length || !state?.webHost ? rows : [{ id: `empty-${id}`, text: this.label(empty) }]
        });
        const rows = (list: Array<{ id: string; text: string }>): Row[] => list.map(row => ({ ...row }));
        const sections = [
            section('todos', 'sidebarTodos', rows(todos), 'sidebarNoTodos'),
            section('files', 'sidebarFiles', rows([...files].slice(0, 5).map(path => ({ id: path, text: path }))), 'sidebarNoFiles'),
            section('mcp', 'sidebarMcp', rows(mcp), 'sidebarNoMcp'),
            section('limits', 'sidebarLimits', rows(limit > 0 ? [{ id: 'tokens', text: this.label('sidebarTokens', { used, limit }) }] : []), 'sidebarNoLimit')
        ];
        // Empty sections are noise in a narrow dock; the browser drawer keeps
        // them (with "nothing yet" hints) because it has the room and the same
        // bounded projection should read the same on both platforms.
        return state?.webHost ? sections : sections.filter(section => section.rows.length > 0);
    }
}
