import type { CommandHandlerContext } from './AgentConsoleCommandHandlerContext';
import { formatAgentUiNotice, formatAgentPanelLabel as panelLabel } from './agent-ui.i18n';

export async function handlePwd(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    ctx.notify(ctx.workspace);
    return true;
}

// ── /tools ───────────────────────────────────────────────────────────────────

async function handleToolsCompact(ctx: CommandHandlerContext, extraArgs: string[]): Promise<boolean> {
    const target = String(extraArgs[0] || '').trim().toLowerCase();
    const toggle = String(extraArgs[1] || '').trim().toLowerCase();
    const configuredSets = ctx.readToolCompactionToolsets?.() || [];
    const configuredTools = ctx.readToolCompactionTools?.() || [];
    const knownSets = new Set(configuredSets);
    const knownTools = new Set(configuredTools);
    for (const tool of ctx.state.tools || []) {
        if (String(tool?.activationKind || '') !== 'deferred') continue;
        const toolset = String(tool?.toolset || '').trim();
        const name = String(tool?.name || '').trim();
        if (toolset && toolset !== 'mcp') knownSets.add(toolset);
        if (name && toolset && toolset !== 'mcp') knownTools.add(name);
    }
    if (!target) {
        if (!knownSets.size && !knownTools.size) {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactEmpty'));
            return true;
        }
        const items = [
            ...Array.from(knownSets).sort().map(name => `${name} ${configuredSets.includes(name) ? 'on' : 'off'}`),
            ...Array.from(knownTools).sort().map(name => `${name} ${configuredTools.includes(name) ? 'on' : 'off'}`)
        ].join(', ');
        ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactStatus', { items }));
        return true;
    }
    if (toggle !== 'on' && toggle !== 'off') {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactUsage'));
        return true;
    }
    const kind: 'toolset' | 'tool' = knownTools.has(target) && !knownSets.has(target) ? 'tool' : 'toolset';
    if (kind === 'tool') {
        if (!ctx.setToolCompaction) {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactUnavailable'));
            return true;
        }
        await ctx.setToolCompaction(target, toggle === 'on', 'tool');
    } else if (ctx.setToolCompaction) {
        await ctx.setToolCompaction(target, toggle === 'on', 'toolset');
    } else if (ctx.setToolsetCompaction) {
        await ctx.setToolsetCompaction(target, toggle === 'on');
    } else {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactUnavailable'));
        return true;
    }
    ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsCompactUpdated', { toolset: target, state: toggle }));
    return true;
}

export async function handleTools(ctx: CommandHandlerContext, args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    const toolsTokens = String(args || '').trim().split(/\s+/).filter(Boolean);
    if (toolsTokens[0]?.toLowerCase() === 'compact') {
        return handleToolsCompact(ctx, toolsTokens.slice(1));
    }
    if (String(args || '').trim().toLowerCase() === 'budget') {
        const report = ctx.state.toolSchemaReport;
        const compacted = Number(report?.compacted) || 0;
        ctx.notify(!report
            ? formatAgentUiNotice(ctx.translator, 'toolsAvailable')
            : compacted > 0
                ? formatAgentUiNotice(ctx.translator, 'toolsBudgetCompacted', {
                    count: report.count, tokens: report.estimatedTokens, chars: report.chars, compacted
                })
                : formatAgentUiNotice(ctx.translator, 'toolsBudget', { count: report.count, tokens: report.estimatedTokens, chars: report.chars }));
        return true;
    }
    if (args) {
        await ctx.activateSelectedToolActionHandler(args);
        return true;
    }
    if (!ctx.state.tools.length) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'toolsAvailable'));
        return true;
    }
    ctx.state.setSessionsFocused(false);
    ctx.transcriptNavigationController.setFocused(false);
    ctx.state.closeMessageDetail();
    ctx.state.closeReview();
    ctx.state.closeGitSnapshotDetail();
    ctx.state.setToolsFocused(true);
    return true;
}

// ── /references ──────────────────────────────────────────────────────────────

