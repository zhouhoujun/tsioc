import { FileAdapter } from '@tsdi/common';
import type { AgentTurnMessageInput } from '@tsdi/agent';
import type {
    SessionExportFormat,
    SessionExportResult,
} from './SessionService';
import type {
    PendingAttachment,
} from './AgentSessionState';
import { PathProvider, resolveDirectory } from './PathProvider';
import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';
import { resolveAttachmentType, supportedAttachmentFormats } from './Attachments';

// ── Export / attachment context ──────────────────────────────────────────────

export interface ExportHandlerContext {
    translator?: UiTranslator | null;
    state: {
        sessionId: string;
        pendingAttachments: PendingAttachment[];
        openSelectMenu: (title: string, options: Array<{ label: string; value: string; description?: string; detail?: string }>, initialIndex?: number, footer?: string) => void;
        clearPendingAttachments: () => void;
        setPendingAttachments: (attachments: PendingAttachment[]) => void;
        /** Browser hosts deliver `/export` as a download instead of writing on the server. */
        downloadSessionExport?: (result: { fileName: string; content: string; contentType?: string }) => void | Promise<void>;
    };
    sessionService: {
        exportSession(sessionId: string, options: { format: SessionExportFormat }): Promise<SessionExportResult>;
        importSession?(messages: Array<Record<string, any>>, options?: { title?: string; summary?: string }): Promise<{ sessionId: string; messageCount: number }>;
    };
    refreshSessions?(): Promise<void>;
    openSession?(sessionId?: string, options?: { background?: boolean }): Promise<void>;
    app: {
        get(token: any, notFoundValue?: any): any;
    };
    workspace: string;
    notify: (msg: string, duration?: number) => void;
}

// ── Export command ───────────────────────────────────────────────────────────

export async function runExportCommand(
    ctx: ExportHandlerContext,
    args: string
): Promise<boolean> {
    if (!ctx.sessionService) {
        ctx.notify(formatUiNotice(ctx.translator, 'sessionExportUnavailable'));
        return true;
    }
    const parsed = parseExportArgs(args);
    const sessionId = parsed.sessionId || ctx.state.sessionId;
    if (!sessionId) {
        ctx.notify(formatUiNotice(ctx.translator, 'sessionSelectedExport'));
        return true;
    }
    const result = await ctx.sessionService.exportSession(sessionId, { format: parsed.format });
    if (typeof ctx.state.downloadSessionExport === 'function') {
        const requestedName = String(parsed.path || '').split(/[\\/]/).filter(Boolean).pop();
        const fileName = requestedName || result.fileName;
        await ctx.state.downloadSessionExport({ fileName, content: result.content, contentType: result.contentType });
        ctx.notify(formatUiNotice(ctx.translator, 'exportDownloaded', { name: fileName }));
        return true;
    }
    const outcome = await tryWriteSessionExport(ctx, result, parsed.path);
    if (outcome.path) {
        ctx.notify(formatUiNotice(ctx.translator, 'exportedSessionToPath', { sessionId: sessionId, targetPath: outcome.path }));
        return true;
    }
    if (outcome.error) {
        // A requested file that could not be written used to fall back to the
        // preview silently, so the user believed the export had been saved.
        // Throwing surfaces `$ /export … failed: …` in the transcript, which is
        // persistent and visible (a status notice is hidden by the preview).
        throw new Error(formatUiNotice(ctx.translator, 'exportWriteFailed', {
            path: parsed.path || result.fileName,
            error: outcome.error
        }));
    }
    previewSessionExport(ctx, result);
    ctx.notify(formatUiNotice(ctx.translator, 'exportPreviewReady', { sessionId: sessionId, format: result.format.toUpperCase() }));
    return true;
}

export function parseExportArgs(
    args: string
): { format: SessionExportFormat; sessionId?: string; path?: string } {
    const tokens = String(args || '').trim().split(/\s+/).filter(Boolean);
    let format: SessionExportFormat = 'json';
    if (tokens[0] && /^(json|jsonl|html)$/i.test(tokens[0])) {
        format = tokens.shift()!.toLowerCase() as SessionExportFormat;
    }
    if (!tokens.length) {
        return { format };
    }
    if (tokens.length === 1) {
        const token = tokens[0];
        return looksLikeExportPath(token)
            ? { format, path: token }
            : { format, sessionId: token };
    }
    return {
        format,
        sessionId: tokens.shift(),
        path: tokens.join(' ')
    };
}

