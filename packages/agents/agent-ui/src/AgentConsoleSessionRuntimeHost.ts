import type { ContextPreparationReport } from '@tsdi/agent';
import type { CommandExecutionControlPort } from '@tsdi/agent';
import type { AgentConsoleCommandExecution } from '@tsdi/agent';
import type { AgentConsoleReviewDiffSection, AgentConsoleQueuedPromptItem } from './AgentConsoleStateTypes';
import type { AgentConsoleMentionCatalogItem, AgentConsoleWorkspaceMentionResolver } from './AgentConsoleWorkspaceMentions';
import {
    AgentConsoleCommandExecutionController,
    DefaultAgentConsoleCommandExecutionController,
    projectCommandExecutionInState
} from './AgentConsoleCommandExecutionState';
import { formatAgentUiLabel, formatAgentUiNotice } from './agent-ui.i18n';
import {
    parseUnifiedDiffSections as parseUnifiedDiffSectionsInState,
    stringifyReviewContent as stringifyReviewContentInState
} from './AgentConsoleReviewPatch';
import { AgentConsoleSessionTelemetryHost } from './AgentConsoleSessionTelemetryHost';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/** Command execution control and remaining runtime setters. */
export abstract class AgentConsoleSessionRuntimeHost extends AgentConsoleSessionTelemetryHost {
    protected abstract self(): AgentConsoleSessionState;
    protected abstract commandExecutionControl?: CommandExecutionControlPort;
    private _commandExecutionController?: AgentConsoleCommandExecutionController;

    get commandExecutionController(): AgentConsoleCommandExecutionController {
        if (!this._commandExecutionController) {
            this._commandExecutionController = new DefaultAgentConsoleCommandExecutionController(this.self(), {
                begin: (id, session) => this.requireCommandExecutionControl().begin(id, session),
                finish: id => this.requireCommandExecutionControl().finish(id),
                cancel: id => this.requireCommandExecutionControl().cancel(id),
                isCurrent: (id, session) => this.requireCommandExecutionControl().isCurrent(id, session),
                signal: (id, session) => this.requireCommandExecutionControl().signal(id, session)
            });
        }
        return this._commandExecutionController;
    }

    setLastError(message: string): void {
        this.lastError = message;
    }

    setTasksCount(value: number): void {
        this.tasksCount = value;
    }

    get latestCommandExecution(): AgentConsoleCommandExecution | undefined {
        return this.commandExecutions[0];
    }

    setCommandExecutionControl(control: CommandExecutionControlPort): void {
        this.commandExecutionControl = control;
        this._commandExecutionController = undefined;
    }

    protected requireCommandExecutionControl(): CommandExecutionControlPort {
        if (!this.commandExecutionControl) {
            throw new Error(formatAgentUiNotice(undefined, 'sessionStateRequiresCommandExecution'));
        }
        return this.commandExecutionControl;
    }

    projectCommandExecution(requestId: string): void { projectCommandExecutionInState(this.self(), requestId); }

    setCommandHints(commands: string[]): void {
        this.injectedCommandHints = Array.from(new Set(commands.filter(Boolean)));
        this.refreshInputSuggestions();
    }

    setWorkspaceMentionResolver(resolver?: AgentConsoleWorkspaceMentionResolver): void {
        this.workspaceMentionResolver = resolver;
        this.refreshInputSuggestions();
    }

    setMentionCatalog(catalog: AgentConsoleMentionCatalogItem[]): void {
        this.mentionCatalog = catalog.slice();
        this.refreshInputSuggestions();
    }

    /** Mirror the current session's queue for the composer dock. */
    setQueuedPrompts(items: AgentConsoleQueuedPromptItem[]): void {
        this.queuedPromptItems = (items || []).map(item => ({
            input: String(item?.input || ''),
            command: item?.command === true,
            attachments: Array.isArray(item?.attachments) ? item.attachments.slice() : []
        }));
        this.queuedPromptCount = this.queuedPromptItems.length;
    }

    setShowThinking(value: boolean): void {
        this.showThinking = !!value;
    }

    setShowTimestamps(value: boolean): void {
        this.showTimestamps = !!value;
    }

    setShowCriticalMarks(value: boolean): void {
        this.showCriticalMarks = !!value;
    }

    setShowToolOutput(value: boolean): void {
        this.showToolOutput = !!value;
    }

    setShowUsername(value: boolean): void {
        this.showUsername = !!value;
    }

    expandTabs(value: string): string {
        return String(value || '').replace(/\t/g, '    ');
    }

    stringifyReviewContent(value: any): string {
        return stringifyReviewContentInState(value);
    }

    parseUnifiedDiffSections(diffText: string): AgentConsoleReviewDiffSection[] {
        return parseUnifiedDiffSectionsInState(diffText);
    }

    protected formatContextPreparationSummary(report: ContextPreparationReport): string {
        const t = (key: string, params: Record<string, any> | undefined, fallback: string) => formatAgentUiLabel(this.translator, key, fallback, params);
        const changed = report.strategy !== 'unchanged'
            || !!report.summaryInserted
            || !!report.compactionTriggered
            || Number(report.toolMessagesCompacted || 0) > 0
            || Number(report.compressionRatio || 0) > 0;
        const strategy = t('agent.context.strategy', { strategy: report.strategy }, `context ${report.strategy}`);
        if (!changed) {
            // Nothing happened: one short fact instead of
            // `context unchanged · level light · no summary · 2→2 msgs · 69→69 tok · 0% saved · 100% retained`.
            return strategy;
        }
        // Only report the parts that actually moved; `no summary`,
        // `100% retained` and `2→2 msgs` are implied by `unchanged` above.
        return [
            strategy,
            t('agent.context.level', { level: report.level }, `level ${report.level}`),
            t('agent.context.tokens', { before: report.beforeTokens, after: report.afterTokens }, `${report.beforeTokens}→${report.afterTokens} tok`),
            report.compressionRatio ? t('agent.context.saved', { ratio: report.compressionRatio }, `${report.compressionRatio}% saved`) : '',
            report.summaryInserted ? t('agent.context.summary', undefined, 'summary') : '',
            report.preservedAnchorCount ? t('agent.context.anchors', { count: report.preservedAnchorCount }, `${report.preservedAnchorCount} anchors`) : '',
            report.toolMessagesCompacted ? t('agent.context.tools', { count: report.toolMessagesCompacted }, `${report.toolMessagesCompacted} tools`) : '',
            report.cumulativeTokenSavings ? t('agent.context.cumulative', { count: report.cumulativeTokenSavings }, `cum ${report.cumulativeTokenSavings} tok`) : ''
        ].filter(Boolean).join(' · ');
    }
}
