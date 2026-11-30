import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import {
    FileGatewayAdminTokenStore,
    InMemoryGatewayAdminTokenStore
} from '../src/token-store';

describe('GatewayAdminTokenStore', () => {
    let dir: string;
    let file: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-admin-tokens-'));
        file = path.join(dir, 'tokens.json');
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    it('creates, verifies, lists and revokes in-memory tokens', async () => {
        const store = new InMemoryGatewayAdminTokenStore();
        const created = await store.create('ci', ['routes:read', 'config:apply']);
        expect(created.token.startsWith('gwa_')).toBe(true);
        expect(created.record.scopes).toEqual(['routes:read', 'config:apply']);

        const verified = await store.verify(created.token);
        expect(verified?.id).toBe(created.record.id);
        expect((await store.list()).length).toBe(1);

        expect(await store.revoke(created.record.id)).toBe(true);
        expect(await store.verify(created.token)).toBeUndefined();
        expect(await store.list()).toEqual([]);
    });

    it('rejects wrong, malformed and expired tokens', async () => {
        const store = new InMemoryGatewayAdminTokenStore();
        const created = await store.create('ci', ['routes:read']);
        expect(await store.verify('gwa_bad_value')).toBeUndefined();
        expect(await store.verify(created.token.replace(/_.*$/, '_wrong'))).toBeUndefined();

        const expired = await store.create('old', ['routes:read'], new Date(Date.now() - 1000).toISOString());
        expect(await store.verify(expired.token)).toBeUndefined();
    });

    it('persists only hashed secrets across instances', async () => {
        const store = new FileGatewayAdminTokenStore(file);
        const created = await store.create('ci', ['*']);
        await store.flush();

        const text = await fs.promises.readFile(file, 'utf-8');
        expect(text).not.toContain(created.token);
        expect(text).toContain('hash');

        const reopened = new FileGatewayAdminTokenStore(file);
        expect((await reopened.verify(created.token))?.name).toBe('ci');
        expect((await reopened.list()).map(item => item.id)).toEqual([created.record.id]);
        expect(await reopened.revoke(created.record.id)).toBe(true);
        expect(await reopened.verify(created.token)).toBeUndefined();
    });
});
