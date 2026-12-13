import { Injectable } from '@tsdi/ioc';
import { Runner, Shutdown } from '@tsdi/core';
import { AgentScheduler } from './AgentScheduler';

/**
 * Start and stop the scheduler with the application.
 *
 * Hosts bootstrap different provider lists, so `@Runner()` on
 * `IntervalAgentScheduler` alone never ran outside tests: persisted jobs were
 * not reloaded after a restart (they looked deleted and their timers were
 * gone). Listing this bootstrap in a root module makes the scheduler lifecycle
 * explicit wherever scheduling is available; hosts that replace
 * `AgentScheduler` (the browser uses a gateway-backed stub) get its no-op
 * start/stop.
 */
@Injectable()
export class AgentSchedulerBootstrap {
    constructor(private scheduler: AgentScheduler) {
    }

    @Runner()
    async start(): Promise<void> {
        await this.scheduler.start();
    }

    @Shutdown()
    async stop(): Promise<void> {
        await this.scheduler.stop();
    }
}
