import expect = require('expect');
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { DataSource } from 'typeorm';
import { Suite, Test } from '@tsdi/unit';
import { AgentMessageEntity, AgentScheduledTaskEntity, AgentSessionEntity } from '../src/memory/entities';
import { AGENT_BASELINE_MIGRATION_ID, runAgentMigrations } from '../src/memory/migrations/AgentMigrationRunner';

const ENTITIES = [AgentSessionEntity, AgentMessageEntity, AgentScheduledTaskEntity];
const MIGRATION_IDS = [
    AGENT_BASELINE_MIGRATION_ID,
    '20261123_0002_session_inbox',
    '20261123_0003_session_lease',
    '20261130_0004_session_execution',
    '20261130_0005_session_events',
    '20261201_0001_media_blobs',
    '20261201_0002_background_task_input',
    '20261212_0001_model_config',
    '20261216_0001_scheduled_task_name'
];

function dataSource(location: string | undefined, synchronize: boolean): DataSource {
    return new DataSource({
        type: 'sqljs' as any,
        ...(location ? { location, autoSave: true } : { autoSave: false }),
        synchronize,
        autoLoadEntities: false as any,
        entities: ENTITIES
    } as any);
}

@Suite('agent database migrations')
export class AgentMigrationsTest {
    @Test('a new database gets the baseline schema and journal')
    async createsBaseline() {
        const source = dataSource(undefined, false);
        await source.initialize();
        try {
            const result = await runAgentMigrations(source);
            expect(result.applied).toEqual(MIGRATION_IDS);
            const runner = source.createQueryRunner();
            expect(await runner.hasTable(source.getMetadata(AgentSessionEntity).tableName)).toEqual(true);
            expect(await runner.hasTable(source.getMetadata(AgentMessageEntity).tableName)).toEqual(true);
            expect(await runner.hasTable('agent_session_inbox')).toEqual(true);
            expect(await runner.hasTable('agent_session_lease')).toEqual(true);
            expect(await runner.hasTable('agent_session_execution')).toEqual(true);
            expect(await runner.hasTable('agent_session_event')).toEqual(true);
            expect(await runner.hasColumn(source.getMetadata(AgentScheduledTaskEntity).tableName, 'name')).toEqual(true);
            expect((await runner.query('SELECT id FROM agent_migration')).map((row: any) => row.id))
                .toEqual(MIGRATION_IDS);
            await runner.release();
            expect((await runAgentMigrations(source)).applied).toEqual([]);
        } finally {
            await source.destroy();
        }
    }

    @Test('an existing synchronize-created database keeps its rows')
    async preservesLegacyRows() {
        const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'agent-migration-'));
        const location = path.join(root, 'agent.db');
        const legacy = dataSource(location, true);
        await legacy.initialize();
        const sessionTable = legacy.getMetadata(AgentSessionEntity).tableName;
        await legacy.query(
            `INSERT INTO ${sessionTable} (id, sessionId, createdAt, updatedAt) VALUES (?, ?, ?, ?)`,
            ['id-1', 'chat-1', 1, 2]
        );
        await legacy.destroy();

        const reopened = dataSource(location, false);
        await reopened.initialize();
        try {
            const result = await runAgentMigrations(reopened);
            expect(result.applied).toEqual(MIGRATION_IDS);
            const reopenedTable = reopened.getMetadata(AgentSessionEntity).tableName;
            expect(await reopened.query(`SELECT sessionId FROM ${reopenedTable}`)).toEqual([{ sessionId: 'chat-1' }]);
        } finally {
            await reopened.destroy();
            await fs.promises.rm(root, { recursive: true, force: true });
        }
    }

    @Test('adds the scheduled task name column without losing existing rows')
    async upgradesScheduledTasks() {
        const root = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'agent-migration-sched-'));
        const location = path.join(root, 'agent.db');
        const legacy = dataSource(location, true);
        await legacy.initialize();
        const sessionTable = legacy.getMetadata(AgentSessionEntity).tableName;
        const scheduledTable = legacy.getMetadata(AgentScheduledTaskEntity).tableName;
        await legacy.query(
            `INSERT INTO ${sessionTable} (id, sessionId, createdAt, updatedAt) VALUES (?, ?, ?, ?)`,
            ['id-1', 'chat-1', 1, 2]
        );
        // Simulate a pre-name scheduled task table (baseline entity columns minus `name`).
        await legacy.query(`CREATE TABLE legacy_scheduled AS SELECT * FROM ${scheduledTable}`);
        await legacy.query(`DROP TABLE ${scheduledTable}`);
        await legacy.query(`CREATE TABLE ${scheduledTable} (
            id varchar PRIMARY KEY NOT NULL,
            sessionId varchar NOT NULL,
            prompt text NOT NULL,
            runAt bigint,
            intervalMs int,
            cronExpr text,
            scheduleType varchar,
            cancelled boolean NOT NULL DEFAULT 0,
            paused boolean NOT NULL DEFAULT 0,
            running boolean NOT NULL DEFAULT 0,
            createdAt bigint,
            updatedAt bigint,
            lastRunAt bigint,
            nextRunAt bigint,
            runCount int,
            failureCount int,
            lastError text,
            maxAttempts int,
            retryBackoffMs int,
            retryBackoffMultiplier int,
            manualRecoveryRequired boolean NOT NULL DEFAULT 0,
            alertOnFailure boolean NOT NULL DEFAULT 0
        )`);
        await legacy.query(
            `INSERT INTO ${scheduledTable} (id, sessionId, prompt, runAt, cancelled, paused, running, runCount, failureCount) VALUES (?, ?, ?, ?, 0, 0, 0, 0, 0)`,
            ['job-1', 'chat-1', 'legacy prompt', Date.now() + 60_000]
        );
        await legacy.query(`DROP TABLE legacy_scheduled`);
        await legacy.destroy();

        const reopened = dataSource(location, false);
        await reopened.initialize();
        try {
            const result = await runAgentMigrations(reopened);
            expect(result.applied).toEqual(MIGRATION_IDS);
            const runner = reopened.createQueryRunner();
            const table = reopened.getMetadata(AgentScheduledTaskEntity).tableName;
            expect(await runner.hasColumn(table, 'name')).toEqual(true);
            const rows = await reopened.query(`SELECT id, prompt, name FROM ${table}`);
            expect(rows.length).toEqual(1);
            expect(rows[0].id).toEqual('job-1');
            expect(rows[0].prompt).toEqual('legacy prompt');
            expect(rows[0].name == null).toEqual(true);
            await runner.release();
        } finally {
            await reopened.destroy();
            await fs.promises.rm(root, { recursive: true, force: true });
        }
    }

    @Test('refuses to bootstrap over an unrelated non-empty database')
    async refusesForeignDatabase() {
        const source = dataSource(undefined, false);
        await source.initialize();
        try {
            const messageTable = source.getMetadata(AgentMessageEntity).tableName;
            await source.query(`CREATE TABLE ${messageTable} (id varchar(191) PRIMARY KEY)`);
            let thrown: any = null;
            try {
                await runAgentMigrations(source);
            } catch (error) {
                thrown = error;
            }
            expect(thrown).toBeTruthy();
            expect(String(thrown?.message || thrown)).toContain('refusing to bootstrap');
        } finally {
            await source.destroy();
        }
    }
}
