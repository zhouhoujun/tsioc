import { NextRunCalculator } from './NextRunCalculator';
import type { ScheduledAgentTask } from './ScheduledAgentTask';
import { defaultAgentOptions, type AgentOptions } from '../options';

/** Schedule-shape predicates shared by the interval scheduler. */
export function shouldRepeatScheduledTask(task: ScheduledAgentTask): boolean {
    return task.scheduleType === 'interval' || task.scheduleType === 'cron'
        || !!(task.intervalMs && task.intervalMs > 0) || !!task.cronExpr;
}

export function shouldRetryScheduledTask(task: ScheduledAgentTask, options?: AgentOptions): boolean {
    if (!shouldRepeatScheduledTask(task)) {
        return false;
    }
    const maxAttempts = task.maxAttempts ?? options?.scheduler?.defaultMaxAttempts ?? defaultAgentOptions.scheduler?.defaultMaxAttempts ?? 3;
    return (task.failureCount ?? 0) < maxAttempts;
}

export function schedulerEnabled(options?: AgentOptions): boolean {
    return options?.scheduler?.enabled !== false;
}

export function detectScheduleType(task: ScheduledAgentTask): ScheduledAgentTask['scheduleType'] {
    if (task.cronExpr) {
        return 'cron';
    }
    if (task.intervalMs && task.intervalMs > 0) {
        return 'interval';
    }
    return 'once';
}

export function validateSchedule(task: ScheduledAgentTask): void {
    if (task.cronExpr && task.intervalMs && task.intervalMs > 0) {
        throw new Error('Scheduled task cannot define both cronExpr and intervalMs.');
    }
    if (task.scheduleType && task.scheduleType !== detectScheduleType(task)) {
        throw new Error(`Scheduled task scheduleType '${task.scheduleType}' does not match its timing fields.`);
    }
    if (!task.cronExpr && (!task.intervalMs || task.intervalMs <= 0) && task.runAt == null) {
        throw new Error('Scheduled task must define runAt, intervalMs, or cronExpr.');
    }
}

export function resolveInitialNextRun(task: ScheduledAgentTask, now: number): number | undefined {
    if (task.cronExpr) {
        return NextRunCalculator.nextCronRun(task.cronExpr, now);
    }
    if (task.intervalMs && task.intervalMs > 0) {
        return task.runAt ?? now;
    }
    return task.runAt ?? now;
}

export function resolveNextRun(task: ScheduledAgentTask, now: number): number | undefined {
    return NextRunCalculator.nextRun(task, now);
}
