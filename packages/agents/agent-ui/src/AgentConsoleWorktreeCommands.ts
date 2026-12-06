import type { CommandHandlerContext } from './AgentConsoleCommandHandlers';
import { formatAgentUiNotice } from './agent-ui.i18n';
import { loadAgentConsoleProjectSettings } from './AgentConsoleProjectSettings';

export interface AgentConsoleWorktreeRequest {
    action: 'create' | 'list' | 'merge' | 'remove' | 'enter';
    name?: string;
    force?: boolean;
    /** Skip the interactive confirmation for destructive actions. */
    yes?: boolean;
    /**
     * `create`: also switch the current session to the new worktree.
     * Defaults to true for `/worktree create`; `/work spawn --worktree` passes
     * false so only the worker is isolated.
     */
    activate?: boolean;
    /**
     * `create`: explicitly opt in to running the workspace startup script in
     * the new worktree. Never implicit; the operator still confirms the run.
     */
    startup?: boolean;
}

export interface AgentConsoleWorktreeResult {
    action: 'create' | 'list' | 'merge' | 'remove';
    path?: string;
    branch?: string;
    items?: Array<{ path: string; branch?: string }>;
}

/** Parse `/worktree [create] <name> | list | merge <name> | remove <name> | enter <name> [--force]`. */
export function parseWorktreeArgs(args: string): AgentConsoleWorktreeRequest {
    const tokens = String(args || '').trim().split(/\s+/).filter(Boolean);
    const action = tokens[0] === 'list' || tokens[0] === 'merge' || tokens[0] === 'remove'
        || tokens[0] === 'create' || tokens[0] === 'enter'
        ? tokens.shift()!
        : 'create';
    const request: AgentConsoleWorktreeRequest = {
        action: action as AgentConsoleWorktreeRequest['action'],
        name: tokens.find(token => !token.startsWith('--')),
        force: tokens.includes('--force')
    };
    if (tokens.includes('--yes')) {
        request.yes = true;
    }
    if (tokens.includes('--startup')) {
        request.startup = true;
    }
    return request;
}

function worktreeBaseName(path: string): string {
    return String(path || '').split(/[\\/]/).filter(Boolean).pop() || '';
}

export async function runWorktreeCommand(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    if (!ctx.state.worktreeCommand) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeUnavailable'));
        return true;
    }
    const request = parseWorktreeArgs(args);
    const pickable = request.action === 'enter' || request.action === 'merge' || request.action === 'remove';
    if (request.action !== 'list' && !request.name && !pickable) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeUsage'));
        return true;
    }
    try {
        if (request.action === 'enter') {
            // Resolve the managed worktree through the same list the user sees,
            // then reuse /cd so validation, history and workspace state agree.
            const list = await ctx.state.worktreeCommand({ action: 'list' });
            const items = list.items || [];
            let targetPath = '';
            if (request.name) {
                const target = items.find(item =>
                    item.path === request.name
                    || worktreeBaseName(item.path) === request.name
                    || item.branch === request.name
                );
                if (target) {
                    targetPath = target.path;
                }
            } else if (items.length) {
                targetPath = await ctx.select(
                    formatAgentUiNotice(ctx.translator, 'worktreeEnterTitle'),
                    items.map(item => ({
                        label: `${worktreeBaseName(item.path)}${item.branch ? `  [${item.branch}]` : ''}`,
                        value: item.path,
                        description: item.path
                    })),
                    0,
                    formatAgentUiNotice(ctx.translator, 'worktreeSelectHint')
                ) || '';
            }
            if (!targetPath) {
                if (!items.length) {
                    ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeListEmpty'));
                } else if (request.name) {
                    ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeNotFound', { name: request.name }));
                }
                return true;
            }
            if (ctx.runCdCommand) {
                await ctx.runCdCommand(targetPath);
            }
            ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeEntered', {
                name: request.name ?? worktreeBaseName(targetPath),
                path: targetPath
            }));
            return true;
        }
        if ((request.action === 'merge' || request.action === 'remove') && !request.name) {
            const list = await ctx.state.worktreeCommand({ action: 'list' });
            const items = list.items || [];
            if (!items.length) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeListEmpty'));
                return true;
            }
            const selected = await ctx.select(
                formatAgentUiNotice(ctx.translator, 'worktreePickTitle'),
                items.map(item => ({
                    label: `${worktreeBaseName(item.path)}${item.branch ? `  [${item.branch}]` : ''}`,
                    value: item.path,
                    description: item.path
                })),
                0,
                formatAgentUiNotice(ctx.translator, 'worktreeSelectHint')
            );
            if (!selected) {
                return true;
            }
            request.name = worktreeBaseName(selected);
        }
        if (request.action === 'remove' && !request.yes) {
            const confirmed = await ctx.select(
                formatAgentUiNotice(ctx.translator, 'worktreeRemoveTitle', { name: request.name ?? '' }),
                [
                    { label: formatAgentUiNotice(ctx.translator, 'worktreeRemoveConfirm'), value: 'remove' },
                    { label: formatAgentUiNotice(ctx.translator, 'worktreeRemoveCancel'), value: 'cancel' }
                ],
                1,
                formatAgentUiNotice(ctx.translator, 'worktreeRemoveHint')
            );
            if (confirmed !== 'remove') {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeRemoveCancelled'));
                return true;
            }
        }
        const { yes: _skipConfirm, startup: _startup, ...runtimeRequest } = request;
        const sourceWorkspace = ctx.workspace;
        const result = await ctx.state.worktreeCommand(runtimeRequest);
        if (result.action === 'list') {
            if (!result.items?.length) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeListEmpty'));
            } else {
                const lines = result.items.map(item => `${item.path}${item.branch ? `  [${item.branch}]` : ''}`);
                // A worktree list is a read-only dialog, not a generic notice.
                ctx.state.openTextOverlay(
                    formatAgentUiNotice(ctx.translator, 'worktreesTitle'),
                    lines,
                    Math.min(24, lines.length)
                );
            }
        } else if (result.action === 'create') {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeCreated', { path: result.path ?? '', branch: result.branch ?? '' }));
            if (request.startup) {
                await runWorktreeStartup(ctx, sourceWorkspace, result.path, request.name ?? worktreeBaseName(result.path ?? ''));
            }
        } else if (result.action === 'merge') {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeMerged', { name: request.name ?? '' }));
        } else {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeRemoved', { name: request.name ?? '' }));
        }
    } catch (error) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
    return true;
}

