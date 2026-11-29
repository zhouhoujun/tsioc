import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { SshOptions } from '@tsdi/agent-ssh';
import type { AgentReference } from '@tsdi/agent';
import { AgentToolsOptions, AgentFormatterOptions } from './options';
import { AgentMcpOptions } from '../mcp/types';

export const DEFAULT_AGENT_ROOT_DIRNAME = '.tsdi-agent';
export const AGENT_SETTINGS_FILE = 'settings.json';
export const DEFAULT_AGENT_WORKSPACE_DIRNAME = 'workspace';

export interface AgentRootSettings {
    workspace?: string;
    skills?: {
        roots?: string | string[];
    };
    tools?: {
        root?: string;
        values?: string | string[];
        defaultEnabled?: boolean;
        /** A7: best-effort source formatter for generated edits (write tools only). */
        format?: AgentFormatterOptions;
    };
    channels?: {
        values?: string | string[];
        defaultEnabled?: boolean;
    };
    mcp?: AgentMcpOptions;
    references?: Record<string, string | { path?: string; repository?: string; branch?: string; description?: string; hidden?: boolean }>;
    session?: string;
    harness?: {
        profile?: string;
    };
    ssh?: SshOptions;
    /** Session warming: keep-alive requests while a session is recently active. */
    warming?: boolean | { prompt?: string; interval?: string | number; duration?: string | number };
}

/** True when a string shorthand names a local directory (opencode-compatible). */
export function isLocalReferenceSpec(value: string): boolean {
    const spec = String(value || '').trim();
    return /^[./~\\]/.test(spec);
}

