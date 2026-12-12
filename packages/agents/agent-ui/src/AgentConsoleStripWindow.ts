/**
 * Strip windowing lives in the renderer-neutral UI layer so terminal tabs,
 * dialog sections and any other compact strip share one page calculation.
 * The facade keeps the agent-console names for existing imports.
 */
export {
    resolveStripWindow as resolveAgentConsoleStripWindow,
    type StripWindow as AgentConsoleStripWindow,
    type StripWindowOptions as AgentConsoleStripWindowOptions
} from '@tsdi/components/ui/strip-window';