export async function handleReferences(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    const items = ctx.state.referenceItems || [];
    if (!items.length) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'referencesAvailable'));
        return true;
    }
    const lines = items.map(item => [
        `${item.alias} → ${item.path}`,
        item.repository ? `(${item.repository}${item.branch ? `@${item.branch}` : ''})` : '',
        item.description || '',
        item.error ? '[unavailable]' : ''
    ].filter(Boolean).join(' · '));
    ctx.state.openTextOverlay(formatAgentUiNotice(ctx.translator, 'referencesTitle'), lines, Math.min(24, lines.length));
    return true;
}

// ── /clear ───────────────────────────────────────────────────────────────────

export async function handleClear(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    await ctx.openSession(undefined);
    ctx.notify(formatAgentUiNotice(ctx.translator, 'startedNewSession'));
    return true;
}

// ── /approve + /deny ────────────────────────────────────────────────────────

export async function handleApproveDeny(ctx: CommandHandlerContext, args: string, resolved: { command: string; matches: string[] }): Promise<boolean> {
    const isApprove = resolved.command === '/approve';
    if (isApprove && String(args || '').trim().toLowerCase() === 'retry') {
        return ctx.runApproveRetryCommand();
    }
    const pend = await ctx.getPendingApprovals(ctx.state.sessionId);
    if (!pend.length) { ctx.notify(formatAgentUiNotice(ctx.translator, 'pendingApprovals')); return true; }
    if (args) {
        const exact = pend.find((item: any) => item.id === args);
        const matches = exact ? [exact] : pend.filter((item: any) => item.id.startsWith(args));
        if (matches.length === 1) {
            const applied = await ctx.applyApprovalDecision(isApprove ? 'approve' : 'deny', matches[0].id);
            ctx.notify(applied
                ? formatAgentUiNotice(ctx.translator, 'approvalApplied', { decision: formatAgentUiNotice(ctx.translator, isApprove ? 'approvalDecisionApprove' : 'approvalDecisionDeny'), tool: matches[0].toolName, id: matches[0].id.slice(0, 8) })
                : formatAgentUiNotice(ctx.translator, 'approvalNoLongerPending', { id: matches[0].id.slice(0, 8) }));
        } else {
            ctx.notify(matches.length > 1
                ? formatAgentUiNotice(ctx.translator, 'approvalIdAmbiguous', { id: args })
                : formatAgentUiNotice(ctx.translator, 'approvalIdNotFound', { id: args }));
        }
        return true;
    }
    const req = pend.length === 1 ? pend[0] : null;
    if (!req) {
        const sel = await ctx.select(panelLabel(ctx.translator, 'select', isApprove ? 'approve' : 'deny', isApprove ? 'Approve' : 'Deny'),
            pend.map((r: any) => ({ label: r.toolName + ' (' + r.id.slice(0, 8) + ')', value: r.id, description: r.reason })));
        if (!sel) { return true; }
        const found = pend.find((r: any) => r.id === sel);
        if (found) {
            const applied = await ctx.applyApprovalDecision(isApprove ? 'approve' : 'deny', found.id);
            ctx.notify(applied
                ? formatAgentUiNotice(ctx.translator, 'approvalApplied', { decision: formatAgentUiNotice(ctx.translator, isApprove ? 'approvalDecisionApprove' : 'approvalDecisionDeny'), tool: found.toolName, id: found.id.slice(0, 8) })
                : formatAgentUiNotice(ctx.translator, 'approvalNoLongerPending', { id: found.id.slice(0, 8) }));
        }
        return true;
    }
    if (req) {
        const applied = await ctx.applyApprovalDecision(isApprove ? 'approve' : 'deny', req.id);
        ctx.notify(applied
            ? formatAgentUiNotice(ctx.translator, 'approvalApplied', { decision: formatAgentUiNotice(ctx.translator, isApprove ? 'approvalDecisionApprove' : 'approvalDecisionDeny'), tool: req.toolName, id: req.id.slice(0, 8) })
            : formatAgentUiNotice(ctx.translator, 'approvalNoLongerPending', { id: req.id.slice(0, 8) }));
    }
    return true;
}

// ── /exit ────────────────────────────────────────────────────────────────────

export async function handleQuitExit(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    await ctx.requestTerminalExit(ctx.closingSessionMessage());
    return true;
}

// ── /cancel ──────────────────────────────────────────────────────────────────

