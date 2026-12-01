export type SelectionValue = string;

export type SelectionChangeAction = 'select' | 'deselect' | 'remove' | 'clear' | 'set';
export type SelectionChangeSource = 'pointer' | 'keyboard' | 'programmatic';

export interface SelectionChip {
    value: SelectionValue;
    label: string;
}

export interface SelectionOptionLike {
    value: SelectionValue;
    label?: string;
}

export interface SelectionChangeOption {
    value: SelectionValue;
    label: string;
}

/** Unified change payload for select-like fields. */
export interface SelectionChange {
    values: SelectionValue[];
    options: SelectionChangeOption[];
    action: SelectionChangeAction;
    source: SelectionChangeSource;
}

export interface SelectionChipWindow {
    visible: SelectionChip[];
    omitted: SelectionChip[];
}

/** Normalize a scalar/array value into an ordered, de-duplicated string list. */
export function normalizeSelectionValues(
    values: readonly SelectionValue[] | SelectionValue | null | undefined
): SelectionValue[] {
    const list = Array.isArray(values) ? values : values == null || values === '' ? [] : [values];
    const seen = new Set<string>();
    const result: SelectionValue[] = [];
    list.forEach(value => {
        const key = String(value ?? '');
        if (!key || seen.has(key)) {
            return;
        }
        seen.add(key);
        result.push(key);
    });
    return result;
}

/** Toggle one value while preserving order (new values append). */
export function toggleSelectionValue(
    values: readonly SelectionValue[] | null | undefined,
    value: SelectionValue
): { values: SelectionValue[]; selected: boolean } {
    const key = String(value ?? '');
    const current = normalizeSelectionValues(values);
    const index = current.indexOf(key);
    if (index >= 0) {
        return { values: current.filter(item => item !== key), selected: false };
    }
    return { values: [...current, key], selected: true };
}

/**
 * Resolve chips from host values and the current option page. Missing options
 * (async filtering) fall back to the last-known label cache; tag options whose
 * label is `Add "…"` display their value instead.
 */
export function resolveSelectedChips(
    values: readonly SelectionValue[] | null | undefined,
    options: readonly SelectionOptionLike[] | null | undefined,
    cache: Map<string, string>
): SelectionChip[] {
    const selected = normalizeSelectionValues(values);
    if (!selected.length) {
        cache.clear();
        return [];
    }
    const labels = new Map<string, string>();
    (options || []).forEach(option => {
        if (!option) {
            return;
        }
        const key = String(option.value ?? '');
        if (!key) {
            return;
        }
        const raw = String(option.label ?? key);
        labels.set(key, /^Add ".*"$/.test(raw) ? key : raw);
    });
    labels.forEach((label, value) => cache.set(value, label));
    return selected.map(value => {
        const label = labels.get(value) || cache.get(value) || value;
        cache.set(value, label);
        return { value, label };
    });
}

/** Normalize `maxTagCount`; accepts numbers, numeric strings and `responsive`. */
export function normalizeMaxTagCount(value: unknown): number | 'responsive' | undefined {
    if (value === 'responsive') {
        return 'responsive';
    }
    const count = Math.floor(Number(value));
    return Number.isFinite(count) && count >= 0 ? count : undefined;
}

/** Split chips into visible/omitted around `maxTagCount`. */
export function resolveChipWindow(
    chips: readonly SelectionChip[],
    maxTagCount: number | 'responsive' | undefined,
    expanded = false,
    responsiveLimit = 3
): SelectionChipWindow {
    const list = Array.isArray(chips) ? chips.slice() : [];
    const limit = maxTagCount === 'responsive' ? Math.max(0, Math.floor(responsiveLimit) || 3) : maxTagCount;
    if (expanded || limit === undefined || list.length <= limit) {
        return { visible: list, omitted: [] };
    }
    const count = Math.max(0, Math.floor(limit) || 0);
    return {
        visible: list.slice(0, count),
        omitted: list.slice(count)
    };
}

export function formatSelectionOverflowLabel(
    omitted: readonly SelectionChip[],
    formatter?: (omitted: SelectionChip[]) => string
): string {
    if (!omitted.length) {
        return '';
    }
    const custom = formatter?.(omitted.slice());
    return custom === undefined || custom === null || custom === '' ? `+${omitted.length}` : String(custom);
}

export function createSelectionChange(
    values: readonly SelectionValue[] | null | undefined,
    options: readonly SelectionOptionLike[] | null | undefined,
    action: SelectionChangeAction,
    source: SelectionChangeSource
): SelectionChange {
    const normalized = normalizeSelectionValues(values);
    const labels = new Map<string, string>();
    (options || []).forEach(option => {
        if (option) {
            labels.set(String(option.value ?? ''), String(option.label ?? option.value ?? ''));
        }
    });
    return {
        values: normalized,
        options: normalized.map(value => ({ value, label: labels.get(value) || value })),
        action,
        source
    };
}
