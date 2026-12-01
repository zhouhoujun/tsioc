import * as path from 'path';
import { existsSync } from 'fs';
import { promises as fs } from 'fs';
import { AgentTool, AgentToolContext, DEFAULT_AGENTS_DOC_NAME, findProjectRoot } from '@tsdi/agent';
import { Inject, Injectable, Optional } from '@tsdi/ioc';
import { AgentToolsOptions } from '../src/options';
import { AGENT_TOOLS_OPTIONS } from '../src/tokens';
import { assertNoSymlinkInWorkspacePath, resolveFilePolicy, resolveWorkspacePath } from '../files/path-policy';
import { resolveAgentRoot, resolveAgentSettingsPath } from '../src/settings';
import { AgentMcpServerOptions, toMcpIdentifier } from '../mcp/types';

/**
 * P81: project configuration migration (`import_config`). Migrates CLAUDE.md
 * into the project AGENTS.md, `.cursor/rules/*.md` into an AGENTS.md rules
 * section, and `.cursor/mcp.json` / `.mcp.json` servers into the agent
 * settings. Two-phase: `preview` plans without writing; `apply` writes and is
 * idempotent (marker-based replace, identical content reports `no-change`).
 */

export type ImportConfigSource = 'claude-md' | 'cursor-rules' | 'cursor-mcp' | 'claude-user' | 'cursor-user' | 'ecosystem';
export type ImportConfigMode = 'preview' | 'apply';
export type ImportConfigKind = 'merge-agents-md' | 'merge-cursor-rules' | 'merge-mcp' | 'write-migration-report';
export type ImportConfigStatus = 'not-found' | 'no-change' | 'detected' | 'applied';

export interface ImportConfigAction {
    kind: ImportConfigKind;
    source: string;
    target: string;
    status: ImportConfigStatus;
    detail: string;
    before?: string;
    after?: string;
    changed?: number;
    payload?: unknown;
}

export interface MarkedSectionPayload {
    marker: string;
    section: string;
}

export interface ImportConfigSummary {
    detected: number;
    applied: number;
    skipped: number;
    noChange: number;
}

export interface ImportConfigResult {
    mode: ImportConfigMode;
    actions: ImportConfigAction[];
    summary: ImportConfigSummary;
}

export interface ImportMetadataReport {
    source: ImportConfigSource;
    generatedAt: string;
    data: Record<string, unknown>;
}

export const CLAUDE_MD_MARKER = 'claude.md';
export const CURSOR_RULES_MARKER = 'cursor-rules';
export const PREVIEW_EXCERPT_CHARS = 4000;
export const MAX_METADATA_ITEMS = 200;

export interface CursorRuleContent {
    title: string;
    frontmatter?: string;
    body: string;
}

export interface McpJsonServerEntry {
    command?: string;
    args?: string[];
    env?: Record<string, string>;
    environment?: Record<string, string>;
    url?: string;
    headers?: Record<string, string>;
    type?: string;
}

export function buildMarkedSection(marker: string, content: string): string {
    return `<!-- imported-from:${marker} -->\n${String(content).trim()}\n<!-- /imported-from:${marker} -->`;
}

export function buildClaudeMdSection(content: string): string {
    return buildMarkedSection(CLAUDE_MD_MARKER, `## Imported from CLAUDE.md\n\n${String(content).trim()}`);
}

export function buildCursorRulesSection(rules: CursorRuleContent[]): string {
    const lines: string[] = ['## Rules (imported from .cursor/rules)', ''];
    for (const rule of rules) {
        lines.push(`### ${rule.title}`, '');
        if (rule.frontmatter) {
            lines.push('```yaml', rule.frontmatter.trim(), '```', '');
        }
        if (rule.body) {
            lines.push(rule.body.trim(), '');
        }
    }
    return buildMarkedSection(CURSOR_RULES_MARKER, lines.join('\n').trim());
}

/** Strip a leading `---` YAML frontmatter block; the body starts after it. */
export function splitFrontmatter(content: string): { frontmatter?: string; body: string } {
    const input = String(content ?? '').replace(/^\uFEFF/, '');
    if (!input.startsWith('---')) {
        return { body: input };
    }
    const end = input.indexOf('\n---', 3);
    if (end < 0) {
        return { body: input };
    }
    const frontmatter = input.slice(3, end).trim();
    const body = input.slice(end + 4).replace(/^\n+/, '');
    return { frontmatter: frontmatter || undefined, body };
}

/**
 * Merge a marker-wrapped section into an existing document. When the marker
 * block is already present it is replaced in place; otherwise the section is
 * appended. Returns the merged content and whether it differs from the input.
 */
