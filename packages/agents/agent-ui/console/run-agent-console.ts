/**
 * @file Generic TUI console launch functions — platform-independent.
 *
 * This module owns the TUI orchestration that was previously in agent-cli.
 * agent-cli now calls these functions directly.
 */
import { mergeAgentOptions, resolveAgentRenderPolicy, AgentHookCommandExecutor, AGENT_CONSOLE_APP_RPC, AgentRuntime, WorktreeManager } from '@tsdi/agent';
import { FileAdapter } from '@tsdi/common';
import { ReactiveEffect } from '@tsdi/components';
import { TuiConsoleModule, ConsoleTerminalSurfaceLifecycle, ConsoleTerminalSurfaceLifecycleService } from '@tsdi/components/console';
import {
    AgentConsoleComponent,
    AgentConsoleSessionState,
    AgentUiResolvedConfig,
    BoundedFileCommandOutputStore,
    HttpAgentConsoleAppRpc,
    isAgentConsoleThemeName,
    setHostConsoleNotice
} from '@tsdi/agent-ui';
import { runAgentTUI } from './run-agent-ui';
import { installAgentConsoleTuiAttention } from './attention';
import { AgentConsoleTabAttentionStream } from '../src/AgentConsoleTabAttentionStream';
import { resolveTerminalColorScheme } from '../src/AgentConsoleSystemTheme';

/**
 * Launch target for a console TUI application.
 */
export interface AgentConsoleLaunchTarget {
    entry: any;
    consoleModule: any;
    providers?: any[];
}

/**
 * Console UI configuration subset relevant to TUI launch.
 * Mirrors the shape returned by AgentUiConfigService.resolve().
 */
export type AgentConsoleResolvedConfig = AgentUiResolvedConfig;

/**
 * Options for runAgentConsole.
 */
export interface AgentConsoleRunOptions {
    session?: string;
    gatewayUrl?: string;
    token?: string;
    [key: string]: any;
}

/**
 * Host-supplied extras that the console adapter cannot resolve on its own:
 * platform modules to import and whether to persist command output.
 */
export interface AgentConsoleLaunchExtras {
    deps?: any[];
    persistCommandOutput?: boolean;
    /** `/restart` relaunch hook supplied by the host process (the CLI spawns a fresh TUI). */
    restart?: (sessionId: string) => void;
    /** `/pair` mints a one-time browser link for the running web console. */
    pair?: () => Promise<{ url?: string; urls?: string[]; qr?: string; code?: string; expiresAt?: number } | null>;
}

/**
 * Create the default console UI target using TuiConsoleModule.
 */
export function createDefaultConsoleUi(): AgentConsoleLaunchTarget {
    return {
        entry: AgentConsoleComponent,
        consoleModule: TuiConsoleModule,
        providers: []
    };
}

/**
 * Resolve explicit session ID from bootstrap turn or options.
 */
export function resolveExplicitSessionId(options: AgentConsoleRunOptions = {}, agentOptions: any = {}): string | undefined {
    const explicitSessionId = String(options.session || '').trim();
    if (explicitSessionId) {
        return explicitSessionId;
    }
    const bootstrap = agentOptions?.bootstrapTurn;
    const bootstrapSessionId = String(bootstrap?.sessionId || '').trim();
    return bootstrap?.enabled === true && bootstrapSessionId ? bootstrapSessionId : undefined;
}

/**
 * Build agent options for the console TUI from resolved config.
 */
