import type { AgentMessage } from '../runtime/AgentMessage';
import {
    findFirstSubstantiveUserMessage,
    findLatestErrorContextMessage,
    findLatestSubstantiveUserMessage,
    findLatestToolStateMessage
} from './CompactionMessagePolicy';

export interface EvidenceRef {
    kind: 'file' | 'tool';
    value: string;
}

/**
 * Select the messages that must survive compaction even when they fall in the
 * old-history window: the original request, the latest ask, the latest error
 * context and the latest tool state.
 *
 * An anchored tool result is only valid together with the assistant call that
 * issued it and all sibling results; otherwise the transcript has a tool call
 * without its output (providers reject it).
 */
export function resolveCompactionAnchors(
    oldMessages: AgentMessage[],
    recentMessages: AgentMessage[],
    minimal = false
): AgentMessage[] {
    const recentIds = new Set(recentMessages.map(message => message.id));
    const pinnedIds = new Set<string>();
    const anchors: AgentMessage[] = [];

    const firstSubstantiveUser = findFirstSubstantiveUserMessage(oldMessages);
    if (firstSubstantiveUser && !recentIds.has(firstSubstantiveUser.id)) {
        pinnedIds.add(firstSubstantiveUser.id);
        anchors.push(firstSubstantiveUser);
    }

    if (!minimal) {
        const latestSubstantiveUser = findLatestSubstantiveUserMessage(oldMessages);
        if (latestSubstantiveUser && !recentIds.has(latestSubstantiveUser.id) && !pinnedIds.has(latestSubstantiveUser.id)) {
            pinnedIds.add(latestSubstantiveUser.id);
            anchors.push(latestSubstantiveUser);
        }
    }

    const latestErrorContext = findLatestErrorContextMessage(oldMessages, pinnedIds);
    if (latestErrorContext && !recentIds.has(latestErrorContext.id) && !pinnedIds.has(latestErrorContext.id)) {
        pinnedIds.add(latestErrorContext.id);
        anchors.push(latestErrorContext);
    }

    if (!minimal) {
        const latestToolState = findLatestToolStateMessage(oldMessages, pinnedIds);
        if (latestToolState && !recentIds.has(latestToolState.id) && !pinnedIds.has(latestToolState.id)) {
            pinnedIds.add(latestToolState.id);
            anchors.push(latestToolState);
        }
    }

    const anchoredToolCallIds = new Set<string>();
    for (const anchor of anchors) {
        if (anchor.role === 'tool' && anchor.toolCallId) {
            anchoredToolCallIds.add(anchor.toolCallId);
        }
    }
    const pinnedAssistantCallIds = new Set<string>();
    for (const message of oldMessages) {
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        if (message.role !== 'assistant' || !Array.isArray(toolCalls)) {
            continue;
        }
        if (toolCalls.some(call => call.id && anchoredToolCallIds.has(call.id))) {
            pinnedIds.add(message.id);
            for (const call of toolCalls) {
                if (call.id) {
                    pinnedAssistantCallIds.add(call.id);
                }
            }
        }
    }
    for (const message of oldMessages) {
        if (message.role === 'tool' && message.toolCallId && pinnedAssistantCallIds.has(message.toolCallId)) {
            pinnedIds.add(message.id);
        }
    }
    const hasAssistantToolCallMetadata = oldMessages.some(message => {
        if (message.role !== 'assistant') {
            return false;
        }
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        return Array.isArray(toolCalls) && toolCalls.length > 0;
    });
    if (hasAssistantToolCallMetadata) {
        for (const anchor of anchors) {
            if (anchor.role === 'tool' && anchor.toolCallId && !pinnedAssistantCallIds.has(anchor.toolCallId)) {
                pinnedIds.delete(anchor.id);
            }
        }
    }

    return oldMessages.filter(message => pinnedIds.has(message.id));
}

/** Collect stable tool/file evidence references from messages for compaction metadata. */
export function extractEvidenceRefs(messages: AgentMessage[]): EvidenceRef[] {
    const refs: EvidenceRef[] = [];
    const seen = new Set<string>();
    for (const msg of messages) {
        if (msg.role === 'tool' && msg.name) {
            const key = `tool:${msg.name}`;
            if (!seen.has(key)) {
                seen.add(key);
                refs.push({ kind: 'tool', value: msg.name });
            }
        }
        if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
            const calls = msg.metadata.toolCalls as Array<{ name?: string }>;
            for (const call of calls) {
                if (call.name) {
                    const key = `tool:${call.name}`;
                    if (!seen.has(key)) {
                        seen.add(key);
                        refs.push({ kind: 'tool', value: call.name });
                    }
                }
            }
        }
        const content = String(msg.content || '');
        const fileMatches = content.matchAll(/(?:^|\s)((?:\/|\.\/|\.\.\/)[^\s:;,()]+(?:\.\w+))/g);
        for (const match of fileMatches) {
            const filePath = match[1];
            const key = `file:${filePath}`;
            if (!seen.has(key) && filePath.length < 200) {
                seen.add(key);
                refs.push({ kind: 'file', value: filePath });
            }
        }
    }
    return refs;
}
