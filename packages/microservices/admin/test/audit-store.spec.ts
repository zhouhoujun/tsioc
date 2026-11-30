import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import expect = require('expect');
import { InMemoryWorkflowDefinitionStore } from '@tsdi/activities';
import { GatewayRuntime } from '@tsdi/gateway';
import { FileGatewayAdminAuditStore, InMemoryGatewayAdminAuditStore } from '../src/audit-store';
import { GatewayAdminController } from '../src/controller';

describe('GatewayAdminAuditStore', () => {
    let dir: string;
    let file: string;

    beforeEach(async () => {
        dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'tsdi-admin-audit-'));
        file = path.join(dir, 'audit.jsonl');
    });

    afterEach(async () => {
        await fs.promises.rm(dir, { recursive: true, force: true });
    });

    it('appends JSONL entries and lists newest first across instances', async () => {
        const store = new FileGatewayAdminAuditStore(file);
        await store.append({ timestamp: 't1', action: 'routes.update', target: '1 route' });
        await store.append({ timestamp: 't2', action: 'config.apply', target: 'v2' });
        await store.flush();

        const reopened = new FileGatewayAdminAuditStore(file);
        expect((await reopened.list()).map(entry => entry.action)).toEqual(['config.apply', 'routes.update']);
        expect((await reopened.list(1)).map(entry => entry.action)).toEqual(['config.apply']);
    });

    it('keeps earlier entries when the final line is truncated', async () => {
        const store = new FileGatewayAdminAuditStore(file);
        await store.append({ timestamp: 't1', action: 'one' });
        await store.flush();
        await fs.promises.appendFile(file, '{"timestamp":"broken"', 'utf-8');

        expect((await store.list()).map(entry => entry.action)).toEqual(['one']);
    });

    it('in-memory store bounds history', async () => {
        const store = new InMemoryGatewayAdminAuditStore(2);
        store.append({ timestamp: 't1', action: 'one' });
        store.append({ timestamp: 't2', action: 'two' });
        store.append({ timestamp: 't3', action: 'three' });
        expect((await store.list()).map(entry => entry.action)).toEqual(['three', 'two']);
    });

    it('controller persists mutations to the audit store', async () => {
        const store = new FileGatewayAdminAuditStore(file);
        const controller = new GatewayAdminController(
            new GatewayRuntime(),
            { routes: [] },
            new InMemoryWorkflowDefinitionStore(),
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            undefined,
            store
        );

        controller.updateRoutes({ routes: [{ path: '/api', service: 'svc' }] });
        await store.flush();
        const history = await controller.getAuditHistory();
        expect(history[0]).toMatchObject({ action: 'routes.update' });
        expect((await store.list())[0]).toMatchObject({ action: 'routes.update' });
    });
});