export function looksLikeExportPath(value: string): boolean {
    const token = String(value || '').trim();
    return !!token && (
        /[\\/]/.test(token)
        || token.startsWith('.')
        || token.endsWith('.json')
        || token.endsWith('.jsonl')
        || token.endsWith('.html')
    );
}

/** Outcome of a requested export write: the path, or why it failed. */
export interface SessionExportWriteOutcome {
    path?: string;
    error?: string;
}

export async function tryWriteSessionExport(
    ctx: ExportHandlerContext,
    result: SessionExportResult,
    requestedPath?: string
): Promise<SessionExportWriteOutcome> {
    const fileAdapter = resolveFileAdapter(ctx);
    if (!fileAdapter) {
        return {};
    }
    const paths = ctx.app?.get(PathProvider, null) as PathProvider | null;
    const targetPath = resolveExportTargetPath(fileAdapter, ctx.workspace, result, requestedPath, paths);
    try {
        const dirname = resolvePathDirectory(targetPath, fileAdapter);
        if (dirname) {
            await fileAdapter.mkdir(dirname, { recursive: true });
        }
        await fileAdapter.writeText(targetPath, result.content, 'utf-8');
        return { path: targetPath };
    } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
    }
}

export function previewSessionExport(
    ctx: ExportHandlerContext,
    result: SessionExportResult
): void {
    const messageCount = Number(result.session?.messageCount ?? result.messages.length);
    const toolCallCount = Number(result.session?.toolCallCount ?? result.toolCalls.length);
    const messages = formatUiNotice(ctx.translator, messageCount === 1 ? 'exportPreviewMessageOne' : 'exportPreviewMessages', { count: messageCount });
    const toolCalls = formatUiNotice(ctx.translator, toolCallCount === 1 ? 'exportPreviewToolCallOne' : 'exportPreviewToolCalls', { count: toolCallCount });
    ctx.state.openSelectMenu(
        formatUiNotice(ctx.translator, 'exportPreviewTitle', { format: result.format }),
        [{
            label: result.fileName,
            value: result.fileName,
            description: `${messages} · ${toolCalls}`,
            // Raw HTML would flood the preview card; name it and its size.
            detail: String(result.format) === 'html'
                ? `${result.fileName} · ${result.content.length} bytes`
                : result.content
        }],
        0,
        formatUiNotice(ctx.translator, 'exportPreviewHint')
    );
}

export function resolveFileAdapter(ctx: ExportHandlerContext): FileAdapter | null {
    return ctx.app?.get(FileAdapter, null) as FileAdapter | null;
}

export function resolveExportTargetPath(
    fileAdapter: FileAdapter,
    workspace: string,
    result: SessionExportResult,
    requestedPath?: string,
    paths?: PathProvider | null
): string {
    const trimmed = String(requestedPath || '').trim();
    if (trimmed) {
        if (fileAdapter.isAbsolute(trimmed)) {
            return fileAdapter.normalize(trimmed);
        }
        const ws = String(workspace || '').trim();
        return ws
            ? fileAdapter.resolve(ws, trimmed)
            : fileAdapter.normalize(trimmed);
    }
    const ws = String(workspace || '').trim();
    const directory = paths?.dotDirectory(ws || '.') || resolveDirectory(fileAdapter, ws || '.');
    return fileAdapter.join(directory, 'exports', result.fileName);
}

export function resolvePathDirectory(targetPath: string, fileAdapter: FileAdapter): string {
    const normalized = fileAdapter.normalize(targetPath).replace(/[\\/]+$/, '');
    const slashIndex = Math.max(normalized.lastIndexOf('/'), normalized.lastIndexOf('\\'));
    if (slashIndex < 0) {
        return '.';
    }
    if (/^[a-zA-Z]:[\\/]/.test(normalized) && slashIndex === 2) {
        return normalized.slice(0, 3);
    }
    if (slashIndex === 0) {
        return normalized.slice(0, 1);
    }
    return normalized.slice(0, slashIndex);
}

