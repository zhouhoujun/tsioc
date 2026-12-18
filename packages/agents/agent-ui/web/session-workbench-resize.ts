import { unwrapReactive } from '@tsdi/components';
import type { AgentWebWorkbenchWidthKind } from '../web-console/ui-prefs';

export interface WorkbenchResizePreview {
    workspace: string;
    chatWidth?: number;
    explorerWidth?: number;
}

/**
 * Transient per-page width previews while dragging a splitter. Stored off the
 * reactive proxy graph so pointer frames can update CSS variables directly
 * without re-running template bindings.
 */
const workbenchResizePreviews = new WeakMap<object, WorkbenchResizePreview>();

function hostKey(host: object): object {
    return typeof host === 'object' ? unwrapReactive(host) as object : host;
}

export function getWorkbenchResizePreview(host: object): WorkbenchResizePreview | undefined {
    return workbenchResizePreviews.get(hostKey(host));
}

export function workbenchPreviewWidth(host: object, workspace: string, kind: AgentWebWorkbenchWidthKind, fallback: number): number {
    const preview = workbenchResizePreviews.get(hostKey(host));
    const value = preview?.workspace === workspace ? preview[kind] : undefined;
    return typeof value === 'number' ? value : fallback;
}

export function setWorkbenchResizeWidth(
    host: object,
    workspace: string,
    kind: AgentWebWorkbenchWidthKind,
    value: number
): WorkbenchResizePreview {
    const key = hostKey(host);
    const existing = workbenchResizePreviews.get(key);
    const base = existing?.workspace === workspace ? existing : { workspace };
    const next: WorkbenchResizePreview = { ...base, workspace, [kind]: value };
    workbenchResizePreviews.set(key, next);
    return next;
}

export function clearWorkbenchResizePreview(host: object): void {
    workbenchResizePreviews.delete(hostKey(host));
}

export interface WorkbenchResizeElements {
    view?: HTMLElement;
    surface?: HTMLElement | null;
}

export function resolveWorkbenchResizeElements(elementRef: any): WorkbenchResizeElements {
    const root = unwrapReactive(unwrapReactive(elementRef)?.nativeElement) as HTMLElement | undefined;
    const view = (root?.matches?.('.agent-web-session-view')
        ? root
        : root?.querySelector?.('.agent-web-session-view') as HTMLElement | undefined)
        || (root?.ownerDocument?.querySelector?.('.agent-web-session-view') as HTMLElement | undefined)
        || root;
    const surface = (root?.closest?.('.agent-web-surface')
        || root?.ownerDocument?.querySelector?.('.agent-web-surface')) as HTMLElement | null | undefined;
    return { view, surface };
}

export function applyWorkbenchResizeWidth(elementRef: any, kind: AgentWebWorkbenchWidthKind, value: number): void {
    const { view, surface } = resolveWorkbenchResizeElements(elementRef);
    const name = kind === 'chatWidth'
        ? '--agent-web-workbench-chat-width'
        : '--agent-web-workbench-explorer-width';
    const css = `${value}px`;
    view?.style?.setProperty(name, css);
    surface?.style?.setProperty(name, css);
}

/** Toggle the active drag class; returns true when a previous resize ended. */
export function setWorkbenchResizing(elementRef: any, resizing: boolean): boolean {
    const { view, surface } = resolveWorkbenchResizeElements(elementRef);
    const wasResizing = !!surface?.classList?.contains('is-workbench-resizing');
    if (resizing) {
        surface?.classList?.add('is-workbench-resizing');
        view?.classList?.add('is-workbench-resizing');
        return false;
    }
    surface?.classList?.remove('is-workbench-resizing');
    view?.classList?.remove('is-workbench-resizing');
    if (wasResizing) {
        const doc = surface?.ownerDocument;
        if (doc?.dispatchEvent) {
            const EventCtor = doc.defaultView?.Event || Event;
            doc.dispatchEvent(new EventCtor('agent-web-workbench-resize-end'));
        }
    }
    return wasResizing;
}
