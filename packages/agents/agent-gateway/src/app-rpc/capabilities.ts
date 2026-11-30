import { AGENT_RPC_CONTRACT_METHOD_IDS, buildAgentRpcContractSchemas } from './rpc-contracts';
import { GatewayCapabilityRegistry } from '@tsdi/gateway-kit';

/**
 * JSON-RPC methods the gateway answers.
 *
 * The literal tuple is the contract for typed clients (`AgentAppRpcMethod`),
 * the registry is the runtime capability source, and `app.capabilities`
 * exposes both shape-compatible (methods unchanged) and descriptor metadata.
 */
const AGENT_APP_RPC_METHOD_IDS = [
    'app.ping',
    'app.capabilities',
    'app.state',
    'app.inputHistory.get',
    'app.inputHistory.put',
    'session.create',
    'session.exists',
    'session.fork',
    'session.list',
    'session.import',
    'session.message.send',
    'session.message.list',
    'session.list_projects',
    'session.list_threads',
    'nav.query',
    'session.messages',
    'session.search',
    'session.side_question',
    'session.undo_turn',
    'session.redo_turn',
    'session.delete',
    'session.export',
    'settings.ui.set',
    'settings.ui.get',
    'settings.store.get',
    'settings.store.set',
    'run.turn',
    'run.turn_stream',
    'run.cancel',
    ...AGENT_RPC_CONTRACT_METHOD_IDS,
    'model.catalog',
    'todo.get',
    'coding_task.list',
] as const;

/** Union of every JSON-RPC method this gateway answers (typed clients). */
export type AgentAppRpcMethod = typeof AGENT_APP_RPC_METHOD_IDS[number];

export const AGENT_APP_RPC_CAPABILITIES = new GatewayCapabilityRegistry(
    AGENT_APP_RPC_METHOD_IDS.map(id => ({ id, kind: 'rpc' as const }))
);

/** Ordered method ids for `app.capabilities`. */
export const AGENT_APP_RPC_METHODS: string[] = AGENT_APP_RPC_CAPABILITIES.methods();

/** Minimal transport a typed client talks to (HTTP JSON-RPC, stdio, WS). */
export interface AgentAppRpcTransport {
    request(method: string, params?: any): Promise<any>;
}

export interface AgentAppRpcClient {
    request<M extends AgentAppRpcMethod>(method: M, params?: unknown): Promise<any>;
    readonly methods: readonly AgentAppRpcMethod[];
    has(method: string): boolean;
}

/**
 * Typed wrapper around a JSON-RPC transport: method names are checked at
 * compile time against `AgentAppRpcMethod` while the transport stays generic.
 */
export function createAgentAppRpcClient(transport: AgentAppRpcTransport): AgentAppRpcClient {
    return {
        request: (method, params) => transport.request(method, params),
        methods: AGENT_APP_RPC_METHODS as readonly AgentAppRpcMethod[],
        has: method => AGENT_APP_RPC_CAPABILITIES.has(method)
    };
}

/**
 * `app.capabilities` payload: protocol/version/features plus the registry
 * descriptors. `methods` keeps the historical shape clients already parse.
 */
export function buildAgentAppRpcCapabilities() {
    return {
        protocol: 'json-rpc-2.0',
        protocolVersion: 1,
        transports: ['http', 'stdio', 'ws'],
        features: { sse: true, ws: true, approvals: true, queue: true },
        methods: AGENT_APP_RPC_METHODS,
        descriptors: AGENT_APP_RPC_CAPABILITIES.list(),
        contractSchemas: buildAgentRpcContractSchemas(),
        streamingMethods: ['run.turn_stream']
    };
}
