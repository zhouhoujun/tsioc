import type { AgentRpcContract } from './rpc-contracts-types';
import { listHooksTrustFromRpc, writeHooksTrustFromRpc } from './hooks-trust-rpc';
import { listHooksDeclarationsFromRpc, removeHooksDeclarationFromRpc, saveHooksDeclarationFromRpc } from './hooks-declaration-rpc';

/**
 * Lifecycle-hook RPC contracts (`hooks.*`).
 *
 * Split out of `rpc-contract-definitions.ts` to keep that descriptor file
 * inside the source-size budget; ids, schemas and handlers stay in lockstep
 * through `HOOKS_CONTRACT_METHOD_IDS`.
 */
export const HOOKS_CONTRACT_METHOD_IDS = [
    'hooks.list',
    'hooks.trust.list',
    'hooks.trust.write',
    'hooks.declaration.list',
    'hooks.declaration.save',
    'hooks.declaration.remove'
] as const;

const HOOKS_DEFINITIONS: Record<typeof HOOKS_CONTRACT_METHOD_IDS[number], Omit<AgentRpcContract, 'method'>> = {
    'hooks.list': {
        description: 'List hook definitions and trust state.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' } } },
        handler: ({ host }) => host.runtime.getHookSummary?.() ?? []
    },
    'hooks.trust.list': {
        description: 'List declared hooks with trust state.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' } } },
        handler: ({ host }) => listHooksTrustFromRpc(host)
    },
    'hooks.trust.write': {
        description: 'Trust or revoke trust for every hook declared in hooks.json and apply it to the running runtime.',
        paramsSchema: { type: 'object', properties: { untrust: { type: 'boolean' } } },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' }, count: { type: 'number' }, path: { type: 'string' } } },
        handler: ({ params, host }) => writeHooksTrustFromRpc(host, params)
    },
    'hooks.declaration.list': {
        description: 'List hooks.json declarations with stable stage/index positions and trust state.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' } } },
        handler: ({ host }) => listHooksDeclarationsFromRpc(host)
    },
    'hooks.declaration.save': {
        description: 'Add or replace one hooks.json declaration and apply it to the running runtime.',
        paramsSchema: {
            type: 'object',
            properties: {
                stage: { type: 'string' },
                index: { type: 'number' },
                patch: { type: 'object' }
            },
            required: ['stage']
        },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' }, path: { type: 'string' } } },
        handler: ({ params, host }) => saveHooksDeclarationFromRpc(host, params)
    },
    'hooks.declaration.remove': {
        description: 'Remove one hooks.json declaration and apply it to the running runtime.',
        paramsSchema: {
            type: 'object',
            properties: { stage: { type: 'string' }, index: { type: 'number' } },
            required: ['stage', 'index']
        },
        resultSchema: { type: 'object', properties: { hooks: { type: 'array' }, path: { type: 'string' } } },
        handler: ({ params, host }) => removeHooksDeclarationFromRpc(host, params)
    }
};

export const HOOKS_CONTRACTS: AgentRpcContract[] = HOOKS_CONTRACT_METHOD_IDS.map(method => ({
    method,
    ...HOOKS_DEFINITIONS[method]
}));
