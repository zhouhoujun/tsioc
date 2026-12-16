import expect = require('expect');
import { AfterEach, BeforeEach, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { DOCUMENT } from '@tsdi/common';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '../src';

/**
 * A template root that is itself a structural directive (`v-if` / `v-for`)
 * compiles to a `v-container` anchor replacing the root node. The DOM parser
 * used to hand back nodes still attached to its throwaway wrapper, so the
 * compiler saw a parent for the root node and kept the element itself as the
 * root while stripping its children. The first mount of a template rendered
 * empty and only later (template-IR cached, detached nodes) mounts recovered.
 */
@Component({
    selector: 'root-if-probe',
    template: `<div class="root" v-if="visible"><span class="inner">ROOT-IF</span></div>`
})
export class RootIfProbe {
    visible = true;
}

@Component({
    selector: 'root-branch-probe',
    template: `<div class="primary" v-if="primary"><span class="inner">PRIMARY</span></div><div class="secondary" v-else><span class="inner">SECONDARY</span></div>`
})
export class RootBranchProbe {
    primary = true;
}

@Component({
    selector: 'root-for-probe',
    template: `<span class="row" v-for="item in items">{{item}}</span>`
})
export class RootForProbe {
    items = ['A', 'B'];
}

@Component({
    selector: 'root-if-child',
    template: `<div class="child" v-if="open"><span class="inner">CHILD</span></div>`
})
export class RootIfChild {
    open = true;
}

@Component({
    selector: 'root-if-host',
    imports: [RootIfChild],
    template: `<main class="outer"><root-if-child></root-if-child><span class="tail">TAIL</span></main>`
})
export class RootIfHost {
}

async function settle(): Promise<void> {
    for (let index = 0; index < 16; index++) {
        await Promise.resolve();
    }
}

@Suite('HTML root-level structural directives')
export class HtmlRootStructuralTest {
    ctx!: ApplicationContext;
    doc!: any;

    @BeforeEach()
    async init() {
        const { JSDOM } = require('jsdom');
        this.doc = new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
    }

    @AfterEach()
    async clean() {
        await this.ctx?.close();
    }

    private async mount<T>(type: any): Promise<ComponentRef<T>> {
        this.ctx = await Application.run(type, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: this.doc }]
        });
        await settle();
        return this.ctx.runners.getRef(type) as ComponentRef<T>;
    }

    private host(ref: ComponentRef<any>): any {
        return (ref as any)._elementRef?.nativeElement;
    }

    @Test('a root v-if renders its children on the first mount and toggles')
    async rootIfRenders() {
        const ref = await this.mount<RootIfProbe>(RootIfProbe);
        const host = this.host(ref);
        expect(host.querySelector('.inner')?.textContent).toEqual('ROOT-IF');

        ref.instance.visible = false;
        await settle();
        expect(host.querySelector('.inner')).toEqual(null);

        ref.instance.visible = true;
        await settle();
        expect(host.querySelector('.inner')?.textContent).toEqual('ROOT-IF');
        expect(host.querySelectorAll('.inner').length).toEqual(1);
    }

    @Test('root v-if / v-else branches switch without leaving both mounted')
    async rootBranches() {
        const ref = await this.mount<RootBranchProbe>(RootBranchProbe);
        const host = this.host(ref);
        expect(host.querySelector('.primary .inner')?.textContent).toEqual('PRIMARY');
        expect(host.querySelector('.secondary')).toEqual(null);

        ref.instance.primary = false;
        await settle();
        expect(host.querySelector('.primary')).toEqual(null);
        expect(host.querySelector('.secondary .inner')?.textContent).toEqual('SECONDARY');
    }

    @Test('a root v-for renders every row and follows a replaced list')
    async rootForRows() {
        const ref = await this.mount<RootForProbe>(RootForProbe);
        const host = this.host(ref);
        expect(Array.from(host.querySelectorAll('.row')).map((row: any) => row.textContent)).toEqual(['A', 'B']);

        ref.instance.items = ['A', 'B', 'C'];
        await settle();
        expect(Array.from(host.querySelectorAll('.row')).map((row: any) => row.textContent)).toEqual(['A', 'B', 'C']);
    }

    @Test('a child component whose only root is v-if renders inside its host')
    async childRootIf() {
        const ref = await this.mount<RootIfHost>(RootIfHost);
        const host = this.host(ref);
        expect(host.querySelector('.outer .child .inner')?.textContent).toEqual('CHILD');
        expect(host.querySelector('.outer .tail')?.textContent).toEqual('TAIL');
    }

    @Test('mounting the same root v-if template twice keeps both hosts rendered')
    async remountKeepsRootIf() {
        const first = await this.mount<RootIfProbe>(RootIfProbe);
        expect(this.host(first).querySelector('.inner')?.textContent).toEqual('ROOT-IF');
        await this.ctx.close();

        const second = await this.mount<RootIfProbe>(RootIfProbe);
        expect(this.host(second).querySelector('.inner')?.textContent).toEqual('ROOT-IF');
    }
}