/**
 * `/worktree create <name> --startup`: explicit opt-in to run the workspace
 * startup script inside the freshly created worktree. The workspace metadata
 * (`project.json`) lives in the source workspace, not in the new worktree, so
 * the script is read before switching and then executed through the terminal
 * tool (approvals and sandbox still apply). Nothing runs implicitly.
 */
async function runWorktreeStartup(
    ctx: CommandHandlerContext,
    sourceWorkspace: string,
    targetPath: string | undefined,
    name: string
): Promise<void> {
    if (!targetPath) {
        return;
    }
    if (!ctx.appRpc) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeStartupUnavailable'));
        return;
    }
    if (ctx.isTurnInProgress()) {
        ctx.notifyBusyState();
        ctx.notify(formatAgentUiNotice(ctx.translator, 'worktreeStartupBusy', { name }));
        return;
    }
    if (!ctx.invokeTool) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupFailed', { error: 'terminal tool unavailable' }));
        return;
    }
    let script = '';
    try {
        const info = await loadAgentConsoleProjectSettings(ctx.appRpc, sourceWorkspace || undefined, ctx.rpcRequestContext);
        script = String(info.metadata.startup || '').trim();
    } catch (error) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupFailed', { error: error instanceof Error ? error.message : String(error) }));
        return;
    }
    if (!script) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupEmpty'));
        return;
    }
    const runLabel = formatAgentUiNotice(ctx.translator, 'projectStartupRun');
    const cancelLabel = formatAgentUiNotice(ctx.translator, 'projectStartupCancel');
    const choice = await ctx.select(
        formatAgentUiNotice(ctx.translator, 'worktreeStartupTitle', { name }),
        [
            { label: runLabel, value: 'run' },
            { label: cancelLabel, value: 'cancel' }
        ],
        0,
        formatAgentUiNotice(ctx.translator, 'projectStartupHint')
    );
    if (choice !== 'run') {
        return;
    }
    ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupRunning'));
    try {
        await ctx.activateTool?.('terminal');
        const result = await ctx.invokeTool('terminal', { command: script }, targetPath);
        const exitCode = Number(result?.exitCode ?? 0);
        const output = [String(result?.stdout || ''), String(result?.stderr || '')].filter(Boolean).join('\n');
        ctx.pushCommandOutput('worktree startup', output || (exitCode === 0 ? script : `exit code ${exitCode}`), exitCode === 0 ? 'result' : 'error');
        ctx.notify(formatAgentUiNotice(ctx.translator, exitCode === 0 ? 'projectStartupDone' : 'projectStartupFailed', exitCode === 0
            ? { code: exitCode }
            : { error: `exit code ${exitCode}` }));
    } catch (error) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'projectStartupFailed', { error: error instanceof Error ? error.message : String(error) }));
    }
}
