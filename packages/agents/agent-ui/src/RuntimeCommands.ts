import { ExchangeMetricsSnapshot } from '@tsdi/agent';
import { agentConsoleThemeNames } from './Theme';
import { defaultStatusline, isStatuslineField, normalizeStatusline } from './Statusline';
import { defaultTitle, isTitleField, normalizeTitle } from './Title';
import { formatPanelLabel, formatUiLabel, formatUiNotice, type UiTranslator } from './agent-ui.i18n';

export interface RuntimeHost {
    translator?: UiTranslator | null;
    state: any;
    options: any;
    runtime: any;
    appRpc?: any;
    rawModeStore?: any;
    activeThemeName: string;
    notify(message: string): void;
    select(title: string, options: any[], index: number, hint?: string, kind?: string, highlightAction?: (value: string) => void | (() => void)): Promise<string | undefined>;
    pushCommandOutput(command: string, text: string, kind?: any, options?: { notify?: boolean }): void;
    applyTheme(name: string): Promise<boolean>;
    previewTheme?(name: string): (() => void) | undefined;
    applyStatusline(fields: any[]): Promise<boolean>;
    applyTitleFields(fields: any[]): Promise<boolean>;
    activateModelProfile(profile: string): Promise<any>;
    resolveHistoryWorkspace(): string;
    getSessionSandboxMode(sessionId: string): Promise<any>;
    getSessionAgentDelegationMode(sessionId: string): Promise<any>;
    rpcRequestContext(): any;
}

export async function runThemeCommand(host: RuntimeHost, args?: string): Promise<boolean> {
    const requested = String(args || '').trim().toLowerCase();
    if (!requested) {
        const themeNames = [...agentConsoleThemeNames, ...(host.state?.customThemeNames || [])];
        const preview = (value: string): (() => void) | undefined => host.previewTheme?.(value);
        const selected = await host.select(
            formatUiLabel(host.translator, 'agent.menu.theme.title', 'Theme'),
            themeNames.map(name => ({
                label: `${name === host.activeThemeName ? '● ' : '  '}${name}`,
                value: name,
                description: name === host.activeThemeName
                    ? formatUiLabel(host.translator, 'agent.menu.theme.active', 'active theme')
                    : formatUiLabel(host.translator, 'agent.menu.theme.apply', 'apply and save')
            })),
            Math.max(0, themeNames.indexOf(host.activeThemeName as any)),
            formatUiLabel(host.translator, 'agent.hint.enterApplyCancel', 'enter apply   esc cancel'),
            undefined,
            preview
        );
        if (!selected) return true;
        return host.applyTheme(selected);
    }
    return host.applyTheme(requested);
}

export async function runStatusCommand(host: RuntimeHost): Promise<void> {
    const state = host.state;
    const sessionId = state.sessionId;
    let planMode = state.planMode;
    let sandboxMode = await host.getSessionSandboxMode(sessionId).catch(() => 'default');
    let delegationMode = await host.getSessionAgentDelegationMode(sessionId).catch(() => 'explicit');
    let archetype = host.runtime?.getSessionArchetype?.(sessionId) ?? 'build';
    let exchangeText = '';
    let exchangeCounts: ExchangeMetricsSnapshot | null = null;
    if (host.appRpc) {
        const result = await host.appRpc.request('session.plan_mode.get', { sessionId }, host.rpcRequestContext()).catch(() => null);
        planMode = result?.enabled === true;
        const archetypeResult = await host.appRpc.request('session.archetype.get', { sessionId }, host.rpcRequestContext()).catch(() => null);
        if (archetypeResult?.archetype) {
            archetype = String(archetypeResult.archetype);
        }
        const metrics = await host.appRpc.request('command_exchange.metrics', {}, host.rpcRequestContext()).catch(() => null);
        if (metrics?.dropped != null) {
            exchangeCounts = { dropped: metrics.dropped, stale: metrics.stale, duplicate: metrics.duplicate, unauthorized: metrics.unauthorized };
            exchangeText = formatUiNotice(host.translator, 'statusExchangeSuffix', { dropped: metrics.dropped, stale: metrics.stale, duplicate: metrics.duplicate, unauthorized: metrics.unauthorized });
        }
    }
    const model = state.modelProfile || state.model || 'default';
    const planModeText = planMode
        ? formatUiNotice(host.translator, 'statusPlanModeOn')
        : formatUiNotice(host.translator, 'statusPlanModeOff');
    // The overlay below is the one visible status surface. Recording the
    // summary must not also open a toast: the toast floats over the panel and
    // clips its right column (the summary duplicated the same facts).
    host.pushCommandOutput('/status', formatUiNotice(host.translator, 'statusSummary', { session: sessionId, model, archetype, planMode: planModeText, sandbox: sandboxMode, delegation: delegationMode, exchange: exchangeText }), 'result', { notify: false });
    state.openTextOverlay(formatPanelLabel(host.translator, 'overlay', 'statusTitle', 'status'), [
        formatUiNotice(host.translator, 'statusSessionLine', { id: sessionId }),
        formatUiNotice(host.translator, 'statusModelLine', { model }),
        formatUiNotice(host.translator, 'statusArchetypeLine', { archetype }),
        formatUiNotice(host.translator, 'statusPlanModeLine', { mode: planModeText }),
        formatUiNotice(host.translator, 'statusSandboxLine', { mode: sandboxMode }),
        formatUiNotice(host.translator, 'statusDelegationLine', { mode: delegationMode }),
        ...(exchangeCounts ? [formatUiNotice(host.translator, 'statusExchangeLine', { dropped: exchangeCounts.dropped, stale: exchangeCounts.stale, duplicate: exchangeCounts.duplicate, unauthorized: exchangeCounts.unauthorized })] : []),
    ]);
}

