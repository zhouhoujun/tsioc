import { AgentMessage } from '../runtime/AgentMessage';
import { FOLLOW_UP_ONLY_MESSAGE_RE } from './CompactionMessagePolicy';
import type { MemoryStore } from '../memory/MemoryStore';
import type { CompactionLevel } from './AgentContextManager';

export interface StashedContext {
    messages: AgentMessage[];
    timestamp: number;
    level: CompactionLevel;
}

/**
 * A pattern extracted from one or more sessions during cross-session experience synthesis.
 */
export interface ExtractedPattern {
    /** The semantic kind of pattern. */
    type: 'goal' | 'error' | 'tool_pattern' | 'preference' | 'workflow';
    /** Human-readable description of the pattern. */
    content: string;
    /** Session IDs where this pattern was observed. */
    sourceSessionIds: string[];
    /** Confidence score 0-1 based on frequency and consistency. */
    confidence: number;
    /** Timestamp of first observation. */
    firstObserved: number;
    /** Timestamp of last observation. */
    lastObserved: number;
}

/**
 * Options for the `synthesizeExperiences` call.
 */
export interface SynthesisOptions {
    /** Restrict synthesis to specific session IDs (default: all compacted sessions). */
    sessionIds?: string[];
    /** Maximum number of patterns to retain after deduplication (default: 50). */
    maxPatterns?: number;
}

/**
 * Outcome report from a cross-session experience synthesis pass.
 */
export interface SynthesisReport {
    /** Number of sessions examined. */
    totalSessions: number;
    /** Number of sessions that yielded one or more patterns. */
    processedSessions: number;
    /** Deduplicated and merged patterns. */
    patterns: ExtractedPattern[];
    /** Non-fatal errors encountered during synthesis. */
    errors: string[];
    /** Number of patterns actually persisted to memory store (new or updated). */
    storedRecords?: number;
}

/** Options for `persistExperiences`. */
export interface PersistOptions {
    /** Override TTL in ms for each stored record (default: no TTL / store default). */
    ttlMs?: number;
    /** Custom namespace to store records under (default: 'experience'). */
    namespace?: string;
}

/** Options for `retrieveExperiences`. */
export interface RetrieveOptions {
    /** Filter by pattern type. */
    type?: ExtractedPattern['type'];
    /** Maximum patterns to return (default: 50). */
    maxPatterns?: number;
    /** Minimum confidence to include (default: 0). */
    minConfidence?: number;
    /** Namespace to query (default: 'experience'). */
    namespace?: string;
}

const WORKFLOW_LABELS: Record<string, string> = {
    'search→read': 'Research: search then read results',
    'read→edit': 'Edit: read then modify',
    'search→read→edit': 'Find-and-fix: search, read, then edit',
    'read→edit→read': 'Read-edit-verify: read, edit, then read again',
    'exec→read→exec': 'Build-check: execute, read output, execute again',
    'read→exec': 'Inspect-execute: read code then run it',
    'search→read→read': 'Multi-source research: search then read multiple results',
    'read→think': 'Analysis: read then reason',
    'think→read': 'Plan-then-research: reason then verify',
    'search→edit': 'Quick-fix: search then edit directly',
};

const TOOL_CATEGORIES: Record<string, string> = {
    read_file: 'read', read: 'read', look_at: 'read', glob: 'read',
    read_mcp_resource: 'read', list_mcp_resources: 'read',
    edit: 'edit', edit_file: 'edit', write_file: 'edit', write: 'edit',
    ast_grep_replace: 'edit', ast_grep_search: 'edit',
    grep: 'search', search: 'search', web_search: 'search',
    websearch: 'search', grep_app_searchGitHub: 'search',
    bash: 'exec', exec: 'exec', shell_exec: 'exec',
    context7_query_docs: 'think', context7_resolve_library_id: 'think',
};

/** Access to the caller-owned stash used as the source of experience patterns. */
export interface ExperienceStashSource {
    get(sessionId: string): StashedContext | undefined;
    listSessionIds(): string[];
    purgeExpired(): void;
}

/**
 * Cross-session experience synthesis over stashed compaction history.
 *
 * The manager owns the stash; this class only derives, deduplicates and
 * persists patterns so `AgentContextManager` stays focused on context
 * preparation and compaction.
 */
export class ExperienceMemorySynthesizer {
    constructor(private readonly stash: ExperienceStashSource) { }

