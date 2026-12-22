import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DiffChangesComponent, DiffChangesModule } from '../diff-changes';

@Component({
    selector: 'diff-changes-host',
    imports: [DiffChangesComponent],
    template: `
    <ui-diff-changes :changes="single" ariaLabel="Working tree changes"></ui-diff-changes>
    <ui-diff-changes :changes="sections"></ui-diff-changes>
    <ui-diff-changes :changes="clean"></ui-diff-changes>
    <ui-diff-changes :changes="partial" appearance="standard" markEmpty></ui-diff-changes>`
})
class DiffChangesHostComponent {
    single = { additions: 3, deletions: 1 };
    sections = [{ additions: 2, deletions: 0 }, { additions: 0, deletions: 4 }];
    clean = { additions: 0, deletions: 0 };
    partial = { additions: 2, deletions: 0 };
}

@Suite('common diff changes')
export class DiffChangesTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(DiffChangesHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, DiffChangesModule],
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
        ref: ComponentRef<DiffChangesHostComponent>;
        roots: HTMLElement[];
        host: DiffChangesHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(DiffChangesHostComponent, {
            injector: this.ctx
        }) as ComponentRef<DiffChangesHostComponent>;
        await ref.render();
        await Promise.resolve();
        const roots = ref.hostView.rootNodes
            .filter(node => (node as HTMLElement).nodeType === 1)
            .map(node => (node as HTMLElement).querySelector('.ui-diff-changes') as HTMLElement)
            .filter(Boolean);
        return {
            ref,
            roots,
            host: ref.instance as DiffChangesHostComponent
        };
    }

    @Test('sums counts and prints additions/deletions')
    async counts() {
        const { roots } = await this.mount();
        const [single, sections] = roots;

        expect(single.getAttribute('role')).toEqual('group');
        expect(single.getAttribute('aria-label')).toEqual('Working tree changes');
        expect(single.querySelector('.ui-diff-changes-additions')?.textContent).toEqual('+3');
        expect(single.querySelector('.ui-diff-changes-deletions')?.textContent).toEqual('-1');

        expect(sections.textContent?.replace(/\s+/g, '')).toEqual('+2-4');
        expect(sections.querySelector('.ui-diff-changes-additions')?.textContent).toEqual('+2');
        expect(sections.querySelector('.ui-diff-changes-deletions')?.textContent).toEqual('-4');
    }

    @Test('hides a zero total and marks empty sides only when requested')
    async emptySides() {
        const { roots } = await this.mount();
        expect(roots.length).toEqual(4);
        const clean = roots[2];
        const partial = roots[3];

        expect(clean.dataset.visible).toEqual('false');
        expect(clean.querySelector('.ui-diff-changes-additions')).toBeNull();
        expect(partial.dataset.appearance).toEqual('standard');
        expect(partial.querySelector('.ui-diff-changes-additions')?.getAttribute('data-empty')).toEqual('false');
        expect(partial.querySelector('.ui-diff-changes-deletions')?.getAttribute('data-empty')).toEqual('true');
    }

    @Test('installs the skin and follows host updates')
    async reactiveCounts() {
        const { host, roots } = await this.mount();
        const doc = this.ctx.get(DOCUMENT) as Document;
        expect(readFileSync(join(__dirname, '../diff-changes/src/diff-changes.scss'), 'utf8')).toContain('.ui-diff-changes');

        host.single.additions = 5;
        host.single.deletions = 2;
        await Promise.resolve();
        expect(roots[0].textContent?.replace(/\s+/g, '')).toEqual('+5-2');

        host.partial.deletions = 3;
        await Promise.resolve();
        expect(roots[3].querySelector('.ui-diff-changes-deletions')?.getAttribute('data-empty')).toEqual('false');
    }
}
