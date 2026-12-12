import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { ApplicationContext, Runner, Shutdown } from '@tsdi/core';
import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentScheduler } from './AgentScheduler';
import { ScheduledAgentTask } from './ScheduledAgentTask';
import { NextRunCalculator } from './NextRunCalculator';
import { AgentRuntime } from '../runtime/AgentRuntime';
import { AgentErrorEvent, AgentTaskScheduledEvent } from '../runtime/AgentEvents';
import { AGENT_OPTIONS } from '../tokens';
import { AgentOptions, defaultAgentOptions } from '../options';
import { AgentScheduledTaskEntity } from '../memory/entities';
import { AgentClock, AGENT_CLOCK } from '../runtime/Clock';

@Injectable()
export class IntervalAgentScheduler extends AgentScheduler {
    private tasks = new Map<string, ScheduledAgentTask>();
    private timers = new Map<string, ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>>();
    private inFlight = new Map<string, Promise<void>>();
    private stopping = false;

    constructor(
        private runtime: AgentRuntime,
        @Inject(ApplicationContext) private app: ApplicationContext,
        @Inject(AGENT_OPTIONS, { defaultValue: defaultAgentOptions }) private options: AgentOptions = defaultAgentOptions,
        @Inject(TypeormAdapter) private adapter: TypeormAdapter,
        @Optional() @Inject(AGENT_CLOCK, { defaultValue: null }) private clock?: AgentClock
    ) {
        super();
        // options 显式传 null 时（如单元测试）穿透类属性默认值，
        // isEnabled()/stop()/shouldRetryTask() 里的 this.options.scheduler?. 会崩溃，统一归一化。
        this.options = this.options ?? defaultAgentOptions;
    }

    private now(): number {
        return this.clock?.now() ?? Date.now();
    }

    @Runner()
    async start(): Promise<void> {
        this.stopping = false;
        if (!this.isEnabled()) {
            return;
        }
        await this.ensureAdapter();
        const persisted = await this.loadPersistedTasks();
        for (const task of persisted) {
            this.tasks.set(task.id, task);
            this.armTimer(task);
        }
    }

    @Shutdown()
    async stop(): Promise<void> {
        this.stopping = true;
        this.timers.forEach(timer => clearTimeout(timer as ReturnType<typeof setTimeout>));
        this.timers.forEach(timer => clearInterval(timer as ReturnType<typeof setInterval>));
        this.timers.clear();
        const pending = Array.from(this.inFlight.values());
        if (pending.length) {
            const timeoutMs = Math.max(this.options.scheduler?.shutdownTimeoutMs ?? 10000, 0);
            await Promise.race([
                Promise.allSettled(pending),
                new Promise(resolve => setTimeout(resolve, timeoutMs))
            ]);
        }
        this.tasks.clear();
        this.inFlight.clear();
    }

    async schedule(task: ScheduledAgentTask): Promise<ScheduledAgentTask> {
        if (!this.isEnabled()) {
            throw new Error('Agent scheduler is disabled.');
        }
        const normalized = this.normalizeTask(task);
        this.tasks.set(normalized.id, normalized);
        await this.persistTask(normalized);
        await this.app.publishEvent(new AgentTaskScheduledEvent(this, normalized));
        this.armTimer(normalized);
        return normalized;
    }

    async runNow(taskId: string): Promise<ScheduledAgentTask | undefined> {
        if (!this.isEnabled()) {
            return undefined;
        }
        const task = this.tasks.get(taskId) ?? await this.findPersistedTask(taskId);
        if (!task || task.cancelled || task.paused || task.running) {
            return undefined;
        }
        await this.execute(task, { manual: true });
        return this.tasks.get(taskId) ?? task;
    }

