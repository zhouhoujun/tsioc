import expect = require('expect');
import { Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { JSDOM } from 'jsdom';
import { AgentModule } from '@tsdi/agent';
import { AgentConsoleComponent, AgentUiModule } from '../src';

async function settle(): Promise<void> {
    for (let index = 0; index < 120; index++) await Promise.resolve();
}

/** Renderer clock stand-in: tests decide when time advances. */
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

const LONG_NOTICE = [
    'tool output line one',
    'tool output line two',
    'tool output line three',
    'tool output line four'
].join('\n');

/**
 * Multi-line notices open the scrollable overlay. Closing it is a timed UI
 * change, so it must ride the shared renderer clock like toasts and notices —
 * never a business `setTimeout`.
 */
@Suite('notice overlay auto close')
export class NoticeOverlayAutoCloseTest {
    ctx!: ApplicationContext;
    dom!: JSDOM;
    clock!: ManualAnimationClock;

    @Test('the overlay stays open until the shared clock passes the deadline')
    async closesOnClockTick() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.clock = new ManualAnimationClock();
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AnimationClock, useValue: this.clock }
            ]
        });
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        await ref.render();
        await settle();

        (ref.instance as any).notify(LONG_NOTICE, 30);
        await settle();
        expect(ref.instance.sessionState.textOverlay).toBeTruthy();

        // A business timer would already close it; the clock has not moved.
        await new Promise(resolve => setTimeout(resolve, 70));
        await settle();
        expect(ref.instance.sessionState.textOverlay).toBeTruthy();

        this.clock.tick();
        await settle();
        expect(ref.instance.sessionState.textOverlay).toBeFalsy();
    }

    @Test('a newer overlay survives the previous deadline')
    async newerOverlaySurvives() {
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
        this.clock = new ManualAnimationClock();
        this.ctx = await Application.run(AgentConsoleComponent, {
            deps: [AgentModule, AgentUiModule, HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: AnimationClock, useValue: this.clock }
            ]
        });
        const ref = this.ctx.runners.getRef(AgentConsoleComponent) as ComponentRef<AgentConsoleComponent>;
        await ref.render();
        await settle();

        (ref.instance as any).notify(LONG_NOTICE, 20);
        await settle();
        const first = ref.instance.sessionState.textOverlay;

        // Replacing the overlay reschedules the deadline onto the new panel.
        (ref.instance as any).notify(`${LONG_NOTICE}\nreplacement`, 2000);
        await settle();
        const second = ref.instance.sessionState.textOverlay;
        expect(second).toBeTruthy();
        expect(second).not.toBe(first);

        await new Promise(resolve => setTimeout(resolve, 60));
        this.clock.tick();
        await settle();
        expect(ref.instance.sessionState.textOverlay).toBe(second);
    }
}