    /**
     * Extract patterns from a single session's stashed messages.
     * Returns an array of {@link ExtractedPattern} for goals, tool usages,
     * error contexts, and preferences found in the session log.
     */
    extractSessionPatterns(sessionId: string): ExtractedPattern[] {
        this.stash.purgeExpired();
        const record = this.stash.get(sessionId);
        if (!record) {
            return [];
        }

        const patterns: ExtractedPattern[] = [];
        const now = record.timestamp;

        // ── Session goal: first substantive user message (not follow-up) ──
        const firstUserMsg = record.messages.find(
            m => m.role === 'user' && !FOLLOW_UP_ONLY_MESSAGE_RE.test((m.content || '').trim())
        );
        if (firstUserMsg) {
            const goalText = firstUserMsg.content.slice(0, 200).replace(/\s+/g, ' ').trim();
            if (goalText) {
                patterns.push({
                    type: 'goal',
                    content: goalText,
                    sourceSessionIds: [sessionId],
                    confidence: 0.7,
                    firstObserved: firstUserMsg.createdAt || now,
                    lastObserved: firstUserMsg.createdAt || now,
                });
            }
        }

        // ── Error patterns: assistant messages that report failures ──
        const errorTerms = ['error', 'fail', 'unable', 'cannot', 'timeout', 'rejected', 'denied', 'not found', 'invalid'];
        for (const msg of record.messages) {
            if (msg.role === 'assistant' || msg.role === 'tool') {
                const lower = (msg.content || '').toLowerCase();
                const matchedTerms = errorTerms.filter(t => lower.includes(t));
                if (matchedTerms.length >= 2 && lower.length < 500) {
                    const excerpt = msg.content.slice(0, 200).replace(/\s+/g, ' ').trim();
                    if (excerpt) {
                        patterns.push({
                            type: 'error',
                            content: excerpt,
                            sourceSessionIds: [sessionId],
                            confidence: 0.5 + matchedTerms.length * 0.1,
                            firstObserved: msg.createdAt || now,
                            lastObserved: msg.createdAt || now,
                        });
                    }
                }
            }
        }

        // ── Tool usage patterns ──
        const toolCallNames = new Map<string, number>();
        for (const msg of record.messages) {
            if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
                const calls: Array<{ name?: string }> = msg.metadata.toolCalls as any;
                for (const call of calls) {
                    if (call.name) {
                        toolCallNames.set(call.name, (toolCallNames.get(call.name) || 0) + 1);
                    }
                }
            }
        }
        for (const [toolName, count] of toolCallNames) {
            if (count >= 2) {
                patterns.push({
                    type: 'tool_pattern',
                    content: `Tool "${toolName}" used ${count} times in session`,
                    sourceSessionIds: [sessionId],
                    confidence: Math.min(0.9, 0.4 + count * 0.15),
                    firstObserved: now,
                    lastObserved: now,
                });
            }
        }

        // ── Workflow patterns: detect repeated multi-step tool call sequences ──
        const sequence = this.classifyToolSequence(record.messages);
        // Count adjacent 2- and 3-step sequences
        const seqCounts = new Map<string, number>();
        for (let i = 0; i < sequence.length - 1; i++) {
            const pair = `${sequence[i]}→${sequence[i + 1]}`;
            seqCounts.set(pair, (seqCounts.get(pair) || 0) + 1);
            if (i < sequence.length - 2) {
                const triple = `${pair}→${sequence[i + 2]}`;
                seqCounts.set(triple, (seqCounts.get(triple) || 0) + 1);
            }
        }
        const seenSequences = new Set<string>();
        for (const [seq, count] of seqCounts) {
            if (count >= 2 && !seenSequences.has(seq)) {
                seenSequences.add(seq);
                const label = WORKFLOW_LABELS[seq] || `Workflow: ${seq} (×${count})`;
                patterns.push({
                    type: 'workflow',
                    content: label,
                    sourceSessionIds: [sessionId],
                    confidence: Math.min(0.9, 0.4 + count * 0.2),
                    firstObserved: now,
                    lastObserved: now,
                });
            }
        }

        // ── Preferences: reuse same heuristic as DeterministicExperienceDistiller ──
        for (const msg of record.messages) {
            if (msg.role === 'user') {
                const normalized = (msg.content || '').trim().replace(/\s+/g, ' ');
                const prefMatch = normalized.match(/^i\s+prefer\s+(.+)$/i);
                if (prefMatch) {
                    const value = prefMatch[1].replace(/[.。!！?？]+$/u, '').replace(/\s+/g, ' ').trim();
                    if (value && value.length <= 120) {
                        patterns.push({
                            type: 'preference',
                            content: value,
                            sourceSessionIds: [sessionId],
                            confidence: 0.6,
                            firstObserved: msg.createdAt || now,
                            lastObserved: msg.createdAt || now,
                        });
                    }
                }
            }
        }

