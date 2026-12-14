export { downloadAgentWebFile } from './download';
import type { FileAdapter, FileDirectoryEntry } from '@tsdi/common';

interface WorkspaceFsRpc {
    request(method: string, params?: Record<string, unknown>, context?: unknown): Promise<any>;
}

/** Normalize a POSIX path without pulling Node's `path` into the browser. */
function normalizePosix(input: string): string {
    const absolute = input.startsWith('/');
    const segments: string[] = [];
    for (const segment of input.split('/')) {
        if (!segment || segment === '.') continue;
        if (segment === '..') {
            segments.pop();
            continue;
        }
        segments.push(segment);
    }
    return `${absolute ? '/' : ''}${segments.join('/')}` || (absolute ? '/' : '.');
}

/**
 * Browser `FileAdapter` backed by the gateway workspace RPC.
 *
 * The shared workspace mention provider (`@file`, `@dir/`) already speaks
 * `FileAdapter`; wiring this adapter reuses its traversal, sorting and
 * range-context logic in the browser instead of duplicating it.
 */
export function createAgentWebRemoteFileAdapter(rpc: WorkspaceFsRpc): FileAdapter {
    const adapter = {
        isAbsolute(path: string): boolean {
            return String(path || '').startsWith('/');
        },
        normalize(path: string): string {
            return normalizePosix(String(path || ''));
        },
        join(...paths: string[]): string {
            return normalizePosix(paths.filter(part => part !== '' && part != null).join('/'));
        },
        resolve(...paths: string[]): string {
            return normalizePosix(paths.filter(part => part !== '' && part != null).join('/'));
        },
        extname(path: string): string {
            const name = String(path || '').split('/').pop() || '';
            const index = name.lastIndexOf('.');
            return index <= 0 ? '' : name.slice(index);
        },
        existsSync(): boolean {
            return false;
        },
        async list(directory: string): Promise<FileDirectoryEntry[]> {
            const entries = await rpc.request('workspace.list', { path: directory });
            return Array.isArray(entries)
                ? entries.map((entry: any) => ({
                    name: String(entry?.name || ''),
                    path: normalizePosix(`${directory}/${String(entry?.name || '')}`),
                    kind: entry?.kind === 'directory' ? 'directory' : entry?.kind === 'file' ? 'file' : 'other'
                }))
                : [];
        },
        async stat(path: string): Promise<any> {
            const result = await rpc.request('workspace.stat', { path });
            if (!result) {
                return undefined;
            }
            const kind = String(result.kind || 'other');
            return {
                ...result,
                isDirectory: () => kind === 'directory',
                isFile: () => kind === 'file'
            };
        },
        async readText(path: string): Promise<string> {
            const result = await rpc.request('workspace.read', { path });
            return String(result?.content ?? '');
        }
    } as unknown as FileAdapter;
    return adapter;
}
