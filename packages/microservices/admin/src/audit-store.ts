import * as fs from 'node:fs';
import * as path from 'node:path';
import { token } from '@tsdi/ioc';
import type { GatewayAdminAuditEntry } from './controller';

export const GATEWAY_ADMIN_AUDIT_STORE = token<GatewayAdminAuditStore>('GATEWAY_ADMIN_AUDIT_STORE');

/**
 * Append-only admin audit backend.
 *
 * `append` must never throw into the request path; implementations may reject
 * and the controller logs the failure. `list` returns newest first.
 */
export abstract class GatewayAdminAuditStore {
    abstract append(entry: GatewayAdminAuditEntry): Promise<void> | void;
    abstract list(limit?: number): Promise<GatewayAdminAuditEntry[]>;
    flush?(): Promise<void>;
    close?(): Promise<void>;
}

export class InMemoryGatewayAdminAuditStore extends GatewayAdminAuditStore {
    private readonly entries: GatewayAdminAuditEntry[] = [];

    constructor(private readonly maxEntries = 200) {
        super();
    }

    append(entry: GatewayAdminAuditEntry): void {
        this.entries.push(entry);
        if (this.entries.length > this.maxEntries) {
            this.entries.splice(0, this.entries.length - this.maxEntries);
        }
    }

    async list(limit = this.maxEntries): Promise<GatewayAdminAuditEntry[]> {
        return this.entries.slice(-Math.max(0, limit)).reverse();
    }
}

/**
 * JSONL audit log. Each line is an independent entry, so a partial final line
 * after a crash does not hide previous history.
 */
export class FileGatewayAdminAuditStore extends GatewayAdminAuditStore {
    private writes: Promise<void> = Promise.resolve();

    constructor(private readonly file: string) {
        super();
    }

    append(entry: GatewayAdminAuditEntry): Promise<void> {
        this.writes = this.writes.catch(() => undefined).then(async () => {
            await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
            await fs.promises.appendFile(this.file, `${JSON.stringify(entry)}\n`, 'utf-8');
        });
        return this.writes;
    }

    async list(limit = 200): Promise<GatewayAdminAuditEntry[]> {
        let text: string;
        try {
            text = await fs.promises.readFile(this.file, 'utf-8');
        } catch (error: any) {
            if (error?.code === 'ENOENT') {
                return [];
            }
            throw error;
        }
        const entries: GatewayAdminAuditEntry[] = [];
        for (const line of text.split('\n')) {
            if (!line.trim()) {
                continue;
            }
            try {
                entries.push(JSON.parse(line) as GatewayAdminAuditEntry);
            } catch {
                // A truncated/corrupt line must not hide earlier entries.
            }
        }
        return entries.slice(-Math.max(0, limit)).reverse();
    }

    async flush(): Promise<void> {
        await this.writes;
    }
}
