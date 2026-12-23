import { Inject, Injectable } from '@tsdi/ioc';
import { WEB_CONFIG, WebConfig } from './web-config';
import { requestWebRpc } from './agent-web-client';
import type { AutomationInput, AutomationTask } from '../src/AutomationsAdapter';
export type WebAutomation = AutomationTask;
export type WebAutomationInput = AutomationInput;

/** Scheduled job as exposed by the gateway `scheduler.*` RPCs. */
function buildSchedulePayload(action: 'create' | 'update', input: WebAutomationInput): Record<string, unknown> {
    const payload: Record<string, unknown> = {
        action,
        prompt: input.prompt,
        ...(input.name !== undefined ? { name: String(input.name).trim() } : {})
    };
    const cronExpr = String(input.cronExpr || '').trim();
    if (cronExpr) {
        payload.cronExpr = cronExpr;
    } else if (Number.isFinite(Number(input.intervalMinutes))) {
        const intervalMs = Math.round(Number(input.intervalMinutes) * 60_000);
        payload.intervalMs = intervalMs;
        // First run after one interval, not immediately when scheduled
        // (the scheduler would otherwise start the first turn at once).
        payload.delayMs = intervalMs;
    } else if (Number.isFinite(Number(input.delayMinutes))) {
        payload.delayMs = Math.round(Number(input.delayMinutes) * 60_000);
    }
    return payload;
}

function normalizeAutomation(item: any): WebAutomation {
    return {
        id: String(item?.id || ''),
        sessionId: String(item?.sessionId || ''),
        ...(String(item?.name || '').trim() ? { name: String(item.name).trim() } : {}),
        prompt: String(item?.prompt || ''),
        scheduleType: item?.scheduleType ? String(item.scheduleType) : undefined,
        cronExpr: item?.cronExpr ? String(item.cronExpr) : undefined,
        intervalMs: Number.isFinite(Number(item?.intervalMs)) ? Number(item.intervalMs) : undefined,
        runAt: Number.isFinite(Number(item?.runAt)) ? Number(item.runAt) : undefined,
        nextRunAt: Number.isFinite(Number(item?.nextRunAt)) ? Number(item.nextRunAt) : undefined,
        lastRunAt: Number.isFinite(Number(item?.lastRunAt)) ? Number(item.lastRunAt) : undefined,
        createdAt: Number.isFinite(Number(item?.createdAt)) ? Number(item.createdAt) : undefined,
        paused: item?.paused === true,
        running: item?.running === true,
        runCount: Number.isFinite(Number(item?.runCount)) ? Number(item.runCount) : undefined,
        failureCount: Number.isFinite(Number(item?.failureCount)) ? Number(item.failureCount) : undefined,
        manualRecoveryRequired: item?.manualRecoveryRequired === true,
        lastError: item?.lastError ? String(item.lastError) : undefined
    };
}

/** Gateway-backed scheduled jobs (same RPCs the terminal `/jobs` panel uses). */
@Injectable()
export class WebAutomationsService {
    constructor(@Inject(WEB_CONFIG) private readonly config: WebConfig) { }

    async list(): Promise<WebAutomation[]> {
        const result = await requestWebRpc(this.config, 'scheduler.list', {});
        return (Array.isArray(result?.tasks) ? result.tasks : [])
            .map(normalizeAutomation)
            .filter((task: WebAutomation) => !!task.id);
    }

    /**
     * Create a scheduled job through the agent's `schedule` tool.
     *
     * Creation stays on the one path with prompt/schedule validation and the
     * per-session capacity limit, so the browser calls the same tool the
     * agent does via `tools.invoke` instead of duplicating scheduler policy.
     */
    async create(input: WebAutomationInput): Promise<WebAutomation | undefined> {
        return this.invokeSchedule(input.sessionId, buildSchedulePayload('create', input));
    }

    /** Update an existing job through the same `schedule` tool (`action: update`). */
    async update(taskId: string, input: WebAutomationInput): Promise<WebAutomation | undefined> {
        return this.invokeSchedule(input.sessionId, {
            ...buildSchedulePayload('update', input),
            id: taskId
        });
    }

    private async invokeSchedule(sessionId: string, input: Record<string, unknown>): Promise<WebAutomation | undefined> {
        const result = await requestWebRpc(this.config, 'tools.invoke', {
            sessionId,
            name: 'schedule',
            input
        });
        const task = result?.output?.task;
        return task ? normalizeAutomation(task) : undefined;
    }

    async pause(taskId: string): Promise<void> {
        await requestWebRpc(this.config, 'scheduler.pause', { taskId });
    }

    async resume(taskId: string): Promise<void> {
        await requestWebRpc(this.config, 'scheduler.resume', { taskId });
    }

    async runNow(taskId: string): Promise<void> {
        await requestWebRpc(this.config, 'scheduler.run_now', { taskId });
    }

    async recover(taskId: string): Promise<void> {
        await requestWebRpc(this.config, 'scheduler.recover', { taskId });
    }

    async cancel(taskId: string): Promise<void> {
        await requestWebRpc(this.config, 'scheduler.cancel', { taskId });
    }
}
