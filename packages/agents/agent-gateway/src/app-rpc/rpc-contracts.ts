export * from './rpc-contract-definitions';
export * from './rpc-contracts-types';
import { AGENT_RPC_CONTRACTS, AGENT_RPC_CONTRACT_METHOD_IDS } from './rpc-contract-definitions';
import type { AgentRpcContract } from './rpc-contracts-types';

const CONTRACT_BY_METHOD = new Map(AGENT_RPC_CONTRACTS.map(contract => [contract.method, contract]));

export function resolveAgentRpcContract(method: string): AgentRpcContract | undefined {
    return CONTRACT_BY_METHOD.get(method);
}

/** P3.2: descriptor-derived contract schemas advertised by `app.capabilities`. */
export function buildAgentRpcContractSchemas() {
    return {
        contractVersion: 1,
        methods: Object.fromEntries(AGENT_RPC_CONTRACTS.map(contract => [contract.method, {
            description: contract.description,
            params: contract.paramsSchema ?? { type: 'object' as const },
            result: contract.resultSchema ?? { type: 'object' as const }
        }]))
    };
}

/** P4: standalone JSON Schema document derived from the same descriptors. */
export function buildAgentRpcJsonSchema() {
    const methods = Object.fromEntries(AGENT_RPC_CONTRACTS.map(contract => [contract.method, {
        description: contract.description,
        params: contract.paramsSchema ?? { type: 'object' as const },
        result: contract.resultSchema ?? { type: 'object' as const }
    }]));
    return {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        $id: 'https://tsdi.dev/schemas/agent-rpc.json',
        title: 'TSDI Agent JSON-RPC',
        protocolVersion: 1,
        contractVersion: 1,
        methods
    };
}
