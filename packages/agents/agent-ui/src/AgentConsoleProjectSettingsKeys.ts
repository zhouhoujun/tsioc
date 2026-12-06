import type { TerminalInputSequenceResult } from './console-ports';
import type { AgentConsoleProjectSettingsDialogHost } from './AgentConsoleProjectSettingsDialog';
import { handleAgentConsoleProjectSettingsKey } from './AgentConsoleProjectSettingsDialog';
import { decodeGlobalKey } from './AgentConsoleStreamHelpers';

/** Terminal key routing for the project settings dialog (before the composer). */
export async function handleProjectSettingsTerminalInput(
    host: AgentConsoleProjectSettingsDialogHost,
    decoded: TerminalInputSequenceResult,
    raw: string
): Promise<boolean> {
    if (!host.state.projectSettingsOpen) {
        return false;
    }
    // alt+enter arrives as ESC+CR without a controlKey; treat it as a newline
    // (same contract as the composer) instead of dropping the escape byte.
    const altEnter = raw === '\u001b\r' || raw === '\u001b\n';
    const key = altEnter ? 'newline' : (decoded.controlKey || decodeGlobalKey(raw));
    const text = decoded.controlKey || altEnter ? undefined : (decoded.text || raw);
    return handleAgentConsoleProjectSettingsKey(host, key, text);
}

/** Browser key routing for the project settings dialog (same mapping as the terminal). */
export async function handleProjectSettingsBrowserKey(
    host: AgentConsoleProjectSettingsDialogHost,
    key: string,
    modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }
): Promise<boolean> {
    if (!host.state.projectSettingsOpen) {
        return false;
    }
    const ctrl = !!(modifiers.ctrlKey || modifiers.metaKey);
    const normalized = String(key || '').toLowerCase();
    const arrows: Record<string, string> = { arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };
    if (ctrl && normalized === 's') return handleAgentConsoleProjectSettingsKey(host, 'ctrl+s');
    if (ctrl && normalized === 'r') return handleAgentConsoleProjectSettingsKey(host, 'ctrl+r');
    if (arrows[normalized]) return handleAgentConsoleProjectSettingsKey(host, arrows[normalized]);
    if (normalized === 'enter') return handleAgentConsoleProjectSettingsKey(host, 'return');
    if (normalized === 'escape') return handleAgentConsoleProjectSettingsKey(host, 'escape');
    if (normalized === 'backspace') return handleAgentConsoleProjectSettingsKey(host, 'backspace');
    if (normalized === 'delete') return handleAgentConsoleProjectSettingsKey(host, 'delete');
    if (normalized === 'tab') return handleAgentConsoleProjectSettingsKey(host, 'tab');
    if (normalized === 'home') return handleAgentConsoleProjectSettingsKey(host, 'home');
    if (normalized === 'end') return handleAgentConsoleProjectSettingsKey(host, 'end');
    if (!ctrl && !modifiers.altKey && String(key || '').length === 1) {
        return handleAgentConsoleProjectSettingsKey(host, normalized, String(key));
    }
    return false;
}
