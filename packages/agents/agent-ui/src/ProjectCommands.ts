import type { CommandHandlerContext } from './CommandHandlerContext';
import { formatUiLabel, formatUiNotice } from './agent-ui.i18n';
import {
    AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS,
    describeProjectSettings,
    describeProjectSummary,
    formatProjectSettingsRows,
    loadProjectSettings,
    readProjectSettingsValues,
    setProjectField,
    type ProjectSettingsFieldId
} from './ProjectSettings';

/** Shared project information/settings command used by TUI; Web uses the same RPCs. */
export async function runProjectCommand(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    if (!ctx.appRpc) {
        ctx.notify(formatUiNotice(ctx.translator, 'projectInfoUnavailable'));
        return true;
    }
    const [action = 'info', field, ...parts] = String(args || '').trim().split(/\s+/).filter(Boolean);
    const value = parts.join(' ');
    try {
        if (action === 'info') {
            const info = await loadProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const summary = describeProjectSummary(
                info,
                (key, fallback) => formatUiLabel(ctx.translator, key, fallback)
            );
            ctx.notify(`${summary.title}\n${summary.gitAvailable ? `${summary.branch} · ${summary.changes}` : summary.unavailable}`);
            return true;
        }
        if (action === 'settings') {
            if (ctx.openProjectSettings) {
                await ctx.openProjectSettings();
                return true;
            }
            const info = await loadProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const rows = describeProjectSettings(
                readProjectSettingsValues(info.metadata),
                (key, fallback) => formatUiLabel(ctx.translator, key, fallback)
            );
            ctx.notify(`${info.workspace}\n${formatProjectSettingsRows(rows, formatUiNotice(ctx.translator, 'projectValueEmpty'))}`);
            return true;
        }
        if (action === 'startup') {
            const info = await loadProjectSettings(ctx.appRpc, ctx.workspace || undefined, ctx.rpcRequestContext);
            const script = String(info.metadata.startup || '').trim();
            if (!script) {
                ctx.notify(formatUiNotice(ctx.translator, 'projectStartupEmpty'));
                return true;
            }
            const title = formatUiLabel(ctx.translator, 'agent.web.projectStartup', 'Worktree startup script');
            if (field !== 'run') {
                ctx.notify(`${title}:\n${script}\n\n${formatUiNotice(ctx.translator, 'projectStartupHint')}`);
                return true;
            }
            // Never execute implicitly: the operator confirms once per run and
            // the command goes through the terminal tool (approvals/sandbox).
            if (ctx.isTurnInProgress()) {
                ctx.notifyBusyState();
                return true;
            }
            if (!ctx.invokeTool) {
                ctx.notify(formatUiNotice(ctx.translator, 'projectStartupFailed', { error: 'terminal tool unavailable' }));
                return true;
            }
            const runLabel = formatUiNotice(ctx.translator, 'projectStartupRun');
            const cancelLabel = formatUiNotice(ctx.translator, 'projectStartupCancel');
            const choice = await ctx.select(title, [
                { label: runLabel, value: 'run' },
                { label: cancelLabel, value: 'cancel' }
            ], 0, formatUiNotice(ctx.translator, 'projectStartupHint'));
            if (choice !== 'run') {
                return true;
            }
            ctx.notify(formatUiNotice(ctx.translator, 'projectStartupRunning'));
            try {
                await ctx.activateTool?.('terminal');
                const result = await ctx.invokeTool('terminal', { command: script });
                const exitCode = Number(result?.exitCode ?? 0);
                const output = [String(result?.stdout || ''), String(result?.stderr || '')].filter(Boolean).join('\n');
                ctx.pushCommandOutput('project startup', output || (exitCode === 0 ? script : `exit code ${exitCode}`), exitCode === 0 ? 'result' : 'error');
                ctx.notify(formatUiNotice(ctx.translator, exitCode === 0 ? 'projectStartupDone' : 'projectStartupFailed', exitCode === 0
                    ? { code: exitCode }
                    : { error: `exit code ${exitCode}` }));
            } catch (error) {
                ctx.notify(formatUiNotice(ctx.translator, 'projectStartupFailed', { error: error instanceof Error ? error.message : String(error) }));
            }
            return true;
        }
        if (action === 'set' && field && AGENT_CONSOLE_PROJECT_SETTINGS_FIELDS.some(item => item.id === field)) {
            await setProjectField(ctx.appRpc, field as ProjectSettingsFieldId, value, ctx.workspace || undefined, ctx.rpcRequestContext);
            ctx.notify(formatUiNotice(ctx.translator, 'saved'));
            return true;
        }
        ctx.notify(formatUiNotice(ctx.translator, 'projectUsage'));
    } catch (error) {
        ctx.notify(formatUiNotice(ctx.translator, 'projectInfoFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
    return true;
}
