/**
 * Lifecycle hook catalog shared by Node and browser hosts.
 *
 * Kept free of `fs`/`os` imports so the web console can render the stage and
 * transport pickers without pulling the trust-file module into its bundle.
 */
export const AGENT_HOOK_STAGES = [
    'beforeTurn', 'afterTurn', 'beforeTool', 'afterTool', 'onApproval', 'beforeCompaction', 'afterCompaction'
] as const;

export type AgentHookStageName = typeof AGENT_HOOK_STAGES[number];

export const AGENT_HOOK_TRANSPORTS = ['command', 'http', 'mcp', 'prompt', 'subagent'] as const;

export type AgentHookTransportName = typeof AGENT_HOOK_TRANSPORTS[number];