export function buildConsoleAgentOptions(
    resolved: AgentConsoleResolvedConfig,
    options: AgentConsoleRunOptions = {},
    agentOptions: any = {}
): any {
    const modelConfig = resolved.model;
    const tui = resolved.tui;
    const terminalEnv = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
    const sessionId = resolveExplicitSessionId(options, agentOptions);
    const merged = mergeAgentOptions({
        ...agentOptions,
        workspace: agentOptions?.workspace || resolved.workspace,
        hooks: resolved.hooks,
        hooksRoot: resolved.root,
        trustedProjectsRoot: resolved.root,
        instructionDocs: agentOptions?.instructionDocs ?? resolved.instructionDocs,
        model: {
            provider: modelConfig.provider,
            model: modelConfig.model,
            baseUrl: modelConfig.baseUrl,
            apiKey: modelConfig.apiKey,
            apiKeyEnv: modelConfig.apiKeyEnv,
            timeoutMs: modelConfig.timeoutMs,
            temperature: modelConfig.temperature,
            maxTokens: modelConfig.maxTokens,
            headers: modelConfig.headers,
            thinkingBudget: modelConfig.thinkingBudget,
            reasoning: modelConfig.reasoning,
            defaultProfile: modelConfig.defaultProfile,
            profiles: modelConfig.profiles,
            routes: modelConfig.routes,
            complexityRouting: modelConfig.complexityRouting,
            complexityThresholds: modelConfig.complexityThresholds,
            explicitModel: (modelConfig as any).explicitModel,
            ...(agentOptions?.model || {})
        },
        bootstrapTurn: {
            ...(agentOptions?.bootstrapTurn || {}),
            sessionId
        },
        ui: {
            ...(agentOptions?.ui || {}),
            themeName: tui?.theme && isAgentConsoleThemeName(tui.theme) ? tui.theme : agentOptions?.ui?.themeName,
            systemColorScheme: resolveTerminalColorScheme(terminalEnv?.COLORFGBG),
            keymap: tui?.keybinds ?? agentOptions?.ui?.keymap,
            terminalTitle: tui?.terminalTitle ?? agentOptions?.ui?.terminalTitle,
            rawMode: tui?.rawMode ?? agentOptions?.ui?.rawMode,
            console: {
                ...resolveAgentRenderPolicy(agentOptions).value,
                ...(agentOptions?.ui?.console || {}),
                workspace: agentOptions?.ui?.console?.workspace || resolved.workspace,
                workingPresentation: 'compact',
                showMessageTimestamps: false,
                messageToggleInteraction: 'enter',
                messageLayout: 'viewport'
            }
        }
    });
    // No resolved session id means the host did not choose a resume. Do not
    // carry a bootstrap turn (which may contain prior transcript/tool payloads).
    if (!sessionId) {
        // mergeAgentOptions supplies a default `sessionId: "default"`; an
        // implicit default must not be mistaken for an explicit resume.
        merged.bootstrapTurn = {
            ...(merged.bootstrapTurn || {}),
            enabled: false,
            sessionId: ''
        };
    }
    return merged;
}

/**
 * Run the console TUI application.
 *
 * Owns the console-side orchestration: console agent options, remote-RPC wiring,
 * the TUI launch, and command-output persistence. Hosts (CLI, desktop, VS Code)
 * pass platform providers through `extraProviders` and platform modules through
 * `extras.deps`; they should not touch `AgentConsoleSessionState` themselves.
 */
