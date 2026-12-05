import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { HoverCardComponent, HoverCardModule } from '../hover-card';

@Component({
    selector: 'hover-card-host',
    imports: [HoverCardComponent],
    template: `
    <ui-hover-card ariaLabel="Session preview" :openDelay="0" :closeDelay="0">
        <button class="hover-trigger">Hover</button>
        <div slot="content" class="hover-content">Rich preview</div>
    </ui-hover-card>
    <ui-hover-card disabled ariaLabel="Disabled preview" :openDelay="0" :closeDelay="0">
        <button class="hover-trigger">Off</button>
        <div slot="content" class="hover-content">Hidden</div>
    </ui-hover-card>
    <div class="hover-list">
        <button type="button" class="hover-row-button" v-for="item in items" trackBy="id">
            <ui-hover-card ariaLabel="Row preview" :openDelay="0" :closeDelay="0">
                <span class="hover-row">{{item.title}}</span>
                <span slot="content" class="hover-row-content">{{item.detail}}</span>
            </ui-hover-card>
        </button>
    </div>`
})
class HoverCardHostComponent {
    items = [
        { id: 'a', title: 'Alpha', detail: 'alpha detail' },
        { id: 'b', title: 'Beta', detail: 'beta detail' }
    ];
}

@Suite('common hover card')
export class HoverCardTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(HoverCardHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, HoverCardModule],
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

    protected async mount(): Promise<{ roots: HTMLElement[] }> {
        const ref = this.ctx.get(ComponentFactory).create(HoverCardHostComponent, { injector: this.ctx }) as ComponentRef<HoverCardHostComponent>;
        await ref.render();
        await Promise.resolve();
        return {
            roots: ref.hostView.rootNodes
                .filter(node => (node as HTMLElement).nodeType === 1)
                .map(node => (node as HTMLElement).classList.contains('ui-hover-card')
                    ? node as HTMLElement
                    : (node as HTMLElement).querySelector('.ui-hover-card') as HTMLElement)
                .filter(Boolean)
        };
    }

    @Test('projects content slots for rows rendered by v-for')
    async loopedSlots() {
        const ref = this.ctx.get(ComponentFactory).create(HoverCardHostComponent, { injector: this.ctx }) as ComponentRef<HoverCardHostComponent>;
        await ref.render();
        await Promise.resolve();
        const container = ref.hostView.rootNodes.find((node: any) => node.nodeType === 1 && node.classList?.contains('hover-list')) as HTMLElement;
        const cards = Array.from(container.querySelectorAll('.hover-list .ui-hover-card')) as HTMLElement[];
        expect(cards.length).toEqual(2);
        for (const card of cards) {
            const content = card.querySelector('.ui-hover-card-content') as HTMLElement;
            expect(!!content).toEqual(true);
            expect(content.querySelector('.hover-row-content')).toBeTruthy();
            // The content slot must not also render as an inline row child.
            const inline = Array.from(card.children).filter(child => child.classList?.contains('hover-row-content'));
            expect(inline.length).toEqual(0);
        }
    }

    @Test('opens on hover/focus and closes on leave or Escape')
    async opens() {
        const { roots } = await this.mount();
        const root = roots[0];
        const view = root.ownerDocument.defaultView as any;
        expect(root.getAttribute('tabindex')).toEqual('0');
        const closedContent = root.querySelector('.ui-hover-card-content') as HTMLElement;
        expect(closedContent.hasAttribute('hidden')).toEqual(true);

        root.dispatchEvent(new view.MouseEvent('mouseenter'));
        await Promise.resolve();
        const content = root.querySelector('.ui-hover-card-content') as HTMLElement;
        expect(content).toBeTruthy();
        expect(content.getAttribute('role')).toEqual('dialog');
        expect(content.getAttribute('aria-label')).toEqual('Session preview');
        expect(content.textContent).toContain('Rich preview');
        expect(content.classList.contains('is-top')).toEqual(true);
        expect(root.getAttribute('aria-describedby')).toEqual(content.id);

        root.dispatchEvent(new view.MouseEvent('mouseleave'));
        await Promise.resolve();
        expect((root.querySelector('.ui-hover-card-content') as HTMLElement).hasAttribute('hidden')).toEqual(true);

        root.dispatchEvent(new view.FocusEvent('focus'));
        await Promise.resolve();
        expect((root.querySelector('.ui-hover-card-content') as HTMLElement).hasAttribute('hidden')).toEqual(false);
        root.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await Promise.resolve();
        expect((root.querySelector('.ui-hover-card-content') as HTMLElement).hasAttribute('hidden')).toEqual(true);
    }

    @Test('disabled cards ignore hover and stay out of the tab order')
    async disabled() {
        const { roots } = await this.mount();
        const root = roots[1];
        const view = root.ownerDocument.defaultView as any;
        expect(root.getAttribute('tabindex')).toEqual('-1');
        root.dispatchEvent(new view.MouseEvent('mouseenter'));
        await Promise.resolve();
        expect((root.querySelector('.ui-hover-card-content') as HTMLElement).hasAttribute('hidden')).toEqual(true);
    }
}