    async cancel(taskId: string): Promise<void> {
        const timer = this.timers.get(taskId);
        if (timer) {
            clearTimeout(timer as ReturnType<typeof setTimeout>);
            clearInterval(timer as ReturnType<typeof setInterval>);
        }
        this.timers.delete(taskId);

        const task = this.tasks.get(taskId);
        if (!task) {
            await this.deleteTask(taskId);
            return;
        }

        const cancelledTask: ScheduledAgentTask = {
            ...task,
            cancelled: true,
            running: false,
            updatedAt: this.now()
        };

        if (this.shouldRepeat(cancelledTask)) {
            this.tasks.set(taskId, cancelledTask);
            await this.persistTask(cancelledTask);
            return;
        }

        this.tasks.delete(taskId);
        await this.deleteTask(taskId);
    }

    getTasks(): ScheduledAgentTask[] {
        if (!this.isEnabled()) {
            return [];
        }
        return Array.from(this.tasks.values()).filter(task => !task.cancelled);
    }

    getTask(taskId: string): ScheduledAgentTask | undefined {
        if (!this.isEnabled()) {
            return undefined;
        }
        const task = this.tasks.get(taskId);
        return task && !task.cancelled ? { ...task } : undefined;
    }

    async pause(taskId: string): Promise<ScheduledAgentTask | undefined> {
        const task = this.tasks.get(taskId);
        if (!task || task.cancelled) {
            return undefined;
        }
        const pausedTask: ScheduledAgentTask = {
            ...task,
            paused: true,
            updatedAt: this.now()
        };
        this.tasks.set(taskId, pausedTask);
        if (!pausedTask.running) {
            const timer = this.timers.get(taskId);
            if (timer) {
                clearTimeout(timer as ReturnType<typeof setTimeout>);
                clearInterval(timer as ReturnType<typeof setInterval>);
                this.timers.delete(taskId);
            }
        }
        await this.persistTask(pausedTask);
        return { ...pausedTask };
    }

    async resume(taskId: string): Promise<ScheduledAgentTask | undefined> {
        const task = this.tasks.get(taskId);
        if (!task || task.cancelled) {
            return undefined;
        }
        const now = this.now();
        const resumedTask: ScheduledAgentTask = {
            ...task,
            paused: false,
            updatedAt: now,
            nextRunAt: task.running
                ? task.nextRunAt
                : (task.scheduleType === 'once'
                    ? (task.runAt && task.runAt > now ? task.runAt : now)
                    : this.resolveNextRun(task, now))
        };
        this.tasks.set(taskId, resumedTask);
        await this.persistTask(resumedTask);
        if (!resumedTask.running) {
            this.armTimer(resumedTask);
        }
        return { ...resumedTask };
    }

    async update(taskId: string, patch: Partial<ScheduledAgentTask>): Promise<ScheduledAgentTask | undefined> {
        const task = this.tasks.get(taskId);
        if (!task || task.cancelled) {
            return undefined;
        }
        const timingChanged = patch.runAt !== undefined || patch.intervalMs !== undefined || patch.cronExpr !== undefined || patch.scheduleType !== undefined;
        const updatedTask = this.normalizeTask({
            ...task,
            ...patch,
            id: task.id,
            sessionId: task.sessionId,
            createdAt: task.createdAt,
            updatedAt: this.now(),
            nextRunAt: patch.nextRunAt ?? (timingChanged ? undefined : task.nextRunAt)
        });
        this.tasks.set(taskId, updatedTask);
        await this.persistTask(updatedTask);
        if (!updatedTask.paused && !updatedTask.running) {
            this.armTimer(updatedTask);
        }
        return { ...updatedTask };
    }

    async recover(taskId: string): Promise<ScheduledAgentTask | undefined> {
        const task = this.tasks.get(taskId);
        if (!task || task.cancelled) {
            return undefined;
        }
        const now = this.now();
        const recoveredTask: ScheduledAgentTask = this.normalizeTask({
            ...task,
            paused: false,
            running: false,
            manualRecoveryRequired: false,
            failureCount: 0,
            lastError: undefined,
            updatedAt: now,
            nextRunAt: task.scheduleType === 'once'
                ? (task.runAt && task.runAt > now ? task.runAt : now)
                : this.resolveNextRun(task, now)
        });
        this.tasks.set(taskId, recoveredTask);
        await this.persistTask(recoveredTask);
        this.armTimer(recoveredTask);
        return { ...recoveredTask };
    }

