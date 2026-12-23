/** @deprecated Import the shared command execution contract from `@tsdi/agent`. */
export {
    AgentCommandStatus,
    AgentCommandExecution,
    AgentCommandExecutionAction,
    AGENT_CONSOLE_COMMAND_EXECUTION_RING_CAP,
    createBeginCommandExecutionAction,
    createCompleteCommandExecutionAction,
    createFailCommandExecutionAction,
    createLinkCommandOutputAction,
    reduceAgentCommandExecution
} from '@tsdi/agent';
