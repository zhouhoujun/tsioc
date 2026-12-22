import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { ProgressCircleComponent, ProgressCircleModule } from '../progress-circle';

@Component({
    selector: 'progress-circle-host',
    imports: [ProgressCircleComponent],
    template: `
    <ui-progress-circle :value="value" :max="max" label="Context" ariaLabel="Context usage"></ui-progress-circle>
    <ui-progress-circle value="150" max="200" appearance="indicator" tone="success"></ui-progress-circle>
    <ui-progress-circle value="-20" showValue="false" ariaLabel="Clamped"></ui-progress-circle>`
})
class ProgressCircleHostComponent {
    value = 42;
    max = 100;
}

@Suite('common progress circle')
export class ProgressCircleTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(ProgressCircleHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, ProgressCircleModule],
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

    protected async mount(): Promise<{
        ref: ComponentRef<ProgressCircleHostComponent>;
        roots: HTMLElement[];
        host: ProgressCircleHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(ProgressCircleHostComponent, {
            injector: this.ctx
        }) as ComponentRef<ProgressCircleHostComponent>;
        await ref.render();
        await Promise.resolve();
        const circles = ref.hostView.queryAll(ProgressCircleComponent) as ComponentRef<ProgressCircleComponent>[];
        return {
            ref,
            roots: circles.map(circle => circle.hostView.rootNodes[0] as HTMLElement),
            host: ref.instance as ProgressCircleHostComponent
        };
    }

    @Test('exposes progressbar semantics and the percentage label')
    async semantics() {
        const { roots } = await this.mount();
        const [compact, indicator, clamped] = roots;

        expect(compact.getAttribute('role')).toEqual('progressbar');
        expect(compact.getAttribute('aria-valuemin')).toEqual('0');
        expect(compact.getAttribute('aria-valuemax')).toEqual('100');
        expect(compact.getAttribute('aria-valuenow')).toEqual('42');
        expect(compact.getAttribute('aria-valuetext')).toEqual('42%');
        expect(compact.getAttribute('aria-label')).toEqual('Context usage');
        expect(compact.dataset.appearance).toEqual('compact');
        expect(compact.classList.contains('is-accent')).toEqual(true);
        expect(compact.querySelector('.ui-progress-circle-value')?.textContent).toEqual('42%');
        expect(compact.querySelector('.ui-progress-circle-label')?.textContent).toEqual('Context');

        expect(indicator.dataset.appearance).toEqual('indicator');
        expect(indicator.classList.contains('is-success')).toEqual(true);
        expect(indicator.getAttribute('aria-valuenow')).toEqual('150');
        expect(indicator.getAttribute('aria-valuemax')).toEqual('200');
        expect(indicator.getAttribute('aria-valuetext')).toEqual('75%');

        expect(clamped.getAttribute('aria-valuenow')).toEqual('0');
        expect(clamped.getAttribute('aria-valuetext')).toEqual('0%');
        expect(clamped.querySelector('.ui-progress-circle-value')).toBeNull();
    }

    @Test('publishes the ring geometry through style variables')
    async geometry() {
        const { roots } = await this.mount();
        const [compact, indicator] = roots;

        expect(compact.style.getPropertyValue('--ui-progress-circle-percent')).toEqual('42');
        expect(compact.style.getPropertyValue('--ui-progress-circle-size')).toEqual('16px');
        expect(compact.style.getPropertyValue('--ui-progress-circle-stroke')).toEqual('2px');
        expect(indicator.style.getPropertyValue('--ui-progress-circle-size')).toEqual('24px');
        expect(indicator.style.getPropertyValue('--ui-progress-circle-stroke')).toEqual('3px');
    }

    @Test('installs the shared skin and reacts to value updates')
    async reactiveValue() {
        const { host, roots } = await this.mount();
        const compact = roots[0];
        const doc = this.ctx.get(DOCUMENT) as Document;
        expect(readFileSync(join(__dirname, '../progress-circle/src/progress-circle.scss'), 'utf8')).toContain('.ui-progress-circle-ring');

        host.value = 90;
        await Promise.resolve();
        expect(compact.getAttribute('aria-valuenow')).toEqual('90');
        expect(compact.getAttribute('aria-valuetext')).toEqual('90%');
        expect(compact.style.getPropertyValue('--ui-progress-circle-percent')).toEqual('90');

        host.value = 140;
        await Promise.resolve();
        expect(compact.getAttribute('aria-valuenow')).toEqual('100');
        expect(compact.getAttribute('aria-valuetext')).toEqual('100%');
    }
}
