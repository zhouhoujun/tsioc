import type { TerminalInputSequenceResult } from './console-ports';
import type { ProjectSettingsDialogHost } from './ProjectSettingsDialog';
import { handleProjectSettingsKey } from './ProjectSettingsDialog';
import { decodeGlobalKey } from './StreamHelpers';

/** Terminal key routing for the project settings dialog (before the composer). */
export async function handleProjectSettingsTerminalInput(
    host: ProjectSettingsDialogHost,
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
    return handleProjectSettingsKey(host, key, text);
}

/** Browser key routing for the project settings dialog (same mapping as the terminal). */
export async function handleProjectSettingsBrowserKey(
    host: ProjectSettingsDialogHost,
    key: string,
    modifiers: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; altKey?: boolean }
): Promise<boolean> {
    if (!host.state.projectSettingsOpen) {
        return false;
    }
    const ctrl = !!(modifiers.ctrlKey || modifiers.metaKey);
    const normalized = String(key || '').toLowerCase();
    const arrows: Record<string, string> = { arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right' };
    if (ctrl && normalized === 's') return handleProjectSettingsKey(host, 'ctrl+s');
    if (ctrl && normalized === 'r') return handleProjectSettingsKey(host, 'ctrl+r');
    if (arrows[normalized]) return handleProjectSettingsKey(host, arrows[normalized]);
    if (normalized === 'enter') return handleProjectSettingsKey(host, 'return');
    if (normalized === 'escape') return handleProjectSettingsKey(host, 'escape');
    if (normalized === 'backspace') return handleProjectSettingsKey(host, 'backspace');
    if (normalized === 'delete') return handleProjectSettingsKey(host, 'delete');
    if (normalized === 'tab') return handleProjectSettingsKey(host, 'tab');
    if (normalized === 'home') return handleProjectSettingsKey(host, 'home');
    if (normalized === 'end') return handleProjectSettingsKey(host, 'end');
    if (!ctrl && !modifiers.altKey && String(key || '').length === 1) {
        return handleProjectSettingsKey(host, normalized, String(key));
    }
    return false;
}
