import { AGENT_PERSONALITY_PRESETS } from '@tsdi/agent';
import { formatAgentPanelState, formatAgentPanelLabel as panelLabel, formatAgentUiLabel, formatAgentUiNotice } from './agent-ui.i18n';

export interface PreferenceCommandHost {
    state: any;
    options: any;
    workspace?: string;
    runtime: any;
    appRpc?: any;
    projectMemory?: any;
    translator?: { translate(key: string, params?: Record<string, any>): string };
    rpcRequestContext(): any;
    notify(message: string): void;
    pushCommandOutput(command: string, text: string, kind?: any): void;
    persistSettings?(patch: Record<string, any>): Promise<any> | any;
}

export function resolveProjectMemoryId(host: PreferenceCommandHost): string {
    const consoleOptions = host.options?.ui?.console as Record<string, any> | undefined;
    return String(host.state.projectKey || consoleOptions?.workspace || '').trim();
}

async function readHooksView(host: PreferenceCommandHost): Promise<{
    summary: Array<{ stage: string; commands: string[]; functions: string[] }>;
    trust: Array<{ stage: string; name?: string; trusted: boolean; trustedAt?: number }>;
}> {
    let summary: Array<{ stage: string; commands: string[]; functions: string[] }> = [];
    let trust: Array<{ stage: string; name?: string; trusted: boolean; trustedAt?: number }> = [];
    if (host.appRpc) {
        try {
            const [listed, trusted] = await Promise.all([
                host.appRpc.request('hooks.list', {}, host.rpcRequestContext()),
                host.appRpc.request('hooks.trust.list', {}, host.rpcRequestContext()).catch(() => null)
            ]);
            if (Array.isArray(listed)) {
                summary = listed;
            }
            if (Array.isArray(trusted)) {
                trust = trusted;
            }
        } catch {
            summary = [];
        }
    }
    if (!summary.length && typeof host.runtime?.getHookSummary === 'function') {
        summary = host.runtime.getHookSummary();
    }
    if (!trust.length && typeof host.runtime?.getHooksTrustState === 'function') {
        const local = host.runtime.getHooksTrustState();
        if (Array.isArray(local)) {
            trust = local;
        }
    }
    return { summary, trust };
}

export async function runHooksCommand(host: PreferenceCommandHost, args?: string): Promise<boolean> {
    const verb = String(args || '').trim().toLowerCase();
    const untrust = verb === 'untrust';
    const trustAction = verb === 'trust' || untrust;
    if (trustAction) {
        try {
            if (host.appRpc) {
                await host.appRpc.request('hooks.trust.write', untrust ? { untrust: true } : {}, host.rpcRequestContext());
            } else if (typeof host.runtime?.setHooksTrust === 'function') {
                await host.runtime.setHooksTrust(untrust);
            } else {
                throw new Error('hooks trust is not available in this host');
            }
        } catch (error: any) {
            host.notify(formatAgentUiLabel(
                host.translator,
                untrust ? 'agent.menu.settings.hooksUntrustFailed' : 'agent.menu.settings.hooksTrustFailed',
                untrust ? 'Could not revoke hook trust: {error}' : 'Could not trust hooks: {error}',
                { error: error instanceof Error ? error.message : String(error) }
            ));
            return true;
        }
    }
    const { summary, trust } = await readHooksView(host);
    const trustedCount = trust.filter(entry => entry.trusted).length;
    const releaseNotice = trustAction
        ? formatAgentUiLabel(
            host.translator,
            untrust ? 'agent.menu.settings.hooksUntrustNotice' : 'agent.menu.settings.hooksTrustedNotice',
            untrust ? 'Revoked trust for {total} hooks.' : 'Trusted {trusted}/{total} hooks.',
            untrust ? { total: trust.length } : { trusted: trustedCount, total: trust.length }
        )
        : '';
    const lines: string[] = [];
    if (trust.length) {
        lines.push(formatAgentUiLabel(host.translator, 'agent.menu.settings.hooksTrustSummary', 'trusted {trusted}/{total}', {
            trusted: trustedCount,
            total: trust.length
        }));
        for (const entry of trust) {
            const state = entry.trusted
                ? formatAgentUiLabel(host.translator, 'agent.menu.settings.hooksTrusted', 'trusted')
                : formatAgentUiLabel(host.translator, 'agent.menu.settings.hooksUntrusted', 'untrusted');
            lines.push(`[${state}] ${entry.stage}${entry.name ? ` · ${entry.name}` : ''}`);
        }
    }
    const stages = summary.filter(entry => entry.commands.length > 0 || entry.functions.length > 0);
    if (stages.length) {
        if (lines.length) {
            lines.push('');
        }
        for (const entry of stages) {
            const commands = entry.commands.length ? `cmd: ${entry.commands.join('; ')}` : '';
            const functions = entry.functions.length ? `fn: ${entry.functions.join(', ')}` : '';
            lines.push(`${entry.stage}${commands ? ` [${commands}]` : ''}${functions ? ` [${functions}]` : ''}`);
        }
    }
    if (!lines.length) {
        host.notify(formatAgentUiNotice(host.translator, 'hooksRegisteredConfigure'));
        return true;
    }
    const heading = formatAgentUiNotice(host.translator, 'hooksRegisteredTitle');
    const body = releaseNotice ? `${releaseNotice}\n${heading}\n${lines.join('\n')}` : `${heading}\n${lines.join('\n')}`;
    host.pushCommandOutput(verb ? `/hooks ${verb}` : '/hooks', body);
    return true;
}

