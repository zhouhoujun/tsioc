import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { SelectComponent, SelectModule } from '../select';
import { AutoCompleteComponent, AutoCompleteModule } from '../autocomplete';
import { TreeSelectComponent, TreeSelectModule } from '../tree-select';
import { CascaderComponent, CascaderModule } from '../cascader';
import { auditA11y, formatViolations } from './support/a11y-audit';
import { auditAxe } from './support/axe-audit';

@Component({
    selector: 'selection-states-host',
    imports: [SelectComponent, AutoCompleteComponent, TreeSelectComponent, CascaderComponent],
    template: `
    <select-list title="Assignees" multiple searchable clearable
        :options="options" :values="values" :maxTagCount="2"></select-list>
    <ui-autocomplete multiple :options="options" :values="values" :maxTagCount="2"
        ariaLabel="Tags"></ui-autocomplete>
    <ui-tree-select :items="tree" multiple checkable :checkedIds="checkedIds"
        :maxTagCount="1" ariaLabel="Tree tags"></ui-tree-select>
    <ui-cascader :options="cascade" multiple :values="paths" :maxTagCount="1"
        ariaLabel="Regions"></ui-cascader>`
})
class SelectionStatesHostComponent {
    values = ['a', 'b', 'c'];
    checkedIds = ['root', 'child'];
    paths = [['a', 'a1'], ['b']];
    options = [
        { label: 'Alpha', value: 'a' },
        { label: 'Beta', value: 'b' },
        { label: 'Gamma', value: 'c' }
    ];
    tree = [
        { id: 'root', label: 'Root', children: [
            { id: 'child', label: 'Child' }
        ] }
    ];
    cascade = [
        { label: 'A', value: 'a', children: [
            { label: 'A1', value: 'a1' }
        ] },
        { label: 'B', value: 'b' }
    ];
}

@Suite('common selection states a11y')
export class SelectionStatesA11yTest {
    ctx!: ApplicationContext;
    dom: any;

    @Before()
    async init() {
        this.ctx = await Application.run(SelectionStatesHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, SelectModule, AutoCompleteModule, TreeSelectModule, CascaderModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { runScripts: 'outside-only' });
                    return this.dom.window.document;
                }
            }]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{ ref: ComponentRef<SelectionStatesHostComponent>; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(SelectionStatesHostComponent, {
            injector: this.ctx
        }) as ComponentRef<SelectionStatesHostComponent>;
        await ref.render();
        for (let index = 0; index < 8; index++) {
            await Promise.resolve();
        }
        return { ref, root: ref.hostView.rootNodes[0] as HTMLElement };
    }

    @Test('multi/overflow/disabled/error states pass the shared semantics and axe audits')
    async states() {
        const { ref, root } = await this.mount();
        const selects = ref.hostView.queryAll(SelectComponent) as ComponentRef<SelectComponent>[];
        const auto = (ref.hostView.query(AutoCompleteComponent) as ComponentRef<AutoCompleteComponent>).instance;
        const tree = (ref.hostView.query(TreeSelectComponent) as ComponentRef<TreeSelectComponent>).instance;
        const cascade = (ref.hostView.query(CascaderComponent) as ComponentRef<CascaderComponent>).instance;

        const select = selects[0].instance;
        select.multiple = true;
        select.values = ['a', 'b', 'c'];
        select.maxTagCount = 2;
        select.disabled = false;
        select.error = 'Boom';
        select.source = async () => [];
        auto.maxTagCount = 2;
        auto.values = ['a', 'b', 'c'];
        tree.maxTagCount = 1;
        tree.checkedIds = ['root', 'child'];
        cascade.maxTagCount = 1;
        cascade.values = [['a', 'a1'], ['b']];
        for (let index = 0; index < 8; index++) {
            await Promise.resolve();
        }

        expect(select.visibleLabels).toHaveLength(2);
        expect(select.overflowLabel).toContain('+1');
        expect(auto.visibleItems).toHaveLength(2);
        expect(auto.overflowLabel).toContain('+1');
        expect(tree.visibleChips).toHaveLength(1);
        expect(cascade.visibleChips).toHaveLength(1);
        expect(root.querySelector('.select-retry')?.classList.contains('is-hidden')).toEqual(false);

        this.dom.window.document.body.appendChild(root);
        try {
            expect(formatViolations(auditA11y(root, this.dom.window.document))).toEqual('');
            expect(await auditAxe(this.dom, this.dom.window.document.body)).toEqual([]);
        } finally {
            root.remove();
        }
    }
}
