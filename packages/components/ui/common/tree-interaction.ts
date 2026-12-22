/** Prefix buffer window shared by renderer-neutral trees and file trees. */
export const TREE_TYPEAHEAD_TIMEOUT = 700;

export interface TreeTypeaheadMatchOptions<T> {
    items: readonly T[];
    current: number;
    key: string;
    label: (item: T) => string;
    disabled?: (item: T) => boolean;
    now?: number;
    timeout?: number;
}

/**
 * WAI-ARIA tree type-ahead state machine.
 *
 * Printable keys accumulate into a short prefix buffer; repeated presses of
 * the same character cycle through matches, while a different character
 * extends the prefix and falls back to a fresh single-character search.
 */
export class TreeTypeahead {
    private buffer = '';
    private at = 0;

    reset(): void {
        this.buffer = '';
        this.at = 0;
    }

    resolve<T>(options: TreeTypeaheadMatchOptions<T>): T | undefined {
        const key = String(options.key || '');
        if (!key || !options.items.length) {
            return undefined;
        }
        const now = options.now ?? Date.now();
        if (now - this.at > (options.timeout ?? TREE_TYPEAHEAD_TIMEOUT)) {
            this.buffer = '';
        }
        this.at = now;
        const lower = key.toLocaleLowerCase();
        this.buffer = this.buffer && [...this.buffer].every(ch => ch === lower)
            ? lower
            : `${this.buffer}${lower}`;
        const find = (query: string): T | undefined => {
            for (let offset = 1; offset <= options.items.length; offset += 1) {
                const index = ((options.current + offset) % options.items.length + options.items.length) % options.items.length;
                const candidate = options.items[index];
                if (!candidate || options.disabled?.(candidate)) {
                    continue;
                }
                if (options.label(candidate).toLocaleLowerCase().startsWith(query)) {
                    return candidate;
                }
            }
            return undefined;
        };
        const match = find(this.buffer);
        if (match || this.buffer === lower) {
            return match;
        }
        this.buffer = lower;
        return find(lower);
    }
}