export async function runMemoriesCommand(host: PreferenceCommandHost, args?: string): Promise<boolean> {
    const raw = String(args || '').trim();
    const parsed = raw.toLowerCase();
    const current = host.options.ui?.memoryInjection !== false;
    if (!parsed) {
        host.notify(formatAgentUiNotice(host.translator, 'memoryInjectionState', { current: formatAgentPanelState(host.translator, current ? 'on' : 'off') }));
        return true;
    }
    if (parsed === 'list' || parsed === 'injected') {
        const projectId = resolveProjectMemoryId(host);
        const records: Array<{ key: string; value: string }> = host.appRpc
            ? await host.appRpc.request('project_memory.list', { sessionId: host.state.sessionId }, host.rpcRequestContext()).catch(() => [])
            : (projectId && host.projectMemory ? await host.projectMemory.list(projectId) : []);
        if (!records.length) {
            host.notify(projectId ? formatAgentUiNotice(host.translator, 'noProjectMemories') : formatAgentUiNotice(host.translator, 'projectMemoryRequiresWorkspace'));
            return true;
        }
        host.pushCommandOutput('/memories list', `${formatAgentUiNotice(host.translator, 'projectMemoriesTitle', { count: records.length })}\n${records.map(record => `- ${record.key}: ${record.value}`).join('\n')}`);
        return true;
    }
    if (parsed.startsWith('add ')) {
        const projectId = resolveProjectMemoryId(host);
        const body = raw.slice(4).trim();
        const separator = body.indexOf('=') >= 0 ? body.indexOf('=') : body.indexOf(' ');
        if (!projectId || (!host.appRpc && !host.projectMemory) || separator <= 0 || !body.slice(separator + 1).trim()) {
            host.notify(formatAgentUiNotice(host.translator, 'memoriesAddUsage'));
            return true;
        }
        const input = { sessionId: host.state.sessionId, projectId, key: body.slice(0, separator).trim(), value: body.slice(separator + 1).trim(), conflict: 'replace' as const };
        const record = host.appRpc
            ? await host.appRpc.request('project_memory.add', input, host.rpcRequestContext())
            : await host.projectMemory!.add(input);
        host.notify(formatAgentUiNotice(host.translator, 'projectMemorySaved', { key: record.key }));
        return true;
    }
    if (parsed.startsWith('remove ') || parsed.startsWith('rm ')) {
        const projectId = resolveProjectMemoryId(host);
        const target = raw.slice(raw.indexOf(' ') + 1).trim();
        const result = host.appRpc
            ? await host.appRpc.request('project_memory.remove', { sessionId: host.state.sessionId, target }, host.rpcRequestContext()).catch(() => ({ removed: 0 }))
            : { removed: projectId && host.projectMemory ? await host.projectMemory.remove(projectId, target) : 0 };
        const removed = Number(result?.removed || 0);
        host.notify(removed ? formatAgentUiNotice(host.translator, 'removedProjectMemories', { count: removed, plural: removed === 1 ? '' : 's' }) : formatAgentUiNotice(host.translator, 'projectMemoryNotFound', { name: target || '-' }));
        return true;
    }
    const enabled = parsed === 'on';
    if (parsed !== 'on' && parsed !== 'off') {
        host.notify(formatAgentUiNotice(host.translator, 'memoriesUsage'));
        return true;
    }
    host.options.ui = { ...(host.options.ui || {}), memoryInjection: enabled };
    await host.persistSettings?.({ memoryInjection: enabled });
    host.notify(enabled ? formatAgentUiNotice(host.translator, 'memoryInjectionEnabled') : formatAgentUiNotice(host.translator, 'memoryInjectionDisabled'));
    return true;
}

