import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { TruncatedTextComponent, TruncatedTextModule } from '../truncated-text';

@Component({
    selector: 'truncated-text-host',
    imports: [TruncatedTextComponent],
    template: `
    <ui-truncated-text text="abcdefgh" :maxWidth="5"></ui-truncated-text>
    <ui-truncated-text text="组件名称" :maxWidth="5"></ui-truncated-text>
    <ui-truncated-text text="abc" :maxWidth="5"></ui-truncated-text>
    <ui-truncated-text text="abcdef" :maxWidth="5" ellipsis=".." ariaLabel="Custom label"></ui-truncated-text>`
})
class TruncatedTextHostComponent {}

@Suite('common truncated text')
export class TruncatedTextTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(TruncatedTextHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, TruncatedTextModule],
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

    protected async mount(): Promise<HTMLElement[]> {
        const ref = this.ctx.get(ComponentFactory).create(TruncatedTextHostComponent, { injector: this.ctx }) as ComponentRef<TruncatedTextHostComponent>;
        await ref.render();
        await Promise.resolve();
        return ref.hostView.rootNodes
            .filter(node => (node as HTMLElement).nodeType === 1)
            .map(node => (node as HTMLElement).classList.contains('ui-truncated-text')
                ? node as HTMLElement
                : (node as HTMLElement).querySelector('.ui-truncated-text') as HTMLElement)
            .filter(Boolean);
    }

    @Test('truncates by terminal display width and keeps the full accessible name')
    async truncates() {
        const [ascii, cjk, fits, custom] = await this.mount();
        const tooltip = ascii.closest('.ui-tooltip') as HTMLElement;
        expect(tooltip.getAttribute('tabindex')).toEqual('0');
        tooltip.dispatchEvent(new (ascii.ownerDocument.defaultView as any).FocusEvent('focus'));
        await Promise.resolve();
        await Promise.resolve();
        expect(tooltip.querySelector('.ui-tooltip-popup')?.textContent).toEqual('abcdefgh');
        const fitsTooltip = fits.closest('.ui-tooltip') as HTMLElement;
        expect(fitsTooltip.getAttribute('tabindex')).toEqual('-1');
        expect(ascii.textContent).toEqual('abcd…');
        expect(ascii.dataset.truncated).toEqual('true');
        expect(ascii.getAttribute('title')).toEqual('abcdefgh');
        expect(ascii.getAttribute('aria-label')).toEqual('abcdefgh');
        expect(ascii.getAttribute('role')).toEqual('text');

        expect(cjk.textContent).toEqual('组件…');
        expect(cjk.getAttribute('title')).toEqual('组件名称');

        expect(fits.textContent).toEqual('abc');
        expect(fits.dataset.truncated).toEqual('false');
        expect(fits.getAttribute('title')).toEqual('');

        expect(custom.textContent).toEqual('abc..');
        expect(custom.getAttribute('aria-label')).toEqual('Custom label');
    }
}
