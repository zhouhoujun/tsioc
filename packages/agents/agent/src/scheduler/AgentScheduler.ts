import { Abstract } from '@tsdi/ioc';
import { ScheduledAgentTask } from './ScheduledAgentTask';

@Abstract()
export abstract class AgentScheduler {
    abstract start(): Promise<void>;
    abstract stop(): Promise<void>;
    abstract schedule(task: ScheduledAgentTask): Promise<ScheduledAgentTask>;
    abstract cancel(taskId: string): Promise<void>;
    abstract getTasks(): ScheduledAgentTask[];

    getTask?(taskId: string): ScheduledAgentTask | undefined;
    /**
     * Read the authoritative task list from a scheduler that lives in another
     * process (browser -> gateway). In-process schedulers omit this: their
     * `getTasks()` already is the source of truth.
     */
    refreshTasks?(): Promise<ScheduledAgentTask[]>;
    pause?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    resume?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    update?(taskId: string, patch: Partial<ScheduledAgentTask>): Promise<ScheduledAgentTask | undefined>;
    recover?(taskId: string): Promise<ScheduledAgentTask | undefined>;
    /** Run an active task immediately without moving its schedule. */
    runNow?(taskId: string): Promise<ScheduledAgentTask | undefined>;
}
