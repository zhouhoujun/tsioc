import { execFile, spawn } from 'child_process';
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

function splitDiffHunks(diff: string): { header: string; hunks: string[] } {
    const lines = String(diff || '').split('\n');
    const first = lines.findIndex(line => line.startsWith('@@'));
    if (first < 0) {
        return { header: String(diff || ''), hunks: [] };
    }
    const header = lines.slice(0, first).join('\n');
    const hunks: string[] = [];
    let current: string[] = [];
    for (const line of lines.slice(first)) {
        if (line.startsWith('@@') && current.length) {
            hunks.push(current.join('\n'));
            current = [];
        }
        current.push(line);
    }
    if (current.length) {
        hunks.push(current.join('\n'));
    }
    return { header, hunks };
}

function runGitWithInput(cwd: string, args: string[], input: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const child = spawn('git', args, { cwd });
        let stderr = '';
        child.stderr.on('data', chunk => { stderr += String(chunk); });
        child.on('error', reject);
        child.on('close', code => {
            if (code === 0) resolve();
            else reject(new AppRpcError(-32603, `git apply failed: ${stderr.trim() || `exit ${code}`}`));
        });
        child.stdin.end(input);
    });
}

/** Revert one hunk of an unstaged worktree diff. */
export async function revertWorkspaceHunk(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const requested = String(params?.path || '');
    const hunk = String(params?.hunk || '');
    if (!requested || !hunk) {
        throw new AppRpcError(-32602, 'Both path and hunk are required.');
    }
    const cwd = path.resolve(root);
    const absolute = path.resolve(cwd, requested);
    const relative = path.relative(cwd, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative) || isIgnoredPath(relative)) {
        throw new AppRpcError(-32602, 'Path escapes the workspace root.');
    }
    const diff = await runGit(cwd, ['diff', '--no-color', '--', relative]);
    const { header, hunks } = splitDiffHunks(diff);
    const match = hunks.find(candidate => candidate.trimEnd() === hunk.trimEnd());
    if (!match) {
        throw new AppRpcError(-32602, 'The hunk is no longer present in the worktree diff.');
    }
    const patch = `${header}\n${match}\n`;
    await runGitWithInput(cwd, ['apply', '--reverse', '--whitespace=nowarn', '-'], patch);
    return { reverted: true, path: relative };
}

async function applyWorkspaceHunk(host: WorkspaceDiffRpcHost, params: any, mode: 'stage' | 'unstage'): Promise<any> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const requested = String(params?.path || '');
    const hunk = String(params?.hunk || '');
    if (!requested || !hunk) {
        throw new AppRpcError(-32602, 'Both path and hunk are required.');
    }
    const cwd = path.resolve(root);
    const absolute = path.resolve(cwd, requested);
    const relative = path.relative(cwd, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative) || isIgnoredPath(relative)) {
        throw new AppRpcError(-32602, 'Path escapes the workspace root.');
    }
    const diffArgs = mode === 'stage'
        ? ['diff', '--no-color', '--', relative]
        : ['diff', '--cached', '--no-color', '--', relative];
    const diff = await runGit(cwd, diffArgs);
    const { header, hunks } = splitDiffHunks(diff);
    const match = hunks.find(candidate => candidate.trimEnd() === hunk.trimEnd());
    if (!match) {
        throw new AppRpcError(-32602, 'The hunk is no longer present in the diff.');
    }
    const patch = `${header}\n${match}\n`;
    await runGitWithInput(cwd, ['apply', '--cached', ...(mode === 'unstage' ? ['--reverse'] : []), '--whitespace=nowarn', '-'], patch);
    return { applied: true, path: relative, mode };
}

export async function stageWorkspaceHunk(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    return applyWorkspaceHunk(host, params, 'stage');
}

export async function unstageWorkspaceHunk(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    return applyWorkspaceHunk(host, params, 'unstage');
}

async function applyWholeFile(host: WorkspaceDiffRpcHost, params: any, mode: 'stage' | 'unstage'): Promise<any> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const requested = String(params?.path || '');
    if (!requested) {
        throw new AppRpcError(-32602, 'A workspace file path is required.');
    }
    const cwd = path.resolve(root);
    const absolute = path.resolve(cwd, requested);
    const relative = path.relative(cwd, absolute);
    if (relative.startsWith('..') || path.isAbsolute(relative) || isIgnoredPath(relative)) {
        throw new AppRpcError(-32602, 'Path escapes the workspace root.');
    }
    if (mode === 'stage') {
        await runGit(cwd, ['add', '--', relative]);
    } else {
        await runGit(cwd, ['reset', '-q', 'HEAD', '--', relative]);
    }
    return { applied: true, path: relative, mode };
}

export async function stageWorkspaceFile(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    return applyWholeFile(host, params, 'stage');
}

export async function unstageWorkspaceFile(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    return applyWholeFile(host, params, 'unstage');
}

/** Commit the currently staged changes. */
export async function commitWorkspace(host: WorkspaceDiffRpcHost, params: any): Promise<any> {
    const root = host.resolveWorkspace();
    if (!root) {
        throw new AppRpcError(-32603, 'The gateway has no workspace configured.');
    }
    const message = String(params?.message || '').trim();
    if (!message) {
        throw new AppRpcError(-32602, 'A commit message is required.');
    }
    if (message.length > 500) {
        throw new AppRpcError(-32602, 'The commit message is too long.');
    }
    const cwd = path.resolve(root);
    try {
        const output = await runGit(cwd, ['commit', '-m', message]);
        const hash = (await runGit(cwd, ['rev-parse', '--short', 'HEAD'])).trim();
        return { committed: true, hash, summary: output.split('\n')[0] };
    } catch (error: any) {
        const detail = String(error?.stderr || error?.message || '').trim().split('\n')[0];
        throw new AppRpcError(-32602, detail || 'git commit failed.');
    }
}
