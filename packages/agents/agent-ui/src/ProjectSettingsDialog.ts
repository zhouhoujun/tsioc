import { formatUiLabel, formatUiNotice, type UiTranslator } from './agent-ui.i18n';
import { dismissBackgroundPanels } from './DialogExclusivity';
import {
    describeProjectSettings,
    loadProjectSettings,
    readProjectSettingsValues,
    saveProjectSettings,
    type ProjectSettingsRpc,
    type ProjectSettingsValues
} from './ProjectSettings';
import type { AgentSessionState } from './AgentSessionState';

/**
 * Terminal project settings dialog.
 *
 * The schema/load/save helpers are shared with the Web form; this controller
 * only owns the terminal interaction (row selection, inline edit, ctrl+s save),
 * so both hosts read and write exactly the same fields.
 */
export interface ProjectSettingsDialogHost {
    state: AgentSessionState;
    translator?: UiTranslator | null;
    appRpc?: ProjectSettingsRpc | null;
    workspace?: string;
    rpcRequestContext?: () => any;
    notify(message: string, duration?: number): void;
}

function label(host: ProjectSettingsDialogHost, key: string, fallback: string): string {
    return formatUiLabel(host.translator, key, fallback);
}

function valuesFromRows(state: AgentSessionState): ProjectSettingsValues {
    const values: ProjectSettingsValues = { name: '', color: '', icon: '', startup: '' };
    for (const row of state.projectSettingsRows || []) {
        values[row.id] = String(row.value || '');
    }
    return values;
}

function renderRows(host: ProjectSettingsDialogHost, values: ProjectSettingsValues): void {
    host.state.projectSettingsRows = describeProjectSettings(
        values,
        (key, fallback) => label(host, key, fallback)
    );
}

async function reload(host: ProjectSettingsDialogHost): Promise<void> {
    const state = host.state;
    if (!host.appRpc) {
        return;
    }
    state.projectSettingsBusy = true;
    state.projectSettingsError = '';
    try {
        const snapshot = await loadProjectSettings(host.appRpc, host.workspace || undefined, host.rpcRequestContext);
        state.projectSettingsWorkspace = snapshot.workspace || state.projectSettingsWorkspace;
        renderRows(host, readProjectSettingsValues(snapshot.metadata));
        state.projectSettingsIndex = Math.max(0, Math.min(state.projectSettingsIndex, state.projectSettingsRows.length - 1));
    } catch (error) {
        state.projectSettingsError = error instanceof Error ? error.message : String(error);
    } finally {
        state.projectSettingsBusy = false;
        state.syncDerivedInputFocus();
    }
}

export async function openProjectSettingsDialog(host: ProjectSettingsDialogHost): Promise<void> {
    if (!host.appRpc) {
        host.notify(formatUiNotice(host.translator, 'projectInfoUnavailable'));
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
    state.projectSettingsSaveAction = () => saveProjectSettingsDialog(host);
    dismissBackgroundPanels(state, 'projectSettings');
    await reload(host);
}

export function closeProjectSettingsDialog(host: { state: AgentSessionState }): void {
    const state = host.state;
    state.projectSettingsOpen = false;
    state.projectSettingsEditing = false;
    state.projectSettingsDraft = '';
    state.projectSettingsStatus = '';
    state.projectSettingsError = '';
    state.projectSettingsSaveAction = undefined;
    state.syncDerivedInputFocus();
}

export function moveProjectSettingsSelection(host: { state: AgentSessionState }, delta: number): void {
    const state = host.state;
    const count = state.projectSettingsRows.length;
    if (!count) {
        return;
    }
    state.projectSettingsIndex = (state.projectSettingsIndex + delta + count) % count;
}

export function beginProjectSettingsEdit(host: { state: AgentSessionState }, value?: string): void {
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

function commitAgentProjectSettingsEdit(host: { state: AgentSessionState }): void {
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

export function selectProjectSettingsRow(host: { state: AgentSessionState }, index: number): void {
    const state = host.state;
    if (index < 0 || index >= state.projectSettingsRows.length || index === state.projectSettingsIndex) {
        return;
    }
    commitAgentProjectSettingsEdit(host);
    state.projectSettingsIndex = index;
}

export async function saveProjectSettingsDialog(host: ProjectSettingsDialogHost): Promise<void> {
    const state = host.state;
    if (!host.appRpc || state.projectSettingsBusy) {
        return;
    }
    state.projectSettingsBusy = true;
    state.projectSettingsError = '';
    state.projectSettingsStatus = '';
    try {
        const metadata = await saveProjectSettings(
            host.appRpc,
            valuesFromRows(state),
            host.workspace || undefined,
            host.rpcRequestContext
        );
        renderRows(host, readProjectSettingsValues(metadata));
        state.projectSettingsStatus = label(host, 'agent.web.saved', 'Saved');
    } catch (error) {
        state.projectSettingsError = error instanceof Error ? error.message : String(error);
    } finally {
        state.projectSettingsBusy = false;
        state.syncDerivedInputFocus();
    }
}

function insertDraft(state: AgentSessionState, text: string): void {
    const draft = String(state.projectSettingsDraft || '');
    const cursor = Math.max(0, Math.min(state.projectSettingsCursor, draft.length));
    state.projectSettingsDraft = `${draft.slice(0, cursor)}${text}${draft.slice(cursor)}`;
    state.projectSettingsCursor = cursor + text.length;
}

function deleteDraftBeforeCursor(state: AgentSessionState): void {
    const draft = String(state.projectSettingsDraft || '');
    const cursor = Math.max(0, Math.min(state.projectSettingsCursor, draft.length));
    if (cursor <= 0) {
        return;
    }
    state.projectSettingsDraft = `${draft.slice(0, cursor - 1)}${draft.slice(cursor)}`;
    state.projectSettingsCursor = cursor - 1;
}

function deleteDraftAtCursor(state: AgentSessionState): void {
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
export async function handleProjectSettingsKey(
    host: ProjectSettingsDialogHost,
    key: string,
    text?: string
): Promise<boolean> {
    const state = host.state;
    if (!state.projectSettingsOpen) {
        return false;
    }
    if (key === 'ctrl+s') {
        commitAgentProjectSettingsEdit(host);
        await saveProjectSettingsDialog(host);
        return true;
    }
    if (key === 'ctrl+r') {
        commitAgentProjectSettingsEdit(host);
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
                commitAgentProjectSettingsEdit(host);
                return true;
            case 'newline':
                if (state.projectSettingsRows[state.projectSettingsIndex]?.id === 'startup') {
                    insertDraft(state, '\n');
                    return true;
                }
                commitAgentProjectSettingsEdit(host);
                return true;
            case 'tab':
                commitAgentProjectSettingsEdit(host);
                moveProjectSettingsSelection(host, 1);
                beginProjectSettingsEdit(host);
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
            closeProjectSettingsDialog(host);
            return true;
        case 'up':
            moveProjectSettingsSelection(host, -1);
            return true;
        case 'down':
        case 'tab':
            moveProjectSettingsSelection(host, 1);
            return true;
        case 'return':
            beginProjectSettingsEdit(host);
            return true;
        default:
            break;
    }
    const printable = (text || '').replace(/[\u0000-\u001f\u007f]/g, '');
    if (printable) {
        beginProjectSettingsEdit(host);
        insertDraft(state, printable);
        return true;
    }
    return true;
}
