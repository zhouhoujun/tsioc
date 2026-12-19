import { Attribute, Component } from '@tsdi/components';
import { IconDirective } from '@tsdi/components/ui/icon';
import { Optional } from '@tsdi/ioc';
import { TranslatorService } from '@tsdi/i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import { agentUiEnglish, formatAgentUiLabel } from './agent-ui.i18n';
import { summarizeMcpTools } from './AgentConsoleHealthView';

/**
 * Bounded session projection for the browser session-information drawer.
 *
 * The terminal console deliberately has no right-hand sidebar: at terminal
 * widths it competed with the transcript for columns, so session facts live in
 * the transcript and `/status` instead.
 */
@Component({
    selector: 'agent-console-sidebar',
    imports: [IconDirective],
    template: `
    <aside class="agent-session-sidebar" blockGap="none" aria-label="{{label('sessionInfo')}}">
        <div class="agent-session-sidebar-header">
            <span class="agent-session-sidebar-title">{{label('sessionInfo')}}</span>
            <button type="button" @click="close" aria-label="{{label('sidebarClose')}}"><icon name="close" size="sm" aria-hidden="true"></icon></button>
        </div>
        <section v-for="section in sections" trackBy="id" class="agent-session-sidebar-section" blockGap="none">
            <span class="agent-session-sidebar-section-title">{{section.title}}</span>
            <p v-for="row in section.rows" trackBy="id" class="agent-session-sidebar-row">{{row.text}}</p>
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
        type Row = { id: string; text: string };
        const section = (id: string, title: string, rows: Row[], empty: string) => ({
            id,
            title: this.label(title),
            rows: rows.length ? rows : [{ id: `empty-${id}`, text: this.label(empty) }]
        });
        const rows = (list: Array<{ id: string; text: string }>): Row[] => list.map(row => ({ ...row }));
        return [
            section('todos', 'sidebarTodos', rows(todos), 'sidebarNoTodos'),
            section('files', 'sidebarFiles', rows([...files].slice(0, 5).map(path => ({ id: path, text: path }))), 'sidebarNoFiles'),
            section('mcp', 'sidebarMcp', rows(mcp), 'sidebarNoMcp'),
            section('limits', 'sidebarLimits', rows(limit > 0 ? [{ id: 'tokens', text: this.label('sidebarTokens', { used, limit }) }] : []), 'sidebarNoLimit')
        ];
    }
}