    private armTimer(task: ScheduledAgentTask): void {
        if (!this.isEnabled() || this.stopping) {
            this.timers.delete(task.id);
            return;
        }
        const existing = this.timers.get(task.id);
        if (existing) {
            clearTimeout(existing as ReturnType<typeof setTimeout>);
            clearInterval(existing as ReturnType<typeof setInterval>);
        }

        if (task.cancelled || task.paused) {
            this.timers.delete(task.id);
            return;
        }

        const delay = Math.max((task.nextRunAt ?? task.runAt ?? this.now()) - this.now(), 0);
        const timer = setTimeout(() => {
            this.fireAndForget(task.id);
        }, delay);
        this.timers.set(task.id, timer);
    }

    private fireAndForget(taskId: string): void {
        if (!this.isEnabled() || this.stopping) {
            this.timers.delete(taskId);
            return;
        }
        const running = this.executeById(taskId)
            .catch(error => this.handleBackgroundError(taskId, error))
            .finally(() => {
                this.inFlight.delete(taskId);
            });
        this.inFlight.set(taskId, running);
    }

    private async executeById(taskId: string): Promise<void> {
        const task = this.tasks.get(taskId) ?? await this.findPersistedTask(taskId);
        if (!task) {
            this.timers.delete(taskId);
            return;
        }
        await this.execute(task);
    }

