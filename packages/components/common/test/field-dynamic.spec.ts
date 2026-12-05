import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { FieldComponent, FieldModule } from '../field';

@Component({
    selector: 'field-dynamic-host',
    imports: [FieldComponent],
    template: `
    <ui-field-group label="Path" controlId="path-input" :hint="hint" :error="error"
        :pending="pending" :required="required">
        <span slot="prefix">/</span>
        <input id="path-input" class="control" />
        <span slot="suffix">.ts</span>
    </ui-field-group>`
})
class FieldDynamicHostComponent {
    hint = 'Shown to teammates';
    error = '';
    pending = false;
    required = false;
}

async function settle(): Promise<void> {
    for (let index = 0; index < 10; index += 1) {
        await Promise.resolve();
    }
}

@Suite('common field dynamic state')
export class FieldDynamicTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(FieldDynamicHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, FieldModule],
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

    private async mount(): Promise<{ ref: ComponentRef<FieldDynamicHostComponent>; host: FieldDynamicHostComponent; input: HTMLInputElement }> {
        const ref = this.ctx.get(ComponentFactory).create(FieldDynamicHostComponent, { injector: this.ctx }) as ComponentRef<FieldDynamicHostComponent>;
        await ref.render();
        await settle();
        const root = ref.hostView.rootNodes.find((node: any) => typeof node.querySelector === 'function') as HTMLElement;
        return { ref, host: ref.instance as FieldDynamicHostComponent, input: root.querySelector('#path-input') as HTMLInputElement };
    }

    @Test('keeps prefixed/suffixed describedby in sync when hint/error change')
    async describedBy() {
        const { host, input } = await this.mount();
        expect(input.getAttribute('aria-describedby')).toEqual('path-input-prefix path-input-hint path-input-suffix');

        host.hint = '';
        await settle();
        expect(input.getAttribute('aria-describedby')).toEqual('path-input-prefix path-input-suffix');

        host.error = 'Required';
        await settle();
        expect(input.getAttribute('aria-describedby')).toEqual('path-input-prefix path-input-error path-input-suffix');
        expect(input.getAttribute('aria-invalid')).toEqual('true');

        host.error = '';
        await settle();
        expect(input.getAttribute('aria-describedby')).toEqual('path-input-prefix path-input-suffix');
        expect(input.getAttribute('aria-invalid')).toEqual('false');
    }

    @Test('syncs pending/required changes onto the projected control')
    async flags() {
        const { host, input } = await this.mount();
        expect(input.getAttribute('aria-busy')).toEqual('false');
        expect(input.getAttribute('aria-required')).toEqual('false');

        host.pending = true;
        host.required = true;
        await settle();
        expect(input.getAttribute('aria-busy')).toEqual('true');
        expect(input.getAttribute('aria-required')).toEqual('true');

        host.pending = false;
        await settle();
        expect(input.getAttribute('aria-busy')).toEqual('false');
    }
}