// ── Attachment command ───────────────────────────────────────────────────────

function resolveAttachmentMediaType(filePath: string, kind: 'image' | 'file'): string | undefined {
    const resolved = resolveAttachmentType(filePath);
    return resolved?.kind === kind ? resolved.mediaType : undefined;
}

export function resolveAttachmentTargetPath(
    targetPath: string,
    workspace: string,
    fileAdapter: FileAdapter,
    translator?: UiTranslator | null
): string {
    const trimmed = String(targetPath || '').trim();
    if (!trimmed) {
        throw new Error(formatUiNotice(translator, 'attachUsage'));
    }
    if (fileAdapter.isAbsolute(trimmed)) {
        return fileAdapter.normalize(trimmed);
    }
    const ws = String(workspace || '').trim();
    return ws
        ? fileAdapter.resolve(ws, trimmed)
        : fileAdapter.normalize(trimmed);
}

export function describePendingAttachments(
    attachments: PendingAttachment[],
    translator?: UiTranslator | null
): string {
    if (!attachments.length) {
        return formatUiNotice(translator, 'noPendingAttachments');
    }
    return formatUiNotice(translator, 'pendingAttachmentsTitle', { names: attachments.map(item => item.name).join(', ') });
}

export function buildTurnMessageInput(
    prompt: string,
    attachments: PendingAttachment[]
): AgentTurnMessageInput | undefined {
    if (!attachments.length) {
        return undefined;
    }
    return {
        content: prompt,
        parts: [
            ...(prompt ? [{ type: 'text', text: prompt } as const] : []),
            ...attachments.map(attachment => attachment.kind === 'file'
                ? ({
                    type: 'file' as const,
                    dataUrl: attachment.dataUrl || '',
                    mediaType: attachment.mediaType || 'application/octet-stream',
                    name: attachment.name
                })
                : ({
                    type: 'image' as const,
                    imageUrl: attachment.imageUrl || '',
                    mediaType: attachment.mediaType,
                    name: attachment.name
                })
            )
        ]
    };
}

export async function runAttachCommand(
    ctx: ExportHandlerContext,
    args: string
): Promise<boolean> {
    const trimmed = String(args || '').trim();
    if (!trimmed) {
        ctx.notify(describePendingAttachments(ctx.state.pendingAttachments, ctx.translator));
        return true;
    }
    if (/^(clear|reset)$/i.test(trimmed)) {
        ctx.state.clearPendingAttachments();
        ctx.notify(formatUiNotice(ctx.translator, 'clearedPendingAttachments'));
        return true;
    }
    const fileAdapter = resolveFileAdapter(ctx);
    if (!fileAdapter) {
        ctx.notify(formatUiNotice(ctx.translator, 'attachUnavailableFile'));
        return true;
    }
    try {
        const attachment = await loadPendingAttachment(trimmed, ctx.workspace, fileAdapter, ctx.translator);
        ctx.state.setPendingAttachments([
            ...ctx.state.pendingAttachments.filter(item => item.path !== attachment.path),
            attachment
        ]);
        ctx.notify(formatUiNotice(ctx.translator, 'attachedName', { name: attachment.name }));
        return true;
    } catch (error) {
        ctx.notify(formatUiNotice(ctx.translator, 'attachFailed', { error: error instanceof Error ? error.message : String(error) }));
        return true;
    }
}

