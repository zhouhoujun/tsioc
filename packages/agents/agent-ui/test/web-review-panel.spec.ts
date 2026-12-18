import expect = require('expect');
import { After, AfterEach, Before, Suite, Test } from '@tsdi/unit';
import { Application, ApplicationContext } from '@tsdi/core';
import { Component, ComponentFactory, ComponentRef, ComponentsModule } from '@tsdi/components';
import { DOCUMENT } from '@tsdi/common';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { AgentWebReviewPanelComponent } from '../web/review-panel';
import { AGENT_WEB_CONFIG } from '../web-console/web-config';

const DOM_GLOBAL_KEYS = [
    'window', 'document', 'navigator', 'MutationObserver', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', 'HTMLElement', 'Element', 'Node',
    'Range', 'Selection', 'Text', 'MouseEvent', 'Event', 'KeyboardEvent', 'Window'
];

function installDomGlobals(dom: any): () => void {
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const key of DOM_GLOBAL_KEYS) {
        const value = key === 'window' ? dom.window : dom.window[key];
        if (value === undefined) {
            continue;
        }
        saved.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
        try {
            Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        } catch {
            (globalThis as any)[key] = value;
        }
    }
    return () => {
        for (const [key, descriptor] of saved) {
            if (descriptor) {
                Object.defineProperty(globalThis, key, descriptor);
            } else {
                delete (globalThis as any)[key];
            }
        }
    };
}

