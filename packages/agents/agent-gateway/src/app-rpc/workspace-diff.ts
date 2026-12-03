import { execFile } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';

const execFileAsync = promisify(execFile);
const MAX_DIFF_BYTES = 4 * 1024 * 1024;
const IGNORED_SEGMENTS = new Set(['.tsdi-agent']);

function isIgnoredPath(value: string): boolean {
    return value.split('/').some(segment => IGNORED_SEGMENTS.has(segment));
}

interface WorkspaceDiffRpcHost {
    resolveWorkspace(): string;
}

export interface AgentWorkspaceDiffFile {
    path: string;
    status: 'modified' | 'added' | 'deleted' | 'renamed' | 'untracked';
    additions: number;
    deletions: number;
    diff: string;
}

export interface AgentWorkspaceDiffResult {
    available: boolean;
    staged: boolean;
    files: AgentWorkspaceDiffFile[];
    text: string;
}

function safeRelativePath(value: unknown): string | undefined {
    const raw = String(value || '').trim().replace(/\\/g, '/');
    if (!raw || raw.startsWith('/') || /^[a-zA-Z]+:/.test(raw)) {
        return undefined;
    }
    if (raw.split('/').some(segment => segment === '..' || segment === '')) {
        return undefined;
    }
    return raw;
}

async function runGit(cwd: string, args: string[]): Promise<string> {
    const result = await execFileAsync('git', args, { cwd, maxBuffer: MAX_DIFF_BYTES, encoding: 'utf8' });
    return String(result.stdout || '');
}

function countLines(chunk: string): { additions: number; deletions: number } {
    let additions = 0;
    let deletions = 0;
    for (const line of chunk.split('\n')) {
        if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
        else if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
    }
    return { additions, deletions };
}

function statusOf(chunk: string): AgentWorkspaceDiffFile['status'] {
    if (/^new file mode /m.test(chunk)) return 'added';
    if (/^deleted file mode /m.test(chunk)) return 'deleted';
    if (/^rename (from|to) /m.test(chunk)) return 'renamed';
    return 'modified';
}

export function parseWorkspaceDiff(text: string): AgentWorkspaceDiffFile[] {
    const files: AgentWorkspaceDiffFile[] = [];
    const chunks = String(text || '').split(/\n(?=diff --git )/);
    for (const chunk of chunks) {
        const header = chunk.match(/^diff --git a\/(.+?) b\/(.+)$/m);
        if (!header) {
            continue;
        }
        const path = header[2].trim();
        const { additions, deletions } = countLines(chunk);
        files.push({ path, status: statusOf(chunk), additions, deletions, diff: chunk });
    }
    return files;
}

/** Worktree diff for the browser review drawer. */
export async function diffWorkspaceFiles(host: WorkspaceDiffRpcHost, params: any): Promise<AgentWorkspaceDiffResult> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const cwd = path.resolve(root);
    const staged = params?.staged === true;
    const paths = (Array.isArray(params?.paths) ? params.paths : [])
        .map((item: unknown) => safeRelativePath(item))
        .filter((item: unknown): item is string => typeof item === 'string');
    const args = ['diff', '--no-color', '--find-renames', ...(staged ? ['--cached'] : []), '--', ...paths];
    let text = '';
    try {
        text = await runGit(cwd, args);
    } catch (error: any) {
        // A non-git workspace is a normal state for the browser: show an empty
        // change list instead of breaking the drawer.
        if (/not a git repository/i.test(String(error?.stderr || error?.message || ''))) {
            return { available: false, staged, files: [], text: '' };
        }
        throw new AppRpcError(-32603, `git diff failed: ${String(error?.message || error)}`);
    }
    const files = parseWorkspaceDiff(text).filter(file => !isIgnoredPath(file.path));
    const known = new Set(files.map(file => file.path));
    try {
        const status = await runGit(cwd, ['status', '--porcelain', '--untracked-files=all']);
        for (const line of status.split('\n')) {
            const match = line.match(/^\?\?\s+(.+)$/);
            if (!match) continue;
            const path = match[1].trim();
            if (!path || isIgnoredPath(path) || known.has(path)) continue;
            known.add(path);
            files.push({ path, status: 'untracked', additions: 0, deletions: 0, diff: '' });
        }
    } catch {
        // Untracked listing is best-effort; the tracked diff remains usable.
    }
    files.sort((left, right) => left.path.localeCompare(right.path));
    return { available: true, staged, files, text };
}
