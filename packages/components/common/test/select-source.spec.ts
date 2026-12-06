import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SelectComponent, SelectModule, SelectOption } from '../select';

@Component({
    selector: 'select-source-host',
    imports: [SelectComponent],
    template: `<select-list title="Remote" searchable :options="[]" :source="source"
        :debounce="0" :cacheSize="4" @searchAction="onSearch"></select-list>`
})
class SelectSourceHostComponent {
    calls: string[] = [];
    searches: string[] = [];
    fail = true;
    source = async (query: string): Promise<SelectOption[]> => {
        this.calls.push(query);
        if (query === 'fail' && this.fail) {
            throw new Error('boom');
        }
        if (!query) {
            return [];
        }
        return [
            { label: `${query}-one`, value: `${query}-1` },
            { label: `${query}-two`, value: `${query}-2` }
        ];
    };
    onSearch = (query: string) => { this.searches.push(query); };
}

@Suite('common select async source')
export class SelectSourceTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SelectSourceHostComponent, {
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
        ref: ComponentRef<SelectSourceHostComponent>;
        select: SelectComponent;
        root: HTMLElement;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(SelectSourceHostComponent, { injector: this.ctx }) as ComponentRef<SelectSourceHostComponent>;
        await ref.render();
        await Promise.resolve();
        const selectRef = ref.hostView.query(SelectComponent) as ComponentRef<SelectComponent>;
        return { ref, select: selectRef.instance, root: selectRef.hostView.rootNodes[0] as HTMLElement };
    }

    protected async settle(): Promise<void> {
        for (let index = 0; index < 12; index++) {
            await Promise.resolve();
        }
    }

    @Test('loads through source, reports loading and caches repeated queries')
    async loads() {
        const { ref, select } = await this.mount();
        select.setQuery('al');
        expect(select.loading).toEqual(true);
        await this.settle();
        expect(select.loading).toEqual(false);
        expect(select.displayOptions.map(option => option.value)).toEqual(['al-1', 'al-2']);
        expect(ref.instance.searches).toContain('al');
        expect(ref.instance.calls.filter(query => query === 'al')).toHaveLength(1);

        await this.settle();
        select.loadSource('al');
        await this.settle();
        expect(ref.instance.calls.filter(query => query === 'al')).toHaveLength(1);
    }

    @Test('surfaces source errors and retries from the DOM control')
    async retries() {
        const { ref, select, root } = await this.mount();
        select.setQuery('fail');
        await this.settle();
        expect(select.error).toEqual('boom');
        expect(select.displayOptions).toEqual([]);
        const retry = root.querySelector('.select-retry') as HTMLElement;
        expect(retry.classList.contains('is-hidden')).toEqual(false);

        ref.instance.fail = false;
        retry.click();
        await this.settle();
        expect(select.error).toEqual('');
        expect(select.displayOptions.map(option => option.value)).toEqual(['fail-1', 'fail-2']);
    }

    @Test('filterOption overrides local matching and false disables it')
    async filtering() {
        const { select } = await this.mount();
        select.filterOption = option => String(option.label).includes('one');
        select.setQuery('al');
        await this.settle();
        expect(select.displayOptions.map(option => option.value)).toEqual(['al-1']);
        select.filterOption = false;
        select.setQuery('al');
        await this.settle();
        expect(select.displayOptions.map(option => option.value)).toEqual(['al-1', 'al-2']);
    }
}
