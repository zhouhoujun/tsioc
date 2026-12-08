/**
 * Tracks template bindings that were deferred to a microtask so the host
 * element is already attached when the binding runs.
 *
 * Renderers that paint a whole frame (the console surface) must not paint
 * between those microtasks: a windowed `v-for` that expands schedules one
 * binding task per new view, and painting each partial wave re-lays out the
 * entire transcript. Waiting for the deferred work to settle keeps the frame
 * complete and collapses those waves into one paint.
 */
let pendingDeferredRenderWork = 0;
let idleCallbacks: Array<() => void> = [];

export function beginDeferredRenderWork(): void {
    pendingDeferredRenderWork += 1;
}

export function endDeferredRenderWork(): void {
    if (pendingDeferredRenderWork <= 0) {
        return;
    }
    pendingDeferredRenderWork -= 1;
    if (pendingDeferredRenderWork || !idleCallbacks.length) {
        return;
    }
    const callbacks = idleCallbacks;
    idleCallbacks = [];
    callbacks.forEach(callback => callback());
}

export function hasPendingDeferredRenderWork(): boolean {
    return pendingDeferredRenderWork > 0;
}

/** Run `callback` once the currently queued deferred bindings have applied. */
export function whenDeferredRenderIdle(callback: () => void): void {
    idleCallbacks.push(callback);
}
