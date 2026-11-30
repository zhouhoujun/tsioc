import { Injectable } from '@tsdi/ioc';
import { AgentMessage, getAgentMessageImageParts, getAgentMessageText } from '../runtime/AgentMessage';
import { SessionSummarizer } from '../memory/SessionSummarizer';
import {
    FOLLOW_UP_ONLY_MESSAGE_RE,
    findFirstSubstantiveUserMessage,
    findLatestErrorContextMessage,
    findLatestSubstantiveUserMessage,
    findLatestToolStateMessage,
    isErrorContextMessage,
    isStatefulToolMessage,
    isSubstantiveUserMessage,
    repairToolPairing,
    sliceRetainingToolRounds
} from './CompactionMessagePolicy';
import { CompactionPrecompute } from './CompactionPrecompute';
import type { AgentNativeCompactionProvider } from './NativeCompactionProvider';
import { MemoryStore } from '../memory/MemoryStore';
import { scoreSummaryQuality } from '../harness/SummaryQualityScorer';
import { RedactionFilter } from '../harness/RedactionFilter';
import { selectRecoveredDetail } from './recover-detail';
import { buildCompactedToolContent } from './tool-compaction';
import {
    ExperienceMemorySynthesizer,
    type ExtractedPattern,
    type PersistOptions,
    type RetrieveOptions,
    type SynthesisOptions,
    type SynthesisReport
} from './ExperienceMemorySynthesizer';
import { CONTEXT_ADAPTIVE_MIN_HISTORY, CONTEXT_ADAPTIVE_WINDOW, CONTEXT_HIGH_GROWTH_TOKENS, CONTEXT_LOW_GROWTH_TOKENS, CONTEXT_SESSION_STORE_MAX, CONTEXT_TOKEN_HISTORY_MAX } from '../AgentLimits';

export interface ContextBudget {
    maxHistoryTokens: number;
    maxMemoryRecords: number;
    maxToolResults: number;
    recentMessageWindow: number;
    compactionMinTokens: number;
    /** Enable adaptive budget tuning based on observed session token growth patterns */
    adaptiveBudget?: boolean;
    /** Lower bound for compactionMinTokens when adaptive (default: 200) */
    adaptiveCompactionMin?: number;
    /** Upper bound for recentMessageWindow when adaptive (default: 20) */
    adaptiveRecentWindowMax?: number;
    /** TTL in ms for stashed compaction content (default: 3600000 = 1 hour). Set 0 to disable. */
    stashTTL?: number;
    /** Load cross-session experience patterns from MemoryStore during context assembly (default: false). */
    experienceMemory?: boolean;
}

export type CompactionLevel = 'light' | 'medium' | 'deep';

/**
 * Signals extracted from the current message history to drive adaptive
 * compaction level selection beyond pure token pressure.
 */
export interface CompactionSignals {
    /** Fraction of messages that are tool-role (0–1). High density → heavier compaction. */
    toolDensity: number;
    /** Dominant tool category in the old section. */
    turnType: 'research' | 'edit' | 'mixed' | 'minimal';
    /** Ratio of estimated tokens to maxHistoryTokens (0–1+). */
    remainingBudget: number;
}

/**
 * Metadata attached to compaction summary messages so the UI and restore
 * logic can reference which conversation segments and evidence the summary covers.
 */
export interface CompactionSummaryMetadata {
    /** Original message indices (0-based) of messages included in the compaction. */
    paragraphIndex: number[];
    /** Evidence references extracted from compacted messages (file paths, tool names). */
    evidenceRefs: Array<{ kind: 'file' | 'tool'; value: string }>;
}

export interface StashedContext {
    messages: AgentMessage[];
    timestamp: number;
    level: CompactionLevel;
}

export interface ContextPreparationReport {
    strategy: 'unchanged' | 'pruned' | 'compacted';
    compactionTriggered: boolean;
    /** Progressive compaction level selected based on token pressure */
    level: CompactionLevel;
    summaryInserted: boolean;
    beforeMessageCount: number;
    afterMessageCount: number;
    beforeTokens: number;
    afterTokens: number;
    compactedMessageCount: number;
    preservedAnchorCount: number;
    recentMessageCount: number;
    prunedMessageCount: number;
    toolMessagesCompacted: number;
    /** Percentage of tokens saved: Math.round((1 - after/before) * 100) */
    compressionRatio: number;
    /** Percentage of tokens retained: Math.round(after/before * 100) */
    retentionRate: number;
    /** Cumulative tokens saved across all prepareHistory calls */
    cumulativeTokenSavings: number;
    /** Whether a compaction replay was applied: the last user message was
     *  re-appended after a hard overflow, or a synthetic continue prompt was
     *  injected after a proactive compaction. */
    replayed: boolean;
    /** Which replay strategy was applied: 'last-user-message' or 'continue-prompt'. */
    replayKind?: 'last-user-message' | 'continue-prompt';
}

export interface CompactionHookPayload {
    phase: 'before' | 'after';
    sessionId?: string;
    level: CompactionLevel;
    beforeMessageCount: number;
    beforeTokens: number;
    afterMessageCount?: number;
    afterTokens?: number;
    droppedMessageCount?: number;
    summary?: string;
    summaryQuality?: number;
    report?: ContextPreparationReport;
}

export type CompactionHookRunner = (stage: 'beforeCompaction' | 'afterCompaction', payload: CompactionHookPayload) => void | Promise<void>;

export type {
    ExtractedPattern,
    SynthesisOptions,
    SynthesisReport,
    PersistOptions,
    RetrieveOptions
} from './ExperienceMemorySynthesizer';

const DEFAULT_BUDGET: ContextBudget = {
    maxHistoryTokens: 32000,
    maxMemoryRecords: 50,
    maxToolResults: 8000,
    recentMessageWindow: 6,
    compactionMinTokens: 1200,
    adaptiveBudget: false,
    adaptiveCompactionMin: 200,
    adaptiveRecentWindowMax: 20,
    stashTTL: 3600000,
    experienceMemory: false
};

