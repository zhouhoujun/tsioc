import type { AnimationClock } from '@tsdi/components';
import { ClockExpiry } from '@tsdi/components/ui/clock-expiry';
import { ToastService } from '@tsdi/components/ui/toast';
import { AgentConsoleNoticeExpiry } from './AgentConsoleNoticeExpiry';
import type { AgentConsoleSessionState } from './AgentConsoleSessionState';

/**
 * Host surface the toast/notice helpers need. Call them with the component
 * proxy (`this` from a lifecycle hook or method), never the raw constructor
 * instance: raw state writes bypass the reactive proxy.
 */
export interface AgentConsoleToastHost {
    /** Resolved at call time so a rebound proxy state is honoured. */
    getState(): AgentConsoleSessionState;
    toastService?: ToastService | null;
    toastUnsubscribe?: () => void;
    noticeExpiry?: AgentConsoleNoticeExpiry;
    animationClock?: AnimationClock | null;
}

/** Alerts (multi-line notices) close themselves unless the host timed them. */
export const NOTICE_OVERLAY_AUTO_CLOSE_MS = 20_000;

/**
 * Overlay auto-close rides on the same shared animation clock as toasts and
 * notices, so business code owns no timer. The record remembers which overlay
 * was opened: a newer panel must survive and a manual close must not be
 * overridden by a stale deadline.
 */
interface NoticeOverlayExpiry {
    expiry: ClockExpiry;
    opened: unknown;
    clock?: AnimationClock | null;
}

const overlayExpiries = new WeakMap<object, NoticeOverlayExpiry>();

function overlayExpiryFor(host: AgentConsoleToastHost): NoticeOverlayExpiry {
    const clock = host.animationClock ?? null;
    const existing = overlayExpiries.get(host);
    if (existing && existing.clock === clock) {
        return existing;
    }
    existing?.expiry.cancel();
    const created: NoticeOverlayExpiry = { expiry: undefined as unknown as ClockExpiry, opened: undefined, clock };
    created.expiry = new ClockExpiry(() => {
        const opened = created.opened;
        created.opened = undefined;
        // Only close the alert we opened; a newer panel must survive.
        const state = host.getState();
        if (opened && state.textOverlay === opened) {
            state.closeTextOverlay();
        }
    }, clock);
    overlayExpiries.set(host, created);
    return created;
}

function scheduleOverlayAutoClose(host: AgentConsoleToastHost, state: AgentConsoleSessionState, ms: number): void {
    const record = overlayExpiryFor(host);
    record.opened = state.textOverlay;
    record.expiry.schedule(Math.max(1, ms));
}

/** Keep a queue even when the host did not provide one (tests, standalone). */
export function ensureConsoleToasts(host: AgentConsoleToastHost): void {
    // Auto-dismiss rides on the renderer's shared clock; the service must not
    // schedule its own timer (TUI and browser both provide an AnimationClock).
    host.toastService = host.toastService || new ToastService(host.animationClock ?? undefined);
}

export function bindConsoleToasts(host: AgentConsoleToastHost): void {
    if (host.toastUnsubscribe) {
        return;
    }
    host.toastUnsubscribe = host.toastService?.subscribe(entries => {
        host.getState().setToasts(entries);
        if (!entries.length) {
            host.getState().setNotice('');
        }
    });
}

export function disposeConsoleToasts(host: AgentConsoleToastHost): void {
    const record = overlayExpiries.get(host);
    if (record) {
        record.expiry.cancel();
        record.opened = undefined;
        overlayExpiries.delete(host);
    }
    host.toastUnsubscribe?.();
    host.toastUnsubscribe = undefined;
    host.toastService?.clear();
    host.getState().setToasts([]);
}

export function dismissConsoleToast(host: AgentConsoleToastHost, id: string): void {
    host.toastService?.dismiss(id);
    host.getState().setToasts(host.toastService?.current || []);
}

/**
 * Route a console notice. Transient confirmations (copy, model switch,
 * reasoning effort) go to the toast strip so they stay out of the transcript
 * and status stream while auto-dismissing and staying closable; persistent
 * notices keep the status line; long output keeps the scrollable overlay.
 */
export function notifyConsole(
    host: AgentConsoleToastHost,
    message: string,
    duration: number | undefined,
    overlayTitle: () => string
): void {
    const lines = String(message || '').split('\n').filter(line => line.trim().length);
    if (lines.length <= 3) {
        // Short prompt-level feedback always belongs to the shared toast queue.
        // Keep the notice projection for non-TUI hosts and accessibility, but
        // the TUI status rail hides it while a toast is visible.
        const ms = Number(duration) > 0 ? Number(duration) : 4000;
        host.toastService?.show(message, { durationMs: ms });
        host.getState().setToasts(host.toastService?.current || []);
        if (!(Number(duration) > 0)) {
            // Keep the notice projection for persistent callers/tests; the TUI
            // hides it while the toast is visible.
            host.getState().setNotice(message);
            host.noticeExpiry ??= new AgentConsoleNoticeExpiry(() => host.getState().setNotice(''), host.animationClock);
            host.noticeExpiry.schedule(ms);
        }
        return;
    }
    host.getState().setNotice(message);
    host.noticeExpiry ??= new AgentConsoleNoticeExpiry(() => host.getState().setNotice(''), host.animationClock);
    host.noticeExpiry.schedule(duration);
    host.getState().openTextOverlay(overlayTitle(), lines);
    scheduleOverlayAutoClose(host, host.getState(), Number(duration) > 0 ? Number(duration) : NOTICE_OVERLAY_AUTO_CLOSE_MS);
}