        return patterns;
    }

    /**
     * Synthesize cross-session patterns from stashed compaction history.
     *
     * Scans all (or specified) sessions in the stash, extracts goals, errors,
     * tool patterns, and preferences, then deduplicates and merges patterns
     * that share the same normalized content.
     */
    synthesizeExperiences(options?: SynthesisOptions): SynthesisReport {
        const report: SynthesisReport = {
            totalSessions: 0,
            processedSessions: 0,
            patterns: [],
            errors: [],
        };

        const sessionIds = options?.sessionIds ?? this.stash.listSessionIds();
        report.totalSessions = sessionIds.length;

        const rawPatterns: ExtractedPattern[] = [];

        for (const sid of sessionIds) {
            try {
                const sessionPatterns = this.extractSessionPatterns(sid);
                if (sessionPatterns.length > 0) {
                    report.processedSessions++;
                }
                rawPatterns.push(...sessionPatterns);
            } catch (e: any) {
                report.errors.push(`Session ${sid}: ${e.message || e}`);
            }
        }

        // ── Cross-session workflow aggregation ──
        // Count adjacent tool sequences across ALL sessions to catch patterns
        // that appear once per session but persist across sessions.
        const crossSessionSeqCounts = new Map<string, { count: number; now: number }>();
        for (const sid of sessionIds) {
            const seq = this.collectToolSequence(sid);
            for (let i = 0; i < seq.length - 1; i++) {
                const pair = `${seq[i]}→${seq[i + 1]}`;
                const entry = crossSessionSeqCounts.get(pair) || { count: 0, now: 0 };
                entry.count++;
                const stamp = this.stash.get(sid)?.timestamp ?? 0;
                if (stamp > entry.now) entry.now = stamp;
                crossSessionSeqCounts.set(pair, entry);
                if (i < seq.length - 2) {
                    const triple = `${pair}→${seq[i + 2]}`;
                    const entry3 = crossSessionSeqCounts.get(triple) || { count: 0, now: 0 };
                    entry3.count++;
                    const stamp3 = this.stash.get(sid)?.timestamp ?? 0;
                    if (stamp3 > entry3.now) entry3.now = stamp3;
                    crossSessionSeqCounts.set(triple, entry3);
                }
            }
        }
        for (const [seq, info] of crossSessionSeqCounts) {
            // Only emit if not already emitted per-session (avoid duplicate dedup)
            const alreadyEmitted = rawPatterns.some(p => p.type === 'workflow' && p.content.includes(seq));
            if (!alreadyEmitted && info.count >= 2) {
                const label = WORKFLOW_LABELS[seq] || `Workflow: ${seq} (×${info.count})`;
                rawPatterns.push({
                    type: 'workflow',
                    content: label,
                    sourceSessionIds: [],
                    confidence: Math.min(0.9, 0.4 + info.count * 0.15),
                    firstObserved: info.now,
                    lastObserved: info.now,
                });
            }
        }

        // ── Deduplicate by normalised content ──
        const merged = new Map<string, ExtractedPattern>();
        for (const p of rawPatterns) {
            const normKey = p.type + '::' + p.content
                .toLowerCase()
                .replace(/[^\p{L}\p{N} ]/gu, '')
                .trim()
                .slice(0, 80);

            const existing = merged.get(normKey);
            if (existing) {
                // Merge source sessions
                for (const sid of p.sourceSessionIds) {
                    if (!existing.sourceSessionIds.includes(sid)) {
                        existing.sourceSessionIds.push(sid);
                    }
                }
                // Boost confidence based on multi-session observation
                if (existing.sourceSessionIds.length >= 2) {
                    existing.confidence = Math.min(1.0, existing.confidence + 0.1);
                }
                existing.lastObserved = Math.max(existing.lastObserved, p.lastObserved);
                existing.firstObserved = Math.min(existing.firstObserved, p.firstObserved);
            } else {
                merged.set(normKey, { ...p, sourceSessionIds: [...p.sourceSessionIds] });
            }
        }

        // Sort: confidence desc, then multi-session first, then newest first
        const sorted = [...merged.values()].sort((a, b) => {
            if (b.confidence !== a.confidence) return b.confidence - a.confidence;
            if (b.sourceSessionIds.length !== a.sourceSessionIds.length) return b.sourceSessionIds.length - a.sourceSessionIds.length;
            return b.lastObserved - a.lastObserved;
        });

        const maxPatterns = options?.maxPatterns ?? 50;
        report.patterns = sorted.slice(0, maxPatterns);

        return report;
    }

    private collectToolSequence(sessionId: string): string[] {
        const record = this.stash.get(sessionId);
        if (!record) return [];
        return this.classifyToolSequence(record.messages);
    }

    private classifyToolSequence(messages: AgentMessage[]): string[] {
        const sequence: string[] = [];
        for (const msg of messages) {
            if (msg.role === 'assistant' && msg.metadata?.toolCalls) {
                const calls: Array<{ name?: string }> = msg.metadata.toolCalls as any;
                for (const call of calls) {
                    sequence.push(TOOL_CATEGORIES[call.name || ''] || call.name || 'unknown');
                }
            }
        }
        return sequence;
    }

    async persistExperiences(report: SynthesisReport, store: MemoryStore, options?: PersistOptions): Promise<number> {
        const namespace = options?.namespace ?? 'experience';
        const existing = await store.search('experience:');
        const existingKeys = new Set(
            existing
                .filter(r => r.namespace === namespace && r.category === 'experience')
                .map(r => r.key)
        );

        let stored = 0;
        for (const pattern of report.patterns) {
            const key = `experience:${pattern.type}:${this.normaliseExperienceContent(pattern.content)}`;
            if (existingKeys.has(key)) continue;

            const record: import('../memory/MemoryStore').AgentMemoryRecord = {
                id: `exp_${key.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60)}_${Date.now()}`,
                key,
                value: pattern.content,
                scope: 'global',
                namespace,
                category: 'experience',
                metadata: {
                    type: pattern.type,
                    confidence: pattern.confidence,
                    sourceSessionIds: pattern.sourceSessionIds,
                    firstObserved: pattern.firstObserved,
                    lastObserved: pattern.lastObserved,
                },
                createdAt: Date.now(),
            };
            await store.put(record);
            stored++;
        }

        report.storedRecords = stored;
        return stored;
    }

    async retrieveExperiences(store: MemoryStore, options?: RetrieveOptions): Promise<ExtractedPattern[]> {
        const namespace = options?.namespace ?? 'experience';
        const records = await store.search('experience:');
        const patterns: ExtractedPattern[] = [];

        for (const record of records) {
            if (record.namespace !== namespace) continue;
            if (record.category !== 'experience') continue;
            if (options?.type && record.metadata?.type !== options.type) continue;

            const confidence = record.metadata?.confidence ?? 0.5;
            if (options?.minConfidence != null && confidence < options.minConfidence) continue;

            patterns.push({
                type: (record.metadata?.type as ExtractedPattern['type']) ?? 'preference',
                content: record.value,
                sourceSessionIds: (record.metadata?.sourceSessionIds as string[]) ?? [],
                confidence,
                firstObserved: record.metadata?.firstObserved ?? record.createdAt,
                lastObserved: record.metadata?.lastObserved ?? record.createdAt,
            });
        }

        const maxPatterns = options?.maxPatterns ?? 50;
        return patterns.slice(0, maxPatterns);
    }

    /**
     * Retrieve experiences from a MemoryStore and wrap each as an AgentMemoryRecord.
     * Useful for injecting cross-session patterns into context assembly alongside
     * regular memory records (e.g. in DefaultAgentRuntime.buildModelRequest).
     *
     * Each record uses:
     *  - key: `experience:<type>`
     *  - value: the pattern content with confidence annotation
     *  - scope: 'global', category: 'experience'
     */
    async loadExperienceMemory(store: MemoryStore, options?: RetrieveOptions): Promise<import('../memory/MemoryStore').AgentMemoryRecord[]> {
        const patterns = await this.retrieveExperiences(store, options);
        return patterns.map((p, i) => ({
            id: `exp_${p.type}_${i}`,
            key: `experience:${p.type}`,
            value: `${p.content} [confidence: ${Math.round(p.confidence * 100)}%]`,
            scope: 'global' as const,
            category: 'experience' as const,
            namespace: options?.namespace ?? 'experience',
            metadata: { ...p },
            createdAt: Date.now(),
        }));
    }

    autoSynthesizeExperiences(store: MemoryStore): SynthesisReport {
        const sessionIds = this.stash.listSessionIds();
        if (sessionIds.length === 0) {
            const empty: SynthesisReport = { totalSessions: 0, processedSessions: 0, patterns: [], errors: [], storedRecords: 0 };
            return empty;
        }
        const report = this.synthesizeExperiences({ sessionIds });
        if (report.patterns.length > 0) {
            // fire-and-forget persist — errors must not block the turn
            this.persistExperiences(report, store).catch(() => { });
        }
        return report;
    }

    private normaliseExperienceContent(content: string): string {
        return content
            .toLowerCase()
            .replace(/[^\p{L}\p{N} ]/gu, '')
            .trim()
            .slice(0, 80)
            .replace(/\s+/g, '_');
    }
}
