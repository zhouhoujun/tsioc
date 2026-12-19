import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { CollapsibleComponent, CollapsibleModule } from '../collapsible';

@Component({
    selector: 'collapsible-host',
    imports: [CollapsibleComponent],
    template: `
    <ui-collapsible title="Tool output" hint="12 lines" @toggleAction="onToggle">
        <span class="collapsible-body">Details</span>
    </ui-collapsible>
    <ui-collapsible title="Disabled" disabled>
        <span class="collapsible-body">Hidden</span>
    </ui-collapsible>`
})
class CollapsibleHostComponent {
    opens: boolean[] = [];
    onToggle = (open: boolean) => { this.opens.push(open); };
}

@Suite('common collapsible')
export class CollapsibleTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(CollapsibleHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, CollapsibleModule],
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

    protected async mount(): Promise<{ host: CollapsibleHostComponent; roots: HTMLElement[] }> {
        const ref = this.ctx.get(ComponentFactory).create(CollapsibleHostComponent, { injector: this.ctx }) as ComponentRef<CollapsibleHostComponent>;
        await ref.render();
        await Promise.resolve();
        return {
            host: ref.instance as CollapsibleHostComponent,
            roots: ref.hostView.rootNodes
                .filter(node => (node as HTMLElement).nodeType === 1)
                .map(node => (node as HTMLElement).querySelector('.ui-collapsible') as HTMLElement)
                .filter(Boolean)
        };
    }

    @Test('toggles the projected content and reports the next state')
    async toggles() {
        const { host, roots } = await this.mount();
        const section = roots[0];
        const header = section.querySelector('.ui-collapsible-header') as HTMLButtonElement;
        expect(header.getAttribute('aria-expanded')).toEqual('false');
        expect(section.querySelector('.ui-collapsible-caret')?.textContent).toEqual('▸');
        expect(section.querySelector('.ui-collapsible-caret .tsdi-icon')?.getAttribute('data-icon')).toEqual('caret-right');
        expect(section.querySelector('.ui-collapsible-hint')?.textContent).toEqual('12 lines');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(true);

        header.click();
        await Promise.resolve();
        expect(header.getAttribute('aria-expanded')).toEqual('true');
        expect(section.querySelector('.ui-collapsible-caret')?.textContent).toEqual('▾');
        expect(section.querySelector('.ui-collapsible-caret .tsdi-icon')?.getAttribute('data-icon')).toEqual('caret-down');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(false);
        expect(section.querySelector('.collapsible-body')?.textContent).toEqual('Details');
        expect(host.opens).toEqual([true]);

        header.click();
        await Promise.resolve();
        expect(header.getAttribute('aria-expanded')).toEqual('false');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(true);
        expect(host.opens).toEqual([true, false]);
    }

    @Test('disabled sections ignore activation')
    async disabled() {
        const { roots } = await this.mount();
        const section = roots[1];
        const header = section.querySelector('.ui-collapsible-header') as HTMLButtonElement;
        expect(header.disabled).toEqual(true);
        header.click();
        await Promise.resolve();
        expect(header.getAttribute('aria-expanded')).toEqual('false');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(true);
    }
}
