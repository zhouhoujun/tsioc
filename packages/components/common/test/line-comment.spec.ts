import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { LineCommentComponent, LineCommentModule } from '../line-comment';

@Component({
    selector: 'line-comment-host',
    imports: [LineCommentComponent],
    template: `
    <ui-line-comment comment="Please rename this" selection="src/app.ts · L12"
        :openAction="onOpen"></ui-line-comment>
    <ui-line-comment comment="Read only"></ui-line-comment>
    <ui-line-comment>
        <span class="rich-body">Rich body</span>
        <button slot="actions" class="rich-tool" type="button">Resolve</button>
    </ui-line-comment>`
})
class LineCommentHostComponent {
    opened = 0;
    onOpen = () => { this.opened += 1; };
}

@Suite('common line comment')
export class LineCommentTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(LineCommentHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule, LineCommentModule],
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
        ref: ComponentRef<LineCommentHostComponent>;
        roots: HTMLElement[];
        host: LineCommentHostComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(LineCommentHostComponent, {
            injector: this.ctx
        }) as ComponentRef<LineCommentHostComponent>;
        await ref.render();
        await Promise.resolve();
        const comments = ref.hostView.queryAll(LineCommentComponent) as ComponentRef<LineCommentComponent>[];
        return {
            ref,
            roots: comments.map(comment => {
                const node = comment.hostView.rootNodes[0] as HTMLElement;
                return node?.classList?.contains('ui-line-comment') ? node : node?.querySelector?.('.ui-line-comment') as HTMLElement;
            }),
            host: ref.instance as LineCommentHostComponent
        };
    }

    @Test('renders the comment body, selection context and accessible name')
    async rendersCard() {
        const { roots } = await this.mount();
        const [card, readonly] = roots;
        expect(card.getAttribute('role')).toEqual('group');
        expect(card.getAttribute('aria-label')).toEqual('Please rename this');
        expect(card.querySelector('.ui-line-comment-text')?.textContent).toEqual('Please rename this');
        expect(card.querySelector('.ui-line-comment-selection')?.textContent).toEqual('src/app.ts · L12');
        expect(card.dataset.clickable).toEqual('true');
        expect(card.getAttribute('tabindex')).toEqual('0');
        expect(card.classList.contains('is-clickable')).toEqual(true);

        expect(readonly.dataset.clickable).toEqual('false');
        expect(readonly.getAttribute('tabindex')).toEqual('-1');
        expect(readonly.classList.contains('is-clickable')).toEqual(false);
    }

    @Test('opens from click or Enter/Space when the host supplies an action')
    async opens() {
        const { host, roots } = await this.mount();
        const card = roots[0];
        const view = card.ownerDocument.defaultView as any;
        card.click();
        card.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        card.dispatchEvent(new view.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
        expect(host.opened).toEqual(3);
        card.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'x', bubbles: true }));
        expect(host.opened).toEqual(3);
    }

    @Test('projects rich content and keeps the actions slot')
    async projects() {
        const { roots } = await this.mount();
        const rich = roots[2];
        expect(rich.querySelector('.rich-body')?.textContent).toEqual('Rich body');
        expect(rich.querySelector('.ui-line-comment-actions .rich-tool')?.textContent).toEqual('Resolve');
        expect(rich.querySelector('.ui-line-comment-text')).toBeNull();
    }
}
