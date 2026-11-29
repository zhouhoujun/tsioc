export interface AgentWarmingOptions {
    /** Transient user message appended to each warming request. */
    prompt?: string;
    /** Idle time between warming requests (default 4 minutes). */
    intervalMs?: number;
    /** Warming window measured from the latest normal request (default 30 minutes). */
    durationMs?: number;
}

export interface AgentWarmingClock {
    now(): number;
    setTimeout(callback: () => void, ms: number): any;
    clearTimeout(handle: any): void;
}

export interface SessionWarmingHost {
    /** Send one warming request; the response is discarded by the runtime. */
    warm(sessionId: string, prompt: string): Promise<unknown>;
    /** A normal turn is running; warming waits instead of overlapping it. */
    isBusy?(sessionId: string): boolean;
    /** Warming failures are logged, never surfaced as turn failures. */
    onError?(error: unknown, sessionId: string): void;
}

export const DEFAULT_WARMING_PROMPT = 'Do not perform any work. Do not use any tools. Reply with exactly: OK';
export const DEFAULT_WARMING_INTERVAL_MS = 4 * 60 * 1000;
export const DEFAULT_WARMING_DURATION_MS = 30 * 60 * 1000;

const defaultClock: AgentWarmingClock = {
    now: () => Date.now(),
    setTimeout: (callback, ms) => setTimeout(callback, ms),
    clearTimeout: handle => clearTimeout(handle)
};

export function normalizeWarmingOptions(value: boolean | AgentWarmingOptions | undefined): AgentWarmingOptions | undefined {
    if (value !== true && !value) {
        return undefined;
    }
    const source = value === true ? {} : value;
    const prompt = String(source.prompt || '').trim();
    const intervalMs = Math.max(1000, Math.floor(Number(source.intervalMs) || DEFAULT_WARMING_INTERVAL_MS));
    const durationMs = Math.max(1000, Math.floor(Number(source.durationMs) || DEFAULT_WARMING_DURATION_MS));
    return { prompt: prompt || DEFAULT_WARMING_PROMPT, intervalMs, durationMs };
}

/**
 * Keeps a recently active session warm by sending periodic no-op model
 * requests. Each normal request restarts the window; warming stops once the
 * configured duration has elapsed or the runtime shuts down.
 */
export class SessionWarmingController {
    private timer?: any;
    private sessionId?: string;
    private lastActivity = 0;
    private generation = 0;
    private disposed = false;
    private readonly prompt: string;
    private readonly intervalMs: number;
    private readonly durationMs: number;

    constructor(
        private readonly host: SessionWarmingHost,
        options: AgentWarmingOptions,
        private readonly clock: AgentWarmingClock = defaultClock
    ) {
        const normalized = normalizeWarmingOptions(options) || {};
        this.prompt = normalized.prompt || DEFAULT_WARMING_PROMPT;
        this.intervalMs = normalized.intervalMs || DEFAULT_WARMING_INTERVAL_MS;
        this.durationMs = normalized.durationMs || DEFAULT_WARMING_DURATION_MS;
    }

    /** Restart the active window after a normal (non-warming) request. */
    recordActivity(sessionId: string): void {
        if (this.disposed || !sessionId) {
            return;
        }
        this.sessionId = sessionId;
        this.lastActivity = this.clock.now();
        this.schedule();
    }

    dispose(): void {
        this.disposed = true;
        this.sessionId = undefined;
        this.clear();
    }

    private schedule(delayMs: number = this.intervalMs): void {
        this.clear();
        if (this.disposed || !this.sessionId) {
            return;
        }
        const generation = ++this.generation;
        const timer = this.clock.setTimeout(() => {
            void this.tick(generation);
        }, delayMs);
        timer?.unref?.();
        this.timer = timer;
    }

    private clear(): void {
        if (this.timer !== undefined) {
            this.clock.clearTimeout(this.timer);
            this.timer = undefined;
        }
    }

    private async tick(generation: number): Promise<void> {
        this.timer = undefined;
        const sessionId = this.sessionId;
        if (this.disposed || !sessionId || generation !== this.generation) {
            return;
        }
        if (this.clock.now() - this.lastActivity >= this.durationMs) {
            this.sessionId = undefined;
            return;
        }
        if (this.host.isBusy?.(sessionId)) {
            this.schedule(Math.min(15_000, this.intervalMs));
            return;
        }
        try {
            await this.host.warm(sessionId, this.prompt);
        } catch (error) {
            this.host.onError?.(error, sessionId);
        }
        if (this.disposed || generation !== this.generation) {
            return;
        }
        this.schedule();
    }
}