    private async execute(task: ScheduledAgentTask, options: { manual?: boolean } = {}): Promise<void> {
        if (task.cancelled || task.paused || task.running) {
            return;
        }

        const runningTask: ScheduledAgentTask = {
            ...task,
            running: true,
            updatedAt: this.now()
        };
        this.tasks.set(runningTask.id, runningTask);

        try {
            await this.persistTask(runningTask);
            await this.runtime.runTurn(runningTask.sessionId, runningTask.prompt);
            const currentTask = this.tasks.get(runningTask.id);
            if (currentTask?.cancelled) {
                this.tasks.set(currentTask.id, {
                    ...currentTask,
                    running: false,
                    lastRunAt: this.now(),
                    updatedAt: this.now()
                });
                await this.persistTask(this.tasks.get(currentTask.id)!);
                return;
            }

            const now = this.now();
            const latestTask = this.tasks.get(runningTask.id) ?? await this.findPersistedTask(runningTask.id);
            if (!latestTask || latestTask.cancelled) {
                return;
            }

            const completedTask: ScheduledAgentTask = {
                ...latestTask,
                running: false,
                lastRunAt: now,
                runCount: (latestTask.runCount ?? 0) + 1,
                failureCount: 0,
                lastError: undefined,
                updatedAt: now
            };

            // A manual run records the result but keeps the original schedule.
            if (options.manual) {
                const manualTask: ScheduledAgentTask = {
                    ...completedTask,
                    nextRunAt: latestTask.nextRunAt
                };
                await this.persistTask(manualTask);
                this.tasks.set(manualTask.id, manualTask);
                if (manualTask.nextRunAt !== undefined) {
                    this.armTimer(manualTask);
                }
                return;
            }

            if (completedTask.paused) {
                await this.persistTask(completedTask);
                this.tasks.set(completedTask.id, completedTask);
                this.timers.delete(completedTask.id);
                return;
            }

            if (this.shouldRepeat(completedTask)) {
                const rescheduledTask: ScheduledAgentTask = {
                    ...completedTask,
                    nextRunAt: this.resolveNextRun(completedTask, now)
                };
                await this.persistTask(rescheduledTask);
                this.tasks.set(rescheduledTask.id, rescheduledTask);
                this.armTimer(rescheduledTask);
                return;
            }

            const terminalTask: ScheduledAgentTask = {
                ...completedTask,
                cancelled: true
            };
            await this.persistTask(terminalTask);
            this.timers.delete(completedTask.id);
            this.tasks.delete(completedTask.id);
            await this.deleteTask(completedTask.id);
        } catch (error) {
            const err = error instanceof Error ? error : new Error(String(error));
            const latestTask = this.tasks.get(runningTask.id) ?? await this.findPersistedTask(runningTask.id);
            if (!latestTask || latestTask.cancelled) {
                return;
            }
            const failedTask = this.createFailedTask(runningTask, err);
            if (options.manual) {
                // Manual runs must not consume retries or move the schedule.
                const manualFailedTask: ScheduledAgentTask = {
                    ...failedTask,
                    nextRunAt: latestTask.nextRunAt
                };
                this.tasks.set(manualFailedTask.id, manualFailedTask);
                try {
                    await this.persistTask(manualFailedTask);
                } catch {
                    // keep the in-memory result
                }
                try {
                    await this.app.publishEvent(new AgentErrorEvent(this, manualFailedTask.sessionId, err));
                } catch {
                    // best effort
                }
                if (manualFailedTask.nextRunAt !== undefined) {
                    this.armTimer(manualFailedTask);
                }
                return;
            }
            if (this.shouldRetryTask(failedTask)) {
                this.tasks.set(failedTask.id, failedTask);
                try {
                    await this.persistTask(failedTask);
                } catch {
                    return;
                }
                this.armTimer(failedTask);
                try {
                    await this.app.publishEvent(new AgentErrorEvent(this, failedTask.sessionId, err));
                } catch {
                    return;
                }
                return;
            }

            const terminalTask: ScheduledAgentTask = {
                ...failedTask,
                cancelled: failedTask.manualRecoveryRequired ? false : true,
                paused: failedTask.manualRecoveryRequired ? true : failedTask.paused,
                manualRecoveryRequired: failedTask.manualRecoveryRequired ?? false
            };
            try {
                await this.persistTask(terminalTask);
            } catch {
                return;
            }
            this.timers.delete(failedTask.id);
            if (terminalTask.manualRecoveryRequired) {
                this.tasks.set(terminalTask.id, terminalTask);
            } else {
                this.tasks.delete(failedTask.id);
                try {
                    await this.deleteTask(failedTask.id);
                } catch {
                    return;
                }
            }
            try {
                await this.app.publishEvent(new AgentErrorEvent(this, failedTask.sessionId, err));
            } catch {
                return;
            }
        }
    }

    private normalizeTask(task: ScheduledAgentTask): ScheduledAgentTask {
        this.validateSchedule(task);
        const now = this.now();
        const scheduleType = this.detectScheduleType(task);
        return {
            ...task,
            scheduleType,
            cancelled: task.cancelled ?? false,
            paused: task.paused ?? false,
            running: task.running ?? false,
            createdAt: task.createdAt ?? now,
            updatedAt: task.updatedAt ?? now,
            nextRunAt: task.nextRunAt ?? this.resolveInitialNextRun({ ...task, scheduleType }, now),
            runCount: task.runCount ?? 0,
            failureCount: task.failureCount ?? 0,
            lastError: task.lastError,
            maxAttempts: task.maxAttempts ?? this.options.scheduler?.defaultMaxAttempts ?? defaultAgentOptions.scheduler?.defaultMaxAttempts,
            retryBackoffMs: task.retryBackoffMs ?? this.options.scheduler?.defaultRetryBackoffMs ?? defaultAgentOptions.scheduler?.defaultRetryBackoffMs,
            retryBackoffMultiplier: task.retryBackoffMultiplier ?? this.options.scheduler?.defaultRetryBackoffMultiplier ?? defaultAgentOptions.scheduler?.defaultRetryBackoffMultiplier,
            manualRecoveryRequired: task.manualRecoveryRequired ?? false,
            alertOnFailure: task.alertOnFailure ?? false
        };
    }

