/**
 * Subscribe to console surface size changes while suppressing reflow work
 * during a workbench splitter drag. The observer/reflow resumes once the drag
 * releases, via the `agent-web-workbench-resize-end` document event.
 */
export function subscribeConsoleSurfaceResize(
    doc: Document,
    mount: HTMLElement,
    resolveMessagesPanel: () => HTMLElement | null,
    listener: () => void
): () => void {
    const view = doc.defaultView as (Window & typeof globalThis) | null | undefined;
    const Observer = (view as { ResizeObserver?: typeof ResizeObserver } | null | undefined)?.ResizeObserver;
    const resizing = (): boolean =>
        !!((mount.closest?.('.agent-web-surface') as HTMLElement | null)?.classList?.contains('is-workbench-resizing'));
    let deferred = false;
    const flush = (): void => {
        if (!deferred) {
            return;
        }
        deferred = false;
        listener();
    };
    if (!Observer) {
        const onWindowResize = (): void => {
            if (resizing()) {
                deferred = true;
                return;
            }
            listener();
        };
        view?.addEventListener?.('resize', onWindowResize);
        doc.addEventListener?.('agent-web-workbench-resize-end', flush);
        return () => {
            view?.removeEventListener?.('resize', onWindowResize);
            doc.removeEventListener?.('agent-web-workbench-resize-end', flush);
        };
    }
    const observer = new Observer(() => {
        if (resizing()) {
            deferred = true;
            return;
        }
        deferred = false;
        listener();
    });
    observer.observe(resolveMessagesPanel() ?? mount);
    doc.addEventListener?.('agent-web-workbench-resize-end', flush);
    return () => {
        observer.disconnect();
        doc.removeEventListener?.('agent-web-workbench-resize-end', flush);
    };
}