function modelTier(name: string): { tier: 'fast' | 'strong'; prefix: string } | undefined {
    const match = /^(.*-)?(fast|strong)$/.exec(String(name || '').trim());
    return match ? { tier: match[2] as 'fast' | 'strong', prefix: match[1] || '' } : undefined;
}

export async function runFastCommand(host: RuntimeHost, args?: string): Promise<boolean> {
    const requested = String(args || '').trim().toLowerCase();
    const profiles = (host.options.model?.profiles || {}) as Record<string, unknown>;
    if (requested && !profiles[requested]) {
        host.notify(formatUiNotice(host.translator, 'unknownModelProfileAvailable', { requested: requested, names: Object.keys(profiles).join(', ') || 'none' }));
        return true;
    }
    let target = requested;
    if (!target) {
        const current = String(host.state.modelProfile || host.options.model?.defaultProfile || '').trim();
        const currentTier = modelTier(current);
        const nextTier = currentTier?.tier === 'fast' ? 'strong' : 'fast';
        const preferred = `${currentTier?.prefix || ''}${nextTier}`;
        target = profiles[preferred]
            ? preferred
            : profiles[nextTier]
                ? nextTier
                : Object.keys(profiles).find(name => modelTier(name)?.tier === nextTier) || nextTier;
    }
    if (!profiles[target]) {
        host.notify(formatUiNotice(host.translator, 'targetModelProfileNotConfigured', { target }));
        return true;
    }
    await host.activateModelProfile(target);
    return true;
}

export async function runRawModeCommand(host: RuntimeHost, args?: string): Promise<boolean> {
    const requested = String(args || '').trim().toLowerCase();
    if (requested === 'on' || requested === 'show') {
        host.state.setRawMode(true);
    } else if (requested === 'off' || requested === 'hide') {
        host.state.setRawMode(false);
    } else {
        host.state.setRawMode(!host.state.rawMode);
    }
    try {
        await host.rawModeStore?.save(host.resolveHistoryWorkspace(), host.state.rawMode);
    } catch (error: any) {
        host.notify(error?.message || formatUiNotice(host.translator, 'rawModeSaveFailed'));
        return true;
    }
    host.notify(host.state.rawMode ? formatUiNotice(host.translator, 'rawModeEnabled') : formatUiNotice(host.translator, 'rawModeDisabled'));
    return true;
}

export async function runStatuslineCommand(host: RuntimeHost, args?: string): Promise<boolean> {
    const parsed = String(args || '').trim();
    if (!parsed || parsed.toLowerCase() === 'list') {
        const current = host.state.statusline;
        host.pushCommandOutput('/statusline list', formatUiNotice(host.translator, 'statuslineList', { fields: current.join(', ') }));
        return true;
    }
    const [verb, ...rest] = parsed.split(/\s+/);
    const requested = rest.join(' ').split(',').map(part => part.trim()).filter(Boolean);
    if (verb.toLowerCase() === 'set') {
        if (!requested.length) {
            host.notify(formatUiNotice(host.translator, 'statuslineSetUsage'));
            return true;
        }
        const invalid = requested.filter(field => !isStatuslineField(field));
        if (invalid.length) {
            host.notify(formatUiNotice(host.translator, 'unknownStatuslineField', { field: invalid[0], names: defaultStatusline.join(', ') }));
            return true;
        }
        return host.applyStatusline(normalizeStatusline(requested));
    }
    if (verb.toLowerCase() === 'unset') {
        const remaining = host.state.statusline.filter((field: string) => !requested.includes(field));
        if (remaining.length === host.state.statusline.length) {
            host.notify(formatUiNotice(host.translator, 'statuslineFieldNotIncluded', { field: requested[0], fields: host.state.statusline.join(', ') }));
            return true;
        }
        return host.applyStatusline(normalizeStatusline(remaining));
    }
    host.notify(formatUiNotice(host.translator, 'statuslineUsage'));
    return true;
}

export async function runTitleCommand(host: RuntimeHost, args?: string): Promise<boolean> {
    const parsed = String(args || '').trim();
    if (!parsed || parsed.toLowerCase() === 'list') {
        const current = host.state.titleFields;
        host.pushCommandOutput('/title list', formatUiNotice(host.translator, 'windowTitleFields', { fields: current.join(', ') }));
        return true;
    }
    const [verb, ...rest] = parsed.split(/\s+/);
    const requested = rest.join(' ').split(',').map(part => part.trim()).filter(Boolean);
    if (verb.toLowerCase() === 'set') {
        if (!requested.length) {
            host.notify(formatUiNotice(host.translator, 'titleSetUsage'));
            return true;
        }
        const invalid = requested.filter(field => !isTitleField(field));
        if (invalid.length) {
            host.notify(formatUiNotice(host.translator, 'unknownWindowTitleField', { field: invalid[0], names: defaultTitle.join(', ') }));
            return true;
        }
        return host.applyTitleFields(normalizeTitle(requested));
    }
    if (verb.toLowerCase() === 'unset') {
        const remaining = host.state.titleFields.filter((field: string) => !requested.includes(field));
        if (remaining.length === host.state.titleFields.length) {
            host.notify(formatUiNotice(host.translator, 'windowTitleFieldNotIncluded', { field: requested[0], fields: host.state.titleFields.join(', ') }));
            return true;
        }
        return host.applyTitleFields(normalizeTitle(remaining));
    }
    host.notify(formatUiNotice(host.translator, 'titleUsage'));
    return true;
}
