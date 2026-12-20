import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { Application } from '@tsdi/core';
import { ServerCommonModule } from '@tsdi/platform-server/common';
import { AGENT_OPTIONS, AgentModelConfigStore, AgentRuntime } from '@tsdi/agent';
import { AgentUiConfigService } from '@tsdi/agent-ui';
import { buildConsoleAgentOptions } from '@tsdi/agent-ui/console';
import { applyPersistedModelProfile, applyPersistedPreferences } from '@tsdi/agent-ui';
import { AgentGatewayModule, GatewayConfig, GatewayServer, PairingStore, provideAgentGateway } from '@tsdi/agent-gateway';
import { readConsoleUiSettings, readWorkspaceRootsFile } from '@tsdi/agent-gateway';
import { AGENT_MODEL_CONFIG_WRITER, buildPairingUrls } from '@tsdi/agent-gateway';
import { AgentCliOptions } from './config';
import { CliAgentUiConfigReader } from './agent-ui-config-reader';
import { buildAgentRuntimeProviders } from './agent-runtime-providers';
import { writeAgentModelConfig } from './model-config-writer';
import { ensureAgentWorkspace } from './run-command';
import { resolveRuntimeContextOptions } from './runtime-context';
import { renderPairingQrForUrls } from './pair-qr';
import { CliUsageError } from './cli-error-format';

export interface AgentServeOptions extends AgentCliOptions {
    webHost?: string;
    webPort?: number | string;
    static?: string;
    token?: string;
    mdns?: boolean;
    allowWorkspace?: string;
    rateLimitMax?: number | string;
    rateLimitWindow?: number | string;
}

export const DEFAULT_WEB_CONSOLE_PORT = 3100;

/**
 * Gateway config for `serve`. A non-loopback bind without an explicit token
 * gets a generated one: exposing the agent API on the LAN unauthenticated
 * would let anyone drive tools.
 */
export function buildServeGatewayConfig(options: AgentServeOptions, staticDir?: string): GatewayConfig {
    const host = String(options.webHost || '127.0.0.1').trim() || '127.0.0.1';
    const rawPort = options.webPort ?? DEFAULT_WEB_CONSOLE_PORT;
    const port = Number(rawPort);
    if (!Number.isInteger(port) || port < 0 || port > 65535) {
        throw new CliUsageError(`Invalid serve port "${String(rawPort)}": expected an integer between 0 and 65535.`);
    }
    let token = String(options.token || '').trim();
    if (!token && !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(host)) {
        token = crypto.randomBytes(16).toString('hex');
    }
    const hasAssets = !!staticDir && fs.existsSync(path.join(staticDir, 'index.html'));
    const rateLimitMax = Number(options.rateLimitMax);
    const rateLimitWindowMs = Number(options.rateLimitWindow);
    return {
        host,
        port,
        authToken: token || undefined,
        staticDir: hasAssets ? staticDir : undefined,
        mdns: options.mdns === true,
        cors: false,
        ...(Number.isFinite(rateLimitMax) && rateLimitMax > 0 ? { rateLimitMax } : {}),
        ...(Number.isFinite(rateLimitWindowMs) && rateLimitWindowMs > 0 ? { rateLimitWindowMs } : {})
    };
}

/**
 * Gateway config for `/web` in a local TUI. Keeps a stable default port so the
 * browser origin (and its stored auth token/bookmarks) survives restarts;
 * `webPort: 0` still opts into an ephemeral port.
 */
export function buildLocalWebGatewayConfig(options: Pick<AgentServeOptions, 'webHost' | 'webPort' | 'token' | 'mdns'>, staticDir?: string): GatewayConfig {
    return {
        ...buildServeGatewayConfig({ ...options, webPort: options.webPort ?? DEFAULT_WEB_CONSOLE_PORT }, staticDir),
        localPrincipalId: 'local-system'
    };
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]', '0.0.0.0', '::', '[::]']);

/** Resolve the browser assets shipped by `@tsdi/agent-ui` (or an explicit directory). */
export function resolveAgentWebDir(explicit?: string): string | undefined {
    const requested = String(explicit || '').trim();
    if (requested) {
        return path.resolve(requested);
    }
    const candidates: string[] = [];
    try {
        candidates.push(path.join(path.dirname(require.resolve('@tsdi/agent-ui/package.json')), 'web'));
    } catch {
        // Bundled builds do not always expose package.json through require.resolve.
    }
    try {
        candidates.push(path.join(path.dirname(require.resolve('@tsdi/agent-ui')), '..', 'web'));
    } catch {
        // Same for the package entry.
    }
    const bin = String((globalThis as { process?: { argv?: string[] } }).process?.argv?.[1] || '');
    if (bin) {
        candidates.push(path.resolve(path.dirname(bin), '..', '..', 'agent-ui', 'web'));
    }
    candidates.push(path.resolve(process.cwd(), 'node_modules/@tsdi/agent-ui/web'));
    return candidates.find(candidate => fs.existsSync(path.join(candidate, 'index.html')));
}

function displayHost(host: string): string {
    return LOOPBACK_HOSTS.has(host) ? '127.0.0.1' : host;
}

/**
 * Headless agent + web console: no terminal UI. The browser pairs once for the
 * bearer token; a terminal can join with `tsdi-agent attach <url> --token`.
 */
