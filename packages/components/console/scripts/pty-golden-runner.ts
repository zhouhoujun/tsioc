import { Application } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleTemplateModule } from '../src';
import { TuiRenderer } from '../src/tui';
import { SelectComponent, SelectModule } from '@tsdi/components/common/select';

@Component({
    selector: 'pty-golden-host',
    imports: [SelectComponent],
    template: `
    <div class="console-panel">
        <p class="list-panel-title">TUI PTY golden</p>
        <p class="tab-bar"><span class="tab">Alpha</span><span class="tab-close">✕</span><span class="tab-new">+</span></p>
        <p class="ui-button" data-plain="false">Save</p>
        <p class="status-list-row" data-status="ok"><span class="status-list-status">ok</span><span class="status-list-label">Service</span></p>
        <select-list title="Assignees" meta="2 selected" multiple :options="options" :values="values" :visibleCount="2"></select-list>
    </div>`
})
class PtyGoldenHostComponent {
    options = [
        { label: 'Alpha', value: 'alpha' },
        { label: 'Beta', value: 'beta' },
        { label: 'Gamma', value: 'gamma' }
    ];
    values = ['beta', 'alpha'];
}

async function main(): Promise<void> {
    const ctx = await Application.run(PtyGoldenHostComponent, {
        deps: [ConsoleTemplateModule, ComponentsModule, SelectModule]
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
