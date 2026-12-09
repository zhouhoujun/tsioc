import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AutoCompleteComponent, AutoCompleteModule } from '../autocomplete';

@Component({
    selector: 'autocomplete-host',
    imports: [AutoCompleteComponent],
    template: `<ui-autocomplete :options="options" :value="query" ariaLabel="Search"
        :values="values" @changeAction="onInput" @selectAction="onSelect"
        @removeAction="onRemoveValue"></ui-autocomplete>`
})
class AutoCompleteHostComponent {
    query = '';
    selected = '';
    values: string[] = [];
    removed: string[] = [];
    options = [
        { label: 'Alpha', value: 'a' },
        { label: 'Beta', value: 'b' },
        { label: 'Delta', value: 'd', disabled: true }
    ];
    onInput = (value: string) => { this.query = value; };
    onSelect = (value: string) => {
        this.selected = value;
        if (!this.values.includes(value)) {
            this.values = [...this.values, value];
        }
    };
    onRemoveValue = (value: string) => {
        this.removed.push(value);
        this.values = this.values.filter(item => item !== value);
    };
}

@Suite('common autocomplete')
export class AutoCompleteTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(AutoCompleteHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, AutoCompleteModule],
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

    protected async mount(): Promise<{ root: HTMLElement; host: AutoCompleteHostComponent; component: ComponentRef<AutoCompleteComponent> }> {
        const ref = this.ctx.get(ComponentFactory).create(AutoCompleteHostComponent, {
            injector: this.ctx
        }) as ComponentRef<AutoCompleteHostComponent>;
        await ref.render();
        await Promise.resolve();
        const component = ref.hostView.query(AutoCompleteComponent) as ComponentRef<AutoCompleteComponent>;
        return { root: component.hostView.rootNodes[0] as HTMLElement, host: ref.instance as AutoCompleteHostComponent, component };
    }

    @Test('selection policy controls outside dismissal')
    async selectionPolicy() {
        const { root, component } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        doc.body.appendChild(root);
        try {
            expect(component.instance.selectionPolicy.outside).toEqual(true);
            component.instance.policy = { outside: false, escape: false };
            expect(component.instance.selectionPolicy.outside).toEqual(false);
            expect(component.instance.selectionPolicy.escape).toEqual(false);

            component.instance.open = true;
            for (let index = 0; index < 4; index++) await Promise.resolve();
            doc.body.dispatchEvent(new (doc.defaultView as any).MouseEvent('pointerdown', { bubbles: true }));
            expect(component.instance.open).toEqual(true);

            component.instance.policy = { outside: true };
            await Promise.resolve();
            doc.body.dispatchEvent(new (doc.defaultView as any).MouseEvent('pointerdown', { bubbles: true }));
            expect(component.instance.open).toEqual(false);
        } finally {
            root.remove();
        }
    }

    @Test('filters, roves options and selects with the keyboard')
    async keyboardSelection() {
        const { root, host } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;
        const options = () => Array.from(root.querySelectorAll('.ui-autocomplete-option') as NodeListOf<HTMLElement>);

        expect(input.getAttribute('role')).toEqual('combobox');
        expect(input.getAttribute('aria-label')).toEqual('Search');
        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        expect(input.getAttribute('aria-expanded')).toEqual('true');
        expect(root.querySelector('.ui-autocomplete-panel')?.getAttribute('role')).toEqual('listbox');
        expect(options().length).toEqual(3);
        expect(options()[0].getAttribute('aria-selected')).toEqual('true');

        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'End', bubbles: true }));
        await Promise.resolve();
        expect(options()[1].getAttribute('aria-selected')).toEqual('true');
        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
        await Promise.resolve();
        expect(options()[0].getAttribute('aria-selected')).toEqual('true');

        input.value = 'a';
        input.dispatchEvent(new (doc.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        expect(host.query).toEqual('a');

        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await Promise.resolve();
        expect(options()[1].getAttribute('aria-selected')).toEqual('true');
        expect(input.getAttribute('aria-activedescendant')).toEqual(options()[1].id);

        // Delta is disabled, so the next ArrowDown wraps to Alpha.
        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await Promise.resolve();
        expect(options()[2].getAttribute('aria-selected')).toEqual('false');

        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await Promise.resolve();
        expect(host.selected).toEqual('a');
        expect(input.value).toEqual('a');
        expect(root.querySelector('.ui-autocomplete-panel')).toBeFalsy();
    }

    @Test('renders group headers without breaking keyboard selection')
    async groupedOptions() {
        const { root, host, component } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;
        component.instance.options = [
            { label: 'Alpha', value: 'a', group: 'Letters' },
            { label: 'Beta', value: 'b', group: 'Letters' },
            { label: 'One', value: '1', group: 'Numbers' }
        ];
        await Promise.resolve();

        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        const groups = Array.from(root.querySelectorAll('.ui-autocomplete-group'))
            .map(item => item.textContent);
        expect(groups).toEqual(['Letters', 'Numbers']);
        expect(root.querySelectorAll('.ui-autocomplete-option').length).toBe(3);

        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await Promise.resolve();
        expect(host.selected).toBe('b');
    }

    @Test('supports multi-select values with removable chips')
    async multipleValues() {
        const { root, component, host } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;
        component.instance.multiple = true;
        host.values = ['a'];
        component.instance.options = [
            { label: 'Alpha', value: 'a' },
            { label: 'Beta', value: 'b' }
        ];
        await Promise.resolve();
        await Promise.resolve();

        expect(root.querySelector('.ui-autocomplete-control .ui-autocomplete-value')).toBeTruthy();
        expect(root.querySelector('.ui-autocomplete-value-label')?.textContent).toBe('Alpha');
        const remove = root.querySelector('.ui-autocomplete-value-remove') as HTMLElement;
        expect(remove).toBeTruthy();

        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        expect(input.getAttribute('aria-expanded')).toBe('true');
        expect(root.querySelector('.ui-autocomplete-panel')?.getAttribute('aria-multiselectable')).toBe('true');
        const options = Array.from(root.querySelectorAll('.ui-autocomplete-option')) as HTMLElement[];
        expect(options[0].getAttribute('aria-selected')).toBe('true');
        (options[1] as HTMLElement).click();
        await Promise.resolve();
        expect(host.selected).toEqual('b');
        expect(host.values).toEqual(['a', 'b']);
        remove.click();
        for (let index = 0; index < 6; index++) await Promise.resolve();
        expect(host.removed).toEqual(['a']);
        expect(host.values).toEqual(['b']);
        expect(Array.from(root.querySelectorAll('.ui-autocomplete-value-label'))
            .map(node => node.textContent)).toEqual(['Beta']);
        host.values = [];
        for (let index = 0; index < 6; index++) await Promise.resolve();
        expect(root.querySelectorAll('.ui-autocomplete-value').length).toBe(0);

        // Selecting a second value must append one chip, not re-render the
        // whole list and leave duplicate rows behind.
        component.instance.values = ['a', 'b'];
        await Promise.resolve();
        await Promise.resolve();
        expect(Array.from(root.querySelectorAll('.ui-autocomplete-value-label'))
            .map(node => node.textContent)).toEqual(['Alpha', 'Beta']);
        expect(root.querySelectorAll('.ui-autocomplete-value').length).toBe(2);
    }

    @Test('multi chips support overflow, Backspace and selection change payloads')
    async multiOverflow() {
        const { root, component } = await this.mount();
        const instance = component.instance;
        const removed: string[] = [];
        const changes: any[] = [];
        instance.multiple = true;
        instance.maxTagCount = 2;
        instance.values = ['a', 'b', 'c'];
        instance.options = [
            { label: 'Alpha', value: 'a' },
            { label: 'Beta', value: 'b' },
            { label: 'Gamma', value: 'c' }
        ];
        instance.tagRender = chip => `[${chip.label}]`;
        instance.removeAction.subscribe(value => removed.push(value));
        instance.selectionChangeAction.subscribe(change => changes.push(change));
        for (let index = 0; index < 4; index++) await Promise.resolve();

        expect(Array.from(root.querySelectorAll('.ui-autocomplete-value-label'))
            .map(node => node.textContent)).toEqual(['[Alpha]', '[Beta]']);
        expect(root.querySelector('.ui-autocomplete-value-overflow')?.textContent).toContain('+1');
        (root.querySelector('.ui-autocomplete-value-overflow') as HTMLElement).click();
        await Promise.resolve();
        expect(root.querySelectorAll('.ui-autocomplete-value')).toHaveLength(3);
        expect(root.querySelector('.ui-autocomplete-value-overflow')?.textContent).toContain('−');

        instance.onKeydown({ key: 'Backspace', preventDefault() { } });
        expect(removed).toEqual(['c']);
        expect(changes[0].action).toEqual('remove');
        expect(changes[0].values).toEqual(['a', 'b']);
    }

    @Test('readonly blocks typing and chip removal')
    async readonly() {
        const { root, component, host } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;
        component.instance.multiple = true;
        component.instance.readonly = true;
        host.values = ['a'];
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(input.getAttribute('aria-readonly')).toEqual('true');
        expect(root.querySelector('.ui-autocomplete-value-remove')).toBeFalsy();
        input.value = 'changed';
        input.dispatchEvent(new (doc.defaultView as any).Event('input', { bubbles: true }));
        for (let index = 0; index < 4; index++) await Promise.resolve();
        expect(host.query).toEqual('');
    }

    @Test('loads options asynchronously and ignores stale responses')
    async asyncOptions() {
        const { root, component } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;
        let releaseA: ((options: any[]) => void) | undefined;
        component.instance.loadOptions = (query: string) => {
            if (query === 'a') {
                return new Promise(resolve => { releaseA = resolve; });
            }
            if (query === 'b') {
                return Promise.resolve([{ label: 'Bravo', value: 'b' }]);
            }
            return Promise.resolve([{ label: 'All', value: 'all' }]);
        };

        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        await Promise.resolve();
        expect(root.querySelectorAll('.ui-autocomplete-option').length).toEqual(1);
        expect(root.textContent).toContain('All');

        input.value = 'a';
        input.dispatchEvent(new (doc.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        expect(root.querySelector('.ui-autocomplete-loading')?.textContent).toContain('Loading');
        input.value = 'b';
        input.dispatchEvent(new (doc.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        await Promise.resolve();
        expect(root.textContent).toContain('Bravo');
        // A late response from the superseded query must not replace Bravo.
        releaseA?.([{ label: 'Stale A', value: 'a' }]);
        await Promise.resolve();
        await Promise.resolve();
        expect(root.textContent).toContain('Bravo');
        expect(root.textContent).not.toContain('Stale A');
    }

    @Test('Escape closes, clicks select and empty options are announced')
    async escapeClickAndEmpty() {
        const { root, host, component } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        const input = root.querySelector('.ui-autocomplete-input') as HTMLInputElement;

        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        input.dispatchEvent(new (doc.defaultView as any).KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await Promise.resolve();
        expect(input.getAttribute('aria-expanded')).toEqual('false');

        input.dispatchEvent(new (doc.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        (root.querySelectorAll('.ui-autocomplete-option')[1] as HTMLElement).click();
        expect(host.selected).toEqual('b');

        host.options = [];
        (component.instance as any).open = true;
        await Promise.resolve();
        expect(root.querySelector('.ui-autocomplete-empty')?.textContent).toEqual('No suggestions');
        expect(component.instance.open).toEqual(true);
    }
}
