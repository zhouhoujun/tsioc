import expect = require('expect');
import { Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Attribute, Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { ConsoleElement, ConsoleTemplateModule } from '../src';

@Component({
    selector: 'console-attr-binding-probe',
    template: `
        <button class="target"
            [attr.data-mode]="mode"
            :attr.title="title"
            [attr.aria-label]="label"
            [attr.data-flag]="flag"
            [attr.data-empty]="empty">label</button>
    `
})
class ConsoleAttributeBindingProbeComponent {
    @Attribute() mode = 'list';
    @Attribute() title = 'Row title';
    @Attribute() label = 'Row label';
    @Attribute() flag = false;
    @Attribute() empty: string | null = null;
}

/**
 * The console renderer stores attributes in its own map, so `[attr.x]` must be
 * routed through `setAttribute` rather than `setProperty` (which used to keep
 * the literal `attr.x` key and never updated renderer-visible attributes).
 */
@Suite('console attribute bindings')
export class ConsoleAttributeBindingTest {
    ctx!: ApplicationContext;
    ref!: ComponentRef<ConsoleAttributeBindingProbeComponent>;

    @Before()
    async init() {
        this.ctx = await Application.run(ConsoleAttributeBindingProbeComponent, {
            deps: [ConsoleTemplateModule, ComponentsModule]
        });
        this.ref = this.ctx.runners.getRef(ConsoleAttributeBindingProbeComponent) as ComponentRef<ConsoleAttributeBindingProbeComponent>;
        await this.ref.render();
        await settle();
    }

    get target(): ConsoleElement {
        return this.ref.hostView.rootNodes[0] as ConsoleElement;
    }

    @Test('writes [attr.x] and :attr.x to the console attribute map')
    writesAttributes() {
        const target = this.target;
        expect(target.getAttribute('data-mode')).toEqual('list');
        expect(target.getAttribute('title')).toEqual('Row title');
        expect(target.getAttribute('aria-label')).toEqual('Row label');
        expect(target.getAttribute('data-flag')).toEqual('false');
        expect(target.hasAttribute('data-empty')).toEqual(false);
        expect(target.hasAttribute('attr.data-mode')).toEqual(false);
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
