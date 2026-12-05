import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { TextShimmerComponent, TextShimmerModule } from '../text-shimmer';

class FakeClock extends AnimationClock {
    listeners = new Set<() => void>();
    subscribe(listener: () => void): void { this.listeners.add(listener); }
    unsubscribe(listener: () => void): void { this.listeners.delete(listener); }
    tick(): void { this.listeners.forEach(listener => listener()); }
}

@Component({
    selector: 'text-shimmer-host',
    imports: [TextShimmerComponent],
    template: `
    <ui-text-shimmer text="Thinking" ariaLabel="Model is thinking" :active="active" :reduceMotion="reduce"></ui-text-shimmer>
    <ui-text-shimmer text="Idle" active="false"></ui-text-shimmer>`
})
class TextShimmerHostComponent {
    active = true;
    reduce = false;
}

@Suite('common text shimmer')
export class TextShimmerTest {
    ctx!: ApplicationContext;
    clock!: FakeClock;

    @Before()
    async init() {
        this.clock = new FakeClock();
        this.ctx = await Application.run(TextShimmerHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, TextShimmerModule],
            providers: [
                { provide: AnimationClock, useValue: this.clock },
                {
                    provide: DOCUMENT,
                    useFactory: () => {
                        const { JSDOM } = require('jsdom');
                        return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                    }
                }
            ]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{
        ref: ComponentRef<TextShimmerHostComponent>;
        roots: HTMLElement[];
        host: TextShimmerHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(TextShimmerHostComponent, {
            injector: this.ctx
        }) as ComponentRef<TextShimmerHostComponent>;
        await ref.render();
        await Promise.resolve();
        const shimmers = ref.hostView.queryAll(TextShimmerComponent) as ComponentRef<TextShimmerComponent>[];
        return {
            ref,
            roots: shimmers.map(shimmer => shimmer.hostView.rootNodes[0] as HTMLElement),
            host: ref.instance as TextShimmerHostComponent
        };
    }

    @Test('paints the text once and exposes the active label')
    async paintsOnce() {
        const { roots } = await this.mount();
        const [active, idle] = roots;
        expect(active.textContent).toEqual('Thinking');
        expect(active.getAttribute('role')).toEqual('text');
        expect(active.getAttribute('aria-label')).toEqual('Model is thinking');
        expect(active.dataset.active).toEqual('true');
        expect(active.style.getPropertyValue('--ui-text-shimmer-position')).toEqual('0%');
        expect(idle.dataset.active).toEqual('false');
        expect(idle.textContent).toEqual('Idle');
    }

    @Test('drives the highlight from the shared clock')
    async clockDriven() {
        const realNow = Date.now;
        let now = 1000;
        Date.now = () => now;
        try {
            const before = this.clock.listeners.size;
            const { roots } = await this.mount();
            const active = roots[0];
            expect(this.clock.listeners.size).toEqual(before + 1);
            now = 1300;
            this.clock.tick();
            await Promise.resolve();
            expect(active.style.getPropertyValue('--ui-text-shimmer-position')).toEqual('25%');
        } finally {
            Date.now = realNow;
        }
    }

    @Test('stops the clock for inactive and reduced-motion states')
    async stops() {
        const before = this.clock.listeners.size;
        const { host, roots } = await this.mount();
        expect(this.clock.listeners.size).toEqual(before + 1);

        host.reduce = true;
        await Promise.resolve();
        expect(this.clock.listeners.size).toEqual(before);
        expect(roots[0].dataset.reduced).toEqual('true');
        expect(roots[0].style.getPropertyValue('--ui-text-shimmer-position')).toEqual('');

        host.reduce = false;
        host.active = false;
        await Promise.resolve();
        expect(this.clock.listeners.size).toEqual(before);
        expect(roots[0].dataset.active).toEqual('false');
    }
}
