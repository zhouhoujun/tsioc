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
    </ui-field-group>
    <ui-field-group label="Domain" controlId="domain-input" :prefixText="prefix" :suffixText="suffix">
        <input id="domain-input" class="control" />
    </ui-field-group>`
})
class FieldDynamicHostComponent {
    hint = 'Shown to teammates';
    error = '';
    pending = false;
    required = false;
    prefix = 'https://';
    suffix = '.com';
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

    private async mount(): Promise<{ ref: ComponentRef<FieldDynamicHostComponent>; host: FieldDynamicHostComponent; input: HTMLInputElement; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(FieldDynamicHostComponent, { injector: this.ctx }) as ComponentRef<FieldDynamicHostComponent>;
        await ref.render();
        await settle();
        const root = ref.hostView.rootNodes.find((node: any) => typeof node.querySelector === 'function') as HTMLElement;
        return { ref, host: ref.instance as FieldDynamicHostComponent, input: root.querySelector('#path-input') as HTMLInputElement, root };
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

    @Test('renders plain-text prefix/suffix and keeps their describedby in sync')
    async affixes() {
        const { host, ref } = await this.mount();
        const domain = ref.hostView.rootNodes.filter(node => (node as HTMLElement).nodeType === 1)[1] as HTMLElement;
        const input = domain.querySelector('#domain-input') as HTMLInputElement;
        expect(domain.querySelector('.ui-field-group-prefix-text')?.textContent).toEqual('https://');
        expect(domain.querySelector('.ui-field-group-suffix-text')?.textContent).toEqual('.com');
        expect(input.getAttribute('aria-describedby')).toEqual('domain-input-prefix domain-input-suffix');

        host.suffix = '';
        await settle();
        expect(domain.querySelector('.ui-field-group-suffix-text')).toBeFalsy();
        expect(input.getAttribute('aria-describedby')).toEqual('domain-input-prefix');

        host.prefix = '';
        await settle();
        expect(input.getAttribute('aria-describedby')).toBeNull();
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
