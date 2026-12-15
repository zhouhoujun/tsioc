import type { AgentConsoleSettingsChoice, AgentConsoleSettingsHost } from './AgentConsoleSettingsSchema';

/** Host slice used by the settings model row (workspace options + optional RPC). */
export interface AgentConsoleSettingsModelHost extends AgentConsoleSettingsHost {
    appRpc?: { request(method: string, params?: any, context?: any): Promise<any> } | null;
    applySettingsModelProfile?(name: string): Promise<any>;
}

interface SettingsModelProfileRow {
    name: string;
    provider?: string;
    model?: string;
}

function profileRows(host: AgentConsoleSettingsHost): SettingsModelProfileRow[] {
    const model = host.options?.model || {};
    const profiles = model.profiles || {};
    return Object.entries(profiles)
        .filter(([, profile]) => !!profile)
        .map(([name, profile]: [string, any]) => ({
            name,
            provider: String(profile?.provider || model.provider || '').trim(),
            model: String(profile?.model || model.model || '').trim()
        }));
}

function profileLabel(row: SettingsModelProfileRow): string {
    const identity = [row.provider, row.model].filter(Boolean).join('/');
    return identity ? `${row.name} · ${identity}` : row.name;
}

function tierOf(name: string): 'fast' | 'strong' | '' {
    const match = /(?:^|-)(fast|strong)$/.exec(String(name || '').trim());
    return match ? match[1] as 'fast' | 'strong' : '';
}

async function readModelProfiles(host: AgentConsoleSettingsModelHost): Promise<SettingsModelProfileRow[]> {
    if (!host.appRpc) {
        return profileRows(host);
    }
    const listed = await host.appRpc.request('model.list').catch(() => null);
    if (!Array.isArray(listed)) {
        return profileRows(host);
    }
    return listed
        .filter((entry: any) => !!String(entry?.name || '').trim())
        .map((entry: any) => ({
            name: String(entry.name).trim(),
            provider: String(entry?.provider || '').trim(),
            model: String(entry?.model || '').trim()
        }));
}

/** Profiles matching a fast/strong tier (`fast`, `strong`, `acme-fast`, ...). */
export async function readSettingsFastProfileChoices(host: AgentConsoleSettingsModelHost): Promise<AgentConsoleSettingsChoice[]> {
    const choices = new Map<string, string>();
    const profiles = await readModelProfiles(host);
    for (const profile of profiles) {
        if (tierOf(profile.name)) {
            choices.set(`profile:${profile.name}`, profileLabel(profile));
        }
    }
    const currentValue = readSettingsFastProfileValue(host);
    if (currentValue && !choices.has(currentValue)) {
        choices.set(currentValue, currentValue.replace(/^profile:/, ''));
    }
    return [...choices.entries()].map(([value, label]) => ({ value, label }));
}

export function readSettingsFastProfileValue(host: AgentConsoleSettingsHost): string {
    const model = host.options?.model || {};
    const profile = String(host.state?.modelProfile || model.defaultProfile || '').trim();
    return profile && tierOf(profile) ? `profile:${profile}` : '';
}

/** Current model/profile encoded for the native settings select. */
export function readSettingsModelValue(host: AgentConsoleSettingsHost): string {
    const model = host.options?.model || {};
    const profile = String(host.state?.modelProfile || model.defaultProfile || '').trim();
    const profiles = model.profiles || {};
    if (profile && (profile === 'auto' || profiles[profile])) {
        return `profile:${profile}`;
    }
    const provider = String(model.provider || '').trim();
    const modelId = String(model.model || '').trim();
    if (provider && modelId) {
        return `model:${provider}/${modelId}`;
    }
    return profile ? `profile:${profile}` : '';
}

/** Choices for the settings model select: configured profiles plus live catalog models. */
export async function readSettingsModelChoices(host: AgentConsoleSettingsModelHost): Promise<AgentConsoleSettingsChoice[]> {
    const model = host.options?.model || {};
    const currentProvider = String(model.provider || '').trim();
    let profiles = await readModelProfiles(host);
    let catalogModels: Array<{ id?: string; name?: string }> = [];
    let catalogProvider = currentProvider;
    if (host.appRpc) {
        const catalog = await host.appRpc.request('model.catalog', currentProvider ? { provider: currentProvider } : {}).catch(() => null);
        if (catalog && Array.isArray(catalog.models)) {
            catalogModels = catalog.models;
            catalogProvider = String(catalog?.provider || currentProvider || '').trim();
        }
    }
    const choices = new Map<string, string>();
    const currentProfile = String(host.state?.modelProfile || model.defaultProfile || '').trim();
    if (currentProfile === 'auto' || model.complexityRouting) {
        choices.set('profile:auto', 'auto');
    }
    for (const profile of profiles) {
        choices.set(`profile:${profile.name}`, profileLabel(profile));
    }
    for (const entry of catalogModels) {
        const id = String(entry?.id || '').trim();
        if (!id || !catalogProvider) {
            continue;
        }
        const label = entry?.name && entry.name !== id ? `${entry.name} · ${catalogProvider}/${id}` : `${catalogProvider}/${id}`;
        choices.set(`model:${catalogProvider}/${id}`, label);
    }
    const currentValue = readSettingsModelValue(host);
    if (currentValue && !choices.has(currentValue)) {
        const raw = currentValue.replace(/^(?:profile|model):/, '');
        choices.set(currentValue, raw);
    }
    return [...choices.entries()].map(([value, label]) => ({ value, label }));
}

export async function applySettingsModelValue(host: AgentConsoleSettingsModelHost, value: string): Promise<void> {
    const raw = String(value || '').trim();
    if (!raw) {
        return;
    }
    const name = raw.startsWith('profile:') || raw.startsWith('model:')
        ? raw.slice(raw.indexOf(':') + 1)
        : raw;
    await host.applySettingsModelProfile?.(name);
}
