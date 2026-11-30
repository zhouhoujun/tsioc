import type { AgentMessage } from './AgentMessage';

/**
 * Window the prior-turn prefix while always keeping the whole in-flight turn.
 * Dropping the active turn's tool history makes the model forget its own actions.
 */
export function getRecentMessages(
    messages: AgentMessage[],
    currentUserMessageId: string,
    recentLimit: number
): AgentMessage[] {
    if (!recentLimit || recentLimit < 0 || messages.length <= recentLimit) {
        return messages;
    }
    const currentUserMessage = messages.find(message => message.id === currentUserMessageId);
    if (!currentUserMessage) {
        return messages;
    }
    const currentIndex = messages.indexOf(currentUserMessage);
    const turnMessages = messages.slice(currentIndex);
    const prefix = messages.slice(0, currentIndex);
    const prefixBudget = Math.max(0, recentLimit - turnMessages.length);
    if (prefix.length <= prefixBudget) {
        return messages;
    }
    const sliceStart = alignSliceStartToToolRound(prefix, prefix.length - prefixBudget);
    const keptPrefix = prefix.slice(sliceStart);
    return [...keptPrefix, ...turnMessages];
}

// Never begin a retained window mid tool-round: an orphaned tool result forces
// the adapter to synthesize an assistant tool-call message without reasoning_content.
export function alignSliceStartToToolRound(messages: AgentMessage[], sliceStart: number): number {
    if (sliceStart <= 0 || messages[sliceStart]?.role !== 'tool') {
        return sliceStart;
    }
    const leadingToolCallId = messages[sliceStart].toolCallId;
    let probe = sliceStart;
    while (probe > 0 && messages[probe].role === 'tool') {
        probe--;
    }
    const owner = messages[probe];
    const toolCalls = owner?.metadata?.toolCalls;
    const ownerMatches = owner?.role === 'assistant' && Array.isArray(toolCalls) && toolCalls.length > 0
        && (!leadingToolCallId || toolCalls.some((call: { id?: string }) => call.id === leadingToolCallId));
    if (ownerMatches) {
        return probe;
    }
    let adjusted = sliceStart;
    while (adjusted < messages.length && messages[adjusted]?.role === 'tool') {
        adjusted++;
    }
    return adjusted;
}
