/**
 * Workspace-trust card projection for the routed settings page.
 *
 * The browser reads trust from the gateway (`project.trust_status`) and
 * mirrors it into `settingsWorkspaceTrusted`; `null` means the host could not
 * answer (no trusted-projects store, local TUI without a resolver), which
 * renders as `unknown` without offering a grant that would fail.
 */
export interface AgentConsoleSettingsTrustView {
    known: boolean;
    tone: 'is-trusted' | 'is-untrusted' | 'is-unknown';
    stateLabel: string;
    canGrant: boolean;
    canRevoke: boolean;
    title: string;
    hint: string;
    workspaceText: string;
    actionLabel: string;
    confirmLabel: string;
    revokeActionLabel: string;
    revokeConfirmLabel: string;
}

export function settingsTrustView(
    trusted: boolean | null,
    workspace: string,
    label: (key: string, fallback: string, params?: Record<string, any>) => string
): AgentConsoleSettingsTrustView {
    const known = typeof trusted === 'boolean';
    return {
        known,
        tone: !known ? 'is-unknown' : trusted ? 'is-trusted' : 'is-untrusted',
        stateLabel: !known
            ? label('agent.menu.settings.trustUnknown', 'unknown')
            : trusted
                ? label('agent.menu.settings.trustYes', 'trusted')
                : label('agent.menu.settings.trustNo', 'untrusted'),
        canGrant: known && trusted !== true,
        canRevoke: known && trusted === true,
        title: label('agent.menu.settings.trustCardTitle', 'Workspace trust'),
        hint: label('agent.menu.settings.trustDescription', 'Mutating tools are blocked until the workspace is trusted.'),
        workspaceText: label('agent.menu.settings.trustWorkspacePath', 'Workspace: {workspace}', { workspace }),
        actionLabel: label('agent.menu.settings.trustAction', 'Trust workspace'),
        confirmLabel: label('agent.menu.settings.trustConfirmAction', 'Confirm trust'),
        revokeActionLabel: label('agent.menu.settings.trustRevokeAction', 'Revoke trust'),
        revokeConfirmLabel: label('agent.menu.settings.trustRevokeConfirmAction', 'Confirm revoke')
    };
}
