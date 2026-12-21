import type { AgentTurnMessageInput } from '@tsdi/agent';
import type { AgentConsolePlanTodoItem } from './AgentConsoleSessionState';
import { AgentConsoleKeyInputHost } from './AgentConsoleKeyInputHost';
import {
    refreshCompactionDigest,
    refreshSummaryQualityDigest,
    refreshTurnDiagnosticsDigest,
    refreshUsageDigest
} from './AgentConsoleDiagnosticsView';
import { mergeTodoPlanForSessionsView } from './AgentConsoleTodoPlanCommands';
import { loadLocalTodoPlan } from './AgentConsoleTodoView';
import { normalizeTodoStatus } from './AgentConsolePlanState';
import { todoPlanCommandHost } from './AgentConsoleHostFactories';
import { loadCodingTasks as loadCodingTasksFn } from './AgentConsoleCodingTaskHandlers';

/** Turn artifacts, digest refreshes and session todo-plan projections. */
export abstract class AgentConsoleSessionArtifactsHost extends AgentConsoleKeyInputHost {
    protected abstract loadCodingTasks(sessionId?: string, sessionIds?: string[]): Promise<any[]>;
    protected abstract refreshScheduledTasks(): Promise<void>;

    /**
     * Floating "back to latest" affordance in the TUI viewport. The surface
     * owns the scroll position; this only supplies the localized label/count.
     */
    resolveViewportNotice(): string {
        const count = Math.max(0, Math.floor(Number(this.state.messagesNewCount) || 0));
        const jump = this.translator?.translate('agent.message.jumpToBottom') || 'Jump to bottom';
        if (count <= 0) {
            return `↓ ${jump}`;
        }
        const newBelow = this.translator?.translate('agent.message.newBelow', { count }) || `↓ ${count} new`;
        return `${newBelow} · ${jump}`;
    }
    onTerminalViewportResume(): void {
        this.state.syncTranscriptFollowing();
        if (this.state.transcriptFollowing) {
            this.state.messagesNewCount = 0;
        }
    }

    /** A primary click outside the popup dismisses transient menu chrome. */
    onTerminalBackgroundClick(): void {
        if (this.state.selectMenu) {
            void this.state.cancelSelectMenu();
            return;
        }
        if (this.state.textOverlay) {
            this.state.closeTextOverlay();
        }
    }

    protected async refreshTurnArtifacts(): Promise<void> {
        await Promise.allSettled([
            this.refreshTools(),
            this.refreshScheduledTasks(),
            this.refreshTodoPlan(),
            this.loadCodingTasks(),
            this.refreshGoal(),
            this.refreshUsageDigest(),
            this.refreshSummaryQualityDigest(),
            this.refreshCompactionDigest(),
            this.refreshTurnDiagnosticsDigest()
        ]);
    }

    protected async refreshGoal(): Promise<void> {
        const sessionId = this.state.sessionId;
        if (!sessionId) {
            return;
        }
        try {
            const goal = this.appRpc
                ? await this.appRpc.request('goal.get', { sessionId }, this.rpcRequestContext())
                : await (this.runtime as any)?.getSessionGoal?.(sessionId);
            if (this.state.sessionId === sessionId) {
                this.state.setGoalSummary(goal || null);
            }
        } catch {
            // Keep the last known goal when the lookup is unavailable.
        }
    }

    protected async refreshUsageDigest(): Promise<void> {
        return refreshUsageDigest(this.sessionService, this.state, this.translator);
    }

    protected async refreshTurnDiagnosticsDigest(): Promise<void> {
        return refreshTurnDiagnosticsDigest(this.sessionService, this.state, this.translator);
    }

    protected async refreshCompactionDigest(): Promise<void> {
        return refreshCompactionDigest(this.sessionService, this.state, this.translator);
    }

    protected async refreshSummaryQualityDigest(): Promise<void> {
        return refreshSummaryQualityDigest(this.sessionService, this.state, this.translator);
    }

    protected async mergeTodoPlanForSessions(
        sessionId: string,
        sessions: Array<{ id: string; updatedAt?: number }>
    ): Promise<{ todos: AgentConsolePlanTodoItem[]; sourceSessionId?: string } | null> {
        return mergeTodoPlanForSessionsView(todoPlanCommandHost(this), sessionId, sessions);
    }

    protected async loadLocalTodoPlan(sessionId: string): Promise<AgentConsolePlanTodoItem[]> {
        return loadLocalTodoPlan(sessionId, this.toolRegistry, this.state, (status: unknown) => normalizeTodoStatus(status)) as any;
    }

    /**
     * Todos belong to one session (one tab): never merge sibling sessions'
     * plans, or every tab in the same workspace shows the same Todos block.
     * Project-level views (`/threadplan`) opt into aggregation explicitly.
     */
    protected async refreshTodoPlan(sessionId = this.state.sessionId): Promise<void> {
        const merged = await this.mergeTodoPlanForSessions(sessionId, [{ id: sessionId }]);
        if (!merged) {
            return;
        }
        this.state.setPlanTodos(merged.todos, merged.sourceSessionId);
    }

    protected async refreshThreadTodoPlan(
        sessionId = this.state.sessionId,
        sessions = this.resolveThreadSessionsFor(sessionId)
    ): Promise<void> {
        const merged = await this.mergeTodoPlanForSessions(sessionId, sessions);
        if (!merged) {
            return;
        }
        this.state.setPlanTodos(merged.todos, merged.sourceSessionId, 'thread');
    }

    protected async loadThreadCodingTasks(
        sessionId = this.state.sessionId,
        sessionIds = this.resolveThreadSessionIdsFor(sessionId)
    ): Promise<any[]> {
        return loadCodingTasksFn(this.codingTaskCtx(), sessionId, sessionIds);
    }

    protected normalizeTodoStatus(status: unknown): 'pending' | 'in_progress' | 'completed' | 'cancelled' {
        return normalizeTodoStatus(status);
    }
    protected async executeTurn(
        input: string,
        message?: AgentTurnMessageInput,
        profile?: string
    ): Promise<import('@tsdi/agent').AgentTurnResult | void> {
        if (this.appRpc) {
            await this.appRpc.request('run.turn', {
                sessionId: this.state.sessionId, input, workspace: this.workspace,
                ...(profile ? { profile } : {}),
                ...(message ? { message } : {})
            }, this.rpcRequestContext());
            return;
        }
        return this.runtime.runTurn(this.state.sessionId, input, undefined, message, profile, undefined, this.workspace);
    }

    protected async loadTools(sessionId = this.state.sessionId): Promise<any[]> {
        if (this.appRpc) {
            const tools = await this.appRpc.request('tools.list', { sessionId }, this.rpcRequestContext());
            return Array.isArray(tools) ? tools : [];
        }
        if (!this.toolRegistry) {
            return [];
        }
        return this.toolRegistry.getToolDefinitions(sessionId);
    }

    protected async loadToolBudget(sessionId = this.state.sessionId): Promise<any> {
        if (this.appRpc) {
            const budget = await this.appRpc.request('tools.budget', { sessionId }, this.rpcRequestContext());
            return budget && typeof budget === 'object' ? budget : undefined;
        }
        if (!this.toolRegistry || typeof this.toolRegistry.getCallableToolSchemaBudget !== 'function') {
            return undefined;
        }
        return this.toolRegistry.getCallableToolSchemaBudget(sessionId);
    }
}
