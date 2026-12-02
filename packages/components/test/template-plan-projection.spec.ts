import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * AOT plans create the `<v-content>` outlet themselves. The wrapper must keep
 * `display: contents` like the JIT outlet factory, otherwise projected hosts
 * that size themselves through the outlet (workspace layout panes) collapse to
 * zero height.
 */
const OUTLET_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'probe-outlet']],
        rawAttrs: [['class', 'probe-outlet']],
        children: [{
            kind: 'element',
            tag: 'v-content',
            attrs: [],
            rawAttrs: [],
            children: []
        }]
    }]
};

@Component({
    selector: 'probe-outlet',
    template: '<div></div>',
    templatePlan: OUTLET_PLAN
})
class ProbeOutlet {
}

@Component({
    selector: 'probe-outlet-host',
    imports: [ProbeOutlet],
    template: `<probe-outlet><span class="projected">content</span></probe-outlet>`
})
class ProbeOutletHost {
}

describe('Template plan projection outlet', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(ProbeOutletHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('keeps the projected outlet transparent', () => {
        const ref = ctx.runners.getRef(ProbeOutletHost) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const outlet = root.querySelector('v-content');
        expect(outlet).toBeTruthy();
        expect(outlet.getAttribute('style') || '').toContain('display: contents');
        expect(outlet.textContent).toContain('content');
    });
});
