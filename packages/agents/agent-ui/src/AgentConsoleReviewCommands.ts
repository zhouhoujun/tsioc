import type { CommandHandlerContext } from './AgentConsoleCommandHandlerContext';
import { formatAgentUiNotice } from './agent-ui.i18n';

function openReviewDialog(ctx: CommandHandlerContext, titleKey: string, lines: string[]): void {
    ctx.state.openTextOverlay(
        formatAgentUiNotice(ctx.translator, titleKey),
        lines,
        Math.min(24, lines.length)
    );
}

export async function handleReview(ctx: CommandHandlerContext, args: string, _resolved: { command: string; matches: string[] }): Promise<boolean> {
    if (ctx.isTurnInProgress()) {
        ctx.notifyBusyState();
        return true;
    }
    if (args) {
        const arg = args.trim();
        const canAnnotate = !!ctx.state.reviewOpen && ctx.state.reviewFileSections.length > 0;
        const notifyReviewClosed = () => ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewOpenFirst'));
        if (arg === 'summary') {
            openReviewDialog(ctx, 'reviewSummaryTitle', ctx.state.getReviewAnnotationSummary());
            return true;
        }
        if (arg === 'approve-all') {
            if (!canAnnotate) { notifyReviewClosed(); return true; }
            ctx.state.approveAllReviewFiles();
            ctx.notify(formatAgentUiNotice(ctx.translator, 'allFilesApproved'));
            return true;
        }
        if (arg === 'clear-all') {
            if (!canAnnotate) { notifyReviewClosed(); return true; }
            ctx.state.clearAllReviewAnnotations();
            ctx.notify(formatAgentUiNotice(ctx.translator, 'allAnnotationsCleared'));
            return true;
        }
        if (arg === 'clear') {
            if (!canAnnotate) { notifyReviewClosed(); return true; }
            ctx.state.clearReviewFileAnnotation();
            ctx.notify(formatAgentUiNotice(ctx.translator, 'annotationCleared'));
            return true;
        }
        if (arg === 'export') {
            const report = ctx.state.getReviewExportReport();
            if (!report.length) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewDataExport'));
                return true;
            }
            openReviewDialog(ctx, 'reviewExportTitle', report);
            return true;
        }
        if (arg === 'comments' || arg.startsWith('comments ')) {
            return handleReviewComments(ctx, arg.slice(8).trim());
        }
        if (arg === 'risk') {
            const sections = ctx.state.reviewFileSections;
            if (!sections.length) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewFilesAnalyze'));
                return true;
            }
            const riskLines = sections.map(section => {
                const risk = ctx.state.computeFileRiskScore(section);
                const annot = ctx.state.reviewFileAnnotations[section.path];
                const marker = annot ? (annot.status === 'approved' ? ' ✓' : ' ✗') : '';
                return formatAgentUiNotice(ctx.translator, 'riskTableRow', { score: String(risk.score).padStart(2, ' '), riskLevel: risk.level.padEnd(8, ' '), path: section.path, additions: section.additions, deletions: section.deletions, marker, comment: annot?.comment ? ` - ${annot.comment}` : '' });
            });
            openReviewDialog(ctx, 'reviewRiskTitle', riskLines);
            return true;
        }
        if (arg.startsWith('approve')) {
            if (!canAnnotate) { notifyReviewClosed(); return true; }
            const comment = arg.slice(7).trim() || undefined;
            ctx.state.setReviewFileAnnotation('approved', comment);
            ctx.notify(comment ? formatAgentUiNotice(ctx.translator, 'fileApprovedWithComment', { comment: comment }) : formatAgentUiNotice(ctx.translator, 'fileApproved'));
            return true;
        }
        if (arg.startsWith('reject')) {
            if (!canAnnotate) { notifyReviewClosed(); return true; }
            const comment = arg.slice(6).trim() || undefined;
            ctx.state.setReviewFileAnnotation('rejected', comment);
            ctx.notify(comment ? formatAgentUiNotice(ctx.translator, 'fileRejectedWithComment', { comment: comment }) : formatAgentUiNotice(ctx.translator, 'fileRejected'));
            return true;
        }
        if (arg === 'diff' || arg.startsWith('diff ')) {
            const base = arg.length > 5 ? arg.slice(5).trim() : undefined;
            return ctx.openGitDiffReview(base);
        }
        if (arg === 'run' || arg.startsWith('run ')) {
            const base = arg.length > 4 ? arg.slice(4).trim() : undefined;
            return ctx.runGitDiffReviewAnalysis(base);
        }
        if (arg === 'findings' || arg.startsWith('findings ')) {
            const commit = arg.length > 9 ? arg.slice(9).trim() : undefined;
            return ctx.listReviewFindings(commit);
        }
        if (arg === 'show' || arg.startsWith('show ')) {
            const id = arg.length > 5 ? arg.slice(5).trim() : undefined;
            return ctx.showReviewRun(id);
        }
        await ctx.openCodingTaskReview(arg);
        return true;
    }
    return ctx.openCodingTaskReviewSelector();
}

