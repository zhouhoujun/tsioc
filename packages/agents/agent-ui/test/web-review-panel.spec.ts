import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentWebReviewPanelComponent } from '../web/review-panel';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

@Component({
    selector: 'web-review-host',
    imports: [AgentWebReviewPanelComponent],
    template: `<agent-web-review-panel :state="reviewState" @closeAction="onClose"></agent-web-review-panel>`
})
class WebReviewHostComponent {
    closes = 0;
    annotationCalls: any[] = [];
    mentionQueries: string[] = [];
    reviewFileAnnotations: Record<string, any> = {};
    setReviewFileAnnotation = (status: string, comment: string | undefined, path: string) => {
        this.reviewFileAnnotations[path] = { status, comment, createdAt: 'now' };
        this.annotationCalls.push([status, comment, path]);
    };
    clearReviewFileAnnotation = (path: string) => {
        delete this.reviewFileAnnotations[path];
        this.annotationCalls.push(['clear', undefined, path]);
    };
    reviewState = {
        workspace: '/workspace',
        mentionCatalog: [],
        workspaceMentionResolver: {
            resolveSuggestions: async (workspace: string, token: string) => {
                this.mentionQueries.push(`${workspace}|${token}`);
                return [{ label: '@src/a.ts', value: '@src/a.ts' }];
            },
            resolveContext: async () => []
        },
        reviewFileAnnotations: this.reviewFileAnnotations,
        reviewFileSections: [
            { path: 'src/a.ts', additions: 2, deletions: 1, status: 'update', lines: ['diff --git a/src/a.ts b/src/a.ts', '@@ -1,5 +1,6 @@', ' const a = 1;', ' const b = 2;', ' const c = 3;', ' const d = 4;', '-const e = 5;', '+const e = 6;', '+const f = 7;'] },
            { path: 'README.md', additions: 1, deletions: 0, status: 'add', lines: ['@@ -0,0 +1 @@', '+intro'] }
        ],
        setReviewFileAnnotation: this.setReviewFileAnnotation,
        clearReviewFileAnnotation: this.clearReviewFileAnnotation,
        reviewLineComments: [] as any[],
        reviewLineCommentsError: '',
        commentCounter: 0,
        getReviewLineComments(path: string) {
            return this.reviewLineComments.filter((comment: any) => comment.path === path);
        },
        async saveReviewLineComment(input: any) {
            const saved = { ...input, id: input.id || `c${++this.commentCounter}`, endLine: input.endLine ?? input.startLine };
            this.reviewLineComments = input.id
                ? this.reviewLineComments.map((comment: any) => comment.id === input.id ? saved : comment)
                : [...this.reviewLineComments, saved];
            return saved;
        },
        async deleteReviewLineComment(id: string) {
            const before = this.reviewLineComments.length;
            this.reviewLineComments = this.reviewLineComments.filter((comment: any) => comment.id !== id);
            return this.reviewLineComments.length !== before;
        }
    };
    onClose = () => { this.closes += 1; };
}

@Suite('web review panel')
export class WebReviewPanelTest {
    ctx!: ApplicationContext;