@Injectable()
export class AgentContextManager {
    private budget: ContextBudget = { ...DEFAULT_BUDGET };
    private summarizer?: SessionSummarizer;
    private compactionThreshold = 0;
    private cumulativeTokenSavings = 0;
    private originalMessageStore = new Map<string, StashedContext>();
    private experienceSynthesizer?: ExperienceMemorySynthesizer;
    private get experiences(): ExperienceMemorySynthesizer {
        return this.experienceSynthesizer ??= new ExperienceMemorySynthesizer({
            get: sessionId => this.originalMessageStore.get(sessionId),
            listSessionIds: () => this.listCompactedSessions(),
            purgeExpired: () => this.purgeExpiredStash()
        });
    }
    private compactionHookRunner?: CompactionHookRunner; private readonly compactionPrecompute = new CompactionPrecompute(); nativeCompaction?: AgentNativeCompactionProvider;
    private redactionFilter = new RedactionFilter();
    // Adaptive budget tracking
    private adaptiveEnabled = false;
    private tokenGrowthHistory: Array<{ timestamp: number; beforeTokens: number; messageCount: number }> = [];
    private dynamicCompactionMinTokens = DEFAULT_BUDGET.compactionMinTokens;
    private dynamicRecentWindow = DEFAULT_BUDGET.recentMessageWindow;
    private consecutiveHighGrowthWindows = 0;
    private consecutiveLowGrowthWindows = 0;
    isExperienceMemoryEnabled(): boolean {
        return !!this.budget.experienceMemory;
    }
    configure(budget?: Partial<ContextBudget>): this {
        this.budget = {
            ...DEFAULT_BUDGET,
            ...(budget ?? {}),
            recentMessageWindow: Math.max(1, Math.floor(Number(budget?.recentMessageWindow ?? DEFAULT_BUDGET.recentMessageWindow) || DEFAULT_BUDGET.recentMessageWindow))
        };
        this.adaptiveEnabled = !!this.budget.adaptiveBudget;
        this.dynamicCompactionMinTokens = this.budget.compactionMinTokens;
        this.dynamicRecentWindow = this.budget.recentMessageWindow;
        this.tokenGrowthHistory = [];
        return this;
    }
    setSummarizer(summarizer: SessionSummarizer, compactionThreshold?: number): this {
        this.summarizer = summarizer;
        this.compactionThreshold = compactionThreshold ?? 0;
        return this;
    }

    setCompactionHookRunner(runner?: CompactionHookRunner): this {
        this.compactionHookRunner = runner;
        return this;
    }

    estimateTokens(text: string): number {
        if (!text) {
            return 0;
        }
        let cjkCount = 0;
        let asciiCount = 0;
        for (const char of text) {
            const code = char.codePointAt(0) || 0;
            if ((code >= 0x4E00 && code <= 0x9FFF) ||
                (code >= 0x3400 && code <= 0x4DBF) ||
                (code >= 0x20000 && code <= 0x2FFFF) ||
                (code >= 0x3000 && code <= 0x303F) ||   // CJK punctuation
                (code >= 0xFF00 && code <= 0xFFEF) ||   // Fullwidth forms
                (code >= 0x3040 && code <= 0x309F) ||   // Hiragana
                (code >= 0x30A0 && code <= 0x30FF)) {   // Katakana
                cjkCount++;
            } else {
                asciiCount++;
            }
        }
        // Most modern tokenizers handle CJK at ~1-2 chars/token, ASCII at ~4 chars/token
        const overhead = text.length <= 4 ? 0 : Math.min(2, Math.ceil(text.length / 40));
        return Math.max(1, Math.ceil(cjkCount / 1.8) + Math.ceil(asciiCount / 4) + overhead);
    }

    estimateMessages(messages: AgentMessage[]): number {
        return messages.reduce((sum, m) => sum + this.estimateTokens(m.content) + 10, 0);
    }

    shouldCompact(messages: AgentMessage[]): boolean {
        if (this.compactionThreshold <= 0 || messages.length < this.compactionThreshold) {
            return false;
        }

        const estimatedTokens = this.estimateMessages(messages);
        if (estimatedTokens >= this.budget.maxHistoryTokens) {
            return true;
        }

        const tokenThreshold = Math.min(this.effectiveCompactionMinTokens, this.budget.maxHistoryTokens);
        return estimatedTokens >= tokenThreshold;
    }
    /**
     * True when there is prior-turn history beyond the recent window that
     * compaction could actually summarize. The in-flight turn is never
     * compacted, so a session whose messages are all in the current turn has
     * nothing to compact and must not report a compaction.
     */
    hasCompactableHistory(messages: AgentMessage[], currentUserMessageId?: string): boolean {
        const turnIndex = currentUserMessageId
            ? messages.findIndex(message => message.id === currentUserMessageId)
            : -1;
        const prefix = turnIndex >= 0 ? messages.slice(0, turnIndex) : messages;
        const conversation = prefix.filter(message => message.role !== 'system');
        return conversation.length > this.effectiveRecentWindow;
    }
    /**
     * Stash a snapshot of original messages before compaction so detail recovery
     * can retrieve them later when a user query references compacted content.
     */
    private stashOriginalMessages(sessionId: string, messages: AgentMessage[], level: CompactionLevel): void {
        this.originalMessageStore.set(sessionId, {
            messages: messages.map(m => ({ ...m, content: m.content })),
            timestamp: Date.now(),
            level
        });
        if (this.originalMessageStore.size > CONTEXT_SESSION_STORE_MAX) {
            const oldest = [...this.originalMessageStore.entries()]
                .sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
            if (oldest) {
                this.originalMessageStore.delete(oldest[0]);
            }
        }
    }
    /**
     * Purge expired entries from the stash based on stashTTL.
     * No-op when stashTTL is 0 or undefined.
     */
    private purgeExpiredStash(): void {
        const ttl = this.budget.stashTTL;
        if (!ttl || ttl <= 0) {
            return;
        }
        const cutoff = Date.now() - ttl;
        for (const [sid, record] of this.originalMessageStore) {
            if (record.timestamp < cutoff) {
                this.originalMessageStore.delete(sid);
            }
        }
    }

    /**
     * Whether the given session has stashed original messages available for recovery.
     */
    hasCompactedContent(sessionId: string): boolean {
        this.purgeExpiredStash();
        return this.originalMessageStore.has(sessionId);
    }

