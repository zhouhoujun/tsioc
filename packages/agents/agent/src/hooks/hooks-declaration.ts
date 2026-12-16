import * as fs from 'fs';
import * as path from 'path';
import type { AgentHookDefinition, AgentHookTransport } from './AgentHooks';
import { AGENT_HOOK_STAGES, AGENT_HOOK_TRANSPORTS } from './hook-catalog';
import {
    AGENT_HOOKS_FILE,
    AGENT_HOOKS_TRUST_FILE,
    hashAgentHook,
    readAgentHooks,
    readAgentHooksTrust
} from './hooks-trust';

/**
 * `hooks.json` editing shared by the CLI and the gateway.
 *
 * Declarations are trusted by content hash (`hooks.trusted.json`), so every
 * write keeps the manifest in sync: unchanged hooks keep their grant, edited
 * or re-added hooks lose it until the user trusts them again. The browser
 * hooks card and any future terminal editor call these helpers instead of
 * rewriting the file themselves.
 */

export type AgentHookDeclarationErrorCode =
    | 'invalidStage'
    | 'invalidTransport'
    | 'invalidField'
    | 'commandRequired'
    | 'urlRequired'
    | 'toolRequired'
    | 'promptRequired'
    | 'agentRequired'
    | 'notFound';

export class AgentHookDeclarationError extends Error {
    constructor(readonly code: AgentHookDeclarationErrorCode) {
        super(`hooks-declaration:${code}`);
        this.name = 'AgentHookDeclarationError';
    }
}

/** Editable fields. `undefined` keeps the stored value, `null` removes it. */
export interface AgentHookDeclarationPatch {
    name?: string | null;
    type?: AgentHookTransport | null;
    command?: string | null;
    args?: string[] | null;
    cwd?: string | null;
    env?: Record<string, string> | null;
    timeoutMs?: number | null;
    url?: string | null;
    method?: 'GET' | 'POST' | null;
    tool?: string | null;
    server?: string | null;
    prompt?: string | null;
    agent?: string | null;
}

export interface AgentHookDeclarationSaveInput {
    stage: string;
    /** Replace this hook of the stage list; omit to append a new hook. */
    index?: number;
    patch: AgentHookDeclarationPatch;
}

/** Safe projection for the settings UI (no env/headers secrets). */
export interface AgentHookDeclaration {
    stage: string;
    index: number;
    type: AgentHookTransport;
    name?: string;
    command?: string;
    url?: string;
    timeoutMs?: number;
    args?: string[];
    cwd?: string;
    method?: 'GET' | 'POST';
    server?: string;
    tool?: string;
    prompt?: string;
    agent?: string;
    trusted: boolean;
    trustedAt?: number;
}

function stageList(hooks: Record<string, any>, stage: string): any[] {
    const value = (hooks as any)[stage];
    if (!value) {
        return [];
    }
    return (Array.isArray(value) ? value : [value]).slice();
}

function setStageList(hooks: Record<string, any>, stage: string, list: any[], wasArray: boolean): void {
    if (!list.length) {
        delete (hooks as any)[stage];
        return;
    }
    (hooks as any)[stage] = wasArray || list.length > 1 ? list : list[0];
}

function assignString(target: any, key: string, value: string | null | undefined): void {
    if (value === undefined) {
        return;
    }
    const text = value === null ? '' : String(value).trim();
    if (text) {
        target[key] = text;
    } else {
        delete target[key];
    }
}

function assignArgs(target: any, value: string[] | null | undefined): void {
    if (value === undefined) {
        return;
    }
    if (value === null) {
        delete target.args;
        return;
    }
    if (!Array.isArray(value) || value.some(arg => typeof arg !== 'string')) {
        throw new AgentHookDeclarationError('invalidField');
    }
    const args = value.map(arg => arg.trim()).filter(Boolean);
    if (args.length) {
        target.args = args;
    } else {
        delete target.args;
    }
}

function assignEnv(target: any, value: Record<string, string> | null | undefined): void {
    if (value === undefined) {
        return;
    }
    if (value === null) {
        delete target.env;
        return;
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new AgentHookDeclarationError('invalidField');
    }
    const env: Record<string, string> = {};
    for (const [key, entry] of Object.entries(value)) {
        if (typeof entry !== 'string') {
            throw new AgentHookDeclarationError('invalidField');
        }
        const name = String(key || '').trim();
        if (name) {
            env[name] = entry;
        }
    }
    if (Object.keys(env).length) {
        target.env = env;
    } else {
        delete target.env;
    }
}