function reviewCommentRange(comment: any): string {
    const start = Number(comment?.startLine) || 0;
    const end = Number(comment?.endLine) || start;
    return end > start ? `${start}-${end}` : `${start}`;
}

function reviewCommentUsage(ctx: CommandHandlerContext): void {
    ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewCommentUsage'));
}

/**
 * `/review comments` reads and edits the session-scoped line comments that the
 * Web review panel writes. Kept on the command surface so the terminal keeps a
 * complete review flow without a separate editor panel.
 */
async function handleReviewComments(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    const tokens = args.split(/\s+/).filter(Boolean);
    const action = tokens[0] || 'list';
    if (action === 'list') {
        await ctx.state.loadReviewLineComments?.();
        const comments = [...(ctx.state.reviewLineComments || [])].sort((left, right) =>
            String(left?.path || '').localeCompare(String(right?.path || ''))
            || (Number(left?.startLine) || 0) - (Number(right?.startLine) || 0)
        );
        if (!comments.length) {
            ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewNoComments'));
            return true;
        }
        openReviewDialog(ctx, 'reviewCommentsTitle', comments.map(comment => formatAgentUiNotice(ctx.translator, 'reviewCommentItem', {
            id: comment.id,
            path: comment.path,
            range: reviewCommentRange(comment),
            body: comment.body
        })));
        return true;
    }
    if (action === 'delete') {
        const id = tokens[1];
        if (!id) {
            reviewCommentUsage(ctx);
            return true;
        }
        const exists = (ctx.state.reviewLineComments || []).some(comment => comment.id === id);
        const removed = exists ? await ctx.state.deleteReviewLineComment?.(id) : false;
        ctx.notify(formatAgentUiNotice(ctx.translator, removed ? 'reviewCommentDeleted' : 'reviewCommentNotFound'));
        return true;
    }
    if (action === 'add' || action === 'edit') {
        const body = tokens.slice(2).join(' ');
        if (!body) {
            reviewCommentUsage(ctx);
            return true;
        }
        let input: Record<string, any>;
        if (action === 'edit') {
            const id = tokens[1];
            const existing = (ctx.state.reviewLineComments || []).find(comment => comment.id === id);
            if (!existing) {
                ctx.notify(formatAgentUiNotice(ctx.translator, 'reviewCommentNotFound'));
                return true;
            }
            input = {
                id,
                path: existing.path,
                startLine: existing.startLine,
                endLine: existing.endLine ?? existing.startLine,
                side: existing.side || 'new',
                body
            };
        } else {
            const target = tokens[1] || '';
            const match = /^(.+):(\d+)(?:-(\d+))?$/.exec(target);
            if (!match) {
                reviewCommentUsage(ctx);
                return true;
            }
            input = {
                path: match[1],
                startLine: Number(match[2]),
                endLine: Number(match[3] || match[2]),
                side: 'new',
                body
            };
        }
        const saved = await ctx.state.saveReviewLineComment?.(input);
        ctx.notify(formatAgentUiNotice(ctx.translator, saved ? 'reviewCommentSaved' : 'reviewCommentSaveFailed'));
        return true;
    }
    reviewCommentUsage(ctx);
    return true;
}

// ── /quality ─────────────────────────────────────────────────────────────────

