import { Application } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleTemplateModule } from '../src';
import { TuiRenderer } from '../src/tui';

@Component({
    selector: 'pty-golden-host',
    template: `
    <div class="console-panel">
        <p class="list-panel-title">TUI PTY golden</p>
        <p class="tab-bar"><span class="tab">Alpha</span><span class="tab-close">✕</span><span class="tab-new">+</span></p>
        <p class="ui-button" data-plain="false">Save</p>
        <p class="status-list-row" data-status="ok"><span class="status-list-status">ok</span><span class="status-list-label">Service</span></p>
    </div>`
})
class PtyGoldenHostComponent { }

async function main(): Promise<void> {
    const ctx = await Application.run(PtyGoldenHostComponent, {
        deps: [ConsoleTemplateModule, ComponentsModule]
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
