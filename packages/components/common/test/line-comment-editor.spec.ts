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
        :submitting="submitting"></ui-line-comment-editor>`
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
    }> {
        const ref = this.ctx.get(ComponentFactory).create(LineCommentEditorHostComponent, { injector: this.ctx }) as ComponentRef<LineCommentEditorHostComponent>;
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        const editor = root.querySelector('.ui-line-comment-editor') as HTMLElement;
        return {
            ref,
            host: ref.instance as LineCommentEditorHostComponent,
            root,
            editor,
            input: editor.querySelector('textarea') as HTMLTextAreaElement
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
