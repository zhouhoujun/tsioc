import { formatAgentUiNotice } from './agent-ui.i18n';
import { settingsCenterLabel, type AgentConsoleSettingsHost } from './AgentConsoleSettingsSchema';
import { showAgentConsolePluginDetail } from './AgentConsoleSettingsDetailViews';
import { formatPluginDetail, formatSkillDetail, resolveSkillDetail } from './AgentConsoleExtensionCommands';
import type { AgentConsoleSettingsCenterHost } from './AgentConsoleSettingsCenter';
import { applySettingsToolCompaction } from './AgentConsoleToolCompaction';
import { refreshSettingsHealthAndDiagnostics } from './AgentConsoleSettingsDiagnosticsRefresh';

/**
 * Refresh the integration cards (plugins/skills/hooks) for the web page.
 * Tool- and RPC-backed and only fetched while the integrations section is
 * visible; failed reads render the empty state instead of an error banner.
 */
export async function refreshSettingsIntegrations(host: AgentConsoleSettingsCenterHost): Promise<void> {
    const state = host.state;
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    const [plugins, skills, hooks, mcpServers] = await Promise.all([
        host.readSettingsPlugins ? host.readSettingsPlugins().catch(() => []) : Promise.resolve([]),
        host.readSettingsSkills ? host.readSettingsSkills().catch(() => []) : Promise.resolve([]),
        host.readSettingsHooks ? host.readSettingsHooks().catch(() => []) : Promise.resolve([]),
        host.readSettingsMcpServers ? host.readSettingsMcpServers().catch(() => []) : Promise.resolve([])
    ]);
    if (!(state.settingsCenterOpen || state.settingsPageOpen)) return;
    state.settingsPlugins = plugins;
    state.settingsSkills = skills;
    state.settingsHooks = hooks;
    state.settingsMcpServers = mcpServers;
    state.settingsPluginDetail = null;
    state.settingsSkillDetail = null;
}

/** Host surface the integration actions need on top of the settings schema. */
export interface AgentConsoleIntegrationHost extends AgentConsoleSettingsHost {
    invokeTool?(name: string, input: any): Promise<any>;
    appRpc?: any;
    toolRegistry?: any;
    rpcRequestContext?(): any;
    refreshTools?(): Promise<void>;
}

function pluginName(plugin: any): string {
    return String(plugin?.manifest?.name || plugin?.name || plugin?.id || '').trim() || 'plugin';
}

/**
 * Plugin management from the settings page. The `plugins` tool already owns
 * activate/inspect/remove, so the page only drives a picker instead of
 * duplicating manifest handling.
 */
