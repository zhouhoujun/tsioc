import { formatUiLabel, type UiTranslator } from './agent-ui.i18n';

/**
 * Localized text for the `/tools` inspector rows. Split out of
 * `AgentPanels.ts` to keep that baseline file inside its size budget.
 */
export function formatToolPanelTitle(
    translator: UiTranslator | null | undefined,
    count: number,
    index: number
): string {
    return formatUiLabel(translator, 'agent.menu.tools.title', 'tools {count} · {index}/{count}', { count, index });
}

export function formatToolPanelInactiveSuffix(translator: UiTranslator | null | undefined): string {
    return formatUiLabel(translator, 'agent.menu.tools.inactiveSuffix', ' [inactive]');
}

export function formatToolPanelStatus(
    translator: UiTranslator | null | undefined,
    tool: { active?: boolean; activationKind?: string; toolset?: string }
): string {
    const state = tool.active
        ? formatUiLabel(translator, 'agent.menu.tools.stateActive', 'active')
        : formatUiLabel(translator, 'agent.menu.tools.stateInactive', 'inactive');
    const activation = tool.activationKind === 'deferred'
        ? formatUiLabel(translator, 'agent.menu.tools.activationDeferred', 'deferred')
        : !tool.activationKind || tool.activationKind === 'always'
            ? formatUiLabel(translator, 'agent.menu.tools.activationAlways', 'always')
            : tool.activationKind;
    return formatUiLabel(translator, 'agent.menu.tools.status', 'status {status} · activation {activation} · toolset {toolset}', {
        status: state,
        activation,
        toolset: tool.toolset || 'default'
    });
}

export function formatToolPanelLastRun(
    translator: UiTranslator | null | undefined,
    status: string,
    duration: string,
    summary: string
): string {
    return formatUiLabel(translator, 'agent.menu.tools.lastRun', 'last run {status}{duration}: {summary}', { status, duration, summary });
}
