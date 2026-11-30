import type { AgentMessage } from '../runtime/AgentMessage';
import type { CompactionLevel, CompactionSignals } from './AgentContextManager';

const TOOL_CATEGORIES: Record<string, string> = {
    read_file: 'research', read: 'research', look_at: 'research', glob: 'research',
    grep: 'research', search: 'research', web_search: 'research', websearch: 'research',
    grep_app_searchGitHub: 'research',
    edit: 'edit', edit_file: 'edit', write_file: 'edit', write: 'edit',
    ast_grep_replace: 'edit', ast_grep_search: 'edit',
    bash: 'edit', exec: 'edit', shell_exec: 'edit',
};

/** Derive compaction signals (tool density, dominant turn type, budget pressure). */
export function analyzeCompactionSignals(
    messages: AgentMessage[],
    estimatedTokens: number,
    maxHistoryTokens: number
): CompactionSignals {
    let toolCount = 0;
    const categoryCounts: Record<string, number> = {};
    for (const msg of messages) {
        if (msg.role === 'tool') {
            toolCount++;
            const cat = TOOL_CATEGORIES[msg.name || ''] || 'mixed';
            categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
        }
        if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
            const calls = msg.metadata.toolCalls as Array<{ name?: string }>;
            for (const call of calls) {
                const cat = TOOL_CATEGORIES[call.name || ''] || 'mixed';
                categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
            }
        }
    }
    const total = messages.length || 1;
    const toolDensity = toolCount / total;
    let turnType: CompactionSignals['turnType'] = 'minimal';
    let maxCount = 0;
    for (const [cat, count] of Object.entries(categoryCounts)) {
        if (count > maxCount) {
            maxCount = count;
            turnType = cat as CompactionSignals['turnType'];
        }
    }
    if (maxCount <= 1) turnType = 'minimal';
    const remainingBudget = estimatedTokens / maxHistoryTokens;
    return { toolDensity, turnType, remainingBudget };
}

/** Pick a progressive compaction level from token pressure and turn signals. */
export function selectCompactionLevel(
    estimatedTokens: number,
    maxHistoryTokens: number,
    signals?: CompactionSignals
): CompactionLevel {
    const budgetRatio = estimatedTokens / maxHistoryTokens;

    if (budgetRatio >= 1.5) {
        return 'deep';
    }
    if (budgetRatio >= 1.0) {
        return 'medium';
    }

    if (signals) {
        if (signals.toolDensity > 0.5 && signals.turnType === 'edit') {
            return budgetRatio >= 0.7 ? 'medium' : 'light';
        }
        if (signals.toolDensity > 0.6 && budgetRatio >= 0.5) {
            return 'medium';
        }
        if (signals.turnType === 'research' && signals.toolDensity > 0.4 && budgetRatio >= 0.8) {
            return 'medium';
        }
    }

    if (budgetRatio >= 0.6) {
        return 'medium';
    }
    return 'light';
}
