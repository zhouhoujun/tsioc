import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Attribute, Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * A component host only carries static attributes. Binding attributes
 * (`:prop`, `[prop]`, `@event`, interpolations) are delivered to the component
 * instance; writing them to the host as well leaked classes/styles onto the
 * host element (duplicated `.workflow-metrics-window` buttons).
 */
@Component({
    selector: 'probe-bound-child',
    template: `<span class="probe-bound-value">{{className}}</span>`
})
class ProbeBoundChild {
    @Attribute() className = '';
}

const HOST_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'probe-bound-child',
        attrs: [['size', 'sm']],
        rawAttrs: [
            ['size', 'sm'],
            [':className', "'from-parent'"],
            ['[title]', "'bound title'"]
        ],
        children: []
    }]
};

@Component({ selector: 'probe-bound-host', imports: [ProbeBoundChild], template: '<div></div>', templatePlan: HOST_PLAN })
class ProbeBoundHost {
}

describe('Template plan component host attributes', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(ProbeBoundHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('keeps binding attributes off the component host element', () => {
        const ref = ctx.runners.getRef(ProbeBoundHost) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const host = root;
        const value = root.querySelector('.probe-bound-value');
        expect(host.classList.length).toBe(0);
        expect(host.getAttribute('title')).toBeNull();
        expect(host.getAttribute('size')).toBe('sm');
        expect(value.textContent).toBe('from-parent');
    });
});