export async function manageAgentConsolePlugins(host: AgentConsoleIntegrationHost): Promise<void> {
    if (!host.invokeTool) {
        host.notify(formatAgentUiNotice(host.translator, 'noPluginsInstalled'));
        return;
    }
    const listed = await host.invokeTool('plugins', { action: 'list' }).catch(() => undefined);
    const plugins: any[] = Array.isArray(listed?.plugins) ? listed.plugins : [];
    if (!plugins.length) {
        host.notify(formatAgentUiNotice(host.translator, 'noPluginsInstalled'));
        return;
    }
    const picked = await host.select(
        settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsManageTitle', 'Settings · Plugins'),
        plugins.map(plugin => ({
            label: pluginName(plugin),
            value: String(plugin?.id || pluginName(plugin)),
            description: String(plugin?.manifest?.description || plugin?.scope || '').trim()
        })),
        0,
        settingsCenterLabel(host.translator, 'agent.hint.enterSelectClose', 'enter select   esc close')
    );
    if (!picked) return;
    const plugin = plugins.find(item => String(item?.id || pluginName(item)) === picked);
    const action = await host.select(
        pluginName(plugin),
        [
            { label: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionActivate', 'Activate plugin'), value: 'activate', description: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionActivateDescription', 'load its skills, hooks and tools') },
            { label: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionInspect', 'Inspect plugin'), value: 'inspect', description: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionInspectDescription', 'show manifest and contributions') },
            { label: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionRemove', 'Remove plugin'), value: 'remove', description: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsActionRemoveDescription', 'delete the installed plugin directory') }
        ],
        0,
        settingsCenterLabel(host.translator, 'agent.hint.enterSelectClose', 'enter select   esc close')
    );
    if (!action) return;
    try {
        if (action === 'inspect') {
            await showAgentConsolePluginDetail(host, plugin);
            return;
        }
        if (action === 'activate') {
            await host.invokeTool('plugins', { action: 'activate', id: picked });
            host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginActivated', 'Plugin activated: {name}', { name: pluginName(plugin) }));
            return;
        }
        const confirmed = await host.select(
            settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsRemoveConfirm', 'Remove plugin "{name}"? This deletes its files.', { name: pluginName(plugin) }),
            [
                { label: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsRemoveYes', 'Remove'), value: 'yes' },
                { label: settingsCenterLabel(host.translator, 'agent.menu.settings.pluginsRemoveNo', 'Cancel'), value: 'no' }
            ],
            0,
            settingsCenterLabel(host.translator, 'agent.hint.enterSelectClose', 'enter select   esc close')
        );
        if (confirmed !== 'yes') return;
        await host.invokeTool('plugins', { action: 'remove', id: picked });
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginRemoved', 'Plugin removed: {name}', { name: pluginName(plugin) }));
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginActionFailed', 'Plugin action failed: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
}

export type AgentConsoleSettingsPluginAction = 'activate' | 'remove' | 'inspect';

/**
 * Web settings page: activate or remove an installed plugin in place.
 *
 * Same `plugins` tool actions the terminal picker drives; the page only
 * supplies the clicked row and refreshes the integration cards afterwards.
 */
export async function applyAgentConsoleSettingsPluginAction(
    host: AgentConsoleSettingsHost & { invokeTool?(name: string, input: any): Promise<any> },
    plugin: { id: string; name?: string; description?: string; scope?: string },
    action: AgentConsoleSettingsPluginAction,
    refresh?: () => void | Promise<void>
): Promise<AgentConsoleSettingsPluginDetail | null> {
    if (action === 'inspect') {
        return readAgentConsoleSettingsPluginDetail(host, plugin);
    }
    if (!host.invokeTool) {
        return null;
    }
    const id = String(plugin?.id || '').trim();
    if (!id) {
        return null;
    }
    try {
        await host.invokeTool('plugins', { action, id });
        host.notify(settingsCenterLabel(
            host.translator,
            action === 'activate' ? 'agent.menu.settings.pluginActivated' : 'agent.menu.settings.pluginRemoved',
            action === 'activate' ? 'Plugin activated: {name}' : 'Plugin removed: {name}',
            { name: pluginName(plugin) }
        ));
        await refresh?.();
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginActionFailed', 'Plugin action failed: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
    return null;
}

export interface AgentConsoleSettingsPluginDetail {
    id: string;
    lines: string[];
}

/**
 * Web settings page: grant trust for every declared hook (`hooks.trust.write`)
 * and refresh the integration cards so the new trust state is visible.
 */
export async function setAgentConsoleSettingsHooksTrust(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    untrust: boolean,
    refresh?: () => void | Promise<void>
): Promise<void> {
    if (!host.appRpc) {
        return;
    }
    try {
        const result = await host.appRpc.request('hooks.trust.write', untrust ? { untrust: true } : {}, host.rpcRequestContext?.());
        const hooks = Array.isArray(result?.hooks) ? result.hooks : [];
        if (untrust) {
            host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksUntrustNotice', 'Revoked trust for {total} hooks.', { total: hooks.length }));
        } else {
            const trusted = hooks.filter((entry: any) => entry?.trusted === true).length;
            host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksTrustedNotice', 'Trusted {trusted}/{total} hooks.', { trusted, total: hooks.length }));
        }
        await refresh?.();
    } catch (error: any) {
        const failed = untrust
            ? settingsCenterLabel(host.translator, 'agent.menu.settings.hooksUntrustFailed', 'Could not revoke hook trust: {error}', { error: error instanceof Error ? error.message : String(error) })
            : settingsCenterLabel(host.translator, 'agent.menu.settings.hooksTrustFailed', 'Could not trust hooks: {error}', { error: error instanceof Error ? error.message : String(error) });
        host.notify(failed);
    }
}

/** Web settings page: grant trust for every declared hook (`hooks.trust.write`). */
export function trustAgentConsoleSettingsHooks(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    refresh?: () => void | Promise<void>
): Promise<void> {
    return setAgentConsoleSettingsHooksTrust(host, false, refresh);
}

/** Web settings page: revoke trust for every declared hook (`hooks.trust.write` untrust). */
export function untrustAgentConsoleSettingsHooks(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    refresh?: () => void | Promise<void>
): Promise<void> {
    return setAgentConsoleSettingsHooksTrust(host, true, refresh);
}

/** Declared transport of a `hooks.json` entry (mirrors `AGENT_HOOK_TRANSPORTS`). */
export type AgentConsoleSettingsHookTransport = 'command' | 'http' | 'mcp' | 'prompt' | 'subagent';

/** One inline hook edit from the settings card. */
export interface AgentConsoleSettingsHookDraft {
    stage: string;
    /** Replace this declaration; omit to append a new hook. */
    index?: number;
    type: AgentConsoleSettingsHookTransport;
    name?: string;
    /** Command, URL, MCP tool, prompt or agent depending on `type`. */
    target?: string;
    timeoutMs?: number;
}

const HOOK_DECLARATION_ERRORS: Record<string, { key: string; fallback: string }> = {
    invalidStage: { key: 'agent.menu.settings.hooksErrorInvalidStage', fallback: 'Unknown lifecycle stage.' },
    invalidTransport: { key: 'agent.menu.settings.hooksErrorInvalidTransport', fallback: 'Unknown hook transport.' },
    invalidField: { key: 'agent.menu.settings.hooksErrorInvalidField', fallback: 'Invalid hook field value.' },
    commandRequired: { key: 'agent.menu.settings.hooksErrorCommandRequired', fallback: 'A command hook needs a command.' },
    urlRequired: { key: 'agent.menu.settings.hooksErrorUrlRequired', fallback: 'An http hook needs a URL.' },
    toolRequired: { key: 'agent.menu.settings.hooksErrorToolRequired', fallback: 'An mcp hook needs a tool name.' },
    promptRequired: { key: 'agent.menu.settings.hooksErrorPromptRequired', fallback: 'A prompt hook needs a prompt.' },
    agentRequired: { key: 'agent.menu.settings.hooksErrorAgentRequired', fallback: 'A subagent hook needs an agent.' },
    notFound: { key: 'agent.menu.settings.hooksErrorNotFound', fallback: 'That hook no longer exists; reload the list.' }
};

/** Translate the stable `hooks-declaration:<code>` errors the gateway reports. */
function hookDeclarationErrorLabel(host: AgentConsoleSettingsHost, error: any): string {
    const message = error instanceof Error ? error.message : String(error);
    const code = /hooks-declaration:([A-Za-z]+)/.exec(message)?.[1] || '';
    const known = HOOK_DECLARATION_ERRORS[code];
    return known ? settingsCenterLabel(host.translator, known.key, known.fallback) : message;
}

/**
 * Only the active transport keeps its target; the others are cleared so a
 * type switch never leaves a stale command/url behind in `hooks.json`.
 */
export function buildAgentConsoleHookPatch(draft: AgentConsoleSettingsHookDraft): Record<string, any> {
    const target = String(draft?.target || '').trim();
    const name = String(draft?.name || '').trim();
    const timeoutMs = Number(draft?.timeoutMs);
    return {
        type: draft.type,
        name: name || null,
        timeoutMs: isFinite(timeoutMs) && timeoutMs > 0 ? Math.round(timeoutMs) : null,
        command: draft.type === 'command' ? target : null,
        url: draft.type === 'http' ? target : null,
        tool: draft.type === 'mcp' ? target : null,
        prompt: draft.type === 'prompt' ? target : null,
        agent: draft.type === 'subagent' ? target : null
    };
}

/** Draft of one inline MCP server edit from the settings card. */
export interface AgentConsoleSettingsMcpServerDraft {
    id: string;
    title?: string;
    transport: 'http' | 'stdio';
    /** URL (http) or command line (stdio). */
    target?: string;
    allowedTools?: string[];
    /** New bearer token; empty preserves the stored auth on edit. */
    bearerToken?: string;
}

/** Structural view of the settings state the integration card actions live on. */
export interface AgentConsoleSettingsCardActionsState {
    settingsPageHooksTrustAction?: () => Promise<void>;
    settingsPageHooksUntrustAction?: () => Promise<void>;
    settingsPageHookSaveAction?: (input: AgentConsoleSettingsHookDraft) => Promise<boolean>;
    settingsPageHookRemoveAction?: (input: { stage: string; index: number }) => Promise<boolean>;
    settingsPageMcpSaveAction?: (input: AgentConsoleSettingsMcpServerDraft) => Promise<boolean>;
    settingsPageMcpRemoveAction?: (id: string) => Promise<boolean>;
    settingsPageMcpReconnectAction?: (id?: string) => Promise<void>;
    settingsPageToolsetCompactAction?: (toolset: string, compacted: boolean) => Promise<void>;
    settingsPageDiagnosticsRefreshAction?: () => Promise<void>;
    [key: string]: any;
}

/** Wire the hooks and MCP cards' inline actions onto the shared settings state. */
export function installAgentConsoleSettingsCardActions(
    state: AgentConsoleSettingsCardActionsState,
    host: AgentConsoleSettingsCenterHost
): void {
    const refresh = () => refreshSettingsIntegrations(host);
    state.settingsPageHooksTrustAction = () => trustAgentConsoleSettingsHooks(host, refresh);
    state.settingsPageHooksUntrustAction = () => untrustAgentConsoleSettingsHooks(host, refresh);
    state.settingsPageHookSaveAction = input => saveAgentConsoleSettingsHook(host, input, refresh);
    state.settingsPageHookRemoveAction = input => removeAgentConsoleSettingsHook(host, input, refresh);
    state.settingsPageMcpSaveAction = input => saveAgentConsoleSettingsMcpServer(host, input, refresh);
    state.settingsPageMcpRemoveAction = id => removeAgentConsoleSettingsMcpServer(host, id, refresh);
    state.settingsPageMcpReconnectAction = id => reconnectAgentConsoleSettingsMcpServer(host, id, refresh);
    state.settingsPageToolsetCompactAction = (toolset, compacted) => applySettingsToolCompaction({
        options: host.options,
        state: host.state,
        appRpc: host.appRpc,
        rpcRequestContext: () => host.rpcRequestContext?.(),
        persistSettings: patch => host.persistSettings(patch),
        refreshTools: () => (host as any).refreshTools?.()
    }, toolset, compacted).then(() => undefined);
    state.settingsPageDiagnosticsRefreshAction = () => refreshSettingsHealthAndDiagnostics(host as any);
}

/** Drop the integration card actions when the page closes. */
export function clearAgentConsoleSettingsCardActions(state: AgentConsoleSettingsCardActionsState): void {
    state.settingsPageHooksTrustAction = undefined;
    state.settingsPageHooksUntrustAction = undefined;
    state.settingsPageHookSaveAction = undefined;
    state.settingsPageHookRemoveAction = undefined;
    state.settingsPageMcpSaveAction = undefined;
    state.settingsPageMcpRemoveAction = undefined;
    state.settingsPageMcpReconnectAction = undefined;
    state.settingsPageToolsetCompactAction = undefined;
    state.settingsPageDiagnosticsRefreshAction = undefined;
}

const MCP_SETTINGS_ERRORS: Record<string, { key: string; fallback: string }> = {
    invalidId: { key: 'agent.menu.settings.mcpErrorInvalidId', fallback: 'Server id must use letters, numbers, underscore, or dash.' },
    transportRequired: { key: 'agent.menu.settings.mcpErrorTransportRequired', fallback: 'Enter a URL or a stdio command.' },
    transportConflict: { key: 'agent.menu.settings.mcpErrorTransportConflict', fallback: 'A server cannot have both a URL and a command.' },
    invalidUrl: { key: 'agent.menu.settings.mcpErrorInvalidUrl', fallback: 'URL must be an absolute http(s) URL.' },
    invalidTimeout: { key: 'agent.menu.settings.mcpErrorInvalidTimeout', fallback: 'Timeout must be a positive number of milliseconds.' },
    notFound: { key: 'agent.menu.settings.mcpErrorNotFound', fallback: 'That MCP server is no longer configured; reload the list.' }
};

function mcpSettingsErrorLabel(host: AgentConsoleSettingsHost, error: any): string {
    const message = error instanceof Error ? error.message : String(error);
    const code = /mcp-settings:([A-Za-z]+)/.exec(message)?.[1] || '';
    const known = MCP_SETTINGS_ERRORS[code];
    return known ? settingsCenterLabel(host.translator, known.key, known.fallback) : message;
}

/** Map the card draft onto the shared RPC draft shape (no secrets echoed). */
export function buildAgentConsoleMcpServerPayload(draft: AgentConsoleSettingsMcpServerDraft): Record<string, any> {
    const target = String(draft?.target || '').trim();
    const allowed = (draft?.allowedTools || []).map(tool => String(tool || '').trim()).filter(Boolean);
    const bearer = String(draft?.bearerToken || '').trim();
    return {
        id: String(draft?.id || '').trim(),
        title: String(draft?.title || '').trim(),
        ...(draft?.transport === 'http'
            ? { url: target, command: null }
            : { command: target, url: null }),
        allowedTools: allowed.length ? allowed : null,
        ...(bearer ? { bearerToken: bearer } : {})
    };
}

/** Web settings page: add or edit one MCP server (`mcp.server.save`). */
export async function saveAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    draft: AgentConsoleSettingsMcpServerDraft,
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const id = String(draft?.id || '').trim();
    const target = String(draft?.target || '').trim();
    if (!host.appRpc || !id || !target) {
        return false;
    }
    try {
        const result = await host.appRpc.request('mcp.server.save', {
            server: buildAgentConsoleMcpServerPayload({ ...draft, id, target }),
            preserveAuth: true
        }, host.rpcRequestContext?.());
        const restart = result?.restartRequired === true;
        host.notify(settingsCenterLabel(
            host.translator,
            restart ? 'agent.menu.settings.mcpServerSavedRestart' : 'agent.menu.settings.mcpServerSaved',
            restart
                ? 'Saved MCP server "{id}". Restart the gateway to load server tool changes.'
                : 'Saved MCP server "{id}".',
            { id }
        ));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerSaveFailed', 'Could not save MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: remove one MCP server (`mcp.server.remove`). */
export async function removeAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    id: string,
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const serverId = String(id || '').trim();
    if (!host.appRpc || !serverId) {
        return false;
    }
    try {
        const result = await host.appRpc.request('mcp.server.remove', { id: serverId }, host.rpcRequestContext?.());
        if (result?.removed === false) {
            host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerMissing', 'MCP server "{id}" is not configured.', { id: serverId }));
            await refresh?.();
            return true;
        }
        const restart = result?.restartRequired === true;
        host.notify(settingsCenterLabel(
            host.translator,
            restart ? 'agent.menu.settings.mcpServerRemovedRestart' : 'agent.menu.settings.mcpServerRemoved',
            restart
                ? 'Removed MCP server "{id}". Restart the gateway to unload its tools.'
                : 'Removed MCP server "{id}".',
            { id: serverId }
        ));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpServerRemoveFailed', 'Could not remove MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: drop live MCP client/tool caches so the next call reconnects. */
export async function reconnectAgentConsoleSettingsMcpServer(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    id?: string,
    refresh?: () => void | Promise<void>
): Promise<void> {
    if (!host.appRpc) {
        return;
    }
    const serverId = String(id || '').trim();
    try {
        const result = await host.appRpc.request('mcp.server.reconnect', serverId ? { id: serverId } : {}, host.rpcRequestContext?.());
        const count = Number(result?.reconnected) || 0;
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpReconnected', 'Reconnected {count} MCP server(s).', { count }));
        await refresh?.();
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpReconnectFailed', 'Could not reconnect MCP server: {error}', {
            error: mcpSettingsErrorLabel(host, error)
        }));
    }
}

/** Web settings page: add or replace one `hooks.json` declaration (`hooks.declaration.save`). */
export async function saveAgentConsoleSettingsHook(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    draft: AgentConsoleSettingsHookDraft,
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const stage = String(draft?.stage || '').trim();
    const target = String(draft?.target || '').trim();
    if (!host.appRpc || !stage || !target) {
        return false;
    }
    try {
        await host.appRpc.request('hooks.declaration.save', {
            stage,
            ...(typeof draft.index === 'number' ? { index: draft.index } : {}),
            patch: buildAgentConsoleHookPatch({ ...draft, target })
        }, host.rpcRequestContext?.());
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksSaved', 'Saved {stage} hook.', { stage }));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksSaveFailed', 'Could not save hook: {error}', {
            error: hookDeclarationErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: remove one `hooks.json` declaration (`hooks.declaration.remove`). */
export async function removeAgentConsoleSettingsHook(
    host: AgentConsoleSettingsHost & { appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null; rpcRequestContext?(): any },
    input: { stage: string; index: number },
    refresh?: () => void | Promise<void>
): Promise<boolean> {
    const stage = String(input?.stage || '').trim();
    if (!host.appRpc || !stage || typeof input?.index !== 'number') {
        return false;
    }
    try {
        await host.appRpc.request('hooks.declaration.remove', { stage, index: input.index }, host.rpcRequestContext?.());
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksRemoved', 'Removed {stage} hook.', { stage }));
        await refresh?.();
        return true;
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.hooksRemoveFailed', 'Could not remove hook: {error}', {
            error: hookDeclarationErrorLabel(host, error)
        }));
        return false;
    }
}

/** Web settings page: read one skill's full prompt/metadata (`read_skill`). */
export async function readAgentConsoleSettingsSkillDetail(
    host: AgentConsoleSettingsHost & { invokeTool?(name: string, input: any): Promise<any> },
    skill: { id: string; summary?: string }
): Promise<AgentConsoleSettingsPluginDetail | null> {
    if (!host.invokeTool) {
        return null;
    }
    const id = String(skill?.id || '').trim();
    if (!id) {
        return null;
    }
    try {
        // `read_skill` takes `name` (the skill id); passing `id` silently
        // failed to the summary fallback in the terminal.
        const detail = await host.invokeTool('read_skill', { name: id });
        const resolved = resolveSkillDetail(detail) || { id, summary: skill.summary };
        return {
            id,
            lines: formatSkillDetail(resolved).split('\n').map(line => line.trim()).filter(Boolean)
        };
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.skillsDetailFailed', 'Could not read skill: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
        return null;
    }
}

/**
 * Web settings page: read one plugin's manifest and contributions
 * (`plugins action: inspect`, the same payload the terminal detail shows).
 */
export async function readAgentConsoleSettingsPluginDetail(
    host: AgentConsoleSettingsHost & { invokeTool?(name: string, input: any): Promise<any> },
    plugin: { id: string; name?: string }
): Promise<AgentConsoleSettingsPluginDetail | null> {
    if (!host.invokeTool) {
        return null;
    }
    const id = String(plugin?.id || '').trim();
    if (!id) {
        return null;
    }
    try {
        const detail = await host.invokeTool('plugins', { action: 'inspect', id });
        const inspected = detail?.plugin || plugin;
        return {
            id,
            lines: formatPluginDetail(inspected, detail?.contributions).split('\n').map(line => line.trim()).filter(Boolean)
        };
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginActionFailed', 'Plugin action failed: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
        return null;
    }
}

/** Activate an inactive MCP tool for the current session (`tools.activate`). */
export async function activateAgentConsoleMcpTool(host: AgentConsoleIntegrationHost, name?: string): Promise<void> {
    const tools: any[] = (host.state.tools || []).filter((tool: any) => String(tool?.name || '').startsWith('mcp.') && !tool.active);
    if (!tools.length) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpNoInactiveTools', 'All MCP tools are already active.'));
        return;
    }
    const requested = String(name || '').trim();
    let picked: string | undefined = requested;
    if (picked && !tools.some(tool => String(tool.name) === picked)) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpNoInactiveTools', 'All MCP tools are already active.'));
        return;
    }
    if (!picked) {
        picked = await host.select(
            settingsCenterLabel(host.translator, 'agent.menu.settings.mcpActivateTitle', 'Settings · MCP tools'),
            tools.map(tool => ({
                label: settingsCenterLabel(host.translator, 'agent.menu.settings.mcpActivateTool', 'Activate {name}', { name: String(tool.name) }),
                value: String(tool.name),
                description: settingsCenterLabel(host.translator, 'agent.menu.settings.mcpActivateToolDescription', 'enable this MCP tool for the current session')
            })),
            0,
            settingsCenterLabel(host.translator, 'agent.hint.enterSelectClose', 'enter select   esc close')
        ) as string | undefined;
    }
    if (!picked) return;
    try {
        if (host.appRpc) {
            await host.appRpc.request('tools.activate', { sessionId: host.state.sessionId, name: picked }, host.rpcRequestContext?.());
        } else {
            await host.toolRegistry?.activateTool?.(host.state.sessionId, picked);
        }
        await host.refreshTools?.();
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.mcpToolActivated', 'MCP tool activated: {name}', { name: picked }));
    } catch (error: any) {
        host.notify(settingsCenterLabel(host.translator, 'agent.menu.settings.pluginActionFailed', 'Plugin action failed: {error}', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
}
