import * as fs from 'node:fs';
import * as path from 'node:path';
import {
    VisualWorkflowDefinition,
    WorkflowDefinitionStore,
    WorkflowDefinitionSummary
} from '@tsdi/activities';

interface FileRuleDocument {
    version: 1;
    definitions: VisualWorkflowDefinition[];
}

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function summarize(definition: VisualWorkflowDefinition): WorkflowDefinitionSummary {
    return {
        id: definition.id,
        name: definition.name,
        description: definition.description,
        nodeCount: definition.nodes?.length || 0,
        connectionCount: definition.connections?.length || 0,
        updatedAt: definition.metadata?.updatedAt || new Date().toISOString()
    };
}

/**
 * File-backed rule workflow store for the standalone admin console.
 *
 * Only the document CRUD surface used by gateway rules is implemented; version
 * history/publish APIs remain optional and fall back to the in-memory store's
 * behavior where callers check for their presence.
 */
export class FileWorkflowDefinitionStore implements WorkflowDefinitionStore {
    private readonly definitions = new Map<string, VisualWorkflowDefinition>();
    private loading?: Promise<void>;
    private writes: Promise<void> = Promise.resolve();

    constructor(private readonly file: string) { }

    async list(): Promise<WorkflowDefinitionSummary[]> {
        await this.ready();
        return Array.from(this.definitions.values())
            .map(summarize)
            .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
    }

    async get(id: string): Promise<VisualWorkflowDefinition | undefined> {
        await this.ready();
        const definition = this.definitions.get(id);
        return definition ? clone(definition) : undefined;
    }

    async save(definition: VisualWorkflowDefinition): Promise<WorkflowDefinitionSummary> {
        await this.ready();
        const saved: VisualWorkflowDefinition = {
            ...clone(definition),
            metadata: {
                ...(definition.metadata || {}),
                updatedAt: new Date().toISOString()
            }
        };
        this.definitions.set(saved.id, saved);
        await this.persist();
        return summarize(saved);
    }

    async remove(id: string): Promise<boolean> {
        await this.ready();
        const removed = this.definitions.delete(id);
        if (removed) {
            await this.persist();
        }
        return removed;
    }

    async clear(): Promise<void> {
        await this.ready();
        this.definitions.clear();
        await this.persist();
    }

    /** Wait for pending writes (tests/shutdown). */
    async flush(): Promise<void> {
        await this.writes;
    }

    private ready(): Promise<void> {
        this.loading ??= this.load();
        return this.loading;
    }

    private async load(): Promise<void> {
        try {
            const text = await fs.promises.readFile(this.file, 'utf-8');
            const parsed = JSON.parse(text) as FileRuleDocument | VisualWorkflowDefinition[];
            const definitions = Array.isArray(parsed) ? parsed : parsed?.definitions;
            if (!Array.isArray(definitions)) {
                throw new Error(`invalid rule store file: ${this.file}`);
            }
            definitions.forEach(definition => {
                if (definition && typeof definition.id === 'string') {
                    this.definitions.set(definition.id, definition);
                }
            });
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return;
            }
            throw error;
        }
    }

    private persist(): Promise<void> {
        const document: FileRuleDocument = {
            version: 1,
            definitions: Array.from(this.definitions.values())
        };
        this.writes = this.writes.catch(() => undefined).then(async () => {
            await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
            const temp = `${this.file}.${process.pid}.${Date.now().toString(36)}.tmp`;
            const handle = await fs.promises.open(temp, 'w');
            try {
                await handle.writeFile(JSON.stringify(document, null, 2), 'utf-8');
                await handle.sync();
            } finally {
                await handle.close();
            }
            await fs.promises.rename(temp, this.file);
        });
        return this.writes;
    }
}
