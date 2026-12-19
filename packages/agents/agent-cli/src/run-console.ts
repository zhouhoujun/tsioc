/**
 * @file CLI TUI launcher — platform adapter over @tsdi/agent-ui/console.
 *
 * CLI-specific concerns: config resolution, workspace ensuring, and the Node
 * platform providers. TUI orchestration and console UI state are owned by
 * @tsdi/agent-ui/console.
 */
import {
    AgentUiConfigService,
    AgentConsoleSessionState,
    formatAgentUiNoticeFromContext
} from '@tsdi/agent-ui';
import {
    runAgentConsole as runConsoleTui,
    createDefaultConsoleUi,
    AgentConsoleLaunchTarget,
    notifyConsoleHost
} from '@tsdi/agent-ui/console';
import {
    AgentAppServerModule,
    AgentGatewayModule,
    AGENT_MODEL_CONFIG_WRITER,
    GatewayBootstrap,
    GatewayServer,
    MdnsServiceDiscovery,
    PairingStore,
    SessionOwnerStore,
    buildPairingUrls,
    provideAgentGateway,
    startApprovalRemoteServer
} from '@tsdi/agent-gateway';
import { ServerCommonModule } from '@tsdi/platform-server/common';
import { AgentModelConfigStore, ApprovalManager } from '@tsdi/agent';
import { AgentCliOptions } from './config';
import { resolveSessionOption } from './last-session';
import { resolveRuntimeContextOptions } from './runtime-context';
import { CliAgentUiConfigReader } from './agent-ui-config-reader';
import { ensureAgentWorkspace } from './run-command';
import { buildAgentRuntimeProviders } from './agent-runtime-providers';
import { buildServeGatewayConfig, resolveAgentWebDir } from './serve';
import { writeAgentModelConfig } from './model-config-writer';
import { renderPairingQrForUrls } from './pair-qr';
import { tmpdir } from 'os';
import { join, resolve } from 'path';

// Re-export types for backward compatibility
export { AgentConsoleLaunchTarget as AgentCliUiTarget } from '@tsdi/agent-ui/console';

export interface AgentAttachOptions extends AgentCliOptions {
    gatewayUrl?: string;
    token?: string;
    mdns?: boolean;
    mdnsDomain?: string;
    mdnsServiceType?: string;
    mdnsTimeout?: string | number;
}

export interface AgentGatewayDiscoverer {
    discover(options: { serviceType?: string; domain?: string; timeoutMs?: number }): Promise<Array<{ url: string }>>;
}

