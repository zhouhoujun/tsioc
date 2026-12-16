import {
    AgentMcpServerOptions,
    AgentMcpServerDraft,
    AgentMcpSettingsError,
    McpOAuthClient,
    McpOAuthCredentialStore,
    listAgentMcpServers,
    mergeAgentMcpOptions,
    readAgentMcpServers,
    removeAgentMcpServer,
    resolveAgentRoot,
    saveAgentMcpServer
} from '@tsdi/agent-tools';
import { AgentCliOptions } from './config';

export interface AgentMcpCliOptions extends AgentCliOptions {
    args?: string;
    url?: string;
    command?: string;
    header?: string | string[];
    bearerToken?: string;
    clientId?: string;
    scope?: string;
    title?: string;
    allow?: string | string[];
    json?: boolean;
}

function parseHeaders(values?: string | string[]): Record<string, string> | undefined {
    const entries = Array.isArray(values) ? values : (values ? [values] : []);
    const headers: Record<string, string> = {};
    entries.forEach(entry => {
        const separator = entry.indexOf('=');
        if (separator <= 0) {
            throw new Error(`Invalid header '${entry}': expected name=value.`);
        }
        headers[entry.slice(0, separator).trim()] = entry.slice(separator + 1).trim();
    });
    return Object.keys(headers).length ? headers : undefined;
}

function normalizeToolNames(values?: string | string[]): string[] {
    const entries = Array.isArray(values) ? values : (values ? [values] : []);
    const seen = new Set<string>();
    const names: string[] = [];
    entries.forEach(entry => {
        const name = String(entry ?? '').trim();
        if (name && !seen.has(name)) {
            seen.add(name);
            names.push(name);
        }
    });
    return names;
}

function cliMcpError(error: unknown, options: AgentMcpCliOptions): Error {
    if (!(error instanceof AgentMcpSettingsError)) {
        return error instanceof Error ? error : new Error(String(error));
    }
    switch (error.code) {
        case 'invalidId':
            return new Error('MCP server id must be a non-empty string using letters, numbers, underscore, or dash.');
        case 'transportRequired':
            return new Error('MCP server requires either --url (remote) or --command (stdio).');
        case 'transportConflict':
            return new Error('MCP server cannot have both --url and --command.');
        case 'invalidUrl':
            return new Error(`Invalid url '${options.url ?? ''}': must be an absolute http(s) URL.`);
        default:
            return new Error('MCP timeout must be a positive number of milliseconds.');
    }
}

export async function runMcpAdd(options: AgentMcpCliOptions): Promise<void> {
    const id = String(options.args || '').trim();
    const headers = parseHeaders(options.header);
    const allowedTools = normalizeToolNames(options.allow);
    const draft: AgentMcpServerDraft = {
        id,
        ...(options.title ? { title: options.title } : {}),
        ...(options.url ? { url: options.url } : {}),
        ...(options.command ? { command: options.command } : {}),
        ...(headers ? { headers } : {}),
        ...(options.bearerToken ? { bearerToken: options.bearerToken } : {}),
        ...(options.clientId ? { clientId: options.clientId } : {}),
        ...(options.scope ? { scope: options.scope } : {}),
        ...(allowedTools.length ? { allowedTools } : {})
    };
    // Re-adding without --allow keeps the stored allowlist; auth follows the
    // flags passed this time (no flags clears it), matching the CLI contract.
    let saved: ReturnType<typeof saveAgentMcpServer>;
    try {
        saved = saveAgentMcpServer(resolveAgentRoot(options.root), draft, { preserveAuth: false });
    } catch (error) {
        throw cliMcpError(error, options);
    }
    const server = saved.serversRaw.find(item => item.id === saved.server.id)!;
    process.stdout.write(`MCP server '${server.id}' saved to ${saved.path}\n`);
    process.stdout.write(server.url
        ? `Transport: streamable HTTP (${server.url})\n`
        : `Transport: stdio (${[server.command, ...(server.args ?? [])].join(' ')})\n`);
    if (server.allowedTools?.length) {
        process.stdout.write(`Allowed tools: ${server.allowedTools.join(', ')}\n`);
    }
}

