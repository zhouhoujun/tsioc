import {
    AgentCommandExecution,
    createBeginCommandExecutionAction,
    createCompleteCommandExecutionAction,
    createFailCommandExecutionAction,
    createLinkCommandOutputAction,
    reduceAgentCommandExecution
} from '@tsdi/agent';

export function nextCommandRequestId(sequence: number): string {
    return `cmd-${sequence}`;
}

export function hasCurrentCommandExecution(
    executions: readonly AgentCommandExecution[],
    requestId: string,
    isCurrent: boolean
): boolean {
    return isCurrent && executions.some(item => item.requestId === requestId);
}

export function reduceCommandExecutionBegin(
    executions: AgentCommandExecution[], requestId: string, command: string, args: string,
    sessionId: string, sequence: number, epoch: number
): AgentCommandExecution[] {
    return reduceAgentCommandExecution(executions, createBeginCommandExecutionAction(
        requestId, command, args, sessionId, Date.now(), sequence, epoch
    ));
}

export function reduceCommandExecutionComplete(
    executions: AgentCommandExecution[], requestId: string, status: 'succeeded' | 'cancelled'
): AgentCommandExecution[] {
    return reduceAgentCommandExecution(executions, createCompleteCommandExecutionAction(requestId, status));
}

export function reduceCommandExecutionFailure(
    executions: AgentCommandExecution[], requestId: string, error: string, retryable: boolean
): AgentCommandExecution[] {
    return reduceAgentCommandExecution(executions, createFailCommandExecutionAction(requestId, error, retryable));
}

export function reduceCommandExecutionOutputLink(
    executions: AgentCommandExecution[], requestId: string, outputId: string
): AgentCommandExecution[] {
    return reduceAgentCommandExecution(executions, createLinkCommandOutputAction(requestId, outputId));
}

export interface CommandExecutionStatePort {
    sessionId: string;
    commandExecutions: AgentCommandExecution[];
    commandExchangeSessionEpoch: number;
    commandExecutionSequence: number;
    projectCommandExecution(requestId: string): void;
}

export abstract class CommandExecutionController {
    constructor(protected state: CommandExecutionStatePort, protected readonly control: {
        begin(requestId: string, sessionId: string): void;
        finish(requestId: string): void;
        cancel(requestId: string): void;
        isCurrent(requestId: string, sessionId: string): boolean;
        signal(requestId: string, sessionId: string): AbortSignal | undefined;
    }) {}

    begin(command: string, args: string): string {
        const sequence = ++this.state.commandExecutionSequence;
        const requestId = nextCommandRequestId(sequence);
        this.control.begin(requestId, this.state.sessionId);
        this.state.commandExecutions = reduceCommandExecutionBegin(this.state.commandExecutions, requestId, command.trim(), args.trim(), this.state.sessionId, sequence, this.state.commandExchangeSessionEpoch);
        this.state.projectCommandExecution(requestId);
        return requestId;
    }

    isCurrent(requestId: string): boolean {
        return hasCurrentCommandExecution(this.state.commandExecutions, requestId, this.control.isCurrent(requestId, this.state.sessionId));
    }

    complete(requestId: string, status: 'succeeded' | 'cancelled'): void {
        if (!this.isCurrent(requestId)) return;
        this.state.commandExecutions = reduceCommandExecutionComplete(this.state.commandExecutions, requestId, status);
        this.state.projectCommandExecution(requestId); this.control.finish(requestId);
    }

    fail(requestId: string, error: string, retryable: boolean): void {
        if (!this.isCurrent(requestId)) return;
        this.state.commandExecutions = reduceCommandExecutionFailure(this.state.commandExecutions, requestId, error, retryable);
        this.state.projectCommandExecution(requestId); this.control.finish(requestId);
    }

    linkOutput(requestId: string, outputId: string): void {
        this.state.commandExecutions = reduceCommandExecutionOutputLink(this.state.commandExecutions, requestId, outputId);
        this.state.projectCommandExecution(requestId);
    }

    signal(requestId: string): AbortSignal | undefined { return this.control.signal(requestId, this.state.sessionId); }

    cancelRunning(): void {
        for (const item of this.state.commandExecutions.filter(item => item.status === 'running')) {
            this.control.cancel(item.requestId);
            this.state.commandExecutions = reduceCommandExecutionComplete(this.state.commandExecutions, item.requestId, 'cancelled');
            this.state.projectCommandExecution(item.requestId);
        }
    }
}

export class DefaultCommandExecutionController extends CommandExecutionController {}

export interface CommandExecutionProjectionState {
    commandExecutions: Array<{
        requestId: string; command: string; args?: string; status: string; error?: string;
        sequence?: number; attempt?: number; outputIds?: string[]; retryable?: boolean;
    }>;
    sessionId: string;
    translateLabel(key: string, params?: Record<string, any>, fallback?: string): string;
    projectThreadItem(event: any): void;
}

export function projectCommandExecutionInState(state: CommandExecutionProjectionState, requestId: string): void {
    const execution = state.commandExecutions.find(item => item.requestId === requestId);
    if (!execution) {
        return;
    }
    const details = [execution.command, execution.args].filter(Boolean).join(' ');
    const statusKey = execution.status === 'running' ? 'running'
        : execution.status === 'succeeded' ? 'completed'
            : execution.status === 'cancelled' ? 'cancelled' : 'failed';
    const status = state.translateLabel(`agent.command.status.${statusKey}`, undefined, statusKey);
    const suffix = execution.error ? `: ${execution.error}` : '';
    const content = `${details || state.translateLabel('agent.command.label', undefined, 'Command')} ${status}${suffix}`;
    state.projectThreadItem({
        kind: 'command',
        key: execution.requestId,
        sessionId: state.sessionId,
        content,
        status: execution.status === 'succeeded' ? 'success' : execution.status === 'failed' ? 'error' : execution.status === 'cancelled' ? 'cancelled' : execution.status === 'running' ? 'running' : undefined,
        sequence: execution.sequence,
        attempt: execution.attempt,
        command: execution.command,
        args: execution.args,
        outputIds: execution.outputIds,
        error: execution.error,
        retryable: execution.retryable,
    source: 'local'
    });
}
