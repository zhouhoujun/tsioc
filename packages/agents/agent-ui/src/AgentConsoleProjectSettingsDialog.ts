import { formatAgentUiLabel, formatAgentUiNotice, type AgentUiTranslator } from './agent-ui.i18n';
import { dismissBackgroundPanels } from './AgentConsoleDialogExclusivity';
import {
    describeAgentConsoleProjectSettings,
    loadAgentConsoleProjectSettings,
    readAgentConsoleProjectSettingsValues,
    saveAgentConsoleProjectSettings,
    type AgentConsoleProjectSettingsRpc,
    type AgentConsoleProjectSettingsValues
} from './AgentConsoleProjectSettings';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Terminal project settings dialog.
 *
 * The schema/load/save helpers are shared with the Web form; this controller
 * only owns the terminal interaction (row selection, inline edit, ctrl+s save),
 * so both hosts read and write exactly the same fields.
 */
export interface AgentConsoleProjectSettingsDialogHost {
    state: AgentConsoleSessionState;
    translator?: AgentUiTranslator | null;
    appRpc?: AgentConsoleProjectSettingsRpc | null;
    workspace?: string;
    rpcRequestContext?: () => any;
    notify(message: string, duration?: number): void;
}

function label(host: AgentConsoleProjectSettingsDialogHost, key: string, fallback: string): string {
    return formatAgentUiLabel(host.translator, key, fallback);
}

function valuesFromRows(state: AgentConsoleSessionState): AgentConsoleProjectSettingsValues {
    const values: AgentConsoleProjectSettingsValues = { name: '', color: '', icon: '', startup: '' };
    for (const row of state.projectSettingsRows || []) {
        values[row.id] = String(row.value || '');
    }
    return values;
}

function renderRows(host: AgentConsoleProjectSettingsDialogHost, values: AgentConsoleProjectSettingsValues): void {
    host.state.projectSettingsRows = describeAgentConsoleProjectSettings(
        values,
        (key, fallback) => label(host, key, fallback)
    );
}

async function reload(host: AgentConsoleProjectSettingsDialogHost): Promise<void> {
    const state = host.state;
    if (!host.appRpc) {
        return;
    }
    state.projectSettingsBusy = true;
    state.projectSettingsError = '';
    try {
        const snapshot = await loadAgentConsoleProjectSettings(host.appRpc, host.workspace || undefined, host.rpcRequestContext);
        state.projectSettingsWorkspace = snapshot.workspace || state.projectSettingsWorkspace;
        renderRows(host, readAgentConsoleProjectSettingsValues(snapshot.metadata));
        state.projectSettingsIndex = Math.max(0, Math.min(state.projectSettingsIndex, state.projectSettingsRows.length - 1));
    } catch (error) {
        state.projectSettingsError = error instanceof Error ? error.message : String(error);
    } finally {
        state.projectSettingsBusy = false;
        state.syncDerivedInputFocus();
    }
}

export async function openAgentConsoleProjectSettingsDialog(host: AgentConsoleProjectSettingsDialogHost): Promise<void> {
    if (!host.appRpc) {
        host.notify(formatAgentUiNotice(host.translator, 'projectInfoUnavailable'));
        return;
    }
    const state = host.state;
    // The project dialog and the settings shells are mutually exclusive.
    state.settingsCenterOpen = false;
    state.settingsPageOpen = false;
    state.projectSettingsOpen = true;
    state.projectSettingsWorkspace = String(host.workspace || '');
    state.projectSettingsRows = [];
    state.projectSettingsIndex = 0;
    state.projectSettingsEditing = false;
    state.projectSettingsDraft = '';
    state.projectSettingsCursor = 0;
    state.projectSettingsStatus = '';
    state.projectSettingsError = '';
    state.projectSettingsHint = label(host, 'agent.notice.projectSettingsHint', 'up/down move · enter edit · alt+enter newline · ctrl+s save · esc close');
    state.projectSettingsSaveAction = () => saveAgentConsoleProjectSettingsDialog(host);
    dismissBackgroundPanels(state, 'projectSettings');
    await reload(host);
}

export function closeAgentConsoleProjectSettingsDialog(host: { state: AgentConsoleSessionState }): void {
    const state = host.state;
    state.projectSettingsOpen = false;
    state.projectSettingsEditing = false;
    state.projectSettingsDraft = '';
    state.projectSettingsStatus = '';
    state.projectSettingsError = '';
    state.projectSettingsSaveAction = undefined;
    state.syncDerivedInputFocus();
}

export function moveAgentConsoleProjectSettingsSelection(host: { state: AgentConsoleSessionState }, delta: number): void {
    const state = host.state;
    const count = state.projectSettingsRows.length;
    if (!count) {
        return;
    }
    state.projectSettingsIndex = (state.projectSettingsIndex + delta + count) % count;
}

export function beginAgentConsoleProjectSettingsEdit(host: { state: AgentConsoleSessionState }, value?: string): void {
    const state = host.state;
    const row = state.projectSettingsRows[state.projectSettingsIndex];
    if (!row) {
        return;
    }
    state.projectSettingsEditing = true;
    state.projectSettingsDraft = value !== undefined ? value : String(row.value || '');
    state.projectSettingsCursor = state.projectSettingsDraft.length;
    state.projectSettingsStatus = '';
}

function commitAgentConsoleProjectSettingsEdit(host: { state: AgentConsoleSessionState }): void {
    const state = host.state;
    const index = state.projectSettingsIndex;
    if (!state.projectSettingsEditing || !state.projectSettingsRows[index]) {
        return;
    }
    const draft = state.projectSettingsDraft;
    state.projectSettingsRows = state.projectSettingsRows.map((row, rowIndex) =>
        rowIndex === index ? { ...row, value: draft } : row
    );
    state.projectSettingsEditing = false;
    state.projectSettingsDraft = '';
    state.projectSettingsCursor = 0;
    state.projectSettingsStatus = '';
}

