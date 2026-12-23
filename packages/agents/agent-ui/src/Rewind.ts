import { formatUiNotice, type UiTranslator } from './agent-ui.i18n';
import type { SelectOption, AgentSessionState } from './AgentSessionState';

export interface FileSnapshotView {
    filePath: string;
    timestamp?: number;
    toolName?: string;
    files?: string[];
}

export interface RewindHost {
    translator?: UiTranslator | null;
    state: AgentSessionState;
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    runtime?: {
        listFileSnapshots?(sessionId: string): FileSnapshotView[];
        undoFileChange?(sessionId: string): Promise<{ filePath?: string; restored?: string } | null>;
    } | null;
    notify(message: string): void;
    select?(title: string, options: SelectOption[], selectedIndex?: number, hint?: string): Promise<string | undefined>;
    rpcRequestContext?(): any;
}

async function listSnapshots(host: RewindHost): Promise<FileSnapshotView[]> {
    if (host.appRpc) {
        const result = await host.appRpc.request(
            'session.file_snapshot.list',
            { sessionId: host.state.sessionId },
            host.rpcRequestContext?.()
        ).catch(() => null);
        if (Array.isArray(result?.snapshots)) {
            return result.snapshots;
        }
    }
    return host.runtime?.listFileSnapshots?.(host.state.sessionId) ?? [];
}

async function undoOnce(host: RewindHost): Promise<string> {
    if (host.appRpc) {
        const result = await host.appRpc.request(
            'session.undo_file',
            { sessionId: host.state.sessionId },
            host.rpcRequestContext?.()
        );
        return String(result?.filePath || '');
    }
    const result = await host.runtime?.undoFileChange?.(host.state.sessionId);
    return String(result?.filePath || '');
}

/**
 * `/rewind` — list captured file changes (newest first) and undo back to
 * before the selected change. Uses the existing FileSnapshotStore undo stack,
 * so `/redo` can still replay the reverted edits.
 */
export async function runRewindCommandView(host: RewindHost): Promise<void> {
    const snapshots = await listSnapshots(host);
    if (!snapshots.length) {
        host.notify(formatUiNotice(host.translator, 'rewindEmpty'));
        return;
    }
    const options: SelectOption[] = snapshots.map((snapshot, index) => ({
        label: `${snapshot.filePath || '(unknown)'}`,
        value: String(snapshots.length - index),
        description: [snapshot.toolName, snapshot.timestamp ? new Date(snapshot.timestamp).toLocaleTimeString() : '']
            .filter(Boolean).join(' · '),
        detail: (snapshot.files?.length || 1) > 1 ? `${snapshot.files?.length} files` : undefined
    }));
    const title = formatUiNotice(host.translator, 'rewindTitle');
    const hint = formatUiNotice(host.translator, 'rewindHint');
    const picked = host.select
        ? await host.select(title, options, options.length - 1, hint)
        : await host.state.selectAsync(title, options, options.length - 1, hint);
    const count = Math.max(0, Math.floor(Number(picked) || 0));
    if (!count) return;
    const restored: string[] = [];
    try {
        for (let index = 0; index < count; index += 1) {
            const filePath = await undoOnce(host);
            if (!filePath) break;
            restored.push(filePath);
        }
    } catch (error) {
        host.notify(formatUiNotice(host.translator, 'rewindFailed', {
            error: error instanceof Error ? error.message : String(error)
        }));
        return;
    }
    host.notify(restored.length
        ? formatUiNotice(host.translator, 'rewindRestored', { count: restored.length })
        : formatUiNotice(host.translator, 'rewindEmpty'));
}

/** Command-context adapter for `/rewind`. */
export function rewindCommandHost(ctx: import('./CommandHandlers').CommandHandlerContext): RewindHost {
    return {
        translator: ctx.translator,
        state: ctx.state as any,
        appRpc: ctx.appRpc,
        runtime: ctx.runtime as any,
        notify: (message: string) => ctx.notify(message),
        select: (title, options, index, hint) => ctx.select(title, options, index, hint),
        rpcRequestContext: () => ctx.rpcRequestContext?.()
    };
}
