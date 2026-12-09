/**
 * Renderer-neutral helpers for compressing large pasted text in a composer.
 *
 * A multi-line or long run is represented inline by a placeholder such as
 * `[Pasted ~42 lines]`; the original text is substituted when the prompt is
 * sent. Widgets/hosts own rendering and submit wiring.
 */
export interface PastedTextPart {
    /** Inline placeholder inserted into the draft. */
    placeholder: string;
    /** Full pasted text substituted for the placeholder on submit. */
    text: string;
    /** Draft offset at insertion time; orders duplicates by text position. */
    start: number;
}

export const PASTE_MIN_LINES = 3;
export const PASTE_MIN_CHARS = 150;

export interface PasteInsertion {
    /** Offset in the previous draft where the new text starts. */
    start: number;
    /** Characters the input event replaced at `start` (0 for a plain paste). */
    removed: number;
    /** Inserted text as reported by the input event. */
    text: string;
}

/** Normalize clipboard line endings before deciding whether to compress. */
export function normalizePastedText(text: string): string {
    return String(text ?? '').replace(/\r\n?/g, '\n');
}

export function pastedTextLineCount(text: string): number {
    return (String(text ?? '').match(/\n/g)?.length ?? 0) + 1;
}

/** `lineCount >= 3 || length > 150`, matching the OpenCode composer default. */
export function shouldCompressPastedText(text: string): boolean {
    const normalized = normalizePastedText(text);
    if (!normalized.trim()) {
        return false;
    }
    return pastedTextLineCount(normalized) >= PASTE_MIN_LINES
        || normalized.length > PASTE_MIN_CHARS;
}

/**
 * Diff an input event so a paste can be detected without intercepting the
 * browser `paste` event (which would also swallow file pastes). Only insertions
 * are reported; deletions return `undefined`.
 */
export function detectPasteInsertion(before: string, after: string): PasteInsertion | undefined {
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

/** Escape a literal placeholder for use in the expansion regexp. */
function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Substitute every placeholder with its pasted text. Duplicate placeholders
 * (same line count) are assigned in draft order using their insertion offsets,
 * so pasting the same-shaped snippet twice never swaps content.
 */
export function expandPastedTextPlaceholders(
    input: string,
    parts: readonly PastedTextPart[]
): string {
    const text = String(input ?? '');
    if (!text || !parts?.length) {
        return text;
    }
    const queues = new Map<string, PastedTextPart[]>();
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
