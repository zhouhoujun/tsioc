import { formatAgentUiLabel } from './agent-ui.i18n';
import type { AgentConsoleSettingsHost } from './AgentConsoleSettingsSchema';

export const AGENT_CONSOLE_APPROVAL_TIMEOUT_SECONDS = [15, 30, 60, 120];

export function readApprovalTimeoutSeconds(host: AgentConsoleSettingsHost): number {
    return Math.round((Number(host.options?.policy?.limits?.approvalTimeoutMs) || 30000) / 1000);
}

/**
 * One apply path for the terminal picker and the browser `<select>`: push the
 * value to the gateway (attach/web), the runtime, and the workspace settings.
 */
export async function applyApprovalTimeout(host: AgentConsoleSettingsHost, seconds: number): Promise<void> {
    const ms = Number(seconds) * 1000;
    if (!Number.isFinite(ms) || ms <= 0) return;
    try {
        if (host.appRpc) {
            await host.appRpc.request('settings.ui.set', { approvalTimeoutMs: ms }).catch(() => undefined);
        } else {
            host.runtime?.setApprovalTimeout?.(ms);
        }
        host.options.policy = {
            ...(host.options.policy || {}),
            limits: { ...(host.options.policy?.limits || {}), approvalTimeoutMs: ms }
        };
        await host.persistSettings({ approvalTimeoutMs: ms });
    } catch (error: any) {
        host.notify(error?.message || String(error));
    }
}

/** Terminal path: the composer-anchored picker stays as it was. */
export async function pickApprovalTimeout(host: AgentConsoleSettingsHost): Promise<void> {
    const current = readApprovalTimeoutSeconds(host);
    const picked = await host.select(
        formatAgentUiLabel(host.translator, 'agent.menu.settings.approvalTimeoutTitle', 'Settings · Approval timeout'),
        AGENT_CONSOLE_APPROVAL_TIMEOUT_SECONDS.map(value => ({
            label: `${value}s${value === current ? ' ●' : ''}`,
            value: String(value),
            description: formatAgentUiLabel(host.translator, 'agent.menu.settings.approvalTimeoutOption', 'wait {count}s for an approval decision', { count: value })
        })),
        Math.max(0, AGENT_CONSOLE_APPROVAL_TIMEOUT_SECONDS.indexOf(current)),
        formatAgentUiLabel(host.translator, 'agent.hint.enterApplyClose', 'enter apply   esc close')
    );
    if (!picked) return;
    await applyApprovalTimeout(host, Number(picked));
}
