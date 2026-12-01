import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleTemplateModule } from '../src';
import { TuiRenderer } from '../src/tui';
import { SelectComponent, SelectModule } from '@tsdi/components/common/select';

@Component({
    selector: 'select-list-console-host',
    imports: [SelectComponent],
    template: `<select-list title="Assignees" meta="2 selected" multiple searchable
        :options="options" :values="values" :visibleCount="3" :selectedIndex="1"></select-list>`
})
class SelectListConsoleHostComponent {
    options = [
        { label: 'Alpha', value: 'alpha' },
        { label: 'Beta', value: 'beta' },
        { label: 'Gamma', value: 'gamma' }
    ];
    values = ['beta', 'alpha'];
}

@Suite('common select list console rendering')
export class SelectListConsoleTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(SelectListConsoleHostComponent, {
            deps: [ConsoleTemplateModule, ComponentsModule, SelectModule]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{
        ref: ComponentRef<SelectListConsoleHostComponent>;
        select: SelectComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory)
            .create(SelectListConsoleHostComponent, { injector: this.ctx }) as ComponentRef<SelectListConsoleHostComponent>;
        await ref.render();
        await Promise.resolve();
        const selectRef = ref.hostView.query(SelectComponent) as ComponentRef<SelectComponent>;
        return { ref, select: selectRef.instance };
    }

    @Test('paints one title, selected markers and the active row independently')
    async selectedMarkers() {
        const { ref } = await this.mount();
        const lines = new TuiRenderer().renderToTuiLines(ref.hostView.rootNodes[0] as any, { width: 40 });
        const output = lines.map(line => String(line).replace(/\x1b\[[0-9;]*m/g, '')).join('\n');

        expect(output.split('Assignees').length - 1).toEqual(1);
        expect(output).toContain('› 2. ✓ Beta');
        expect(output).toContain('  1. ✓ Alpha');
        expect(output).toContain('  3.   Gamma');
        expect(output).toContain('Beta✕');
        expect(output).toContain('Alpha✕');
    }

    @Test('keeps title, chips and search before the option list')
    async readingOrder() {
        const { ref } = await this.mount();
        const lines = new TuiRenderer().renderToTuiLines(ref.hostView.rootNodes[0] as any, { width: 40 })
            .map(line => String(line).replace(/\x1b\[[0-9;]*m/g, ''));
        const title = lines.findIndex(line => line.includes('Assignees'));
        const meta = lines.findIndex(line => line.includes('2 selected'));
        const chip = lines.findIndex(line => line.includes('Beta'));
        const search = lines.findIndex(line => line.includes('Search'));
        const option = lines.findIndex(line => line.includes('1. ✓ Alpha'));

        expect(title).toBeGreaterThanOrEqual(0);
        expect(title).toBeLessThan(meta);
        expect(meta).toBeLessThan(chip);
        expect(chip).toBeLessThan(search);
        expect(search).toBeLessThan(option);
    }
}
