import { AgentConsoleAppAuthorizer, AgentConsoleAppStatus, resolveAgentConsoleApps } from './AgentConsoleApps';
import { formatAgentPanelLabel as panelLabel, formatAgentUiLabel, formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';

export interface ExtensionCommandHost {
    translator?: AgentUiTranslator | null;
    state: any;
    options: any;
    notify(message: string): void;
    select(title: string, options: any[], index: number, hint?: string): Promise<string | undefined>;
    pushCommandOutput(command: string, text: string, kind?: any): void;
    invokeTool(name: string, input?: any): Promise<any>;
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    rpcRequestContext?(): any;
}

export function formatSkillLine(skill: any): string {
    const parts = [String(skill.id || '')];
    if (String(skill.category || '').trim()) parts.push(`[${skill.category}]`);
    if (String(skill.summary || '').trim()) parts.push(String(skill.summary));
    return parts.join(' ');
}

export function formatPluginManifestLine(plugin: any): string {
    const parts = [String(plugin.id || ''), plugin.enabled === false ? 'disabled' : 'enabled'];
    if (String(plugin.name || '').trim() && String(plugin.name) !== String(plugin.id)) parts.push(String(plugin.name));
    if (String(plugin.version || '').trim()) parts.push(`v${plugin.version}`);
    return parts.join(' · ');
}

export function formatPluginManifestDetail(plugin: any): string {
    const tools = plugin.tools ?? {};
    return [
        `Plugin: ${String(plugin.id || '')}`,
        String(plugin.name || '') ? `Name: ${plugin.name}` : '',
        String(plugin.version || '') ? `Version: ${plugin.version}` : '',
        String(plugin.description || '') ? `Description: ${plugin.description}` : '',
        `Enabled: ${plugin.enabled === false ? 'no' : 'yes'}`,
        Array.isArray(tools.hide) && tools.hide.length ? `Hide: ${tools.hide.join(', ')}` : '',
        tools.rename && Object.keys(tools.rename).length ? `Rename: ${Object.entries(tools.rename).map(([from, to]) => `${from}->${to}`).join(', ')}` : '',
        tools.namespace?.prefix ? `Namespace: ${tools.namespace.prefix}` : ''
    ].filter(Boolean).join('\n');
}

/**
 * `read_skill` returns the skill definition directly; older hosts/tool
 * wrappers return `{ skill }`. Normalize both shapes for detail views.
 */
export function resolveSkillDetail(detail: any): any {
    if (!detail || typeof detail !== 'object') {
        return undefined;
    }
    if (detail.skill && typeof detail.skill === 'object') {
        return detail.skill;
    }
    return detail.id || detail.promptFull || detail.content || detail.summary ? detail : undefined;
}

export function formatSkillDetail(skill: any): string {
    // Skill definitions carry the body as `promptFull` (local/builtin loaders);
    // older shapes use `content`. Source lives on metadata for loaded skills.
    const content = String(skill.content || skill.promptFull || '').trim();
    const source = String(skill.source || skill.metadata?.source || '').trim();
    const lines = [
        `Skill: ${String(skill.id || '')}`,
        String(skill.title || '') ? `Title: ${skill.title}` : '',
        String(skill.summary || '') ? `Summary: ${skill.summary}` : '',
        Array.isArray(skill.aliases) && skill.aliases.length ? `Aliases: ${skill.aliases.join(', ')}` : '',
        content ? `Content: ${content}` : '',
        source ? `Source: ${source}` : ''
    ];
    return lines.filter(Boolean).join('\n');
}

export async function runSkillsCommand(host: ExtensionCommandHost, args?: string): Promise<boolean> {
    const query = String(args || '').trim();
    const result = await host.invokeTool('skill_list', query ? { query } : {}).catch(() => undefined);
    const skills = Array.isArray(result?.skills) ? result.skills : [];
    if (!skills.length) {
        host.notify(query ? formatAgentUiNotice(host.translator, 'noSkillsMatch', { query: query }) : formatAgentUiNotice(host.translator, 'noSkillsAvailable'));
        return true;
    }
    if (query) {
        host.pushCommandOutput(`/skills ${query}`, skills.map((skill: any) => formatSkillLine(skill)).join('\n'));
        return true;
    }
    const selected = await host.select(formatAgentUiLabel(host.translator, 'agent.menu.skills.title', 'Skills'), skills.map((skill: any) => ({
        label: `${skill.id}${String(skill.category || '').trim() ? ` [${skill.category}]` : ''}`,
        value: String(skill.id || ''),
        description: String(skill.summary || ''),
        detail: [
            formatAgentUiLabel(host.translator, 'agent.menu.skills.titleLabel', 'Title: {title}', { title: String(skill.title || skill.id || '-') }),
            String(skill.summary || '') ? formatAgentUiLabel(host.translator, 'agent.menu.skills.summaryLabel', 'Summary: {summary}', { summary: skill.summary }) : '',
            Array.isArray(skill.aliases) && skill.aliases.length ? formatAgentUiLabel(host.translator, 'agent.menu.skills.aliasesLabel', 'Aliases: {aliases}', { aliases: skill.aliases.join(', ') }) : '',
            String(skill.source || '') ? formatAgentUiLabel(host.translator, 'agent.menu.skills.sourceLabel', 'Source: {source}', { source: skill.source }) : ''
        ].filter(Boolean).join('\n')
    })), 0, formatAgentUiLabel(host.translator, 'agent.hint.enterDetailClose', 'enter detail   esc close'));
    if (!selected) return true;
    const detail = await host.invokeTool('read_skill', { name: selected }).catch(() => undefined);
    const resolved = resolveSkillDetail(detail);
    host.pushCommandOutput(`/skills ${selected}`, resolved
        ? formatSkillDetail(resolved)
        : skills.map((skill: any) => formatSkillLine(skill)).join('\n'));
    return true;
}

export function formatPluginLine(plugin: any): string {
    const name = String(plugin?.manifest?.name || plugin.id || '');
    const scope = String(plugin?.scope || '').trim();
    const description = String(plugin?.manifest?.description || '').trim();
    return `${name}${scope ? ` [${scope}]` : ''}${description ? ` · ${description}` : ''}`;
}

export function formatPluginDetail(plugin: any, contributions?: any): string {
    const lines = [
        `Plugin: ${String(plugin?.manifest?.name || plugin.id || '')}`,
        `Id: ${String(plugin.id || '')}`,
        String(plugin?.manifest?.description || '') ? `Description: ${plugin.manifest.description}` : '',
        String(plugin?.scope || '') ? `Scope: ${plugin.scope}` : '',
        String(plugin?.version || '') ? `Version: ${plugin.version}` : ''
    ];
    const skills = Array.isArray(contributions?.skills) ? contributions.skills : [];
    if (skills.length) lines.push(`Skills: ${skills.map((skill: any) => String(skill.id || '')).join(', ')}`);
    return lines.filter(Boolean).join('\n');
}

export async function runPluginsCommand(host: ExtensionCommandHost, args?: string): Promise<boolean> {
    const requested = String(args || '').trim();
    if (host.appRpc) {
        const tokens = requested.split(/\s+/).filter(Boolean);
        const action = tokens[0]?.toLowerCase();
        if (action === 'enable' || action === 'disable') {
            const id = tokens.slice(1).join(' ').trim();
            if (!id) {
                host.notify(formatAgentUiNotice(host.translator, 'noPluginInstalledName', { name: id }));
                return true;
            }
            const enabled = action === 'enable';
            const result = await host.appRpc.request('plugin.set_enabled', { id, enabled }, host.rpcRequestContext?.()).catch(() => null);
            host.notify(formatAgentUiNotice(host.translator, enabled ? 'pluginEnabledNotice' : 'pluginDisabledNotice', { id, applied: result?.applied === true }));
            return true;
        }
        const listed = await host.appRpc.request('plugin.list', {}, host.rpcRequestContext?.()).catch(() => null);
        const manifests = Array.isArray(listed?.plugins) ? listed.plugins : [];
        if (manifests.length) {
            if (requested) {
                const found = manifests.find((plugin: any) => String(plugin.id) === requested);
                host.pushCommandOutput(`/plugins ${requested}`, found ? formatPluginManifestDetail(found) : formatAgentUiNotice(host.translator, 'noPluginInstalledName', { name: requested }));
            } else {
                host.pushCommandOutput('/plugins', manifests.map((plugin: any) => formatPluginManifestLine(plugin)).join('\n'));
            }
            return true;
        }
    }
    const result = await host.invokeTool('plugins', requested
        ? { action: 'inspect', id: requested }
        : { action: 'list' }).catch(() => undefined);
    const plugins = Array.isArray(result?.plugins) ? result.plugins : [];
    if (!plugins.length) {
        host.notify(requested ? formatAgentUiNotice(host.translator, 'noPluginInstalledName', { name: requested }) : formatAgentUiNotice(host.translator, 'noPluginsInstalled'));
        return true;
    }
    if (requested) {
        host.pushCommandOutput(`/plugins ${requested}`, plugins.map((plugin: any) => formatPluginDetail(plugin, result?.contributions)).join('\n'));
        return true;
    }
    host.pushCommandOutput('/plugins', plugins.map((plugin: any) => formatPluginLine(plugin)).join('\n'));
    return true;
}

export function resolveApps(host: ExtensionCommandHost): AgentConsoleAppStatus[] {
    const config = (host.options.ui?.console as any)?.connectors;
    return resolveAgentConsoleApps(config && typeof config === 'object' ? config : undefined);
}

export function resolveAppAuthorizer(host: ExtensionCommandHost): AgentConsoleAppAuthorizer | undefined {
    const authorizer = (host.options.ui?.console as any)?.authorizeConnector
        || (host.options.ui as any)?.authorizeConnector;
    return typeof authorizer === 'function' ? authorizer : undefined;
}

function formatAppCategoryLabel(host: ExtensionCommandHost, category: string): string {
    if (category === 'code') {
        return panelLabel(host.translator, 'apps', 'categoryCode', 'code');
    }
    if (category === 'messaging') {
        return panelLabel(host.translator, 'apps', 'categoryMessaging', 'messaging');
    }
    return category;
}

function formatAppStatusLabel(host: ExtensionCommandHost, app: AgentConsoleAppStatus): string {
    return app.statusLabel === 'connected'
        ? formatAgentUiLabel(host.translator, 'agent.menu.apps.connected', 'connected')
        : formatAgentUiLabel(host.translator, 'agent.menu.apps.authorizationRequired', 'authorization required');
}

export function insertAppMention(host: ExtensionCommandHost, app: AgentConsoleAppStatus): void {
    const current = String(host.state.input || '');
    const spacer = current && !/\s$/.test(current) ? ' ' : '';
    const next = `${current}${spacer}$${app.id} `;
    host.state.updateDraft(next, next.length);
    host.notify(formatAgentUiNotice(host.translator, 'appNameConnectorInserted', { appName: app.name, statusLabel: formatAppStatusLabel(host, app) }));
}

export async function runAppsCommand(host: ExtensionCommandHost, args?: string): Promise<boolean> {
    const requested = String(args || '').trim().replace(/^\$/, '').toLowerCase();
    const apps = resolveApps(host);
    if (requested) {
        let app = apps.find(item => item.id === requested);
        if (!app) {
            host.notify(formatAgentUiNotice(host.translator, 'unknownConnectorRequested', { requested: requested }));
            return true;
        }
        if (!app.authorized) {
            const authorize = resolveAppAuthorizer(host);
            if (!authorize) {
                insertAppMention(host, app);
                return true;
            }
            let authorized = false;
            try {
                authorized = await authorize(app);
            } catch (error) {
                host.notify(formatAgentUiNotice(host.translator, 'appNameAuthorizationFailed', { appName: app.name, error: error instanceof Error ? error.message : String(error) }));
                return true;
            }
            if (!authorized) {
                host.notify(formatAgentUiNotice(host.translator, 'appNameAuthorizationCancelled', { appName: app.name }));
                return true;
            }
            app = { ...app, authorized: true, statusLabel: 'connected' };
        }
        insertAppMention(host, app);
        return true;
    }
    const selected = await host.select(formatAgentUiLabel(host.translator, 'agent.menu.apps.title', 'Apps'), apps.map(app => ({
        label: `${app.name} · ${formatAppStatusLabel(host, app)}`,
        value: app.id,
        description: `${formatAppCategoryLabel(host, app.category)} · ${app.description}`
    })), 0, formatAgentUiLabel(host.translator, 'agent.hint.enterInsertClose', 'enter insert   esc close'));
    if (selected) {
        const app = apps.find(item => item.id === selected);
        if (app) insertAppMention(host, app);
    }
    return true;
}
