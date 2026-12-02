/**
 * Dismissal wiring for the built-in tab context menu.
 *
 * The menu stays mounted (`v-show`) so both renderers can animate/reuse it;
 * pressing outside it or Escape must still close it. Returns the unsubscribe
 * function so the strip can release listeners on close and on destroy.
 */
export function bindTabContextDismiss(
    host: { ownerDocument?: Document; querySelector?: (selector: string) => unknown } | undefined,
    isOpen: () => boolean,
    close: () => void
): () => void {
    const doc = host?.ownerDocument;
    if (!host || typeof doc?.addEventListener !== 'function') {
        return () => undefined;
    }
    const pointer = (event: any) => {
        if (!isOpen()) {
            return;
        }
        const menu = host.querySelector?.('.tab-context-menu') as { contains?: (target: any) => boolean } | null | undefined;
        const target = event?.target;
        if (menu && (menu === target || menu.contains?.(target))) {
            return;
        }
        close();
    };
    const keydown = (event: any) => {
        if (isOpen() && String(event?.key || '') === 'Escape') {
            close();
        }
    };
    doc.addEventListener('mousedown', pointer, true);
    doc.addEventListener('keydown', keydown, true);
    return () => {
        doc.removeEventListener?.('mousedown', pointer, true);
        doc.removeEventListener?.('keydown', keydown, true);
    };
}
