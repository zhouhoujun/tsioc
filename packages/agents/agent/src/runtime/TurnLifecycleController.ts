import type { AgentTurnInput } from './AgentTurnInput';
import type { AgentTurnResult } from './AgentTurnResult';
import type { AgentMessage, AgentMessagePart } from './AgentMessage';
import type { StreamChunk } from '../model/StreamChunk';
import type { TurnExecutionContext } from './TurnExecutionContext';
import { EvidenceLedger } from '../harness/EvidenceLedger';
import { AgentTurnCancelledError } from './AgentTurnCancelledError';
import {
    AgentTurnStartedEvent,
    AgentTurnCompletedEvent,
    AgentTurnCancelledEvent,
    AgentErrorEvent,
    AgentStreamChunkEvent
} from './AgentEvents';

export interface TurnLifecycleHost {
    /** The runtime used as event source. */
    runtime: any;
    app: { publishEvent(event: any): Promise<any> };
    telemetry?: { startSpan(name: string, attributes?: Record<string, any>): { end(outcome: 'ok' | 'error'): void } | undefined } | null;
    warming?: { recordActivity(sessionId: string): void } | null;
    turnAbortScopes: {
        begin(sessionId: string): void;
        end(sessionId: string): void;
        isAborted(sessionId: string): boolean;
    };
    options: any;
    uuid: any;
    sessions: any;
    hooks: { run(stage: string, sessionId: string, payload: any): Promise<unknown> };
    postTurn: any;
    observability: any;
    contextManager: any;
    pendingGitStepSnapshots: Map<string, unknown>;
    reviewGates: Map<string, { active: boolean; taskId: string }>;
    acquireSessionTurnLock(sessionId: string): Promise<() => void>;
    ensureSessionWorkspace(sessionId: string): Promise<void>;
    waitForPendingArchetypeSwitch(sessionId: string): Promise<void>;
    createMessage(role: AgentMessage['role'], content: string, name?: string, toolCallId?: string, metadata?: Record<string, any>, parts?: AgentMessagePart[]): AgentMessage;
    recordSessionTurnCheckpoint(sessionId: string, prompt: string): Promise<void>;
    ensureSessionTitle(sessionId: string): Promise<string | undefined>;
    resolveSessionWorkspace(sessionId: string): Promise<string | undefined>;
    createTurnDiagnostics(): any;
    createTurnRecovery(): any;
    beginGitStepSnapshot(sessionId: string, workspace?: string): Promise<void>;
    bindGitStepSnapshot(sessionId: string, messageId: string, workspace?: string): Promise<void>;
    completeTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): Promise<AgentTurnResult>;
    completeStreamingTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): AsyncGenerator<StreamChunk, AgentTurnResult, void>;
    evaluateSessionGoal(sessionId: string, assistantText: string): Promise<void>;
    refreshSessionSummary(sessionId: string): Promise<string | undefined>;
    rollbackTurnCompensations(sessionId: string, reason: 'cancelled' | 'error'): Promise<unknown>;
    getTurnHandler(): { injector?: any; handle(input: AgentTurnInput, context: any): Promise<AgentTurnResult> } | null;
    createRunContext(injector: any): any;
    processTurn(input: AgentTurnInput): Promise<AgentTurnResult>;
}

/**
 * Owns the per-turn lifecycle shared by the non-streaming and streaming paths:
 * user message persistence, turn context creation, hooks, git-step snapshot,
 * post-turn bookkeeping and cancelled/error finalization.
 */
export class TurnLifecycleController {
    constructor(private readonly host: TurnLifecycleHost) { }

    /**
     * Public turn entry: owns the session lock/abort scope and dispatches to an
     * injected TurnHandler when the application provides one.
     */
    async runTurn(
        sessionId: string,
        input: string,
        principalId?: string,
        message?: AgentTurnInput['message'],
        profile?: string,
        agent?: AgentTurnInput['agent'],
        workspace?: string
    ): Promise<AgentTurnResult> {
        const release = await this.host.acquireSessionTurnLock(sessionId);
        this.host.warming?.recordActivity(sessionId);
        this.host.turnAbortScopes.begin(sessionId);
        const span = this.host.telemetry?.startSpan('agent.turn', { sessionId, profile });
        let outcome: 'ok' | 'error' = 'error';
        try {
            await this.host.ensureSessionWorkspace(sessionId);
            const handler = this.host.getTurnHandler();
            if (!handler) {
                const result = await this.host.processTurn({ sessionId, input, principalId, message, profile, agent, workspace });
                outcome = 'ok';
                return result;
            }
            const result = await handler.handle({ sessionId, input, principalId, message, profile, agent }, this.host.createRunContext(handler.injector));
            outcome = 'ok';
            return result;
        } finally {
            span?.end(outcome);
            this.host.turnAbortScopes.end(sessionId);
            release();
        }
    }

    /**
     * Non-streaming turn body. The caller (runTurn or TurnHandler) owns the
     * session lock and abort scope, matching the previous processTurn contract.
     */
    async run(input: AgentTurnInput): Promise<AgentTurnResult> {
        await this.host.waitForPendingArchetypeSwitch(input.sessionId);
        await this.host.ensureSessionWorkspace(input.sessionId);
        const gate = this.host.reviewGates.get(input.sessionId);
        if (gate?.active) {
            throw new Error(`Review gate active for task "${gate.taskId}". Complete or release the review before continuing.`);
        }
        const { userMessage, turnContext } = await this.prepare(input);
        try {
            const result = await this.host.completeTurn(input.sessionId, input.input, userMessage.id, turnContext);
            await this.finish(input.sessionId, input.input, userMessage, turnContext, result);
            return result;
        } catch (error) {
            throw await this.fail(input.sessionId, input.input, turnContext, error);
        }
    }