    private async ensureAdapter(): Promise<TypeormAdapter> {
        return this.adapter;
    }

    private resolveScheduledTaskEntity(): any {
        return AgentScheduledTaskEntity;
    }

    private createFailedTask(task: ScheduledAgentTask, error: Error): ScheduledAgentTask {
        const now = this.now();
        const failureCount = (task.failureCount ?? 0) + 1;
        const maxAttempts = task.maxAttempts ?? this.options.scheduler?.defaultMaxAttempts ?? defaultAgentOptions.scheduler?.defaultMaxAttempts ?? 3;
        const retryBackoffMs = task.retryBackoffMs ?? this.options.scheduler?.defaultRetryBackoffMs ?? defaultAgentOptions.scheduler?.defaultRetryBackoffMs ?? 1000;
        const retryBackoffMultiplier = task.retryBackoffMultiplier ?? this.options.scheduler?.defaultRetryBackoffMultiplier ?? defaultAgentOptions.scheduler?.defaultRetryBackoffMultiplier ?? 2;
        const exhausted = failureCount >= maxAttempts;
        const backoff = retryBackoffMs * Math.max(1, Math.pow(retryBackoffMultiplier, Math.max(0, failureCount - 1)));
        return {
            ...task,
            running: false,
            lastRunAt: now,
            updatedAt: now,
            failureCount,
            lastError: error.message,
            manualRecoveryRequired: task.manualRecoveryRequired ?? false,
            nextRunAt: exhausted
                ? task.nextRunAt
                : (this.shouldRepeat(task) ? now + backoff : task.nextRunAt)
        };
    }

    private async handleBackgroundError(taskId: string, error: unknown): Promise<void> {
        const err = error instanceof Error ? error : new Error(String(error));
        const task = this.tasks.get(taskId);
        if (task) {
            const failedTask = this.createFailedTask(task, err);
            this.tasks.set(taskId, failedTask);
            try {
                await this.persistTask(failedTask);
            } catch {
                // keep in-memory failure state even when persistence is unavailable
            }
            try {
                await this.app.publishEvent(new AgentErrorEvent(this, failedTask.sessionId, err));
            } catch {
                return;
            }
            return;
        }
        try {
            await this.app.publishEvent(new AgentErrorEvent(this, '', err));
        } catch {
            return;
        }
    }

    private async loadPersistedTasks(): Promise<ScheduledAgentTask[]> {
        const adapter = await this.ensureAdapter();
        if (!adapter) {
            return [];
        }
        const repo = adapter.getRepository(this.resolveScheduledTaskEntity());
        const records = await repo.find({ order: { createdAt: 'ASC', id: 'ASC' } as any });
        const tasks = (records as any[])
            .map(record => this.toTask(record))
            .filter(task => !task.cancelled)
            .map(task => this.recoverTask(task));

        await Promise.all(tasks.map(task => this.persistTask(task)));
        return tasks;
    }

    private async findPersistedTask(taskId: string): Promise<ScheduledAgentTask | undefined> {
        const adapter = await this.ensureAdapter();
        if (!adapter) {
            return undefined;
        }
        const repo = adapter.getRepository(this.resolveScheduledTaskEntity());
        const record = await repo.findOne({ where: { id: taskId } as any });
        return record ? this.recoverTask(this.toTask(record)) : undefined;
    }

