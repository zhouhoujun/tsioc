import {
    formatSelectionOverflowLabel,
    resolveChipWindow,
    resolveSelectedChips,
    SelectionChip
} from '@tsdi/components/ui/common';
import type { SelectOption } from './select';

export interface SelectChipSource {
    values: string[];
    options: SelectOption[];
    sourceItems: SelectOption[];
    displayOptions: SelectOption[];
    maxTagCount?: number | 'responsive';
    responsiveTagCount: number;
    tagsExpanded: boolean;
    tagRender?: (chip: SelectionChip) => string;
    maxTagPlaceholder?: (omitted: SelectionChip[]) => string;
    showLessLabel: string;
}

export interface SelectChipModel {
    /** Every selected chip, in host value order. */
    all: SelectionChip[];
    /** Effective numeric limit (undefined = show all). */
    limit?: number;
    visible: SelectionChip[];
    omitted: SelectionChip[];
    overflow: string;
}

export function resolveSelectChipModel(source: SelectChipSource, cache: Map<string, string>): SelectChipModel {
    const all = resolveSelectedChips(
        source.values,
        [...(source.options || []), ...(source.sourceItems || []), ...(source.displayOptions || [])],
        cache
    );
    const limit = source.maxTagCount === 'responsive'
        ? Math.max(0, Math.floor(Number(source.responsiveTagCount) || 3))
        : source.maxTagCount;
    const window = resolveChipWindow(all, limit, source.tagsExpanded, source.responsiveTagCount);
    const overflow = source.tagsExpanded && limit !== undefined && all.length > limit
        ? source.showLessLabel
        : formatSelectionOverflowLabel(window.omitted, source.maxTagPlaceholder);
    return { all, limit, visible: window.visible, omitted: window.omitted, overflow };
}

export function selectTagLabel(chip: SelectionChip, renderer?: (chip: SelectionChip) => string): string {
    const custom = renderer?.(chip);
    return custom === undefined || custom === null || custom === '' ? chip.label : String(custom);
}

export function selectOptionLabel(option: SelectOption, renderer?: (option: SelectOption) => string): string {
    const custom = renderer?.(option);
    return custom === undefined || custom === null || custom === ''
        ? String(option?.label ?? option?.value ?? '')
        : String(custom);
}
