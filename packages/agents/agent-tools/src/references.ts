import { execFile } from 'child_process';
import { promises as fs } from 'fs';
import * as path from 'path';
import type { AgentReference } from '@tsdi/agent';

export interface PrepareReferencesOptions {
    /** Clone timeout per repository (default 120s). */
    timeoutMs?: number;
    /** Skip refresh when the last attempt is younger than this (default 24h). */
    refreshIntervalMs?: number;
    /** Clock injection for tests. */
    now?: () => number;
}

const META_SUFFIX = '.meta.json';

function runGit(args: string[], timeoutMs: number): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile('git', args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (error, stdout, stderr) => {
            if (error) {
                const detail = String(stderr || error.message || '').trim();
                reject(new Error(detail || `git ${args[0]} failed`));
                return;
            }
            resolve(String(stdout || ''));
        });
    });
}

async function readMeta(file: string): Promise<{ lastRefreshAt?: number } | undefined> {
    try {
        return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {
        return undefined;
    }
}

async function writeMeta(file: string, value: { lastRefreshAt: number; repository: string; branch?: string }): Promise<void> {
    await fs.mkdir(path.dirname(file), { recursive: true }).catch(() => undefined);
    await fs.writeFile(file, JSON.stringify(value, null, 2)).catch(() => undefined);
}

async function cloneReference(reference: AgentReference, timeoutMs: number): Promise<void> {
    const checkout = reference.path;
    await fs.mkdir(path.dirname(checkout), { recursive: true });
    await fs.rm(checkout, { recursive: true, force: true });
    const args = ['clone', '--depth', '1'];
    if (reference.branch) {
        args.push('--branch', reference.branch);
    }
    args.push(reference.repository!, checkout);
    await runGit(args, timeoutMs);
}

async function refreshReference(reference: AgentReference, timeoutMs: number): Promise<void> {
    const branch = reference.branch ? ['origin', reference.branch] : ['origin'];
    await runGit(['-C', reference.path, 'fetch', '--depth', '1', ...branch], timeoutMs);
    await runGit(['-C', reference.path, 'reset', '--hard', 'FETCH_HEAD'], timeoutMs);
}

/**
 * Ensure managed git references have a local checkout. Missing checkouts are
 * cloned before the turn; stale checkouts refresh in the background so startup
 * and prompts are not blocked by the network.
 */
export async function prepareAgentReferences(
    references: Record<string, AgentReference> | undefined,
    options: PrepareReferencesOptions = {}
): Promise<Record<string, AgentReference>> {
    const refs = references || {};
    const timeoutMs = Math.max(1000, Math.floor(Number(options.timeoutMs) || 120_000));
    const interval = Math.max(0, Number(options.refreshIntervalMs) || 24 * 60 * 60 * 1000);
    const now = options.now || Date.now;
    await Promise.all(Object.entries(refs).map(async ([alias, reference]) => {
        const target = String(reference?.path || '').trim();
        if (!target) {
            return;
        }
        delete reference.error;
        const exists = await fs.stat(target).then(stat => stat.isDirectory()).catch(() => false);
        if (!reference.repository) {
            if (!exists) {
                reference.error = `path does not exist: ${target}`;
            }
            return;
        }
        if (!exists) {
            try {
                await cloneReference(reference, timeoutMs);
                await writeMeta(`${target}${META_SUFFIX}`, { lastRefreshAt: now(), repository: reference.repository, branch: reference.branch });
            } catch (error: any) {
                reference.error = String(error?.message || 'clone failed');
            }
            return;
        }
        const meta = await readMeta(`${target}${META_SUFFIX}`);
        const last = Number(meta?.lastRefreshAt) || 0;
        if (now() - last < interval) {
            return;
        }
        void refreshReference(reference, timeoutMs)
            .then(() => writeMeta(`${target}${META_SUFFIX}`, { lastRefreshAt: now(), repository: reference.repository!, branch: reference.branch }))
            .catch((error: any) => { reference.error = String(error?.message || 'refresh failed'); });
    }));
    return refs;
}
