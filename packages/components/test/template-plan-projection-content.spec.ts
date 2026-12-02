import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * Projected content with structural directives (v-if/v-else) is bound by the
 * parent and then moved into the child's outlet. AOT plans used to snapshot
 * the projection before those bindings ran, so the structural anchors stayed
 * detached and a later toggle crashed with an `insertBefore` NotFoundError.
 */
const OUTLET_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'outlet']],
        rawAttrs: [['class', 'outlet']],
        children: [{ kind: 'element', tag: 'v-content', attrs: [], rawAttrs: [], children: [] }]
    }]
};

const HOST_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'probe-projector',
        attrs: [],
        rawAttrs: [],
        children: [
            {
                kind: 'element',
                tag: 'div',
                attrs: [],
                rawAttrs: [['class', 'content-{{show ? "on" : "off"}}'], ['v-if', 'show']],
                children: [{ kind: 'text', value: 'shown' }]
            },
            {
                kind: 'element',
                tag: 'span',
                attrs: [['class', 'content-off']],
                rawAttrs: [['class', 'content-off'], ['v-else', 'true']],
                children: [{ kind: 'text', value: 'hidden' }]
            }
        ]
    }]
};

@Component({ selector: 'probe-projector', template: '<div></div>', templatePlan: OUTLET_PLAN })
class ProbeProjector {
}

@Component({ selector: 'probe-projector-host', imports: [ProbeProjector], template: '<div></div>', templatePlan: HOST_PLAN })
class ProbeProjectorHost {
    show = false;
}

describe('Template plan projection content', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(ProbeProjectorHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('keeps structural anchors live after projection and toggles them', async () => {
        const ref = ctx.runners.getRef(ProbeProjectorHost) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const outlet = root.querySelector('.outlet');
        expect(outlet.textContent).toContain('hidden');

        ref.instance.show = true;
        await Promise.resolve();
        await Promise.resolve();

        const active = root.querySelector('.content-on');
        expect(active).toBeTruthy();
        expect(active.textContent).toContain('shown');
        expect(root.querySelector('.content-off')).toBeFalsy();
    });
});
