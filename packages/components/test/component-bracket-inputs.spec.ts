import expect = require('expect');
import { Component, Attribute, ComponentsModule } from '../src';
import { Application, ApplicationContext } from '@tsdi/core';
import { HtmlTemplateModule } from '../html/src';
import { DOCUMENT } from '@tsdi/common';

@Component({
    selector: 'bracket-child',
    template: '<button [disabled]="disabled">{{label}}</button>'
})
class BracketChildComponent {
    @Attribute() disabled = false;
    @Attribute() label = '';
}

@Component({
    selector: 'bracket-host',
    imports: [BracketChildComponent],
    template: `<bracket-child [disabled]="disabled" [label]="label"></bracket-child>`
})
class BracketHostComponent {
    disabled = true;
    label = 'Save';
    setDisabled(value: boolean): void {
        this.disabled = value;
    }
}

describe('Component bracket input bindings', () => {
    let ctx: ApplicationContext;

    beforeEach(async () => {
        const { JSDOM } = require('jsdom');
        const doc = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window.document;
        ctx = await Application.run(BracketHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{ provide: DOCUMENT, useValue: doc }]
        });
    });

    afterEach(async () => {
        await ctx?.close();
    });

    it('binds [disabled] and [label] to component @Attribute inputs reactively', async () => {
        const ref = ctx.runners.getRef(BracketHostComponent) as any;
        const root = ref.hostView.rootNodes[0] as HTMLElement;
        const button = root.querySelector('button') as HTMLButtonElement;
        expect(button).toBeTruthy();
        expect(button.disabled).toBe(true);
        expect(button.textContent).toBe('Save');

        ref.instance.setDisabled(false);
        expect(button.disabled).toBe(false);
        ref.instance.label = 'Updated';
        expect(button.textContent).toBe('Updated');
    });
});
