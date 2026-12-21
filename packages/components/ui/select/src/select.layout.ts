import { getDisplayWidth } from '@tsdi/components/ui/common';

/** Fit blocking menus to their widest title/option; suggestions stay full width. */
export function resolveSelectContentWidth(
    options: ReadonlyArray<{ label?: string; description?: string }>,
    title: string,
    hint: string,
    meta: string,
    maxWidth: number,
    minWidth: number
): number {
    const max = Math.max(8, Number(maxWidth) || 88);
    const min = Math.max(8, Math.min(max, Number(minWidth) || 28));
    const longest = Math.max(
        0,
        getDisplayWidth(String(title || '')),
        getDisplayWidth(String(hint || '')),
        getDisplayWidth(String(meta || '')),
        ...options.map((option, index) =>
            getDisplayWidth(`${index + 1}. ${option?.label ?? ''}`)
            + (option?.description ? 2 + getDisplayWidth(String(option.description)) : 0))
    );
    return Math.max(min, Math.min(max, longest + 12));
}
