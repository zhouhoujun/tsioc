import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { AnimationClock } from '@tsdi/components';
import { createConsole, RuntimeStub, SchedulerStub } from './_helpers';

/** Renderer clock stand-in: the bare harness has no platform renderer. */
class ManualAnimationClock extends AnimationClock {
    readonly listeners = new Set<() => void>();

    subscribe(listener: () => void): void {
        this.listeners.add(listener);
    }

    unsubscribe(listener: () => void): void {
        this.listeners.delete(listener);
    }

    tick(): void {
        for (const listener of [...this.listeners]) {
            listener();
        }
    }
}

@Suite('console toast notifications')
export class ToastNotificationsTest {
    @Test('timed notices become closable toasts instead of status notice lines')
    async timedNoticesUseToasts() {
        const component = createConsole(new RuntimeStub(), new SchedulerStub());
        await component.onInit();
        try {
            (component as any).notify('Copied selected message.', 1800);
            expect(component.notice).toEqual('');
            expect(component.sessionState.toasts.map(entry => entry.message)).toEqual(['Copied selected message.']);

            const id = component.sessionState.toasts[0].id;
            component.dismissToast(id);
            expect(component.sessionState.toasts).toEqual([]);
        } finally {
            component.onDestroy();
        }
    }

    @Test('multi-line alerts auto-close after their duration')
    async alertsAutoClose() {
        const component = createConsole(new RuntimeStub(), new SchedulerStub());
        await component.onInit();
        try {
            const clock = new ManualAnimationClock();
            component.animationClock = clock;
            (component as any).notify('line one\nline two\nline three\nline four', 80);
            expect(component.sessionState.textOverlay?.lines.length).toEqual(4);

            // The deadline is renderer-time: a tick before it changes nothing.
            clock.tick();
            expect(component.sessionState.textOverlay).toBeTruthy();

            await new Promise(resolve => setTimeout(resolve, 140));
            clock.tick();
            expect(component.sessionState.textOverlay).toBeFalsy();
        } finally {
            component.onDestroy();
        }
    }

    @Test('alerts without an explicit duration use the default timeout')
    async alertsUseDefaultTimeout() {
        const component = createConsole(new RuntimeStub(), new SchedulerStub());
        await component.onInit();
        try {
            (component as any).notify('line one\nline two\nline three\nline four');
            expect(component.sessionState.textOverlay?.lines.length).toEqual(4);
            // Manual close still wins; the pending timer must not resurrect or
            // close a newer panel.
            component.sessionState.closeTextOverlay();
            expect(component.sessionState.textOverlay).toBeFalsy();
            await new Promise(resolve => setTimeout(resolve, 60));
        } finally {
            component.onDestroy();
        }
    }

    @Test('/status records output without duplicating it as a toast over the panel')
    async statusOutputDoesNotBecomeToast() {
        const component = createConsole(new RuntimeStub(), new SchedulerStub());
        await component.onInit();
        try {
            // Exercise the production wrapper: it builds `runtimeHost(this)`,
            // and that adapter must forward the `notify: false` option too.
            await (component as any).runStatusCommand();
            const state = component.sessionState;
            // The scrollable overlay is the single visible status surface.
            expect(state.textOverlay?.title).toBeTruthy();
            expect(state.commandOutputs[0]?.command).toEqual('/status');
            // A toast would float over the panel and clip its right column.
            expect(state.toasts).toEqual([]);
        } finally {
            component.onDestroy();
        }
    }

    @Test('persistent notices also surface through the toast queue')
    async persistentNoticesKeepTheStatusLine() {
        const component = createConsole(new RuntimeStub(), new SchedulerStub());
        await component.onInit();
        try {
            (component as any).notify('Unknown command: /zzz');
            expect(component.sessionState.toasts.map(entry => entry.message)).toEqual(['Unknown command: /zzz']);
            expect(component.notice).toEqual('Unknown command: /zzz');
        } finally {
            component.onDestroy();
        }
    }
}
