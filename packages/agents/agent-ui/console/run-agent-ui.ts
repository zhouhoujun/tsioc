import { Application, ApplicationRunners } from '@tsdi/core';
import { FileAdapter } from '@tsdi/common';
import { AGENT_OPTIONS, AgentModelConfigBootstrap, AgentSchedulerBootstrap } from '@tsdi/agent';
import {
    ConsoleTerminalInputHandler,
    ConsoleTerminalSurfaceAccessor as PlatformConsoleTerminalSurfaceAccessor,
    ConsoleTerminalSurfaceLifecycle,
    ConsoleTerminalApplicationLifecycleService
} from '@tsdi/components/console';
import {
    AgentUiModule,
    WorkspaceMentionsProvider,
    PathProvider,
    SettingsStore,
    ThemeStore,
    RawModeStore,
    KeymapStore,
    StashStore,
    ConsoleTerminalSurfaceAccessor
} from '@tsdi/agent-ui';

export interface AgentUiApplicationOptions {
    consoleModule?: any;
    agentOptions?: any;
    deps?: any[];
    providers?: any[];
}

export async function runAgentTUI(
    ui: any,
    options: AgentUiApplicationOptions = {}
): Promise<any> {
    const consoleDeps = options.consoleModule ? [options.consoleModule] : [];
    return Application.run({
        module: {
            imports: [AgentUiModule, ...consoleDeps, ...(options.deps || [])],
            providers: [
                {
                    provide: ConsoleTerminalInputHandler,
                    deps: [ApplicationRunners],
                    useFactory: (runners: ApplicationRunners) => runners.getRef(ui)?.instance
                },
                {
                    provide: ConsoleTerminalSurfaceLifecycle,
                    deps: [ApplicationRunners],
                    useFactory: (runners: ApplicationRunners) => runners.getRef(ui)?.instance
                },
                {
                    provide: ConsoleTerminalSurfaceAccessor,
                    deps: [PlatformConsoleTerminalSurfaceAccessor],
                    useFactory: (surface: PlatformConsoleTerminalSurfaceAccessor) => surface
                },
                {
                    provide: WorkspaceMentionsProvider,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new WorkspaceMentionsProvider(fileAdapter || undefined)
                },
                // File-backed console stores must be built in the application
                // injector: module-level providers cannot see the host's
                // FileAdapter, so `@Optional()` injection left them with no
                // adapter and every `/settings` / `/theme` / `/keymap` save
                // silently no-opped in the real TUI.
                {
                    provide: PathProvider,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter) => new PathProvider(fileAdapter)
                },
                {
                    provide: SettingsStore,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new SettingsStore(fileAdapter || undefined)
                },
                {
                    provide: ThemeStore,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new ThemeStore(fileAdapter || undefined)
                },
                {
                    provide: RawModeStore,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new RawModeStore(fileAdapter || undefined)
                },
                {
                    provide: KeymapStore,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new KeymapStore(fileAdapter || undefined)
                },
                {
                    provide: StashStore,
                    deps: [FileAdapter],
                    useFactory: (fileAdapter: FileAdapter | null) => new StashStore(fileAdapter || undefined)
                },
                ...(options.providers || []),
                ...(options.agentOptions ? [{ provide: AGENT_OPTIONS, useValue: options.agentOptions }] : [])
            ],
            bootstrap: [AgentModelConfigBootstrap, AgentSchedulerBootstrap, ui, ConsoleTerminalApplicationLifecycleService]
        }
    });
}
