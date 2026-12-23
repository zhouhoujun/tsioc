import type { CommandHandlerContext } from './CommandHandlerContext';
import { formatUiNotice } from './agent-ui.i18n';
import { resolveLspDiagnosticPath } from './LspDiagnostics';

/**
 * `/format` — run the configured LSP formatter and write the result.
 *
 * Like `/check`, this goes through `tools.invoke` (`lsp_format`), so the LSP
 * client stays in `@tsdi/agent-tools`; TUI runs in-process, Web/attach goes
 * through the gateway (where workspace trust gates the write).
 */

interface FormatOptions {
    files: string[];
    write: boolean;
}

/** Split `--check`/`--dry-run` from file paths; the last flag wins. */
export function parseFormatCommandArgs(args: string): FormatOptions {
    const files: string[] = [];
    let write = true;
    for (const token of String(args || '').trim().split(/\s+/).filter(Boolean)) {
        if (token === '--check' || token === '--dry-run' || token === '-n') {
            write = false;
            continue;
        }
        if (token === '--write') {
            write = true;
            continue;
        }
        files.push(token);
    }
    return { files, write };
}

export async function runFormatCommand(ctx: CommandHandlerContext, args: string): Promise<boolean> {
    if (ctx.isTurnInProgress()) {
        ctx.notifyBusyState();
        return true;
    }
    const { files, write } = parseFormatCommandArgs(args);
    if (!files.length) {
        ctx.notify(formatUiNotice(ctx.translator, 'lspFormatUsage'));
        return true;
    }
    if (!ctx.invokeTool) {
        ctx.notify(formatUiNotice(ctx.translator, 'lspFormatUnsupported'));
        return true;
    }
    const lines: string[] = [];
    let changed = 0;
    let unchanged = 0;
    for (const requestedPath of files) {
        const filePath = resolveLspDiagnosticPath(requestedPath, ctx.workspace);
        try {
            await ctx.activateTool?.('lsp_format');
            const result = await ctx.invokeTool('lsp_format', { filePath, write });
            if (!result || result.available === false) {
                lines.push(formatUiNotice(ctx.translator, 'lspFormatUnavailable', {
                    file: filePath,
                    message: String(result?.message || '')
                }));
                continue;
            }
            if (!result.changed) {
                unchanged++;
                lines.push(formatUiNotice(ctx.translator, 'lspFormatUnchanged', { file: filePath }));
                continue;
            }
            changed++;
            lines.push(formatUiNotice(ctx.translator, result.written ? 'lspFormatWritten' : 'lspFormatPreview', {
                file: filePath,
                edits: Number(result.editCount) || 0
            }));
        } catch (error: any) {
            lines.push(formatUiNotice(ctx.translator, 'lspFormatFailed', {
                file: filePath,
                error: error?.message || String(error)
            }));
        }
    }
    if (changed + unchanged > 0) {
        lines.unshift(formatUiNotice(ctx.translator, 'lspFormatSummary', { changed, unchanged }));
    }
    ctx.state.openTextOverlay(
        formatUiNotice(ctx.translator, 'lspFormatTitle'),
        lines.length ? lines : [formatUiNotice(ctx.translator, 'lspFormatUnchanged', { file: files.join(', ') })],
        Math.min(24, Math.max(4, lines.length || 1))
    );
    return true;
}
