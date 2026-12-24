import expect = require('expect');
import { After, Before, Suite, Test } from '@tsdi/unit';
import { Application } from '@tsdi/core';
import { ComponentsModule } from '@tsdi/components';
import { HtmlTemplateModule } from '@tsdi/components/html';
import { DOCUMENT } from '@tsdi/common';
import { WebCodePreviewComponent } from '../web/workspace-code-preview';
import { WorkspaceFilesComponent } from '../src/WorkspaceFilesComponent';
import { WORKSPACE_FILES_ADAPTER } from '../src/WorkspaceFilesAdapter';
import { createWebWorkspaceFilesAdapter } from '../web/workspace-files-adapter';

const DOM_GLOBAL_KEYS = [
    'window', 'document', 'navigator', 'MutationObserver', 'requestAnimationFrame',
    'cancelAnimationFrame', 'getComputedStyle', 'HTMLElement', 'Element', 'Node',
    'Range', 'Selection', 'Text', 'MouseEvent', 'Event', 'KeyboardEvent', 'Window'
];

function installDomGlobals(dom: any): () => void {
    const saved: Array<[string, PropertyDescriptor | undefined]> = [];
    for (const key of DOM_GLOBAL_KEYS) {
        const value = key === 'window' ? dom.window : dom.window[key];
        if (value === undefined) continue;
        saved.push([key, Object.getOwnPropertyDescriptor(globalThis, key)]);
        try {
            Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
        } catch {
            (globalThis as any)[key] = value;
        }
    }
    return () => {
        for (const [key, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, key, descriptor);
            else delete (globalThis as any)[key];
        }
    };
}

async function waitFor(root: HTMLElement, selector: string): Promise<HTMLElement> {
    for (let attempt = 0; attempt < 400; attempt++) {
        const node = root.querySelector(selector) as HTMLElement | null;
        if (node) return node;
        await new Promise(resolve => setTimeout(resolve, 5));
    }
    throw new Error(`Timed out waiting for ${selector}`);
}

@Suite('web workspace code preview')
export class WebWorkspaceCodePreviewTest {
    dom!: any;
    restoreGlobals?: () => void;

    @Before()
    init() {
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
    }

    @After()
    clean() {
        this.dom?.window?.close?.();
        this.restoreGlobals?.();
        this.restoreGlobals = undefined;
    }

    protected createHost(): { host: HTMLElement; body: HTMLElement } {
        const host = this.dom.window.document.createElement('agent-web-code-preview');
        const body = this.dom.window.document.createElement('div');
        body.className = 'agent-web-code-editor-body agent-web-code-preview-body';
        host.appendChild(body);
        this.dom.window.document.body.appendChild(host);
        return { host, body };
    }

    @Test('workspace files shell mounts the platform preview and editor components')
    async workspaceShell() {
        let saved: any = { path: '/ws/a.ts', content: 'export const answer = 42;', binary: false, truncated: false, size: 26, updatedAt: 1 };
        const adapter = createWebWorkspaceFilesAdapter({ workspace: '/ws', locale: 'en', localeState: { locale: 'en' } } as any, {
            list: async () => [{ name: 'a.ts', kind: 'file' }],
            read: async (path: string) => ({ ...saved, path }),
            write: async (path: string, content: string) => {
                saved = { ...saved, path, content };
                return { ...saved, path };
            }
        } as any, { pendingFile: '', pendingFileLine: 0, filesOpen: false } as any);
        const ctx = await Application.run(WorkspaceFilesComponent, {
            deps: [ComponentsModule, HtmlTemplateModule],
            providers: [
                { provide: DOCUMENT, useValue: this.dom.window.document },
                { provide: WORKSPACE_FILES_ADAPTER, useValue: adapter }
            ]
        });
        try {
            const ref = ctx.runners.getRef(WorkspaceFilesComponent) as any;
            const root = ref.hostView.rootNodes[0] as HTMLElement;
            this.dom.window.document.body.appendChild(root);
            for (let index = 0; index < 30; index += 1) await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 10));
            const row = root.querySelector('.agent-web-workspace-row[data-workspace-path="/ws/a.ts"]') as HTMLElement;
            expect(!!row).toEqual(true);
            row.click();
            await waitFor(root, '.agent-web-workspace-content .cm-editor');
            await waitFor(root, '.agent-web-workspace-content .cm-content');
            expect((root.querySelector('.agent-web-workspace-content .cm-content')?.textContent || ''))
                .toContain('export const answer = 42;');

            ref.instance.startEdit();
            await waitFor(root, '.agent-web-workspace-editor .cm-editor');
            await waitFor(root, '.agent-web-workspace-editor .cm-content');
            expect((root.querySelector('.agent-web-workspace-editor .cm-content')?.textContent || ''))
                .toContain('export const answer = 42;');

            root.remove();
        } finally {
            await ctx.close();
        }
    }

    @Test('mounts a read-only syntax-highlighted CodeMirror preview and follows file changes')
    async preview() {
        const { host, body } = this.createHost();
        const component = new WebCodePreviewComponent();
        (component as any).bodyRef = { nativeElement: body };
        component.path = 'src/app.ts';
        component.content = 'export const answer = 42;';
        component.scrollTop = 60;
        component.onAfterViewInit();
        await waitFor(host, '.cm-editor');
        await waitFor(host, '.cm-line');
        await waitFor(host, '.agent-web-code-keyword');

        expect(component.ready).toEqual(true);
        expect(component.language).toEqual('typescript');
        const content = host.querySelector('.cm-content') as HTMLElement;
        expect(content.getAttribute('contenteditable')).toEqual('false');
        expect(content.getAttribute('aria-readonly')).toEqual('true');
        expect(host.querySelectorAll('.cm-lineNumbers .cm-gutterElement').length).toBeGreaterThan(1);
        expect((content.textContent || '')).toContain('export const answer = 42;');
        expect(host.querySelectorAll('.agent-web-code-keyword').length).toBeGreaterThan(0);

        component.content = 'export const next = 1;';
        await new Promise(resolve => setTimeout(resolve, 0));
        expect((host.querySelector('.cm-content')?.textContent || '')).toContain('export const next = 1;');

        component.path = 'README.md';
        component.content = 'alpha changed\nnote\n';
        await new Promise(resolve => setTimeout(resolve, 10));
        expect(component.language).toEqual('markdown');
        expect((host.querySelector('.cm-content')?.textContent || '')).toContain('alpha changed');

        expect(component.scrollTop).toEqual(60);
        component.scrollTop = 90;
        expect(component.scrollTop).toEqual(90);
        component.scrollToLine(2);
        component.onDestroy();
        expect((component as any).view).toEqual(undefined);
        expect(component.ready).toEqual(false);
        component.content = 'ignored after destroy';
        host.remove();
    }
}
