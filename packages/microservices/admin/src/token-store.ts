import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { token } from '@tsdi/ioc';

export interface GatewayAdminTokenSummary {
    id: string;
    name: string;
    scopes: string[];
    /** optional tenant/workspace binding. */
    workspace?: string;
    createdAt: string;
    expiresAt?: string;
    lastUsedAt?: string;
}

export interface GatewayAdminTokenRecord extends GatewayAdminTokenSummary {
    /** SHA-256 of the token secret; the plaintext is never stored. */
    hash: string;
}

export const GATEWAY_ADMIN_TOKEN_STORE = token<GatewayAdminTokenStore>('GATEWAY_ADMIN_TOKEN_STORE');

function hashSecret(secret: string): string {
    return crypto.createHash('sha256').update(secret).digest('hex');
}

function randomId(): string {
    return crypto.randomBytes(8).toString('hex');
}

function randomSecret(): string {
    return crypto.randomBytes(24).toString('base64url');
}

function summary(record: GatewayAdminTokenRecord): GatewayAdminTokenSummary {
    const { hash: _hash, ...rest } = record;
    return rest;
}

/**
 * Scoped admin personal access tokens for CI/GitOps.
 *
 * Tokens are `gwa_<id>_<secret>`; only the SHA-256 of the secret is stored.
 * Scopes use `resource:action` strings (or `*` for full admin).
 */
export abstract class GatewayAdminTokenStore {
    abstract create(name: string, scopes: string[], expiresAt?: string, workspace?: string): Promise<{ token: string; record: GatewayAdminTokenSummary }>;
    abstract verify(token: string): Promise<GatewayAdminTokenRecord | undefined>;
    abstract list(): Promise<GatewayAdminTokenSummary[]>;
    abstract revoke(id: string): Promise<boolean>;
    flush?(): Promise<void>;
}

export class InMemoryGatewayAdminTokenStore extends GatewayAdminTokenStore {
    private readonly records = new Map<string, GatewayAdminTokenRecord>();

    async create(name: string, scopes: string[], expiresAt?: string, workspace?: string): Promise<{ token: string; record: GatewayAdminTokenSummary }> {
        const id = randomId();
        const secret = randomSecret();
        const record: GatewayAdminTokenRecord = {
            id,
            name: name || `token-${id}`,
            scopes: scopes.slice(),
            workspace,
            createdAt: new Date().toISOString(),
            expiresAt,
            hash: hashSecret(secret)
        };
        this.records.set(id, record);
        return { token: `gwa_${id}_${secret}`, record: summary({ ...record }) };
    }

    async verify(token: string): Promise<GatewayAdminTokenRecord | undefined> {
        const parsed = parseToken(token);
        if (!parsed) {
            return undefined;
        }
        const record = this.records.get(parsed.id);
        if (!record || !safeEqual(record.hash, hashSecret(parsed.secret))) {
            return undefined;
        }
        if (record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) {
            return undefined;
        }
        record.lastUsedAt = new Date().toISOString();
        return { ...record, scopes: record.scopes.slice() };
    }

    async list(): Promise<GatewayAdminTokenSummary[]> {
        return Array.from(this.records.values())
            .map(record => summary({ ...record }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    async revoke(id: string): Promise<boolean> {
        return this.records.delete(id);
    }
}

interface FileTokenDocument {
    version: 1;
    tokens: GatewayAdminTokenRecord[];
}

/** JSON-file token store for standalone admin persistence. */
export class FileGatewayAdminTokenStore extends GatewayAdminTokenStore {
    private loaded?: Promise<void>;
    private readonly records = new Map<string, GatewayAdminTokenRecord>();
    private writes: Promise<void> = Promise.resolve();

    constructor(private readonly file: string) {
        super();
    }

    async create(name: string, scopes: string[], expiresAt?: string, workspace?: string): Promise<{ token: string; record: GatewayAdminTokenSummary }> {
        await this.ready();
        const id = randomId();
        const secret = randomSecret();
        const record: GatewayAdminTokenRecord = {
            id,
            name: name || `token-${id}`,
            scopes: scopes.slice(),
            workspace,
            createdAt: new Date().toISOString(),
            expiresAt,
            hash: hashSecret(secret)
        };
        this.records.set(id, record);
        await this.persist();
        return { token: `gwa_${id}_${secret}`, record: summary({ ...record }) };
    }

    async verify(token: string): Promise<GatewayAdminTokenRecord | undefined> {
        await this.ready();
        const parsed = parseToken(token);
        if (!parsed) {
            return undefined;
        }
        const record = this.records.get(parsed.id);
        if (!record || !safeEqual(record.hash, hashSecret(parsed.secret))) {
            return undefined;
        }
        if (record.expiresAt && Date.parse(record.expiresAt) <= Date.now()) {
            return undefined;
        }
        record.lastUsedAt = new Date().toISOString();
        return { ...record, scopes: record.scopes.slice() };
    }

    async list(): Promise<GatewayAdminTokenSummary[]> {
        await this.ready();
        return Array.from(this.records.values())
            .map(record => summary({ ...record }))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    async revoke(id: string): Promise<boolean> {
        await this.ready();
        const removed = this.records.delete(id);
        if (removed) {
            await this.persist();
        }
        return removed;
    }

    async flush(): Promise<void> {
        await this.ready();
        await this.writes;
    }

    private ready(): Promise<void> {
        this.loaded ??= this.load();
        return this.loaded;
    }

    private async load(): Promise<void> {
        try {
            const text = await fs.promises.readFile(this.file, 'utf-8');
            const parsed = JSON.parse(text) as FileTokenDocument | GatewayAdminTokenRecord[];
            const tokens = Array.isArray(parsed) ? parsed : parsed?.tokens;
            if (!Array.isArray(tokens)) {
                throw new Error(`invalid admin token store: ${this.file}`);
            }
            tokens.forEach(record => {
                if (record && typeof record.id === 'string' && typeof record.hash === 'string') {
                    this.records.set(record.id, record);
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
        const document: FileTokenDocument = {
            version: 1,
            tokens: Array.from(this.records.values())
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

function parseToken(token: string): { id: string; secret: string } | undefined {
    const match = /^gwa_([^_]+)_(.+)$/.exec(String(token || ''));
    return match ? { id: match[1], secret: match[2] } : undefined;
}

function safeEqual(hash: string, expected: string): boolean {
    if (hash.length !== expected.length) {
        return false;
    }
    return crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(expected));
}
