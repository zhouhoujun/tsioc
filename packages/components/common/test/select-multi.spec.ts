import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SelectComponent, SelectModule } from '../select';

@Component({
    selector: 'select-multi-host',
    imports: [SelectComponent],
    template: `<select-list title="Assignees" :options="options" multiple searchable clearable tags
        :values="values" :valuesAction="onValues" :removeAction="onRemove"></select-list>`
})
class SelectMultiHostComponent {
    options = [
        { label: 'Alpha', value: 'alpha' },
        { label: 'Beta', value: 'beta' }
    ];
    values = ['beta', 'alpha'];
    changes: string[][] = [];
    removed: string[] = [];
    onValues = (values: string[]) => { this.values = values; this.changes.push(values); };
    onRemove = (value: string) => { this.removed.push(value); };
}

@Suite('common select multiple display')
export class SelectMultiDisplayTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SelectMultiHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SelectModule],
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
        ref: ComponentRef<SelectMultiHostComponent>;
        select: SelectComponent;
        root: HTMLElement;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(SelectMultiHostComponent, { injector: this.ctx }) as ComponentRef<SelectMultiHostComponent>;
        await ref.render();
        for (let index = 0; index < 4; index++) {
            await Promise.resolve();
        }
        const selectRef = ref.hostView.query(SelectComponent) as ComponentRef<SelectComponent>;
        return { ref, select: selectRef.instance, root: selectRef.hostView.rootNodes[0] as HTMLElement };
    }

    @Test('selected chips render in host value order and remove updates values')
    async chips() {
        const { ref, select, root } = await this.mount();
        const chips = () => Array.from(root.querySelectorAll('.select-value')).map(node => node.textContent?.trim());
        expect(chips()[0]).toContain('Beta');
        expect(chips()[1]).toContain('Alpha');
        expect((root.querySelector('.select-value-remove') as HTMLElement).getAttribute('aria-label'))
            .toContain('Remove Beta');

        (root.querySelector('.select-value-remove') as HTMLElement).click();
        await Promise.resolve();
        expect(select.values).toEqual(['alpha']);
        expect(ref.instance.values).toEqual(['alpha']);
        expect(ref.instance.removed).toEqual(['beta']);
        expect(chips()).toHaveLength(1);
        expect(chips()[0]).toContain('Alpha');
    }

    @Test('page keys move by the visible window and clamp at the ends')
    async pageKeys() {
        const { select } = await this.mount();
        select.options = [
            { label: 'Alpha', value: 'alpha' },
            { label: 'Beta', value: 'beta' },
            { label: 'Gamma', value: 'gamma' },
            { label: 'Delta', value: 'delta' }
        ];
        select.visibleCount = 2;
        select.selectedIndex = 0;
        select.onListboxKeydown({ key: 'PageDown', preventDefault() { } });
        expect(select.selectedIndex).toEqual(2);
        select.onListboxKeydown({ key: 'PageDown', preventDefault() { } });
        expect(select.selectedIndex).toEqual(3);
        select.onListboxKeydown({ key: 'PageUp', preventDefault() { } });
        expect(select.selectedIndex).toEqual(1);
    }

    @Test('installs opaque select skin instead of relying on host CSS')
    async skin() {
        const { root } = await this.mount();
        const style = root.ownerDocument.getElementById('tsdi-select-styles');
        expect(style).toBeTruthy();
        const css = style?.textContent || '';
        expect(css).toContain('.select-list .select-core { display: none; }');
        expect(css).toContain('background: var(--ui-popover-bg, var(--ui-dialog-bg, var(--ui-card-bg, var(--ui-bg, Canvas))))');
        const core = root.querySelector('.select-core') as HTMLElement;
        const view = root.ownerDocument.defaultView;
        expect(view?.getComputedStyle(core).display).toEqual('none');
        expect(css).toContain('.select-rows {');
        expect(css).toContain('background: inherit;');
    }

    @Test('tags become visible chips after selection')
    async tags() {
        const { ref, select, root } = await this.mount();
        select.values = [];
        ref.instance.values = [];
        select.setQuery('custom');
        await Promise.resolve();
        const tag = Array.from(root.querySelectorAll('.select-option'))
            .find(node => node.textContent?.includes('custom')) as HTMLElement;
        expect(tag).toBeTruthy();
        tag.click();
        await Promise.resolve();
        expect(select.values).toContain('custom');
        expect(select.selectedLabels).toEqual([{ value: 'custom', label: 'custom' }]);
        expect(Array.from(root.querySelectorAll('.select-value'))
            .some(node => node.textContent?.includes('custom'))).toEqual(true);
    }
}
