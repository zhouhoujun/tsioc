import type { CommandHandlerContext } from './AgentConsoleCommandHandlerContext';
import { formatAgentUiNotice } from './agent-ui.i18n';

/** Shared project information/settings command used by TUI; Web uses the same RPCs. */
export async function runProjectCommand(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    if (!ctx.appRpc) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectInfoUnavailable'));
        return true;
    }
    const [action = 'info', field, ...parts] = String(args || '').trim().split(/\s+/).filter(Boolean);
    const value = parts.join(' ');
    const scope = ctx.workspace ? { workspace: ctx.workspace } : {};
    try {
        if (action === 'info') {
            const info = await ctx.appRpc.request('workspace.info', scope, ctx.rpcRequestContext?.());
            const git = info?.git?.available
                ? `${formatAgentUiNotice(ctx.translator, 'gitBranch')}: ${info.git.branch || formatAgentUiNotice(ctx.translator, 'gitBranchUnavailable')} · ${Number(info.git.modified || 0)} ${formatAgentUiNotice(ctx.translator, 'gitChanges')}`
                : formatAgentUiNotice(ctx.translator, 'gitUnavailable');
            ctx.notify(`${String(info?.metadata?.name || info?.workspace || '')}\n${git}`);
            return true;
        }
        if (action === 'settings') {
            const current = await ctx.appRpc.request('workspace.project.get', scope, ctx.rpcRequestContext?.());
            ctx.notify(JSON.stringify(current || {}, null, 2));
            return true;
        }
        if (action === 'set' && field && ['name', 'color', 'icon', 'startup'].includes(field)) {
            const current = await ctx.appRpc.request('workspace.project.get', scope, ctx.rpcRequestContext?.());
            await ctx.appRpc.request('workspace.project.set', { metadata: { ...current, [field]: value }, ...scope }, ctx.rpcRequestContext?.());
            ctx.notify(formatAgentUiNotice(ctx.translator, 'saved'));
            return true;
        }
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectUsage'));
    } catch (error) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectInfoFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
    return true;
}