    async *stream(input: AgentTurnInput, workspace?: string): AsyncGenerator<StreamChunk, void, void> {
        const sessionId = input.sessionId;
        const release = await this.host.acquireSessionTurnLock(sessionId);
        this.host.warming?.recordActivity(sessionId);
        this.host.turnAbortScopes.begin(sessionId);
        try {
            await this.host.waitForPendingArchetypeSwitch(sessionId);
            await this.host.ensureSessionWorkspace(sessionId);
            const { userMessage, turnContext } = await this.prepare({ ...input, workspace });
            try {
                const result = yield* this.host.completeStreamingTurn(sessionId, input.input, userMessage.id, turnContext);
                await this.finish(sessionId, input.input, userMessage, turnContext, result);
                await this.host.app.publishEvent(new AgentStreamChunkEvent(this.host.runtime, sessionId, 'done'));
                yield { type: 'done' } as StreamChunk;
            } catch (error) {
                throw await this.fail(sessionId, input.input, turnContext, error);
            }
        } finally {
            this.host.turnAbortScopes.end(sessionId);
            release();
        }
    }

    private async prepare(input: AgentTurnInput): Promise<{ userMessage: AgentMessage; turnContext: TurnExecutionContext }> {
        const sessionId = input.sessionId;
        await this.host.app.publishEvent(new AgentTurnStartedEvent(this.host.runtime, sessionId, input.input));
        const userMessage = this.host.createMessage(
            'user',
            input.message?.content ?? input.input,
            undefined,
            undefined,
            input.message?.metadata,
            input.message?.parts
        );
        await this.host.recordSessionTurnCheckpoint(sessionId, input.message?.content ?? input.input);
        const appended = await this.host.sessions.append(sessionId, userMessage);
        if (appended.messages.length === 1) {
            await this.host.ensureSessionTitle(sessionId).catch(() => undefined);
        }
        const turnContext: TurnExecutionContext = {
            principalId: input.principalId,
            workspace: String(input.workspace || '').trim() || await this.host.resolveSessionWorkspace(sessionId),
            diagnostics: this.host.createTurnDiagnostics(),
            evidenceLedger: new EvidenceLedger(sessionId, this.host.uuid),
            recovery: this.host.createTurnRecovery(),
            profile: input.profile,
            agent: input.agent
        };
        await this.host.hooks.run('beforeTurn', sessionId, {
            sessionId,
            principalId: input.principalId,
            workspace: turnContext.workspace,
            input: input.input,
            stage: 'beforeTurn',
            turn: { status: 'started', message: input.input }
        });
        await this.host.beginGitStepSnapshot(sessionId, turnContext.workspace);
        return { userMessage, turnContext };
    }

    private async finish(
        sessionId: string,
        input: string,
        userMessage: AgentMessage,
        turnContext: TurnExecutionContext,
        result: AgentTurnResult
    ): Promise<void> {
        await this.host.bindGitStepSnapshot(sessionId, result.message.id, turnContext.workspace);
        await this.host.sessions.append(sessionId, result.message);
        this.host.contextManager.precomputeCompaction((await this.host.sessions.get(sessionId)).messages);
        await this.host.evaluateSessionGoal(sessionId, result.message.content);
        await this.host.postTurn.maybeSummarize(sessionId, turnContext.evidenceLedger?.entriesFrom(0));
        await this.host.refreshSessionSummary(sessionId).catch(() => undefined);
        await this.host.postTurn.maybeDistillExperience(sessionId, userMessage, result.message);
        await this.host.observability.publishTurnDiagnostics(this.host.runtime, sessionId, turnContext.diagnostics);
        await this.host.observability.recordTurnDiagnostics(sessionId, turnContext.diagnostics, turnContext.evidenceLedger, turnContext.recovery, turnContext.workspace);
        await this.host.hooks.run('afterTurn', sessionId, {
            sessionId,
            principalId: turnContext.principalId,
            workspace: turnContext.workspace,
            input,
            stage: 'afterTurn',
            turn: { status: 'completed', message: result.message.content }
        });
        await this.host.app.publishEvent(new AgentTurnCompletedEvent(this.host.runtime, sessionId, result.message));
    }

    private async fail(
        sessionId: string,
        input: string,
        turnContext: TurnExecutionContext,
        error: unknown
    ): Promise<unknown> {
        this.host.pendingGitStepSnapshots.delete(sessionId);
        if (error instanceof AgentTurnCancelledError || this.host.turnAbortScopes.isAborted(sessionId)) {
            await this.host.rollbackTurnCompensations(sessionId, 'cancelled');
            await this.host.hooks.run('afterTurn', sessionId, {
                sessionId,
                principalId: turnContext.principalId,
                workspace: turnContext.workspace,
                input,
                stage: 'afterTurn',
                turn: { status: 'cancelled' }
            });
            await this.host.app.publishEvent(new AgentTurnCancelledEvent(this.host.runtime, sessionId));
            return error instanceof AgentTurnCancelledError ? error : new AgentTurnCancelledError(sessionId);
        }
        const err = error instanceof Error ? error : new Error(String(error));
        await this.host.rollbackTurnCompensations(sessionId, 'error');
        await this.host.sessions.append(sessionId, this.host.createMessage('assistant', `Error: ${err.message}`, undefined, undefined, { error: true })).catch(() => undefined);
        await this.host.hooks.run('afterTurn', sessionId, {
            sessionId,
            principalId: turnContext.principalId,
            workspace: turnContext.workspace,
            input,
            stage: 'afterTurn',
            turn: { status: 'failed', error: err.message }
        });
        await this.host.app.publishEvent(new AgentErrorEvent(this.host.runtime, sessionId, err));
        return err;
    }
}
