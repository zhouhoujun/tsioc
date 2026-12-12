import type { AgentRpcContract } from './rpc-contracts-types';
import {
    activateModelProfile,
    activateModelRoute,
    addModelProvider,
    listModelProfiles,
    listModelRoutes,
    removeModelRoute,
    saveModelRoute,
    testProvider
} from './models-rpc';

export const MODEL_CONTRACT_METHOD_IDS = [
    'model.list',
    'model.route.list',
    'model.route.activate',
    'model.route.save',
    'model.route.remove',
    'model.add',
    'model.activate',
    'provider.test'
] as const;

/** Model/provider/route RPC contracts, kept out of the monolithic catalog. */
export const MODEL_CONTRACTS: AgentRpcContract[] = [
    {
        method: 'model.list',
        description: 'List configured model profiles.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { profiles: { type: 'array' } } },
        handler: ({ host }) => listModelProfiles(host as any)
    },
    {
        method: 'model.route.list',
        description: 'List configured model routes.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object', properties: { routes: { type: 'array' } } },
        handler: ({ host }) => listModelRoutes(host as any)
    },
    {
        method: 'model.route.activate',
        description: 'Select a named model route for the session.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, name: { type: 'string' } }, required: ['name'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => activateModelRoute(host as any, params, context)
    },
    {
        method: 'model.route.save',
        description: 'Add or update a named model route.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, name: { type: 'string' }, profile: { type: 'string' }, provider: { type: 'string' }, model: { type: 'string' }, when: { type: 'object' } }, required: ['name'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => saveModelRoute(host as any, params, context)
    },
    {
        method: 'model.route.remove',
        description: 'Remove a named model route.',
        paramsSchema: { type: 'object', properties: { sessionId: { type: 'string' }, name: { type: 'string' } }, required: ['name'] },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => removeModelRoute(host as any, params, context)
    },
    {
        method: 'model.add',
        description: 'Add or update a model provider.',
        paramsSchema: { type: 'object', properties: { provider: { type: 'object' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, host }) => addModelProvider(host as any, params)
    },
    {
        method: 'model.activate',
        description: 'Activate a model profile for the session.',
        paramsSchema: { type: 'object', properties: { profile: { type: 'string' } } },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => activateModelProfile(host as any, params, context)
    },
    {
        method: 'provider.test',
        description: 'Probe a provider connection.',
        paramsSchema: { type: 'object' },
        resultSchema: { type: 'object' },
        handler: ({ params, context, host }) => testProvider(host as any, params, context)
    }
];