    /**
     * Recover original messages from the stashed context that are relevant to
     * the user's current query. The recovered subset is tool-round complete
     * (assistant tool calls only return together with their results) and
     * excludes messages already present in the live request window.
     */
    recoverDetail(sessionId: string, userQuery: string, existingIds?: Set<string>): AgentMessage[] | undefined {
        this.purgeExpiredStash();
        const record = this.originalMessageStore.get(sessionId);
        if (!record) {
            return undefined;
        }
        const relevant = selectRecoveredDetail(record.messages, userQuery, existingIds);
        return relevant.length > 0 ? relevant : undefined;
    }

    /**
     * Clear the stashed original messages for a session.
     */
    clearCompactedContent(sessionId: string): void {
        this.purgeExpiredStash();
        this.originalMessageStore.delete(sessionId);
    }

    restoreByMessageIds(sessionId: string, messageIds: string[]): AgentMessage[] | undefined {
        this.purgeExpiredStash();
        const record = this.originalMessageStore.get(sessionId);
        if (!record) return undefined;
        const idSet = new Set(messageIds);
        const restored = record.messages.filter(m => idSet.has(m.id));
        return restored.length > 0 ? restored : undefined;
    }

    restoreByTool(sessionId: string, toolName: string): AgentMessage[] | undefined {
        this.purgeExpiredStash();
        const record = this.originalMessageStore.get(sessionId);
        if (!record) return undefined;
        const restored: AgentMessage[] = [];
        const seen = new Set<string>();
        for (const msg of record.messages) {
            if (msg.role === 'tool' && msg.name === toolName && !seen.has(msg.id)) {
                seen.add(msg.id);
                restored.push(msg);
                continue;
            }
            if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
                const calls = msg.metadata.toolCalls as Array<{ name?: string }>;
                if (calls.some(c => c.name === toolName) && !seen.has(msg.id)) {
                    seen.add(msg.id);
                    restored.push(msg);
                }
            }
        }
        return restored.length > 0 ? restored : undefined;
    }

    restoreByFile(sessionId: string, filePath: string): AgentMessage[] | undefined {
        this.purgeExpiredStash();
        const record = this.originalMessageStore.get(sessionId);
        if (!record) return undefined;
        const restored: AgentMessage[] = [];
        const seen = new Set<string>();
        for (const msg of record.messages) {
            if (seen.has(msg.id)) continue;
            const content = String(msg.content || '');
            if (content.includes(filePath)) {
                seen.add(msg.id);
                restored.push(msg);
            }
        }
        return restored.length > 0 ? restored : undefined;
    }

    private analyzeCompactionSignals(messages: AgentMessage[]): CompactionSignals {
        let toolCount = 0;
        const categoryCounts: Record<string, number> = {};
        const categories: Record<string, string> = {
            read_file: 'research', read: 'research', look_at: 'research', glob: 'research',
            grep: 'research', search: 'research', web_search: 'research', websearch: 'research',
            grep_app_searchGitHub: 'research',
            edit: 'edit', edit_file: 'edit', write_file: 'edit', write: 'edit',
            ast_grep_replace: 'edit', ast_grep_search: 'edit',
            bash: 'edit', exec: 'edit', shell_exec: 'edit',
        };
        for (const msg of messages) {
            if (msg.role === 'tool') {
                toolCount++;
                const cat = categories[msg.name || ''] || 'mixed';
                categoryCounts[cat] = (categoryCounts[cat] || 0) + 1;
            }
            if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
                const calls = msg.metadata.toolCalls as Array<{ name?: string }>;
                for (const call of calls) {
                    const cat = categories[call.name || ''] || 'mixed';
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
        const remainingBudget = this.estimateMessages(messages) / this.budget.maxHistoryTokens;
        return { toolDensity, turnType, remainingBudget };
    }

    private selectCompactionLevel(estimatedTokens: number, signals?: CompactionSignals): CompactionLevel {
        const maxTokens = this.budget.maxHistoryTokens;
        const budgetRatio = estimatedTokens / maxTokens;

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

    /**
     * Record token and message counts for adaptive budget tracking.
     */
    private recordTokenGrowth(beforeTokens: number, messageCount: number): void {
        this.tokenGrowthHistory.push({ timestamp: Date.now(), beforeTokens, messageCount });
        // Keep only the last 20 entries to bound memory
        if (this.tokenGrowthHistory.length > CONTEXT_TOKEN_HISTORY_MAX) {
            this.tokenGrowthHistory = this.tokenGrowthHistory.slice(-CONTEXT_TOKEN_HISTORY_MAX);
        }
    }

    /**
     * Adjust dynamic budget thresholds based on observed token growth patterns.
     * Called after each prepareHistory when adaptiveBudget is enabled.
     *
     * Refinements over the basic version:
     * - Hysteresis: tracks consecutive high/low growth windows to avoid thrashing.
     * - Plateau detection: sustained low growth (>3 windows) gradually raises the
     *   compaction threshold since the session has proven it can stay lean.
     * - Sustained growth acceleration: 3+ high-growth windows compound the
     *   reduction factor to stay ahead of accumulating pressure.
     * - Growth volatility: high variance between turns adds conservatism.
     * - Recovery decay: after a plateau, the threshold decays back toward
     *   baseline gradually instead of snapping in one step.
     */
    private adjustBudget(): void {
        const history = this.tokenGrowthHistory;
        if (history.length < CONTEXT_ADAPTIVE_MIN_HISTORY) {
            return;
        }

        const window = history.slice(-CONTEXT_ADAPTIVE_WINDOW);
        const n = window.length;

        // ── Per-turn growth deltas ──
        const deltas: number[] = [];
        let followUpCount = 0;
        for (let i = 1; i < n; i++) {
            const growth = Math.max(0, window[i].beforeTokens - window[i - 1].beforeTokens);
            deltas.push(growth);
            if (window[i].messageCount - window[i - 1].messageCount <= 2) {
                followUpCount++;
            }
        }

        const avgGrowth = deltas.reduce((a, b) => a + b, 0) / deltas.length;

        // ── Growth volatility: coefficient of variation ──
        const mean = avgGrowth || 1;
        const variance = deltas.reduce((sum, d) => sum + (d - mean) ** 2, 0) / deltas.length;
        const cv = Math.sqrt(variance) / mean;

        // ── Update consecutive window counters (hysteresis) ──
        const isHighGrowth = avgGrowth > CONTEXT_HIGH_GROWTH_TOKENS;
        const isLowGrowth = avgGrowth < CONTEXT_LOW_GROWTH_TOKENS;
        this.consecutiveHighGrowthWindows = isHighGrowth
            ? this.consecutiveHighGrowthWindows + 1
            : Math.max(0, this.consecutiveHighGrowthWindows - 1);
        this.consecutiveLowGrowthWindows = isLowGrowth
            ? this.consecutiveLowGrowthWindows + 1
            : Math.max(0, this.consecutiveLowGrowthWindows - 1);

        // ── Adjust compactionMinTokens ──
        const baseMin = this.budget.compactionMinTokens;
        const adaptiveMin = this.budget.adaptiveCompactionMin ?? 200;
        const sustainAccel = Math.min(3, Math.floor(this.consecutiveHighGrowthWindows / 3)) * 0.1;

        if (this.consecutiveHighGrowthWindows >= 3 && avgGrowth > 5000) {
            // Sustained high growth: progressively more aggressive
            const factor = Math.max(0.3, 0.7 - sustainAccel);
            this.dynamicCompactionMinTokens = Math.max(adaptiveMin, Math.round(baseMin * factor));
        } else if (avgGrowth > 10000) {
            // Very fast growth spike: halve
            this.dynamicCompactionMinTokens = Math.max(adaptiveMin, Math.round(baseMin * 0.5));
        } else if (avgGrowth > 5000) {
            // Moderate-fast growth: reduce by 30% (plus volatility penalty)
            const volPenalty = cv > 1.5 ? 0.1 : 0;
            this.dynamicCompactionMinTokens = Math.max(adaptiveMin, Math.round(baseMin * (0.7 - volPenalty)));
        } else if (this.consecutiveLowGrowthWindows >= 3) {
            // Plateau: gradually raise threshold (less aggressive compaction)
            const raise = Math.min(0.3, this.consecutiveLowGrowthWindows * 0.1);
            this.dynamicCompactionMinTokens = Math.round(baseMin * (1 + raise));
        } else {
            // Normal: restore baseline
            this.dynamicCompactionMinTokens = baseMin;
        }

        // ── Adjust recentMessageWindow ──
        const baseWindow = this.budget.recentMessageWindow;
        const adaptiveWindowMax = this.budget.adaptiveRecentWindowMax ?? 20;
        if (followUpCount / deltas.length > 0.8) {
            this.dynamicRecentWindow = Math.min(adaptiveWindowMax, Math.round(baseWindow * 2));
        } else if (followUpCount / deltas.length > 0.6) {
            this.dynamicRecentWindow = Math.min(adaptiveWindowMax, Math.round(baseWindow * 1.5));
        } else if (followUpCount / deltas.length < 0.3 && this.dynamicRecentWindow > baseWindow) {
            // Low follow-up ratio: shrink window back toward baseline
            this.dynamicRecentWindow = Math.max(baseWindow, this.dynamicRecentWindow - 1);
        } else {
            this.dynamicRecentWindow = baseWindow;
        }
    }

    /** Effective compactionMinTokens considering adaptive tuning */
    private get effectiveCompactionMinTokens(): number {
        return this.adaptiveEnabled ? this.dynamicCompactionMinTokens : this.budget.compactionMinTokens;
    }

    /** Effective recentMessageWindow considering adaptive tuning */
    private get effectiveRecentWindow(): number {
        return this.adaptiveEnabled ? this.dynamicRecentWindow : this.budget.recentMessageWindow;
    }

    precomputeCompaction(messages: AgentMessage[]): void { this.compactionPrecompute.maybeSchedule({ messages, summarizer: this.summarizer, effectiveMinTokens: this.effectiveCompactionMinTokens, maxHistoryTokens: this.budget.maxHistoryTokens, messageThreshold: this.compactionThreshold, split: value => this.splitMessagesForCompaction(value), estimate: value => this.estimateMessages(value) }); }

    async prepareHistory(messages: AgentMessage[], sessionId?: string, currentUserMessageId?: string): Promise<{ messages: AgentMessage[]; report: ContextPreparationReport }> {
        const beforeMessageCount = messages.length;
        const beforeTokens = this.estimateMessages(messages);
        const compactionTriggered = this.shouldCompact(messages) && this.hasCompactableHistory(messages, currentUserMessageId);
        const signals = compactionTriggered ? this.analyzeCompactionSignals(messages) : undefined;
        const level: CompactionLevel = compactionTriggered
            ? this.selectCompactionLevel(beforeTokens, signals)
            : 'light';

        if (compactionTriggered && this.compactionHookRunner) {
            await this.compactionHookRunner('beforeCompaction', {
                phase: 'before', sessionId, level, beforeMessageCount, beforeTokens
            });
        }

        const prepared = await this.prepareHistoryCore(messages, sessionId, beforeMessageCount, beforeTokens, compactionTriggered, level, currentUserMessageId);
        prepared.messages = this.repairToolPairing(prepared.messages);
        if (compactionTriggered && this.compactionHookRunner) {
            const summary = this.extractCompactionSummary(prepared.messages);
            await this.compactionHookRunner('afterCompaction', {
                phase: 'after',
                sessionId,
                level,
                beforeMessageCount,
                beforeTokens,
                afterMessageCount: prepared.report.afterMessageCount,
                afterTokens: prepared.report.afterTokens,
                droppedMessageCount: Math.max(0, beforeMessageCount - prepared.report.afterMessageCount),
                ...(summary ? { summary, summaryQuality: scoreSummaryQuality(summary).total } : {}),
                report: prepared.report
            });
        }
        return prepared;
    }

    /**
     * Force a compaction of the given conversation right now, bypassing the
     * auto-compaction threshold check. Backs the manual `/compact` command so
     * the user can proactively slim the session context. Reuses the same
     * compaction pipeline (prepareHistoryCore) as the automatic overflow path.
     */
    async compactNow(messages: AgentMessage[], sessionId?: string): Promise<{ messages: AgentMessage[]; report: ContextPreparationReport }> {
        const beforeMessageCount = messages.length;
        const beforeTokens = this.estimateMessages(messages);
        const compactionTriggered = true;
        const signals = this.analyzeCompactionSignals(messages);
        const level: CompactionLevel = this.selectCompactionLevel(beforeTokens, signals);

        if (this.compactionHookRunner) {
            await this.compactionHookRunner('beforeCompaction', {
                phase: 'before', sessionId, level, beforeMessageCount, beforeTokens
            });
        }

        const prepared = await this.prepareHistoryCore(messages, sessionId, beforeMessageCount, beforeTokens, compactionTriggered, level);
        prepared.messages = this.repairToolPairing(prepared.messages);

        if (this.compactionHookRunner) {
            const summary = this.extractCompactionSummary(prepared.messages);
            await this.compactionHookRunner('afterCompaction', {
                phase: 'after',
                sessionId,
                level,
                beforeMessageCount,
                beforeTokens,
                afterMessageCount: prepared.report.afterMessageCount,
                afterTokens: prepared.report.afterTokens,
                droppedMessageCount: Math.max(0, beforeMessageCount - prepared.report.afterMessageCount),
                ...(summary ? { summary, summaryQuality: scoreSummaryQuality(summary).total } : {}),
                report: prepared.report
            });
        }
        return prepared;
    }

    private async prepareHistoryCore(messages: AgentMessage[], sessionId: string | undefined, beforeMessageCount: number, beforeTokens: number, compactionTriggered: boolean, level: CompactionLevel, currentUserMessageId?: string): Promise<{ messages: AgentMessage[]; report: ContextPreparationReport }> {

        // compact tool message outputs across all levels (pre-level check)
        const toolPrepared = this.compactToolMessagesForContext(messages, currentUserMessageId);
        const workingMessages = toolPrepared.messages;

        // Record token growth for adaptive budget (affects next call)
        if (this.adaptiveEnabled) {
            this.recordTokenGrowth(beforeTokens, beforeMessageCount);
            this.adjustBudget();
        }

        if (level === 'light') {
            // Even at light level, use the summarizer if configured and compaction is needed.
            // This preserves the pre-existing behavior where any compaction trigger with a
            // summarizer would go through compactHistoryWithReport.
            if (this.summarizer && compactionTriggered) {
                const prepared = await this.compactHistoryWithReport(workingMessages, beforeMessageCount, beforeTokens, toolPrepared.compactedCount, toolPrepared.recentMessageCount, level, currentUserMessageId);
                if (sessionId) {
                    this.stashOriginalMessages(sessionId, messages, level);
                }
                return this.applyCompactionReplay(messages, prepared, beforeTokens);
            }
            const prepared = this.pruneHistory(workingMessages);
            const afterTokens = this.estimateMessages(prepared);
            const savings = beforeTokens - afterTokens;
            this.cumulativeTokenSavings += Math.max(0, savings);
            const compressionRatio = afterTokens > 0
                ? Math.round((1 - afterTokens / beforeTokens) * 100)
                : 0;

            // Stash originals when pruning actually removed or compacted content
            if (sessionId && (prepared !== messages || toolPrepared.compactedCount > 0)) {
                this.stashOriginalMessages(sessionId, messages, level);
            }

            return this.applyCompactionReplay(messages, {
                messages: prepared,
                report: this.createPreparationReport({
                    strategy: prepared === messages && toolPrepared.compactedCount === 0 ? 'unchanged' : 'pruned',
                    compactionTriggered,
                    level,
                    summaryInserted: false,
                    beforeMessageCount,
                    afterMessageCount: prepared.length,
                    beforeTokens,
                    afterTokens,
                    compactedMessageCount: 0,
                    preservedAnchorCount: 0,
                    recentMessageCount: toolPrepared.recentMessageCount,
                    toolMessagesCompacted: toolPrepared.compactedCount,
                    compressionRatio,
                    cumulativeTokenSavings: this.cumulativeTokenSavings
                })
            }, beforeTokens);
        }

        // Stash originals before medium/deep compaction for detail recovery
        if (sessionId) {
            this.stashOriginalMessages(sessionId, messages, level);
        }

        return this.applyCompactionReplay(messages, await this.compactHistoryWithReport(workingMessages, beforeMessageCount, beforeTokens, toolPrepared.compactedCount, toolPrepared.recentMessageCount, level, currentUserMessageId), beforeTokens);
    }

    private extractCompactionSummary(messages: AgentMessage[]): string | undefined {
        const prefix = '[Context Summary';
        const message = messages.find(item => item.role === 'system' && String(item.content || '').startsWith(prefix));
        if (!message) {
            return undefined;
        }
        const separator = message.content.indexOf('\n');
        return (separator >= 0 ? message.content.slice(separator + 1) : message.content).trim() || undefined;
    }

    /**
     * After a compaction pass that modified history, apply compaction replay:
     * a hard overflow (beforeTokens >= maxHistoryTokens) re-appends the last
     * user message (media parts replaced with `[Attached <type>: <name>]`
     * text placeholders) so the model keeps seeing the current instruction;
     * a proactive compaction injects a synthetic "Continue if you have next
     * steps." user message so the turn keeps driving forward. The replay is
     * observable via `report.replayed` / `report.replayKind`.
     */
    private applyCompactionReplay(messages: AgentMessage[], prepared: { messages: AgentMessage[]; report: ContextPreparationReport }, beforeTokens: number): { messages: AgentMessage[]; report: ContextPreparationReport } {
        const report = prepared.report;
        const modified = report.strategy !== 'unchanged' || report.toolMessagesCompacted > 0;
        if (!modified || !report.compactionTriggered) {
            return prepared;
        }

        const hardOverflow = beforeTokens >= this.budget.maxHistoryTokens;
        if (hardOverflow) {
            const lastUserMessage = this.findLastUserMessage(messages);
            if (!lastUserMessage || prepared.messages.some(message => message.id === lastUserMessage.id)) {
                return prepared;
            }
            return {
                messages: [...prepared.messages, this.redactionFilter.redactMessage(this.buildUserMessageReplay(lastUserMessage))],
                report: { ...report, replayed: true, replayKind: 'last-user-message' }
            };
        }

        const tail = prepared.messages[prepared.messages.length - 1];
        if (tail?.role === 'user' && /^Continue if you have next steps[.!]?$/i.test(String(tail.content || '').trim())) {
            return prepared;
        }
        return {
            messages: [...prepared.messages, this.createContinuePromptMessage()],
            report: { ...report, replayed: true, replayKind: 'continue-prompt' }
        };
    }

    private findLastUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
        for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === 'user') {
                return messages[i];
            }
        }
        return undefined;
    }

    private buildUserMessageReplay(message: AgentMessage): AgentMessage {
        const text = getAgentMessageText(message);
        const placeholders = getAgentMessageImageParts(message).map(part => {
            const name = part.name?.trim();
            return name ? `[Attached image: ${name}]` : '[Attached image]';
        });
        const content = [text, ...placeholders].filter(Boolean).join('\n');
        return {
            id: `replay-${message.id}`,
            role: 'user',
            content: content || '[Attached media]',
            createdAt: Date.now(),
            metadata: { ...(message.metadata ?? {}), replay: 'last-user-message' }
        };
    }

    private createContinuePromptMessage(): AgentMessage {
        return {
            id: `replay-continue-${Date.now()}`,
            role: 'user',
            content: 'Continue if you have next steps.',
            createdAt: Date.now(),
            metadata: { replay: 'continue-prompt' }
        };
    }

    async compactHistory(messages: AgentMessage[]): Promise<AgentMessage[]> {
        const prepared = await this.prepareHistory(messages);
        return prepared.messages;
    }

    private splitMessagesForCompaction(messages: AgentMessage[], currentUserMessageId?: string): {
        systemMessages: AgentMessage[];
        oldMessages: AgentMessage[];
        recentMessages: AgentMessage[];
    } {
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

        const recentCount = Math.max(1, this.effectiveRecentWindow);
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

            const assistantIndex = this.findAssistantForToolCall(conversation, cursor - 1, message.toolCallId);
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

    private async compactHistoryWithReport(messages: AgentMessage[], beforeMessageCount: number, beforeTokens: number, toolMessagesCompacted: number, preparedRecentMessageCount: number, level: CompactionLevel, currentUserMessageId?: string): Promise<{ messages: AgentMessage[]; report: ContextPreparationReport }> {
        const buildReport = (overrides: Partial<ContextPreparationReport> & { afterTokens: number; strategy: ContextPreparationReport['strategy']; compactedMessageCount: number; preservedAnchorCount: number; afterMessageCount: number }): ContextPreparationReport => {
            const afterTokens = overrides.afterTokens;
            const savings = beforeTokens - afterTokens;
            this.cumulativeTokenSavings += Math.max(0, savings);
            const compressionRatio = beforeTokens > 0
                ? Math.round((1 - Math.min(afterTokens, beforeTokens) / beforeTokens) * 100)
                : 0;
            return this.createPreparationReport({
                strategy: overrides.strategy,
                compactionTriggered: true,
                level,
                summaryInserted: overrides.summaryInserted ?? false,
                beforeMessageCount,
                afterMessageCount: overrides.afterMessageCount,
                beforeTokens,
                afterTokens,
                compactedMessageCount: overrides.compactedMessageCount,
                preservedAnchorCount: overrides.preservedAnchorCount,
                recentMessageCount: preparedRecentMessageCount,
                toolMessagesCompacted,
                compressionRatio,
                cumulativeTokenSavings: this.cumulativeTokenSavings
            });
        };

        if (!this.summarizer && !this.nativeCompaction) {
            return {
                messages,
                report: buildReport({
                    strategy: 'unchanged',
                    afterMessageCount: messages.length,
                    afterTokens: beforeTokens,
                    compactedMessageCount: 0,
                    preservedAnchorCount: 0,
                    summaryInserted: false
                })
            };
        }

        const { systemMessages, oldMessages, recentMessages } = this.splitMessagesForCompaction(messages, currentUserMessageId);
        if (oldMessages.length === 0) {
            return {
                messages,
                report: buildReport({
                    strategy: 'unchanged',
                    afterMessageCount: messages.length,
                    afterTokens: beforeTokens,
                    compactedMessageCount: 0,
                    preservedAnchorCount: 0,
                    summaryInserted: false
                })
            };
        }

        const oldTokens = this.estimateMessages(oldMessages);
        const minOldSectionTokens = Math.min(200, Math.max(60, Math.floor(this.budget.compactionMinTokens / 2)));
        if (oldTokens <= minOldSectionTokens) {
            return {
                messages,
                report: buildReport({
                    strategy: 'unchanged',
                    afterMessageCount: messages.length,
                    afterTokens: beforeTokens,
                    compactedMessageCount: oldMessages.length,
                    preservedAnchorCount: 0,
                    summaryInserted: false
                })
            };
        }

        try {
            const minimalAnchors = level === 'deep';
            const preservedAnchors = this.resolveCompactionAnchors(oldMessages, recentMessages, minimalAnchors);
            const summary = this.nativeCompaction
                ? (await this.nativeCompaction.compact(oldMessages, { level, maxTokens: this.budget.maxHistoryTokens })).summary
                : await this.compactionPrecompute.summary(oldMessages, this.summarizer!);
            if (!summary?.trim()) {
                const prepared = this.pruneHistory(messages);
                return {
                    messages: prepared,
                    report: buildReport({
                        strategy: prepared === messages ? 'unchanged' : 'pruned',
                        afterMessageCount: prepared.length,
                        afterTokens: this.estimateMessages(prepared),
                        compactedMessageCount: oldMessages.length,
                        preservedAnchorCount: preservedAnchors.length,
                        summaryInserted: false
                    })
                };
            }

            const oldStartIdx = messages.length - recentMessages.length - oldMessages.length;
            const summaryMeta: CompactionSummaryMetadata = {
                paragraphIndex: Array.from({ length: oldMessages.length }, (_, i) => oldStartIdx + i),
                evidenceRefs: this.extractEvidenceRefs(oldMessages)
            };
            const summaryMessage: AgentMessage = {
                id: `compact-${Date.now()}`,
                role: 'system',
                content: `[Context Summary — compressed ${oldMessages.length} messages]\n${summary}`,
                createdAt: Date.now(),
                metadata: { compactionSummary: summaryMeta }
            };

            const compacted = [...systemMessages, summaryMessage, ...preservedAnchors, ...recentMessages];
            // For deep level, apply additional pruning if still over budget
            const afterCompactTokens = this.estimateMessages(compacted);
            const prepared = afterCompactTokens <= this.budget.maxHistoryTokens
                ? compacted
                : level === 'deep'
                    ? this.aggressivePrune(compacted)
                    : this.pruneHistory(compacted);
            return {
                messages: prepared,
                report: buildReport({
                    strategy: 'compacted',
                    afterMessageCount: prepared.length,
                    afterTokens: this.estimateMessages(prepared),
                    compactedMessageCount: oldMessages.length,
                    preservedAnchorCount: preservedAnchors.length,
                    summaryInserted: true
                })
            };
        } catch {
            const prepared = this.pruneHistory(messages);
            return {
                messages: prepared,
                report: buildReport({
                    strategy: prepared === messages ? 'unchanged' : 'pruned',
                    afterMessageCount: prepared.length,
                    afterTokens: this.estimateMessages(prepared),
                    compactedMessageCount: oldMessages.length,
                    preservedAnchorCount: 0,
                    summaryInserted: false
                })
            };
        }
    }

    pruneHistory(messages: AgentMessage[]): AgentMessage[] {
        if (this.estimateMessages(messages) <= this.budget.maxHistoryTokens) {
            return messages;
        }

        let pruned = messages.map(msg => {
            if (msg.role === 'tool' && msg.content.length > this.budget.maxToolResults) {
                return { ...msg, content: this.buildCompactedToolContent(msg) };
            }
            return msg;
        });

        if (this.estimateMessages(pruned) <= this.budget.maxHistoryTokens) {
            return pruned;
        }

        // compute a budget-aware recent window instead of a fixed 20-message tail
        const recentTargetMessages = Math.max(4, Math.floor(this.budget.maxHistoryTokens / 200));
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
            return this.sliceRetainingToolRounds(messages, messages.length - Math.min(10, messages.length));
        }

        if (this.estimateMessages(kept) <= this.budget.maxHistoryTokens) {
            return kept;
        }

        return this.sliceRetainingToolRounds(kept, kept.length - Math.max(8, Math.floor(this.budget.maxHistoryTokens / 100)));
    }

    private repairToolPairing(messages: AgentMessage[]): AgentMessage[] {
        return repairToolPairing(messages);
    }

    // Align a tail window start to tool-round boundaries so pairing is preserved.
    private sliceRetainingToolRounds(messages: AgentMessage[], start: number): AgentMessage[] {
        return sliceRetainingToolRounds(messages, start);
    }

    /**
     * Aggressive pruning for deep compaction level — reduces message count more
     * aggressively by keeping only the absolute minimum: system messages, the
     * most recent messages, and critical anchors.
     */
    private aggressivePrune(messages: AgentMessage[]): AgentMessage[] {
        const { systemMessages, oldMessages, recentMessages } = this.splitMessagesForCompaction(messages);
        if (oldMessages.length === 0) {
            return messages;
        }
        // For deep level, keep only system + first substantive user anchor + recent
        const anchors = this.resolveCompactionAnchors(oldMessages, recentMessages, true);
        const minimal = [...systemMessages, ...anchors, ...recentMessages];
        if (this.estimateMessages(minimal) <= this.budget.maxHistoryTokens) {
            return minimal;
        }
        // If still over budget, fall back to prune with a tighter limit
        return recentMessages.slice(-Math.max(4, Math.floor(this.budget.maxHistoryTokens / 200)));
    }

    trimMemory<T extends { value?: string }>(records: T[]): T[] {
        if (records.length <= this.budget.maxMemoryRecords) return records;
        return records.slice(-this.budget.maxMemoryRecords);
    }

    private resolveCompactionAnchors(oldMessages: AgentMessage[], recentMessages: AgentMessage[], minimal = false): AgentMessage[] {
        const recentIds = new Set(recentMessages.map(message => message.id));
        const pinnedIds = new Set<string>();
        const anchors: AgentMessage[] = [];

        const firstSubstantiveUser = this.findFirstSubstantiveUserMessage(oldMessages);
        if (firstSubstantiveUser && !recentIds.has(firstSubstantiveUser.id)) {
            pinnedIds.add(firstSubstantiveUser.id);
            anchors.push(firstSubstantiveUser);
        }

        if (!minimal) {
            const latestSubstantiveUser = this.findLatestSubstantiveUserMessage(oldMessages);
            if (latestSubstantiveUser && !recentIds.has(latestSubstantiveUser.id) && !pinnedIds.has(latestSubstantiveUser.id)) {
                pinnedIds.add(latestSubstantiveUser.id);
                anchors.push(latestSubstantiveUser);
            }
        }

        const latestErrorContext = this.findLatestErrorContextMessage(oldMessages, pinnedIds);
        if (latestErrorContext && !recentIds.has(latestErrorContext.id) && !pinnedIds.has(latestErrorContext.id)) {
            pinnedIds.add(latestErrorContext.id);
            anchors.push(latestErrorContext);
        }

        if (!minimal) {
            const latestToolState = this.findLatestToolStateMessage(oldMessages, pinnedIds);
            if (latestToolState && !recentIds.has(latestToolState.id) && !pinnedIds.has(latestToolState.id)) {
                pinnedIds.add(latestToolState.id);
                anchors.push(latestToolState);
            }
        }

        // An anchored tool result is only valid together with the assistant call that
        // issued it and all sibling results; otherwise the transcript has a tool call
        // without its output (providers reject it).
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

    private findFirstSubstantiveUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
        return findFirstSubstantiveUserMessage(messages);
    }

    private findLatestSubstantiveUserMessage(messages: AgentMessage[]): AgentMessage | undefined {
        return findLatestSubstantiveUserMessage(messages);
    }

    private findLatestErrorContextMessage(messages: AgentMessage[], excludedIds?: Set<string>): AgentMessage | undefined {
        return findLatestErrorContextMessage(messages, excludedIds);
    }

    private isSubstantiveUserMessage(content: string | undefined): boolean {
        return isSubstantiveUserMessage(content);
    }

    private isErrorContextMessage(message: AgentMessage): boolean {
        return isErrorContextMessage(message);
    }

    private findLatestToolStateMessage(messages: AgentMessage[], excludedIds?: Set<string>): AgentMessage | undefined {
        return findLatestToolStateMessage(messages, excludedIds);
    }

    private isStatefulToolMessage(message: AgentMessage): boolean {
        return isStatefulToolMessage(message);
    }

    private extractEvidenceRefs(messages: AgentMessage[]): CompactionSummaryMetadata['evidenceRefs'] {
        const refs: CompactionSummaryMetadata['evidenceRefs'] = [];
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

    private buildCompactedToolContent(message: AgentMessage): string {
        return buildCompactedToolContent(message, this.budget);
    }

    private compactToolMessagesForContext(messages: AgentMessage[], currentUserMessageId?: string): {
        messages: AgentMessage[];
        compactedCount: number;
        recentMessageCount: number;
    } {
        const { systemMessages, oldMessages, recentMessages } = this.splitMessagesForCompaction(messages, currentUserMessageId);
        // Protect stateful/error tool messages in the old section from content compaction,
        // so resolveCompactionAnchors can still detect them as anchors during summarization.
        // Only protect messages where statefulness is content-derived (no receipt/error metadata),
        // because metadata-based statefulness survives content compaction.
        const protectedIds = new Set<string>();
        for (const msg of oldMessages) {
            const hasMetadataIndicator = !!(msg.metadata?.receipt?.outputSummary || msg.metadata?.receipt?.error || msg.metadata?.error);
            if (!hasMetadataIndicator && (this.isStatefulToolMessage(msg) || this.isErrorContextMessage(msg))) {
                protectedIds.add(msg.id);
            }
        }
        const oldPrepared = this.compactToolMessages(oldMessages, 'summary-preferred', protectedIds);
        const recentPrepared = this.compactToolMessages(recentMessages, 'oversized-only');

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

    private compactToolMessages(messages: AgentMessage[], mode: 'summary-preferred' | 'oversized-only' | 'recent-light', protectedIds?: Set<string>): {
        messages: AgentMessage[];
        compactedCount: number;
    } {
        let compactedCount = 0;
        const prepared = messages.map(message => {
            const compacted = this.compactToolMessage(message, mode, protectedIds);
            if (compacted !== message) {
                compactedCount++;
            }
            return compacted;
        });

        return { messages: compactedCount ? prepared : messages, compactedCount };
    }

    private compactToolMessage(message: AgentMessage, mode: 'summary-preferred' | 'oversized-only' | 'recent-light', protectedIds?: Set<string>): AgentMessage {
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

        const compactedContent = this.buildCompactedToolContent(message);
        if (!compactedContent || compactedContent === content) {
            return message;
        }

        const contentLength = content.length;
        const compactedLength = compactedContent.length;
        const hasReceiptSummary = !!String(message.metadata?.receipt?.outputSummary || '').trim();
        const hasStructuredSummary = compactedContent.startsWith('[summary]') || compactedContent.startsWith('{');
        const sizableReduction = compactedLength + 24 < contentLength;

        const shouldCompact = mode === 'oversized-only'
            ? contentLength > this.budget.maxToolResults
            : mode === 'recent-light'
                ? contentLength > this.budget.maxToolResults || ((hasReceiptSummary || hasStructuredSummary) && contentLength > Math.max(400, Math.floor(this.budget.maxToolResults / 4)) && sizableReduction)
                : contentLength > 180 || ((hasReceiptSummary || hasStructuredSummary) && sizableReduction);

        if (!shouldCompact) {
            return message;
        }

        return {
            ...message,
            content: compactedContent
        };
    }

    private findAssistantForToolCall(messages: AgentMessage[], fromIndex: number, toolCallId: string): number {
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

    // ── Cross-session experience synthesis ──────────────────────────────────

    /**
     * Returns session IDs that have stashed original content available for
     * cross-session pattern extraction.
     */
    listCompactedSessions(): string[] {
        this.purgeExpiredStash();
        return [...this.originalMessageStore.keys()];
    }

    getRecoverableSessions(): Array<{ sessionId: string; timestamp: number; level: CompactionLevel; messageCount: number }> {
        this.purgeExpiredStash();
        const result: Array<{ sessionId: string; timestamp: number; level: CompactionLevel; messageCount: number }> = [];
        for (const [sessionId, stash] of this.originalMessageStore) {
            result.push({
                sessionId,
                timestamp: stash.timestamp,
                level: stash.level,
                messageCount: stash.messages.length
            });
        }
        return result;
    }

    /**
     * Extract patterns from a single session's stashed messages.
     */
    extractSessionPatterns(sessionId: string): ExtractedPattern[] {
        return this.experiences.extractSessionPatterns(sessionId);
    }

    /**
     * Synthesize cross-session patterns from stashed compaction history.
     */
    synthesizeExperiences(options?: SynthesisOptions): SynthesisReport {
        return this.experiences.synthesizeExperiences(options);
    }

    async persistExperiences(report: SynthesisReport, store: MemoryStore, options?: PersistOptions): Promise<number> {
        return this.experiences.persistExperiences(report, store, options);
    }

    async retrieveExperiences(store: MemoryStore, options?: RetrieveOptions): Promise<ExtractedPattern[]> {
        return this.experiences.retrieveExperiences(store, options);
    }

    /**
     * Retrieve experiences from a MemoryStore and wrap each as an AgentMemoryRecord.
     */
    async loadExperienceMemory(store: MemoryStore, options?: RetrieveOptions): Promise<import('../memory/MemoryStore').AgentMemoryRecord[]> {
        return this.experiences.loadExperienceMemory(store, options);
    }

    autoSynthesizeExperiences(store: MemoryStore): SynthesisReport {
        return this.experiences.autoSynthesizeExperiences(store);
    }

    private createPreparationReport(report: Omit<ContextPreparationReport, 'prunedMessageCount' | 'replayed' | 'retentionRate'>): ContextPreparationReport {
        const retentionRate = report.beforeTokens > 0
            ? Math.round((report.afterTokens / report.beforeTokens) * 100)
            : 100;
        return {
            ...report,
            replayed: false,
            retentionRate,
            prunedMessageCount: Math.max(0, report.beforeMessageCount - report.afterMessageCount)
        };
    }
}
