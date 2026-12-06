import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SelectTriggerComponent, SelectTriggerModule } from '../select-trigger';
import { auditA11y, formatViolations } from './support/a11y-audit';

@Component({
    selector: 'select-trigger-host',
    imports: [SelectTriggerComponent],
    template: `<ui-select-trigger label="Assignee" value="Ada Lovelace" open clearable
        @action="onOpen" @clearAction="onClear"></ui-select-trigger>`
})
class SelectTriggerHostComponent {
    opened = 0;
    cleared = 0;
    onOpen = () => { this.opened += 1; };
    onClear = () => { this.cleared += 1; };
}

@Component({
    selector: 'select-trigger-multi-host',
    imports: [SelectTriggerComponent],
    template: `<ui-select-trigger multiple clearable :values="values" :options="options"
        :maxTagCount="maxTags" @removeAction="onRemove" @valuesAction="onValues"
        @changeAction="onChange" @clearAction="onClear"></ui-select-trigger>`
})
class SelectTriggerMultiHostComponent {
    values = ['alpha', 'beta', 'gamma'];
    options = [
        { value: 'alpha', label: 'Alpha' },
        { value: 'beta', label: 'Beta' },
        { value: 'gamma', label: 'Gamma' }
    ];
    maxTags: number | 'responsive' = 2;
    removed: string[] = [];
    valuesChanges: string[][] = [];
    changes: any[] = [];
    clears = 0;
    onRemove = (value: string) => { this.removed.push(value); };
    onValues = (values: string[]) => { this.values = values; this.valuesChanges.push(values.slice()); };
    onChange = (change: any) => { this.changes.push(change); };
    onClear = () => { this.clears += 1; };
}

@Suite('common select trigger DOM accessibility')
export class SelectTriggerDomTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SelectTriggerHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SelectTriggerModule],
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

    protected async mount(): Promise<{ ref: ComponentRef<SelectTriggerHostComponent>; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(SelectTriggerHostComponent, { injector: this.ctx }) as ComponentRef<SelectTriggerHostComponent>;
        await ref.render();
        await Promise.resolve();
        const trigger = ref.hostView.query(SelectTriggerComponent) as ComponentRef<SelectTriggerComponent>;
        return { ref, root: trigger.hostView.rootNodes[0] as HTMLElement };
    }

    @Test('multi trigger renders chips, removes values and clears')
    async multiChips() {
        const multi = await this.mountMulti();
        try {
            const chips = () => Array.from(multi.root.querySelectorAll('.ui-select-chip'));
            expect(chips()).toHaveLength(2);
            expect(multi.root.querySelector('.ui-select-chip-overflow')?.textContent).toContain('+1');
            (multi.root.querySelector('.ui-select-chip-remove') as HTMLElement).click();
            await Promise.resolve();
            expect(multi.ref.instance.values).toEqual(['beta', 'gamma']);
            expect(multi.ref.instance.removed).toEqual(['alpha']);
            expect(multi.ref.instance.changes[0].action).toEqual('remove');
            expect(chips()).toHaveLength(2);
            expect((multi.root.querySelector('.ui-select-chip-overflow') as HTMLElement).classList.contains('is-hidden')).toEqual(true);
            (multi.root.querySelector('.ui-select-clear') as HTMLElement).click();
            await Promise.resolve();
            expect(multi.ref.instance.values).toEqual([]);
            expect(multi.ref.instance.clears).toEqual(1);
            expect(chips()).toHaveLength(0);
            expect(multi.root.querySelector('.ui-select-clear')).toBeFalsy();
        } finally {
            await multi.ctx.close();
        }
    }

    @Test('multi trigger expands overflow, supports Backspace and honours readonly')
    async multiKeyboard() {
        const multi = await this.mountMulti();
        try {
            (multi.root.querySelector('.ui-select-chip-overflow') as HTMLElement).click();
            await Promise.resolve();
            expect(Array.from(multi.root.querySelectorAll('.ui-select-chip'))).toHaveLength(3);
            expect(multi.root.querySelector('.ui-select-chip-overflow')?.textContent).toContain('−');

            multi.root.dispatchEvent(new (multi.root.ownerDocument.defaultView as any).KeyboardEvent('keydown', {
                key: 'Backspace',
                bubbles: true,
                cancelable: true
            }));
            await Promise.resolve();
            expect(multi.ref.instance.values).toEqual(['alpha', 'beta']);

            multi.ref.instance.values = ['alpha', 'beta', 'gamma'];
            multi.trigger.readonly = true;
            await Promise.resolve();
            (multi.root.querySelector('.ui-select-chip-remove') as HTMLElement)?.click();
            await Promise.resolve();
            expect(multi.ref.instance.values).toEqual(['alpha', 'beta', 'gamma']);
            expect(multi.trigger.triggerClass).toContain('is-readonly');
        } finally {
            await multi.ctx.close();
        }
    }

    protected async mountMulti(): Promise<{
        ctx: ApplicationContext;
        ref: ComponentRef<SelectTriggerMultiHostComponent>;
        trigger: SelectTriggerComponent;
        root: HTMLElement;
    }> {
        const ctx = await Application.run(SelectTriggerMultiHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SelectTriggerModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
        const ref = ctx.runners.getRef(SelectTriggerMultiHostComponent) as ComponentRef<SelectTriggerMultiHostComponent>;
        await ref.render();
        await Promise.resolve();
        const trigger = ref.hostView.query(SelectTriggerComponent) as ComponentRef<SelectTriggerComponent>;
        return { ctx, ref, trigger: trigger.instance, root: trigger.hostView.rootNodes[0] as HTMLElement };
    }

    @Test('trigger exposes combobox state and a labelled clear action')
    async combobox() {
        const { root } = await this.mount();
        expect(root.getAttribute('role')).toEqual('combobox');
        expect(root.getAttribute('aria-expanded')).toEqual('true');
        expect(root.getAttribute('aria-label')).toEqual('Assignee');
        const clear = root.querySelector('.ui-select-clear') as HTMLButtonElement;
        expect(clear.tagName).toEqual('BUTTON');
        expect(clear.getAttribute('aria-label')).toEqual('Clear');
        clear.click();
        expect(formatViolations(auditA11y(root, this.ctx.get(DOCUMENT)))).toEqual('');
    }
}