    private async persistTask(task: ScheduledAgentTask): Promise<void> {
        const adapter = await this.ensureAdapter();
        if (!adapter) {
            return;
        }
        const repo = adapter.getRepository(this.resolveScheduledTaskEntity());
        const entity = repo.create({
            id: task.id,
            sessionId: task.sessionId,
            prompt: task.prompt,
            runAt: task.runAt,
            intervalMs: task.intervalMs,
            cronExpr: task.cronExpr,
            scheduleType: task.scheduleType,
            cancelled: task.cancelled ?? false,
            paused: task.paused ?? false,
            running: task.running ?? false,
            createdAt: task.createdAt,
            updatedAt: task.updatedAt,
            lastRunAt: task.lastRunAt,
            nextRunAt: task.nextRunAt,
            runCount: task.runCount ?? 0,
            failureCount: task.failureCount ?? 0,
            lastError: task.lastError,
            maxAttempts: task.maxAttempts ?? null,
            retryBackoffMs: task.retryBackoffMs ?? null,
            retryBackoffMultiplier: task.retryBackoffMultiplier ?? null,
            manualRecoveryRequired: task.manualRecoveryRequired ?? false,
            alertOnFailure: task.alertOnFailure ?? false
        });
        await repo.save(entity);
    }

    private async deleteTask(taskId: string): Promise<void> {
        const adapter = await this.ensureAdapter();
        if (!adapter) {
            return;
        }
        await adapter.getRepository(this.resolveScheduledTaskEntity()).delete({ id: taskId } as any);
    }

    private recoverTask(task: ScheduledAgentTask): ScheduledAgentTask {
        const now = this.now();
        const recovered = this.normalizeTask(task);
        if (!recovered.running) {
            return recovered;
        }
        return {
            ...recovered,
            running: false,
            updatedAt: now,
            nextRunAt: recovered.nextRunAt ?? this.resolveInitialNextRun(recovered, now) ?? now
        };
    }

    private shouldRepeat(task: ScheduledAgentTask): boolean {
        return task.scheduleType === 'interval' || task.scheduleType === 'cron' || !!(task.intervalMs && task.intervalMs > 0) || !!task.cronExpr;
    }

    private shouldRetryTask(task: ScheduledAgentTask): boolean {
        if (!this.shouldRepeat(task)) {
            return false;
        }
        const maxAttempts = task.maxAttempts ?? this.options.scheduler?.defaultMaxAttempts ?? defaultAgentOptions.scheduler?.defaultMaxAttempts ?? 3;
        return (task.failureCount ?? 0) < maxAttempts;
    }

    private isEnabled(): boolean {
        return this.options.scheduler?.enabled !== false;
    }

    private detectScheduleType(task: ScheduledAgentTask): ScheduledAgentTask['scheduleType'] {
        if (task.cronExpr) {
            return 'cron';
        }
        if (task.intervalMs && task.intervalMs > 0) {
            return 'interval';
        }
        return 'once';
    }

    private validateSchedule(task: ScheduledAgentTask): void {
        if (task.cronExpr && task.intervalMs && task.intervalMs > 0) {
            throw new Error('Scheduled task cannot define both cronExpr and intervalMs.');
        }
        if (task.scheduleType && task.scheduleType !== this.detectScheduleType(task)) {
            throw new Error(`Scheduled task scheduleType '${task.scheduleType}' does not match its timing fields.`);
        }
        if (!task.cronExpr && (!task.intervalMs || task.intervalMs <= 0) && task.runAt == null) {
            throw new Error('Scheduled task must define runAt, intervalMs, or cronExpr.');
        }
    }

    private resolveInitialNextRun(task: ScheduledAgentTask, now: number): number | undefined {
        if (task.cronExpr) {
            return NextRunCalculator.nextCronRun(task.cronExpr, now);
        }
        if (task.intervalMs && task.intervalMs > 0) {
            return task.runAt ?? now;
        }
        return task.runAt ?? now;
    }

    private resolveNextRun(task: ScheduledAgentTask, now: number): number | undefined {
        return NextRunCalculator.nextRun(task, now);
    }

    private toTask(record: any): ScheduledAgentTask {
        return {
            id: record.id,
            sessionId: record.sessionId,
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
}