export async function runAgentServe(options: AgentServeOptions = {}): Promise<any> {
    const config = new AgentUiConfigService(new CliAgentUiConfigReader(), options);
    const resolved = config.resolve(options);
    const context = await resolveRuntimeContextOptions(resolved);
    await ensureAgentWorkspace(resolved);
    const runtimeAgentOptions = buildConsoleAgentOptions(resolved, options, {});
    const allowedWorkspaces = String(options.allowWorkspace || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean)
        .map(item => path.resolve(item));
    // Roots added from the browser persist under the config root so a restart
    // keeps the same project list; the launch workspace stays the default.
    const workspaceRootsFile = path.join(resolved.root, 'workspace-roots.json');
    const persistedRoots = readWorkspaceRootsFile(workspaceRootsFile);
    runtimeAgentOptions.workspaceRoots = [...new Set([path.resolve(resolved.workspace), ...allowedWorkspaces, ...persistedRoots])];
    const policies = context.policy?.policies ?? [];
    if (policies.length) {
        runtimeAgentOptions.policy = { ...(runtimeAgentOptions.policy || {}), policies: [...(runtimeAgentOptions.policy?.policies || []), ...policies] };
    }
    if (options.deferToolSchemas) {
        runtimeAgentOptions.tools = { ...(runtimeAgentOptions.tools || {}), deferToolSchemas: true };
    }
    if (context.references) {
        runtimeAgentOptions.references = context.references;
    }
    if (context.plugins) {
        runtimeAgentOptions.plugins = context.plugins;
    }
    if (context.warming) {
        runtimeAgentOptions.warming = context.warming;
    }
    const persistedConsole = readConsoleUiSettings(resolved.workspace);
    applyPersistedPreferences(runtimeAgentOptions, persistedConsole);
    if (!String(options.model || '').trim() && !String(options.provider || '').trim()) {
        applyPersistedModelProfile(runtimeAgentOptions, persistedConsole.modelProfile);
    }
    const staticDir = resolveAgentWebDir(options.static);
    if (!staticDir) {
        process.stderr.write('Web assets not found; run "npm run build:web" in @tsdi/agent-ui or pass --static <dir>.\n');
    }
    const gatewayConfig = buildServeGatewayConfig(options, staticDir);
    gatewayConfig.workspaceRootsFile = workspaceRootsFile;
    gatewayConfig.workspace = path.resolve(resolved.workspace);
    gatewayConfig.workspaceRoots = runtimeAgentOptions.workspaceRoots;
    const host = String(gatewayConfig.host || '127.0.0.1');
    const port = Number(gatewayConfig.port || 3100);
    const token = String(gatewayConfig.authToken || '');

    const app = await Application.run(AgentGatewayModule, {
        deps: [ServerCommonModule],
        providers: [
            ...provideAgentGateway(gatewayConfig),
            ...buildAgentRuntimeProviders(config, resolved, options),
            { provide: AGENT_OPTIONS, useValue: runtimeAgentOptions },
            {
                provide: AGENT_MODEL_CONFIG_WRITER,
                useFactory: (store: AgentModelConfigStore) => async (model: Record<string, any>) => {
                    writeAgentModelConfig(resolved.root, model);
                    await store.save(model as any);
                },
                deps: [AgentModelConfigStore]
            }
        ]
    });

    const approvalManager = app.get(AgentRuntime)?.approvalManager as any;
    if (Array.isArray(persistedConsole.approvalAllowRules) && persistedConsole.approvalAllowRules.length) {
        // `serve` owns the turn process; restore durable project allow rules
        // before the first browser/attach turn runs.
        approvalManager?.setAllowRules?.(persistedConsole.approvalAllowRules);
    }
    for (const [sessionId, rules] of Object.entries(persistedConsole.sessionApprovalRules || {})) {
        approvalManager?.setSessionRules?.(sessionId, rules as any);
    }
    const gateway = app.get(GatewayServer) as GatewayServer;
    const address = gateway.address();
    const base = `http://${displayHost(host)}:${address?.port ?? port}`;
    const pairing = app.get(PairingStore) as PairingStore;
    const entry = pairing.generate();
    const pairingUrls = buildPairingUrls({ host, port } as any, entry.code, address?.port);
    const lines = [
        '',
        `  TSDI Agent web console: ${base}/`,
        `  Pairing link (one-time, 5 minutes):`,
        ...(pairingUrls.map((url: string) => `    ${url}`)),
        token ? `  Terminal: tsdi-agent attach ${base} --token ${token}` : `  Terminal: tsdi-agent attach ${base}`,
        ...(gatewayConfig.mdns ? [`  Discover (mDNS): tsdi-agent attach --mdns`] : []),
        ''
    ];
    const qr = process.stdout.isTTY ? renderPairingQrForUrls(pairingUrls) : '';
    if (qr) {
        lines.push(...qr.split('\n').map((line: string) => `  ${line}`), '');
    }
    process.stdout.write(lines.join('\n'));

    let closing = false;
    const stop = async (): Promise<void> => {
        if (closing) {
            return;
        }
        closing = true;
        try {
            await app.close();
        } catch {
            // Shutdown is best-effort; the process must still exit.
        }
        process.exit(0);
    };
    process.once('SIGINT', () => { void stop(); });
    process.once('SIGTERM', () => { void stop(); });
    return app;
}
