import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * An AOT template plan is compiled into a shared binding table (directive and
 * component matches are computed once per plan factory). Mounting the same
 * component twice must install the same directives both times: destroying the
 * first view removes its directive refs from `node[DIRECTIVES]`, so the plan
 * has to hand every view its own copy. Otherwise a remount (router back to
 * Home after opening a session) renders `v-show="false"` popups inline because
 * the directive silently disappears.
 */
const PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'plan-host']],
        rawAttrs: [['class', 'plan-host']],
        children: [{
            kind: 'element',
            tag: 'span',
            attrs: [['class', 'plan-target']],
            rawAttrs: [
                ['class', 'plan-target'],
                ['v-show', 'visible']
            ],
            children: [{ kind: 'text', value: 'target' }]
        }]
    }]
};

@Component({ selector: 'plan-remount-child', template: '<div></div>', templatePlan: PLAN })
class PlanRemountChild {
    visible = false;
}

@Component({
    selector: 'plan-remount-host',
    imports: [PlanRemountChild],
    template: '<section class="plan-remount-host"><plan-remount-child v-if="show"></plan-remount-child></section>'
})
class PlanRemountHost {
    show = true;
}

function targets(root: any): any[] {
    return Array.from(root?.querySelectorAll?.('.plan-target') || []);
}

describe('Template plan remount', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(PlanRemountHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('keeps v-show bindings when the plan component is mounted again', async () => {
        const ref = ctx.runners.getRef(PlanRemountHost) as any;
        const root = ref.hostView.rootNodes[0];
        await Promise.resolve();
        await Promise.resolve();

        const first = targets(root);
        expect(first.length).toBe(1);
        expect(first[0].classList.contains('is-hidden')).toBe(true);

        ref.instance.show = false;
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
        expect(targets(root).length).toBe(0);

        ref.instance.show = true;
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();

        const second = targets(root);
        expect(second.length).toBe(1);
        expect(second[0].classList.contains('is-hidden')).toBe(true);
    });
});
