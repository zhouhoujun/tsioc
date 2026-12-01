import { Application } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleTemplateModule } from '../src';
import { TuiRenderer } from '../src/tui';
import { SelectComponent, SelectModule } from '@tsdi/components/common/select';
import { AutoCompleteComponent, AutoCompleteModule } from '@tsdi/components/common/autocomplete';
import { TabBarComponent, TabBarModule } from '@tsdi/components/common/tab-bar';
import { DataTableComponent, DataTableModule } from '@tsdi/components/common/data-table';

@Component({
    selector: 'pty-golden-host',
    imports: [SelectComponent, AutoCompleteComponent, TabBarComponent, DataTableComponent],
    template: `
    <div class="console-panel">
        <p class="list-panel-title">TUI PTY golden</p>
        <p class="tab-bar"><span class="tab">Alpha</span><span class="tab-close">✕</span><span class="tab-new">+</span></p>
        <p class="ui-button" data-plain="false">Save</p>
        <p class="status-list-row" data-status="ok"><span class="status-list-status">ok</span><span class="status-list-label">Service</span></p>
        <select-list title="Assignees" meta="2 selected" multiple :options="options" :values="values" :visibleCount="2"></select-list>
        <ui-autocomplete multiple :options="autoOptions" :values="autoValues"
            :maxTagCount="2" ariaLabel="Tags"></ui-autocomplete>
        <ui-tab-bar :source="tabSource"></ui-tab-bar>
        <ui-data-table caption="Runs" :columns="columns" :rows="rows"></ui-data-table>
    </div>`
})
class PtyGoldenHostComponent {
    options = [
        { label: 'Alpha', value: 'alpha' },
        { label: 'Beta', value: 'beta' },
        { label: 'Gamma', value: 'gamma' }
    ];
    values = ['beta', 'alpha'];
    autoOptions = [
        { label: 'Alpha', value: 'a' },
        { label: 'Beta', value: 'b' },
        { label: 'Gamma', value: 'c' }
    ];
    autoValues = ['a', 'b', 'c'];
    tabSource = {
        visible: true,
        windowed: true,
        items: [{ id: 'a', label: 'Alpha', active: true }, { id: 'b', label: 'Beta' }],
        overflowItems: [
            { id: 'a', label: 'Alpha', active: true },
            { id: 'b', label: 'Beta' },
            { id: 'c', label: 'Gamma' }
        ]
    };
    columns = [
        { key: 'name', label: 'Name', sortable: true },
        { key: 'status', label: 'Status' }
    ];
    rows = [
        { id: 'one', name: 'build', status: 'done' },
        { id: 'two', name: 'test', status: 'running' }
    ];
}

async function main(): Promise<void> {
    const ctx = await Application.run(PtyGoldenHostComponent, {
        deps: [ConsoleTemplateModule, ComponentsModule, SelectModule, AutoCompleteModule, TabBarModule, DataTableModule]
    });
    try {
        const ref = ctx.runners.getRef(PtyGoldenHostComponent) as ComponentRef<PtyGoldenHostComponent>;
        await ref.render();
        const renderer = ctx.get(TuiRenderer) as TuiRenderer;
        const layout = renderer.renderToTuiLayout(ref.hostView.rootNodes as any, { width: 40 });
        process.stdout.write(`TTY=${process.stdout.isTTY ? 'true' : 'false'}\n`);
        process.stdout.write(`${layout.lines.join('\n')}\n`);
    } finally {
        await ctx.close();
    }
}

main().catch(error => {
    console.error(error);
    process.exit(1);
});
