import type { SelectionCore } from '@tsdi/components/ui/common';
import type { SelectionChip } from '@tsdi/components/ui/common';
import type { SelectOption } from './select';

export interface SelectKeyboardHost {
    selection: SelectionCore;
    displayOptions: SelectOption[];
    activeIndex: number;
    visibleCount: number;
    multiple: boolean;
    query: string;
    selectedLabels: SelectionChip[];
    editable: boolean;
    disabled: boolean;
    searchable: boolean;
    selectionPolicy: { escape: boolean };
    setSelectedIndex(index: number): void;
    close(): void;
    choose(index: number, source: 'keyboard'): void;
    removeValue(value: string, event: any, source: 'keyboard'): void;
    typeahead(key: string): void;
}

/** Shared listbox keyboard contract for DOM and TUI select surfaces. */
export function handleSelectListboxKeydown(host: SelectKeyboardHost, event: any): void {
    const key = String(event?.key || '');
    if (key === 'Escape') {
        if (!host.selectionPolicy.escape) {
            return;
        }
        event.preventDefault?.();
        host.close();
        return;
    }
    if (host.disabled) {
        return;
    }
    if (key === 'Backspace' && host.multiple && !host.query && host.selectedLabels.length) {
        event.preventDefault?.();
        event.stopPropagation?.();
        host.removeValue(host.selectedLabels[host.selectedLabels.length - 1].value, event, 'keyboard');
        return;
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
        event.preventDefault?.();
        const next = host.selection.move(host.displayOptions, host.activeIndex, key === 'ArrowDown' ? 1 : -1);
        if (next >= 0) {
            host.setSelectedIndex(next);
        }
        return;
    }
    if (key === 'PageUp' || key === 'PageDown') {
        event.preventDefault?.();
        const page = Math.max(1, Number(host.visibleCount) || 10);
        const next = host.selection.page(
            host.displayOptions,
            host.activeIndex,
            key === 'PageDown' ? page : -page
        );
        if (next >= 0) {
            host.setSelectedIndex(next);
        }
        return;
    }
    if (key === 'Home' || key === 'End') {
        event.preventDefault?.();
        const next = key === 'Home'
            ? host.selection.first(host.displayOptions)
            : host.selection.last(host.displayOptions);
        if (next >= 0) {
            host.setSelectedIndex(next);
        }
        return;
    }
    if (key === 'Enter' || key === ' ' || key === 'Spacebar') {
        if (!host.editable) {
            return;
        }
        event.preventDefault?.();
        host.choose(host.activeIndex, 'keyboard');
        return;
    }
    if (!host.searchable && key.length === 1 && !event?.ctrlKey && !event?.metaKey && !event?.altKey) {
        host.typeahead(key);
    }
}

/** Type-ahead over enabled option labels; returns the next index and buffer. */
export function typeaheadSelect(
    options: readonly SelectOption[],
    activeIndex: number,
    buffer: string,
    at: number,
    key: string,
    now = Date.now()
): { index: number; buffer: string; at: number } {
    const nextBuffer = now - at > 700 ? key.toLocaleLowerCase() : `${buffer}${key.toLocaleLowerCase()}`;
    const query = nextBuffer;
    for (let offset = 1; offset <= options.length; offset++) {
        const index = ((activeIndex + offset) % options.length + options.length) % options.length;
        const option = options[index];
        if (option && !option.disabled && String(option.label ?? '').toLocaleLowerCase().startsWith(query)) {
            return { index, buffer: nextBuffer, at: now };
        }
    }
    return { index: -1, buffer: nextBuffer, at: now };
}

export interface SelectChipKeyboardHost {
    selectRoot?: { nativeElement?: HTMLElement };
    removeValue(value: string, event: any, source: 'keyboard'): void;
    removeValueKeydown(value: string, event: any): void;
}

/** Chip-level Delete/Backspace removal and Left/Right focus movement. */
export function handleSelectChipKeydown(host: SelectChipKeyboardHost, value: string, event: any): void {
    const key = String(event?.key || '');
    if (key === 'Delete' || key === 'Backspace') {
        event.preventDefault?.();
        event.stopPropagation?.();
        host.removeValue(value, event, 'keyboard');
        return;
    }
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
        focusSelectChipRemove(host.selectRoot?.nativeElement, value, key === 'ArrowRight' ? 1 : -1, event);
        return;
    }
    host.removeValueKeydown(value, event);
}

export function focusSelectChipRemove(root: HTMLElement | undefined, value: string, delta: number, event: any): void {
    const buttons = Array.from(root?.querySelectorAll?.('.select-value-remove') || []) as HTMLElement[];
    if (!buttons.length) {
        return;
    }
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const current = buttons.findIndex(button => String(button.getAttribute?.('data-value') ?? '') === String(value));
    const index = current < 0 ? 0 : Math.max(0, Math.min(buttons.length - 1, current + delta));
    buttons[index]?.focus?.();
}