    @Before()
    async init() {
        this.ctx = await Application.run(WebReviewHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } },
                {
                    provide: DOCUMENT,
                    useFactory: () => {
                        const { JSDOM } = require('jsdom');
                        return new JSDOM('<!DOCTYPE html><html><body></body></html>').window.document;
                    }
                }
            ]
        });
    }

    @After()
    async clean() {
        await this.ctx.close();
    }

    protected async mount(): Promise<{ host: WebReviewHostComponent; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(WebReviewHostComponent, { injector: this.ctx }) as ComponentRef<WebReviewHostComponent>;
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        return { host: ref.instance as WebReviewHostComponent, root };
    }

    @Test('saves, rejects and clears the file comment through the existing store')
    async comments() {
        const { host, root } = await this.mount();
        const input = root.querySelector('.ui-line-comment-editor-input') as HTMLTextAreaElement;
        input.value = 'Please document this';
        input.dispatchEvent(new (input.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        (root.querySelector('.ui-line-comment-editor-submit') as HTMLButtonElement).click();
        await Promise.resolve();
        expect(host.annotationCalls).toEqual([['approved', 'Please document this', 'src/a.ts']]);
        // The page hands the panel a raw console state, so a local annotation
        // save must still re-render the status badge and saved comment.
        expect((root.querySelector('.agent-web-review-comment-status') as HTMLElement)?.textContent?.trim())
            .toEqual('Approve');
        expect((root.querySelector('.agent-web-review-comment .ui-line-comment-text') as HTMLElement)?.textContent)
            .toContain('Please document this');

        (root.querySelector('.agent-web-review-reject') as HTMLButtonElement).click();
        await Promise.resolve();
        expect(host.annotationCalls[1]).toEqual(['rejected', 'Please document this', 'src/a.ts']);

        (root.querySelector('.ui-line-comment-editor-cancel') as HTMLButtonElement).click();
        await Promise.resolve();
        expect(host.annotationCalls[2]).toEqual(['clear', undefined, 'src/a.ts']);
    }

    @Test('anchors a line comment to the clicked diff line and deletes it')
    async lineComment() {
        const { host, root } = await this.mount();
        const line = root.querySelector('.agent-web-review-line[data-line="3"]') as HTMLElement;
        expect(!!line).toEqual(true);
        line.click();
        await Promise.resolve();
        const editor = root.querySelector('.agent-web-review-line-editor') as HTMLElement;
        expect(!!editor).toEqual(true);
        const input = editor.querySelector('.ui-line-comment-editor-input') as HTMLTextAreaElement;
        input.value = 'Check this branch';
        input.dispatchEvent(new (input.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        (editor.querySelector('.ui-line-comment-editor-submit') as HTMLButtonElement).click();
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(host.reviewState.reviewLineComments.length).toEqual(1);
        expect(host.reviewState.reviewLineComments[0].path).toEqual('src/a.ts');
        expect(host.reviewState.reviewLineComments[0].startLine).toEqual(3);
        expect(host.reviewState.reviewLineComments[0].body).toEqual('Check this branch');
        const card = root.querySelector('.agent-web-review-line-comment .ui-line-comment-text');
        expect(card?.textContent).toContain('Check this branch');
        const anchoredLine = root.querySelector('.agent-web-review-line[data-line="3"]') as HTMLElement;
        expect(anchoredLine.parentElement?.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
            .toContain('Check this branch');
        const fileBadge = root.querySelector('.agent-web-review-file-row .agent-web-review-file-comments');
        expect(fileBadge?.textContent).toEqual('1');
        const toolbarCount = root.querySelector('.agent-web-review-comment-count');
        expect(toolbarCount?.textContent).toContain('1');

        const revealed: string[] = [];
        const anchoredRow = root.querySelector('.agent-web-review-line[data-line="3"]') as HTMLElement;
        (anchoredRow as any).scrollIntoView = () => { revealed.push(anchoredRow.getAttribute('data-line') || ''); };
        (toolbarCount as HTMLButtonElement).click();
        await Promise.resolve();
        await Promise.resolve();
        expect(revealed).toEqual(['3']);
        (root.querySelector('.agent-web-review-line-comment-range') as HTMLButtonElement).click();
        await Promise.resolve();
        await Promise.resolve();
        expect(revealed).toEqual(['3', '3']);
        expect(anchoredRow.classList.contains('is-selected')).toEqual(true);

        (root.querySelector('.agent-web-review-line-comment-edit') as HTMLButtonElement).click();
        await Promise.resolve();
        const editInput = root.querySelector('.agent-web-review-line-editor .ui-line-comment-editor-input') as HTMLTextAreaElement;
        expect(editInput.value).toEqual('Check this branch');
        editInput.value = 'Check this branch twice';
        editInput.dispatchEvent(new (editInput.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await Promise.resolve();
        (root.querySelector('.agent-web-review-line-editor .ui-line-comment-editor-submit') as HTMLButtonElement).click();
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(host.reviewState.reviewLineComments.length).toEqual(1);
        expect(host.reviewState.reviewLineComments[0].id).toEqual('c1');
        expect(host.reviewState.reviewLineComments[0].body).toEqual('Check this branch twice');
        // Cached placements must not pin the old body after an edit.
        expect((root.querySelector('.agent-web-review-line-comment .ui-line-comment-text') as HTMLElement).textContent)
            .toEqual('Check this branch twice');

        (root.querySelector('.agent-web-review-line-comment-delete') as HTMLButtonElement).click();
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(host.reviewState.reviewLineComments.length).toEqual(0);
        expect(root.querySelector('.agent-web-review-file-comments')).toEqual(null);
        expect(root.querySelector('.agent-web-review-comment-count')).toEqual(null);
    }

    @Test('renders comments inline in unified and split views, with hidden rows in the detached list')
    async inlineCommentPlacement() {
        const { host, root } = await this.mount();
        const settle = async () => { for (let index = 0; index < 8; index++) await Promise.resolve(); };
        (root.querySelector('.agent-web-review-line[data-line="1"]') as HTMLElement).click();
        await settle();
        const editor = root.querySelector('.agent-web-review-line-editor') as HTMLElement;
        const input = editor.querySelector('.ui-line-comment-editor-input') as HTMLTextAreaElement;
        input.value = 'Context note';
        input.dispatchEvent(new (input.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        (editor.querySelector('.ui-line-comment-editor-submit') as HTMLButtonElement).click();
        await new Promise(resolve => setTimeout(resolve, 20));

        expect(host.reviewState.reviewLineComments[0].startLine).toEqual(1);
        const contextLine = root.querySelector('.agent-web-review-line[data-line="1"]') as HTMLElement;
        expect(contextLine.parentElement?.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
            .toContain('Context note');
        expect(root.querySelector('.agent-web-review-line-comments')).toEqual(null);

        (root.querySelector('[data-view="split"]') as HTMLButtonElement).click();
        await settle();
        expect(root.querySelector('.agent-web-review-split-block .agent-web-review-line-comment .ui-line-comment-text')?.textContent)
            .toContain('Context note');

        (root.querySelector('[data-view="unified"]') as HTMLButtonElement).click();
        await settle();
        (root.querySelector('[data-view="collapse"]') as HTMLButtonElement).click();
        await settle();
        expect(root.querySelector('.agent-web-review-line[data-line="1"]')).toEqual(null);
        expect(root.querySelector('.agent-web-review-line-comments .ui-line-comment-text')?.textContent)
            .toContain('Context note');

        // Clicking a detached comment must reveal its hidden row instead of
        // leaving the user on a collapsed view where nothing happens.
        (root.querySelector('.agent-web-review-line-comments .agent-web-review-line-comment-range') as HTMLButtonElement).click();
        await settle();
        const revealedContext = root.querySelector('.agent-web-review-line[data-line="1"]') as HTMLElement;
        expect(revealedContext).toBeTruthy();
        expect(revealedContext.parentElement?.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
            .toContain('Context note');
        expect(root.querySelector('.agent-web-review-line-comments')).toEqual(null);
    }

    @Test('offers workspace mentions while composing a line comment')
    async lineCommentMentions() {
        const { host, root } = await this.mount();
        (root.querySelector('.agent-web-review-line[data-line="3"]') as HTMLElement).click();
        await Promise.resolve();
        const editor = root.querySelector('.agent-web-review-line-editor') as HTMLElement;
        const input = editor.querySelector('.ui-line-comment-editor-input') as HTMLTextAreaElement;
        const view = input.ownerDocument.defaultView as any;
        input.value = '@src/a';
        input.setSelectionRange(6, 6);
        input.dispatchEvent(new view.Event('input', { bubbles: true }));
        await new Promise(resolve => setTimeout(resolve, 220));

        expect(host.mentionQueries).toEqual(['/workspace|@src/a']);
        const options = Array.from(editor.querySelectorAll('.ui-line-comment-editor-mention')) as HTMLElement[];
        expect(options.map(option => option.textContent)).toEqual(['src/a.ts']);
        options[0].dispatchEvent(new view.MouseEvent('mousedown', { bubbles: true }));
        await Promise.resolve();
        expect(input.value).toEqual('@src/a.ts ');
    }

    @Test('filters files, toggles the sidebar and cycles between files')
    async navigation() {
        const { root } = await this.mount();
        const settle = async () => { for (let index = 0; index < 6; index++) await Promise.resolve(); };
        const rows = () => Array.from(root.querySelectorAll('.agent-web-review-file-row')) as HTMLElement[];
        const filter = root.querySelector('.agent-web-review-filter-input') as HTMLInputElement;
        filter.value = 'README';
        filter.dispatchEvent(new (filter.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        expect(rows().length).toEqual(1);
        expect(rows()[0].textContent).toContain('README.md');

        filter.value = 'missing';
        filter.dispatchEvent(new (filter.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        expect(rows().length).toEqual(0);
        expect(root.textContent).toContain('No matching files.');

        filter.value = '';
        filter.dispatchEvent(new (filter.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settle();
        const next = root.querySelectorAll('.agent-web-review-file-nav')[1] as HTMLButtonElement;
        next.click();
        await settle();
        expect(root.querySelector('.agent-web-review-file-row.is-active')?.textContent).toContain('README.md');
        next.click();
        await settle();
        expect(root.querySelector('.agent-web-review-file-row.is-active')?.textContent).toContain('src/a.ts');

        const reviewPanelRoot = root.querySelector('[data-component="session-review-v2"]') as HTMLElement;
        (root.querySelector('.session-review-v2-sidebar-toggle') as HTMLButtonElement).click();
        await settle();
        expect(reviewPanelRoot.hasAttribute('data-sidebar-collapsed')).toEqual(true);
        (root.querySelector('.session-review-v2-sidebar-toggle') as HTMLButtonElement).click();
        await settle();
        expect(reviewPanelRoot.hasAttribute('data-sidebar-collapsed')).toEqual(false);
    }

    @Test('switches between unified/split diffs and collapses unchanged lines')
    async viewModes() {
        const { root } = await this.mount();
        const settle = async () => { for (let index = 0; index < 6; index++) await Promise.resolve(); };
        const toggle = (view: string) => root.querySelector(`.agent-web-review-view-toggle[data-view="${view}"]`) as HTMLButtonElement;
        const unifiedLines = () => root.querySelectorAll('.agent-web-review-line');
        const contextLines = () => root.querySelectorAll('.agent-web-review-line.is-context');

        toggle('split').click();
        await settle();
        expect(root.querySelectorAll('.agent-web-review-split-cell.is-old').length).toBeGreaterThan(0);
        expect(root.querySelectorAll('.agent-web-review-split-cell.is-remove').length).toEqual(1);
        expect(root.querySelectorAll('.agent-web-review-split-cell.is-add').length).toEqual(2);
        expect(root.textContent).toContain('const b = 2;');
        expect(root.textContent).toContain('const c = 3;');

        toggle('unified').click();
        await settle();
        expect(unifiedLines().length).toBeGreaterThan(0);
        toggle('collapse').click();
        await settle();
        expect(contextLines().length).toEqual(0);
        expect(root.querySelectorAll('.agent-web-review-line.is-add').length).toEqual(2);
        toggle('expand').click();
        await settle();
        expect(contextLines().length).toBeGreaterThan(0);
    }

    @Test('renders files, totals, diff tones and file selection')
    async renders() {
        const { host, root } = await this.mount();
        const rows = () => Array.from(root.querySelectorAll('.agent-web-review-file-row')) as HTMLElement[];
        expect(rows().length).toEqual(2);
        expect(root.querySelector('.agent-web-review-totals .ui-diff-changes')?.textContent).toContain('+3');
        expect(root.querySelector('.agent-web-review-totals .ui-diff-changes')?.textContent).toContain('-1');
        expect(root.querySelectorAll('.agent-web-review-line.is-add').length).toEqual(2);
        expect(root.querySelectorAll('.agent-web-review-line.is-remove').length).toEqual(1);
        expect(root.querySelector('.agent-web-review-line.is-hunk')).toBeTruthy();

        rows()[1].click();
        await Promise.resolve();
        expect(rows()[1].classList.contains('is-active')).toEqual(true);
        expect(root.querySelectorAll('.agent-web-review-line').length).toEqual(2);
        expect(root.textContent).toContain('intro');

        (root.querySelector('.agent-web-review-close') as HTMLButtonElement).click();
        expect(host.closes).toEqual(1);
    }
}
