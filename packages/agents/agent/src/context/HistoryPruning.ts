import type { AgentMessage } from '../runtime/AgentMessage';
import { sliceRetainingToolRounds } from './CompactionMessagePolicy';

export interface HistoryPruningBudget {
    maxHistoryTokens: number;
    maxToolResults: number;
}

export interface HistoryPruningDeps {
    budget: HistoryPruningBudget;
    estimateMessages(messages: AgentMessage[]): number;
    buildCompactedToolContent(message: AgentMessage): string;
}

export interface AggressivePruningDeps extends HistoryPruningDeps {
    splitMessages(messages: AgentMessage[]): {
        systemMessages: AgentMessage[];
        oldMessages: AgentMessage[];
        recentMessages: AgentMessage[];
    };
    resolveAnchors(oldMessages: AgentMessage[], recentMessages: AgentMessage[], minimal?: boolean): AgentMessage[];
}

/**
 * Budget-aware pruning: compact oversized tool payloads, then drop whole tool
 * rounds from the old prefix while keeping system/user messages and the recent
 * working set. Falls back to a tail slice that preserves tool pairing.
 */
export function pruneHistory(messages: AgentMessage[], deps: HistoryPruningDeps): AgentMessage[] {
    const { budget } = deps;
    if (deps.estimateMessages(messages) <= budget.maxHistoryTokens) {
        return messages;
    }

    let pruned = messages.map(msg => {
        if (msg.role === 'tool' && msg.content.length > budget.maxToolResults) {
            return { ...msg, content: deps.buildCompactedToolContent(msg) };
        }
        return msg;
    });

    if (deps.estimateMessages(pruned) <= budget.maxHistoryTokens) {
        return pruned;
    }

    // compute a budget-aware recent window instead of a fixed 20-message tail
    const recentTargetMessages = Math.max(4, Math.floor(budget.maxHistoryTokens / 200));
    const recentThreshold = Math.max(pruned.length - recentTargetMessages, 0);

    const resultIndexByToolCallId = new Map<string, number>();
    for (let i = 0; i < pruned.length; i++) {
        const message = pruned[i];
        if (message.role === 'tool' && message.toolCallId) {
            resultIndexByToolCallId.set(message.toolCallId, i);
        }
    }

    // Drop or keep a whole tool round at once. Dropping only part of a round
    // (some tool calls without their results) produces an orphaned function
    // call that providers reject with 400.
    const droppedIndices = new Set<number>();
    const keptToolCallIds = new Set<string>();
    for (let i = 0; i < pruned.length; i++) {
        const message = pruned[i];
        if (message.role !== 'assistant') {
            continue;
        }
        const toolCalls = message.metadata?.toolCalls as Array<{ id?: string }> | undefined;
        if (!Array.isArray(toolCalls) || toolCalls.length === 0) {
            continue;
        }
        if (i >= recentThreshold) {
            for (const call of toolCalls) {
                if (call.id) {
                    keptToolCallIds.add(call.id);
                }
            }
            continue;
        }
        const resultIndices = toolCalls
            .map(call => (call.id ? resultIndexByToolCallId.get(call.id) : undefined))
            .filter((index): index is number => index !== undefined);
        const roundFullyInPrefix = resultIndices.every(index => index < recentThreshold);
        if (roundFullyInPrefix) {
            droppedIndices.add(i);
            for (const index of resultIndices) {
                droppedIndices.add(index);
            }
        } else {
            for (const call of toolCalls) {
                if (call.id) {
                    keptToolCallIds.add(call.id);
                }
            }
        }
    }

    const kept: AgentMessage[] = [];
    for (let i = 0; i < pruned.length; i++) {
        const message = pruned[i];
        if (i >= recentThreshold) {
            kept.push(message);
            continue;
        }
        if (droppedIndices.has(i) || message.role === 'system' || message.role === 'user') {
            if (!droppedIndices.has(i)) {
                kept.push(message);
            }
            continue;
        }
        if (message.role === 'tool') {
            if (message.toolCallId && keptToolCallIds.has(message.toolCallId)) {
                kept.push(message);
            }
            continue;
        }
        if (message.role === 'assistant') {
            kept.push(message);
        }
    }

    if (kept.length < 4) {
        return sliceRetainingToolRounds(messages, messages.length - Math.min(10, messages.length));
    }

    if (deps.estimateMessages(kept) <= budget.maxHistoryTokens) {
        return kept;
    }

    return sliceRetainingToolRounds(kept, kept.length - Math.max(8, Math.floor(budget.maxHistoryTokens / 100)));
}

/**
 * Aggressive pruning for deep compaction level — reduces message count more
 * aggressively by keeping only the absolute minimum: system messages, the
 * most recent messages, and critical anchors.
 */
export function aggressivePrune(messages: AgentMessage[], deps: AggressivePruningDeps): AgentMessage[] {
    const { systemMessages, oldMessages, recentMessages } = deps.splitMessages(messages);
    if (oldMessages.length === 0) {
        return messages;
    }
    // For deep level, keep only system + first substantive user anchor + recent
    const anchors = deps.resolveAnchors(oldMessages, recentMessages, true);
    const minimal = [...systemMessages, ...anchors, ...recentMessages];
    if (deps.estimateMessages(minimal) <= deps.budget.maxHistoryTokens) {
        return minimal;
    }
    // If still over budget, fall back to prune with a tighter limit
    return recentMessages.slice(-Math.max(4, Math.floor(deps.budget.maxHistoryTokens / 200)));
}