export async function resolveAgentAttachUrl(
    explicitUrl: string | undefined,
    options: AgentAttachOptions,
    discoverer: AgentGatewayDiscoverer = new MdnsServiceDiscovery()
): Promise<string> {
    const direct = String(explicitUrl || options.gatewayUrl || process.env.TSDI_AGENT_GATEWAY_URL || '').trim().replace(/\/+$/, '');
    if (direct) {
        if (!/^https?:\/\//i.test(direct)) throw new Error('Gateway URL must use http:// or https://.');
        return direct;
    }
    if (!options.mdns) throw new Error('Provide a gateway URL or enable --mdns discovery.');
    const gateways = await discoverer.discover({
        serviceType: options.mdnsServiceType,
        domain: options.mdnsDomain,
        timeoutMs: Number(options.mdnsTimeout || 1000)
    });
    if (!gateways.length) throw new Error('No agent gateway discovered through mDNS.');
    return gateways[0].url.replace(/\/+$/, '');
}

export async function runAgentAttach(
    explicitUrl: string | undefined,
    options: AgentAttachOptions,
    discoverer?: AgentGatewayDiscoverer,
    runner: (options: AgentCliOptions) => Promise<any> = runAgentConsole
): Promise<string> {
    const gatewayUrl = await resolveAgentAttachUrl(explicitUrl, options, discoverer);
    await runner({ ...options, gatewayUrl } as AgentCliOptions);
    return gatewayUrl;
}

export function createDefaultAgentCliConsoleUi(): AgentConsoleLaunchTarget {
    return createDefaultConsoleUi();
}

export async function runAgentConsole(
    options: AgentCliOptions = {},
    agentOptions: any = {},
    extraProviders: any[] = [],
    ui: AgentConsoleLaunchTarget = createDefaultConsoleUi()
): Promise<void> {
    const config = new AgentUiConfigService(new CliAgentUiConfigReader(), options);
    const resolved = config.resolve(options);
    const context = await resolveRuntimeContextOptions(resolved);
    // An explicit id opens that session. A bare `--session` or no flag restores
    // the workspace's last active session and its open tab set; without any
    // record the console creates a fresh session. Attach must not reuse a local
    // workspace record when joining a remote gateway.
    if (!String((options as AgentAttachOptions).gatewayUrl || '').trim()) {
        options = { ...options, session: resolveSessionOption((options as any).session, resolved.workspace) };
    }
    await ensureAgentWorkspace(resolved);
    const gatewayUrl = String((options as AgentAttachOptions).gatewayUrl || '').trim().replace(/\/+$/, '');

    const webOptions = options as any;
    const webEnabled = webOptions.web === true;
    if (webEnabled && gatewayUrl) {
        throw new Error('chat --web cannot be combined with attach; run it in a local console.');
    }
    const webStatic = resolveAgentWebDir(webOptions.webStatic);
    // `/web` in a plain local console starts the same-runtime web console on
    // demand; `chat --web` only decides whether to start it at launch.
    const webConfig = gatewayUrl
        ? null
        : { ...buildServeGatewayConfig({ webHost: webOptions.webHost, webPort: webOptions.webPort ?? 0, token: webOptions.webToken, mdns: webOptions.webMdns } as any, webStatic), localPrincipalId: 'local-system' };
    let appContext: any;
    let webRuntime: { pairing: PairingStore; port: number; host: string } | null = null;
    const ensureWebRuntime = async (): Promise<{ pairing: PairingStore; port: number; host: string } | null> => {
        if (webRuntime) {
            return webRuntime;
        }
        if (!webConfig || !appContext?.get) {
            return null;
        }
        const gateway = appContext.get(GatewayServer) as GatewayServer | undefined;
        if (!gateway) {
            return null;
        }
        if (!gateway.address?.()) {
            const bootstrap = appContext.get(GatewayBootstrap) as GatewayBootstrap | undefined;
            await bootstrap?.start?.();
        }
        const address = gateway.address?.();
        webRuntime = {
            pairing: (appContext.get(PairingStore) as PairingStore) || new PairingStore(),
            port: address?.port ?? Number(webConfig.port),
            host: String(webConfig.host || '127.0.0.1')
        };
        return webRuntime;
    };
    const localPair = webConfig ? async () => {
        const runtime = await ensureWebRuntime();
        if (!runtime) {
            return null;
        }
        const entry = runtime.pairing.generate();
        const urls = buildPairingUrls({ host: runtime.host, port: runtime.port } as any, entry.code, runtime.port);
        return urls.length ? { urls, qr: renderPairingQrForUrls(urls), code: entry.code, expiresAt: entry.expiresAt } : null;
    } : undefined;
    const gatewayPort = Number((options as AgentGatewayOptions).gatewayPort || 0);
    const gatewayToken = String((options as AgentGatewayOptions).gatewayToken || '').trim();
    const approverEnv = String(process.env.TSDI_AGENT_APPROVER_TOKENS || '').trim();
    if (gatewayPort > 0 && !gatewayToken && !approverEnv) {
        throw new Error('Remote approvals need a token: pass --gateway-token <token> or set TSDI_AGENT_APPROVER_TOKENS="id=token".');
    }

    const policies = context.policy?.policies ?? [];
    const effectiveAgentOptions = {
        ...agentOptions,
        ...(policies.length ? { policy: { ...(agentOptions?.policy || {}), policies: [...(agentOptions?.policy?.policies || []), ...policies] } } : {}),
        ...(context.references ? { references: context.references } : {}), ...(context.plugins ? { plugins: context.plugins } : {}), ...(context.warming ? { warming: context.warming } : {}),
        ...(options.deferToolSchemas ? { tools: { ...(agentOptions?.tools || {}), deferToolSchemas: true } } : {})
    };
    if (webConfig) {
        webConfig.workspace = resolve(resolved.workspace);
        webConfig.workspaceRoots = Array.from(new Set([
            resolve(resolved.workspace),
            ...(((effectiveAgentOptions as any).workspaceRoots || []) as string[]).map(item => resolve(String(item)))
        ]));
    }
    const ctx = await runConsoleTui(resolved, options, effectiveAgentOptions, [
        ...buildAgentRuntimeProviders(config, resolved, options, gatewayUrl ? join(tmpdir(), `tsdi-agent-attach-${process.pid}`) : undefined),
        ...(gatewayUrl ? [] : [{
            provide: AGENT_MODEL_CONFIG_WRITER,
            useFactory: (store: AgentModelConfigStore) => async (model: Record<string, any>) => {
                // settings.json stays the durable backup (it also moves API keys
                // into the credential store); the DB is the primary source.
                writeAgentModelConfig(resolved.root, model);
                await store.save(model as any);
            },
            deps: [AgentModelConfigStore]
        }]),
        ...extraProviders,
        ...(webConfig ? provideAgentGateway(webConfig) : [])
    ], ui, {
        deps: gatewayUrl ? [ServerCommonModule] : [ServerCommonModule, AgentAppServerModule, ...(webConfig ? [AgentGatewayModule] : [])],
        persistCommandOutput: true,
        pair: gatewayUrl ? async () => {
            const response = await fetch(`${gatewayUrl}/api/pair/create`, {
                method: 'POST',
                headers: (options as AgentAttachOptions).token ? { Authorization: `Bearer ${(options as AgentAttachOptions).token}` } : {}
            });
            if (!response.ok) {
                return null;
            }
            const payload = await response.json() as { code?: string; expiresAt?: number; urls?: string[] };
            const urls = Array.isArray(payload.urls) ? payload.urls.map(String).filter(Boolean) : [];
            return urls.length ? { url: urls[0], urls, qr: renderPairingQrForUrls(urls), code: payload.code, expiresAt: payload.expiresAt } : null;
        } : localPair,
        restart: (sessionId: string) => {
            // Re-enter this launcher in-process once the old app has restored
            // the terminal. A child process would outlive the shell's job and
            // race the interactive shell for the TTY.
            void runAgentConsole({ ...options, session: sessionId }, agentOptions, extraProviders, ui);
        }
    });

    appContext = ctx;
    if (webConfig && webEnabled) {
        await ensureWebRuntime();
    }

    if (gatewayPort > 0) {
        const manager = ctx?.get ? ctx.get(ApprovalManager) : undefined;
        const owners = ctx?.get ? ctx.get(SessionOwnerStore) : undefined;
        // Write through the bootstrapped console state: `ctx.get(...)` resolves
        // root-injector instances whose state never renders.
        const notice = (key: string, params?: Record<string, any>) => {
            const text = formatAgentUiNoticeFromContext(ctx, key, params);
            if (!notifyConsoleHost(ctx, text)) {
                ctx?.get?.(AgentConsoleSessionState)?.setNotice(text);
            }
        };
        if (!manager) {
            notice('remoteApprovalsUnavailable');
        } else {
            try {
                const handle = await startApprovalRemoteServer({
                    manager,
                    owners,
                    port: gatewayPort,
                    host: (options as AgentGatewayOptions).gatewayHost,
                    authToken: gatewayToken || undefined
                });
                notice('remoteApprovalsApi', { url: `http://${handle.host}:${handle.port}` });
            } catch (error) {
                notice('remoteApprovalsFailed', {
                    error: error instanceof Error ? error.message : String(error)
                });
            }
        }
    }

    return ctx;
}

/** TUI remote-approval flags (`tsdi-agent chat --gateway-port …`). */
export interface AgentGatewayOptions extends AgentCliOptions {
    gatewayPort?: number | string;
    gatewayHost?: string;
    gatewayToken?: string;
}
