import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { LoaderComponent, LoaderModule } from '../loader';

class FakeClock extends AnimationClock {
    listeners = new Set<() => void>();
    subscribe(listener: () => void): void { this.listeners.add(listener); }
    unsubscribe(listener: () => void): void { this.listeners.delete(listener); }
    tick(): void { this.listeners.forEach(listener => listener()); }
}

@Component({
    selector: 'loader-host',
    imports: [LoaderComponent],
    template: `
    <ui-loader label="Indexing…" :reduceMotion="reduce"></ui-loader>
    <ui-activity-ring ariaLabel="Agent activity"></ui-activity-ring>`
})
class LoaderHostComponent {
    reduce = false;
}

@Suite('common loader')
export class LoaderTest {
    ctx!: ApplicationContext;
    clock!: FakeClock;

    @Before()
    async init() {
        this.clock = new FakeClock();
        this.ctx = await Application.run(LoaderHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, LoaderModule],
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
        ref: ComponentRef<LoaderHostComponent>;
        roots: HTMLElement[];
        host: LoaderHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(LoaderHostComponent, {
            injector: this.ctx
        }) as ComponentRef<LoaderHostComponent>;
        await ref.render();
        await Promise.resolve();
        const loaders = ref.hostView.queryAll(LoaderComponent) as ComponentRef<LoaderComponent>[];
        return {
            ref,
            roots: loaders.map(loader => {
                const node = loader.hostView.rootNodes[0] as HTMLElement;
                return node?.classList?.contains('ui-loader') ? node : node?.querySelector?.('.ui-loader') as HTMLElement;
            }),
            host: ref.instance as LoaderHostComponent
        };
    }

    @Test('renders a labelled status with a spinner frame')
    async semantics() {
        const { roots } = await this.mount();
        const loader = roots[0];
        expect(loader.getAttribute('role')).toEqual('status');
        expect(loader.getAttribute('aria-label')).toEqual('Indexing…');
        expect(loader.textContent).toContain('Indexing…');
        expect(loader.querySelector('.ui-loader-glyph')?.textContent).toEqual('⠋');
        expect(loader.style.getPropertyValue('--ui-loader-angle')).toEqual('0');
        expect(roots[1].getAttribute('aria-label')).toEqual('Agent activity');
    }

    @Test('advances frames and the ring angle from the shared clock')
    async clockDriven() {
        const realNow = Date.now;
        let now = 1000;
        Date.now = () => now;
        try {
            const before = this.clock.listeners.size;
            const { roots } = await this.mount();
            const loader = roots[0];
            expect(this.clock.listeners.size).toEqual(before + 2);
            now = 1100;
            this.clock.tick();
            await Promise.resolve();
            expect(loader.querySelector('.ui-loader-glyph')?.textContent).toEqual('⠙');
            expect(loader.style.getPropertyValue('--ui-loader-angle')).toEqual('36');
        } finally {
            Date.now = realNow;
        }
    }

    @Test('freezes and unsubscribes when reduced motion is requested')
    async reducedMotion() {
        const before = this.clock.listeners.size;
        const { host, roots } = await this.mount();
        expect(this.clock.listeners.size).toEqual(before + 2);

        host.reduce = true;
        await Promise.resolve();
        expect(this.clock.listeners.size).toEqual(before + 1);
        expect(roots[0].dataset.reduced).toEqual('true');
        expect(roots[0].style.getPropertyValue('--ui-loader-angle')).toEqual('0');
        const doc = this.ctx.get(DOCUMENT) as Document;
        expect(readFileSync(join(__dirname, '../loader/src/loader.scss'), 'utf8')).toContain('.ui-loader-ring');
    }
}
