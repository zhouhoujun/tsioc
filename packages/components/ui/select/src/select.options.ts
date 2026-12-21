import { clampSelectIndex, resolveSelectWindow } from '@tsdi/components/ui/common';
import type { SelectOption } from './select';

export interface SelectOptionView {
    index: number;
    label: string;
    value: string;
    description: string;
    group: string;
    showGroup: boolean;
    selected: boolean;
    disabled: boolean;
    className: string;
}

export function resolveSelectDisplayOptions(
    base: readonly SelectOption[],
    query: string,
    tags: boolean,
    filterSelected: boolean,
    values: readonly string[],
    filterOption?: ((option: SelectOption, query: string) => boolean) | false
): SelectOption[] {
    const text = String(query || '').trim().toLocaleLowerCase();
    const filtered = text && filterOption !== false
        ? base.filter(option => filterOption
            ? filterOption(option, String(query))
            : `${option.label} ${option.value}`.toLocaleLowerCase().includes(text))
        : base.slice();
    if (tags && text && !filtered.some(option => String(option.value) === String(query).trim())) {
        filtered.push({ label: `Add "${String(query).trim()}"`, value: String(query).trim() });
    }
    if (!filterSelected) {
        return filtered;
    }
    const selected = new Set((values || []).map(String));
    return filtered.filter(option => !selected.has(String(option.value)));
}

export function resolveSelectOptionViews(
    options: readonly SelectOption[],
    selectedIndex: number,
    visibleCount: number,
    values: readonly string[],
    multiple: boolean,
    disabledField: boolean,
    labelFor: (option: SelectOption) => string
): SelectOptionView[] {
    const active = clampSelectIndex(options.length, selectedIndex);
    const window = resolveSelectWindow(options.length, active, visibleCount || options.length || 1);
    const selectedValues = new Set((values || []).map(String));
    let previousGroup = '';
    return options
        .slice(window.start, window.start + window.count)
        .map((option, offset) => {
            const index = window.start + offset;
            const value = String(option?.value ?? '');
            const group = String(option?.group ?? '');
            const showGroup = !!group && group !== previousGroup;
            previousGroup = group;
            const selected = multiple ? selectedValues.has(value) : index === active;
            const disabled = option?.disabled === true || disabledField;
            return {
                index,
                label: labelFor(option),
                value,
                description: String((option as { description?: string })?.description ?? ''),
                group,
                showGroup,
                selected,
                disabled,
                className: [
                    'select-option',
                    selected ? 'is-selected' : '',
                    disabled ? 'is-disabled' : ''
                ].filter(Boolean).join(' ')
            };
        });
}
