import expect = require('expect');
import { Application, ApplicationContext } from '@tsdi/core';
import { Attribute, Component, ComponentsModule } from '../src';
import { TemplatePlan } from '../src/template/plan';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

/**
 * AOT/precompiled templates render without awaiting compilation: a child
 * component can create its host view while the parent view is still walking
 * the host element. Those nodes belong to the child view and must be bound
 * with the child instance, never with the parent/v-for scope.
 */
const CHILD_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'probe-input-shell']],
        rawAttrs: [['class', 'probe-input-shell']],
        children: [
            {
                kind: 'element',
                tag: 'input',
                attrs: [['class', 'probe-input']],
                rawAttrs: [['class', 'probe-input'], ['@input', 'onInput($event)']],
                children: []
            },
            {
                kind: 'element',
                tag: 'span',
                attrs: [['class', 'probe-value']],
                rawAttrs: [['class', 'probe-value']],
                children: [{ kind: 'text', value: '{{value}}' }]
            }
        ]
    }]
};

const HOST_PLAN: TemplatePlan = {
    delimiter: '{{}}',
    nodes: [{
        kind: 'element',
        tag: 'div',
        attrs: [['class', 'probe-rows']],
        rawAttrs: [['class', 'probe-rows']],
        children: [{
            kind: 'element',
            tag: 'span',
            attrs: [['class', 'probe-row']],
            rawAttrs: [['class', 'probe-row'], ['v-for', 'item in items'], ['trackBy', 'id']],
            children: [
                { kind: 'element', tag: 'probe-text-input', attrs: [], rawAttrs: [], children: [] },
                { kind: 'text', value: '{{item.id}}' }
            ]
        }]
    }]
};

@Component({
    selector: 'probe-text-input',
    template: '<div></div>',
    templatePlan: CHILD_PLAN
})
class ProbeTextInput {
    @Attribute() value = '';

    onInput(event: any): void {
        this.value = event?.target?.value ?? '';
    }
}

@Component({
    selector: 'probe-row-host',
    imports: [ProbeTextInput],
    template: '<div></div>',
    templatePlan: HOST_PLAN
})
class ProbeRowHost {
    items = [{ id: 'a' }, { id: 'b' }];
}

describe('Component view content', () => {
    let ctx: ApplicationContext;

    before(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(ProbeRowHost, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    after(async () => {
        await ctx?.close();
    });

    it('keeps component-rendered nodes out of the parent bindings walk', () => {
        const ref = ctx.runners.getRef(ProbeRowHost) as any;
        const root = ref.hostView.rootNodes[0] as any;
        const inputs = root.querySelectorAll('.probe-input');
        // Before the fix the row view rebound each input handler with the v-for
        // scope and rendering threw "Event handler onInput is not a function".
        expect(inputs.length).toBe(2);

        const first = inputs[0] as any;
        first.value = 'typed';
        first.dispatchEvent(new (root.ownerDocument.defaultView as any).Event('input'));
        expect(root.querySelector('.probe-value').textContent).toBe('typed');
        expect(root.querySelectorAll('.probe-value')[1].textContent).toBe('');
    });
});
