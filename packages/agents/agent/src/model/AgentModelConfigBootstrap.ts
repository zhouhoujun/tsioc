import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { Runner } from '@tsdi/core';
import { AGENT_OPTIONS } from '../tokens';
import type { AgentOptions } from '../options';
import { ModelAdapter } from './ModelAdapter';
import { AgentModelConfigStore, mergeStoredModelConfig } from './AgentModelConfigStore';

/**
 * Promote the database to the primary model-config source after startup.
 *
 * settings.json has already been read into AGENT_OPTIONS by the CLI; when the
 * DB has no row we seed it from that value. When it has a row we merge it over
 * the seed (keeping apiKey/apiKeyEnv restored from settings/credential store)
 * and refresh the routed adapter before the first turn.
 */
@Injectable()
export class AgentModelConfigBootstrap {
    constructor(
        private readonly store: AgentModelConfigStore,
        @Optional() @Inject(AGENT_OPTIONS) private readonly options?: AgentOptions | null,
        @Optional() @Inject(ModelAdapter) private readonly adapter?: ModelAdapter | null
    ) { }

    @Runner()
    async start(): Promise<void> {
        if (!this.options) {
            return;
        }
        const current = this.options.model;
        // Explicit `--model` / `--provider` flags must win over persisted DB
        // config, matching the existing CLI precedence rule. A transient
        // override must not rewrite the durable DB config either.
        if ((current as any)?.explicitModel) {
            return;
        }
        const stored = await this.store.load();
        if (!stored) {
            if (current && Object.keys(current).length) {
                await this.store.save(current);
            }
            return;
        }
        const merged = mergeStoredModelConfig(current, stored);
        this.options.model = merged;
        (this.adapter as { updateOptions?(model: any): void } | null | undefined)?.updateOptions?.(merged);
    }
}
