import { formatAgentUiLabel } from './agent-ui.i18n';

/**
 * A large pasted run kept out of the composer draft. The draft shows the
 * placeholder inline (OpenCode-style) and the full text is substituted when
 * the prompt is sent, so a 400-line paste neither floods the composer nor
 * loses its content.
 */
export interface AgentConsolePastedTextPart {
    /** Inline placeholder inserted into the draft. */
    placeholder: string;
    /** Full pasted text substituted for the placeholder on submit. */
    text: string;
    /** Draft offset at insertion time; orders duplicates by text position. */
    start: number;
}

/**
 * Large-paste compression (OpenCode composer parity).
 *
 * A multi-line or long pasted run is kept out of the draft as an inline
 * placeholder such as `[Pasted ~42 lines]`; the full text is substituted when
 * the prompt is sent. Small pastes still land verbatim, so editing them in
 * place keeps working.
 */
export const AGENT_CONSOLE_PASTE_MIN_LINES = 3;
export const AGENT_CONSOLE_PASTE_MIN_CHARS = 150;

export interface AgentConsolePasteInsertion {
    /** Offset in the previous draft where the new text starts. */
    start: number;
    /** Characters the input event replaced at `start` (0 for a plain paste). */
    removed: number;
    /** Inserted text as reported by the input event. */
    text: string;
}

/**
 * Structural host shared by the full session state and the narrower input
 * controller facades (both pass a subset of the same object).
 */
export interface AgentConsolePastedTextHost {
    input: string;
    inputCursor?: number;
    pastedTextParts?: AgentConsolePastedTextPart[];
    pendingQuestion?: unknown;
    projectSettingsOpen?: boolean;
    settingsCenterOpen?: boolean;
    focusLayers?: { blocksComposerInput?(): boolean; isAnyFocusActive?(): boolean };
    translator?: { translate(key: string, params?: any): string | undefined } | null;
    setInput(value: string, cursor?: number): void;
    inputHistoryController?: { resetNavigation?(): void; push?(value: string): void } | null;
}

/** Normalize clipboard line endings before deciding whether to compress. */
export function normalizeAgentPastedText(text: string): string {
    return String(text ?? '').replace(/\r\n?/g, '\n');
}

export function agentPastedTextLineCount(text: string): number {
    return (String(text ?? '').match(/\n/g)?.length ?? 0) + 1;
}

/** `lineCount >= 3 || length > 150`, matching the OpenCode composer default. */
export function shouldCompressAgentConsolePaste(text: string): boolean {
    const normalized = normalizeAgentPastedText(text);
    if (!normalized.trim()) {
        return false;
    }
    return agentPastedTextLineCount(normalized) >= AGENT_CONSOLE_PASTE_MIN_LINES
        || normalized.length > AGENT_CONSOLE_PASTE_MIN_CHARS;
}

/**
 * Large pastes only collapse in the plain composer. Pending-question answers
 * and host overlays own the draft for a different payload, so their paste must
 * stay verbatim.
 */
export function canCompressAgentConsolePaste(state: AgentConsolePastedTextHost): boolean {
    if (state.pendingQuestion || state.projectSettingsOpen || state.settingsCenterOpen) {
        return false;
    }
    return state.focusLayers?.blocksComposerInput?.() !== true;
}

export function formatAgentConsolePastePlaceholder(state: AgentConsolePastedTextHost, text: string): string {
    const lineCount = agentPastedTextLineCount(normalizeAgentPastedText(text));
    return formatAgentUiLabel(
        state.translator,
        'agent.message.pastedText',
        `[Pasted ~${lineCount} lines]`,
        { lineCount }
    );
}

/**
 * Diff an input event so a paste can be detected without intercepting the
 * browser `paste` event (which would also swallow file pastes). Only insertions
 * are reported; deletions return `undefined`.
 */
export function detectAgentConsolePasteInsertion(before: string, after: string): AgentConsolePasteInsertion | undefined {
    if (after === before) {
        return undefined;
    }
    const previous = String(before ?? '');
    const next = String(after ?? '');
    const max = Math.min(previous.length, next.length);
    let prefix = 0;
    while (prefix < max && previous[prefix] === next[prefix]) {
        prefix += 1;
    }
    let suffix = 0;
    while (suffix < max - prefix && previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]) {
        suffix += 1;
    }
    const text = next.slice(prefix, next.length - suffix);
    if (!text) {
        return undefined;
    }
    return { start: prefix, removed: previous.length - prefix - suffix, text };
}

/**
 * OpenCode expands an existing collapsed paste when the same clipboard text is
 * pasted again at the placeholder's trailing space. Return true when that
 * happened so the caller does not create a second placeholder.
 */
function expandAdjacentAgentConsolePaste(
    state: AgentConsolePastedTextHost,
    beforeValue: string,
    start: number,
    text: string
): boolean {
    const parts = state.pastedTextParts || [];
    for (let index = parts.length - 1; index >= 0; index -= 1) {
        const part = parts[index];
        if (!part?.placeholder || part.text !== text) {
            continue;
        }
        let occurrence = beforeValue.lastIndexOf(part.placeholder, start);
        while (occurrence >= 0) {
            const end = occurrence + part.placeholder.length;
            if (end === start || end + 1 === start) {
                const next = `${beforeValue.slice(0, occurrence)}${text}${beforeValue.slice(end)}`;
                state.pastedTextParts = parts.filter((_, partIndex) => partIndex !== index);
                state.setInput(next, occurrence + text.length);
                state.inputHistoryController?.resetNavigation?.();
                return true;
            }
            occurrence = beforeValue.lastIndexOf(part.placeholder, occurrence - 1);
        }
    }
    return false;
}

