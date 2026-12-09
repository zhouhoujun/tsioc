import type { AgentConsolePastedTextPart } from './AgentConsolePastedText';

/**
 * Composer text undo/redo for the TUI (OpenCode `input.undo` / `input.redo`).
 *
 * The browser textarea keeps its native undo stack, so this history is only
 * driven by terminal editing paths. Snapshots include the paste parts so
 * undoing a collapsed paste restores both the placeholder and its full text.
 */
export interface AgentConsoleInputUndoSnapshot {
    input: string;
    cursor: number;
    pastedTextParts: AgentConsolePastedTextPart[];
}

/** Structural view of the session state; the full state satisfies it. */
export interface AgentConsoleInputUndoHost {
    input: string;
    inputCursor?: number;
    pastedTextParts?: AgentConsolePastedTextPart[];
    inputUndoStack?: AgentConsoleInputUndoSnapshot[];
    inputRedoStack?: AgentConsoleInputUndoSnapshot[];
    setInput(value: string, cursor?: number): void;
}

const MAX_INPUT_UNDO = 100;

function snapshotInput(state: AgentConsoleInputUndoHost): AgentConsoleInputUndoSnapshot {
    return {
        input: String(state.input ?? ''),
        cursor: Number(state.inputCursor) || 0,
        pastedTextParts: (state.pastedTextParts || []).map(part => ({ ...part }))
    };
}

function sameSnapshot(left: AgentConsoleInputUndoSnapshot, right: AgentConsoleInputUndoSnapshot): boolean {
    if (left.input !== right.input || left.cursor !== right.cursor) {
        return false;
    }
    if (left.pastedTextParts.length !== right.pastedTextParts.length) {
        return false;
    }
    return left.pastedTextParts.every((part, index) => {
        const other = right.pastedTextParts[index];
        return part.placeholder === other.placeholder && part.text === other.text && part.start === other.start;
    });
}

/**
 * Capture the draft before an editing action. Consecutive captures of an
 * unchanged draft are ignored so a small paste falling back to the raw input
 * path does not create a no-op undo step.
 */
export function captureAgentConsoleInputUndo(state: AgentConsoleInputUndoHost): void {
    const snapshot = snapshotInput(state);
    const stack = state.inputUndoStack || [];
    const last = stack[stack.length - 1];
    if (last && sameSnapshot(last, snapshot)) {
        state.inputRedoStack = [];
        return;
    }
    state.inputUndoStack = [...stack, snapshot].slice(-MAX_INPUT_UNDO);
    state.inputRedoStack = [];
}

function applyInputUndoSnapshot(state: AgentConsoleInputUndoHost, snapshot: AgentConsoleInputUndoSnapshot): void {
    state.setInput(snapshot.input, snapshot.cursor);
    state.pastedTextParts = snapshot.pastedTextParts.map(part => ({ ...part }));
}

export function undoAgentConsoleInput(state: AgentConsoleInputUndoHost): boolean {
    const stack = state.inputUndoStack || [];
    const target = stack[stack.length - 1];
    if (!target) {
        return false;
    }
    const redo = state.inputRedoStack || [];
    state.inputRedoStack = [...redo, snapshotInput(state)].slice(-MAX_INPUT_UNDO);
    state.inputUndoStack = stack.slice(0, -1);
    applyInputUndoSnapshot(state, target);
    return true;
}

export function redoAgentConsoleInput(state: AgentConsoleInputUndoHost): boolean {
    const stack = state.inputRedoStack || [];
    const target = stack[stack.length - 1];
    if (!target) {
        return false;
    }
    const undo = state.inputUndoStack || [];
    state.inputUndoStack = [...undo, snapshotInput(state)].slice(-MAX_INPUT_UNDO);
    state.inputRedoStack = stack.slice(0, -1);
    applyInputUndoSnapshot(state, target);
    return true;
}

/** Drop history when the draft is consumed or a different tab takes over. */
export function clearAgentConsoleInputUndo(state: AgentConsoleInputUndoHost): void {
    if (state.inputUndoStack?.length) {
        state.inputUndoStack = [];
    }
    if (state.inputRedoStack?.length) {
        state.inputRedoStack = [];
    }
}

/** Modal hosts that own the keyboard instead of the composer. */
export interface AgentConsoleInputUndoKeyHost extends AgentConsoleInputUndoHost {
    settingsCenterOpen?: boolean;
    projectSettingsOpen?: boolean;
    inputLocked?: boolean;
    focusLayers?: { blocksComposerInput?(): boolean };
}

/**
 * Terminal chords for composer undo/redo. Ctrl+Z/Ctrl+Y are the portable
 * bytes; kitty CSI-u and xterm modifyOtherKeys additionally distinguish
 * Ctrl+Shift+Z as redo.
 */
function resolveInputUndoChord(raw: string): 'undo' | 'redo' | undefined {
    if (raw === '\u001a' || raw === '\u001b[27;5;122~' || raw === '\u001b[122;5u') {
        return 'undo';
    }
    if (raw === '\u0019' || raw === '\u001b[27;6;122~' || raw === '\u001b[122;6u') {
        return 'redo';
    }
    return undefined;
}

/** Handle a composer undo/redo chord; false lets the key follow normal routing. */
export function handleAgentConsoleInputUndoKey(state: AgentConsoleInputUndoKeyHost, raw: string): boolean {
    const action = resolveInputUndoChord(raw);
    if (!action || state.settingsCenterOpen || state.projectSettingsOpen || state.inputLocked) {
        return false;
    }
    if (state.focusLayers?.blocksComposerInput?.() === true) {
        return false;
    }
    return action === 'undo' ? undoAgentConsoleInput(state) : redoAgentConsoleInput(state);
}
