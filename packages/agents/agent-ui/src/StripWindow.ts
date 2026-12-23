/**
 * Strip windowing lives in the renderer-neutral UI layer so terminal tabs,
 * dialog sections and any other compact strip share one page calculation.
 * The facade keeps the agent-console names for existing imports.
 */
export {
    resolveStripWindow as resolveStripWindow,
    type StripWindow as AgentStripWindow,
    type StripWindowOptions as AgentStripWindowOptions
} from '@tsdi/components/ui/strip-window';
