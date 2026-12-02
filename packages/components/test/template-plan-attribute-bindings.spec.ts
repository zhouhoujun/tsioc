import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * `[class]` / `[style]` (and other binding-prefixed attributes) are what the
 * class/style directives select on. AOT plans store the raw binding name, so
 * selector matching must accept `[class]="…"` as the `[class]` selector;
 * otherwise the directive never runs and bound rows lose their skin (the
 * workflow menu's flyout was rendered unstyled and pushed the popup down).
 */
const PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'plan-root']],
        rawAttrs: [['class', 'plan-root']],
        children: [{
            kind: 'element',
            tag: 'span',
            attrs: [],
            rawAttrs: [
                ['v-for', 'item in items'],
                ['[class]', "'plan-row ' + (item.active ? 'is-active' : '')"],
                ['[style]', "'color: ' + item.color"],
                ['data-row', '{{item.id}}']
            ],
            children: [{ kind: 'text', value: '{{item.id}}' }]
        }]
    }]
};

@Component({ selector: 'plan-class-host', template: '<div></div>', templatePlan: PLAN })
class PlanClassHost {
    items = [{ id: 'a', active: true, color: 'red' }, { id: 'b', active: false, color: 'blue' }];
}

describe('Template plan attribute bindings', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(PlanClassHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('applies [class] and [style] on a v-for host row', () => {
        const ref = ctx.runners.getRef(PlanClassHost) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const rows = root.querySelectorAll('.plan-row');
        expect(rows.length).toBe(2);
        expect(rows[0].className).toContain('is-active');
        expect(rows[0].getAttribute('style') || '').toContain('red');
        expect(rows[1].getAttribute('style') || '').toContain('blue');
        expect(rows[1].getAttribute('data-row')).toBe('b');
    });
});
