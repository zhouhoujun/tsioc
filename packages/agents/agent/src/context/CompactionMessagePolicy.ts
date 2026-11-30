import type { AgentMessage } from '../runtime/AgentMessage';
import { summarizeToolDisplayText } from '../tools/ToolSummary';

export const FOLLOW_UP_ONLY_MESSAGE_RE = /^(?:继续|继续吧|继续下去|接着|接着说|接着来|然后呢|再来|下一步|下一部分|后面呢|展开|详细点|详细一点|再详细点|补充一下|继续输出|继续生成|more|continue|go on|keep going|carry on|next|proceed)(?:[\s.!?~。！？、]*)$/i;

/** Drop assistant tool-call messages whose calls have no matching tool result. */
export function repairToolPairing(messages: AgentMessage[]): AgentMessage[] {
    const hasAssistantToolCallMetadata = messages.some(message => {
        if (message.role !== 'assistant') {
            return false;
        }
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        return Array.isArray(toolCalls) && toolCalls.length > 0;
    });
    if (!hasAssistantToolCallMetadata) {
        return messages;
    }
    const answeredIds = new Set<string>();
    for (const message of messages) {
        if (message.role === 'tool' && message.toolCallId) {
            answeredIds.add(message.toolCallId);
        }
    }
    const dropIds = new Set<string>();
    for (const message of messages) {
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        if (message.role === 'assistant' && Array.isArray(toolCalls) && toolCalls.length > 0) {
            if (toolCalls.some(call => call?.id && !answeredIds.has(call.id))) {
                dropIds.add(message.id);
            }
        }
    }
    if (!dropIds.size) {
        return messages;
    }
    const keptCallIds = new Set<string>();
    for (const message of messages) {
        if (dropIds.has(message.id)) {
            continue;
        }
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        if (message.role === 'assistant' && Array.isArray(toolCalls)) {
            for (const call of toolCalls) {
                if (call?.id) {
                    keptCallIds.add(call.id);
                }
            }
        }
    }
    for (const message of messages) {
        if (message.role === 'tool' && message.toolCallId && !keptCallIds.has(message.toolCallId)) {
            dropIds.add(message.id);
        }
    }
    return messages.filter(message => !dropIds.has(message.id));
}

/** Align a tail-window start to tool-round boundaries so pairing is preserved. */
export function sliceRetainingToolRounds(messages: AgentMessage[], start: number): AgentMessage[] {
    if (start <= 0) {
        return messages.slice();
    }
    if (messages[start]?.role === 'tool') {
        const leadingToolCallIds = new Set<string>();
        let probe = start;
        while (probe > 0 && messages[probe].role === 'tool') {
            if (messages[probe].toolCallId) {
                leadingToolCallIds.add(messages[probe].toolCallId!);
            }
            probe--;
        }
        const owner = messages[probe];
        const toolCalls = owner?.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        if (owner?.role === 'assistant' && Array.isArray(toolCalls)
            && toolCalls.some(call => call.id && leadingToolCallIds.has(call.id))) {
            start = probe;
        } else {
            while (start < messages.length && messages[start].role === 'tool') {
                start++;
            }
        }
    }
    return messages.slice(start);
}

export function findFirstSubstantiveUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
    return messages.find(message => message.role === 'user' && isSubstantiveUserMessage(message.content));
}

export function findLatestSubstantiveUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
    for (let index = messages.length - 1; index >= 0; index--) {
        const message = messages[index];
        if (message.role === 'user' && isSubstantiveUserMessage(message.content)) {
            return message;
        }
    }
    return undefined;
}

export function findLatestErrorContextMessage(messages: AgentMessage[], excludedIds?: Set<string>): AgentMessage | undefined {
    for (let index = messages.length - 1; index >= 0; index--) {
        const message = messages[index];
        if (excludedIds?.has(message.id)) {
            continue;
        }
        if (isErrorContextMessage(message)) {
            return message;
        }
    }
    return undefined;
}

export function isSubstantiveUserMessage(content: string | undefined): boolean {
    const text = String(content || '').trim();
    if (!text) {
        return false;
    }
    if (text.startsWith('/')) {
        return false;
    }
    return !FOLLOW_UP_ONLY_MESSAGE_RE.test(text);
}

export function isErrorContextMessage(message: AgentMessage): boolean {
    const error = String(message.metadata?.error || message.metadata?.receipt?.error || '').trim();
    const receiptStatus = String(message.metadata?.receipt?.status || '').trim().toLowerCase();
    const content = String(message.content || '').trim();
    if (error || receiptStatus === 'error') {
        return true;
    }
    if (message.role === 'tool' && /"error"\s*:/.test(content)) {
        return true;
    }
    if (message.role === 'assistant' && /^(?:Error|Failed|Error:|Failed:)/.test(content)) {
        return true;
    }
    return message.role === 'user' && /(?:遇到了?错误|发生了?错误|出错|报错|failed|error)/i.test(content);
}

export function findLatestToolStateMessage(messages: AgentMessage[], excludedIds?: Set<string>): AgentMessage | undefined {
    for (let index = messages.length - 1; index >= 0; index--) {
        const message = messages[index];
        if (excludedIds?.has(message.id) || message.role !== 'tool') {
            continue;
        }
        if (isStatefulToolMessage(message)) {
            return message;
        }
    }
    return undefined;
}

export function isStatefulToolMessage(message: AgentMessage): boolean {
    const receiptSummary = String(message.metadata?.receipt?.outputSummary || '').trim();
    const receiptError = String(message.metadata?.receipt?.error || '').trim();
    const metadataError = String(message.metadata?.error || '').trim();
    if (receiptSummary || receiptError || metadataError) {
        return true;
    }
    const summarized = summarizeToolDisplayText(message.name || 'tool', message.content, 'output');
    return !!summarized && summarized !== String(message.content || '').trim();
}