export async function runAgentConsole(
    resolved: AgentConsoleResolvedConfig,
    options: AgentConsoleRunOptions = {},
    agentOptions: any = {},
    extraProviders: any[] = [],
    ui: AgentConsoleLaunchTarget = createDefaultConsoleUi(),
    extras: AgentConsoleLaunchExtras = {}
): Promise<any> {
    const runtimeAgentOptions = buildConsoleAgentOptions(resolved, options, agentOptions);
    const gatewayUrl = String(options.gatewayUrl || '').trim().replace(/\/+$/, '');
    const remoteProviders = gatewayUrl ? [{
        provide: AGENT_CONSOLE_APP_RPC,
        useValue: new HttpAgentConsoleAppRpc({ baseUrl: gatewayUrl, token: options.token })
    }] : [];
    const ctx = await runAgentTUI(ui.entry, {
        consoleModule: ui.consoleModule,
        agentOptions: runtimeAgentOptions,
        deps: extras.deps ?? [],
        providers: [
            ...remoteProviders,
            ...(ui.providers || []),
            ...extraProviders
        ]
    });

    if (gatewayUrl) {
        const state = resolveBootstrappedConsole(ctx)?.sessionState ?? ctx?.get?.(AgentConsoleSessionState);
        const effect = ctx?.get?.(ReactiveEffect) as ReactiveEffect | undefined;
        if (state && effect) {
            const stream = new AgentConsoleTabAttentionStream({ baseUrl: gatewayUrl, token: options.token }, state, () => state.sessionId);
            const scope = effect.createScope();
            scope.run(() => effect.run(() => stream.watch([state.sessionId, ...(state.openSessionIds || [])])));
            ctx.onDestroy(() => { scope.dispose(); stream.dispose(); });
        }
    }

    if (extras.pair) {
        try {
            const bootstrapped = resolveBootstrappedConsole(ctx)?.sessionState
                ?? (ctx?.get ? ctx.get(AgentConsoleSessionState) : undefined);
            if (bootstrapped) {
                bootstrapped.pairAction = extras.pair;
            }
        } catch {
            // Without a rendered state `/pair` simply reports that no web console runs.
        }
    }

    if (extras.restart) {
        try {
            const bootstrapped = resolveBootstrappedConsole(ctx)?.sessionState
                ?? (ctx?.get ? ctx.get(AgentConsoleSessionState) : undefined);
            if (bootstrapped) {
                bootstrapped.restartAction = extras.restart;
            }
        } catch {
            // A host without a restart hook simply keeps `/restart` unavailable.
        }
    }

    // TUI attention notifications share the browser contract: approvals,
    // pending questions and turn completion fire only when configured, and the
    // derived counts are read inside the shared ReactiveEffect.
    try {
        const tui = resolved.tui;
        const notifications = tui?.attention?.notifications === true;
        const sound = tui?.attentionSound === true;
        const state = resolveBootstrappedConsole(ctx)?.sessionState
            ?? (ctx?.get ? ctx.get(AgentConsoleSessionState) : undefined);
        if (state && (notifications || sound) && ctx?.get) {
            const effect = ctx.get(ReactiveEffect) as ReactiveEffect | undefined;
            const terminal = ctx.get(ConsoleTerminalSurfaceLifecycleService) as ConsoleTerminalSurfaceLifecycleService | undefined;
            if (effect) {
                installAgentConsoleTuiAttention({
                    state,
                    effect,
                    notifications,
                    sound,
                    notify: (title, body) => terminal?.notifyTerminal?.(title, body),
                    bell: () => terminal?.ringTerminalBell?.()
                });
            }
        }
    } catch {
        // Notifications are best-effort; a host without terminal support keeps starting.
    }

    try {
        const bootstrapped = resolveBootstrappedConsole(ctx)?.sessionState
            ?? (ctx?.get ? ctx.get(AgentConsoleSessionState) : undefined);
        const runtime = ctx?.get ? ctx.get(AgentRuntime) : undefined;
        if (bootstrapped && runtime) {
            const manager = new WorktreeManager(bootstrapped.workspace);
            bootstrapped.worktreeCommand = async (request: { action: 'create' | 'list' | 'merge' | 'remove'; name?: string; force?: boolean; activate?: boolean }) => {
                if (request.action === 'list') {
                    return { action: 'list' as const, items: await manager.list() };
                }
                if (request.action === 'merge') {
                    await manager.merge(request.name!);
                    return { action: 'merge' as const };
                }
                if (request.action === 'remove') {
                    await manager.remove(request.name!, request.force === true);
                    return { action: 'remove' as const };
                }
                const created = await manager.create(request.name!);
                if (request.activate !== false) {
                    await runtime.setSessionWorkspace(bootstrapped.sessionId, created.path);
                    bootstrapped.workspace = created.path;
                }
                return { action: 'create' as const, path: created.path, branch: created.branch };
            };
        }
    } catch {
        // A host without worktree support keeps `/worktree` unavailable.
    }

    if (extras.persistCommandOutput) {
        try {
            const sessionState = resolveBootstrappedConsole(ctx)?.sessionState
                ?? (ctx?.get ? ctx.get(AgentConsoleSessionState) : undefined);
            const fileAdapter = ctx?.get ? ctx.get(FileAdapter) : undefined;
            if (sessionState && fileAdapter) {
                sessionState.setCommandOutputStore(new BoundedFileCommandOutputStore(
                    fileAdapter,
                    resolved.workspace,
                    undefined,
                    undefined,
                    runtimeAgentOptions.policy
                ));
                await sessionState.loadCommandOutputHistory();
            }
        } catch {
            // Command-output persistence is best-effort; never break TUI startup.
        }
    }

    return ctx;
}

/**
 * The bootstrapped console component instance.
 *
 * Components are created with their own injector, so `ctx.get(AgentConsoleComponent)`
 * and `ctx.get(AgentConsoleSessionState)` resolve **root** instances whose state is
 * not the one the view renders (measured: `rootVsBoot=false`). Startup writes made
 * there are invisible — the approvals notice never appeared and command-output
 * history was never persisted. The runner exposes the bootstrapped instance as
 * `ConsoleTerminalSurfaceLifecycle`.
 */
export function resolveBootstrappedConsole(ctx: any): any {
    try {
        return ctx?.get ? ctx.get(ConsoleTerminalSurfaceLifecycle) : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Set a host-side notice on the running TUI.
 *
 * @returns `true` when the bootstrapped state accepted it (the caller needs no
 *          root-state fallback).
 */
export function notifyConsoleHost(ctx: any, message: string): boolean {
    return setHostConsoleNotice(resolveBootstrappedConsole(ctx), message);
}