export async function runPersonalityCommand(host: PreferenceCommandHost, args?: string): Promise<boolean> {
    const parsed = String(args || '').trim();
    const parts = parsed.split(/\s+/).filter(Boolean);
    const verb = parts[0]?.toLowerCase() ?? '';
    const names = Object.keys(AGENT_PERSONALITY_PRESETS);
    if (!verb) {
        const active = host.options.ui?.personality;
        host.notify(formatAgentUiNotice(host.translator, 'personalityActiveAvailable', { active: active || formatAgentPanelState(host.translator, 'none'), names: names.join(', ') }));
        return true;
    }
    if (verb === 'list') {
        const lines = names.map(name => `${name === host.options.ui?.personality ? '*' : ' '} ${name}`);
        host.pushCommandOutput('/personality list', `${formatAgentUiNotice(host.translator, 'personalityPresetsTitle')}\n${lines.join('\n')}`);
        return true;
    }
    if (verb === 'set') {
        const name = parts[1] ?? '';
        if (!name || !AGENT_PERSONALITY_PRESETS[name]) {
            host.notify(formatAgentUiNotice(host.translator, 'unknownPersonalityPreset', { name: name, names: names.join(', ') }));
            return true;
        }
        host.options.ui = { ...(host.options.ui || {}), personality: name };
        await host.persistSettings?.({ personality: name });
        host.notify(formatAgentUiNotice(host.translator, 'personalitySet', { name: name }));
        return true;
    }
    if (verb === 'unset') {
        host.options.ui = { ...(host.options.ui || {}), personality: undefined };
        await host.persistSettings?.({ personality: undefined });
        host.notify(formatAgentUiNotice(host.translator, 'personalityCleared'));
        return true;
    }
    host.notify(formatAgentUiNotice(host.translator, 'personalityUsage'));
    return true;
}

export async function runDebugConfigCommand(host: PreferenceCommandHost): Promise<boolean> {
    const model = host.options.model || {};
    const ui = host.options.ui || {};
    const profiles = (model.profiles || {}) as Record<string, unknown>;
    const activeProfile = String(model.defaultProfile || host.state.modelProfile || 'default');
    const experimental = (ui.experimental || {}) as Record<string, boolean>;
    const stateWord = (value: 'on' | 'off') => panelLabel(host.translator, 'debug', value, value);
    const fallbackWord = (value: 'none' | 'default') => formatAgentPanelState(host.translator, value);
    const profileNames = Object.keys(profiles);
    const lines = [
        `model: ${String(model.provider || '-')} / ${String(model.model || '-')}`,
        `profile: ${activeProfile}${profileNames.length ? panelLabel(host.translator, 'debug', 'available', ' (available: {names})', { names: profileNames.join(', ') }) : ''}`,
        `ui.title: ${ui.title || fallbackWord('default')}`,
        `ui.statusline: ${Array.isArray(ui.statusline) ? ui.statusline.join(', ') : fallbackWord('default')}`,
        `ui.memoryInjection: ${stateWord(ui.memoryInjection !== false ? 'on' : 'off')}`,
        `ui.personality: ${ui.personality || fallbackWord('none')}`,
        `ui.queueMode: ${ui.queueMode || stateWord('off')}`,
        `ui.planNudges: ${stateWord(ui.planNudges !== false ? 'on' : 'off')}`,
        `experimental: ${Object.keys(experimental).length ? Object.entries(experimental).map(([name, enabled]) => `${name}=${stateWord(enabled ? 'on' : 'off')}`).join(', ') : fallbackWord('none')}`,
        panelLabel(host.translator, 'debug', 'session', 'session: {sessionId} · workspace: {workspace}', { sessionId: host.state.sessionId, workspace: host.workspace || fallbackWord('none') })
    ];
    host.pushCommandOutput('/debug-config', `${panelLabel(host.translator, 'debug', 'title', 'Debug config:')}\n${lines.join('\n')}`);
    return true;
}