async function settleAsync(times = 16): Promise<void> {
    for (let index = 0; index < times; index++) {
        await Promise.resolve();
    }
    await new Promise(resolve => setTimeout(resolve, 0));
}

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
    dom!: any;
    restoreGlobals?: () => void;
    private mountedRefs: Array<ComponentRef<unknown>> = [];

    @Before()
    async init() {
        const { JSDOM } = require('jsdom');
        this.dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', {
            pretendToBeVisual: true,
            url: 'http://localhost/'
        });
        const rangeProto = this.dom.window.Range?.prototype;
        if (rangeProto && typeof rangeProto.getClientRects !== 'function') {
            rangeProto.getClientRects = () => [];
        }
        if (rangeProto && typeof rangeProto.getBoundingClientRect !== 'function') {
            rangeProto.getBoundingClientRect = () => ({
                x: 0, y: 0, top: 0, left: 0, bottom: 0, right: 0, width: 0, height: 0,
                toJSON() { return this; }
            });
        }
        this.restoreGlobals = installDomGlobals(this.dom);
        this.ctx = await Application.run(WebReviewHostComponent, {
            deps: [HtmlTemplateModule, ComponentsModule],
            providers: [
                { provide: AGENT_WEB_CONFIG, useValue: { localeState: { locale: 'en' } } },
                { provide: DOCUMENT, useValue: this.dom.window.document }
            ]
        });
    }

    @AfterEach()
    async disposeMounted() {
        const refs = this.mountedRefs;
        this.mountedRefs = [];
        for (const ref of refs) {
            await ref.destroy();
        }
    }

    @After()
    async clean() {
        try {
            await this.ctx.close();
        } finally {
            this.dom?.window?.close?.();
            this.restoreGlobals?.();
            this.restoreGlobals = undefined;
        }
    }

    protected async waitFor(root: HTMLElement, selector: string): Promise<HTMLElement> {
        for (let attempt = 0; attempt < 400; attempt++) {
            const node = root.querySelector(selector) as HTMLElement | null;
            if (node) {
                return node;
            }
            await new Promise(resolve => setTimeout(resolve, 5));
        }
        throw new Error(`Timed out waiting for ${selector}`);
    }

    protected async mount(): Promise<{ host: WebReviewHostComponent; root: HTMLElement }> {
        const ref = this.ctx.get(ComponentFactory).create(WebReviewHostComponent, { injector: this.ctx }) as ComponentRef<WebReviewHostComponent>;
        this.mountedRefs.push(ref);
        await ref.render();
        await Promise.resolve();
        const root = ref.hostView.rootNodes.find(node => (node as HTMLElement).nodeType === 1) as HTMLElement;
        await this.waitFor(root, 'agent-web-review-code-view .cm-editor');
        await this.waitFor(root, '.agent-web-review-line');
        await settleAsync();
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
        expect(anchoredLine.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
            .toContain('Check this branch');
        const fileBadge = root.querySelector('.agent-web-review-file-row .agent-web-review-file-comments');
        expect(fileBadge?.textContent).toEqual('1');
        const toolbarCount = root.querySelector('.agent-web-review-comment-count');
        expect(toolbarCount?.textContent).toContain('1');

        const revealed: string[] = [];
        const scrollPrototype = this.dom.window.HTMLElement.prototype;
        const originalScrollIntoView = scrollPrototype.scrollIntoView;
        scrollPrototype.scrollIntoView = function () {
            revealed.push(this.getAttribute?.('data-line') || '');
        };
        try {
            (toolbarCount as HTMLButtonElement).click();
            await settleAsync();
            expect(revealed).toEqual(['3']);
            (root.querySelector('.agent-web-review-line-comment-range') as HTMLButtonElement).click();
            await settleAsync();
            expect(revealed).toEqual(['3', '3']);
            const selectedLine = root.querySelector('.agent-web-review-line.is-selected[data-line="3"]') as HTMLElement;
            expect(selectedLine.classList.contains('is-selected')).toEqual(true);
        } finally {
            scrollPrototype.scrollIntoView = originalScrollIntoView;
        }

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
        const settle = () => settleAsync();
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
        expect(contextLine.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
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
        expect(revealedContext.querySelector('.agent-web-review-line-comment .ui-line-comment-text')?.textContent)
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
        const settle = () => settleAsync();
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

    @Test('keeps opened review files in editor tabs with close and neighbor selection')
    async editorTabs() {
        const { root } = await this.mount();
        const settle = () => settleAsync();
        const tabs = () => Array.from(root.querySelectorAll('.agent-web-review-tab')) as HTMLElement[];
        expect(tabs().length).toEqual(1);
        expect(tabs()[0].textContent).toContain('a.ts');
        expect(tabs()[0].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('true');
        expect(tabs()[0].querySelector('.agent-web-review-tab-close')).toEqual(null);

        const readme = Array.from(root.querySelectorAll('.agent-web-review-file-row'))
            .find(row => row.textContent?.includes('README.md')) as HTMLElement;
        readme.click();
        await settle();
        expect(tabs().length).toEqual(2);
        expect(tabs()[1].classList.contains('is-active')).toEqual(true);
        expect(tabs()[1].querySelector('[role="tab"]')?.getAttribute('aria-selected')).toEqual('true');
        const close = tabs()[1].querySelector('.agent-web-review-tab-close') as HTMLButtonElement;
        expect(!!close).toEqual(true);
        close.click();
        await settle();
        expect(tabs().length).toEqual(1);
        expect(tabs()[0].textContent).toContain('a.ts');
        expect(root.querySelector('.agent-web-review-file-row.is-active')?.textContent).toContain('src/a.ts');
    }

    @Test('switches between unified/split diffs and collapses unchanged lines')
    async viewModes() {
        const { root } = await this.mount();
        const settle = () => settleAsync();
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
        await settleAsync();
        expect(rows()[1].classList.contains('is-active')).toEqual(true);
        expect(root.querySelectorAll('.agent-web-review-line').length).toEqual(2);
        expect(root.textContent).toContain('intro');

        (root.querySelector('.agent-web-review-close') as HTMLButtonElement).click();
        expect(host.closes).toEqual(1);
    }

    @Test('mounts a read-only CodeMirror diff view with line decorations and no window spacers')
    async codeMirrorDecorations() {
        const { root } = await this.mount();
        const editor = root.querySelector('agent-web-review-code-view .cm-editor') as HTMLElement;
        expect(!!editor).toEqual(true);
        const content = root.querySelector('agent-web-review-code-view .cm-content') as HTMLElement;
        expect(content.getAttribute('contenteditable')).toEqual('false');
        expect(content.getAttribute('aria-readonly')).toEqual('true');
        expect(root.querySelectorAll('.agent-web-review-window-spacer').length).toEqual(0);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-add').length).toEqual(2);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-remove').length).toEqual(1);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-hunk').length).toEqual(1);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-context').length).toBeGreaterThan(0);
        const removed = root.querySelector('.cm-line.agent-web-review-line.is-remove[data-line="5"]') as HTMLElement;
        expect(!!removed).toEqual(true);
        expect(removed.querySelector('.agent-web-review-line-number')?.textContent).toEqual('5');
        expect(removed.querySelector('.agent-web-review-line-text')?.textContent).toEqual('-const e = 5;');
        const added = root.querySelector('.cm-line.agent-web-review-line.is-add[data-line="5"]') as HTMLElement;
        expect(!!added).toEqual(true);
        expect(added.querySelector('.agent-web-review-line-text')?.textContent).toEqual('+const e = 6;');
    }

    @Test('keeps the CodeMirror document and decorations in sync across folds, comments and file switches')
    async codeMirrorSync() {
        const { root } = await this.mount();
        const lineCountBefore = root.querySelectorAll('.cm-line.agent-web-review-line').length;
        const line = root.querySelector('.agent-web-review-line[data-line="3"]') as HTMLElement;
        line.click();
        await settleAsync();
        const editor = root.querySelector('.agent-web-review-line-editor') as HTMLElement;
        const input = editor.querySelector('.ui-line-comment-editor-input') as HTMLTextAreaElement;
        input.value = 'Widget comment';
        input.dispatchEvent(new (input.ownerDocument.defaultView as any).Event('input', { bubbles: true }));
        await settleAsync();
        (editor.querySelector('.ui-line-comment-editor-submit') as HTMLButtonElement).click();
        await settleAsync(24);
        const anchored = root.querySelector('.cm-line.agent-web-review-line[data-line="3"] .agent-web-review-inline-comments .ui-line-comment-text');
        expect(anchored?.textContent).toContain('Widget comment');
        expect(root.querySelectorAll('.cm-line.agent-web-review-line').length).toEqual(lineCountBefore);

        (root.querySelector('[data-view="collapse"]') as HTMLButtonElement).click();
        await settleAsync(24);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-context').length).toEqual(0);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-meta').length).toBeGreaterThan(0);
        (root.querySelector('[data-view="expand"]') as HTMLButtonElement).click();
        await settleAsync(24);
        expect(root.querySelectorAll('.cm-line.agent-web-review-line.is-context').length).toBeGreaterThan(0);

        (root.querySelector('[data-view="split"]') as HTMLButtonElement).click();
        await settleAsync(24);
        const splitCell = root.querySelector('.agent-web-review-split-cell.is-old') as HTMLElement;
        expect(!!splitCell).toEqual(true);
        expect(root.querySelector('.cm-line.agent-web-review-split-block')?.classList.contains('agent-web-review-split-block')).toEqual(true);

        const rows = () => Array.from(root.querySelectorAll('.agent-web-review-file-row')) as HTMLElement[];
        rows()[1].click();
        await settleAsync(24);
        expect(root.querySelectorAll('.cm-line.agent-web-review-split-block').length).toEqual(2);
        expect(root.querySelector('.agent-web-review-split-cell.is-new .agent-web-review-line-text')?.textContent).toContain('intro');
    }
}