export function mergeMarkedSection(existing: string, marker: string, section: string): { content: string; changed: boolean } {
    const input = String(existing ?? '');
    const startPattern = `<!-- imported-from:${marker} -->`;
    const endPattern = `<!-- /imported-from:${marker} -->`;
    const replacement = String(section).trim();

    const startIndex = input.indexOf(startPattern);
    if (startIndex >= 0) {
        const endIndex = input.indexOf(endPattern, startIndex);
        if (endIndex >= 0) {
            const head = input.slice(0, startIndex).replace(/\s+$/, '');
            const tail = input.slice(endIndex + endPattern.length).replace(/^\s+/, '').replace(/\s+$/, '');
            const next = `${head ? `${head}\n\n` : ''}${replacement}${tail ? `\n\n${tail}` : ''}\n`;
            return { content: next, changed: next !== input };
        }
    }
    if (input.trim()) {
        return { content: `${input.replace(/\s+$/, '')}\n\n${replacement}\n`, changed: true };
    }
    return { content: `${replacement}\n`, changed: true };
}

export function parseMcpServersJson(raw: string): Array<{ name: string; entry: McpJsonServerEntry }> {
    const parsed = JSON.parse(raw);
    const servers = parsed?.mcpServers;
    if (!servers || typeof servers !== 'object' || Array.isArray(servers)) {
        throw new Error('Invalid MCP config: expected an object with an "mcpServers" map.');
    }
    return Object.entries(servers)
        .filter(([name]) => !!name?.trim())
        .map(([name, entry]) => ({ name: name.trim(), entry: (entry ?? {}) as McpJsonServerEntry }));
}

export function toAgentMcpServer(name: string, entry: McpJsonServerEntry): AgentMcpServerOptions {
    const options: AgentMcpServerOptions = { id: toMcpIdentifier(name), title: name };
    const command = typeof entry.command === 'string' && entry.command.trim() ? entry.command.trim() : undefined;
    const url = typeof entry.url === 'string' && entry.url.trim() ? entry.url.trim() : undefined;
    const env = entry.env && typeof entry.env === 'object' && !Array.isArray(entry.env)
        ? entry.env as Record<string, string>
        : entry.environment && typeof entry.environment === 'object' && !Array.isArray(entry.environment)
            ? entry.environment as Record<string, string>
            : undefined;
    if (command) {
        options.command = command;
        if (Array.isArray(entry.args)) {
            options.args = entry.args.map(String);
        }
        if (env && Object.keys(env).length) {
            options.env = env;
        }
    } else if (url) {
        options.url = url;
        if (entry.headers && typeof entry.headers === 'object' && !Array.isArray(entry.headers)) {
            options.headers = entry.headers as Record<string, string>;
        }
    }
    return options;
}

export function mergeMcpServers(existingSettings: Record<string, any>, servers: AgentMcpServerOptions[]): { settings: Record<string, any>; changed: number } {
    const settings = { ...(existingSettings ?? {}) };
    const mcp: Record<string, any> = settings.mcp && typeof settings.mcp === 'object' && !Array.isArray(settings.mcp)
        ? { ...(settings.mcp as Record<string, any>) }
        : {};
    const existing = Array.isArray(mcp.servers) ? (mcp.servers as any[]).slice() : [];
    let changed = 0;
    for (const server of servers) {
        const index = existing.findIndex(item => item?.id === server.id);
        if (index >= 0 && JSON.stringify(existing[index]) === JSON.stringify(server)) {
            continue;
        }
        if (index >= 0) {
            existing[index] = server;
        } else {
            existing.push(server);
        }
        changed += 1;
    }
    mcp.servers = existing;
    settings.mcp = mcp;
    return { settings, changed };
}

export function summarize(actions: ImportConfigAction[]): ImportConfigSummary {
    const summary: ImportConfigSummary = { detected: 0, applied: 0, skipped: 0, noChange: 0 };
    for (const action of actions) {
        if (action.status === 'detected') {
            summary.detected += 1;
        } else if (action.status === 'applied') {
            summary.applied += 1;
        } else if (action.status === 'no-change') {
            summary.noChange += 1;
        } else {
            summary.skipped += 1;
        }
    }
    return summary;
}

export function excerpt(value: string | undefined, max = PREVIEW_EXCERPT_CHARS): string | undefined {
    if (value == null) {
        return undefined;
    }
    if (value.length <= max) {
        return value;
    }
    return `${value.slice(0, max)}… (${value.length - max} more chars)`;
}

