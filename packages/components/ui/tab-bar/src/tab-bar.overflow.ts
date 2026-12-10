import type { TabBarComponent, TabItem } from './tab-bar';

/**
 * Fixed-position style for the tab overflow menu.
 *
 * The menu lives inside the horizontally scrolling strip in the template; a
 * viewport-fixed box keeps it from being clipped by the strip's overflow.
 * Terminal hosts (or jsdom without layout) return undefined and keep the CSS
 * fallback.
 */
export function positionTabOverflowMenu(strip: any, measure = false): Record<string, string> | undefined {
    const trigger = strip?.querySelector?.('.tab-overflow') as HTMLElement | undefined;
    const view = (trigger?.ownerDocument as { defaultView?: Window } | undefined)?.defaultView;
    const rect = trigger?.getBoundingClientRect?.();
    if (!view || !rect || (!rect.width && !rect.height)) {
        return undefined;
    }
    const menu = strip?.querySelector?.('.tab-overflow-menu') as HTMLElement | undefined;
    const menuRect = measure ? menu?.getBoundingClientRect?.() : undefined;
    const width = Number(menuRect?.width) || 240;
    const height = Number(menuRect?.height) || 0;
    const margin = 8;
    const innerWidth = Number(view.innerWidth) || width + margin * 2;
    const innerHeight = Number(view.innerHeight) || height + margin * 2;
    const left = Math.max(margin, Math.min(rect.right - width, innerWidth - width - margin));
    const below = rect.bottom + 4;
    const above = rect.top - height - 4;
    const top = height && below + height > innerHeight - margin && above >= margin ? above : below;
    return {
        position: 'fixed',
        left: `${Math.round(left)}px`,
        top: `${Math.round(top)}px`,
        right: 'auto',
        'max-height': `${Math.max(120, Math.round(innerHeight - top - margin))}px`,
        'z-index': '40'
    };
}


/** Prefix type-ahead for the overflow menu (500ms buffer). */
export function overflowTypeahead(host: TabBarComponent, event: any, items: TabItem[]): boolean {
    const key = String(event?.key || '');
    if (key.length !== 1 || event?.ctrlKey || event?.metaKey || event?.altKey) {
        return false;
    }
    const now = Date.now();
    const state = host as any;
    const typed = now - state.overflowTypeaheadAt > 500 ? key.toLocaleLowerCase() : state.overflowTypeaheadBuffer + key.toLocaleLowerCase();
    state.overflowTypeaheadBuffer = typed;
    state.overflowTypeaheadAt = now;
    const match = items.find(entry =>
        `${entry.label || ''} ${entry.id || ''}`.trim().toLocaleLowerCase().startsWith(typed));
    if (match) {
        event.preventDefault?.();
        (host as any).focusOverflowItem(host.overflowMenuItems.findIndex(entry => entry.id === match.id));
    }
    return true;
}


/** Keyboard handling for one overflow-menu item. */
export function onOverflowItemKeydown(host: TabBarComponent, event: any, item: TabItem): void {
    const key = String(event?.key || '');
    if (key === 'Escape') {
        event.preventDefault?.();
        (host as any).closeOverflowMenu();
        return;
    }
    if ((host as any).isActivationKey(event)) {
        event.preventDefault?.();
        (host as any).pickOverflow(item.id, event);
        return;
    }
    const items = host.overflowMenuItems.filter(entry => !entry.disabled);
    if (!items.length) {
        return;
    }
    if (overflowTypeahead(host, event, items)) {
        return;
    }
    if (key !== 'ArrowDown' && key !== 'ArrowUp' && key !== 'Home' && key !== 'End') {
        return;
    }
    event.preventDefault?.();
    const current = items.findIndex(entry => entry.id === item.id);
    const index = key === 'Home' ? 0
        : key === 'End' ? items.length - 1
            : ((current < 0 ? 0 : current) + (key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    (host as any).focusOverflowItem(host.overflowMenuItems.findIndex(entry => entry.id === items[index].id));
}