export function selectAgentConsoleProjectSettingsRow(host: { state: AgentConsoleSessionState }, index: number): void {
    const state = host.state;
    if (index < 0 || index >= state.projectSettingsRows.length || index === state.projectSettingsIndex) {
        return;
    }
    commitAgentConsoleProjectSettingsEdit(host);
    state.projectSettingsIndex = index;
}

export async function saveAgentConsoleProjectSettingsDialog(host: AgentConsoleProjectSettingsDialogHost): Promise<void> {
    const state = host.state;
    if (!host.appRpc || state.projectSettingsBusy) {
        return;
    }
    state.projectSettingsBusy = true;
    state.projectSettingsError = '';
    state.projectSettingsStatus = '';
    try {
        const metadata = await saveAgentConsoleProjectSettings(
            host.appRpc,
            valuesFromRows(state),
            host.workspace || undefined,
            host.rpcRequestContext
        );
        renderRows(host, readAgentConsoleProjectSettingsValues(metadata));
        state.projectSettingsStatus = label(host, 'agent.web.saved', 'Saved');
    } catch (error) {
        state.projectSettingsError = error instanceof Error ? error.message : String(error);
    } finally {
        state.projectSettingsBusy = false;
        state.syncDerivedInputFocus();
    }
}

function insertDraft(state: AgentConsoleSessionState, text: string): void {
    const draft = String(state.projectSettingsDraft || '');
    const cursor = Math.max(0, Math.min(state.projectSettingsCursor, draft.length));
    state.projectSettingsDraft = `${draft.slice(0, cursor)}${text}${draft.slice(cursor)}`;
    state.projectSettingsCursor = cursor + text.length;
}

function deleteDraftBeforeCursor(state: AgentConsoleSessionState): void {
    const draft = String(state.projectSettingsDraft || '');
    const cursor = Math.max(0, Math.min(state.projectSettingsCursor, draft.length));
    if (cursor <= 0) {
        return;
    }
    state.projectSettingsDraft = `${draft.slice(0, cursor - 1)}${draft.slice(cursor)}`;
    state.projectSettingsCursor = cursor - 1;
}

function deleteDraftAtCursor(state: AgentConsoleSessionState): void {
    const draft = String(state.projectSettingsDraft || '');
    const cursor = Math.max(0, Math.min(state.projectSettingsCursor, draft.length));
    if (cursor >= draft.length) {
        return;
    }
    state.projectSettingsDraft = `${draft.slice(0, cursor)}${draft.slice(cursor + 1)}`;
}

/**
 * One decoded key while the dialog is open. Returns true so the composer and
 * transcript never see navigation/typing keys meant for the form.
 */
export async function handleAgentConsoleProjectSettingsKey(
    host: AgentConsoleProjectSettingsDialogHost,
    key: string,
    text?: string
): Promise<boolean> {
    const state = host.state;
    if (!state.projectSettingsOpen) {
        return false;
    }
    if (key === 'ctrl+s') {
        commitAgentConsoleProjectSettingsEdit(host);
        await saveAgentConsoleProjectSettingsDialog(host);
        return true;
    }
    if (key === 'ctrl+r') {
        commitAgentConsoleProjectSettingsEdit(host);
        await reload(host);
        return true;
    }
    if (state.projectSettingsEditing) {
        switch (key) {
            case 'escape':
                state.projectSettingsEditing = false;
                state.projectSettingsDraft = '';
                state.projectSettingsCursor = 0;
                return true;
            case 'return':
                commitAgentConsoleProjectSettingsEdit(host);
                return true;
            case 'newline':
                if (state.projectSettingsRows[state.projectSettingsIndex]?.id === 'startup') {
                    insertDraft(state, '\n');
                    return true;
                }
                commitAgentConsoleProjectSettingsEdit(host);
                return true;
            case 'tab':
                commitAgentConsoleProjectSettingsEdit(host);
                moveAgentConsoleProjectSettingsSelection(host, 1);
                beginAgentConsoleProjectSettingsEdit(host);
                return true;
            case 'left':
                state.projectSettingsCursor = Math.max(0, state.projectSettingsCursor - 1);
                return true;
            case 'right':
                state.projectSettingsCursor = Math.min(state.projectSettingsDraft.length, state.projectSettingsCursor + 1);
                return true;
            case 'home':
                state.projectSettingsCursor = 0;
                return true;
            case 'end':
                state.projectSettingsCursor = state.projectSettingsDraft.length;
                return true;
            case 'backspace':
                deleteDraftBeforeCursor(state);
                return true;
            case 'delete':
                deleteDraftAtCursor(state);
                return true;
            default:
                break;
        }
        const printable = (text || '').replace(/[\u0000-\u001f\u007f]/g, '');
        if (printable) {
            insertDraft(state, printable);
        }
        return true;
    }
    switch (key) {
        case 'escape':
            closeAgentConsoleProjectSettingsDialog(host);
            return true;
        case 'up':
            moveAgentConsoleProjectSettingsSelection(host, -1);
            return true;
        case 'down':
        case 'tab':
            moveAgentConsoleProjectSettingsSelection(host, 1);
            return true;
        case 'return':
            beginAgentConsoleProjectSettingsEdit(host);
            return true;
        default:
            break;
    }
    const printable = (text || '').replace(/[\u0000-\u001f\u007f]/g, '');
    if (printable) {
        beginAgentConsoleProjectSettingsEdit(host);
        insertDraft(state, printable);
        return true;
    }
    return true;
}