export async function runMcpList(options: AgentMcpCliOptions): Promise<void> {
    const servers = listAgentMcpServers(resolveAgentRoot(options.root));
    if (options.json) {
        process.stdout.write(JSON.stringify({
            servers: servers.map(server => ({
                id: server.id,
                title: server.title,
                url: server.url,
                command: server.command,
                auth: server.auth,
                authenticated: server.authenticated,
                allowedTools: server.allowedTools
            }))
        }, null, 2) + '\n');
        return;
    }
    if (!servers.length) {
        process.stdout.write('No MCP servers configured.\n');
        return;
    }
    process.stdout.write(`MCP servers (${servers.length}):\n`);
    servers.forEach(server => {
        const transport = server.url ?? (server.command ? `stdio: ${server.command}` : 'custom client');
        const status = server.authenticated ? 'authenticated' : (server.auth === 'oauth' ? 'needs auth' : '-');
        const allow = server.allowedTools.length ? `  |  allow: ${server.allowedTools.join(',')}` : '';
        process.stdout.write(`  ${server.id}  |  ${transport}  |  auth: ${server.auth} (${status})${allow}\n`);
    });
}

export async function runMcpAuth(options: AgentMcpCliOptions): Promise<void> {
    const id = options.args?.trim();
    if (!id) {
        throw new Error('MCP auth requires a server id.');
    }
    const servers = readAgentMcpServers(resolveAgentRoot(options.root));
    const server = servers.find(item => item.id === id);
    if (!server) {
        throw new Error(`MCP server '${id}' is not configured. Run 'tsdi-agent mcp add ${id} --url <url>' first.`);
    }
    if (!server.url) {
        throw new Error(`MCP server '${id}' is a stdio server; OAuth authorization applies to remote (url) servers only.`);
    }
    if (server.auth?.type === 'bearer') {
        throw new Error(`MCP server '${id}' uses bearer auth; no OAuth flow needed.`);
    }
    const config: AgentMcpServerOptions = {
        ...server,
        auth: server.auth ?? { type: 'oauth', clientId: options.clientId ?? '' }
    };
    if (!config.auth?.clientId) {
        throw new Error(`MCP server '${id}' requires a clientId for OAuth. Configure it with 'tsdi-agent mcp add ${id} --url <url> --client-id <id>' or pass --client-id.`);
    }
    const resolved = mergeAgentMcpOptions({
        servers: [config],
        // Keep the OAuth credential store under the same root `mcp list` reads
        // from, so `mcp auth --root <dir>` is reflected by `mcp list --root <dir>`
        // (without this the token was written to the default root's store).
        credentialsPath: `${resolveAgentRoot(options.root)}/mcp-credentials.json`
    });
    const oauth = new McpOAuthClient(resolved, { interaction: undefined });
    const ok = await oauth.authorizeAndStore(config);
    process.stdout.write(ok
        ? `MCP server '${id}' authorized; token stored.\n`
        : `MCP server '${id}' did not complete authorization.\n`);
}

export async function runMcpLogout(options: AgentMcpCliOptions): Promise<void> {
    const id = options.args?.trim();
    if (!id) {
        throw new Error('MCP logout requires a server id.');
    }
    const store = new McpOAuthCredentialStore(`${resolveAgentRoot(options.root)}/mcp-credentials.json`);
    if (store.delete(id)) {
        process.stdout.write(`MCP server '${id}' credentials removed.\n`);
    } else {
        process.stdout.write(`MCP server '${id}' had no stored credentials.\n`);
    }
}

export async function runMcpRemove(options: AgentMcpCliOptions): Promise<void> {
    const id = options.args?.trim();
    if (!id) {
        throw new Error('MCP remove requires a server id.');
    }
    const removed = removeAgentMcpServer(resolveAgentRoot(options.root), id);
    if (!removed.removed) {
        process.stdout.write(`MCP server '${id}' is not configured.\n`);
        return;
    }
    process.stdout.write(`MCP server '${id}' removed.\n`);
}
