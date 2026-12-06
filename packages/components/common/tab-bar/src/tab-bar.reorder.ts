import type { EventEmitter } from '@tsdi/components';
import type { TabItem } from './tab-bar';

export interface TabReorderHost {
    draggingId: string;
    items: TabItem[];
    reorderAction: EventEmitter<[string[], string, string]>;
    contextAction: EventEmitter<[string, Event]>;
}

export function startTabDrag(host: TabReorderHost, tab: TabItem, event?: any): void {
    if (!tab?.id) { return; }
    host.draggingId = tab.id;
    event?.dataTransfer?.setData?.('text/plain', tab.id);
}

export function dropTab(host: TabReorderHost, tab: TabItem, event?: any): void {
    event?.preventDefault?.();
    const source = host.draggingId;
    host.draggingId = '';
    if (!source || !tab?.id || source === tab.id || !host.reorderAction.observed) { return; }
    const ids = host.items.map(item => item.id);
    const from = ids.indexOf(source);
    const to = ids.indexOf(tab.id);
    if (from < 0 || to < 0) { return; }
    const [moved] = ids.splice(from, 1);
    ids.splice(to, 0, moved);
    host.reorderAction.emit([ids, source, tab.id]);
}

export function contextTab(host: TabReorderHost, tab: TabItem, event?: any): void {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    host.contextAction.emit([tab?.id || '', event]);
}
