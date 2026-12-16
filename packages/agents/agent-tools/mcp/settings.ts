import * as fs from 'fs';
import * as path from 'path';
import { AGENT_SETTINGS_FILE, loadAgentRootSettings, type AgentRootSettings } from '../src/settings';
import { AgentMcpOptions, AgentMcpServerOptions, McpServerAuthOptions } from './types';
import { McpOAuthCredentialStore } from './mcp-credentials';

/**
 * `settings.json` MCP server configuration shared by the CLI (`mcp add/remove`)
 * and the gateway (`mcp.server.*` RPCs).
 *
 * Writes are atomic and preserve every unrelated setting field. Views never
 * expose secrets (bearer tokens, headers, env) — only the transport target,
 * auth type and allowlist reach the settings UI.
 */

export type AgentMcpSettingsErrorCode = 'invalidId' | 'transportRequired' | 'transportConflict' | 'invalidUrl' | 'invalidTimeout' | 'invalidRetry' | 'invalidBackoff' | 'notFound';

export class AgentMcpSettingsError extends Error {
    constructor(readonly code: AgentMcpSettingsErrorCode) {
        super(`mcp-settings:${code}`);
        this.name = 'AgentMcpSettingsError';
    }
}

/** Editable server fields; `undefined` keeps the stored value, `null` clears it. */
export interface AgentMcpServerDraft {
    id: string;
    title?: string | null;
    /** Remote endpoint (`http`/`https`); mutually exclusive with `command`. */
    url?: string | null;
    /** Stdio command line (quotes honored) or pre-tokenized argv. */
    command?: string | string[] | null;
    headers?: Record<string, string> | null;
    bearerToken?: string | null;
    clientId?: string | null;
    scope?: string | null;
    allowedTools?: string[] | null;
    timeoutMs?: number | null;
    cwd?: string | null;
    autoReconnect?: boolean | null;
    reconnectMaxAttempts?: number | null;
    reconnectBackoffBaseMs?: number | null;
    reconnectBackoffMaxMs?: number | null;
}

/** Safe projection for the settings UI (no secrets). */
export interface AgentMcpServerView {
    id: string;
    title?: string;
    transport: 'http' | 'stdio';
    /** URL for remote servers, `<command> <args…>` for stdio servers. */
    target: string;
    url?: string;
    command?: string;
    auth: 'none' | 'bearer' | 'oauth';
    /** OAuth token present in `<root>/mcp-credentials.json`. */
    authenticated: boolean;
    allowedTools: string[];
    /** Server declares static `tools` whose `mcp.<id>.<tool>` entries register at startup. */
    hasStaticTools: boolean;
    cwd?: string;
    timeoutMs?: number;
    autoReconnect?: boolean;
    reconnectMaxAttempts?: number;
    reconnectBackoffBaseMs?: number;
    reconnectBackoffMaxMs?: number;
}

/** Split a shell-style command line honoring single/double quotes. */
export function splitAgentMcpCommandLine(value: string): string[] {
    const tokens: string[] = [];
    let current = '';
    let quote: string | null = null;
    let hasToken = false;
    for (const ch of value) {
        if (quote) {
            if (ch === quote) {
                quote = null;
            } else {
                current += ch;
            }
            continue;
        }
        if (ch === '"' || ch === "'") {
            quote = ch;
            hasToken = true;
        } else if (/\s/.test(ch)) {
            if (hasToken) {
                tokens.push(current);
                current = '';
                hasToken = false;
            }
        } else {
            current += ch;
            hasToken = true;
        }
    }
    if (hasToken) {
        tokens.push(current);
    }
    return tokens;
}

function cleanStringList(values?: string[] | null): string[] {
    if (!Array.isArray(values)) {
        return [];
    }
    const seen = new Set<string>();
    const names: string[] = [];
    for (const value of values) {
        const name = String(value ?? '').trim();
        if (name && !seen.has(name)) {
            seen.add(name);
            names.push(name);
        }
    }
    return names;
}

