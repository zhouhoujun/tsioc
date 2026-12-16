import { Inject, Injectable, OnDestroy, Optional } from '@tsdi/ioc';
import { AGENT_MCP_OPTIONS } from './tokens';
import { AgentMcpServerOptions, McpClient, McpResolvedToolRef, McpToolCallResult, McpToolDescriptor, ResolvedAgentMcpOptions, mergeAgentMcpOptions, toMcpToolName, validateAgentMcpOptions } from './types';
import type { AgentMcpServerApplyResult } from '@tsdi/agent';
import { StdioMcpClient } from './StdioMcpClient';
import { StreamableHttpMcpClient } from './StreamableHttpMcpClient';
import { McpOAuthClient } from './mcp-oauth';

@Injectable()
export class LocalMcpClientRegistry implements OnDestroy {
    private readonly options: ResolvedAgentMcpOptions;
    private readonly clients = new Map<string, McpClient>();
    private readonly toolCache = new Map<string, Promise<McpToolDescriptor[]>>();
    private readonly oauth: McpOAuthClient;

    constructor(
        @Optional() @Inject(AGENT_MCP_OPTIONS, { defaultValue: null }) options?: any
    ) {
        this.options = mergeAgentMcpOptions(options ?? undefined);
        validateAgentMcpOptions(this.options);
        this.oauth = new McpOAuthClient(this.options);
    }

    getOAuthStore() {
        return this.oauth.getStore();
    }

    getOAuthClient(): McpOAuthClient {
        return this.oauth;
    }

    getProviderId(): string {
        return this.options.providerId;
    }

    getServers(): AgentMcpServerOptions[] {
        return this.options.servers.slice();
    }

    /**
     * Drop live clients and cached tool lists for one (or every) server so the
     * next `listTools`/`callTool` reconnects with the current configuration.
     */
    reconnect(serverId?: string): number {
        const ids = serverId !== undefined && serverId !== null && String(serverId).trim()
            ? [String(serverId).trim()]
            : this.options.servers.map(server => server.id);
        for (const id of ids) {
            if (!this.options.servers.some(server => server.id === id)) {
                throw new Error(`MCP server '${id}' is not configured.`);
            }
        }
        for (const id of ids) {
            this.closeServer(id);
        }
        return ids.length;
    }

    /**
     * Replace the configured server list in place. Unchanged servers keep
     * their live clients; edited/removed ones are closed. Static manifest tools
     * (`mcp.<id>.<tool>`) are registered at app startup, so a change to them
     * reports `staticToolsChanged` for the caller to surface as restart-needed.
     */
    replaceServers(servers: AgentMcpServerOptions[]): AgentMcpServerApplyResult {
        const previous = new Map(this.options.servers.map(server => [server.id, server]));
        const beforeStatic = new Set(this.staticToolNames());
        const next = servers.slice();
        const added: string[] = [];
        const removed: string[] = [];
        const changed: string[] = [];
        for (const server of next) {
            const current = previous.get(server.id);
            if (!current) {
                added.push(server.id);
            } else if (JSON.stringify(current) !== JSON.stringify(server)) {
                changed.push(server.id);
                this.closeServer(server.id);
            }
        }
        for (const id of previous.keys()) {
            if (!next.some(server => server.id === id)) {
                removed.push(id);
                this.closeServer(id);
            }
        }
        this.options.servers = next;
        const afterStatic = new Set(this.staticToolNames());
        const staticToolsChanged = beforeStatic.size !== afterStatic.size
            || Array.from(beforeStatic).some(name => !afterStatic.has(name));
        return { added, removed, changed, staticToolsChanged };
    }

    private staticToolNames(): string[] {
        try {
            return this.getStaticManifestToolRefs().map(ref => toMcpToolName(ref.server.id, ref.tool.name));
        } catch {
            return [];
        }
    }

    private closeServer(serverId: string): void {
        const client = this.clients.get(serverId);
        if (client) {
            this.clients.delete(serverId);
            void client.close?.();
        }
        this.toolCache.delete(serverId);
    }

    getServerInstructions(): Array<{ serverId: string; instructions: string }> {
        const results: Array<{ serverId: string; instructions: string }> = [];
        for (const server of this.options.servers) {
            const client = this.clients.get(server.id);
            const instructions = client?.getInstructions?.();
            if (instructions) {
                results.push({ serverId: server.id, instructions });
            }
        }
        return results;
    }

