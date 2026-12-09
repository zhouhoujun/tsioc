import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { ScrollViewComponent, ScrollViewModule } from '../scroll-view';

@Component({
    selector: 'scroll-view-host',
    imports: [ScrollViewComponent],
    template: `
    <ui-scroll-view ariaLabel="Transcript" :maxHeight="120" @scrollAction="onScroll">
        <div class="scroll-body">line one<br/>line two</div>
    </ui-scroll-view>
    <ui-scroll-view orientation="horizontal" ariaLabel="Timeline" :maxHeight="80" @scrollAction="onScroll"></ui-scroll-view>
    <ui-scroll-view :keyboard="false" ariaLabel="Static"></ui-scroll-view>
    <ui-scroll-view viewportRole="tree" ariaLabel="Files"></ui-scroll-view>`
})
class ScrollViewHostComponent {
    scrolls: Array<[number, number]> = [];
    onScroll = ([top, left]: [number, number]) => { this.scrolls.push([top, left]); };
}

@Suite('common scroll view')
export class ScrollViewTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ScrollViewHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, ScrollViewModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{
        host: ScrollViewHostComponent;
        roots: HTMLElement[];
        components: ScrollViewComponent[];
    }> {
        const ref = this.ctx.get(ComponentFactory).create(ScrollViewHostComponent, { injector: this.ctx }) as ComponentRef<ScrollViewHostComponent>;
        await ref.render();
        await Promise.resolve();
        const refs = ref.hostView.queryAll(ScrollViewComponent) as ComponentRef<ScrollViewComponent>[];
        return {
            host: ref.instance as ScrollViewHostComponent,
            roots: refs.map(item => item.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement),
            components: refs.map(item => item.instance)
        };
    }

    @Test('applies max height, overflow and accessibility attributes')
    async renders() {
        const { roots } = await this.mount();
        const [vertical, horizontal, staticView, files] = roots;
        expect(vertical.getAttribute('role')).toEqual('region');
        expect(vertical.getAttribute('aria-label')).toEqual('Transcript');
        expect(vertical.getAttribute('tabindex')).toEqual('0');
        expect(vertical.style.maxHeight).toEqual('120px');
        expect(vertical.style.overflowY).toEqual('auto');
        expect(vertical.style.overflowX).toEqual('hidden');
        expect(vertical.dataset.fade).toEqual('true');
        expect(vertical.querySelector('.scroll-body')?.textContent).toContain('line two');
        expect(horizontal.style.overflowX).toEqual('auto');
        expect(horizontal.style.overflowY).toEqual('hidden');
        expect(staticView.getAttribute('tabindex')).toEqual('-1');
        expect(files.getAttribute('role')).toEqual('tree');
    }

    @Test('reports scroll offsets and restores host scrollTop')
    async scrolls() {
        const { host, roots, components } = await this.mount();
        const root = roots[0];
        const view = root.ownerDocument.defaultView as any;
        Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 500 });
        Object.defineProperty(root, 'clientHeight', { configurable: true, value: 100 });
        Object.defineProperty(root, 'scrollWidth', { configurable: true, value: 400 });
        Object.defineProperty(root, 'clientWidth', { configurable: true, value: 100 });

        root.scrollTop = 30;
        root.scrollLeft = 4;
        root.dispatchEvent(new view.Event('scroll', { bubbles: true }));
        expect(host.scrolls).toEqual([[30, 4]]);

        components[0].scrollTop = 42;
        await Promise.resolve();
        await Promise.resolve();
        expect(root.scrollTop).toEqual(42);

        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect(root.scrollTop).toBeGreaterThan(42);
        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        expect(root.scrollTop).toEqual(0);
    }
}