function cleanHeaders(headers: Record<string, string>): Record<string, string> {
    const result: Record<string, string> = {};
    for (const [name, value] of Object.entries(headers || {})) {
        if (typeof value !== 'string') {
            continue;
        }
        const key = String(name || '').trim();
        if (key) {
            result[key] = value;
        }
    }
    return result;
}

function positiveIntField(value: unknown, code: AgentMcpSettingsErrorCode): number | undefined {
    if (value === null || value === undefined) {
        return undefined;
    }
    if (typeof value !== 'number' || !Number.isFinite(value) || !Number.isInteger(value) || value <= 0) {
        throw new AgentMcpSettingsError(code);
    }
    return value;
}

/**
 * Merge a draft into the stored server entry.
 *
 * `preserveAuth` keeps an existing auth block when the draft omits token
 * fields (browser edit forms never echo stored secrets); the CLI passes
 * `false` so re-adding without auth flags clears auth like it always did.
 */
export function normalizeAgentMcpServer(
    draft: AgentMcpServerDraft,
    existing?: AgentMcpServerOptions,
    options?: { preserveAuth?: boolean }
): AgentMcpServerOptions {
    const id = String(draft?.id ?? existing?.id ?? '').trim();
    if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) {
        throw new AgentMcpSettingsError('invalidId');
    }
    const url = typeof draft?.url === 'string' ? draft.url.trim() : '';
    const commandInput = draft?.command;
    const commandTokens = Array.isArray(commandInput)
        ? commandInput.map(String).filter(token => token.length > 0)
        : (typeof commandInput === 'string' && commandInput.trim()
            ? splitAgentMcpCommandLine(commandInput.trim())
            : []);
    const hasUrl = !!url;
    const hasCommand = commandTokens.length > 0;
    if (!hasUrl && !hasCommand) {
        throw new AgentMcpSettingsError('transportRequired');
    }
    if (hasUrl && hasCommand) {
        throw new AgentMcpSettingsError('transportConflict');
    }
    if (hasUrl && !/^https?:\/\/.+/.test(url)) {
        throw new AgentMcpSettingsError('invalidUrl');
    }

    const next: AgentMcpServerOptions = { ...(existing || {}), id } as AgentMcpServerOptions;
    if (draft?.title !== undefined) {
        const title = draft.title === null ? '' : String(draft.title).trim();
        if (title) {
            next.title = title;
        } else {
            delete next.title;
        }
    }
    if (hasUrl) {
        next.url = url;
        delete next.command;
        delete next.args;
    } else {
        next.command = commandTokens[0];
        if (commandTokens.length > 1) {
            next.args = commandTokens.slice(1);
        } else {
            delete next.args;
        }
        delete next.url;
    }
    if (draft?.headers !== undefined) {
        const headers = draft.headers === null ? {} : cleanHeaders(draft.headers);
        if (Object.keys(headers).length) {
            next.headers = headers;
        } else {
            delete next.headers;
        }
    }
    const bearerToken = typeof draft?.bearerToken === 'string' ? draft.bearerToken.trim() : '';
    const clientId = typeof draft?.clientId === 'string' ? draft.clientId.trim() : '';
    if (bearerToken) {
        next.auth = { type: 'bearer', bearerToken };
    } else if (clientId) {
        const scope = typeof draft?.scope === 'string' ? draft.scope.trim() : '';
        const previous: Partial<McpServerAuthOptions> = existing?.auth?.type === 'oauth' ? existing.auth : {};
        next.auth = {
            ...previous,
            type: 'oauth',
            clientId,
            ...(scope ? { scope } : {})
        };
    } else if (options?.preserveAuth !== true) {
        delete next.auth;
    }
    if (draft?.allowedTools !== undefined) {
        const allowed = draft.allowedTools === null ? [] : cleanStringList(draft.allowedTools);
        if (allowed.length) {
            next.allowedTools = allowed;
        } else {
            delete next.allowedTools;
        }
    } else if (existing?.allowedTools?.length) {
        // Re-saving without an explicit allowlist keeps the previous one.
        next.allowedTools = existing.allowedTools.slice();
    }
    if (draft?.timeoutMs !== undefined) {
        if (draft.timeoutMs === null) {
            delete next.timeoutMs;
        } else if (typeof draft.timeoutMs !== 'number' || !isFinite(draft.timeoutMs) || draft.timeoutMs <= 0) {
            throw new AgentMcpSettingsError('invalidTimeout');
        } else {
            next.timeoutMs = Math.round(draft.timeoutMs);
        }
    }
    if (draft?.cwd !== undefined) {
        const cwd = draft.cwd === null ? '' : String(draft.cwd).trim();
        if (cwd) next.cwd = cwd; else delete next.cwd;
    }
    if (draft?.autoReconnect !== undefined) {
        if (draft.autoReconnect === null) {
            delete next.autoReconnect;
        } else if (typeof draft.autoReconnect !== 'boolean') {
            throw new AgentMcpSettingsError('invalidRetry');
        } else {
            next.autoReconnect = draft.autoReconnect;
        }
    }
    if (draft?.reconnectMaxAttempts !== undefined) {
        const attempts = positiveIntField(draft.reconnectMaxAttempts, 'invalidRetry');
        if (attempts !== undefined) next.reconnectMaxAttempts = attempts; else delete next.reconnectMaxAttempts;
    }
    if (draft?.reconnectBackoffBaseMs !== undefined) {
        const base = positiveIntField(draft.reconnectBackoffBaseMs, 'invalidBackoff');
        if (base !== undefined) next.reconnectBackoffBaseMs = base; else delete next.reconnectBackoffBaseMs;
    }
    if (draft?.reconnectBackoffMaxMs !== undefined) {
        const max = positiveIntField(draft.reconnectBackoffMaxMs, 'invalidBackoff');
        if (max !== undefined) next.reconnectBackoffMaxMs = max; else delete next.reconnectBackoffMaxMs;
    }
    return next;
}

