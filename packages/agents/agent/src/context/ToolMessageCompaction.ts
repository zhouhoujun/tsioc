import type { AgentMessage } from '../runtime/AgentMessage';
import { buildCompactedToolContent, type ToolCompactionBudget } from './tool-compaction';

export interface ToolMessageSplit {
    systemMessages: AgentMessage[];
    oldMessages: AgentMessage[];
    recentMessages: AgentMessage[];
}

export interface ToolMessageCompactionDeps {
    budget: ToolCompactionBudget;
    splitMessages(messages: AgentMessage[], currentUserMessageId?: string): ToolMessageSplit;
    isStateful(message: AgentMessage): boolean;
    isErrorContext(message: AgentMessage): boolean;
}

/** Find the assistant message that issued a tool call, scanning backwards. */
export function findAssistantForToolCall(messages: AgentMessage[], fromIndex: number, toolCallId: string): number {
    for (let i = fromIndex; i >= 0; i--) {
        const message = messages[i];
        if (message.role !== 'assistant' || !message.metadata?.toolCalls) {
            continue;
        }

        const toolCalls: Array<{ id?: string }> = message.metadata.toolCalls as any;
        if (toolCalls.some(toolCall => toolCall.id === toolCallId)) {
            return i;
        }
    }

    return -1;
}

export function compactToolMessagesForContext(
    messages: AgentMessage[],
    currentUserMessageId: string | undefined,
    deps: ToolMessageCompactionDeps
): {
    messages: AgentMessage[];
    compactedCount: number;
    recentMessageCount: number;
} {
    const { systemMessages, oldMessages, recentMessages } = deps.splitMessages(messages, currentUserMessageId);
    // Protect stateful/error tool messages in the old section from content compaction,
    // so resolveCompactionAnchors can still detect them as anchors during summarization.
    // Only protect messages where statefulness is content-derived (no receipt/error metadata),
    // because metadata-based statefulness survives content compaction.
    const protectedIds = new Set<string>();
    for (const msg of oldMessages) {
        const hasMetadataIndicator = !!(msg.metadata?.receipt?.outputSummary || msg.metadata?.receipt?.error || msg.metadata?.error);
        if (!hasMetadataIndicator && (deps.isStateful(msg) || deps.isErrorContext(msg))) {
            protectedIds.add(msg.id);
        }
    }
    const oldPrepared = compactToolMessages(oldMessages, 'summary-preferred', deps.budget, protectedIds);
    const recentPrepared = compactToolMessages(recentMessages, 'oversized-only', deps.budget);

    const compactedCount = oldPrepared.compactedCount + recentPrepared.compactedCount;
    if (!compactedCount) {
        return {
            messages,
            compactedCount: 0,
            recentMessageCount: recentMessages.length
        };
    }

    return {
        messages: [...systemMessages, ...oldPrepared.messages, ...recentPrepared.messages],
        compactedCount,
        recentMessageCount: recentPrepared.messages.length
    };
}

export function compactToolMessages(
    messages: AgentMessage[],
    mode: 'summary-preferred' | 'oversized-only' | 'recent-light',
    budget: ToolCompactionBudget,
    protectedIds?: Set<string>
): {
    messages: AgentMessage[];
    compactedCount: number;
} {
    let compactedCount = 0;
    const prepared = messages.map(message => {
        const compacted = compactToolMessage(message, mode, budget, protectedIds);
        if (compacted !== message) {
            compactedCount++;
        }
        return compacted;
    });

    return { messages: compactedCount ? prepared : messages, compactedCount };
}

export function compactToolMessage(
    message: AgentMessage,
    mode: 'summary-preferred' | 'oversized-only' | 'recent-light',
    budget: ToolCompactionBudget,
    protectedIds?: Set<string>
): AgentMessage {
    if (message.role !== 'tool') {
        return message;
    }

    if (protectedIds?.has(message.id)) {
        return message;
    }

    const content = String(message.content || '');
    if (!content) {
        return message;
    }

    const compactedContent = buildCompactedToolContent(message, budget);
    if (!compactedContent || compactedContent === content) {
        return message;
    }

    const contentLength = content.length;
    const compactedLength = compactedContent.length;
    const hasReceiptSummary = !!String(message.metadata?.receipt?.outputSummary || '').trim();
    const hasStructuredSummary = compactedContent.startsWith('[summary]') || compactedContent.startsWith('{');
    const sizableReduction = compactedLength + 24 < contentLength;

    const shouldCompact = mode === 'oversized-only'
        ? contentLength > budget.maxToolResults
        : mode === 'recent-light'
            ? contentLength > budget.maxToolResults || ((hasReceiptSummary || hasStructuredSummary) && contentLength > Math.max(400, Math.floor(budget.maxToolResults / 4)) && sizableReduction)
            : contentLength > 180 || ((hasReceiptSummary || hasStructuredSummary) && sizableReduction);

    if (!shouldCompact) {
        return message;
    }

    return {
        ...message,
        content: compactedContent
    };
}
