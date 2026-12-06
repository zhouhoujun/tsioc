import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '../src';

/**
 * `v-show` toggles the shared `.is-hidden` class instead of writing inline
 * display styles. Widgets that set `display` in their own stylesheet (for
 * example `.ui-context-menu { display: flex }`) used to stay painted when
 * closed because the UA `[hidden]` rule loses to author CSS. The DOM renderer
 * must provide the same `.is-hidden` guarantee as the console stylesheet.
 */
@Component({
    selector: 'vshow-probe',
    template: `<div class="probe" v-show="visible" style="display: flex"><span class="probe-body">content</span></div>`
})
class VShowProbe {
    visible = false;

    show(): void {
        this.visible = true;
    }
}

describe('v-show in the DOM renderer', () => {
    let ctx: ApplicationContext;
    let doc: any;

    before(async () => {
        const { JSDOM } = require('jsdom');
        doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(VShowProbe, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('hides an element whose author CSS sets display', async () => {
        const ref = ctx.runners.getRef(VShowProbe) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const probe = root?.classList?.contains('probe') ? root : root.querySelector('.probe');
        expect(probe.getAttribute('hidden')).toBe('');
        expect(doc.defaultView.getComputedStyle(probe).display).toBe('none');

        ref.instance.show();
        await new Promise(r => setTimeout(r, 0));
        expect(probe.hasAttribute('hidden')).toBe(false);
        expect(probe.classList.contains('is-hidden')).toBe(false);
        expect(probe.getAttribute('style')).toContain('display: flex');
    });
});
