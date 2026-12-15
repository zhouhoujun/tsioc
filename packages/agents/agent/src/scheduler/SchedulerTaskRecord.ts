import type { ScheduledAgentTask } from './ScheduledAgentTask';

/** Map a persisted scheduler row back to the runtime task shape. */
export function scheduledTaskFromRecord(record: any): ScheduledAgentTask {
    return {
        id: record.id,
        sessionId: record.sessionId,
        name: typeof record.name === 'string' && record.name.trim() ? record.name : undefined,
        prompt: record.prompt,
        runAt: record.runAt == null ? undefined : Number(record.runAt),
        intervalMs: record.intervalMs == null ? undefined : Number(record.intervalMs),
        cronExpr: record.cronExpr ?? undefined,
        scheduleType: (record.scheduleType as any) ?? undefined,
        cancelled: !!record.cancelled,
        paused: !!record.paused,
        running: !!record.running,
        createdAt: record.createdAt == null ? undefined : Number(record.createdAt),
        updatedAt: record.updatedAt == null ? undefined : Number(record.updatedAt),
        lastRunAt: record.lastRunAt == null ? undefined : Number(record.lastRunAt),
        nextRunAt: record.nextRunAt == null ? undefined : Number(record.nextRunAt),
        runCount: record.runCount == null ? 0 : Number(record.runCount),
        failureCount: record.failureCount == null ? 0 : Number(record.failureCount),
        lastError: record.lastError ?? undefined,
        maxAttempts: record.maxAttempts == null ? undefined : Number(record.maxAttempts),
        retryBackoffMs: record.retryBackoffMs == null ? undefined : Number(record.retryBackoffMs),
        retryBackoffMultiplier: record.retryBackoffMultiplier == null ? undefined : Number(record.retryBackoffMultiplier),
        manualRecoveryRequired: !!record.manualRecoveryRequired,
        alertOnFailure: !!record.alertOnFailure
    };
}
