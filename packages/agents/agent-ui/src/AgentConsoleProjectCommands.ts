import type { CommandHandlerContext } from './AgentConsoleCommandHandlerContext';
import { formatAgentUiLabel, formatAgentUiNotice } from './agent-ui.i18n';
import {
    AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS,
    describeAgentConsoleProjectSettings,
    describeAgentConsoleProjectSummary,
    formatAgentConsoleProjectSettingsRows,
    loadAgentConsoleProjectSettings,
    readAgentConsoleProjectSettingsValues,
    setAgentConsoleProjectField,
    type AgentConsoleProjectSettingsFieldId
} from './AgentConsoleProjectSettings';

/** Shared project information/settings command used by TUI; Web uses the same RPCs. */
export async function runProjectCommand(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    if (!ctx.appRpc) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectInfoUnavailable'));
        return true;
    }
    const [action = 'info', field, ...parts] = String(args || '').trim().split(/\s+/).filter(Boolean);
    const value = parts.join(' ');
    try {
        if (action === 'info') {
            const info = await loadAgentConsoleProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const summary = describeAgentConsoleProjectSummary(
                info,
                (key, fallback) => formatAgentUiLabel(ctx.translator, key, fallback)
            );
            ctx.notify(`${summary.title}\n${summary.gitAvailable ? `${summary.branch} · ${summary.changes}` : summary.unavailable}`);
            return true;
        }
        if (action === 'settings') {
            if (ctx.openProjectSettings) {
                await ctx.openProjectSettings();
                return true;
            }
            const info = await loadAgentConsoleProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const rows = describeAgentConsoleProjectSettings(
                readAgentConsoleProjectSettingsValues(info.metadata),
                (key, fallback) => formatAgentUiLabel(ctx.translator, key, fallback)
            );
            ctx.notify(`${info.workspace}\n${formatAgentConsoleProjectSettingsRows(rows, formatAgentUiNotice(ctx.translator, 'projectValueEmpty'))}`);
            return true;
        }
        if (action === 'startup') {
            const info = await loadAgentConsoleProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const script = String(info.metadata.startup || '').trim();
            if (!script) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupEmpty'));
                return true;
            }
            const title = formatAgentUiLabel(ctx.translator, 'agent.web.projectStartup', 'Worktree startup script');
            if (field !== 'run') {
                ctx.notify(`${title}:\n${script}\n\n${formatAgentUiNotice(ctx.translator, 'projectStartupHint')}`);
                return true;
            }
            // Never execute implicitly: the operator confirms once per run and
            // the command goes through the terminal tool (approvals/sandbox).
            if (ctx.isTurnInProgress()) {
                ctx.notifyBusyState();
                return true;
            }
            if (!ctx.invokeTool) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupFailed', { error: 'terminal tool unavailable' }));
                return true;
            }
            const runLabel = formatAgentUiNotice(ctx.translator, 'projectStartupRun');
            const cancelLabel = formatAgentUiNotice(ctx.translator, 'projectStartupCancel');
            const choice = await ctx.select(title, [
                { label: runLabel, value: 'run' },
                { label: cancelLabel, value: 'cancel' }
            ], 0, formatAgentUiNotice(ctx.translator, 'projectStartupHint'));
            if (choice !== 'run') {
                return true;
            }
            ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupRunning'));
            try {
                await ctx.activateTool?.('terminal');
                const result = await ctx.invokeTool('terminal', { command: script });
                const exitCode = Number(result?.exitCode ?? 0);
                const output = [String(result?.stdout || ''), String(result?.stderr || '')].filter(Boolean).join('\n');
                ctx.pushCommandOutput('project startup', output || (exitCode === 0 ? script : `exit code ${exitCode}`), exitCode === 0 ? 'result' : 'error');
                ctx.notify(formatAgentUiNotice(ctx.translator, exitCode === 0 ? 'projectStartupDone' : 'projectStartupFailed', exitCode === 0
                    ? { code: exitCode }
                    : { error: `exit code ${exitCode}` }));
            } catch (error) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupFailed', { error: error instanceof Error ? error.message : String(error) }));
            }
            return true;
        }
        if (action === 'set' && field && AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS.some(item => item.id === field)) {
            await setAgentConsoleProjectField(ctx.appRpc, field as AgentConsoleProjectSettingsFieldId, value, ctx.workspace || undefined, ctx.rpcRequestContext);
            ctx.notify(formatAgentUiNotice(ctx.translator, 'saved'));
            return true;
        }
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectUsage'));
    } catch (error) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectInfoFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
    return true;
}
