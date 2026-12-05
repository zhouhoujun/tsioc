import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { LineCommentEditorComponent, LineCommentModule } from '../line-comment';

@Component({
    selector: 'line-comment-editor-host',
    imports: [LineCommentEditorComponent],
    template: `
    <ui-line-comment-editor :value="value" label="Review note" placeholder="Explain the change"
        :changeAction="onChange" :submitAction="onSubmit" :cancelAction="onCancel"
        :mentionSource="onMention" :submitting="submitting"
        :maxLength="maxLength" :showCount="showCount" :autoGrow="autoGrow" :autoGrowMax="autoGrowMax"></ui-line-comment-editor>`
})
class LineCommentEditorHostComponent {
    value = 'Initial';
    submitting = false;
    changes: string[] = [];
    submitted: string[] = [];
    cancels = 0;
    onChange = (value: string) => { this.value = value; this.changes.push(value); };
    onSubmit = (value: string) => { this.submitted.push(value); };
    onCancel = () => { this.cancels += 1; };
    maxLength = 0;
    showCount = false;
    autoGrow = false;
    autoGrowMax = 240;
    mentionQueries: string[] = [];
    onMention = async (query: string) => {
        this.mentionQueries.push(query);
        return ['alice', 'alex', 'bob'].filter(name => name.startsWith(query));
    };
}

@Suite('common line comment editor')
export class LineCommentEditorTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(LineCommentEditorHostComponent, {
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
        ref: ComponentRef<LineCommentEditorHostComponent>;
        host: LineCommentEditorHostComponent;
        root: HTMLElement;
        editor: HTMLElement;
        input: HTMLTextAreaElement;
        component: LineCommentEditorComponent;
    }> {
        const ref = this.ctx.get(ComponentFactory).create(LineCommentEditorHostComponent, { injector: this.ctx }) as ComponentRef<LineCommentEditorHostComponent>;
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        const commentRef = (ref.hostView.queryAll(LineCommentEditorComponent) as ComponentRef<LineCommentEditorComponent>[])[0];
        const editor = root.querySelector('.ui-line-comment-editor') as HTMLElement;
        return {
            ref,
            host: ref.instance as LineCommentEditorHostComponent,
            root,
            editor,
            input: editor.querySelector('textarea') as HTMLTextAreaElement,
            component: commentRef.instance
        };
    }

    @Test('renders the draft, labels and action buttons')
    async renders() {
        const { editor, input } = await this.mount();
        expect(editor.getAttribute('aria-label')).toEqual('Review note');
        expect(input.value).toEqual('Initial');
        expect(input.getAttribute('placeholder')).toEqual('Explain the change');
        expect(input.getAttribute('aria-label')).toEqual('Review note');
        expect(editor.querySelector('.ui-line-comment-editor-submit')?.textContent).toEqual('Comment');
        expect(editor.querySelector('.ui-line-comment-editor-cancel')?.textContent).toEqual('Cancel');
    }

    @Test('reports edits, submits with Ctrl/Cmd+Enter and cancels with Escape')
    async keys() {
        const { host, input } = await this.mount();
        const view = input.ownerDocument.defaultView as any;
        input.value = 'Please rename this';
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
        expect(host.changes).toEqual(['Please rename this']);

        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        expect(host.submitted).toEqual([]);
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
        expect(host.submitted).toEqual(['Please rename this']);
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
        expect(host.submitted).toEqual(['Please rename this', 'Please rename this']);

        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        expect(host.cancels).toEqual(1);
    }

    @Test('renders the character limit/count and grows the textarea')
    async counterAndGrowth() {
        const { editor, input, component } = await this.mount();
        component.maxLength = 10;
        component.showCount = true;
        component.autoGrow = true;
        component.autoGrowMax = 50;
        await Promise.resolve();
        expect(input.maxLength).toEqual(10);
        expect(editor.querySelector('.ui-line-comment-editor-count')?.textContent).toEqual('7 / 10');

        Object.defineProperty(input, 'scrollHeight', { configurable: true, value: 120 });
        const view = input.ownerDocument.defaultView as any;
        input.value = 'hello';
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
        await Promise.resolve();
        expect(editor.querySelector('.ui-line-comment-editor-count')?.textContent).toEqual('5 / 10');
        expect(input.style.height).toEqual('50px');
    }

    @Test('searches and inserts @mentions from the source')
    async mentions() {
        const { host, editor, input } = await this.mount();
        const view = input.ownerDocument.defaultView as any;
        const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

        input.value = 'Please ask @al';
        input.setSelectionRange(15, 15);
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
        await sleep(220);
        expect(host.mentionQueries).toEqual(['al']);
        const rows = Array.from(editor.querySelectorAll('.ui-line-comment-editor-mention')) as HTMLElement[];
        expect(rows.map(row => row.textContent)).toEqual(['alice', 'alex']);
        expect(rows[0].getAttribute('aria-selected')).toEqual('true');

        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await Promise.resolve();
        expect(editor.querySelector('.ui-line-comment-editor-mention.is-active')?.textContent).toEqual('alex');
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
        await Promise.resolve();
        expect(host.value).toEqual('Please ask @alex ');
        expect(editor.querySelector('.ui-line-comment-editor-mentions')).toBeNull();
    }

    @Test('Escape dismisses mentions without cancelling the editor')
    async mentionEscape() {
        const { host, editor, input } = await this.mount();
        const view = input.ownerDocument.defaultView as any;
        const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
        input.value = '@al';
        input.setSelectionRange(3, 3);
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
        await sleep(220);
        expect(editor.querySelectorAll('.ui-line-comment-editor-mention').length).toEqual(2);
        input.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await Promise.resolve();
        expect(editor.querySelector('.ui-line-comment-editor-mentions')).toBeNull();
        expect(host.cancels).toEqual(0);
    }

    @Test('locks the editor while submitting')
    async submitting() {
        const { host, editor, input } = await this.mount();
        host.submitting = true;
        await Promise.resolve();
        expect(input.disabled).toEqual(true);
        expect((editor.querySelector('.ui-line-comment-editor-submit') as HTMLButtonElement).disabled).toEqual(true);
        expect(editor.querySelector('.ui-line-comment-editor-submit')?.textContent).toEqual('Sending…');
        expect((editor.querySelector('.ui-line-comment-editor-cancel') as HTMLButtonElement).disabled).toEqual(true);
    }
}
