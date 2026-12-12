import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { TypeormAdapter } from '@tsdi/typeorm-adapter';
import { AgentModelConfigEntity } from '../memory/entities-model-config';
import type { AgentModelConfig, AgentModelOptions } from './ModelProviderOptions';

export const AGENT_MODEL_CONFIG_KEY = 'model';

/** Remove credentials before the model config reaches the database. */
export function stripAgentModelSecrets(model: AgentModelOptions): AgentModelOptions {
    const next = JSON.parse(JSON.stringify(model || {})) as AgentModelOptions;
    delete (next as AgentModelConfig).apiKey;
    for (const profile of Object.values(next.profiles || {})) {
        delete (profile as AgentModelConfig).apiKey;
    }
    for (const route of next.routes || []) {
        delete (route as AgentModelConfig).apiKey;
    }
    return next;
}

/**
 * DB-backed global model configuration.
 *
 * The adapter is optional so apps that do not mount the ORM module (unit tests,
 * lightweight hosts) keep working: load() falls back to settings.json and
 * save() is a no-op there.
 */
@Injectable()
export class AgentModelConfigStore {
    constructor(@Optional() @Inject(TypeormAdapter) private adapter?: TypeormAdapter) { }

    async load(): Promise<AgentModelOptions | undefined> {
        if (!this.adapter) {
            return undefined;
        }
        try {
            await this.adapter.ready();
            const repo = this.adapter.getRepository(AgentModelConfigEntity);
            const row = await repo.findOne({ where: { key: AGENT_MODEL_CONFIG_KEY } as any });
            if (!row?.value) {
                return undefined;
            }
            const parsed = JSON.parse(String(row.value));
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                return undefined;
            }
            return parsed as AgentModelOptions;
        } catch {
            // A broken row must not block startup; settings.json remains the
            // fallback until the next successful model save repairs the DB.
            return undefined;
        }
    }

    async save(model: AgentModelOptions): Promise<void> {
        if (!this.adapter || !model) {
            return;
        }
        try {
            await this.adapter.ready();
            const repo = this.adapter.getRepository(AgentModelConfigEntity);
            await repo.save({
                key: AGENT_MODEL_CONFIG_KEY,
                value: JSON.stringify(stripAgentModelSecrets(model)),
                updatedAt: Date.now()
            } as AgentModelConfigEntity);
        } catch {
            // settings.json is written first as the durable backup; a DB write
            // failure must not break an already-applied in-memory switch.
        }
    }
}

/** Merge DB-primary config over the settings.json seed without losing keys. */
export function mergeStoredModelConfig(
    current: AgentModelOptions | undefined,
    stored: AgentModelOptions | undefined
): AgentModelOptions {
    const base = current || {};
    if (!stored) {
        return base;
    }
    const merged = { ...base, ...stored } as AgentModelOptions;
    // The DB stores no secret; keep the credential restored from settings.json
    // or the CLI credential store.
    if (base.apiKey && !stored.apiKey) {
        merged.apiKey = base.apiKey;
    }
    if (base.apiKeyEnv && !stored.apiKeyEnv) {
        merged.apiKeyEnv = base.apiKeyEnv;
    }
    return merged;
}
