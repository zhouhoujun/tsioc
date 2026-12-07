import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { ApplicationContext, ApplicationEventMulticaster } from '@tsdi/core';
import {
    AGENT_CONSOLE_APP_RPC,
    AgentRuntime,
    AgentApprovalCompletedEvent,
    AgentApprovalFailedEvent,
    AgentApprovalRequestedEvent,
    AgentConsoleAppRpc,
    AgentErrorEvent,
    AgentToolCompletedEvent,
    AgentTurnCancelledEvent,
    AgentTurnCompletedEvent,
    AgentTurnStartedEvent
} from '@tsdi/agent';
import { ToolRegistry } from '@tsdi/agent';
import { TranslatorService } from '@tsdi/i18n';
import { AgentConsoleSessionState } from './AgentConsoleSessionState';
import type { BackgroundTaskManager } from '@tsdi/agent-tools';
import { AgentConsoleLocalEventBindings } from './AgentConsoleLocalEventBindings';
import { applyAgentConsoleTabAttention } from './AgentConsoleTabAttention';

@Injectable()
export class AgentConsoleEventBridge {
    protected eventBindings: Array<{ event: any; handler: (event: any) => void | Promise<void> }> = [];
    protected subscribed = false;
    protected stateRef: AgentConsoleSessionState;

    constructor(
        state: AgentConsoleSessionState,
        private runtime: AgentRuntime,
        @Optional() private toolRegistry?: ToolRegistry | null,
        @Optional() @Inject(AGENT_CONSOLE_APP_RPC) private appRpc?: AgentConsoleAppRpc | null,
        @Optional() @Inject(ApplicationContext) private app?: ApplicationContext | null,
        @Optional() private translator?: TranslatorService,
        @Optional() private backgroundTasks?: BackgroundTaskManager | null
    ) {
        this.stateRef = state;
    }

    get state(): AgentConsoleSessionState {
        return this.stateRef;
    }

    bindState(state: AgentConsoleSessionState): this {
        this.stateRef = state;
        return this;
    }

    subscribe(): void {
        if (this.subscribed || !this.app) {
            return;
        }
        const multicaster = this.app.eventMulticaster as ApplicationEventMulticaster;
        if (this.backgroundTasks) {
            const manager = this.backgroundTasks as BackgroundTaskManager & { listAll?: () => any[]; subscribe?: (listener: (record: any) => void) => () => void };
            const initial = typeof manager.listAll === 'function' ? manager.listAll() : manager.list(this.state.sessionId);
            this.state.setBackgroundTaskFeed(initial);
            if (typeof manager.subscribe === 'function') {
                manager.subscribe(record => this.state.upsertBackgroundTask(record));
            }
        }
        const bind = (event: any, handler: (evt: any) => void | Promise<void>) => {
            this.eventBindings.push({ event, handler });
            multicaster.addListener(event, handler as any);
        };

        new AgentConsoleLocalEventBindings({
            getState: () => this.state,
            appRpc: this.appRpc,
            translator: this.translator,
            backgroundTasks: this.backgroundTasks,
            refreshTools: () => this.refreshTools()
        }).bindAll(bind);
        const track = (id: string, type: string, approvalId?: string) => {
            if (id === this.state.sessionId || this.state.openSessionIds?.includes(id)) {
                applyAgentConsoleTabAttention(this.state, id, { type, approvalId }, id === this.state.sessionId);
            }
        };
        bind(AgentTurnStartedEvent, (event: AgentTurnStartedEvent) => track(event.sessionId, 'turn_started'));
        bind(AgentTurnCompletedEvent, (event: AgentTurnCompletedEvent) => track(event.sessionId, 'turn_completed'));
        bind(AgentTurnCancelledEvent, (event: AgentTurnCancelledEvent) => track(event.sessionId, 'turn_cancelled'));
        bind(AgentErrorEvent, (event: AgentErrorEvent) => track(event.sessionId, 'error'));
        bind(AgentApprovalRequestedEvent, (event: AgentApprovalRequestedEvent) => track(event.request.sessionId, 'approval_requested', event.request.id));
        bind(AgentApprovalCompletedEvent, (event: AgentApprovalCompletedEvent) => track(event.request.sessionId, 'approval_completed', event.request.id));
        bind(AgentApprovalFailedEvent, (event: AgentApprovalFailedEvent) => track(event.request.sessionId, 'approval_failed', event.request.id));
        bind(AgentToolCompletedEvent, (event: AgentToolCompletedEvent) => {
            const output = event.output as { kind?: string; question?: string } | undefined;
            if (event.toolName === 'ask_user' && output?.kind === 'ask_user' && typeof output.question === 'string' && output.question.trim()) {
                track(event.sessionId, 'question_requested');
            }
        });

        this.subscribed = true;
    }

    dispose(): void {
        if (!this.subscribed || !this.app) {
            return;
        }
        const multicaster = this.app.eventMulticaster as ApplicationEventMulticaster;
        this.eventBindings.forEach(binding => multicaster.removeListener(binding.event, binding.handler as any));
        this.eventBindings = [];
        this.subscribed = false;
    }

    protected async refreshTools(): Promise<void> {
        if (this.appRpc) {
            const definitions = await this.appRpc.request('tools.list', { sessionId: this.state.sessionId });
            const tools = Array.isArray(definitions)
                ? definitions.map((def: any) => this.state.toToolItem(def, def?.activation?.activated ?? true))
                : [];
            tools.sort((a, b) => a.name.localeCompare(b.name));
            this.state.setTools(tools);
            return;
        }
        if (!this.toolRegistry) {
            this.state.setTools([]);
            return;
        }
        const definitions = this.toolRegistry.getToolDefinitions(this.state.sessionId);
        const tools = await Promise.all(definitions.map(async def => {
            const active = this.toolRegistry && typeof this.toolRegistry.isToolActive === 'function'
                ? await this.toolRegistry.isToolActive(this.state.sessionId, def.name)
                : def.activation?.activated ?? true;
            return this.state.toToolItem(def, active);
        }));
        tools.sort((a, b) => a.name.localeCompare(b.name));
        this.state.setTools(tools);
    }
}
