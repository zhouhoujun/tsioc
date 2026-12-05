import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SplitButtonComponent, SplitButtonItem, SplitButtonModule } from '../split-button';

@Component({
    selector: 'split-button-host',
    imports: [SplitButtonComponent],
    template: `
    <ui-split-button label="Run" :items="items" :action="onAction" :selectAction="onSelect"
        :openChangeAction="onOpenChange" :disabled="disabled"></ui-split-button>`
})
class SplitButtonHostComponent {
    items: SplitButtonItem[] = [
        { id: 'run', label: 'Run' },
        { id: 'debug', label: 'Debug' },
        { id: 'skip', label: 'Skip', disabled: true }
    ];
    actions = 0;
    selected = '';
    openChanges: boolean[] = [];
    disabled = false;
    onAction = () => { this.actions += 1; };
    onSelect = (item: SplitButtonItem) => { this.selected = item.id; };
    onOpenChange = (open: boolean) => { this.openChanges.push(open); };
}

@Suite('common split button')
export class SplitButtonTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SplitButtonHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SplitButtonModule],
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
        ref: ComponentRef<SplitButtonHostComponent>;
        root: HTMLElement;
        surface: HTMLElement;
        host: SplitButtonHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(SplitButtonHostComponent, {
            injector: this.ctx
        }) as ComponentRef<SplitButtonHostComponent>;
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        return {
            ref,
            root,
            surface: root.querySelector('.ui-split-button') as HTMLElement,
            host: ref.instance as SplitButtonHostComponent
        };
    }

    @Test('opens the menu, roves the active item and selects with Enter')
    async keyboardMenu() {
        const { host, root } = await this.mount();
        const trigger = root.querySelector('.ui-split-button-trigger') as HTMLElement;
        trigger.click();
        await Promise.resolve();
        expect(host.openChanges).toEqual([true]);
        expect(trigger.getAttribute('aria-expanded')).toEqual('true');
        expect(root.querySelectorAll('.ui-split-button-item').length).toEqual(3);
        expect(root.querySelector('.ui-split-button-item.is-active')?.textContent).toContain('Run');

        trigger.dispatchEvent(new (root.ownerDocument.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        expect(root.querySelector('.ui-split-button-item.is-active')?.textContent).toContain('Debug');
        trigger.dispatchEvent(new (root.ownerDocument.defaultView as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(host.selected).toEqual('debug');
        expect(host.openChanges).toEqual([true, false]);
        expect(root.querySelector('.ui-split-button-menu')).toBeNull();
    }

    @Test('Escape closes and the primary action stays separate')
    async escapeAndAction() {
        const { host, root } = await this.mount();
        const trigger = root.querySelector('.ui-split-button-trigger') as HTMLElement;
        const primary = root.querySelector('.ui-split-button-action') as HTMLElement;
        primary.click();
        expect(host.actions).toEqual(1);

        trigger.click();
        await Promise.resolve();
        trigger.dispatchEvent(new (root.ownerDocument.defaultView as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(host.openChanges).toEqual([true, false]);
        expect(root.querySelector('.ui-split-button-menu')).toBeNull();
        expect(host.selected).toEqual('');
    }

    @Test('disabled blocks the menu and outside pointer closes it')
    async disabledAndOutside() {
        const { host, root } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const trigger = root.querySelector('.ui-split-button-trigger') as HTMLElement;
        doc.body.appendChild(root);
        try {
            trigger.click();
            await Promise.resolve();
            expect(root.querySelector('.ui-split-button-menu')).not.toBeNull();
            doc.body.dispatchEvent(new (doc.defaultView as any).MouseEvent('pointerdown', { bubbles: true }));
            expect(root.querySelector('.ui-split-button-menu')).toBeNull();

            host.disabled = true;
            await Promise.resolve();
            trigger.click();
            await Promise.resolve();
            expect(root.querySelector('.ui-split-button-menu')).toBeNull();
        } finally {
            root.remove();
        }
    }
}