/**
 * Replace the inserted run with a placeholder and remember the full text.
 * Returns false when the run is small enough to stay inline.
 */
export function compressAgentConsolePasteInput(
    state: AgentConsolePastedTextHost,
    beforeValue: string,
    insertion: AgentConsolePasteInsertion
): boolean {
    const text = normalizeAgentPastedText(insertion.text);
    // Slash/bang drafts are commands, not prompt content: keep them literal so
    // the composer can still echo the exact input when a command is rejected.
    const head = text.trimStart();
    if (!head || head.startsWith('/') || head.startsWith('!') || !shouldCompressAgentConsolePaste(text)) {
        return false;
    }
    const start = Math.max(0, Math.min(beforeValue.length, insertion.start));
    if (insertion.removed === 0 && expandAdjacentAgentConsolePaste(state, beforeValue, start, text)) {
        return true;
    }
    const placeholder = formatAgentConsolePastePlaceholder(state, text);
    const removed = Math.max(0, insertion.removed);
    const next = `${beforeValue.slice(0, start)}${placeholder} ${beforeValue.slice(start + removed)}`;
    const delta = placeholder.length + 1 - removed;
    const parts = (state.pastedTextParts || [])
        .filter(part => part.placeholder && next.includes(part.placeholder))
        .map(part => part.start >= start ? { ...part, start: Math.max(0, part.start + delta) } : part);
    parts.push({ placeholder, text, start });
    state.pastedTextParts = parts;
    state.setInput(next, start + placeholder.length + 1);
    state.inputHistoryController?.resetNavigation?.();
    return true;
}

/** Insert a terminal paste at the composer cursor, collapsing large runs. */
export function insertAgentConsolePastedText(state: AgentConsolePastedTextHost, raw: string): boolean {
    const before = String(state.input ?? '');
    const cursor = Math.max(0, Math.min(before.length, Number(state.inputCursor) || 0));
    return compressAgentConsolePasteInput(state, before, { start: cursor, removed: 0, text: raw });
}

/**
 * Apply one composer `input` event: detect an inserted run from the textarea
 * diff, collapse a large paste, otherwise forward the value verbatim. `sync`
 * re-renders the textarea after a placeholder replaces the pasted text.
 */
export function applyAgentConsoleComposerInput(
    state: AgentConsolePastedTextHost | null | undefined,
    target: { value?: string; selectionStart?: number } | null | undefined,
    sync: () => void
): boolean {
    const value = String(target?.value || '');
    const cursor = typeof target?.selectionStart === 'number' ? target.selectionStart : value.length;
    if (state && canCompressAgentConsolePaste(state)) {
        const insertion = detectAgentConsolePasteInsertion(state.input, value);
        if (insertion && compressAgentConsolePasteInput(state, state.input, insertion)) {
            sync();
            return true;
        }
    }
    state?.setInput(value, cursor);
    state?.inputHistoryController?.resetNavigation?.();
    return false;
}

/** Escape a literal placeholder for use in the expansion regexp. */
function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Substitute every placeholder with its pasted text. Duplicate placeholders
 * (same line count) are assigned in draft order using their insertion offsets,
 * so pasting the same-shaped snippet twice never swaps content.
 */
export function expandAgentConsolePastedText(
    input: string,
    parts: readonly AgentConsolePastedTextPart[]
): string {
    const text = String(input ?? '');
    if (!text || !parts?.length) {
        return text;
    }
    const queues = new Map<string, AgentConsolePastedTextPart[]>();
    for (const part of parts) {
        const placeholder = String(part?.placeholder || '');
        if (!placeholder || !text.includes(placeholder)) {
            continue;
        }
        const queue = queues.get(placeholder);
        if (queue) {
            queue.push(part);
        } else {
            queues.set(placeholder, [part]);
        }
    }
    if (!queues.size) {
        return text;
    }
    for (const queue of queues.values()) {
        queue.sort((left, right) => Number(left.start) - Number(right.start));
    }
    const placeholders = Array.from(queues.keys())
        .sort((left, right) => right.length - left.length)
        .map(escapeRegExp)
        .join('|');
    if (!placeholders) {
        return text;
    }
    const pattern = new RegExp(placeholders, 'g');
    return text.replace(pattern, match => {
        const queue = queues.get(match);
        const part = queue?.shift();
        return part ? String(part.text ?? '') : match;
    });
}

/** Expand the draft and drop the consumed parts at the moment it is sent. */
export function consumeAgentConsolePastedText(state: AgentConsolePastedTextHost, value: string): string {
    if (!state.pastedTextParts?.length) {
        return value;
    }
    const expanded = expandAgentConsolePastedText(value, state.pastedTextParts);
    state.pastedTextParts = [];
    return expanded;
}
