import { formatUiNotice } from './agent-ui.i18n';
import type { SelectOption, AgentSessionState } from './AgentSessionState';

/** Compact agent profile shape shared by the picker and badges. */
export interface ProfileSummary {
    name: string;
    description?: string;
    mode?: string;
    model?: string;
    readOnly?: boolean;
}

export interface ProfileHost {
    translator?: { translate(key: string, params?: any): string } | null;
    state: AgentSessionState;
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    runtime?: {
        getSessionArchetype?(sessionId: string): string;
        listArchetypes?(): string[];
        listProfiles?(): ProfileSummary[];
        setSessionArchetype?(sessionId: string, name: string): void;
    } | null;
    notify(message: string): void;
    rpcRequestContext?(): any;
    /** Default profile used when a session has no explicit override. */
    getDefaultProfile?(): string;
    setDefaultProfile?(name: string): Promise<void> | void;
}

/** Candidate profiles: app RPC (gateway) → runtime registry → built-in default. */
export async function listProfiles(host: ProfileHost): Promise<ProfileSummary[]> {
    if (host.appRpc) {
        const result = await host.appRpc.request(
            'session.archetype.list',
            {},
            host.rpcRequestContext?.()
        ).catch(() => null);
        const profiles = Array.isArray(result?.profiles) ? result.profiles : [];
        if (profiles.length) {
            return profiles
                .map((profile: any) => ({
                    name: String(profile?.name || '').trim(),
                    description: profile?.description ? String(profile.description) : undefined,
                    mode: profile?.mode ? String(profile.mode) : undefined,
                    model: profile?.model ? String(profile.model) : undefined,
                    readOnly: profile?.readOnly === true
                }))
                .filter((profile: ProfileSummary) => !!profile.name);
        }
    }
    const runtimeProfiles = host.runtime?.listProfiles?.();
    if (Array.isArray(runtimeProfiles) && runtimeProfiles.length) {
        return runtimeProfiles.filter(profile => !!profile?.name);
    }
    const names = host.runtime?.listArchetypes?.() || [];
    return (names.length ? names : ['build']).map(name => ({ name }));
}

/** Menu rows: current profile marker + mode/model description + full prompt hint. */
export function buildProfileOptions(
    profiles: ProfileSummary[],
    current: string
): SelectOption[] {
    return profiles.map(profile => ({
        label: `${profile.name === current ? '● ' : '  '}${profile.name}`,
        value: profile.name,
        description: [profile.mode, profile.model].filter(Boolean).join(' · '),
        detail: profile.description
    }));
}

export async function switchProfile(host: ProfileHost, name: string): Promise<void> {
    const normalized = String(name || '').trim().toLowerCase();
    if (!normalized) return;
    try {
        if (host.appRpc) {
            await host.appRpc.request(
                'session.archetype.set',
                { sessionId: host.state.sessionId, archetype: normalized },
                host.rpcRequestContext?.()
            );
        } else {
            host.runtime?.setSessionArchetype?.(host.state.sessionId, normalized);
        }
        host.state.setActiveArchetype(normalized);
        host.notify(formatUiNotice(host.translator, 'sessionSwitchedArchetype', {
            sessionId: host.state.sessionId,
            name: normalized
        }));
    } catch (error) {
        host.notify(formatUiNotice(host.translator, 'failedSetArchetype', {
            error: error instanceof Error ? error.message : String(error)
        }));
    }
}

/**
 * `/agents [name]` — choose or switch the agent profile for this session.
 * `/agents default [name]` reads or sets the default profile for new sessions.
 * `/archetype` remains an alias for the same view.
 */
export async function runAgentsCommandView(host: ProfileHost, args: string): Promise<void> {
    const requested = String(args || '').trim().toLowerCase();
    const tokens = requested.split(/\s+/).filter(Boolean);
    if (tokens[0] === 'default' || tokens[0] === 'set-default') {
        await handleDefaultProfile(host, tokens[1]);
        return;
    }
    const current = host.state.activeArchetype
        || host.runtime?.getSessionArchetype?.(host.state.sessionId)
        || 'build';
    if (tokens[0] === 'next' || tokens[0] === 'cycle') {
        const candidates = (await listProfiles(host)).filter(profile => profile.mode !== 'subagent');
        if (candidates.length > 1) {
            const index = candidates.findIndex(profile => profile.name === current);
            const next = candidates[(index + 1) % candidates.length]?.name;
            if (next && next !== current) {
                await switchProfile(host, next);
            }
        }
        return;
    }
    if (requested) {
        await switchProfile(host, requested);
        return;
    }
    const profiles = await listProfiles(host);
    const options = buildProfileOptions(profiles, current);
    const selected = await host.state.selectAsync(
        formatUiNotice(host.translator, 'agentsTitle'),
        options,
        Math.max(0, options.findIndex(option => option.value === current)),
        formatUiNotice(host.translator, 'agentsHint')
    );
    if (!selected || selected === current) {
        return;
    }
    await switchProfile(host, selected);
}

async function handleDefaultProfile(host: ProfileHost, name?: string): Promise<void> {
    if (!name) {
        const current = host.getDefaultProfile?.() || 'build';
        host.notify(formatUiNotice(host.translator, 'agentsDefaultCurrent', { name: current }));
        return;
    }
    const normalized = String(name).trim().toLowerCase();
    const profiles = await listProfiles(host);
    if (!profiles.some(profile => profile.name.toLowerCase() === normalized)) {
        host.notify(formatUiNotice(host.translator, 'agentsDefaultUnknown', { name: normalized }));
        return;
    }
    await host.setDefaultProfile?.(normalized);
    host.notify(formatUiNotice(host.translator, 'agentsDefaultSet', { name: normalized }));
}
