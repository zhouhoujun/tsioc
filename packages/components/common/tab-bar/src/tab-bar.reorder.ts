import type { TabBarComponent, TabBarSource, TabItem } from './tab-bar';

export function reorderTab(host: TabBarComponent, source: TabBarSource | undefined, id: string, targetId: string): boolean {
    if (!source?.reorder && !host.reorderAction.observed) { return false; }
    const items = host.hostWindowed && host.overflowMenuItems.length ? host.overflowMenuItems : host.items;
    const order = moveTab(items, id, targetId);
    if (!order) { return false; }
    source?.reorder?.(order, id, targetId);
    host.reorderAction.emit([order, id, targetId]);
    return true;
}

export function startTabDrag(host: TabBarComponent, tab: TabItem, event?: DragEvent): void {
    const target = event?.target as Element | undefined;
    if (!host.canDrag(tab) || target?.closest?.('[data-no-drag], input, textarea')) {
        event?.preventDefault();
        return;
    }
    host.draggingId = tab.id;
    if (event?.dataTransfer) {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', tab.id);
    }
}

function moveTab(items: TabItem[], id: string, targetId: string): string[] | undefined {
    const from = items.findIndex(item => item.id === id && !item.disabled);
    const to = items.findIndex(item => item.id === targetId && !item.disabled);
    if (from < 0 || to < 0 || from === to) {
        return undefined;
    }
    const order = items.map(item => item.id);
    order.splice(from, 1);
    order.splice(to, 0, id);
    return order;
}

export function updateTabDrag(host: TabBarComponent, tab: TabItem, event?: DragEvent): void {
    if (!host.draggingId || host.draggingId === tab.id || !host.canDrag(tab)) {
        return;
    }
    event?.preventDefault();
    if (event?.dataTransfer) {
        event.dataTransfer.dropEffect = 'move';
    }
    host.dropId = tab.id;
}

export function dropSide(host: TabBarComponent, tab: TabItem): string {
    if (host.dropId !== tab.id) { return ''; }
    const items = host.items;
    const from = items.findIndex(item => item.id === host.draggingId);
    return from < items.findIndex(item => item.id === tab.id) ? 'after' : 'before';
}

export function leaveTabDrag(host: TabBarComponent, tab: TabItem, event?: DragEvent): void {
    const related = event?.relatedTarget as Node | null;
    if (host.dropId === tab.id && !(related?.nodeType && (event?.currentTarget as Element)?.contains?.(related))) {
        host.dropId = '';
    }
}

export function contextTab(host: TabBarComponent, tab: TabItem, event?: any): void {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    host.contextAction.emit([tab?.id || '', event]);
}