export async function handleCancel(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    if (ctx.isTurnInProgress()) {
        const cancelled = await ctx.sessionService?.cancelTurn(ctx.state.sessionId) ?? false;
        ctx.notify(cancelled
            ? formatAgentUiNotice(ctx.translator, 'cancellingCurrentTurn')
            : formatAgentUiNotice(ctx.translator, 'nothingToCancel'));
        return true;
    }
    ctx.draftLines = [];
    ctx.multilineMode = false;
    ctx.shellDraftLines = [];
    ctx.shellMultilineMode = false;
    return true;
}

// ── /copy ────────────────────────────────────────────────────────────────────

export async function handleCopy(ctx: CommandHandlerContext, args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    if (args) {
        switch (args) {
            case 'input':
                await ctx.copyFocusedTextActionHandler(ctx.state.input, formatAgentUiNotice(ctx.translator, 'copyLabelInput'));
                return true;
            case 'workspace':
                await ctx.copyFocusedTextActionHandler(ctx.state.workspace, formatAgentUiNotice(ctx.translator, 'copyLabelWorkspace'));
                return true;
            case 'session':
                await ctx.copyFocusedTextActionHandler(ctx.state.sessionId, formatAgentUiNotice(ctx.translator, 'copyLabelSession'));
                return true;
            case 'model':
                await ctx.copyFocusedTextActionHandler(
                    [ctx.state.provider, ctx.state.model].filter(Boolean).join(' / '),
                    formatAgentUiNotice(ctx.translator, 'copyLabelModel')
                );
                return true;
            default:
                ctx.notify(formatAgentUiNotice(ctx.translator, 'nothingCopy'));
                return true;
        }
    }
    const msgs = ctx.state.messages;
    for (let i = msgs.length - 1; i >= 0; i--) {
        if (msgs[i].role === 'assistant' && msgs[i].content) {
            await ctx.copyFocusedTextActionHandler(msgs[i].content, formatAgentUiNotice(ctx.translator, 'copyLabelAssistantMessage'));
            return true;
        }
    }
    ctx.notify(formatAgentUiNotice(ctx.translator, 'nothingCopy'));
    return true;
}

// ── /session ─────────────────────────────────────────────────────────────────

export async function handleToolruns(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    if (!ctx.state.toolRuns.length) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'toolRunsAvailable'));
        return true;
    }
    ctx.state.setSessionsFocused(false);
    ctx.transcriptNavigationController.setFocused(false);
    ctx.state.setProjectsFocused(false);
    ctx.state.setToolsFocused(false);
    ctx.state.setApprovalsFocused(false);
    ctx.state.setTasksFocused(false);
    ctx.state.setJobsFocused(false);
    ctx.state.closeMessageDetail();
    ctx.state.closeReview();
    ctx.state.closeGitSnapshotDetail();
    ctx.state.setToolRunsFocused(true);
    return true;
}

// ── /search ──────────────────────────────────────────────────────────────────

export async function handleApprovals(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    const pending = await ctx.getPendingApprovals(ctx.state.sessionId);
    if (!pending.length) {
        ctx.notify(formatAgentUiNotice(ctx.translator, 'pendingApprovals'));
        return true;
    }
    ctx.state.setPendingApprovals(pending);
    ctx.state.setSessionsFocused(false);
    ctx.state.setToolsFocused(false);
    ctx.transcriptNavigationController.setFocused(false);
    ctx.state.closeMessageDetail();
    ctx.state.closeReview();
    ctx.state.closeGitSnapshotDetail();
    ctx.state.setApprovalsFocused(true);
    ctx.updateTerminalTitle();
    return true;
}

// ── /review ──────────────────────────────────────────────────────────────────

export async function handleGitSnapshots(ctx: CommandHandlerContext, args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    if (ctx.isTurnInProgress()) {
        ctx.notifyBusyState();
        return true;
    }
    await ctx.runGitSnapshotsCommand(String(args || '').trim());
    return true;
}

// ── /outputs ─────────────────────────────────────────────────────────────────

export async function handleOutputs(ctx: CommandHandlerContext, _args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    ctx.state.toggleCommandOutputs();
    return true;
}
