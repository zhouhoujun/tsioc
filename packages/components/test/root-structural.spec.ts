import expect = require('expect');
import { AfterEach, BeforeEach, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '../src';
import { ConsoleRenderer, ConsoleTemplateModule } from '../console/src';

/**
 * Console counterpart of `html/test/root-structural.spec.ts`: a template root
 * that is itself `v-if` / `v-for` becomes a `v-container` anchor whose branch
 * views are inserted as siblings of the anchor. The virtual renderer has no
 * parser wrapper, so this path must keep working even though the DOM parser
 * needed a fix for the same contract.
 */
@Component({
    selector: 'console-root-if',
    template: `<div class="root" v-if="visible"><span class="inner">ROOT-IF</span></div>`
})
export class ConsoleRootIfProbe {
    visible = true;
}

@Component({
    selector: 'console-root-for',
    template: `<span class="row" v-for="item in items">{{item}}</span>`
})
export class ConsoleRootForProbe {
    items = ['A', 'B'];
}

async function settle(): Promise<void> {
    for (let index = 0; index < 16; index++) {
        await Promise.resolve();
    }
}

@Suite('console root-level structural directives')
export class ConsoleRootStructuralTest {
    ctx!: ApplicationContext;

    @BeforeEach()
    async init() {
        this.ctx = await Application.run(ConsoleRootIfProbe, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
    }

    @AfterEach()
    async clean() {
        await this.ctx?.close();
    }

    private lines(ref: ComponentRef<any>): string {
        const renderer = this.ctx.get(ConsoleRenderer);
        const anchor: any = ref.hostView.rootNodes[0];
        const parent: any = anchor?.parentNode;
        return parent ? renderer.renderToLines(parent).join('\n') : '';
    }

    @Test('a root v-if renders and toggles')
    async rootIf() {
        const ref = this.ctx.runners.getRef(ConsoleRootIfProbe) as ComponentRef<ConsoleRootIfProbe>;
        await settle();
        expect(this.lines(ref)).toContain('ROOT-IF');

        ref.instance.visible = false;
        await settle();
        expect(this.lines(ref)).not.toContain('ROOT-IF');

        ref.instance.visible = true;
        await settle();
        expect(this.lines(ref)).toContain('ROOT-IF');
    }

    @Test('a root v-for renders every row and follows a replaced list')
    async rootFor() {
        await this.ctx.close();
        this.ctx = await Application.run(ConsoleRootForProbe, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        const ref = this.ctx.runners.getRef(ConsoleRootForProbe) as ComponentRef<ConsoleRootForProbe>;
        await settle();
        expect(this.lines(ref)).toContain('A');
        expect(this.lines(ref)).toContain('B');

        ref.instance.items = ['A', 'B', 'C'];
        await settle();
        expect(this.lines(ref)).toContain('C');
    }
}
