export interface TreeHighlightPart {
    text: string;
    match: boolean;
}

/**
 * Split a label into matched/unmatched runs for filter highlighting.
 *
 * Matching is case-insensitive and keeps the original label text. An empty
 * query returns a single unmatched run so callers can render the label without
 * a separate branch.
 */
export function splitTreeHighlight(label: string, query: string): TreeHighlightPart[] {
    const text = String(label ?? '');
    const needle = String(query ?? '').trim().toLocaleLowerCase();
    if (!text) {
        return [];
    }
    if (!needle) {
        return [{ text, match: false }];
    }
    const haystack = text.toLocaleLowerCase();
    const parts: TreeHighlightPart[] = [];
    let start = 0;
    let found = haystack.indexOf(needle, start);
    while (found !== -1) {
        if (found > start) {
            parts.push({ text: text.slice(start, found), match: false });
        }
        parts.push({ text: text.slice(found, found + needle.length), match: true });
        start = found + needle.length;
        found = haystack.indexOf(needle, start);
    }
    if (start < text.length) {
        parts.push({ text: text.slice(start), match: false });
    }
    return parts;
}
