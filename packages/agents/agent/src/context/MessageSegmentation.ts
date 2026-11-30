import type { AgentMessage } from '../runtime/AgentMessage';
import { findAssistantForToolCall } from './ToolMessageCompaction';

export interface MessageSegmentation {
    systemMessages: AgentMessage[];
    oldMessages: AgentMessage[];
    recentMessages: AgentMessage[];
}

/**
 * Split a transcript into system, old (compaction-eligible) and recent
 * messages. The in-flight turn is never compacted unless it starts before the
 * recent window, and tool rounds are kept whole.
 */
export function splitMessagesForCompaction(
    messages: AgentMessage[],
    recentWindow: number,
    currentUserMessageId?: string
): MessageSegmentation {
    const systemMessages: AgentMessage[] = [];
    const conversation: AgentMessage[] = [];

    for (const msg of messages) {
        if (msg.role === 'system') {
            systemMessages.push(msg);
            continue;
        }
        conversation.push(msg);
    }

    if (conversation.length === 0) {
        return { systemMessages, oldMessages: [], recentMessages: [] };
    }

    const recentCount = Math.max(1, recentWindow);
    let startIndex = Math.max(conversation.length - recentCount, 0);
    if (currentUserMessageId) {
        const turnIndex = conversation.findIndex(message => message.id === currentUserMessageId);
        // Never compact the in-flight turn: its tool calls and results are the
        // model's working set. Only prior turns are eligible for summarization.
        if (turnIndex >= 0 && turnIndex < startIndex) {
            startIndex = turnIndex;
        }
    }
    for (let cursor = conversation.length - 1; cursor >= startIndex; cursor--) {
        const message = conversation[cursor];
        if (message.role !== 'tool' || !message.toolCallId) {
            continue;
        }

        const assistantIndex = findAssistantForToolCall(conversation, cursor - 1, message.toolCallId);
        if (assistantIndex >= 0 && assistantIndex < startIndex) {
            startIndex = assistantIndex;
        }
    }

    return {
        systemMessages,
        oldMessages: conversation.slice(0, startIndex),
        recentMessages: conversation.slice(startIndex)
    };
}
