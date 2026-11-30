import type { CompactNowResult } from './AgentRuntime';
import type { ContextPreparationReport } from '../context/AgentContextManager';
import type { AgentMessage } from './AgentMessage';

/** Project a context-preparation report into the `/compact` RPC result shape. */
export function toCompactNowResult(
    sessionId: string,
    reason: string | undefined,
    report: ContextPreparationReport,
    messages: AgentMessage[]
): CompactNowResult {
    const summaryMessage = messages.find(
        m => m.role === 'system' && typeof m.content === 'string' && m.content.startsWith('[Context Summary')
    );
    return {
        sessionId,
        compacted: report.strategy !== 'unchanged' || report.toolMessagesCompacted > 0,
        reason,
        strategy: report.strategy,
        level: report.level,
        summaryInserted: report.summaryInserted,
        beforeMessageCount: report.beforeMessageCount,
        afterMessageCount: report.afterMessageCount,
        beforeTokens: report.beforeTokens,
        afterTokens: report.afterTokens,
        compactedMessageCount: report.compactedMessageCount,
        preservedAnchorCount: report.preservedAnchorCount,
        recentMessageCount: report.recentMessageCount,
        toolMessagesCompacted: report.toolMessagesCompacted,
        prunedMessageCount: report.prunedMessageCount,
        compressionRatio: report.compressionRatio,
        cumulativeTokenSavings: report.cumulativeTokenSavings,
        replayed: report.replayed,
        summary: summaryMessage ? String(summaryMessage.content) : undefined
    };
}
