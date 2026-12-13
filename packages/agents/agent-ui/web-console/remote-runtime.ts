import {
    AgentMemoryRecord,
    AgentMessage,
    AgentRuntime,
    AgentScheduler,
    AgentTurnResult,
    ScheduledAgentTask,
    SessionSearchMatch,
    StreamChunk,
    SynthesisReport
} from '@tsdi/agent';

/**
 * Browser-side runtime placeholder.
 *
 * The web console never runs turns locally: every turn and state read goes
 * through the gateway App RPC. Booting `AgentModule` in a browser still
 * constructs `AgentRuntime`, and the real `DefaultAgentRuntime` requires its
 * TypeORM-backed stores (there is intentionally no TypeORM adapter in the
 * browser). This no-op runtime keeps the component graph working without
 * dragging Node persistence into the bundle.
 */
export class AgentConsoleRemoteRuntime extends AgentRuntime {
    async runTurn(): Promise<AgentTurnResult> {
        throw new Error('The web console runs turns through the gateway App RPC.');
    }

    async start(): Promise<void> {
        // No local runtime to start.
    }

    async stop(): Promise<void> {
        // No local runtime to stop.
    }

    async executeTurn(): Promise<AgentTurnResult> {
        throw new Error('The web console runs turns through the gateway App RPC.');
    }

    async processTurn(): Promise<AgentTurnResult> {
        throw new Error('The web console runs turns through the gateway App RPC.');
    }

    async *runStreamingTurn(): AsyncGenerator<StreamChunk> {
        throw new Error('The web console streams turns through the gateway App RPC.');
    }

    async putMemory(): Promise<AgentMemoryRecord> {
        throw new Error('The web console stores memory through the gateway App RPC.');
    }

    async searchMemory(): Promise<AgentMemoryRecord[]> {
        return [];
    }

    async getMessages(): Promise<AgentMessage[]> {
        return [];
    }

    async searchSessions(): Promise<SessionSearchMatch[]> {
        return [];
    }

    synthesizeExperiences(): SynthesisReport {
        return { totalSessions: 0, processedSessions: 0, patterns: [], errors: [] };
    }
}

/** Minimal App RPC surface the browser scheduler needs (typed in `@tsdi/agent`). */
export interface AgentConsoleRemoteSchedulerRpc {
    request(method: string, params?: any): Promise<any>;
}

/**
 * Gateway-backed scheduler: jobs live in the gateway runtime, not the browser.
 *
 * `AgentScheduler.getTasks()` is synchronous, so the gateway list is cached and
 * refreshed through `refreshTasks()` (which the console handlers await before
 * rendering `/jobs`). Mutations round-trip and update the cache from the task
 * the gateway returns, so the panel never shows stale pause/run state.
 */
export class AgentConsoleRemoteScheduler extends AgentScheduler {
    private cached: ScheduledAgentTask[] = [];

    constructor(private readonly rpc?: AgentConsoleRemoteSchedulerRpc | null) {
        super();
    }

    async start(): Promise<void> {
        // The gateway scheduler is already running.
    }

    async stop(): Promise<void> {
        // The gateway scheduler outlives the browser session.
    }

    /** Job creation goes through the agent (`schedule`/`cron_manage` tools). */
    async schedule(task: ScheduledAgentTask): Promise<ScheduledAgentTask> {
        return task;
    }

    async cancel(taskId: string): Promise<void> {
        await this.request('scheduler.cancel', { taskId });
        this.cached = this.cached.filter(task => String(task.id) !== String(taskId));
    }

    getTasks(): ScheduledAgentTask[] {
        return this.cached.slice();
    }

    async refreshTasks(): Promise<ScheduledAgentTask[]> {
        const result = await this.request('scheduler.list', {});
        this.cached = Array.isArray(result?.tasks) ? result.tasks : [];
        return this.getTasks();
    }

    async pause(taskId: string): Promise<ScheduledAgentTask | undefined> {
        return this.apply('scheduler.pause', taskId);
    }

    async resume(taskId: string): Promise<ScheduledAgentTask | undefined> {
        return this.apply('scheduler.resume', taskId);
    }

    async recover(taskId: string): Promise<ScheduledAgentTask | undefined> {
        return this.apply('scheduler.recover', taskId);
    }

    async runNow(taskId: string): Promise<ScheduledAgentTask | undefined> {
        return this.apply('scheduler.run_now', taskId);
    }

    private async apply(method: string, taskId: string): Promise<ScheduledAgentTask | undefined> {
        const result = await this.request(method, { taskId });
        const task = result?.task as ScheduledAgentTask | undefined;
        if (!task) {
            return undefined;
        }
        this.replaceTask(task);
        return task;
    }

    private replaceTask(task: ScheduledAgentTask): void {
        const index = this.cached.findIndex(item => String(item.id) === String(task.id));
        if (index < 0) {
            this.cached = [...this.cached, task];
            return;
        }
        const next = this.cached.slice();
        next[index] = task;
        this.cached = next;
    }

    private async request(method: string, params: any): Promise<any> {
        if (!this.rpc) {
            return undefined;
        }
        try {
            return await this.rpc.request(method, params);
        } catch (error) {
            // An older gateway does not expose `scheduler.*` at all; the honest
            // answer is "no jobs", and a missing scheduler must never block the
            // console from booting.
            if ((error as { code?: number } | null)?.code === -32601) {
                return undefined;
            }
            throw error;
        }
    }
}
