import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { ContextMenuComponent, ContextMenuItem, ContextMenuModule } from '../context-menu';

@Component({
    selector: 'context-menu-host',
    imports: [ContextMenuComponent],
    template: `
    <ui-context-menu open="true" x="12" y="24" ariaLabel="Tab actions" :items="items"
        @selectAction="onSelect" @closeAction="onClose"></ui-context-menu>`
})
class ContextMenuHostComponent {
    items: ContextMenuItem[] = [
        { id: 'close', label: 'Close' },
        { id: 'blocked', label: 'Blocked', disabled: true },
        { id: 'others', label: 'Close others', danger: true }
    ];
    selected = '';
    closes = 0;
    closeReason = '';
    onSelect = (item: ContextMenuItem) => { this.selected = item.id; };
    onClose = (reason?: string) => { this.closes += 1; this.closeReason = reason || ''; };
}

@Suite('common context menu')
export class ContextMenuTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ContextMenuHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, ContextMenuModule],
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

    protected async mount(): Promise<{ host: ContextMenuHostComponent; menu: ContextMenuComponent; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(ContextMenuHostComponent, { injector: this.ctx }) as ComponentRef<ContextMenuHostComponent>;
        await ref.render();
        await Promise.resolve();
        const menuRef = (ref.hostView.queryAll(ContextMenuComponent) as ComponentRef<ContextMenuComponent>[])[0];
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        return {
            host: ref.instance as ContextMenuHostComponent,
            menu: menuRef.instance,
            root
        };
    }

    @Test('positions rows, roves enabled items and selects with Enter')
    async keyboard() {
        const { host, menu, root } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        menu.open = false;
        menu.items = host.items;
        await Promise.resolve();
        menu.open = true;
        for (let index = 0; index < 10; index += 1) await Promise.resolve();
        const menuElement = root.querySelector('.ui-context-menu') as HTMLElement;
        expect(menuElement.style.position).toEqual('fixed');
        expect(menuElement.style.left).toEqual('12px');
        expect(menuElement.style.top).toEqual('24px');
        expect(menuElement.getAttribute('aria-label')).toEqual('Tab actions');
        expect(menuElement.querySelectorAll('.ui-context-menu-item').length).toEqual(3);
        expect(menuElement.querySelector('.ui-context-menu-item.is-active')?.textContent).toEqual('Close');

        menuElement.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect(menuElement.querySelector('.ui-context-menu-item.is-active')?.textContent).toEqual('Close others');
        menuElement.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(host.selected).toEqual('others');
        expect(host.closes).toEqual(1);
        expect(host.closeReason).toEqual('action');
        expect(menu.open).toEqual(false);
        void menu;
    }

    @Test('Escape and outside pointer input both close the menu')
    async closes() {
        const doc = this.ctx.get(DOCUMENT) as Document;
        const win = doc.defaultView as any;
        const { host, menu, root } = await this.mount();
        doc.body.appendChild(root);
        try {
            root.querySelector('.ui-context-menu')?.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
            expect(host.closes).toEqual(1);
            expect(host.closeReason).toEqual('escape');
            menu.open = true;
            await Promise.resolve();
            await Promise.resolve();
            doc.body.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true }));
            expect(host.closes).toEqual(2);
            expect(host.closeReason).toEqual('outside');
            expect(menu.open).toEqual(false);
        } finally {
            root.remove();
        }
    }

    @Test('clamps the rendered menu without changing the requested anchor across opens')
    async preservesAnchor() {
        const { menu, root } = await this.mount();
        const element = root.querySelector('.ui-context-menu') as HTMLElement;
        const view = element.ownerDocument.defaultView!;
        Object.defineProperty(view, 'innerWidth', { configurable: true, value: 390 });
        Object.defineProperty(view, 'innerHeight', { configurable: true, value: 844 });
        element.getBoundingClientRect = () => ({ width: 180, height: 140 } as DOMRect);
        menu.open = false;
        menu.x = 370;
        menu.y = 820;
        menu.open = true;
        for (let index = 0; index < 10; index += 1) await Promise.resolve();
        expect(menu.x).toBe(370);
        expect(menu.y).toBe(820);
        expect(element.style.left).toBe('190px');
        expect(element.style.top).toBe('680px');
        menu.open = false;
        menu.open = true;
        for (let index = 0; index < 10; index += 1) await Promise.resolve();
        expect(element.style.left).toBe('190px');
        expect(element.style.top).toBe('680px');
    }

    @Test('does not bind a queued open after the menu is destroyed')
    async destroyDuringOpen() {
        const { menu } = await this.mount();
        menu.open = false;
        menu.open = true;
        menu.onDestroy();
        await Promise.resolve();
        expect((menu as any).releasePanel).toBeUndefined();
    }

    @Test('reclamps an open menu when its pointer anchor changes')
    async changesAnchor() {
        const { menu, root } = await this.mount();
        const element = root.querySelector('.ui-context-menu') as HTMLElement;
        const view = element.ownerDocument.defaultView!;
        Object.defineProperty(view, 'innerWidth', { configurable: true, value: 390 });
        Object.defineProperty(view, 'innerHeight', { configurable: true, value: 844 });
        element.getBoundingClientRect = () => ({ width: 180, height: 140 } as DOMRect);
        menu.x = 370;
        menu.y = 820;
        for (let index = 0; index < 10; index += 1) await Promise.resolve();
        expect(element.style.left).toBe('190px');
        expect(element.style.top).toBe('680px');
    }
}
