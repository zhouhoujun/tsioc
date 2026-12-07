import { Attribute, Component } from '@tsdi/components';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { agentUiEnglish, formatAgentUiLabel } from './agent-ui.i18n';
import { summarizeMcpTools } from './AgentConsoleHealthView';

export const SIDEBAR_COLUMNS = 42;

export function terminalSidebarVisible(state: Pick<AgentConsoleSessionState, 'webHost' | 'messageLayout' | 'sidebarHidden' | 'tabStripColumns'>): boolean {
    return !state.webHost && state.messageLayout === 'viewport' && !state.sidebarHidden && state.tabStripColumns >= 110;
}

/** A bounded session projection shared by the browser drawer and terminal dock. */
@Component({
    selector: 'agent-console-sidebar',
    template: `
    <aside class="agent-session-sidebar" blockGap="none" aria-label="{{label('sessionInfo')}}">
        <div class="agent-session-sidebar-header"><span style="font-weight:bold">{{label('sessionInfo')}}</span><button v-if="state?.webHost" type="button" @click="close" aria-label="{{label('sidebarClose')}}">✕</button></div>
        <section v-for="section in sections" trackBy="id">
            <span style="font-weight:bold">{{section.title}}</span>
            <p v-for="row in section.rows" trackBy="id">{{row.text}}</p>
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
        const section = (id: string, title: string, rows: Array<{ id: string; text: string }>, empty: string) => ({
            id, title: this.label(title), rows: rows.length ? rows : [{ id: 'empty', text: this.label(empty) }]
        });
        return [
            section('todos', 'sidebarTodos', todos, 'sidebarNoTodos'),
            section('files', 'sidebarFiles', [...files].slice(0, 5).map(path => ({ id: path, text: path })), 'sidebarNoFiles'),
            section('mcp', 'sidebarMcp', mcp, 'sidebarNoMcp'),
            section('limits', 'sidebarLimits', limit > 0 ? [{ id: 'tokens', text: this.label('sidebarTokens', { used, limit }) }] : [], 'sidebarNoLimit')
        ];
    }
}
