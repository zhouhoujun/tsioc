import type { AgentMessage } from './AgentMessage';
import type { AgentToolDefinition } from '../tools/AgentTool';
import type { AgentToolCall } from '../model/ModelResponse';
import type { ToolLoopDetector } from '../tools/ToolLoopDetector';
import type { ModelResponse } from '../model/ModelResponse';
import type { TurnExecutionContext } from './TurnExecutionContext';

export interface TurnResponseHost {
    sessions: { append(sessionId: string, message: AgentMessage): Promise<unknown> };
    createMessage(role: AgentMessage['role'], content: string, name?: string, toolCallId?: string, metadata?: Record<string, any>): AgentMessage;
    assistant: { createMessageFromResponse(sessionId: string, response: ModelResponse): Promise<AgentMessage> };
    executeTools(sessionId: string, toolCalls: AgentToolCall[], loopDetector: ToolLoopDetector, callableTools: AgentToolDefinition[], turnContext: TurnExecutionContext): Promise<void>;
    capturePromptCacheDiagnostics(turnContext: TurnExecutionContext, response: ModelResponse): void;
    captureAssistantDiagnostics(sessionId: string, currentUserMessageId: string, message: AgentMessage, turnContext: TurnExecutionContext): Promise<void>;
    buildPlanContinuation(sessionId: string, turnContext: TurnExecutionContext): string | undefined;
}

/**
 * Decide what a non-final model response means: tool calls, a plan
 * continuation, or the final assistant message for the turn.
 */
export class TurnResponseController {
    constructor(private readonly host: TurnResponseHost) { }

    async handleModelResponse(
        sessionId: string,
        response: ModelResponse,
        currentUserMessageId: string,
        loopDetector: ToolLoopDetector,
        callableTools: AgentToolDefinition[],
        turnContext: TurnExecutionContext
    ): Promise<{ message?: AgentMessage }> {
        if (response.toolCalls?.length) {
            const assistantToolCallMessage = this.host.createMessage('assistant', response.message ?? '', undefined, undefined, {
                toolCalls: response.toolCalls.map(toolCall => ({ id: toolCall.id, name: toolCall.name, input: toolCall.input })),
                model: response.metadata?.model,
                provider: response.metadata?.provider,
                finishReason: response.metadata?.finishReason,
                usage: response.metadata?.usage,
                reasoningContent: response.metadata?.reasoningContent
            });
            await this.host.sessions.append(sessionId, assistantToolCallMessage);

            await this.host.executeTools(sessionId, response.toolCalls, loopDetector, callableTools, turnContext);
            return {};
        }

        const message = await this.host.assistant.createMessageFromResponse(sessionId, response);
        this.host.capturePromptCacheDiagnostics(turnContext, response);

        const planContinuation = this.host.buildPlanContinuation(sessionId, turnContext);
        if (planContinuation) {
            await this.host.sessions.append(sessionId, message);
            await this.host.sessions.append(sessionId, this.host.createMessage('user', planContinuation));
            return {};
        }

        await this.host.captureAssistantDiagnostics(sessionId, currentUserMessageId, message, turnContext);
        return { message };
    }
}
