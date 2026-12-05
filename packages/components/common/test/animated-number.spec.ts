import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AnimatedNumberComponent, AnimatedNumberModule } from '../animated-number';

class FakeClock extends AnimationClock {
    listeners = new Set<() => void>();
    subscribe(listener: () => void): void { this.listeners.add(listener); }
    unsubscribe(listener: () => void): void { this.listeners.delete(listener); }
    tick(): void { this.listeners.forEach(listener => listener()); }
}

@Component({
    selector: 'animated-number-host',
    imports: [AnimatedNumberComponent],
    template: `<ui-animated-number value="10" :duration="400"></ui-animated-number>`
})
class AnimatedNumberHostComponent {
    start = 10;
}

@Suite('common animated number')
export class AnimatedNumberTest {
    ctx!: ApplicationContext;
    clock!: FakeClock;

    @Before()
    async init() {
        this.clock = new FakeClock();
        this.ctx = await Application.run(AnimatedNumberHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, AnimatedNumberModule],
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

    protected async mount(): Promise<{ root: HTMLElement; component: AnimatedNumberComponent }> {
        const ref = this.ctx.get(ComponentFactory).create(AnimatedNumberHostComponent, { injector: this.ctx }) as ComponentRef<AnimatedNumberHostComponent>;
        await ref.render();
        await Promise.resolve();
        const numberRef = (ref.hostView.queryAll(AnimatedNumberComponent) as ComponentRef<AnimatedNumberComponent>[])[0];
        const host = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        const root = (host.classList.contains('ui-animated-number') ? host : host.querySelector('.ui-animated-number')) as HTMLElement;
        return { root, component: numberRef.instance };
    }

    @Test('paints the initial value and eases changes from the shared clock')
    async animates() {
        const realNow = Date.now;
        let now = 1000;
        Date.now = () => now;
        try {
            const { root, component } = await this.mount();
            const before = this.clock.listeners.size;
            expect(root.textContent).toEqual('10');
            expect(root.getAttribute('role')).toEqual('text');

            component.value = 20;
            expect(this.clock.listeners.size).toBeGreaterThan(before);
            now = 1200;
            this.clock.tick();
            await Promise.resolve();
            const middle = Number(root.textContent);
            expect(middle).toBeGreaterThan(10);
            expect(middle).toBeLessThan(20);

            now = 1600;
            this.clock.tick();
            await Promise.resolve();
            expect(root.textContent).toEqual('20');
            expect(root.getAttribute('aria-label')).toEqual('20');
        } finally {
            Date.now = realNow;
        }
    }

    @Test('reduce motion snaps without subscribing')
    async reducedMotion() {
        const { root, component } = await this.mount();
        const before = this.clock.listeners.size;
        component.prefix = '$';
        component.suffix = ' ms';
        component.decimals = 1;
        component.reduceMotion = true;
        component.value = 5.25;
        await Promise.resolve();
        expect(root.textContent).toEqual('$5.3 ms');
        expect(this.clock.listeners.size).toEqual(before);
    }
}
