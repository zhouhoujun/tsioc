import { Attribute, Component, ElementRef, ViewChild } from '@tsdi/components';
import { Inject, Optional } from '@tsdi/ioc';
import { AGENT_WEB_CONFIG, AgentWebConfig } from '../web-console/web-config';
import { AgentWebWorkspaceService } from '../web-console/workspace-service';
import { createAgentWebTranslator, type AgentWebTranslator } from './web-i18n';

interface AgentWebTerminalEntry {
    id: string;
    command: string;
    stdout: string;
    stderr: string;
    exitCode: number;
    timedOut: boolean;
    running: boolean;
}

/**
 * Integrated workbench terminal. Commands go through the same gateway
 * `terminal` tool as the composer `!cmd` path, so approval, sandbox and
 * workspace policy stay on one server-side path.
 */
@Component({
    selector: 'agent-web-terminal',
    template: `
    <section class="agent-web-terminal" [attr.aria-label]="webText('terminal')">
        <div class="agent-web-terminal-output" role="log" aria-live="polite" #terminalBody>
            <div class="agent-web-terminal-entry" v-for="entry in entries" trackBy="id">
                <div class="agent-web-terminal-command"><span class="agent-web-terminal-prompt" aria-hidden="true">$</span><span>{{entry.command}}</span></div>
                <pre class="agent-web-terminal-stdout" v-if="entry.stdout">{{entry.stdout}}</pre>
                <pre class="agent-web-terminal-stderr" v-if="entry.stderr">{{entry.stderr}}</pre>
                <div class="agent-web-terminal-status" v-if="entry.running">{{webText('terminalRunning')}}</div>
                <div class="agent-web-terminal-status is-error" v-else-if="entry.exitCode || entry.timedOut">{{entry.timedOut ? webText('terminalTimedOut') : webText('terminalExit', { code: entry.exitCode })}}</div>
            </div>
            <label class="agent-web-terminal-empty" v-if="!entries.length">{{webText('terminalEmpty')}}</label>
        </div>
        <div class="agent-web-terminal-toolbar">
            <span class="agent-web-terminal-cwd">{{workspacePath}}</span>
            <button type="button" @click="clear">{{webText('terminalClear')}}</button>
        </div>
        <div class="agent-web-terminal-input-row">
            <span class="agent-web-terminal-prompt" aria-hidden="true">$</span>
            <input type="text" autocomplete="off" spellcheck="false" [value]="command"
                [attr.aria-label]="webText('terminalPlaceholder')" placeholder="{{webText('terminalPlaceholder')}}"
                @input="updateCommand($event)" @keydown="onKeydown($event)" />
            <button type="button" [disabled]="running || !command.trim()" @click="run">{{running ? webText('terminalRunning') : webText('terminalRun')}}</button>
        </div>
    </section>
    `
})
export class AgentWebTerminalComponent {
    @Attribute() sessionId = '';
    @Attribute() workspacePath = '';
    @ViewChild('terminalBody', ElementRef) private terminalBody?: ElementRef;

    entries: AgentWebTerminalEntry[] = [];
    command = '';
    running = false;
    private entrySeq = 0;
    private history: string[] = [];
    private historyIndex = -1;
    private draft = '';
    private readonly translator: AgentWebTranslator;

    constructor(
        @Inject(AGENT_WEB_CONFIG) config: AgentWebConfig,
        private readonly workspaceService: AgentWebWorkspaceService,
        @Optional() private readonly elementRef?: ElementRef
    ) {
        this.translator = createAgentWebTranslator(config.localeState || config.locale);
    }

    webText(key: string, params?: Record<string, unknown>): string {
        return this.translator.text(key, params);
    }

    updateCommand(event: Event): void {
        this.command = String((event?.target as HTMLInputElement | null)?.value ?? '');
        this.historyIndex = -1;
        this.draft = this.command;
    }

    clear(): void {
        this.entries = [];
    }

    onKeydown(event: any): void {
        if (!event) return;
        const key = String(event.key || '');
        if (key === 'Enter' && !event.shiftKey && !event.isComposing) {
            event.preventDefault?.();
            void this.run();
            return;
        }
        if (key !== 'ArrowUp' && key !== 'ArrowDown') return;
        if (!this.history.length || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault?.();
        if (key === 'ArrowUp') {
            this.historyIndex = this.historyIndex < 0
                ? this.history.length - 1
                : Math.max(0, this.historyIndex - 1);
        } else {
            if (this.historyIndex < 0) return;
            this.historyIndex = this.historyIndex >= this.history.length - 1 ? -1 : this.historyIndex + 1;
        }
        this.command = this.historyIndex < 0 ? this.draft : this.history[this.historyIndex];
    }

    async run(): Promise<void> {
        const command = this.command.trim();
        if (!command || this.running) return;
        if (this.history[this.history.length - 1] !== command) {
            this.history = [...this.history, command].slice(-100);
        }
        this.historyIndex = -1;
        this.draft = '';
        this.command = '';
        const id = `terminal-${++this.entrySeq}`;
        this.running = true;
        this.entries = [...this.entries, {
            id, command, stdout: '', stderr: '', exitCode: 0, timedOut: false, running: true
        }];
        this.scrollToBottom();
        try {
            const result = await this.workspaceService.runTerminal(command, this.sessionId, this.workspacePath);
            this.entries = this.entries.map(entry => entry.id === id
                ? { ...entry, ...result, running: false }
                : entry);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            this.entries = this.entries.map(entry => entry.id === id
                ? { ...entry, stderr: message, exitCode: 1, running: false }
                : entry);
        } finally {
            this.running = false;
            this.scrollToBottom();
        }
    }

    private scrollToBottom(attempt = 0): void {
        void Promise.resolve().then(() => {
            const body = this.terminalBody?.nativeElement as HTMLElement | undefined;
            if (!body) {
                if (attempt < 4) this.scrollToBottom(attempt + 1);
                return;
            }
            body.scrollTop = body.scrollHeight;
        });
    }
}