function settingsFilePath(root: string): string {
    return path.join(String(root || '').trim(), AGENT_SETTINGS_FILE);
}

function readSettingsFile(root: string): AgentRootSettings {
    return loadAgentRootSettings(settingsFilePath(root));
}

function writeSettingsFile(root: string, settings: AgentRootSettings): string {
    const resolvedRoot = String(root || '').trim();
    const file = settingsFilePath(resolvedRoot);
    fs.mkdirSync(resolvedRoot, { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, 'utf8');
    fs.renameSync(temp, file);
    return file;
}

function mcpServersFrom(settings: AgentRootSettings): AgentMcpServerOptions[] {
    const mcp = settings.mcp as AgentMcpOptions | undefined;
    return Array.isArray(mcp?.servers) ? mcp.servers.slice() : [];
}

function writeMcpServers(root: string, settings: AgentRootSettings, servers: AgentMcpServerOptions[]): string {
    const previous = (settings.mcp && typeof settings.mcp === 'object' && !Array.isArray(settings.mcp)
        ? { ...(settings.mcp as object) }
        : {}) as Record<string, any>;
    previous.servers = servers;
    settings.mcp = previous as AgentMcpOptions;
    return writeSettingsFile(root, settings);
}

/** Stored server entries (including secrets); never send these to the browser. */
export function readAgentMcpServers(root: string): AgentMcpServerOptions[] {
    if (!String(root || '').trim()) {
        return [];
    }
    return mcpServersFrom(readSettingsFile(root));
}

function credentialStore(root: string): McpOAuthCredentialStore {
    return new McpOAuthCredentialStore(path.join(String(root || '').trim(), 'mcp-credentials.json'));
}

function hasCredential(store: McpOAuthCredentialStore, id: string): boolean {
    try {
        return store.has(id);
    } catch {
        return false;
    }
}

export function projectAgentMcpServerView(
    server: AgentMcpServerOptions,
    authenticated: boolean
): AgentMcpServerView {
    const auth = server.auth?.type === 'bearer' || server.auth?.type === 'oauth' ? server.auth.type : 'none';
    const url = String(server.url || '').trim();
    const command = [server.command, ...(server.args || [])].filter(Boolean).join(' ').trim();
    return {
        id: server.id,
        ...(server.title ? { title: server.title } : {}),
        transport: url ? 'http' : 'stdio',
        target: url || command,
        ...(url ? { url } : {}),
        ...(command ? { command } : {}),
        auth,
        authenticated,
        allowedTools: (server.allowedTools || []).slice(),
        hasStaticTools: !!server.tools?.length,
        ...(server.cwd ? { cwd: server.cwd } : {}),
        ...(typeof server.timeoutMs === 'number' ? { timeoutMs: server.timeoutMs } : {}),
        ...(typeof server.autoReconnect === 'boolean' ? { autoReconnect: server.autoReconnect } : {}),
        ...(typeof server.reconnectMaxAttempts === 'number' ? { reconnectMaxAttempts: server.reconnectMaxAttempts } : {}),
        ...(typeof server.reconnectBackoffBaseMs === 'number' ? { reconnectBackoffBaseMs: server.reconnectBackoffBaseMs } : {}),
        ...(typeof server.reconnectBackoffMaxMs === 'number' ? { reconnectBackoffMaxMs: server.reconnectBackoffMaxMs } : {})
    };
}

/** Safe projection of every configured MCP server. */
export function listAgentMcpServers(root: string): AgentMcpServerView[] {
    if (!String(root || '').trim()) {
        return [];
    }
    const store = credentialStore(root);
    return readAgentMcpServers(root).map(server => projectAgentMcpServerView(server, hasCredential(store, server.id)));
}

/** Add or replace one server; returns the safe view plus the raw entries for live apply. */
export function saveAgentMcpServer(
    root: string,
    draft: AgentMcpServerDraft,
    options?: { preserveAuth?: boolean }
): { path: string; created: boolean; server: AgentMcpServerView; servers: AgentMcpServerView[]; serversRaw: AgentMcpServerOptions[] } {
    const resolvedRoot = String(root || '').trim();
    if (!resolvedRoot) {
        throw new Error('Cannot write settings.json: root is required.');
    }
    const settings = readSettingsFile(resolvedRoot);
    const servers = mcpServersFrom(settings);
    const id = String(draft?.id ?? '').trim();
    const existingIndex = servers.findIndex(item => item.id === id);
    const existing = existingIndex >= 0 ? servers[existingIndex] : undefined;
    const server = normalizeAgentMcpServer(draft, existing, options);
    const next = servers.slice();
    if (existingIndex >= 0) {
        next[existingIndex] = server;
    } else {
        next.push(server);
    }
    const file = writeMcpServers(resolvedRoot, settings, next);
    const store = credentialStore(resolvedRoot);
    return {
        path: file,
        created: existingIndex < 0,
        server: projectAgentMcpServerView(server, hasCredential(store, server.id)),
        servers: next.map(entry => projectAgentMcpServerView(entry, hasCredential(store, entry.id))),
        serversRaw: next
    };
}

/** Remove one server by id; other settings and servers are preserved. */
export function removeAgentMcpServer(
    root: string,
    id: string
): { path: string; removed: boolean; servers: AgentMcpServerView[]; serversRaw: AgentMcpServerOptions[] } {
    const resolvedRoot = String(root || '').trim();
    if (!resolvedRoot) {
        throw new Error('Cannot write settings.json: root is required.');
    }
    const settings = readSettingsFile(resolvedRoot);
    const servers = mcpServersFrom(settings);
    const target = String(id || '').trim();
    const remaining = servers.filter(server => server.id !== target);
    if (remaining.length === servers.length) {
        const store = credentialStore(resolvedRoot);
        return {
            path: settingsFilePath(resolvedRoot),
            removed: false,
            servers: servers.map(entry => projectAgentMcpServerView(entry, hasCredential(store, entry.id))),
            serversRaw: servers
        };
    }
    const file = writeMcpServers(resolvedRoot, settings, remaining);
    const store = credentialStore(resolvedRoot);
    return {
        path: file,
        removed: true,
        servers: remaining.map(entry => projectAgentMcpServerView(entry, hasCredential(store, entry.id))),
        serversRaw: remaining
    };
}
