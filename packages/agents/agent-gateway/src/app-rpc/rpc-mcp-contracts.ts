import type { AgentRpcContract } from './rpc-contracts-types';
import { listMcpServersFromRpc, reconnectMcpServerFromRpc, removeMcpServerFromRpc, saveMcpServerFromRpc } from './mcp-servers-rpc';

/**
 * MCP server configuration contracts (`mcp.server.*`).
 *
 * Split from `rpc-contract-definitions.ts` to keep that descriptor file inside
 * the source-size budget; ids, schemas and handlers stay in lockstep through
 * `MCP_CONTRACT_METHOD_IDS`.
 */
export const MCP_CONTRACT_METHOD_IDS = [
    'mcp.server.list',
    'mcp.server.save',
    'mcp.server.remove',
    'mcp.server.reconnect'
] as const;

const MCP_DEFINITIONS: Record<typeof MCP_CONTRACT_METHOD_IDS[number], Omit<AgentRpcContract, 'method'>> = {
    'mcp.server.list': {
        description: 'List configured MCP servers (safe projection: transport, auth type, allowlist; no secrets).',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { servers: { type: 'array' }, root: { type: 'string' } } },
        handler: ({ host }) => listMcpServersFromRpc(host)
    },
    'mcp.server.save': {
        description: 'Add or edit one MCP server in settings.json and apply it to the running runtime when possible.',
        paramsSchema: {
            type: 'object',
            properties: { server: { type: 'object' }, preserveAuth: { type: 'boolean' } },
            required: ['server']
        },
        resultSchema: {
            type: 'object',
            properties: {
                server: { type: 'object' },
                servers: { type: 'array' },
                path: { type: 'string' },
                created: { type: 'boolean' },
                live: { type: 'boolean' },
                restartRequired: { type: 'boolean' }
            }
        },
        handler: ({ params, host }) => saveMcpServerFromRpc(host, params)
    },
    'mcp.server.remove': {
        description: 'Remove one MCP server from settings.json and apply the remaining list to the running runtime.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
        resultSchema: {
            type: 'object',
            properties: {
                removed: { type: 'boolean' },
                servers: { type: 'array' },
                path: { type: 'string' },
                live: { type: 'boolean' },
                restartRequired: { type: 'boolean' }
            }
        },
        handler: ({ params, host }) => removeMcpServerFromRpc(host, params)
    },
    'mcp.server.reconnect': {
        description: 'Drop live MCP client/tool caches for one server (or all) so the next call reconnects.',
        paramsSchema: { type: 'object', properties: { id: { type: 'string' } } },
        resultSchema: { type: 'object', properties: { id: { type: 'string' }, reconnected: { type: 'number' } } },
        handler: ({ params, host }) => reconnectMcpServerFromRpc(host, params)
    }
};

export const MCP_CONTRACTS: AgentRpcContract[] = MCP_CONTRACT_METHOD_IDS.map(method => ({
    method,
    ...MCP_DEFINITIONS[method]
}));
