import type { AgentMessage } from './AgentMessage';
import type { AgentTurnResult } from './AgentTurnResult';
import type { StreamChunk } from '../model/StreamChunk';
import type { ModelRequest } from '../model/ModelRequest';
import type { ModelResponse } from '../model/ModelResponse';
import type { TurnExecutionContext } from './TurnExecutionContext';
import type { ContextPreparationReport } from '../context/AgentContextManager';
import { AgentContextPreparedEvent } from './AgentEvents';

export interface TurnModelHost {
    source: any;
    app: { publishEvent(event: any): Promise<any> };
    sessions: any;
    turnLoop: any;
    turnRequest: any;
    turnTermination: any;
    assistant: any;
    hooks: { runModel(stage: string, sessionId: string, payload: any): Promise<unknown>; runProvider?(sessionId: string, payload: any): Promise<unknown> };
    provider?(): string | undefined;
    tokenUsageController: any;
    observability: any;
    completeModelRequest(request: ModelRequest): Promise<ModelResponse>;
    collectStreamingResponse(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void>;
    capturePromptCacheDiagnostics(turnContext: TurnExecutionContext, response: ModelResponse): void;
    captureAssistantDiagnostics(sessionId: string, currentUserMessageId: string, message: AgentMessage, turnContext: TurnExecutionContext): Promise<void>;
}

/**
 * Model-facing turn orchestration: turn loop adapters, model request hooks,
 * usage accounting, response finalization and context/termination events.
 */
export class TurnModelController {
    constructor(private readonly host: TurnModelHost) { }

    async completeTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): Promise<AgentTurnResult> {
        const run = this.host.turnLoop.run(sessionId, query, currentUserMessageId, turnContext, false);
        let step = await run.next();
        while (!step.done) step = await run.next();
        return step.value;
    }

    async *respondNonStreaming(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void> {
        await this.host.hooks.runProvider?.(sessionId, { provider: this.host.provider?.(), model: request.model, profile: request.profile, tools: request.tools?.length ?? 0 });
        await this.host.hooks.runModel('model.request', sessionId, { model: request.model, tools: request.tools?.length ?? 0 });
        const response = await this.host.completeModelRequest(request);
        await this.host.hooks.runModel('model.response', sessionId, { model: response.metadata?.model ?? request.model, usage: response.metadata?.usage });
        await this.host.tokenUsageController.recordUsage(sessionId, response);
        await this.host.app.publishEvent(this.host.tokenUsageController.buildCompletedEvent(sessionId, response));
        return response;
    }

    async *respondStreaming(sessionId: string, request: ModelRequest): AsyncGenerator<StreamChunk, ModelResponse, void> {
        await this.host.hooks.runProvider?.(sessionId, { provider: this.host.provider?.(), model: request.model, profile: request.profile, tools: request.tools?.length ?? 0 });
        await this.host.hooks.runModel('model.request', sessionId, { model: request.model, tools: request.tools?.length ?? 0 });
        const response = yield* this.host.collectStreamingResponse(sessionId, request);
        await this.host.hooks.runModel('model.response', sessionId, { model: response.metadata?.model ?? request.model, usage: response.metadata?.usage });
        await this.host.tokenUsageController.recordUsage(sessionId, response);
        return response;
    }

    async finalizeTurnResponse(sessionId: string, currentUserMessageId: string, response: ModelResponse, turnContext: TurnExecutionContext): Promise<AgentMessage> {
        const message = await this.host.assistant.createMessageFromResponse(sessionId, response);
        this.host.capturePromptCacheDiagnostics(turnContext, response);
        await this.host.captureAssistantDiagnostics(sessionId, currentUserMessageId, message, turnContext);
        return message;
    }

    async *completeStreamingTurn(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext): AsyncGenerator<StreamChunk, AgentTurnResult, void> {
        return yield* this.host.turnLoop.run(sessionId, query, currentUserMessageId, turnContext, true);
    }

    async buildModelRequest(sessionId: string, query: string, currentUserMessageId: string, turnContext?: TurnExecutionContext): Promise<ModelRequest> {
        return this.host.turnRequest.build(sessionId, query, currentUserMessageId, turnContext);
    }

    async publishContextPreparedEvent(sessionId: string, report: ContextPreparationReport): Promise<void> {
        try {
            await this.host.app.publishEvent(new AgentContextPreparedEvent(this.host.source, sessionId, report));
        } catch {
            // context observability must not break turn execution
        }
        await this.host.observability.recordCompactionHistory(sessionId, report);
    }

    async recordCompactionHistory(sessionId: string, report: ContextPreparationReport): Promise<void> {
        return this.host.observability.recordCompactionHistory(sessionId, report);
    }

    async completeTerminationMessage(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext, termination: string): Promise<AgentMessage> {
        return this.host.turnTermination.complete(sessionId, query, currentUserMessageId, turnContext, termination);
    }

    async *completeStreamingTerminationMessage(sessionId: string, query: string, currentUserMessageId: string, turnContext: TurnExecutionContext, termination: string): AsyncGenerator<StreamChunk, AgentMessage, void> {
        return yield* this.host.turnTermination.completeStreaming(sessionId, query, currentUserMessageId, turnContext, termination);
    }
}
