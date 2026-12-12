import { importProvidersFrom, Module, ModuleWithProviders, Provider } from '@tsdi/ioc';
import { LoggerModule } from '@tsdi/logger';
import { DefaultModuleLoader, ModuleLoader } from '@tsdi/core';
import { TypeOrmModule, TypeormOptions, provideTypeOrm } from '@tsdi/typeorm-adapter';
import { AgentAuditLogEntity, AgentBackgroundTaskEntity, AgentCommandExchangeEntity, AgentCompactionHistoryEntity, AgentDelegationEdgeEntity, AgentEvalReportEntity, AgentGoalEntity, AgentMemoryEntity, AgentMessageEntity, AgentScheduledTaskEntity, AgentSessionEntity, AgentSessionSnapshotEntity, AgentSummaryQualityEntity, AgentTimelineEventEntity, AgentTurnDiagnosticsEntity, AgentTurnHistoryEntity } from './memory/entities';
import { AgentSessionInboxEntity } from './memory/entities-inbox';
import { AgentSessionLeaseEntity } from './memory/entities-lease';
import { AgentSessionExecutionEntity } from './memory/entities-execution';
import { AgentSessionEventEntity } from './memory/entities-session-event';
import { AgentMediaBlobEntity } from './memory/entities-media-blob';
import { AgentModelConfigEntity } from './memory/entities-model-config';
import { resolveEnvHome } from './env';
import { runAgentMigrations } from './memory/migrations/AgentMigrationRunner';

const AGENT_ORM_ENTITIES = [
    AgentSessionEntity, AgentSessionSnapshotEntity, AgentMessageEntity, AgentMemoryEntity,
    AgentScheduledTaskEntity, AgentAuditLogEntity, AgentCompactionHistoryEntity,
    AgentTurnDiagnosticsEntity, AgentSummaryQualityEntity, AgentDelegationEdgeEntity,
    AgentGoalEntity, AgentTimelineEventEntity, AgentBackgroundTaskEntity,
    AgentEvalReportEntity, AgentCommandExchangeEntity, AgentTurnHistoryEntity, AgentSessionInboxEntity, AgentSessionLeaseEntity, AgentSessionExecutionEntity, AgentSessionEventEntity, AgentMediaBlobEntity, AgentModelConfigEntity
];

interface AgentOrmNodeRuntime {
    join(...paths: string[]): string;
    homedir(): string | undefined;
    ensureDirectory(path: string): void;
}

function normalizeOrmPath(input: string): string {
    let value = String(input || '').trim().replace(/\\/g, '/');
    if (!value) {
        return '';
    }
    const hadUncPrefix = value.startsWith('//');
    value = value.replace(/\/+/g, '/');
    if (hadUncPrefix) {
        value = `//${value.replace(/^\/+/, '')}`;
    }
    if (value !== '/' && !/^[a-zA-Z]:\/$/i.test(value)) {
        value = value.replace(/\/+$/, '');
    }
    return value;
}

function joinOrmPath(base: string, fileName: string): string {
    const normalizedBase = normalizeOrmPath(base);
    const normalizedFile = String(fileName || '').replace(/^[\\/]+/, '');
    if (!normalizedBase) {
        return normalizedFile;
    }
    if (!normalizedFile) {
        return normalizedBase;
    }
    return normalizedBase.endsWith('/')
        ? `${normalizedBase}${normalizedFile}`
        : `${normalizedBase}/${normalizedFile}`;
}

function loadNodeOrmRuntime(): AgentOrmNodeRuntime | null {
    try {
        const req = typeof require === 'function' ? require : null;
        if (!req) {
            return null;
        }
        const fs = req('fs');
        const path = req('path');
        return {
            join: (...paths: string[]) => path.join(...paths),
            homedir: () => resolveEnvHome(),
            ensureDirectory: (target: string) => {
                fs.mkdirSync(target, { recursive: true });
            }
        };
    } catch {
        return null;
    }
}



@Module({
    imports: [
        TypeOrmModule.withConnection({
            type: 'sqljs' as any,
            autoLoadEntities: false as any,
            synchronize: false,
            initDb: async (dataSource) => { await runAgentMigrations(dataSource); },
            entities: [...AGENT_ORM_ENTITIES]
        } as TypeormOptions)
    ]
})
export class AgentOrmModule {
    static withConnection(options: TypeormOptions): ModuleWithProviders<AgentOrmModule> {
        return {
            module: AgentOrmModule,
            providers: createAgentOrmProviders(options)
        }
    }

    static withStorageRoot(root: string, fileName = 'agent.db'): ModuleWithProviders<AgentOrmModule> {
        const location = resolveAgentOrmStorageLocation(root, fileName);
        return AgentOrmModule.withConnection({
            type: 'sqljs' as any,
            location,
            autoSave: true,
            autoLoadEntities: false as any,
            synchronize: false,
            initDb: async (dataSource) => { await runAgentMigrations(dataSource); }
        } as TypeormOptions);
    }
}

export function provideAgentOrmStorage(root: string, fileName = 'agent.db'): Provider[] {
    const location = resolveAgentOrmStorageLocation(root, fileName);
    return provideAgentOrm({
        type: 'sqljs' as any,
        location,
        autoSave: true,
        autoLoadEntities: false as any,
        synchronize: false,
        initDb: async (dataSource) => { await runAgentMigrations(dataSource); }
    } as TypeormOptions);
}

function resolveAgentOrmStorageLocation(root: string, fileName: string): string {
    const runtime = loadNodeOrmRuntime();
    const explicitRoot = normalizeOrmPath(root);
    if (explicitRoot) {
        runtime?.ensureDirectory(explicitRoot);
        return runtime?.join ? runtime.join(explicitRoot, fileName) : joinOrmPath(explicitRoot, fileName);
    }
    const home = runtime?.homedir();
    if (!runtime || !home) {
        return joinOrmPath('~/.tsdi-agent', fileName);
    }
    const storageRoot = runtime.join(home, '.tsdi-agent');
    runtime.ensureDirectory(storageRoot);
    return runtime.join(storageRoot, fileName);
}


function createAgentOrmProviders(options: TypeormOptions): Provider[] {
    options.entities ??= [];
    options.entities.push(...AGENT_ORM_ENTITIES);
    return provideTypeOrm(options);
}

export function provideAgentOrm(options: TypeormOptions): Provider[] {
    const initDb = options.initDb;
    const synchronize = options.synchronize === true;
    return [
        importProvidersFrom(LoggerModule),
        { provide: ModuleLoader, useValue: new DefaultModuleLoader() },
        ...createAgentOrmProviders({
            type: 'sqljs' as any,
            autoLoadEntities: false as any,
            synchronize: false,
            ...options,
            ...(initDb
                ? {}
                : synchronize
                    ? {}
                    : { initDb: async (dataSource: any) => { await runAgentMigrations(dataSource); } })
        })
    ];
}