function assignTimeout(target: any, value: number | null | undefined): void {
    if (value === undefined) {
        return;
    }
    if (value === null) {
        delete target.timeoutMs;
        return;
    }
    if (typeof value !== 'number' || !isFinite(value) || value <= 0) {
        throw new AgentHookDeclarationError('invalidField');
    }
    target.timeoutMs = Math.round(value);
}

/** Merge an edit into the stored hook; unknown fields are preserved. */
export function normalizeAgentHookDeclaration(existing: AgentHookDefinition | undefined, patch: AgentHookDeclarationPatch): AgentHookDefinition {
    const hook: any = existing && typeof existing === 'object' ? { ...existing } : {};
    assignString(hook, 'name', patch.name);
    if (patch.type !== undefined) {
        if (patch.type === null || !AGENT_HOOK_TRANSPORTS.includes(patch.type)) {
            throw new AgentHookDeclarationError('invalidTransport');
        }
        hook.type = patch.type;
    }
    assignString(hook, 'command', patch.command);
    assignArgs(hook, patch.args);
    assignString(hook, 'cwd', patch.cwd);
    assignEnv(hook, patch.env);
    assignTimeout(hook, patch.timeoutMs);
    assignString(hook, 'url', patch.url);
    if (patch.method !== undefined) {
        if (patch.method === null) {
            delete hook.method;
        } else if (patch.method === 'GET' || patch.method === 'POST') {
            hook.method = patch.method;
        } else {
            throw new AgentHookDeclarationError('invalidField');
        }
    }
    assignString(hook, 'tool', patch.tool);
    assignString(hook, 'server', patch.server);
    assignString(hook, 'prompt', patch.prompt);
    assignString(hook, 'agent', patch.agent);

    const type = (hook.type || 'command') as AgentHookTransport;
    if (!AGENT_HOOK_TRANSPORTS.includes(type)) {
        throw new AgentHookDeclarationError('invalidTransport');
    }
    if (type === 'command' && !hook.command) throw new AgentHookDeclarationError('commandRequired');
    if (type === 'http' && !hook.url) throw new AgentHookDeclarationError('urlRequired');
    if (type === 'mcp' && !hook.tool) throw new AgentHookDeclarationError('toolRequired');
    if (type === 'prompt' && !hook.prompt) throw new AgentHookDeclarationError('promptRequired');
    if (type === 'subagent' && !hook.agent) throw new AgentHookDeclarationError('agentRequired');
    // `trusted` is owned by `hooks.trusted.json`, never by the declaration.
    delete hook.trusted;
    return hook;
}

function hooksFilePath(root: string): string {
    return path.join(root, AGENT_HOOKS_FILE);
}

function writeHooksFile(root: string, hooks: Record<string, any>): string {
    const file = hooksFilePath(root);
    fs.mkdirSync(root, { recursive: true });
    const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(temp, `${JSON.stringify(hooks, null, 2)}\n`);
    fs.renameSync(temp, file);
    return file;
}

/**
 * Drop manifest grants whose hook no longer exists. Editing a hook already
 * changes its hash; pruning additionally makes deleting and re-adding the same
 * definition start untrusted instead of silently reusing an old grant.
 */
export function pruneAgentHooksTrust(root: string): number {
    const trust = readAgentHooksTrust(root);
    if (!trust) {
        return 0;
    }
    const hooks = readAgentHooks(root) ?? {};
    const live = new Set<string>();
    for (const stage of AGENT_HOOK_STAGES) {
        for (const hook of stageList(hooks, stage)) {
            if (hook && typeof hook === 'object') {
                live.add(hashAgentHook(stage, hook));
            }
        }
    }
    const kept: Record<string, any> = {};
    for (const [hash, entry] of Object.entries(trust.hooks || {})) {
        if (live.has(hash)) {
            kept[hash] = entry;
        }
    }
    const removed = Object.keys(trust.hooks || {}).length - Object.keys(kept).length;
    if (removed > 0) {
        fs.writeFileSync(path.join(root, AGENT_HOOKS_TRUST_FILE), `${JSON.stringify({ ...trust, hooks: kept }, null, 2)}\n`);
    }
    return removed;
}

