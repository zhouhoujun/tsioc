import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { AnimationClock, Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { TabStateIndicatorComponent, TabStateIndicatorModule } from '../tab-state-indicator';

class FakeClock extends AnimationClock {
    listeners = new Set<() => void>();
    subscribe(listener: () => void): void { this.listeners.add(listener); }
    unsubscribe(listener: () => void): void { this.listeners.delete(listener); }
    tick(): void { this.listeners.forEach(listener => listener()); }
}

@Component({
    selector: 'tab-state-host',
    imports: [TabStateIndicatorComponent],
    template: `
    <ui-tab-state-indicator state="idle"></ui-tab-state-indicator>
    <ui-tab-state-indicator state="running" ariaLabel="Session running" :reduceMotion="reduce"></ui-tab-state-indicator>
    <ui-tab-state-indicator state="blocked"></ui-tab-state-indicator>
    <ui-tab-state-indicator state="error"></ui-tab-state-indicator>
    <ui-tab-state-indicator state="done"></ui-tab-state-indicator>`
})
class TabStateHostComponent {
    reduce = false;
}

@Suite('common tab state indicator')
export class TabStateIndicatorTest {
    ctx!: ApplicationContext;
    clock!: FakeClock;

    @Before()
    async init() {
        this.clock = new FakeClock();
        this.ctx = await Application.run(TabStateHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, TabStateIndicatorModule],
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
        ref: ComponentRef<TabStateHostComponent>;
        roots: HTMLElement[];
        host: TabStateHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(TabStateHostComponent, {
            injector: this.ctx
        }) as ComponentRef<TabStateHostComponent>;
        await ref.render();
        await Promise.resolve();
        const items = ref.hostView.queryAll(TabStateIndicatorComponent) as ComponentRef<TabStateIndicatorComponent>[];
        return {
            ref,
            roots: items.map(item => {
                const node = item.hostView.rootNodes[0] as HTMLElement;
                return node?.classList?.contains('ui-tab-state-indicator')
                    ? node
                    : node?.querySelector?.('.ui-tab-state-indicator') as HTMLElement;
            }),
            host: ref.instance as TabStateHostComponent
        };
    }

    @Test('renders a glyph per semantic state')
    async states() {
        const { roots } = await this.mount();
        const glyphs = roots.map(root => root.querySelector('.ui-tab-state-indicator-glyph')?.textContent);
        expect(glyphs).toEqual(['○', '◐', '◌', '!', '✓']);
        expect(roots.map(root => root.dataset.state)).toEqual(['idle', 'running', 'blocked', 'error', 'done']);
        expect(roots[1].getAttribute('aria-label')).toEqual('Session running');
        expect(roots[0].getAttribute('aria-label')).toEqual('idle');
        expect(roots[1].classList.contains('is-running')).toEqual(true);
    }

    @Test('cycles the running frame from the shared clock')
    async clockDriven() {
        const realNow = Date.now;
        let now = 1000;
        Date.now = () => now;
        try {
            const before = this.clock.listeners.size;
            const { roots } = await this.mount();
            const running = roots[1];
            expect(this.clock.listeners.size).toEqual(before + 1);
            now = 1120;
            this.clock.tick();
            await Promise.resolve();
            expect(running.querySelector('.ui-tab-state-indicator-glyph')?.textContent).toEqual('◓');
            now = 1240;
            this.clock.tick();
            await Promise.resolve();
            expect(running.querySelector('.ui-tab-state-indicator-glyph')?.textContent).toEqual('◑');
        } finally {
            Date.now = realNow;
        }
    }

    @Test('reduced motion freezes the running frame and unsubscribes')
    async reducedMotion() {
        const before = this.clock.listeners.size;
        const { host, roots } = await this.mount();
        expect(this.clock.listeners.size).toEqual(before + 1);

        host.reduce = true;
        await Promise.resolve();
        expect(this.clock.listeners.size).toEqual(before);
        expect(roots[1].dataset.reduced).toEqual('true');
        expect(roots[1].querySelector('.ui-tab-state-indicator-glyph')?.textContent).toEqual('◐');
        const doc = this.ctx.get(DOCUMENT) as Document;
        expect(readFileSync(join(__dirname, '../tab-state-indicator/src/tab-state-indicator.scss'), 'utf8')).toContain('.ui-tab-state-indicator');
    }
}
