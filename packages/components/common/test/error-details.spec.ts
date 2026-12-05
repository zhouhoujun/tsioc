import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { ErrorDetailsComponent, ErrorDetailsModule } from '../error-details';

@Component({
    selector: 'error-details-host',
    imports: [ErrorDetailsComponent],
    template: `
    <ui-error-details message="Tool failed" :details="details" :copyAction="onCopy"></ui-error-details>
    <ui-error-details title="Denied" message="Approval rejected" open="false"></ui-error-details>`
})
class ErrorDetailsHostComponent {
    details = ['Error: boom', '  at run (tool.ts:12)', '  at main (cli.ts:4)'];
    copied = '';
    onCopy = (text: string) => { this.copied = text; };
}

@Suite('common error details')
export class ErrorDetailsTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ErrorDetailsHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, ErrorDetailsModule],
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

    protected async mount(): Promise<{ host: ErrorDetailsHostComponent; sections: HTMLElement[] }> {
        const ref = this.ctx.get(ComponentFactory).create(ErrorDetailsHostComponent, { injector: this.ctx }) as ComponentRef<ErrorDetailsHostComponent>;
        await ref.render();
        await Promise.resolve();
        return {
            host: ref.instance as ErrorDetailsHostComponent,
            sections: ref.hostView.rootNodes
                .filter(node => (node as HTMLElement).nodeType === 1)
                .map(node => (node as HTMLElement).querySelector('.ui-error-details') as HTMLElement)
                .filter(Boolean)
        };
    }

    @Test('renders the message, stack and collapsible shell')
    async renders() {
        const { sections } = await this.mount();
        const section = sections[0];
        expect(section.querySelector('.ui-collapsible-title')?.textContent).toEqual('Error');
        expect(section.querySelector('.ui-error-details-message')?.textContent).toEqual('Tool failed');
        expect(section.querySelector('.ui-error-details-stack')?.textContent).toContain('at run (tool.ts:12)');
        expect(section.querySelector('.ui-error-details-copy')?.textContent).toEqual('Copy details');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(false);
    }

    @Test('copies the joined details and toggles the stack')
    async copiesAndToggles() {
        const { host, sections } = await this.mount();
        const section = sections[0];
        (section.querySelector('.ui-error-details-copy') as HTMLButtonElement).click();
        expect(host.copied).toContain('Error: boom');
        expect(host.copied).toContain('at main (cli.ts:4)');

        (section.querySelector('.ui-collapsible-header') as HTMLButtonElement).click();
        await Promise.resolve();
        expect(section.querySelector('.ui-collapsible-header')?.getAttribute('aria-expanded')).toEqual('false');
        expect((section.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(true);

        const closed = sections[1];
        expect(closed.querySelector('.ui-collapsible-title')?.textContent).toEqual('Denied');
        expect(closed.querySelector('.ui-collapsible-header')?.getAttribute('aria-expanded')).toEqual('false');
        expect((closed.querySelector('.ui-collapsible-content') as HTMLElement).hidden).toEqual(true);
    }
}