    async listServerTools(serverId: string): Promise<McpToolDescriptor[]> {
        const cached = this.toolCache.get(serverId);
        if (cached) {
            return cached;
        }
        const promise = this.getClient(serverId).listTools()
            .then(tools => this.normalizeTools(serverId, tools))
            .catch(err => {
                this.toolCache.delete(serverId);
                throw err;
            });
        this.toolCache.set(serverId, promise);
        return promise;
    }

    async listAllTools(): Promise<McpResolvedToolRef[]> {
        const refs = await Promise.all(this.getStaticManifestServers().map(async server => {
            const tools = await this.resolveServerTools(server);
            return tools.map(tool => ({ server, tool }));
        }));
        const flattened = refs.flat();
        const seen = new Map<string, string>();
        flattened.forEach(ref => {
            const resolvedName = toMcpToolName(ref.server.id, ref.tool.name);
            const existing = seen.get(resolvedName);
            if (existing) {
                throw new Error(`Duplicate MCP tool name '${resolvedName}' generated from '${existing}' and '${ref.server.id}.${ref.tool.name}'.`);
            }
            seen.set(resolvedName, `${ref.server.id}.${ref.tool.name}`);
        });
        return flattened;
    }

    async callTool(serverId: string, toolName: string, args?: Record<string, any>): Promise<McpToolCallResult> {
        const server = this.getServer(serverId);
        if (!this.isToolAllowed(server, toolName)) {
            throw new Error(`MCP tool '${serverId}.${toolName}' is not declared or allowlisted. To enable it, declare the tool under the server's 'tools' array, or add '${toolName}' to the server's 'allowedTools' array, in settings.json (mcp.servers).`);
        }
        return this.getClient(serverId).callTool(toolName, args);
    }

    getStaticManifestServers(): AgentMcpServerOptions[] {
        return this.getServers().filter(server => !!server.tools?.length);
    }

    getStaticManifestToolRefs(): McpResolvedToolRef[] {
        const refs = this.getStaticManifestServers().flatMap(server =>
            this.normalizeTools(server.id, server.tools ?? []).map(tool => ({ server, tool }))
        );
        const seen = new Map<string, string>();
        refs.forEach(ref => {
            const resolvedName = toMcpToolName(ref.server.id, ref.tool.name);
            const existing = seen.get(resolvedName);
            if (existing) {
                throw new Error(`Duplicate MCP tool name '${resolvedName}' generated from '${existing}' and '${ref.server.id}.${ref.tool.name}'.`);
            }
            seen.set(resolvedName, `${ref.server.id}.${ref.tool.name}`);
        });
        return refs;
    }

    private async resolveServerTools(server: AgentMcpServerOptions): Promise<McpToolDescriptor[]> {
        if (server.tools?.length) {
            return this.normalizeTools(server.id, server.tools);
        }
        return this.listServerTools(server.id);
    }

    onDestroy(): void {
        this.clients.forEach(client => void client.close?.());
        this.clients.clear();
        this.toolCache.clear();
    }

    private normalizeTools(serverId: string, tools: McpToolDescriptor[]): McpToolDescriptor[] {
        const seen = new Set<string>();
        tools.forEach(tool => {
            const name = tool.name?.trim();
            if (!name) {
                throw new Error(`MCP server '${serverId}' returned a tool without a name.`);
            }
            if (seen.has(name)) {
                throw new Error(`MCP server '${serverId}' returned duplicate tool '${name}'.`);
            }
            seen.add(name);
            toMcpToolName(serverId, name);
        });
        return tools.slice();
    }

    private getClient(serverId: string): McpClient {
        const existing = this.clients.get(serverId);
        if (existing) {
            return existing;
        }
        const server = this.getServer(serverId);
        let client = server.client;
        if (!client && server.url) {
            client = new StreamableHttpMcpClient(server, this.options, this.oauth);
        } else if (!client) {
            client = new StdioMcpClient(server, this.options);
        }
        this.clients.set(serverId, client);
        return client;
    }

    private isToolAllowed(server: AgentMcpServerOptions, toolName: string): boolean {
        const normalized = toolName.trim();
        if (!normalized) {
            return false;
        }
        if (server.tools?.some(tool => tool.name === normalized)) {
            return true;
        }
        return server.allowedTools?.includes(normalized) ?? false;
    }

    private getServer(serverId: string): AgentMcpServerOptions {
        const server = this.options.servers.find(item => item.id === serverId);
        if (!server) {
            throw new Error(`MCP server '${serverId}' is not configured.`);
        }
        return server;
    }

}
