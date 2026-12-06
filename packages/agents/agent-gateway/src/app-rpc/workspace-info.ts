import { execFile } from 'child_process';
import { promisify } from 'util';
import * as fs from 'fs';
import * as path from 'path';
import { AppRpcError } from '../contracts/AppRpc';
import { collectWorkspaceRoots, matchWorkspaceRoot } from './workspace-roots';

const execFileAsync = promisify(execFile);
const MAX_NAME = 120;
const MAX_STARTUP = 32 * 1024;

interface WorkspaceInfoHost {
    resolveWorkspace(): string;
    options?: { workspaceRoots?: string[] };
}

export interface AgentWorkspaceProjectMetadata {
    name?: string;
    color?: string;
    icon?: string;
    startup?: string;
}

function metadataPath(root: string): string {
    return path.join(root, '.tsdi-agent', 'project.json');
}

/**
 * Server-side sanitization is deliberately separate from the shared UI type:
 * the gateway must not trust client-supplied metadata.
 */
function sanitizeMetadata(value: unknown): AgentWorkspaceProjectMetadata {
    const input = value && typeof value === 'object' ? value as any : {};
    const name = typeof input.name === 'string' ? input.name.trim().slice(0, MAX_NAME) : undefined;
    const color = typeof input.color === 'string' && /^#[0-9a-f]{6}$/i.test(input.color.trim()) ? input.color.trim().toLowerCase() : undefined;
    const icon = typeof input.icon === 'string' ? input.icon.trim().slice(0, MAX_NAME) : undefined;
    const startup = typeof input.startup === 'string' ? input.startup.slice(0, MAX_STARTUP) : undefined;
    return {
        ...(name ? { name } : {}), ...(color ? { color } : {}),
        ...(icon ? { icon } : {}), ...(startup ? { startup } : {})
    };
}

function requireDirectory(value: string): string {
    const resolved = path.resolve(value);
    if (!resolved || resolved === path.parse(resolved).root) {
        throw new AppRpcError(-32602, 'A workspace root is required.');
    }
    return resolved;
}

/**
 * Resolve the workspace a project request applies to. An explicit workspace is
 * only honoured when it is inside one of the gateway's allowed roots, so the
 * browser can never read another project's metadata.
 */
function root(host: WorkspaceInfoHost, params?: any): string {
    const requested = String(params?.workspace || '').trim();
    if (!requested) {
        return requireDirectory(host.resolveWorkspace());
    }
    const roots = collectWorkspaceRoots(host.resolveWorkspace(), host.options?.workspaceRoots);
    if (!matchWorkspaceRoot(requested, roots)) {
        throw new AppRpcError(-32602, `Workspace is outside the allowed roots: ${requested}`);
    }
    return requireDirectory(requested);
}

async function git(cwd: string, args: string[]): Promise<string> {
    const result = await execFileAsync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1024 * 1024 });
    return String(result.stdout || '').trim();
}

/**
 * Count user-visible changes from `git status --porcelain`.
 *
 * The agent's own `.tsdi-agent/` files (settings, project metadata, tool output)
 * are not user changes and must not inflate the project details counter, the
 * same rule `/diff` and `/review` follow.
 */
export function countUserWorkspaceChanges(status: string): number {
    return String(status || '')
        .split('\n')
        .filter(line => {
            if (!line.trim()) {
                return false;
            }
            const changePath = statusPath(line);
            return !!changePath && changePath !== '.tsdi-agent' && !changePath.startsWith('.tsdi-agent/');
        }).length;
}

function statusPath(line: string): string {
    let value = line.slice(3).trim();
    const renamed = value.indexOf(' -> ');
    if (renamed >= 0) {
        value = value.slice(renamed + 4);
    }
    if (value.startsWith('"') && value.endsWith('"')) {
        value = value.slice(1, -1);
    }
    return value.replace(/\\/g, '/');
}

export async function workspaceInfo(host: WorkspaceInfoHost, params?: any): Promise<any> {
    const cwd = root(host, params);
    let branch = '';
    let modified = 0;
    let gitAvailable = false;
    try {
        branch = await git(cwd, ['branch', '--show-current']);
        // `rev-parse` distinguishes a Git failure from an empty branch name.
        await git(cwd, ['rev-parse', '--git-dir']);
        gitAvailable = true;
        const status = await git(cwd, ['status', '--porcelain', '--untracked-files=all']);
        modified = countUserWorkspaceChanges(status);
    } catch {
        gitAvailable = false;
    }
    return {
        workspace: cwd,
        git: { available: gitAvailable, branch: gitAvailable && branch ? branch : undefined, modified: gitAvailable ? modified : 0 },
        metadata: await readWorkspaceProjectMetadata(host, params)
    };
}

export async function readWorkspaceProjectMetadata(host: WorkspaceInfoHost, params?: any): Promise<AgentWorkspaceProjectMetadata> {
    try {
        const text = await fs.promises.readFile(metadataPath(root(host, params)), 'utf8');
        return sanitizeMetadata(JSON.parse(text));
    } catch (error: any) {
        if (error instanceof AppRpcError) {
            throw error;
        }
        return {};
    }
}

export async function writeWorkspaceProjectMetadata(host: WorkspaceInfoHost, value: unknown, params?: any): Promise<AgentWorkspaceProjectMetadata> {
    const target = root(host, params);
    const next = sanitizeMetadata(value);
    await fs.promises.mkdir(path.dirname(metadataPath(target)), { recursive: true });
    await fs.promises.writeFile(metadataPath(target), JSON.stringify(next, null, 2) + '\n', 'utf8');
    return next;
}
