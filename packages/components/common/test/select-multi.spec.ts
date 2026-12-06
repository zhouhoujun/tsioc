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
        :values="values" @valuesAction="onValues" @removeAction="onRemove"></select-list>`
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

    @Test('maxTagCount keeps the window and toggles the overflow control')
    async overflow() {
        const { select } = await this.mount();
        select.options = [
            { label: 'Alpha', value: 'alpha' },
            { label: 'Beta', value: 'beta' },
            { label: 'Gamma', value: 'gamma' }
        ];
        select.values = ['alpha', 'beta', 'gamma'];
        select.maxTagCount = 2;
        expect(select.visibleLabels.map(item => item.value)).toEqual(['alpha', 'beta']);
        expect(select.overflowLabel).toEqual('+1');
        select.toggleTags();
        expect(select.visibleLabels.map(item => item.value)).toEqual(['alpha', 'beta', 'gamma']);
        expect(select.overflowLabel).toEqual('−');
        select.toggleTags();
        expect(select.overflowLabel).toEqual('+1');
        expect(select.chipWindow.omitted.map(item => item.value)).toEqual(['gamma']);
    }

    @Test('tagRender and optionRender change visible text without changing values')
    async renderers() {
        const { select } = await this.mount();
        select.tagRender = chip => `[${chip.label}]`;
        select.optionRender = option => String(option.label).toUpperCase();
        expect(select.tagLabel(select.selectedLabels[0])).toEqual('[Beta]');
        expect(select.visibleOptions[0].label).toEqual('ALPHA');
        expect(select.optionsJson).toContain('ALPHA');
        expect(select.selectedLabels.map(item => item.value)).toEqual(['beta', 'alpha']);
    }

    @Test('changeAction reports pointer/keyboard actions and keeps legacy callbacks')
    async changes() {
        const { select } = await this.mount();
        const changes: Array<{ action: string; values: string[]; source: string }> = [];
        const legacy: string[] = [];
        select.values = [];
        select.changeAction.subscribe(change => changes.push({
            action: change.action,
            values: change.values.slice(),
            source: change.source
        }));
        select.selectAction.subscribe(value => legacy.push(`select:${value}`));
        select.removeAction.subscribe(value => legacy.push(`remove:${value}`));
        select.choose(0, 'keyboard');
        expect(changes).toEqual([{ action: 'select', values: ['alpha'], source: 'keyboard' }]);
        expect(legacy).toEqual(['select:alpha']);
        select.removeValue('alpha', undefined, 'keyboard');
        expect(changes[1]).toEqual({ action: 'remove', values: [], source: 'keyboard' });
        expect(legacy).toEqual(['select:alpha', 'remove:alpha']);
        select.values = ['beta'];
        select.clearValues(undefined, 'keyboard');
        expect(changes[2]).toEqual({ action: 'clear', values: [], source: 'keyboard' });
    }

    @Test('Backspace removes the last chip and filterSelectedOptions hides chosen rows')
    async keyboardAndFilter() {
        const { select } = await this.mount();
        select.onListboxKeydown({
            key: 'Backspace',
            preventDefault() { },
            stopPropagation() { }
        });
        expect(select.values).toEqual(['beta']);
        select.filterSelectedOptions = true;
        select.values = ['beta'];
        expect(select.displayOptions.map(option => option.value)).toEqual(['alpha']);
        select.filterSelectedOptions = false;
        expect(select.displayOptions.map(option => option.value)).toEqual(['alpha', 'beta']);
    }

    @Test('token separators append tags and reset the query')
    async separators() {
        const { select } = await this.mount();
        select.values = [];
        select.tags = true;
        select.tokenSeparators = [','];
        select.onSearchInput({ target: { value: 'one,two,' } });
        expect(select.values).toEqual(['one', 'two']);
        expect(select.query).toEqual('');
    }

    @Test('disabled and readonly fields reject value mutations')
    async fieldState() {
        const { select } = await this.mount();
        select.disabled = true;
        select.choose(0);
        select.removeValue('alpha');
        expect(select.values).toEqual(['beta', 'alpha']);
        expect(select.stateClass).toContain('is-disabled');
        select.disabled = false;
        select.readonly = true;
        select.choose(0);
        select.clearValues();
        expect(select.values).toEqual(['beta', 'alpha']);
        expect(select.stateClass).toContain('is-readonly');
    }

    @Test('overflow control expands and collapses chips in the DOM')
    async overflowDom() {
        const { select, root } = await this.mount();
        select.options = [
            { label: 'Alpha', value: 'alpha' },
            { label: 'Beta', value: 'beta' },
            { label: 'Gamma', value: 'gamma' }
        ];
        select.values = ['alpha', 'beta', 'gamma'];
        select.maxTagCount = 2;
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(root.querySelectorAll('.select-value')).toHaveLength(2);
        expect(root.querySelector('.select-overflow')?.textContent).toContain('+1');
        (root.querySelector('.select-overflow') as HTMLElement).click();
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(root.querySelectorAll('.select-value')).toHaveLength(3);
        expect(root.querySelector('.select-overflow')?.textContent).toContain('−');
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