/** Declared hooks with stable `index` positions and trust state. */
export function resolveAgentHooksDeclarations(root: string): AgentHookDeclaration[] {
    const hooks = readAgentHooks(root);
    if (!hooks) {
        return [];
    }
    const trust = readAgentHooksTrust(root);
    const entries: AgentHookDeclaration[] = [];
    for (const stage of AGENT_HOOK_STAGES) {
        const list = stageList(hooks, stage);
        list.forEach((hook, index) => {
            if (!hook || typeof hook !== 'object') {
                return;
            }
            const record = trust?.hooks?.[hashAgentHook(stage, hook)];
            const name = String(hook.name || '').trim();
            const type = (AGENT_HOOK_TRANSPORTS.includes(hook.type) ? hook.type : 'command') as AgentHookTransport;
            const command = String(hook.command || '').trim();
            const url = String(hook.url || '').trim();
            const timeoutMs = typeof hook.timeoutMs === 'number' && isFinite(hook.timeoutMs) ? hook.timeoutMs : undefined;
            const args = Array.isArray(hook.args) ? hook.args.map((arg: any) => String(arg ?? '').trim()).filter(Boolean) : [];
            const cwd = String(hook.cwd || '').trim();
            const method = hook.method === 'GET' || hook.method === 'POST' ? hook.method : undefined;
            const server = String(hook.server || '').trim();
            const tool = String(hook.tool || '').trim();
            const prompt = String(hook.prompt || '').trim();
            const agent = String(hook.agent || '').trim();
            entries.push({
                stage,
                index,
                type,
                ...(name ? { name } : {}),
                ...(command ? { command } : {}),
                ...(url ? { url } : {}),
                ...(timeoutMs !== undefined ? { timeoutMs } : {}),
                ...(args.length ? { args } : {}),
                ...(cwd ? { cwd } : {}),
                ...(method ? { method } : {}),
                ...(server ? { server } : {}),
                ...(tool ? { tool } : {}),
                ...(prompt ? { prompt } : {}),
                ...(agent ? { agent } : {}),
                trusted: !!record,
                ...(record?.trustedAt ? { trustedAt: record.trustedAt } : {})
            });
        });
    }
    return entries;
}

function assertStage(stage: string): void {
    if (!AGENT_HOOK_STAGES.includes(stage as any)) {
        throw new AgentHookDeclarationError('invalidStage');
    }
}

/** Add or replace one hook declaration, keeping unchanged grants trusted. */
export function saveAgentHookDeclaration(root: string, input: AgentHookDeclarationSaveInput): { path: string; hooks: AgentHookDeclaration[] } {
    const resolvedRoot = String(root || '').trim();
    if (!resolvedRoot) {
        throw new Error('Cannot write hooks.json: root is required.');
    }
    const stage = String(input?.stage || '').trim();
    assertStage(stage);
    const hooks = readAgentHooks(resolvedRoot) ?? {};
    const wasArray = Array.isArray((hooks as any)[stage]);
    const list = stageList(hooks, stage);
    const editing = typeof input.index === 'number';
    if (editing && (!Number.isInteger(input.index) || input.index! < 0 || input.index! >= list.length)) {
        throw new AgentHookDeclarationError('notFound');
    }
    const existing = editing ? list[input.index!] : undefined;
    const hook = normalizeAgentHookDeclaration(existing, input.patch || {});
    if (editing) {
        list[input.index!] = hook;
    } else {
        list.push(hook);
    }
    setStageList(hooks, stage, list, wasArray);
    const file = writeHooksFile(resolvedRoot, hooks);
    pruneAgentHooksTrust(resolvedRoot);
    return { path: file, hooks: resolveAgentHooksDeclarations(resolvedRoot) };
}

/** Remove one declared hook; the stage key disappears with its last hook. */
export function removeAgentHookDeclaration(root: string, stage: string, index: number): { path: string; hooks: AgentHookDeclaration[] } {
    const resolvedRoot = String(root || '').trim();
    if (!resolvedRoot) {
        throw new Error('Cannot write hooks.json: root is required.');
    }
    const resolvedStage = String(stage || '').trim();
    assertStage(resolvedStage);
    const hooks = readAgentHooks(resolvedRoot) ?? {};
    const wasArray = Array.isArray((hooks as any)[resolvedStage]);
    const list = stageList(hooks, resolvedStage);
    if (!Number.isInteger(index) || index < 0 || index >= list.length) {
        throw new AgentHookDeclarationError('notFound');
    }
    list.splice(index, 1);
    setStageList(hooks, resolvedStage, list, wasArray);
    const file = writeHooksFile(resolvedRoot, hooks);
    pruneAgentHooksTrust(resolvedRoot);
    return { path: file, hooks: resolveAgentHooksDeclarations(resolvedRoot) };
}