/** Normalize GitHub/HTTPS/SSH/file repository specs into host + path segments. */
export function normalizeGitRepository(repository: string): { host: string; path: string } | undefined {
    let raw = String(repository || '').trim().replace(/^git\+/, '');
    if (!raw) {
        return undefined;
    }
    if (/^file:\/\//i.test(raw)) {
        raw = raw.replace(/^file:\/\//i, '');
        const normalized = path.posix.normalize(raw.replace(/\\/g, '/')).replace(/^\/+|\/+$/g, '');
        return normalized ? { host: 'file', path: normalized } : undefined;
    }
    let host = 'github.com';
    let repoPath = raw;
    const url = /^(?:[a-z][a-z0-9+.-]*:\/\/)(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/i.exec(raw);
    const scp = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(raw);
    if (url) {
        host = url[1];
        repoPath = url[2];
    } else if (scp && !/^[a-z]:[\\/]/i.test(raw)) {
        host = scp[1];
        repoPath = scp[2];
    } else if (/^[^/]+\.[^/]+\//.test(raw)) {
        const split = raw.indexOf('/');
        host = raw.slice(0, split);
        repoPath = raw.slice(split + 1);
    }
    repoPath = repoPath.replace(/\\/g, '/').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
    if (!repoPath || repoPath.split('/').some(segment => !segment || segment === '.' || segment === '..')) {
        return undefined;
    }
    return { host: host.toLowerCase(), path: repoPath };
}

/** Managed checkout directory for a remote reference; one per repository+branch. */
export function referenceCheckoutPath(reposDir: string, repository: string, branch?: string): string | undefined {
    const normalized = normalizeGitRepository(repository);
    if (!normalized) {
        return undefined;
    }
    const safeSegment = (value: string): string => value.replace(/[^A-Za-z0-9._-]+/g, '-');
    const branchSegment = String(branch || '').trim() ? `@${safeSegment(String(branch))}` : '';
    return path.join(path.resolve(reposDir), safeSegment(normalized.host), ...normalized.path.split('/').map(safeSegment), branchSegment);
}

/** Resolve local and managed-git reference directories from settings. */
export function resolveAgentReferences(
    entries: AgentRootSettings['references'],
    baseDir?: string,
    reposDir?: string
): Record<string, AgentReference> {
    const root = path.resolve(String(baseDir || '').trim() || process.cwd());
    const repoRoot = path.resolve(String(reposDir || '').trim() || path.join(root, 'repos'));
    const references: Record<string, AgentReference> = {};
    for (const [alias, raw] of Object.entries(entries || {})) {
        if (!/^[^/\\\s`,]+$/.test(alias)) {
            continue;
        }
        const value = typeof raw === 'string'
            ? (isLocalReferenceSpec(raw) ? { path: raw } : { repository: raw })
            : raw;
        const description = String(value?.description || '').trim();
        const repository = String(value?.repository || '').trim();
        const branch = String(value?.branch || '').trim();
        if (repository) {
            const checkout = referenceCheckoutPath(repoRoot, repository, branch);
            if (!checkout) {
                continue;
            }
            references[alias] = {
                path: checkout,
                repository,
                ...(branch ? { branch } : {}),
                ...(description ? { description } : {}),
                ...(value?.hidden === true ? { hidden: true } : {})
            };
            continue;
        }
        let target = String(value?.path || '').trim();
        if (!target) {
            continue;
        }
        target = target.replace(/^~(?=$|[\\/])/, os.homedir());
        references[alias] = {
            path: path.resolve(root, target),
            ...(description ? { description } : {}),
            ...(value?.hidden === true ? { hidden: true } : {})
        };
    }
    return references;
}

export interface ResolvedAgentRootSettings {
    root: string;
    settingsPath: string;
    settings: AgentRootSettings;
    workspace: string;
    toolsRoot?: string;
    skillRoots: string[];
}

export interface AgentToolDiscoverySettings extends AgentRootSettings {
}

export interface ResolvedAgentToolDiscovery {
    root: string;
    settingsPath: string;
    settings: AgentToolDiscoverySettings;
    workspace: string;
    skillRoots: string[];
    tools: AgentToolsOptions;
}

export function resolveAgentRoot(root?: string): string {
    const home = process.env.HOME || os.homedir();
    return path.resolve(root || path.join(home, DEFAULT_AGENT_ROOT_DIRNAME));
}

export function resolveAgentSettingsPath(root: string): string {
    return path.join(root, AGENT_SETTINGS_FILE);
}

export function loadAgentRootSettings(settingsPath: string): AgentRootSettings {
    if (!fs.existsSync(settingsPath)) {
        return {};
    }
    const raw = fs.readFileSync(settingsPath, 'utf8').trim();
    if (!raw) {
        return {};
    }
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(`Invalid agent settings at '${settingsPath}': expected a JSON object.`);
    }
    return parsed as AgentRootSettings;
}

export function parseAgentSettingsList(input?: string | string[]): string[] {
    if (Array.isArray(input)) {
        return input.map(item => item.trim()).filter(Boolean);
    }
    return (input ?? '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);
}

export function resolveAgentRootWorkspace(root: string, settings: AgentRootSettings): string {
    return path.resolve(root, settings.workspace || DEFAULT_AGENT_WORKSPACE_DIRNAME);
}

export function resolveAgentRootSettings(root?: string): ResolvedAgentRootSettings {
    const resolvedRoot = resolveAgentRoot(root);
    const settingsPath = resolveAgentSettingsPath(resolvedRoot);
    const settings = loadAgentRootSettings(settingsPath);
    const workspace = resolveAgentRootWorkspace(resolvedRoot, settings);
    const toolsRoot = settings.tools?.root?.trim() ? path.resolve(workspace, settings.tools.root) : undefined;
    const skillRoots = parseAgentSettingsList(settings.skills?.roots).map(item => path.resolve(workspace, item));
    return {
        root: resolvedRoot,
        settingsPath,
        settings,
        workspace,
        ...(toolsRoot ? { toolsRoot } : {}),
        skillRoots
    };
}

export function resolveAgentToolDiscovery(root?: string): ResolvedAgentToolDiscovery {
    const resolved = resolveAgentRootSettings(root);
    const settings = resolved.settings as AgentToolDiscoverySettings;
    const toolsRoot = resolved.toolsRoot || resolved.workspace;
    return {
        root: resolved.root,
        settingsPath: resolved.settingsPath,
        settings,
        workspace: resolved.workspace,
        skillRoots: resolved.skillRoots,
        tools: {
            file: { rootDir: toolsRoot },
            roots: resolved.toolsRoot ? [toolsRoot] : [],
            ...(settings.mcp ? { mcp: settings.mcp } : {}),
            ...(settings.tools?.format
                ? { format: { ...settings.tools.format, extensions: (settings.tools.format.extensions ?? []).slice() } }
                : {}),
            registration: {
                preset: settings.tools?.defaultEnabled === false ? 'none' : 'default',
                groups: {},
                items: {}
            }
        }
    };
}
