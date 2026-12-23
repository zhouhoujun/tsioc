import expect = require('expect');
import { Subject } from 'rxjs';
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '../src';

class ObservableState {
    status = new Subject<string>();
    tone = new Subject<string>();
}

@Component({
    selector: 'observable-host',
    template: `
    <section>
        <span class="status" :class="toneClass">{{status}}</span>
    </section>
    `
})
class ObservableHostComponent {
    constructor(public state: ObservableState) {
    }

    get status(): string {
        return this.state.status as unknown as string;
    }

    get toneClass(): string {
        return `tone-${this.state.tone}`;
    }
}

@Suite('HTML Observable state reactivity')
export class ReactiveObservableTest {
    ctx!: ApplicationContext;
    state!: ObservableState;

    @Before()
    async init() {
        this.state = new ObservableState();
        this.ctx = await Application.run(ObservableHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [{
                provide: ObservableState,
                useFactory: () => this.state
            }, {
                provide: DOCUMENT,
                useFactory: () => {
                    const { JSDOM } = require('jsdom');
                    return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                }
            }]
        });
    }

    @Test('subscribes template bindings to Observable state and unsubscribes on destroy')
    async followsObservableEmissions() {
        const ref = this.ctx.runners.getRef(ObservableHostComponent) as ComponentRef<ObservableHostComponent>;
        const root = ref.hostView.rootNodes[0] as any;
        const status = root.querySelector('.status');

        expect(this.state.status.observed).toBe(true);
        expect(this.state.tone.observed).toBe(true);
        expect(status.textContent).toBe('');

        this.state.status.next('running');
        this.state.tone.next('active');
        await Promise.resolve();

        expect(status.textContent).toBe('running');
        expect(status.className).toContain('tone-active');

        this.state.status.next('done');
        await Promise.resolve();
        expect(status.textContent).toBe('done');

        const ctx = this.ctx;
        this.ctx = undefined as any;
        await ctx.close();
        expect(this.state.status.observed).toBe(false);
        expect(this.state.tone.observed).toBe(false);
    }

    @After()
    async clean() {
        await this.ctx?.close();
    }
}
