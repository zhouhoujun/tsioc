import expect = require('expect');
import { Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Attribute, Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '../src';

@Component({
    selector: 'attr-binding-probe',
    template: `
        <button class="target"
            [attr.data-mode]="mode"
            :attr.title="title"
            [attr.aria-label]="label"
            [attr.data-flag]="flag"
            [attr.data-empty]="empty"
            [aria-label]="propertyOnly">label</button>
    `
})
class HtmlAttributeBindingProbeComponent {
    @Attribute() mode = 'list';
    @Attribute() title = 'Row title';
    @Attribute() label = 'Row label';
    @Attribute() flag = false;
    @Attribute() empty: string | null = null;
    @Attribute() propertyOnly = 'property only';
}

/**
 * Regression: `[attr.x]` / `:attr.x` used to write the element property named
 * `attr.x`, so titles and aria state never reached the DOM (CSS/AT saw
 * nothing). Only interpolation happened to set attributes.
 */
@Suite('HTML attribute bindings')
export class HtmlAttributeBindingTest {
    ctx!: ApplicationContext;
    ref!: ComponentRef<HtmlAttributeBindingProbeComponent>;

    @Before()
    async init() {
        this.ctx = await Application.run(HtmlAttributeBindingProbeComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
        this.ref = this.ctx.runners.getRef(HtmlAttributeBindingProbeComponent) as ComponentRef<HtmlAttributeBindingProbeComponent>;
        await this.ref.render();
        await settle();
    }

    get target(): HTMLElement {
        return (this.ref.hostView.rootNodes as HTMLElement[]).find(node => node.nodeType === 1) as HTMLElement;
    }

    @Test('writes [attr.x] and :attr.x to real attributes instead of expando properties')
    async writesAttributes() {
        const target = this.target;
        expect(target.getAttribute('data-mode')).toEqual('list');
        expect(target.getAttribute('title')).toEqual('Row title');
        expect(target.getAttribute('aria-label')).toEqual('Row label');
        expect(target.getAttribute('data-flag')).toEqual('false');
        expect(target.hasAttribute('data-empty')).toEqual(false);
        expect((target as any)['attr.data-mode']).toEqual(undefined);
        // The unprefixed binding stays a property/exapando and must not
        // overwrite the attribute written by `[attr.aria-label]`.
        expect((target as any)['aria-label']).toEqual('property only');
    }

    @Test('tracks reactive updates and removes attributes for nullish values')
    async updatesAttributes() {
        const target = this.target;
        this.ref.instance.mode = 'cards';
        this.ref.instance.title = 'New title';
        this.ref.instance.flag = true;
        this.ref.instance.empty = 'filled';
        await settle();
        expect(target.getAttribute('data-mode')).toEqual('cards');
        expect(target.getAttribute('title')).toEqual('New title');
        expect(target.getAttribute('data-flag')).toEqual('true');
        expect(target.getAttribute('data-empty')).toEqual('filled');

        this.ref.instance.empty = null;
        await settle();
        expect(target.hasAttribute('data-empty')).toEqual(false);
    }
}

async function settle(): Promise<void> {
    for (let index = 0; index < 40; index++) {
        await Promise.resolve();
    }
}