export async function loadPendingAttachment(
    targetPath: string,
    workspace: string,
    fileAdapter: FileAdapter,
    translator?: UiTranslator | null
): Promise<PendingAttachment> {
    const absolutePath = resolveAttachmentTargetPath(targetPath, workspace, fileAdapter, translator);
    const imageMediaType = resolveAttachmentMediaType(absolutePath, 'image');
    if (imageMediaType) {
        const bytes = await readFileBytes(absolutePath, fileAdapter);
        return {
            id: `attachment-${Date.now()}-${Math.random()}`,
            kind: 'image',
            path: absolutePath,
            name: absolutePath.split(/[\\/]/).pop() || absolutePath,
            mediaType: imageMediaType,
            imageUrl: `data:${imageMediaType};base64,${encodeBase64(bytes)}`
        };
    }
    const docMediaType = resolveAttachmentMediaType(absolutePath, 'file');
    if (docMediaType) {
        const bytes = await readFileBytes(absolutePath, fileAdapter);
        return {
            id: `attachment-${Date.now()}-${Math.random()}`,
            kind: 'file',
            path: absolutePath,
            name: absolutePath.split(/[\\/]/).pop() || absolutePath,
            mediaType: docMediaType,
            dataUrl: `data:${docMediaType};base64,${encodeBase64(bytes)}`
        };
    }
    throw new Error(formatUiNotice(translator, 'unsupportedAttachmentFormat', {
        targetPath,
        formats: supportedAttachmentFormats()
    }));
}

// ── Binary helpers ───────────────────────────────────────────────────────────

export async function readFileBytes(
    targetPath: string,
    fileAdapter: FileAdapter
): Promise<Uint8Array> {
    const readable = fileAdapter.read(targetPath) as any;
    if (readable && typeof readable[Symbol.asyncIterator] === 'function') {
        const chunks: Uint8Array[] = [];
        let total = 0;
        for await (const chunk of readable) {
            const bytes = await normalizeBinaryChunk(chunk);
            if (!bytes.length) {
                continue;
            }
            chunks.push(bytes);
            total += bytes.length;
        }
        return concatUint8Arrays(chunks, total);
    }
    return await new Promise<Uint8Array>((resolve, reject) => {
        const chunks: Uint8Array[] = [];
        let total = 0;
        let finished = false;
        const pending: Array<Promise<void>> = [];
        const finish = () => {
            if (finished) {
                return;
            }
            finished = true;
            void Promise.all(pending)
                .then(() => resolve(concatUint8Arrays(chunks, total)))
                .catch(reject);
        };
        const fail = (error: Error) => {
            if (finished) {
                return;
            }
            finished = true;
            reject(error);
        };
        readable?.on?.('data', (chunk: any) => {
            pending.push(normalizeBinaryChunk(chunk)
                .then(bytes => {
                    if (!bytes.length) {
                        return;
                    }
                    chunks.push(bytes);
                    total += bytes.length;
                })
                .catch(fail));
        });
        readable?.once?.('end', finish);
        readable?.once?.('close', finish);
        readable?.once?.('error', fail);
    });
}

export async function normalizeBinaryChunk(chunk: any): Promise<Uint8Array> {
    if (!chunk) {
        return new Uint8Array(0);
    }
    if (chunk instanceof Uint8Array) {
        return chunk;
    }
    if (typeof ArrayBuffer !== 'undefined' && chunk instanceof ArrayBuffer) {
        return new Uint8Array(chunk);
    }
    if (typeof chunk?.arrayBuffer === 'function') {
        return new Uint8Array(await chunk.arrayBuffer());
    }
    if (typeof chunk === 'string') {
        return new TextEncoder().encode(chunk);
    }
    if (Array.isArray(chunk)) {
        return Uint8Array.from(chunk);
    }
    return new Uint8Array(0);
}

export function concatUint8Arrays(chunks: Uint8Array[], total: number): Uint8Array {
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
    }
    return bytes;
}

export function encodeBase64(bytes: Uint8Array): string {
    const runtimeBuffer = (globalThis as { Buffer?: { from(value: Uint8Array): { toString(encoding: string): string } } }).Buffer;
    if (runtimeBuffer) return runtimeBuffer.from(bytes).toString('base64');
    if (typeof globalThis.btoa === 'function') {
        let binary = '';
        const chunkSize = 0x8000;
        for (let index = 0; index < bytes.length; index += chunkSize) {
            const slice = bytes.subarray(index, index + chunkSize);
            binary += String.fromCharCode(...Array.from(slice));
        }
        return globalThis.btoa(binary);
    }
    throw new Error(formatUiNotice(undefined, 'base64EncodingUnavailable'));
}
